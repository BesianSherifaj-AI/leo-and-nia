import {readFile} from 'node:fs/promises'
import {Matrix4,Vector3} from '../../web/vendor/three.module.min.js'
import {movementRig} from './movement-rig.mjs'
import {bodyPose} from '../../web/bodies.js'
import {createMotion} from '../../web/motion.js'
import {createFace} from '../../web/face.js'
import {eyePoint} from '../../web/senses.js'
import {body} from '../../web/framing.js'
import {scenario} from './movement-scenes.mjs'
import {tick} from '../../web/engine.js'
import {activity,jobs} from './movement-live.mjs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

// Match head.js and fitPortrait without loading textures. Read the inverse
// binds independently so the reference does not share the predictor's data.
async function glb(name){
  const bytes=await readFile(new URL('../../web/models/'+name+'.glb',import.meta.url))
  const end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  const skin=doc.skins[0],a=doc.accessors[skin.inverseBindMatrices],v=doc.bufferViews[a.bufferView]
  const off=end+8+(v.byteOffset||0)+(a.byteOffset||0)
  return {fit:doc.scenes[0].extras?.fit,inverse(k){
    const j=skin.joints.findIndex(i=>doc.nodes[i].name===k)
    if(j<0)throw Error('missing '+name+' '+k)
    return new Matrix4().fromArray(new Float32Array(bytes.buffer,bytes.byteOffset+off+j*64,16))
  }}
}
export async function fittedRig(n){
  const b=await movementRig(n),id=b.who,head=await glb('head-'+id)
  const {fit}=await glb('body-'+id)
  b.model.userData.fit=fit
  b.shapes=[]
  for(const k of ['eye_l','eye_r']){
    const eye=b.bones[k]
    eye.position.setFromMatrixPosition(head.inverse(k).invert()).applyMatrix4(head.inverse('head')).multiplyScalar(fit.portraitScale)
    b.rest[k].p.copy(eye.position)
    eye.getWorldPosition(b.rest[k].at)
  }
  return b
}
export async function measureEyes(job,size=1,frames=1200){
  const extra=['crouch','bow','fall','balance','twist','side','jump'].includes(job)
  const {p,s,n='Leo',step=()=>tick(s,1/60)}=extra?scenario(job,'Leo'):activity(job)
  const b=await fittedRig(n)
  const m=createMotion(b),face=createFace(b,{name:n}),v=new Vector3(),right=new Vector3()
  const info={dt:1/60,t:0,alive:true,name:n,s}
  s.cast??={};s.cast[n]??={};s.cast[n].look={...s.cast[n].look,size}
  b.root.scale.setScalar(size)
  let peak=0,steady=0,frame=0,camera=0,prev
  for(let i=0;i<=frames;i++){
    if(i)step(1)
    const q=bodyPose(p,size)
    info.t=s.time
    m.update(q,info);face.update(q,info);b.settle(q)
    b.bones.eye_l.getWorldPosition(v).lerp(b.bones.eye_r.getWorldPosition(right),.5)
    const e=eyePoint(s,n),c=body(s,n).eye
    const error=v.distanceTo(e)
    if(!Number.isFinite(error))throw Error(job+' invalid eye')
    if(error>peak){peak=error;frame=i}
    if(prev&&v.distanceTo(prev)<.004)steady=Math.max(steady,error)
    camera=Math.max(camera,Math.hypot(v.x-c[0],v.y-c[1],v.z-c[2]))
    ;(prev??=new Vector3()).copy(v)
  }
  return {job,n,size,steady,peak,camera,frame}
}
if(import.meta.main){
  const root=process.argv[2]||'egg'
  if(resolve(root)!==resolve(fileURLToPath(new URL('../../',import.meta.url)))){
    const {pathToFileURL}=await import('node:url')
    const other=await import(pathToFileURL(resolve(root,'tests/lab/movement-eyes.mjs')))
    await run(other.measureEyes)
  }else await run(measureEyes)
}
async function run(measure){
  const list=process.argv.slice(3)
  const mm=v=>(v*1000).toFixed(2)
  for(const job of list.length?list:[...jobs,'crouch','bow','fall','balance','twist','side','jump','lie','walk','run','turn','hug','high five','shoulder touch','idle']){
    const r=await measure(job)
    console.log(job,r.n,'stable',mm(r.steady),'peak',mm(r.peak),'camera',mm(r.camera),'mm @',r.frame)
  }
}
