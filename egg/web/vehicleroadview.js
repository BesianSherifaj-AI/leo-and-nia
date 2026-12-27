import * as T from './vendor/three.module.min.js'
import {firstRoads} from './roads.js'
import {batch} from './printslice.js'

function asphalt(){
  const n=256,c=document.createElement('canvas');c.width=c.height=n
  const g=c.getContext('2d'),data=g.createImageData(n,n)
  let seed=951
  const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for(let i=0;i<n*n;i++){
    const x=i%n,y=i>>8
    const u=108+48*(rnd()+rnd()-1)+5*Math.sin(x*.12)*Math.cos(y*.17)-11*Math.cos(x*Math.PI/64)
    data.data.set([u,u+1,u+2,255],i*4)
  }
  g.putImageData(data,0,0)
  const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
  return tex
}
export function roadView(parent,keep){
  const root=new T.Group();parent.add(root)
  const tar=keep(new T.MeshStandardMaterial({map:keep(asphalt()),roughness:.92,side:T.DoubleSide,vertexColors:true}))
  const paint=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.7,side:T.DoubleSide}))
  const bulbs=keep(new T.MeshStandardMaterial({color:0xffedce,emissive:0xffc481}))
  const glows=new Map()
  let mark
  function draw(s,dark){
    bulbs.emissiveIntensity=dark*5
    const rev=s.roadRev||0
    if(mark===rev)return
    mark=rev;glows.clear()
    for(const m of root.children)m.geometry.dispose()
    root.clear()
    const p=[],uv=[],ix=[],rgb=[],lines=batch(),lights=batch()
    let fixtures=0
    const box=(c,w,h,d,x,y,z,a=0)=>lines.add(new T.BoxGeometry(w,h,d),c,[x,y,z],undefined,[0,-a,0])
    for(const [k,r] of (s.roads||firstRoads).entries()){
      const {kind,points,width:w,yaw:a=0}=r,[x,z]=points[0],y=.009+k*.00016
      const part=(c,X,Y,Z,W,H,D)=>box(c,W,H,D,x+X*Math.cos(a)-Z*Math.sin(a),y+Y,z+X*Math.sin(a)+Z*Math.cos(a),a)
      if(kind==='sign'||kind==='lamp'){
        const lamp=kind==='lamp',h=lamp?3.6:1.65
        lines.add(new T.CylinderGeometry(.033,.056,h,10),0x465051,[x,h/2,z])
        part(0x636865,0,.13,0,.17,.26,.17)
        if(lamp){
          part(0x333637,0,h,0,.5,.13,.28);fixtures++
          lights.add(new T.CylinderGeometry(.125,.11,.058,10),0xfff3d6,[x,h-.08,z])
          glows.set(r.id,[x,h-.23,z,'#ffe1b6',dark*1.8])
        }else{
          for(const [radius,c,d] of [[.36,0xf3f1df,0],[.327,0xa22017,.023],[.25,0xe1e1d3,.046]])
            lines.add(new T.CylinderGeometry(radius,radius,.027,24),c,[x-d*Math.sin(a),h,z+d*Math.cos(a)],undefined,[Math.PI/2,0,a,'YXZ'])
        }
        continue
      }
      if(kind==='crossing'){for(let j=-3;j<=3;j++)part(0xe5e3d6,j*w/8,.017,0,w/14,.008,2);continue}
      if(kind==='parking'){
        part(0x545456,0,0,0,2.7,.022,5.1)
        for(const i of [-1,1])part(0xf2ecdb,1.27*i,.017,0,.072,.01,5)
        part(0xe1dece,0,.017,2.46,2.5,.01,.075)
        part(0xb2aea2,0,.08,1.96,1.65,.14,.17);continue
      }
      const colour=new T.Color(kind==='path'?0xffd8a3:0xb5b4b3)
      let travel=0
      for(let i=0;i<points.length;i++){
        const [X,Z]=points[i],[u,v]=points[i-1]||points[kind==='ring'||kind==='circuit'?points.length-2:i]
        const [U,V]=points[i+1]||points[kind==='ring'||kind==='circuit'?1:i]
        const angle=Math.atan2(U-u,V-v),dx=Math.cos(angle),dz=-Math.sin(angle)
        const length=i?Math.hypot(X-u,Z-v):0
        travel+=length
        for(const j of [-1,1]){
          const b=p.length/3;p.push(X+j*dx*w/2,y,Z+j*dz*w/2);uv.push(j*.5,travel/w);rgb.push(...colour.toArray())
          if(j===1&&i)ix.push(b-3,b-1,b,b-3,b,b-2)
        }
        if(i&&kind!=='path'){
          const a=Math.atan2(u-X,Z-v),L=length+.013
          for(const j of [-1,1]){
            const off=j*(w/2-.118)
            box(kind==='circuit'&&i%2?0xae3a2e:0xdeddd1,kind==='circuit'?.19:.061,.004,L,(X+u)/2+Math.cos(a)*off,y+.004,(Z+v)/2+Math.sin(a)*off,a)
          }
          if(w>4)for(let j=.5;j<length;j+=3)box(0xd8d6c9,.075,.004,1,u+(X-u)*j/length,y+.004,v+(Z-v)*j/length,a)
        }
      }
    }
    const add=(geo,mat)=>{const m=new T.Mesh(geo,mat);m.receiveShadow=true;root.add(m)}
    const g=new T.BufferGeometry()
    for(const [name,values,n] of [['position',p,3],['uv',uv,2],['color',rgb,3]])g.setAttribute(name,new T.Float32BufferAttribute(values,n))
    g.setIndex(ix);g.computeVertexNormals();if(p.length)add(g,tar)
    const b=lines.bake();if(b.index.count)add(b,paint)
    if(fixtures)add(lights.bake(),bulbs)
  }
  return {draw,glows}
}

// The grass and paving share the same survey, including edits and removals.
export function clearRoads(mask,s,survey){
  if(mask.userData.roads===(s.roadRev||0))return
  const canvas=mask.image,g=canvas.getContext('2d'),w=canvas.width
  if(mask.userData.roads!=null){g.resetTransform();survey(g,w)}
  mask.userData.roads=s.roadRev||0
  g.save();g.setTransform(w/128,0,0,w/128,w/2,w/2)
  g.lineCap='round';g.strokeStyle='#00ff00';g.fillStyle='#00ff00'
  for(const r of s.roads||firstRoads){
    if(r.kind==='parking'){
      g.save();g.translate(...r.points[0]);g.rotate(r.yaw);g.fillRect(-1.48,-2.67,2.96,5.34);g.restore()
    }
    if(r.points.length<2)continue
    g.beginPath();g.lineWidth=r.width+.47;for(const [x,z] of r.points)g.lineTo(x,z);g.stroke()
  }
  g.restore();mask.needsUpdate=true
}
