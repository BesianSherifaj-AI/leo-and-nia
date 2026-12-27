// Capture actual rig matrices. Never read a running world or save.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {Scene,Matrix4,Vector3,Quaternion} from '../../../../web/vendor/three.module.min.js'
import {fixture,cases,pose,controller} from '../gate2-poses.mjs'
import assert from 'node:assert/strict'
const original=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return original(r)
  assert.equal(url.protocol,'file:')
  const file=url.pathname.split('/').at(-1)
  const frozen=file.match(/^(body|head)-(leo|nia)\.glb$/)
  return new Response(await readFile(frozen?'../share/person2/'+frozen[1]+'2-'+frozen[2]+'.glb':url))
}
const dir='work/w1/'
await mkdir(dir,{recursive:true})
const people=await fixture(new Scene(),'casual',{createHair:null,createHead:null})
for(const [index,person] of people.entries()){
  const b=person.b,rig=b.skeleton
  const collect=()=>{
    b.root.updateMatrixWorld(true)
    const inverse=b.model.matrixWorld.clone().invert()
    return rig.bones.map((bone,k)=>new Matrix4().copy(inverse).multiply(bone.matrixWorld).multiply(rig.boneInverses[k]).toArray())
  }
  const report={issues:[]},samples={}
  controller(person)
  for(const side of ['l','r']){
    const arm=b.bones['upperarm_'+side],fore=b.bones['lowerarm_'+side]
    const v=fore.position.clone().applyQuaternion(arm.quaternion).normalize()
    const parent=arm.parent.getWorldQuaternion(new Quaternion())
    const aim=new Vector3(side==='l'?-.7:.7,-.714,0).applyQuaternion(parent.invert()).normalize()
    arm.quaternion.premultiply(new Quaternion().setFromUnitVectors(v,aim))
  }
  samples.A=collect()
  for(const entry of cases){
    pose(person,entry,index,report)
    samples[entry[0]]=collect()
  }
  await writeFile(dir+b.who+'-rig.json',JSON.stringify({names:rig.bones.map(bone=>bone.name),samples}))
  console.log(b.who,rig.bones.length,Object.keys(samples).length,report.issues)
  b.dispose()
}
