import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {movementRig} from './lab/movement-rig.mjs'
import {createMotion} from '../web/motion.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {segmentDistance2} from '../web/limits.js'
import {hugContact,resolvePartners} from '../web/motion/partner.js'

const names=['Leo','Nia'],dt=1/60
function pair(kind,d){
  const s=createWorld()
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI})
    snapPose(s,n)
    const to=names[1-i]
    enqueue(s,n,[kind==='legacy'?{op:'highfive',target:to}:{op:'greet',kind,to}])
  }
  return s
}
const at=(r,k)=>new Vector3().setFromMatrixPosition(r.bones[k].matrixWorld)
function limbs(r){
  const arms=[]
  for(const side of ['_r','_l']){
    const e=at(r,'lowerarm'+side),w=at(r,'hand'+side)
    // Forearms taper towards the wrist crease.
    const lower=e.clone().lerp(w,.76)
    arms.push([at(r,'upperarm'+side),e,.047],[e,lower,.039],[lower,w,.023])
  }
  return arms
}
for(const [kind,d] of [['handshake',.86],['high five',.86],['hug',.53],['hug',.594],['shoulder touch',.58],['legacy',1.05]]){
  test(kind+' at '+d+' m meets on both production binds and releases',async t=>{
    const s=pair(kind,d),rigs=await Promise.all(names.map(movementRig)),motions=rigs.map(r=>createMotion(r))
    let frames=0,error=0,armGap=Infinity,headGap=Infinity,torsoGap=Infinity
    for(let j=0;j<165;j++){
      tick(s,dt)
      const people=names.map(n=>s.people[n])
      for(const [i,p] of people.entries()){
        motions[i].update(p,{dt,alive:false,s,name:names[i]})
        rigs[i].root.updateMatrixWorld(true)
      }
      if(people.every(p=>!p.action))break
      if(!people.every(p=>p.action))continue
      const [a,b]=rigs.map(limbs)
      for(const u of a)for(const v of b)armGap=Math.min(armGap,Math.sqrt(segmentDistance2(u[0],u[1],v[0],v[1]))-u[2]-v[2])
      headGap=Math.min(headGap,at(rigs[0],'head').distanceTo(at(rigs[1],'head'))-.222)
      const [lo,hi]=['pelvis','spine_03'].map(k=>rigs.map(r=>at(r,k)))
      torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(lo[0],hi[0],lo[1],hi[1]))-.274)
      for(const [i,arm] of [[0,b],[1,a]]){
        const head=at(rigs[i],'head')
        for(const [from,to,r] of arm){
          torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(from,to,lo[i],hi[i]))-.137-r)
          headGap=Math.min(headGap,Math.sqrt(segmentDistance2(from,to,head,head))-.111-r)
        }
      }
      if(!people.every(p=>p.action.contact))continue
      const hands=[]
      for(const [i,p] of people.entries()){
        const r=rigs[i]
        for(const k of kind==='hug'?['_r','_l']:['_r']){
          const palm=new Vector3(...r.marks['palm'+k]).applyMatrix4(r.bones['hand'+k].matrixWorld)
          error=Math.max(error,palm.distanceTo(p[k==='_r'?'hand':'left']))
          if(k==='_r')hands.push(palm)
        }
      }
      if(kind==='hug'){
        if(people.every((p,i)=>hugContact(people[1-i],p.hand)&&hugContact(people[1-i],p.left)))frames++
      }else if(kind==='shoulder touch'){
        if(people.every(p=>p.action.shoulderContact))frames++
      }else if(Math.abs(hands[0].distanceTo(hands[1])-.032)<.008)frames++
    }
    t.diagnostic('contact frames '+frames+', max palm error '+(error*1000).toFixed(2)+' mm, min arm clearance '+(armGap*1000).toFixed(2)+' mm, head '+(headGap*1000).toFixed(2)+' mm, torso '+(torsoGap*1000).toFixed(2)+' mm')
    assert.ok(frames>2&&error<.008)
    assert.ok(armGap>=0&&headGap>=0&&torsoGap>=0,JSON.stringify({armGap,headGap,torsoGap}))
    for(const n of names)assert.ok(s.minds[n].result.ok)
  })
}
test('withdrawing or occupying either hand cancels the shared constraint immediately',()=>{
  for(const kind of ['hug','shoulder touch','handshake','high five','legacy']){
    const s=pair(kind,.58),{Leo:p,Nia:q}=s.people
    for(let i=0;i<22;i++)tick(s,dt)
    if(kind==='hug')q.heldLeft='pen'
    else q.action=null
    const was=structuredClone([p.hand,q.hand,p.left,q.left])
    resolvePartners(s,dt)
    assert.deepEqual([p.hand,q.hand,p.left,q.left],was)
  }
})
