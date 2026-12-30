// World-space geometry for both sides of the same mounted panel.
import * as T from './vendor/three.module.min.js'
import {clothTopology,cols,rows,rail} from './cloth-panel.js'

function weave(){
  const size=256,data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=Math.min(x,size-1-x),v=Math.min(y,size-1-y),hem=Math.min(u,v)
    const diamond=Math.abs(x%32-15.5)+Math.abs(y%32-15.5)
    const gold=hem<3||v>21&&v<25||v>34&&v<37
    const cream=hem===6||hem===7||v>=26&&v<=32&&diamond<10||diamond<2
    const dye=gold?[232,157,59]:cream?[255,231,185]:hem<10||v>19&&v<39?[22,58,75]:[32,123,133]
    const light=(((x+y)&1)?6:-6)+3*Math.sin(x*.8)+3*Math.cos(2*y)
    const a=(y*size+x)*4
    for(let j=0;j<3;j++)data[a+j]=Math.min(255,dye[j]+light)
    data[a+3]=255
  }
  const texture=new T.DataTexture(data,size,size)
  texture.colorSpace=T.SRGBColorSpace
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true;texture.needsUpdate=true
  return texture
}

// Set on to true to show the frayed cloth to player and residents alike.
export const tornLook={on:false}

export function createClothView(scene,keep,{frayed=tornLook.on}={}){
  const root=new T.Group()
  root.name='Hanging fabric';root.visible=false;scene.add(root)
  const wood=keep(new T.MeshStandardMaterial({color:0x724630,roughness:.6}))
  const brass=keep(new T.MeshStandardMaterial({color:0xd79c55,roughness:.38,metalness:.5}))
  const rod=keep(new T.CylinderGeometry(1,1,1,16))
  const mount=new Map([[wood,[]],[brass,[]]])
  function part(x,y,r,h,mat,across=false){
    const transform=new T.Matrix4().makeRotationZ(across?Math.PI/2:0)
    transform.scale(new T.Vector3(r,h,r)).setPosition(rail.x+x,y,rail.z)
    mount.get(mat).push(transform)
  }
  for(const side of [-1,1]){
    const x=side*(rail.width/2+.072)
    part(x,.026,.14,.052,wood)
    part(x,rail.y/2,.024,rail.y,wood)
    part(x,.103,.036,.11,brass)
    part(x,rail.y,.036,.107,brass)
  }
  part(0,rail.y,.028,rail.width+.28,wood,true)
  for(let i=0;i<cols;i+=2)part(rail.width*(i/(cols-1)-.5),rail.y,.033,.028,brass,true)
  for(const [material,parts] of mount){
    const pieces=keep(new T.InstancedMesh(rod,material,parts.length))
    parts.forEach((matrix,i)=>pieces.setMatrixAt(i,matrix))
    pieces.receiveShadow=pieces.castShadow=true
    root.add(pieces)
  }

  const geometry=keep(new T.BufferGeometry())
  const positions=new T.BufferAttribute(new Float32Array(cols*rows*3),3).setUsage(T.DynamicDrawUsage)
  const index=new T.BufferAttribute(new Uint16Array((cols-1)*(rows-1)*6),1)
  const uv=[]
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)uv.push(x/(cols-1),1-y/(rows-1))
  geometry.setAttribute('position',positions)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(index)
  const material=keep(new T.MeshStandardMaterial({map:keep(weave()),roughness:.95,side:T.DoubleSide}))
  const mesh=new T.Mesh(geometry,material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.clothPanel=true
  root.add(mesh)

  const torn=frayed&&frayedCloth(geometry)
  let previous,revision,cuts
  function update(c){
    root.visible=!!c
    if(!c||c===previous&&revision===c.rev)return
    if(torn){
      const key=c.broken.join(',')
      if(key!==cuts)torn.cut(c)
      torn.pose(c)
      cuts=key;previous=c;revision=c.rev
      return
    }
    positions.array.set(c.pos);positions.needsUpdate=true
    const key=c.broken.join(',')
    if(key!==cuts){
      const {indices}=clothTopology(c)
      // Zero the unused tail too. Three computes normals over the entire index.
      index.array.set(indices);index.array.fill(0,indices.length);index.needsUpdate=true
      geometry.setDrawRange(0,indices.length)
      cuts=key
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    previous=c;revision=c.rev
  }
  return torn?{update,mesh,stats:torn.stats}:{update,mesh}
}

const pitch=rail.width/(cols-1),X=i=>i%cols*pitch,Y=i=>Math.floor(i/cols)*pitch
const next=i=>i%3===2?i-2:i+1,side=(i,j)=>i*cols*rows+j
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x)
function hash(n){
  n=Math.imul(n^n>>>16,0x7feb352d)
  n=Math.imul(n^n>>>15,0x846ca68b)
  return ((n^n>>>16)>>>0)/4294967296
}
function lump(x,y,k){
  function noise(s){
    const u=x*s,v=y*s,i=Math.floor(u),j=Math.floor(v),a=smooth(u-i),b=smooth(v-j)
    const h=k+997*i+j
    return (1-b)*((1-a)*hash(h)+a*hash(h+997))+b*((1-a)*hash(h+1)+a*hash(h+998))-.5
  }
  return .014*noise(29)+.007*noise(58)
}
function sides(nodes){
  return new Map(nodes.map((n,i)=>[side(n,nodes[next(i)]),i]))
}

function frayedCloth(g){
  g.boundingSphere=new T.Sphere()
  const uncut=sides(clothTopology({broken:[]}).indices)
  let nodes,fan,count,weights,fibres,pos,norm,tu,tv,stats={cloth:0,threads:0,border:[]}
  function cut(c){
    nodes=clothTopology({broken:c.broken}).indices
    const live=sides(nodes),parent=nodes.map((_,i)=>i),ends=[],turn=[],shift=[],lean=[],pairs=[]
    const root=i=>parent[i]===i?i:parent[i]=root(parent[i])
    const reverse=i=>side(nodes[next(i)],nodes[i])
    const torn=i=>uncut.has(reverse(i))&&!live.has(reverse(i))
    // Both directions of a shared side join their respective start corners.
    for(let i=0;i<nodes.length;i++){
      const j=live.get(reverse(i))
      if(j!==undefined)parent[root(i)]=root(next(j))
    }
    fan=Int32Array.from(parent,root)
    const slant=i=>X(nodes[i])!==X(nodes[next(i)])&&Y(nodes[i])!==Y(nodes[next(i)])
    // Angle of each fan in eighths of a turn. A corner opposite a diagonal is square.
    for(let i=0;i<nodes.length;i++)turn[fan[i]]=(turn[fan[i]]||0)+(slant(next(i))?2:1)
    for(let i=0;i<nodes.length;i++)if(torn(i)){
      const j=next(i),a=ends[fan[i]]??=[],b=ends[fan[j]]??=[]
      a.push(nodes[j]);b.push(nodes[i])
    }
    for(const i of new Set(fan)){
      const p=nodes[i],x=X(p),y=Y(p)
      shift[i]=lean[i]=[0,0]
      if(ends[i]?.length!==2)continue
      const group=pairs[p]??=[]
      group.push(i)
      if(!y)continue
      const [a,b]=ends[i],short=(u,v,most)=>{
        const s=Math.min(1,most/(Math.hypot(u,v)||1))
        return [u*s,v*s]
      }
      lean[i]=short(lump(x,y,12345),lump(x,y,67890),.006)
      // Tips of cloth are worn round. The end of a slit stays pointed.
      const [u,v]=turn[i]<4?short((X(a)+X(b)-2*x)/8,(Y(a)+Y(b)-2*y)/8,.018):[0,0]
      shift[i]=[u+lean[i][0],v+lean[i][1]]
    }

    // Each record holds the face, linear weights, material offset and ten cubic weights.
    const w=[],xy=[],idx=[],strips=new Map(),threads=[],corners=[],border=[]
    const limit=(x,d)=>Math.max(.0001-x,Math.min(rail.width-.0001-x,d))
    function vertex(i,b=0,d=0,dx,dy){
      const j=next(i),k=next(j),a=1-b-d,r=i%3
      const x=a*X(nodes[i])+b*X(nodes[j])+d*X(nodes[k]),y=a*Y(nodes[i])+b*Y(nodes[j])+d*Y(nodes[k])
      const offset=l=>a**3*shift[fan[i]][l]+b**3*shift[fan[j]][l]+d**3*shift[fan[k]][l]
      dx??=offset(0);dy??=offset(1)
      xy.push(x+dx,y+dy)
      const u=r===0?a:r===1?d:b,v=r===0?b:r===1?a:d,t=r===0?d:r===1?b:a
      w.push(i-r,u,v,t,dx,dy,u**3,v**3,t**3,3*u*u*v,3*v*v*u,3*v*v*t,3*t*t*v,3*t*t*u,3*u*u*t,6*u*v*t)
      return xy.length/2-1
    }
    for(const i of fan)corners[i]??=vertex(i)
    count=xy.length/2
    for(let f=0;f<nodes.length;f+=3){
      const inner=xy.length/2
      for(let i=f;i<f+3;i++)vertex(i,.25,.25)
      idx.push(inner,inner+1,inner+2)
      for(let i=f;i<f+3;i++){
        const j=next(i),p=nodes[i],q=nodes[j],a=corners[fan[i]],b=corners[fan[j]]
        const x=X(p),y=Y(p),du=X(q)-x,dv=Y(q)-y,len=Math.hypot(du,dv),nx=-dv/len,ny=du/len
        const rag=torn(i),n=rag?(slant(i)?64:48):4,seed=side(p,q)*1024
        const row=strips.get(reverse(i))?.reverse()||[a]
        if(row.length===1){
          for(let h=1;h<n;h++){
            if(!rag){row.push(vertex(i,h/n));continue}
            const t=(h+.4*(hash(seed+h)-.5))/n,s=(1-2*t)**2,k=fan[t<.5?i:j],D=shift[k],L=lean[k]
            const px=x+du*t,py=y+dv*t,e=Math.min(t,1-t)*len,fade=smooth(clamp(e/.03))
            const z=hash(seed+100+h)<1/9?-.004:.005*hash(seed+200+h)-.0025
            let dx=fade*lump(px,py,12345)+nx*z,dy=fade*lump(px,py,67890)+ny*z
            // Near a corner a deep notch would cut into the next triangle.
            const deep=Math.max(0,-.2*e-dx*nx-dy*ny)
            dx+=nx*deep+(1-fade)*L[0]+s*(D[0]-L[0]);dy+=ny*deep+(1-fade)*L[1]+s*(D[1]-L[1])
            row.push(vertex(i,t,0,limit(px,dx),limit(py,dy)))
          }
          row.push(b)
          if(!rag)strips.set(side(p,q),row)
        }
        const l=inner+i-f,r=inner+j-f
        if(!rag){
          idx.push(row[0],row[1],l,row[1],row[2],l,row[2],r,l,row[2],row[3],r,row[3],row[4],r)
          continue
        }
        strip(row,l,r)
        for(let h=0;h<n;h++)border.push([row[h],row[h+1]])
        const total=16+Math.floor(3*hash(seed))
        for(let h=0;h<total;h++){
          const k=seed+300+h*8,long=h>=14
          const t=n*(h%14+hash(k))/(long?total-14:14),m=Math.floor(t)
          const angle=1.22*(hash(k+1)-.5),cs=Math.cos(angle),sn=Math.sin(angle)
          const up=ny*cs+nx*sn
          // Threads that start upwards stay short, or they stand like hooks.
          const size=long ? (.02+.045*hash(k+2)**3)*(up<-.2 ? .55 : 1) : .004+.009*hash(k+2)
          threads.push(row[m],row[m+1],t-m,nx*cs-ny*sn,up,size,(hash(k+3)-.5)*clamp(.019/size),long?8:3)
        }
      }
    }
    for(const group of pairs)if(group)for(let i=1;i<group.length;i++){
      for(let k=1;k<=3;k++)threads.push(corners[group[0]],corners[group[i]],0,.002*k,0,0,0,8)
    }
    fan=fan.map(i=>corners[i]*3)
    const cloth=idx.length/3
    // A ragged row has overhangs, so its strip is cut by ears instead of a fan.
    function strip(row,l,r){
      const ids=[...row,r,l],at=ids.map(()=>new T.Vector2())
      for(let pass=0;;pass++){
        at.forEach((p,i)=>p.fromArray(xy,2*ids[i]))
        const tris=T.ShapeUtils.triangulateShape(at,[])
        // Rarely the row crosses itself or the hem flattens it. Ease it and try again.
        const good=tris.length===row.length&&tris.every(([a,b,d])=>
          (at[b].x-at[a].x)*(at[d].y-at[a].y)-(at[b].y-at[a].y)*(at[d].x-at[a].x)>1e-10)
        if(!good&&pass<12){
          for(let h=1;h<row.length-1;h++)for(let k=0;k<2;k++){
            const i=2*row[h]+k,d=((xy[2*row[h-1]+k]+xy[2*row[h+1]+k])/2-xy[i])*.5
            xy[i]+=d;w[16*row[h]+4+k]+=d
          }
          continue
        }
        for(const [a,b,d] of tris)idx.push(ids[a],ids[d],ids[b])
        return
      }
    }
    weights=new Float64Array(w)
    fibres=new Float64Array(threads)
    const uv=xy.map((x,i)=>i%2?1-clamp(x/rail.width):clamp(x/rail.width))
    for(let i=0;i<threads.length;i+=8){
      const a=2*threads[i],b=2*threads[i+1],t=threads[i+2]
      const u=uv[a]+t*(uv[b]-uv[a]),v=uv[a+1]+t*(uv[b+1]-uv[a+1])
      for(let j=0;j<=threads[i+7];j++){
        const k=uv.length/2
        if(j)idx.push(k-2,k-1,k,k,k-1,k+1)
        uv.push(u,v,u,v)
      }
    }
    if(!pos||pos.length<uv.length*1.5||g.index.count<idx.length){
      g.dispose()
      const capacity=Math.ceil(uv.length*.65)
      for(const [name,size] of [['position',3],['normal',3],['uv',2]]){
        g.setAttribute(name,new T.BufferAttribute(new Float32Array(capacity*size),size).setUsage(T.DynamicDrawUsage))
      }
      g.setIndex(new T.BufferAttribute(new Uint32Array(Math.ceil(idx.length*1.3)),1))
      pos=g.attributes.position.array;norm=g.attributes.normal.array
    }
    tu=new Float32Array(xy.length*1.5);tv=new Float32Array(tu.length)
    g.index.array.set(idx);g.index.array.fill(0,idx.length);g.index.needsUpdate=true
    g.attributes.uv.array.set(uv);g.attributes.uv.needsUpdate=true
    g.setDrawRange(0,idx.length)
    stats={cloth,threads:idx.length/3-cloth,border}
  }

  const vec=()=>new T.Vector3(),p=vec(),q=vec(),r=vec(),n=vec(),u=vec(),v=vec(),tmp=vec()
  const area=new Float64Array(uncut.size),cp=new Float64Array(uncut.size*10)
  const unit=a=>a.lengthSq()>1e-20?a.normalize():a.set(0,0,1)
  function patches(src){
    area.fill(0,0,count)
    norm.fill(0,0,3*count);tu.fill(0,0,3*count);tv.fill(0,0,3*count)
    for(let i=0;i<nodes.length;i+=3){
      const a=nodes[i],b=nodes[i+1],d=nodes[i+2]
      p.fromArray(src,3*a);q.fromArray(src,3*b).sub(p);r.fromArray(src,3*d).sub(p)
      const weight=n.crossVectors(q,r).length(),s=-weight/(pitch*pitch)
      u.copy(q).multiplyScalar(s*(Y(d)-Y(a))).addScaledVector(r,s*(Y(a)-Y(b)))
      v.copy(q).multiplyScalar(s*(X(a)-X(d))).addScaledVector(r,s*(X(b)-X(a)))
      for(let j=i;j<i+3;j++){
        const k=fan[j]
        area[k/3]+=weight
        tmp.fromArray(norm,k).add(n).toArray(norm,k)
        tmp.fromArray(tu,k).add(u).toArray(tu,k)
        tmp.fromArray(tv,k).add(v).toArray(tv,k)
      }
    }
    for(let i=0;i<3*count;i+=3){
      unit(n.fromArray(norm,i)).toArray(norm,i)
      const scale=1/(area[i/3]||1)
      u.fromArray(tu,i).multiplyScalar(scale).toArray(tu,i)
      v.fromArray(tv,i).multiplyScalar(scale).toArray(tv,i)
    }
    // PN edge controls project each chord into its endpoint tangent planes.
    for(let f=0;f<nodes.length;f+=3){
      u.setScalar(0);v.setScalar(0)
      for(let i=f;i<f+3;i++){
        const j=next(i),k=f*10+9+(i-f)*6
        p.fromArray(src,3*nodes[i]).toArray(cp,f*10+(i-f)*3)
        q.fromArray(src,3*nodes[j]);r.subVectors(q,p)
        n.fromArray(norm,fan[i])
        p.addScaledVector(r,1/3).addScaledVector(n,-r.dot(n)/3).toArray(cp,k)
        n.fromArray(norm,fan[j])
        v.add(q)
        q.addScaledVector(r,-1/3).addScaledVector(n,r.dot(n)/3).toArray(cp,k+3)
        u.add(p).add(q)
      }
      u.multiplyScalar(.25).addScaledVector(v,-1/6).toArray(cp,f*10+27)
    }
  }
  const start=vec()
  function ribbons(fibres,pos,norm,tu,tv){
    let k=tu.length
    for(let i=0;i<fibres.length;i+=8){
      const a=3*fibres[i]|0,b=3*fibres[i+1]|0,t=fibres[i+2],x=fibres[i+3],y=fibres[i+4]
      const len=fibres[i+5],curl=fibres[i+6],steps=fibres[i+7]|0
      start.fromArray(pos,a).lerp(q.fromArray(pos,b),t)
      unit(n.fromArray(norm,a).lerp(tmp.fromArray(norm,b),t))
      u.fromArray(tu,a).lerp(tmp.fromArray(tu,b),t)
      v.fromArray(tv,a).lerp(tmp.fromArray(tv,b),t)
      unit(u.multiplyScalar(x).addScaledVector(v,y))
      let px=start.x,py=start.y,pz=start.z
      const step=len/steps,nx=n.x,ny=n.y,nz=n.z
      for(let j=0;j<=steps;j++){
        const h=j/steps
        let dx,dy,dz
        if(len){
          const t=Math.max(0,(j-1)/(steps-1)),bend=clamp(t*len/.03),c=curl*t*(1-t)*3
          dx=u.x*(1-bend)+nx*c;dy=u.y*(1-bend)+ny*c-bend;dz=u.z*(1-bend)+nz*c
          const s=j?step/(Math.sqrt(dx*dx+dy*dy+dz*dz)||1):0
          px+=dx*s;py+=dy*s;pz+=dz*s
        }else{
          dx=q.x-start.x;dy=q.y-start.y;dz=q.z-start.z
          px=start.x+dx*h;py=start.y+dy*h-4*x*h*(1-h);pz=start.z+dz*h
          dy-=4*x*(1-2*h)
        }
        let wx=dy*nz-dz*ny,wy=dz*nx-dx*nz,wz=dx*ny-dy*nx
        if(wx*wx+wy*wy+wz*wz<1e-16){
          if(Math.abs(nx)<.9){wy=-nz;wz=ny}else{wx=nz;wz=-nx}
        }
        const s=(.00075-.00045*h)/Math.sqrt(wx*wx+wy*wy+wz*wz)
        pos[k]=px-wx*s;pos[k+1]=Math.max(.006,py-wy*s);pos[k+2]=pz-wz*s
        pos[k+3]=px+wx*s;pos[k+4]=Math.max(.006,py+wy*s);pos[k+5]=pz+wz*s
        norm[k]=norm[k+3]=nx;norm[k+1]=norm[k+4]=ny;norm[k+2]=norm[k+5]=nz
        k+=6
      }
    }
    return k
  }
  function bounds(end){
    const centre=g.boundingSphere.center.setScalar(0)
    for(let i=0;i<3*count;i+=3)centre.add(p.fromArray(pos,i))
    centre.multiplyScalar(1/(count||1))
    let r2=0
    for(let i=0;i<end;i+=3){
      const x=pos[i]-centre.x,y=pos[i+1]-centre.y,z=pos[i+2]-centre.z
      r2=Math.max(r2,x*x+y*y+z*z)
    }
    g.boundingSphere.radius=Math.sqrt(r2)
  }
  function surface(w,fan,pos,norm,tu,tv){
    for(let i=0,k=0;i<w.length;i+=16,k+=3){
      const f=w[i]|0,a=fan[f],b=fan[f+1],d=fan[f+2],x=w[i+1],y=w[i+2],z=w[i+3]
      for(let j=0;j<3;j++){
        const l=k+j,h=f*10+j
        norm[l]=x*norm[a+j]+y*norm[b+j]+z*norm[d+j]
        tu[l]=x*tu[a+j]+y*tu[b+j]+z*tu[d+j]
        tv[l]=x*tv[a+j]+y*tv[b+j]+z*tv[d+j]
        pos[l]=w[i+6]*cp[h]+w[i+7]*cp[h+3]+w[i+8]*cp[h+6]+w[i+9]*cp[h+9]+w[i+10]*cp[h+12]+
          w[i+11]*cp[h+15]+w[i+12]*cp[h+18]+w[i+13]*cp[h+21]+w[i+14]*cp[h+24]+w[i+15]*cp[h+27]+
          w[i+4]*tu[l]+w[i+5]*tv[l]
      }
      unit(n.fromArray(norm,k)).toArray(norm,k)
    }
  }
  function pose(c){
    patches(c.pos)
    surface(weights,fan,pos,norm,tu,tv)
    bounds(ribbons(fibres,pos,norm,tu,tv))
    g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true
  }
  return {cut,pose,stats:()=>stats}
}
