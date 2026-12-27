import {tick} from '../../web/engine.js'
import {movementRig} from './movement-rig.mjs'
import {activity,jobs} from './movement-live.mjs'
import {scenario} from './movement-scenes.mjs'
import {createMotion} from '../../web/motion.js'
import {createFace} from '../../web/face.js'
import {Vector3} from '../../web/vendor/three.module.min.js'

// World acceleration of each articulated chain, including the two frames
// either side of a transition. Do not discard strikes or contact impulses.
const names=['head','neck_01','spine_03','pelvis',...['l','r'].flatMap(k=>
  ['foot','ball','calf','thigh','clavicle','upperarm','lowerarm','hand'].map(part=>part+'_'+k))]
const dt=1/60
export async function accelerations(job,name){
  const sim=name?scenario(job,name):activity(job),{s,p}=sim
  const n=name||sim.n,body=await movementRig(n)
  body.model.userData.fit={studio:true};body.shapes=[]
  const motion=createMotion(body,{defer:true}),face=createFace(body,{name:n})
  const states=names.map(k=>({k,bone:body.bones[k],v:new Vector3(),x:new Vector3(),peak:0,count:0}))
  const v=new Vector3(),x=new Vector3(),info={dt,t:0,alive:true,name:n,s}
  const frames=sim.frames||({hug:230,'shoulder touch':150,'high five':98,handshake:170,walk:210,run:130,lie:240,turn:120})[job]||1200
  for(let i=0;i<=frames;i++){
    if(i)name?tick(s,dt):sim.step(1)
    info.t=s.time
    motion.update(p,info);face.update(p,info);body.settle(p);motion.finish(p,info)
    body.root.updateMatrixWorld(true)
    for(const b of states){
      x.setFromMatrixPosition(b.bone.matrixWorld)
      v.subVectors(x,b.x).divideScalar(dt)
      if(i>1){
        const a=v.distanceTo(b.v)/dt
        if(a>90)b.count++
        if(a>b.peak){b.peak=a;b.at=i-1}
      }
      b.x.copy(x);b.v.copy(v)
    }
  }
  return states.sort((a,b)=>b.peak-a.peak).map(({k,count,peak,at})=>({k,count,peak:Math.round(peak),at}))
}
if(import.meta.main){
  const args=process.argv.slice(2)
  const list=args.length?args:[...jobs,'hug','high five','shoulder touch','handshake','lie','walk','run','turn']
  for(const key of list){
    const [job,name]=key.split('/')
    const out=await accelerations(job,name)
    console.log(key,...out.filter((b,i)=>!i||b.count).map(b=>b.k+'='+b.peak+'@'+b.at+'x'+b.count))
  }
}
