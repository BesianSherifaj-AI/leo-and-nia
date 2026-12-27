import {test} from 'node:test'
import assert from 'node:assert/strict'
import {activity} from './lab/movement-live.mjs'
import {fittedRig} from './lab/movement-eyes.mjs'
import {createMotion} from '../web/motion.js'
import {createFace} from '../web/face.js'
import {gazeAngles} from '../web/express.js'
import {Vector3,Euler} from '../web/vendor/three.module.min.js'

const dt=1/60,names=['Leo','Nia']
async function boxer(name){
  const b=await fittedRig(name),motion=createMotion(b),face=createFace(b,{name})
  const bone=k=>b.bones[k].getWorldPosition(new Vector3())
  return (s,frame)=>{
    const p=s.people[name],info={s,dt,name,t:s.time,alive:true}
    motion.update(p,info);face.update(p,info);b.settle(p);b.root.updateMatrixWorld(true)
    const eye=bone('eye_l').lerp(bone('eye_r'),.5)
    const a=gazeAngles(p,eye)
    const head=new Vector3(0,.001,.092).applyEuler(new Euler(a.headPitch,-a.headYaw,0,'YXZ')).add(eye)
    const gloves=[p.left,p.hand].map(h=>new Vector3().copy(h))
    if(frame===50||frame>=269&&frame<=275){
      const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw),{left,right}=p.feet
      assert.ok((left.x-right.x)*sn-(left.z-right.z)*cs>.18)
      for(const [i,k] of ['_l','_r'].entries()){
        const glove=gloves[i],elbow=bone('lowerarm'+k)
        const knee=bone('calf'+k),flex=bone('foot'+k).sub(knee).angleTo(knee.sub(bone('thigh'+k)))
        const lateral=(elbow.x-p.x)*cs+(elbow.z-p.z)*sn
        const palm=new Vector3().fromArray(b.marks['palm'+k]).applyMatrix4(b.bones['hand'+k].matrixWorld)
        const cheek=eye.y-glove.y,space=head.distanceTo(glove)-.265
        const where=name+k+' at frame '+frame
        assert.ok(cheek>.035&&cheek<.085,where+' cheek '+cheek)
        assert.ok(space>.095&&space<.14,where+' clearance '+space)
        assert.ok(Math.abs(lateral)<.275&&elbow.y<glove.y-.18,where+' elbow')
        assert.ok(flex>.15&&flex<.95,where+' knee '+flex)
        assert.ok(palm.distanceTo(glove)<.012,where+' palm')
      }
    }
    return {head,gloves}
  }
}

test('chosen high guards clear both fitted helmets and all four gloves through release',async t=>{
  const {s,step}=activity('arena'),rigs=await Promise.all(names.map(boxer))
  let pad=Infinity,head=Infinity
  for(let frame=1;frame<=1260;frame++){
    step(1)
    const poses=rigs.map(update=>update(s,frame)),all=poses.flatMap(p=>p.gloves)
    for(const [i,h] of all.entries()){
      for(const o of all.slice(i+1))pad=Math.min(pad,h.distanceTo(o)-.224)
      for(const p of poses)head=Math.min(head,h.distanceTo(p.head)-.265)
    }
  }
  t.diagnostic('Minimum clearance in mm, glove '+(pad*1000).toFixed(1)+', helmet '+(head*1000).toFixed(1))
  assert.ok(head>=0&&pad>=0)
})

