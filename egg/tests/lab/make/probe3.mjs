// Sample the actual CPU palette and GPU fibre offsets on the dressed mesh.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {Vector3,Scene,Mesh,Quaternion} from '../../../web/vendor/three.module.min.js'
import {fixture,cases,pose,targets} from './gate2-poses.mjs'
import {contacts} from '../measure.mjs'

const root='work/g2/'
await mkdir(root,{recursive:true})
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  if(url.protocol!=='file:')throw Error('Local assets only')
  const file=url.pathname.split('/').pop()
  if(/^head-(leo|nia)\.glb$/.test(file))return new Response(await readFile('../share/person2/'+file))
  return new Response(await readFile(url))
}
const pair=await fixture(new Scene(),'casual',{createHair:null,skinMaterial:null})
const V=()=>new Vector3(),v=V(),delta=V()
for(const [i,person] of pair.entries()){
  const {n,b}=person,meshes=b.meshes.filter(m=>/^Near_(Arms|Shirt)$/.test(m.name))
  if(meshes.length!==2||!b.head)throw Error('Studio model or portrait missing')
  const head=b.head.meshes.find(m=>m.name==='Near_Neck')
  const points=[],origin=[],idx=new Map(),refs=[],faces=[],material=[]
  for(const m of meshes){
    const g=m.geometry,a=g.attributes.position,map=[]
    for(let j=0;j<a.count;j++){
      const p=V().fromBufferAttribute(a,j)
      const key=p.toArray().join(',')
      if(!idx.has(key)){idx.set(key,points.length);points.push(V());origin.push(p.toArray())}
      const id=idx.get(key)
      map.push(id);refs.push({m,j,id})
    }
    for(const j of g.index.array)faces.push(map[j])
    for(let i=0;i<g.index.count;i+=3)material.push(m.name==='Near_Arms'?0:1)
  }
  const at=name=>V().setFromMatrixPosition(b.bones[name].matrixWorld)
  const report={issues:[]},samples=[],payload=[]
  const joints=Object.fromEntries(Object.entries(b.bones).map(([k,bone])=>[k,at(k).toArray()]))
  const nearHead=head.geometry.attributes.position.count-48
  let neck
  function sample(label,contact){
    b.root.updateMatrixWorld(true)
    const used=new Set()
    let seam=0,neckGap=0
    for(const {m,j,id} of refs){
      Mesh.prototype.getVertexPosition.call(m,j,v)
      const {_musclea:a,_muscleb:c}=m.geometry.attributes
      for(const attr of [a,c])if(attr)v.addScaledVector(delta.fromBufferAttribute(attr,j),b.muscles.values[attr.getW(j)])
      m.applyBoneTransform(j,v).applyMatrix4(m.matrixWorld)
      if(used.has(id))seam=Math.max(seam,v.distanceTo(points[id]))
      else {points[id].copy(v);used.add(id)}
    }
    const throat=Array.from({length:48},(_,j)=>head.getVertexPosition(nearHead+j,V()).applyMatrix4(head.matrixWorld))
    if(!neck)neck=throat.map(p=>{
      let best=1,which=-1
      for(const [j,q] of points.entries())if(q.distanceToSquared(p)<best){best=q.distanceToSquared(p);which=j}
      return which
    })
    for(const [j,k] of neck.entries())neckGap=Math.max(neckGap,points[k].distanceTo(throat[j]))
    const angles={}
    for(const s of ['_l','_r'])for(const [k,a,c,d] of [['elbow','upperarm','lowerarm','hand'],['knee','thigh','calf','foot']]){
      const u=at(c+s).sub(at(a+s)),v=at(d+s).sub(at(c+s))
      angles[k+s]=Math.round(u.angleTo(v)*1800/Math.PI)/10
    }
    const array=new Float32Array(points.length*3)
    for(const [j,p] of points.entries())p.toArray(array,j*3)
    const m=meshes[0],morph={}
    for(const [key,j] of Object.entries(m.morphTargetDictionary))if(key.startsWith('body_'))morph[key.slice(5)]=m.morphTargetInfluences[j]
    payload.push(Buffer.from(array.buffer))
    const rig=meshes[0].skeleton
    const inverse=meshes[0].matrixWorld.clone().invert()
    const palette=rig.bones.map((bone,i)=>inverse.clone().multiply(bone.matrixWorld).multiply(rig.boneInverses[i]).toArray())
    samples.push({label,angles,morph,palette,contact,seamMm:seam*1000,neckMm:neckGap*1000})
  }
  sample('Bind')
  for(const test of cases){
    const p=pose(person,test,i,report)
    const c=contacts(b)
    c.sample(targets(p,test[2],test[3],b),0)
    sample(test[0],c.result().max)
  }
  const name=root+n.toLowerCase()
  await writeFile(name+'-pose.bin',Buffer.concat(payload))
  await writeFile(name+'-pose.json',JSON.stringify({origin,faces,material,joints,samples,report}))
  console.log(n,points.length,faces.length/3,report.issues,'max clothing, neck gap mm',
    Math.max(...samples.map(s=>s.seamMm)),Math.max(...samples.map(s=>s.neckMm)))
  b.dispose()
}
