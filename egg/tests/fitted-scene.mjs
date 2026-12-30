import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Vector3} from '../web/vendor/three.module.min.js'
import {loadHuman} from '../web/human.js'
import {bodyPose,looseHands} from '../web/bodies.js'
import {publicView} from '../web/public-view.js'
import {personSnapshot,serializeSnapshot} from '../web/snapshot.js'

// Match the scene packet shared by Studio, New screen and Director.
export function fittedScene(people){
  const snap={people:Object.fromEntries(Object.entries(people).map(([name,p])=>[name,personSnapshot(p)]))}
  return JSON.parse(serializeSnapshot(publicView('A',{snap}))).snap.people
}
export function poseFitted(b,motion,p,info){
  let pose=looseHands(bodyPose(fittedScene({[info.name]:p})[info.name],1))
  if(b.stand)pose=b.stand(pose,info)
  motion.update(pose,info)
  b.root.updateMatrixWorld(true)
  return pose
}

// Only the file and bitmap transports change. The detailed rig and its
// landmarks are loaded by the same loader as in the three windows.
export async function loadFitted(name){
  const request=globalThis.fetch
  globalThis.self=globalThis
  globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args)}}
  globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}})
  globalThis.fetch=async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    return new Response(await readFile(url))
  }
  try{return await loadHuman(name.toLowerCase(),{},{createHead:null,createHair:null,skinMaterial:null})}
  finally{globalThis.fetch=request}
}

export function fittedSurface(b,mesh,bone,mark,radius){
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  const index=b.skeleton.bones.indexOf(b.bones[bone])
  const bind=b.skeleton.boneInverses[index].clone().invert()
  const target=new Vector3().fromArray(b.marks[mark]).applyMatrix4(bind)
  const ids=[],v=new Vector3()
  for(let i=0;i<position.count;i++){
    let weight=0
    for(let j=0;j<4;j++)if(skinIndex.getComponent(i,j)===index)weight+=skinWeight.getComponent(i,j)
    if(weight>=.5&&v.fromBufferAttribute(position,i).distanceTo(target)<=radius)ids.push(i)
  }
  return ids
}
