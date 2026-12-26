import {Euler,Quaternion,Vector3} from './vendor/three.module.min.js'
import {gazeAngles} from './express.js'

const rad=Math.PI/180, wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const limit=(x,b)=>Math.max(-b,Math.min(b,x)), unit=x=>Math.max(0,Math.min(1,x||0))
const ease=x=>{x=unit(x);return x*x*(3-2*x)}
const distance=(a,b)=>Math.hypot(wrap(a.yaw-b.yaw),a.pitch-b.pitch)

// Exact critically damped response. Keep the velocity through a change of target.
function follow(){
  let x,v=0,previous
  return (target,rate,dt)=>{
    // A frozen frame may still receive a new explicit pose. Otherwise keep
    // even a half-completed transition exactly where the clock stopped.
    if(dt===null&&Math.abs(target-previous)<1e-10)return x
    previous=target
    if(x==null||dt==null){v=0;return x=target}
    const d=wrap(x-target), k=v+rate*d, decay=Math.exp(-rate*dt)
    v=(v-rate*k*dt)*decay
    x=target+(d+k*dt)*decay
    if(Math.abs(x-target)+Math.abs(v)<1e-7){v=0;x=target}
    return x
  }
}

function aimBones(body){
  const {neck_01:neck,head,eye_l,eye_r}=body.bones
  if(!neck||!head)return ()=>0
  // Remove each bone's bind axes, including the loader's half-turn. The posed
  // spine is already turned by motion, so solve only the remaining rotation.
  const rootInv=body.root.getWorldQuaternion(new Quaternion()).invert()
  const bind=b=>b.getWorldQuaternion(new Quaternion()).premultiply(rootInv).normalize()
  const spineInv=bind(neck.parent).invert(),neckRest=bind(neck),headRest=bind(head)
  const headInv=headRest.clone().invert(), neckInv=neckRest.clone().invert()
  const eyes=[eye_l,eye_r].filter(Boolean).map(b=>({b,rest:bind(b),yaw:follow(),pitch:follow()}))
  const yaw=follow(),pitch=follow(), angles=new Euler(0,0,0,'YXZ')
  const parent=new Quaternion(),neckQ=new Quaternion(),headQ=new Quaternion(),eyeQ=new Quaternion()
  const direction=new Vector3(), pos=new Vector3(), target=new Vector3()
  let trailing=0
  return (p,aim,dt,dx,dy)=>{
    const f=p.face||{},j=p.joints||{},goal=f.gaze
    // Engine joints and voluntary head offsets arrive eased from the worker.
    // A new look (and the return from it) needs its own eye and head timing.
    trailing=goal ? .65 : Math.max(0,trailing-(dt||0))
    const move=trailing?dt:undefined
    const base=(p.yaw||0)+(j.torsoYaw||0)*rad,level=(p.pitch||0)+(j.torsoPitch||0)*rad
    const turn=base+limit(yaw(wrap(aim.headYaw-base),16,move),75*rad)
    const nod=level+limit(pitch(aim.headPitch-level,16,move),50*rad)
    headQ.setFromEuler(angles.set(nod,-turn,-(f.head?.tilt||0)*rad))
    neck.parent.getWorldQuaternion(parent)
    neckQ.copy(parent).multiply(spineInv).slerp(headQ,.36)
    neck.quaternion.copy(parent).invert().multiply(neckQ).multiply(neckRest)
    head.quaternion.copy(neckInv).multiply(neckQ.invert()).multiply(headQ).multiply(headRest)
    head.updateWorldMatrix(true,false)
    headQ.invert()
    direction.set(0,0,-1).applyEuler(angles.set(aim.pitch,-aim.yaw,0))
    let up=0
    for(const eye of eyes){
      // A point requires convergence. Angular wishes and the engine's gaze
      // have no depth. Use the common heading for a point behind the eyes.
      if(goal?.x!=null){
        pos.copy(eye.b.position).applyMatrix4(head.matrixWorld)
        target.copy(goal).sub(pos).normalize()
        if(target.dot(direction)<=0)target.copy(direction)
      }else target.copy(direction)
      const y=eye.yaw(Math.atan2(target.x,-target.z),83,move)
      const a=eye.pitch(Math.atan2(target.y,Math.hypot(target.x,target.z)),83,move)
      target.set(0,0,-1).applyEuler(angles.set(a,-y,0)).applyQuaternion(headQ)
      const horizontal=limit(Math.atan2(target.x,-target.z)+dx,28*rad)
      const vertical=limit(Math.atan2(target.y,Math.hypot(target.x,target.z)),25*rad)
      up+=vertical
      eyeQ.setFromEuler(angles.set(limit(vertical+dy,25*rad),-horizontal,0))
      eye.b.quaternion.copy(headInv).multiply(eyeQ).multiply(eye.rest)
    }
    return Math.abs(up)<1e-8?0:up/(eyes.length||1)
  }
}

function eyelids(name){
  // Different, repeatable physiological timing for each resident. Small
  // fixation corrections stay centred on the same commanded direction.
  let seed=73
  for(const c of name)seed=Math.imul(seed,31)+c.charCodeAt(0)
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const interval=()=>2.4+3.4*random()
  let wait=interval(),age=1,close=.065,open=.14,previous,anchor
  let dwell=.35,dx=0,dy=0
  const lids=follow()
  return (p,aim,dt,speech,steer,v)=>{
    const f=p.face||{},wink=v.eyeBlinkLeft||v.eyeBlinkRight
    const auto=!p.asleep&&f.blink!==false&&f.lids==null&&!wink
    if(dt>0&&auto){
      age+=dt
      wait-=dt*(speech?1.55:1)
      // An engine gaze can span many small snapshots. Measure the excursion
      // since the last fixation, ignoring slow turns and wraparound at ±π.
      if(!previous||distance(aim,previous)<.4*dt)anchor=aim
      const jump=distance(aim,anchor)>26*rad
      if(jump)anchor=aim
      if(wait<=0||jump&&age>.85){
        age=0;wait=interval();close=.055+.022*random();open=.115+.065*random()
      }
      if((dwell-=dt)<=0){
        dwell=.32+.98*random()
        dx=(random()-.5)*.32*rad;dy=(random()-.5)*.19*rad
      }
    }else{
      anchor=aim
      if(!auto){age=1;dx=dy=0}
    }
    previous=aim
    const up=steer(p,aim,dt,dx,dy)
    const held=lids(f.lids??0,f.lids?75:44,dt)
    for(const side of ['Left','Right']){
      const t=age-(side==='Left' ? .004 : 0)
      const blink=auto?ease(t/close)*(1-ease((t-close-.026)/open)):0
      const track=f.lids==null?unit(-up/(25*rad))*.34:0
      const shut=p.asleep?1:Math.max(held,v['eyeBlink'+side]||0,track+(1-track)*blink)
      v['eyeBlink'+side]=shut
      v['eyeWide'+side]=(1-shut)*Math.max(v['eyeWide'+side]||0,f.lids==null?unit(up/(25*rad))*.26:0)
      if(v['eyeSquint'+side])v['eyeSquint'+side]*=1-shut
    }
  }
}

const opening=/^(jawOpen|tongueOut|mouth(LowerDown|UpperUp|Stretch|Funnel|Pucker|Shrug)|viseme_(?!PP|sil))/
function articulate(v,sample){
  if(!sample)return
  // The soundtrack is already coarticulated. Only duck the competing
  // voluntary muscles, leaving smile corners and the sampled timing intact.
  const closed=unit(sample.viseme_PP),release=1-ease(closed/.98)
  if(closed)for(const key in v)if(opening.test(key))v[key]*=release
  for(const key in sample){
    if(key!=='jawOpen'&&!key.startsWith('viseme_'))continue
    if(closed>=.98&&opening.test(key))continue
    v[key]=Math.max(v[key]||0,sample[key])
  }
}

export function createFace(body,{name=''}={}){
  const steer=aimBones(body),blink=eyelids(name)
  const available=body.shapes&&new Set(body.shapes)
  let last={}
  return {update(p,info){
    const v={...p.face?.v},dt=info.alive?Math.max(0,info.dt||0):null
    blink(p,gazeAngles(p),dt,!!(info.mouth||p.speaking),steer,v)
    articulate(v,info.mouth?.shapes)
    for(const key in last)if(!(key in v))body.shape(key,0)
    for(const key in v){
      if(available&&!available.has(key)){delete v[key];continue}
      body.shape(key,unit(v[key]))
    }
    last=v
  }}
}
