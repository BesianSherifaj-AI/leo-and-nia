// Adapter for an immutable library solid. Shapes, contacts and slices use the same vertices.
import {bounds,sub,mul,shade,unit,xyz,fail,MAX_TRI,unpack} from './modellerMesh.js'
import {tree} from './modellerInspect.js'
export function modelSolid(model){
  const {parts}=model
  if(!Array.isArray(parts)||!parts.length||parts.length>96)fail('Invalid Model layers.')
  const box=bounds(parts),{center,size}=box,scale=size.map(x=>x/100)
  const fitted={lo:mul(scale,-.5),hi:mul(scale,.5),size:scale,center:[0,0,0]}
  if(size.some(v=>!Number.isFinite(v)||v<=0))fail('Invalid Model size.')
  let near,far,hits
  const local=point=>point.map((x,i)=>(x-center[i])/size[i])
  function mesh(light){
    const list=parts.map(q=>shade(q,light)),n=list.reduce((s,q)=>s+q.positions.length,0)
    const count=list.reduce((s,q)=>s+q.indices.length,0)
    if(count>MAX_TRI*3)fail('Model exceeds 20000 faces.')
    const positions=new Float32Array(n),normals=new Float32Array(n),colors=new Float32Array(n),indices=new Uint32Array(count),uv=new Float32Array(n*2/3)
    let v=0,k=0
    list.forEach((m,i)=>{
      const rgb=[1,3,5].map(j=>(parseInt(parts[i].finish.color.slice(j,j+2),16)/255)**2.2)
      for(let j=0;j<m.positions.length;j+=3){
        const p=xyz(m.positions,j/3),a=xyz(m.normals,j/3)
        positions.set(local(p),j+v);colors.set(rgb,j+v)
        normals.set(unit(a.map((x,b)=>x*size[b])),j+v)
        const axis=a.map(Math.abs),major=axis.indexOf(Math.max(...axis))
        uv.set([p[(major+1)%3]/20,p[(major+2)%3]/20],(v+j)*2/3)
      }
      for(const id of m.indices)indices[k++]=v/3+id
      v+=m.positions.length
    })
    return {positions,normals,indices,colors,uv,detail:32,cell:box.span/3200}
  }
  function tests(){
    return hits??=parts.map(part=>{
      const {p,ix}=unpack(part)
      for(let i=0;i<p.length;i++)p[i]=(p[i]-center[i%3])/size[i%3]
      return tree(p,ix)
    })
  }
  function inside(x,y,z){
    if(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>.5000001)return false
    return tests().some(hit=>{const r=hit([x,y,z],[1,.037,.073]);return r.side<0||r.t<1e-7})
  }
  const solid={bounds:fitted,inside,first(start,delta){
    if(inside(...start))return 0
    let t=Infinity
    for(const hit of tests())t=hit(start,delta,t).t
    return t<=1.00000001?Math.min(t,1):null
  },mesh(detail=32){return detail<24?far??=mesh(true):near??=mesh(false)}}
  return solid
}
export function modelField(model){
  const solid=modelSolid(model),{bounds}=solid
  // Legacy workshop assemblies also accept a custom mesh as one of their parts.
  const feature=Math.max(...bounds.size)/32
  return {bounds,feature,field:(x,y,z)=>solid.inside(...[x,y,z].map((v,i)=>v/bounds.size[i]))?-feature:feature,
    fitted:{...solid,mesh:solid.mesh()}}
}
