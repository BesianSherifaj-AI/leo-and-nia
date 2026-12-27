// CPU only, from repo root: node --single-threaded egg/tests/lab/make/arm-grid4.mjs
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {Scene,Vector3,Quaternion,Matrix4,Mesh} from '../../../web/vendor/three.module.min.js'
import {fixture} from './gate2-poses.mjs'
import {createArms} from '../../../web/arms.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  if(url.protocol!=='file:')throw Error('Local assets only')
  return new Response(await readFile(url))
}

const V=(...v)=>new Vector3(...v),Q=()=>new Quaternion(),rad=Math.PI/180
const at=bone=>V().setFromMatrixPosition(bone.matrixWorld)
const down=V(0,-1,0),front=V(0,0,-1),X=V(1,0,0)
const keys=['_l','_r']
function frame(x,y){
  const z=V().crossVectors(x,y).normalize()
  return Q().setFromRotationMatrix(new Matrix4().makeBasis(x,V().crossVectors(z,x),z))
}
function target(b,k,plane,raise,flex,palm){
  const sign=k==='_l'?-1:1,side=sign<0?'left':'right'
  const shoulder=b.bones['upperarm'+k],elbow=b.bones['lowerarm'+k],wrist=b.bones['hand'+k]
  const lift=Q().setFromAxisAngle(plane==='side'?V(0,0,sign):X,raise*rad)
  const both=lift.clone().multiply(Q().setFromAxisAngle(X,flex*rad))
  const up=down.clone().applyQuaternion(lift),fore=down.clone().applyQuaternion(both)
  const normal=(palm==='inward'?V(-sign,0,0):front.clone()).applyQuaternion(both)
  const local=V().fromArray(b.marks['palmNormal'+k]).normalize()
  const along=b.rest['middle_01'+k].p.clone().projectOnPlane(local).normalize()
  const handQ=frame(fore,normal).multiply(frame(along,local).invert())
  const offset=V().fromArray(b.marks['palm'+k]).applyQuaternion(handQ)
  const reach=up.clone().multiplyScalar(elbow.position.length()).addScaledVector(fore,wrist.position.length())
  // End 6.5 mm inside the reach envelope at extension. Repeatedly targeting
  // full reach would make the soft shoulder glide chase its own displacement.
  if(!flex)reach.addScaledVector(up,-.0065)
  const pole=flex?up.clone().projectOnPlane(reach.clone().normalize()).normalize():front.clone().negate().applyQuaternion(lift)
  return {k,side,shoulder,elbow,wrist,up,fore,normal,local,handQ,reach,pole,offset}
}

// Solve with the production clavicle and twist controls. Converge the endpoint
// as the socket moves, then remove only the residual swing of each link.
// This also permits exact extension despite the solver's soft reach limit.
function pose(b,arms,goals){
  const p={yaw:0,x:0,y:0,z:0,motor:{},elbows:{}}
  for(const g of goals)p.motor[g.side]={busy:true,normal:g.normal,musicAim:g.fore}
  for(let i=0;i<10;i++){
    for(const g of goals){
      const socket=i?at(g.shoulder):b.rest[g.shoulder.name].at.clone()
      p[g.side==='left'?'left':'hand']=socket.clone().add(g.reach).add(g.offset)
      p.elbows[g.side]=socket.addScaledVector(g.pole,.16)
    }
    arms.update(p,{dt:0})
    for(const g of goals)g.shoulder.updateWorldMatrix(true,true)
  }
  for(const {shoulder,elbow,wrist,up,fore,handQ} of goals){
    for(const [bone,child,dir] of [[shoulder,elbow,up],[elbow,wrist,fore]]){
      const swing=Q().setFromUnitVectors(at(child).sub(at(bone)).normalize(),dir)
      const world=swing.multiply(bone.getWorldQuaternion(Q()))
      bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(world))
      bone.updateWorldMatrix(false,true)
    }
    wrist.quaternion.copy(elbow.getWorldQuaternion(Q()).invert().multiply(handQ))
  }
  b.root.updateMatrixWorld(true)
  // Settle muscle filters against the posed skeleton before sampling fibres.
  for(let i=0;i<110;i++)b.muscles.update(1/60,p)
  b.root.updateMatrixWorld(true)
}

function sampleMesh(b){
  const m=b.meshes.find(o=>o.name==='Near_Arms'),g=m.geometry,attrs=g.attributes
  const v=V(),delta=V(),byPosition=new Map(),ids=[],refs=[],points=[]
  for(let j=0;j<attrs.position.count;j++){
    const key=v.fromBufferAttribute(attrs.position,j).toArray().join(',')
    if(!byPosition.has(key)){byPosition.set(key,points.length);points.push(V());refs.push(j)}
    ids.push(byPosition.get(key))
  }
  function skin(){
    for(let i=0;i<points.length;i++){
      const j=refs[i],v=points[i]
      Mesh.prototype.getVertexPosition.call(m,j,v)
      for(const attr of [attrs._musclea,attrs._muscleb])if(attr)
        v.addScaledVector(delta.fromBufferAttribute(attr,j),b.muscles.values[attr.getW(j)])
      m.applyBoneTransform(j,v).applyMatrix4(m.matrixWorld)
      if(!Number.isFinite(v.lengthSq()))throw Error('Non-finite skin')
    }
  }
  skin()
  const bind=points.map(v=>v.clone()),regions={}
  for(const k of keys){
    const elbow=at(b.bones['lowerarm'+k])
    const axis=at(b.bones['hand'+k]).sub(elbow),len=axis.length()
    regions[k]={elbow:[],forearm:[],axis:axis.normalize(),len,origin:elbow}
  }
  const faces=[],edges=new Map(),tri=g.index.array
  for(let i=0;i<tri.length;i+=3){
    const a=ids[tri[i]],c=ids[tri[i+1]],d=ids[tri[i+2]]
    const face={a,c,d,n:V()}
    faces.push(face)
    for(const [j,h] of [[a,c],[c,d],[d,a]]){
      const id=Math.min(j,h)*points.length+Math.max(j,h)
      if(edges.has(id)){edges.get(id).adj=face;continue}
      const mid=points[j].clone().lerp(points[h],.5),r=regions[mid.x<0?'_l':'_r']
      const edge={j,h,first:face,rest:points[j].distanceTo(points[h]),r}
      edges.set(id,edge)
      const vec=mid.sub(r.origin),u=vec.dot(r.axis)/r.len
      if(edge.rest>=.0005&&vec.addScaledVector(r.axis,-u*r.len).length()<.10){
        if(u>=-.23&&u<.23)r.elbow.push(edge)
        if(u>=.23&&u<.90)r.forearm.push(edge)
      }
    }
  }
  function measure(group){
    const scale=[],angles=[],growth=[]
    for(const {j,h,rest,first,adj} of group){
      const d=points[j].distanceTo(points[h])
      scale.push(d/rest)
      growth.push(1000*(d-rest))
      if(adj)angles.push(first.n.angleTo(adj.n)/rad)
    }
    for(const a of [scale,angles])a.sort((x,y)=>x-y)
    const p=(a,q)=>a[Math.floor((a.length-1)*q)]
    return {edges:scale.length,maxGrowthMm:Math.max(...growth),ratio01:p(scale,.01),ratio99:p(scale,.99),ratioMax:scale.at(-1),
      crease95:p(angles,.95),creaseMax:angles.at(-1),over90:angles.filter(x=>x>90).length}
  }
  return ()=>{
    skin()
    for(const {a,c,d,n} of faces)n.subVectors(points[c],points[a]).cross(v.subVectors(points[d],points[a])).normalize()
    for(const r of Object.values(regions))r.maxEdgeGrowthMm=0
    for(const {j,h,rest,r} of edges.values()){
      const d=1000*(points[j].distanceTo(points[h])-rest)
      if(d>r.maxEdgeGrowthMm){
        r.maxEdgeGrowthMm=d
        r.worst={vertex:[refs[j],refs[h]],bindMid:bind[j].clone().lerp(bind[h],.5).toArray(),bindMm:1000*rest}
      }
    }
    return Object.fromEntries(keys.map(k=>{
      const r=regions[k]
      return [k,{maxEdgeGrowthMm:r.maxEdgeGrowthMm,worst:r.worst,elbow:measure(r.elbow),forearm:measure(r.forearm)}]
    }))
  }
}

// Parallel transport removes the expected swing between neighboring elevations.
// Each remaining roll is a signed axial change in degrees, including helpers.
function angles(b,g,prev){
  const {k,shoulder,elbow,wrist,local,normal}=g
  const upper=at(elbow).sub(at(shoulder)),lower=at(wrist).sub(at(elbow))
  const lengthErrorMm=1000*Math.max(Math.abs(upper.length()-elbow.position.length()),Math.abs(lower.length()-wrist.position.length()))
  const n=local.clone().applyQuaternion(wrist.getWorldQuaternion(Q()))
  const joints={upperarm:upper,upperarm_twist:upper,lowerarm:lower,lowerarm_twist:lower,hand:lower}
  const step={}
  for(const [id,axis] of Object.entries(joints)){
    axis.normalize()
    const q=b.bones[id+k].getWorldQuaternion(Q()),old=prev[id]
    if(old){
      const swing=Q().setFromUnitVectors(old.axis,axis)
      const turn=q.clone().multiply(swing.multiply(old.q).invert())
      const angle=2*Math.atan2(axis.dot(V(turn.x,turn.y,turn.z)),turn.w)
      step[id]=Math.atan2(Math.sin(angle),Math.cos(angle))/rad
    }
    const localQ=b.bones[id+k].quaternion.clone()
    if(old&&id.endsWith('_twist'))step[id+'_local']=old.localQ.angleTo(localQ)/rad
    prev[id]={axis,q,localQ}
  }
  return {raise:down.angleTo(upper)/rad,flex:upper.angleTo(lower)/rad,palmError:n.angleTo(normal)/rad,
    aimError:Math.max(upper.angleTo(g.up),lower.angleTo(g.fore))/rad,lengthErrorMm,step}
}

const report={method:'Static matched controls. Inward and forward are arms-down normals transported with lift and flexion. Step is world axial change from previous raise after removing swing, except *_local is absolute relative helper quaternion change. Angles in degrees. Ratios against loaded bind. Crease is dihedral across welded edges >=0.5 mm. Elbow and forearm intervals on bind forearm axis are [-.23,.23) and [.23,.90).',bind:{},rows:[]}
for(const {n,b} of await fixture(new Scene(),'casual',{createHair:null,skinMaterial:null})){
  if(!b.model.userData.fit?.studio||!b.head)throw Error('Expected both Studio bodies and portraits')
  b.root.updateMatrixWorld(true)
  const measure=sampleMesh(b)
  report.bind[n]=measure()
  for(const plane of ['side','forward'])for(const flex of [0,45,90])for(const palm of ['inward','forward']){
    const arms=createArms(b),prev={_l:{},_r:{}}
    for(const raise of [60,90,120,150,175]){
      const goals=keys.map(k=>target(b,k,plane,raise,flex,palm))
      pose(b,arms,goals)
      const mesh=measure(),row={body:n,plane,raise,flex,palm}
      for(const g of goals)row[g.k]={...angles(b,g,prev[g.k]),...mesh[g.k]}
      report.rows.push(row)
    }
  }
  b.dispose()
}
const flat=report.rows.flatMap(row=>keys.map(k=>({row,...row[k]})))
const max=f=>Math.max(...flat.map(f))
report.summary={poses:report.rows.length,arms:flat.length,raiseError:max(s=>Math.abs(s.raise-s.row.raise)),
  flexError:max(s=>Math.abs(s.flex-s.row.flex)),aimError:max(s=>s.aimError),palmError:max(s=>s.palmError),
  lengthErrorMm:max(s=>s.lengthErrorMm),maxStep:max(s=>Math.max(0,...Object.values(s.step).map(Math.abs))),
  helperStep:max(s=>Math.max(0,s.step.upperarm_twist_local||0,s.step.lowerarm_twist_local||0)),
  maxEdgeGrowthMm:max(s=>s.maxEdgeGrowthMm)}
for(const zone of ['elbow','forearm']){
  report.summary[zone]=Object.fromEntries(['maxGrowthMm','ratio99','ratioMax','crease95','creaseMax','over90'].map(m=>[m,max(s=>s[zone][m])]))
}
const output=JSON.stringify(report,(k,v)=>{
  if(typeof v!=='number')return v
  if(!Number.isFinite(v))throw Error('Non-finite '+k)
  return +v.toFixed(6)
})
await mkdir('work/g4',{recursive:true})
await writeFile('work/g4/grid4.json',output)
console.log(JSON.parse(output).summary)
const s=report.summary
if(s.poses!==120||Math.max(s.raiseError,s.flexError,s.palmError,s.aimError,s.lengthErrorMm)>.01||
   flat.some(a=>!a.elbow.edges||!a.forearm.edges))throw Error('Grid or rig mismatch')
if(s.elbow.over90||s.forearm.over90)throw Error('Folded skin in the arm sweep')
