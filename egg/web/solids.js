// Local metres until the final fit. A single tetrahedral field supplies the visible
// surface, point tests and vertical contacts, including the walls inside a hole.
import {modelSolid,modelField} from './modellerSolid.js'
const axes=[0,1,2],zero=[0,0,0],rad=Math.PI/180,limit=60000,normalDetail=32
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],unit=a=>mul(a,1/Math.hypot(...a))
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const fail=text=>{throw Error(text)}
const fmt=x=>Number(x.toPrecision(5))
const triple=(p,label,n=3,max=512)=>{
  if(!Array.isArray(p)||p.length!==n||!Array.from(p).every(v=>Number.isFinite(v)&&Math.abs(v)<=max))fail(label+' needs '+n+' finite numbers within ±'+max+'.')
  return p
}
function dimensions(size){
  if(typeof size==='number')size=[size,size,size]
  triple(size,'Size',3,128)
  if(Math.min(...size)<=0)fail('Size '+size.join(' × ')+' m must be positive.')
  return size
}
function box(lo,hi){
  const size=sub(hi,lo)
  return {lo,hi,size,center:mul(add(lo,hi),.5)}
}
const centred=size=>box(mul(size,-.5),mul(size,.5))
const enclosing=points=>box(axes.map(i=>Math.min(...points.map(p=>p[i]))),axes.map(i=>Math.max(...points.map(p=>p[i]))))
function rotation(rot){
  const [x,y,z]=triple(rot,'Rotation',3,3600).map(v=>v*rad)
  const a=Math.cos(x),b=Math.sin(x),c=Math.cos(y),d=Math.sin(y),e=Math.cos(z),f=Math.sin(z)
  return [c*e,-c*f,d,a*f+b*d*e,a*e-b*d*f,-b*c,b*f-a*d*e,b*e+a*d*f,a*c]
}
function place({bounds,field,feature},at,R){
  if(!R)return {bounds:box(add(bounds.lo,at),add(bounds.hi,at)),feature,field:(x,y,z)=>field(x-at[0],y-at[1],z-at[2])}
  const center=axes.map(i=>at[i]+dot(R.slice(i*3,i*3+3),bounds.center))
  const half=axes.map(i=>dot(R.slice(i*3,i*3+3).map(Math.abs),bounds.size)/2)
  return {bounds:box(sub(center,half),add(center,half)),feature,field(x,y,z){
    x-=at[0];y-=at[1];z-=at[2]
    return field(R[0]*x+R[3]*y+R[6]*z,R[1]*x+R[4]*y+R[7]*z,R[2]*x+R[5]*y+R[8]*z)
  }}
}
// Use the Euclidean distance beyond a corner. Offsetting this field by r
// gives a circular fillet, including where a bore meets a flat surface.
const both=(a,b)=>a>0&&b>0?Math.sqrt(a*a+b*b):Math.max(a,b)
const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a))
function primitive(shape,size){
  const bounds=centred(size),[a,b,c]=mul(size,.5),s=Math.min(a,b,c)
  const tube=(x,y,z)=>both(Math.sqrt(x*x+z*z)-1,Math.abs(y)-1)
  const forms={
    box:(x,y,z)=>both(both(Math.abs(x)-a,Math.abs(y)-b),Math.abs(z)-c),
    ball:(x,y,z)=>(Math.sqrt((x/a)**2+(y/b)**2+(z/c)**2)-1)*s,
    tube:(x,y,z)=>tube(x/a,y/b,z/c)*s,
    axle:(x,y,z)=>tube(y/b,x/a,z/c)*s,
    wheel:(x,y,z)=>both(Math.abs(x)-a,(Math.abs(Math.sqrt((y/b)**2+(z/c)**2)-.64)-.36)*Math.min(b,c)),
    cone:(x,y,z)=>both((Math.sqrt((x/a)**2+(z/c)**2)-(1-y/b)*.5)*s,-b-y),
    pyramid:(x,y,z)=>both((Math.max(Math.abs(x/a),Math.abs(z/c))-(1-y/b)*.5)*s,-b-y),
    dome:(x,y,z)=>both((Math.sqrt((x/a)**2+((y/b+1)/2)**2+(z/c)**2)-1)*s,-b-y),
    ramp:(x,y,z)=>Math.max(forms.box(x,y,z),(y/b+z/c)*s),
    roof:(x,y,z)=>Math.max(forms.box(x,y,z),(y/b+2*Math.abs(x/a)-1)*s),
    ring:(x,y,z)=>(Math.sqrt(((Math.sqrt((x/a)**2+(y/b)**2)-.8)/.2)**2+(z/c)**2)-1)*s,
    arch:(x,y,z)=>Math.max(forms.box(x,y,z),(1-Math.sqrt((x/(.68*a))**2+(Math.max(0,y/b-.12)/.6)**2))*s),
    stairs:(x,y,z)=>{
      const n=clamp(Math.round(b*8),2,40)
      return Math.max(forms.box(x,y,z),y+b-2*b*Math.ceil((1-z/c)*n/2-1e-6)/n)
    }
  }
  if(!Object.hasOwn(forms,shape))fail('Cannot import shape '+shape+'.')
  return {bounds,field:forms[shape],feature:2*s}
}

function profile(points,turn){
  if(!Array.isArray(points)||points.length<3||points.length>33)fail('Profile has '+(points?.length||0)+' points. Use 3–32.')
  points=points.map(p=>triple(p,'Profile',2))
  if(points[0].every((v,i)=>v===points.at(-1)[i]))points.pop()
  if(points.length<3||points.length>32)fail('Profile has '+points.length+' corners. Use 3–32.')
  const edges=points.map((p,i)=>{
    const q=points[(i+1)%points.length],[x,y]=p,[dx,dy]=sub(q,p),l=dx*dx+dy*dy
    if(l<1e-16)fail('Profile edge '+(i+1)+' has zero length.')
    if(turn&&x<0)fail('Turn radius '+x+' m is negative.')
    return {p,q,x,y,dx,dy,l}
  })
  const side=(e,p)=>e.dx*(p[1]-e.y)-e.dy*(p[0]-e.x)
  const on=(e,p)=>Math.abs(side(e,p))<1e-12&&p.every((v,i)=>v>=Math.min(e.p[i],e.q[i])&&v<=Math.max(e.p[i],e.q[i]))
  let thickness=Infinity
  for(const [i,e] of edges.entries()){
    const next=edges[(i+1)%edges.length]
    if(Math.abs(side(e,next.q))<1e-12&&e.dx*next.dx+e.dy*next.dy<0)fail('Profile doubles back at edge '+(i+1)+'.')
    for(const [j,f] of edges.entries()){
      if(i===j)continue
      if((j+1)%edges.length!==i){
        const t=clamp(((e.x-f.x)*f.dx+(e.y-f.y)*f.dy)/f.l,0,1)
        thickness=Math.min(thickness,Math.hypot(e.x-f.x-t*f.dx,e.y-f.y-t*f.dy))
      }
      if(j<i||j===i+1||!i&&j===edges.length-1)continue
      if(on(e,f.p)||on(e,f.q)||on(f,e.p)||on(f,e.q)||side(e,f.p)*side(e,f.q)<0&&side(f,e.p)*side(f,e.q)<0)
        fail('Profile crosses itself at edges '+(i+1)+' and '+(j+1)+'.')
    }
  }
  if(Math.abs(edges.reduce((s,e)=>s+e.x*e.dy-e.y*e.dx,0))<1e-12)fail('Profile has zero area.')
  return {points,thickness,distance(x,y){
    let near=Infinity,odd=false
    for(const e of edges){
      const u=x-e.x,v=y-e.y,t=clamp((u*e.dx+v*e.dy)/e.l,0,1)
      // An edge on the lathe axis disappears on a full turn.
      if(!turn||e.x||e.q[0])near=Math.min(near,(u-t*e.dx)**2+(v-t*e.dy)**2)
      if((e.y>y)!==(e.q[1]>y)&&u<e.dx*v/e.dy)odd=!odd
    }
    return (odd?-1:1)*Math.sqrt(near)
  }}
}
function lathe(p,angle=360){
  if(!Number.isFinite(angle)||angle<=0||angle>360)fail('Turn angle '+angle+'° must be above 0 and at most 360.')
  const a=angle*rad,c=Math.cos(a),s=Math.sin(a),extrema=[0,a]
  for(let i=90;i<angle;i+=90)extrema.push(i*rad)
  const bounds=enclosing(p.points.flatMap(([r,y])=>extrema.map(t=>[r*Math.cos(t),y,-r*Math.sin(t)])))
  return {bounds,revolution:angle===360?p:null,feature:p.thickness,field(x,y,z){
    const d=p.distance(Math.sqrt(x*x+z*z),y)
    return angle===360?d:both(d,(angle>180?Math.min:Math.max)(z,-x*s-z*c))
  }}
}
function sweep(profile,path){
  if(!Array.isArray(path)||path.length<2||path.length>32)fail('Pull path has '+(path?.length||0)+' points. Use 2–32.')
  path.forEach(p=>triple(p,'Path point'))
  const dirs=path.slice(1).map((p,i)=>{
    const d=sub(p,path[i])
    if(Math.hypot(...d)<1e-8)fail('Path segment '+(i+1)+' has zero length.')
    return unit(d)
  })
  const corners=[],planes=path.map((p,i)=>{
    if(!i)return dirs[0]
    if(i===dirs.length)return dirs[i-1]
    if(dot(dirs[i-1],dirs[i])<-.99999)fail('Path reverses at point '+(i+1)+'.')
    return unit(add(dirs[i-1],dirs[i]))
  })
  let u=Math.abs(dirs[0][1])>.999?[1,0,0]:unit(cross([0,1,0],dirs[0]))
  if(Math.abs(dirs[0][1])>.999)u=unit(cross(dirs[0],[0,0,1]))
  const segments=dirs.map((d,i)=>{
    // Transport the section by the smallest rotation, then meet the next
    // straight run on their shared angle bisector. No gaps at elbows.
    if(i)u=unit(sub(u,mul(planes[i],2*dot(u,planes[i]))))
    const v=cross(d,u),a=path[i],b=path[i+1],n=planes[i],m=planes[i+1]
    for(const [x,y] of profile.points){
      const p=add(mul(u,x),mul(v,y)),start=-dot(n,p)/dot(n,d),end=-dot(m,p)/dot(m,d)
      if(start-end>=Math.hypot(...sub(b,a)))fail('Path bend overlaps on segment '+(i+1)+'. Use a longer segment or smaller profile.')
      corners.push(add(add(a,p),mul(d,start)),add(add(b,p),mul(d,end)))
    }
    return {u,v,a,b,n,m}
  })
  return {bounds:enclosing(corners),feature:profile.thickness,field(x,y,z){
    let value=Infinity
    for(const {u,v,a,b,n,m} of segments){
      const X=x-a[0],Y=y-a[1],Z=z-a[2],cap=Math.max(-X*n[0]-Y*n[1]-Z*n[2],(x-b[0])*m[0]+(y-b[1])*m[1]+(z-b[2])*m[2])
      if(cap>value)continue
      value=Math.min(value,both(profile.distance(X*u[0]+Y*u[1]+Z*u[2],X*v[0]+Y*v[1]+Z*v[2]),cap))
    }
    return value
  }}
}

// Convert a shared assembly to its fixed, unpowered outline. The shaft opening
// in a wheel runs along local X. A custom part keeps its own complete surface.
import {parts as machineCatalogue} from './circuits.js'
const boxes=new Set('frame battery chip receiver transmitter usbPlug usbSocket usbStick usbCable lever slider screen distance tilt'.split(' '))
const cylinders=new Set('servo button joystick lamp speaker'.split(' '))
export function partNode(p,id){
  const {kind,at,size,rot,ref}=p
  if(kind==='custom')return {op:'use',id,ref,at,size,rot}
  const shape=['wheel','tyre'].includes(kind)?'wheel':['motor','smallMotor','geared','stepper','axle','gear','bearing'].includes(kind)?'axle':
    cylinders.has(kind)?'tube':boxes.has(kind)||Object.hasOwn(machineCatalogue,kind)?'box':null
  if(!shape)fail('Cannot import assembly part '+p.id+' ('+kind+').')
  return {op:'form',id,shape,at,size,rot}
}
function combine(list){
  if(list.length===1)return list[0]
  const bounds=enclosing(list.flatMap(f=>[f.bounds.lo,f.bounds.hi]))
  return {bounds,feature:Math.min(...list.map(f=>f.feature)),field(x,y,z){
    let d=Infinity
    for(const q of list){
      const {lo,hi}=q.bounds
      if(x<lo[0]-d||y<lo[1]-d||z<lo[2]-d||x>hi[0]+d||y>hi[1]+d||z>hi[2]+d)continue
      d=Math.min(d,q.field(x,y,z))
    }
    return d
  }}
}
// Imported cells are data, not one expression per block. Only the nearest
// neighbours can contribute in the band where the surface is extracted.
function cellField(cells,unit){
  if(!Array.isArray(cells)||!cells.length||cells.length>16000)fail('Import has '+(cells?.length||0)+' cells. Use 1–16000.')
  if(!Number.isFinite(unit)||unit<=0||unit>2)fail('Invalid block size '+unit+'.')
  const key=(x,y,z)=>x*4096*4096+y*4096+z,grid=new Set()
  for(const c of cells){
    if(!triple(c,'Cell').every(Number.isInteger))fail('Cell coordinates must be integers.')
    grid.add(key(...c))
  }
  const b=enclosing(cells),bounds=box(mul(b.lo,unit),mul(add(b.hi,[1,1,1]),unit))
  return {bounds,feature:unit,field(x,y,z){
    x/=unit;y/=unit;z/=unit
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
    if(grid.has(key(i,j,k)))return -unit*Math.max(.0001,Math.min(x-i,i+1-x,y-j,j+1-y,z-k,k+1-z))
    let d=1
    for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++)for(let c=k-1;c<=k+1;c++)
      if(grid.has(key(a,b,c)))d=Math.min(d,both(both(Math.abs(x-a-.5)-.5,Math.abs(y-b-.5)-.5),Math.abs(z-c-.5)-.5))
    return d*unit
  }}
}
const goodId=id=>typeof id==='string'&&id.length>0&&id.length<=64||Number.isSafeInteger(id)
function plan(solids,ref){
  let count=0,work=0
  const active=new Set(),dependencies=new Map()
  // Finish checking every used expression before evaluating a single grid
  // point. Count each occurrence in a DAG, so repeated joins cannot fan out.
  function asset(ref,depth){
    if(!goodId(ref)||!Object.hasOwn(solids,ref))fail('Missing solid '+String(ref).slice(0,64)+'.')
    if(active.has(ref))fail('Solid reference cycle at '+ref+'.')
    active.add(ref)
    const row=solids[ref],data=row?.data??row
    dependencies.set(ref,row)
    if(data?.model){active.delete(ref);return ()=>modelField(data.model)}
    const assembly=row?.kind==='assembly'||!!data?.parts
    const nodes=assembly?data?.parts:data?.nodes
    if(!Array.isArray(nodes)||!nodes.length||nodes.length>64)fail('Solid '+ref+' has '+(nodes?.length||0)+' nodes. Use 1–64.')
    const map=new Map(),stack=new Set(),seen=new Set()
    for(const p of nodes){
      if(!goodId(p?.id)||map.has(p.id))fail('Missing or repeated node ID '+p?.id+'.')
      map.set(p.id,assembly?partNode(p,p.id):p)
    }
    function node(id,level){
      const n=map.get(id)
      if(!n)fail('Missing node '+id+' in '+ref+'.')
      if(stack.has(id))fail('Node cycle at '+id+'.')
      if(level>8)fail('Solid depth '+level+' at '+id+' exceeds 8.')
      if(++count>64)fail('Expanded solid has '+count+' nodes. Limit 64.')
      seen.add(id);stack.add(id)
      const result=build(n,level)
      stack.delete(id)
      return result
    }
    function build(n,level){
      const {op,id}=n
      if(op==='cut'||op==='join'){
        const left=node(n.a,level+1),right=node(n.b,level+1)
        return ()=>{
          const a=left(),b=right()
          if(op==='join')return combine([a,b])
          return {bounds:a.bounds,feature:Math.min(a.feature,b.feature),field:(x,y,z)=>both(a.field(x,y,z),-b.field(x,y,z))}
        }
      }
      if(op==='round'){
        const r=n.r,child=node(n.a,level+1)
        if(!Number.isFinite(r)||r<=0||r>128)fail('Round radius '+r+' m must be above 0 and at most 128.')
        return ()=>{
          const a=child(),v=[r,r,r]
          return {bounds:box(sub(a.bounds.lo,v),add(a.bounds.hi,v)),feature:a.feature+2*r,field:(x,y,z)=>a.field(x,y,z)-r}
        }
      }
      const at=triple(n.at??zero,'Centre'),R=n.rot?rotation(n.rot):null
      if(op==='use'){
        const child=asset(n.ref,level+1),size=n.size==null?null:dimensions(n.size)
        return ()=>{
          const a=child(),built=sample(a,normalDetail),{center,size:original}=built.bounds
          const scale=original.map((v,i)=>size?v/size[i]:1),factor=1/Math.max(...scale)
          const result=place({bounds:centred(size||original),feature:a.feature*factor,
            field:(x,y,z)=>a.field(x*scale[0]+center[0],y*scale[1]+center[1],z*scale[2]+center[2])*factor},at,R)
          // A change of units or proportions does not require voxelising
          // an already fitted surface again. Keep small holes exactly intact.
          if(!R||!n.rot.some(Boolean))result.fitted={...built,bounds:result.bounds,
            mesh:{...built.mesh,cell:Math.max(...result.bounds.size)/built.mesh.detail}}
          return result
        }
      }
      let a
      if(op==='turn'||op==='pull'){
        const p=profile(n.profile,op==='turn')
        a=op==='turn'?lathe(p,n.angle):sweep(p,n.path)
        work+=p.points.length*(op==='pull'?n.path.length-1:1)
      }else if(op==='box'||op==='ball'||op==='form'){
        const size=n.size??(op==='ball'&&Number.isFinite(n.r)?2*n.r:undefined)
        a=primitive(op==='form'?n.shape:op,dimensions(size))
      }else if(op==='cells')a=cellField(n.cells,n.unit)
      else fail('Unknown solid operation '+op+' at '+id+'.')
      if(work>512)fail('Expanded profiles need '+work+' edge tests per sample. Limit 512.')
      return ()=>{
        const solid=place(a,at,R)
        if(a.revolution&&!R)solid.revolution=a.revolution
        return solid
      }
    }
    const roots=assembly?[...map.keys()].map(id=>node(id,depth)):[node(data.root,depth)]
    for(const id of map.keys())if(!seen.has(id))node(id,depth)
    active.delete(ref)
    return ()=>combine(roots.map(make=>make()))
  }
  return {make:asset(ref,1),dependencies}
}

const permutations=[[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]]
// A complete turn already has an ordered boundary. Stitch rings directly so
// fine walls don't require a dense 3D grid. Each axis point is one vertex.
function revolvedSurface({bounds,revolution:p},detail,cell){
  const count=4*Math.ceil(detail/2),step=2*Math.PI/count,points=[],faces=[]
  const [cx,cy,cz]=bounds.center,low=Math.min(...p.points.map(q=>q[1])),dy=bounds.lo[1]-low
  const rings=p.points.map(([r,y])=>{
    const row=[]
    for(let i=0;i<(r?count:1);i++){
      row.push(points.length/3)
      points.push(cx+r*Math.cos(i*step),y+dy,cz-r*Math.sin(i*step))
    }
    return row
  })
  const area=p.points.reduce((s,[r,y],i)=>{
    const [u,v]=p.points[(i+1)%p.points.length]
    return s+r*v-u*y
  },0)
  function face(a,b,c){
    if(a===b||a===c||b===c)return
    if(area>0)faces.push(a,b,c)
    else faces.push(a,c,b)
  }
  for(const [j,a] of rings.entries()){
    const b=rings[(j+1)%rings.length]
    for(let i=0;i<count;i++){
      const u=a[i%a.length],v=a[(i+1)%a.length],w=b[(i+1)%b.length]
      face(u,v,w);face(u,w,b[i%b.length])
    }
  }
  const {mesh}=checkedMesh(bounds,points,faces)
  // Use the same polygonal radius as the render mesh, including between vertices.
  function inside(x,y,z){
    const a=Math.atan2(z,x),offset=a-(Math.floor(a/step)+.5)*step
    const r=Math.hypot(x,z)*bounds.size[0]*Math.cos(offset)/Math.cos(step/2)
    return p.distance(r,cy-dy+y*bounds.size[1])<=cell*1e-8
  }
  // Intersect the finite segment with both sides of the actual triangles.
  function first(start,delta){
    if(inside(...start))return 0
    const v=mesh.positions
    let found=Infinity
    for(let i=0;i<faces.length;i+=3){
      const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2]
      const e=axes.map(j=>v[b+j]-v[a+j]),f=axes.map(j=>v[c+j]-v[a+j])
      const h=cross(delta,f),det=dot(e,h)
      if(Math.abs(det)<1e-14)continue
      const s=axes.map(j=>start[j]-v[a+j]),u=dot(s,h)/det
      if(u < -1e-8||u>1.00000001)continue
      const q=cross(s,e),w=dot(delta,q)/det
      if(w < -1e-8||u+w>1.00000001)continue
      const t=dot(f,q)/det
      if(t>=0&&t<=1&&t<found)found=t
    }
    return Number.isFinite(found)?found:null
  }
  return {bounds,inside,first,mesh:{...mesh,detail,cell}}
}

function sample(solid,detail){
  if(solid.fitted&&(detail===normalDetail||solid.fitted.mesh.detail>normalDetail&&detail<=solid.fitted.mesh.detail))return solid.fitted
  // Narrow hardware may need more samples than the usual preview. Retain
  // the measured resolution in the mesh so callers can show it.
  if(solid.feature<Math.min(...solid.bounds.size)/2)
    detail=Math.max(detail,Math.min(64,Math.ceil(1.4*Math.max(...solid.bounds.size)/solid.feature)))
  const {lo,size}=solid.bounds,cell=Math.max(...size)/detail
  if(!Number.isFinite(cell)||Math.min(...size)<1e-7)fail('Solid has an empty or invalid extent.')
  const n=size.map(v=>Math.max(3,Math.ceil(v/cell-1e-8))),step=size.map((v,i)=>v/n[i])
  if(solid.feature<Math.min(...step)*.8)fail('Feature '+fmt(solid.feature)+' m is thinner than the grid can hold ('+fmt(cell)+' m cells).')
  if(solid.revolution)return revolvedSurface(solid,detail,cell)
  // A half-cell margin puts flat faces between samples rather than on
  // lattice vertices, and gives every outer crossing a neighbour.
  const origin=lo.map((v,i)=>v-step[i]/2),[w,h,d]=n.map(v=>v+2),stride=[1,w,w*h],values=new Float32Array(w*h*d)
  let index=0
  for(let k=0;k<d;k++)for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const v=solid.field(origin[0]+step[0]*i,origin[1]+step[1]*j,origin[2]+step[2]*k)
    if(!Number.isFinite(v))fail('Solid gives a non-finite sample at '+[i,j,k].join(',')+'.')
    if(v<0&&(!i||!j||!k||i===w-1||j===h-1||k===d-1))fail('Solid extends beyond the sampled bounds.')
    values[index++]=Math.abs(v)<cell*1e-5?-cell*1e-5:v
  }
  const result=triangulate(values,w,h,d,origin,step,stride)
  const {bounds}=result
  const scale=bounds.size.map((v,i)=>v/step[i]),offset=bounds.center.map((v,i)=>(v-origin[i])/step[i])
  // Each cube has the same body diagonal. Sort the three fractions to
  // select precisely the tetrahedron used to draw this point.
  function value(x,y,z){
    x=x*scale[0]+offset[0];y=y*scale[1]+offset[1];z=z*scale[2]+offset[2]
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
    if(i<0||j<0||k<0||i>=w-1||j>=h-1||k>=d-1)return cell
    let a=x-i,b=y-j,c=z-k,p=1,q=w,r=w*h
    if(a<b){[a,b]=[b,a];[p,q]=[q,p]}
    if(b<c){[b,c]=[c,b];[q,r]=[r,q]}
    if(a<b){[a,b]=[b,a];[p,q]=[q,p]}
    const u=i+j*w+k*w*h
    return (1-a)*values[u]+(a-b)*values[u+p]+(b-c)*values[u+p+q]+c*values[u+p+q+r]
  }
  function inside(x,y,z){return Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<=.50000001&&value(x,y,z)<=cell*1e-8}
  // Locate all tetrahedron boundaries on a line, then solve a linear
  // crossing within the first occupied interval. This also works on slopes.
  function first(start,delta){
    const p=start.map((x,i)=>x*scale[i]+offset[i]),v=delta.map((x,i)=>x*scale[i])
    let a=0,b=1
    for(let i=0;i<3;i++){
      if(!v[i]){if(Math.abs(start[i])>.50000001)return null;continue}
      const l=(-.5-start[i])/delta[i],r=(.5-start[i])/delta[i]
      a=Math.max(a,Math.min(l,r));b=Math.min(b,Math.max(l,r))
    }
    if(a>b)return null
    const cuts=[b]
    function planes(x,dx){
      if(!dx)return
      const u=x+dx*a,w=x+dx*b
      for(let k=Math.ceil(Math.min(u,w));k<=Math.max(u,w);k++)cuts.push(clamp((k-x)/dx,a,b))
    }
    for(let i=0;i<3;i++){planes(p[i],v[i]);for(let j=0;j<i;j++)planes(p[i]-p[j],v[i]-v[j])}
    const at=t=>value(start[0]+delta[0]*t,start[1]+delta[1]*t,start[2]+delta[2]*t)
    let last=at(a)
    if(last<=cell*1e-8)return a
    cuts.sort((u,v)=>u-v)
    for(const t of cuts){
      const next=at(t)
      if(next<=cell*1e-8)return last===next?t:a+(t-a)*clamp(last/(last-next),0,1)
      a=t;last=next
    }
    return null
  }
  return {bounds,inside,first,mesh:{...result.mesh,detail,cell}}
}

function triangulate(values,w,h,d,origin,step,stride){
  const points=[],faces=[],edges=new Map(),low=[Infinity,Infinity,Infinity],high=low.map(v=>-v)
  const coords=id=>[id%w,Math.floor(id/w)%h,Math.floor(id/(w*h))]
  function crossing(i,j){
    const key=Math.min(i,j)*values.length+Math.max(i,j),known=edges.get(key)
    if(known!==undefined)return known
    const a=coords(i),b=coords(j),t=values[i]/(values[i]-values[j]),id=points.length/3
    for(let k=0;k<3;k++){
      const x=origin[k]+step[k]*(a[k]+(b[k]-a[k])*t)
      low[k]=Math.min(low[k],x);high[k]=Math.max(high[k],x);points.push(x)
    }
    edges.set(key,id)
    return id
  }
  const end=1+w+w*h,tets=permutations.map(([a,b])=>[0,stride[a],stride[a]+stride[b],end])
  const outside=[],inside=[]
  function face(a,b,c,dir){
    const i=a*3,j=b*3,k=c*3,ux=points[j]-points[i],uy=points[j+1]-points[i+1],uz=points[j+2]-points[i+2]
    const vx=points[k]-points[i],vy=points[k+1]-points[i+1],vz=points[k+2]-points[i+2]
    const sign=(uy*vz-uz*vy)*dir[0]+(uz*vx-ux*vz)*dir[1]+(ux*vy-uy*vx)*dir[2]
    if(!sign)fail('Surface collapses to a line. Increase the feature size.')
    if(sign>0)faces.push(a,b,c)
    else faces.push(a,c,b)
    if(faces.length>limit*3)fail('Mesh exceeds '+limit+' triangles at '+(faces.length/3)+'. Reduce detail or split the solid.')
  }
  const corners=[1,w,w+1,w*h,1+w*h,w+w*h,end]
  for(let z=0;z<d-1;z++)for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
    const u=x+y*w+z*w*h,sign=values[u]<0
    if(corners.every(v=>(values[u+v]<0)===sign))continue
    for(const tet of tets){
      inside.length=outside.length=0
      for(const o of tet)(values[u+o]<0?inside:outside).push(u+o)
      if(!inside.length||!outside.length)continue
      const dir=sub(coords(outside[0]),coords(inside[0])).map((v,i)=>v*step[i])
      if(inside.length===2){
        const [i,j]=inside,[k,l]=outside,a=crossing(i,k),b=crossing(i,l),c=crossing(j,l),e=crossing(j,k)
        face(a,b,c,dir);face(a,c,e,dir)
      }else{
        const [i]=inside.length===1?inside:outside,[j,k,l]=inside.length===1?outside:inside
        face(crossing(i,j),crossing(i,k),crossing(i,l),dir)
      }
    }
  }
  if(!faces.length)fail('Solid is empty at this grid size. Check the cut and wall thickness.')
  return checkedMesh(box(low,high),points,faces,edges)
}
function checkedMesh(bounds,points,faces,edges=new Map()){
  const positions=new Float32Array(points.length),normals=new Float32Array(points.length)
  for(let i=0;i<points.length;i++)positions[i]=(points[i]-bounds.center[i%3])/bounds.size[i%3]
  // Every shared edge must have exactly one forward and one reverse use.
  edges.clear()
  function record(a,b){
    const key=Math.min(a,b)*points.length+Math.max(a,b)
    edges.set(key,(edges.get(key)||0)+(a<b?1:65536))
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    record(a,b);record(b,c);record(c,a)
    const u=a*3,v=b*3,w=c*3
    const x=positions[v]-positions[u],y=positions[v+1]-positions[u+1],z=positions[v+2]-positions[u+2]
    const X=positions[w]-positions[u],Y=positions[w+1]-positions[u+1],Z=positions[w+2]-positions[u+2]
    const nx=y*Z-z*Y,ny=z*X-x*Z,nz=x*Y-y*X
    if(!nx&&!ny&&!nz)fail('Triangle '+(i/3)+' is below mesh precision. Increase the feature size.')
    for(const k of [u,v,w]){normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz}
  }
  for(const count of edges.values())if(count!==65537)fail('Open or reversed mesh edge. Change the profile or cut.')
  for(let i=0;i<normals.length;i+=3){
    const len=Math.hypot(normals[i],normals[i+1],normals[i+2])
    if(!len||!Number.isFinite(len))fail('Invalid surface normal at vertex '+(i/3)+'.')
    normals[i]/=len;normals[i+1]/=len;normals[i+2]/=len
  }
  return {bounds,mesh:{positions,normals,indices:new Uint32Array(faces)}}
}

const cache=new WeakMap()
export function compileSolid(solids,ref){
  if(!solids||typeof solids!=='object')fail('Missing solid library for '+ref+'.')
  let records=cache.get(solids)
  if(!records){records=new Map();cache.set(solids,records)}
  const old=records.get(ref)
  if(old&&old.deps.every(([id,row,key])=>solids[id]===row&&(key===null||key===JSON.stringify(row))))return old.compiled
  if(Object.hasOwn(solids,ref)&&solids[ref]?.data?.model){
    const row=solids[ref],compiled=modelSolid(row.data.model)
    if(records.size>=24)records.delete(records.keys().next().value)
    records.set(ref,{compiled,deps:[[ref,row,null]]})
    return compiled
  }
  const {make,dependencies}=plan(solids,ref),solid=make(),surface=sample(solid,normalDetail)
  const {bounds,inside,first}=surface
  let extra,requested
  const compiled={bounds,inside,first,mesh(detail=normalDetail){
    if(detail===normalDetail)return surface.mesh
    if(!Number.isInteger(detail)||detail<4||detail>64)fail('Grid detail '+detail+' must be an integer from 4 to 64.')
    if(requested!==detail){extra=sample(solid,detail).mesh;requested=detail}
    return extra
  }}
  const deps=Array.from(dependencies,([id,row])=>[id,row,Object.isFrozen(row)?null:JSON.stringify(row)])
  // Keep a bounded working set. A placed form holds its own shared binding.
  if(records.size>=24)records.delete(records.keys().next().value)
  records.set(ref,{compiled,deps})
  return compiled
}
