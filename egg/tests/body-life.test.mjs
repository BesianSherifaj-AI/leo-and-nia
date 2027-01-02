// The body's own life: what physiology does without any decision.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {createFace} from '../web/face.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {movementRig} from './lab/movement-rig.mjs'

const dt=1/60
export async function stage(name,setup){
  const s=createWorld(),p=s.people[name],body=await movementRig(name)
  for(const [n,q] of Object.entries(s.people))if(n!==name)Object.assign(q,{away:true})
  for(const m of Object.values(s.minds))m.mood??={energy:70,fun:70,social:70,create:70}
  setup?.(s,p);snapPose(s,name)
  body.model.userData.fit={studio:true};body.shapes=[]
  const motion=createMotion(body,{defer:true}),face=createFace(body,{name}),info={dt,t:0,alive:true,name,s}
  const at=bone=>new Vector3().setFromMatrixPosition(body.bones[bone].matrixWorld)
  const frame=()=>{
    tick(s,dt);info.t=s.time
    motion.update(p,info);face.update(p,info);body.settle(p);motion.finish(p,info)
    body.root.updateMatrixWorld(true)
  }
  return {s,p,body,at,frame}
}

for(const name of ['Leo','Nia'])test(name+' walks between places without the trunk being thrown about',async()=>{
  for(const ops of [['kitchen','door'],['lamp','chest'],['piano','table'],['board','computer']]){
    const {s,p,at,frame}=await stage(name)
    enqueue(s,name,ops.map(target=>({op:'approach',target})))
    let last,was,worst=0,when=0
    for(let i=0;i<1200&&(p.action||p.queue.length);i++){
      frame()
      const q=at('pelvis'),v=last&&q.clone().sub(last)
      // The change of the step of one picture to the next, in metres.
      if(was&&v.distanceTo(was)>worst){worst=v.distanceTo(was);when=s.time}
      last=q;was=v
    }
    assert.ok(!p.action&&!p.queue.length,ops+' arrived')
    assert.ok(worst<.14,ops+' threw the pelvis '+(worst*1000).toFixed()+' mm in one picture at '+when.toFixed(2)+' s')
  }
})
