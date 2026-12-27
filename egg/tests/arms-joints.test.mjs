import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from '../web/vendor/three.module.min.js'
import {createArms} from '../web/arms.js'
import {solveHands} from '../web/hands.js'
import {createWorld,snapPose} from '../web/engine.js'
import {adultJoints,shoulderExtension} from '../web/joints.js'
import {movementRig} from './lab/movement-rig.mjs'

const deg=180/Math.PI,dt=1/60,v=(...p)=>new Vector3(...p)
const at=(bones,key)=>v().setFromMatrixPosition(bones[key].matrixWorld)
const inRange=(a,[lo,hi],tol=.015)=>a>=lo-tol&&a<=hi+tol
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

for(const name of ['Leo','Nia'])test(name+' keeps firm link lengths under awkward palm and elbow requests',async t=>{
  const body=await movementRig(name),{root,bones,rest,marks}=body,arms=createArms(body)
  let state=4197
  function random(){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return state/2**32
  }
  const randomDirection=()=>v(2*random()-1,2*random()-1,2*random()-1).normalize()
  const p={motor:{},goals:{},elbows:{}}
  let maxBend=0,maxStretch=0,missed=0,minSkin=1
  for(const scale of [.88,1,1.12]){
    root.scale.setScalar(scale)
    root.position.set(.3,0,-.8)
    p.yaw=1.7
    root.rotation.y=-p.yaw
    root.updateMatrixWorld(true)
    const initial=Object.fromEntries(['_r','_l'].map(k=>[k,at(bones,'upperarm'+k)]))
    for(let seed=0;seed<200;seed++){
      for(const [side,k,key] of [['right','_r','hand'],['left','_l','left']]){
        p[key]=initial[k].clone().addScaledVector(randomDirection(),scale*(seed%4===0?.035:.2+random()**2*1.7))
        p.elbows[side]=initial[k].clone().addScaledVector(randomDirection(),.28*scale)
        p.motor[side]={normal:randomDirection(),musicAim:randomDirection()}
      }
      arms.update(p,{dt})
      root.updateMatrixWorld(true)
      for(const [k,key,sign] of [['_r','hand',1],['_l','left',-1]]){
        const sh=at(bones,'upperarm'+k),e=at(bones,'lowerarm'+k),w=at(bones,'hand'+k)
        const upper=e.clone().sub(sh).normalize(),lower=w.clone().sub(e).normalize()
        const bend=upper.angleTo(lower)*deg
        maxBend=Math.max(maxBend,bend)
        assert.ok(inRange(bend,adultJoints.elbow.x),name+' bend '+bend+' seed '+seed)
        const palm=v().fromArray(marks['palm'+k]).applyMatrix4(bones['hand'+k].matrixWorld)
        if(palm.distanceTo(p[key])>.015)missed++
        const chest=at(bones,'spine_01'),rib=at(bones,'spine_03').sub(chest),pa=palm.clone().sub(chest)
        const u=Math.max(0,Math.min(1,pa.dot(rib)/rib.lengthSq()))
        minSkin=Math.min(minSkin,pa.addScaledVector(rib,-u).length()/scale)
        for(const part of ['clavicle','upperarm','lowerarm','hand','index_01','index_02','index_03']){
          const id=part+k,b=bones[id]
          const ratio=at(bones,id).distanceTo(at(bones,b.parent.name))/(rest[id].p.length()*scale)
          maxStretch=Math.max(maxStretch,Math.abs(1-ratio))
          assert.ok(Math.abs(1-ratio)<.003,id+' length '+ratio+' seed '+seed)
        }
        const b=bones['hand'+k],normal=v().fromArray(marks['palmNormal'+k]).normalize()
        const forward=rest['middle_01'+k].p.clone().projectOnPlane(normal).transformDirection(b.matrixWorld)
        const bindAxis=rest['lowerarm'+k].p.clone().normalize()
        const bindFore=rest['hand'+k].p.clone().normalize()
        const neutral=v().crossVectors(bindAxis,bindFore.clone().applyQuaternion(rest['lowerarm'+k].q))
          .normalize().applyQuaternion(rest['lowerarm'+k].q.clone().invert())
          .transformDirection(bones['lowerarm'+k].matrixWorld).multiplyScalar(-sign)
        const plain=v().crossVectors(upper,lower).normalize().multiplyScalar(-sign)
        const roll=Math.atan2(v().crossVectors(plain,neutral).dot(lower),plain.dot(neutral))*deg
        assert.ok(inRange(roll,adultJoints.forearm.y),name+' forearm roll '+roll+' seed '+seed)
        const ulnar=v().crossVectors(neutral,lower).multiplyScalar(sign)
        const flex=Math.atan2(forward.dot(neutral),forward.dot(lower))*deg
        const deviation=Math.asin(Math.max(-1,Math.min(1,forward.dot(ulnar))))*deg
        assert.ok(inRange(flex,adultJoints.wrist.x),name+' wrist flex '+flex+' seed '+seed)
        assert.ok(inRange(deviation,adultJoints.wrist.y),name+' wrist deviation '+deviation+' seed '+seed)
        const rear=v(0,0,1).applyQuaternion(root.quaternion)
        const out=v(sign,0,0).applyQuaternion(root.quaternion)
        const posterior=Math.asin(upper.dot(rear))*deg
        const elevation=Math.asin(Math.max(0,upper.dot(out)))*deg
        assert.ok(posterior<=shoulderExtension(elevation)+.3,name+' shoulder '+posterior+' seed '+seed)
      }
    }
  }
  assert.ok(missed>500)
  assert.ok(minSkin>=.120,name+' minimum palm distance to spine '+minSkin)
  t.diagnostic('1200 arm poses, maximum bend '+maxBend.toFixed(3)+'°, maximum link error '+maxStretch.toExponential(2))
})

test('worker reports a measured gap and keeps a request inside the back range',()=>{
  const s=createWorld(),name='Leo',p=s.people[name]
  Object.assign(p,{x:0,y:0,z:2,yaw:0})
  snapPose(s,name)
  for(const [goal,reason] of [[{x:.32,y:2.68,z:1.88},'reach'],[{x:.55,y:1.67,z:2.75},'shoulder']]){
    p.goals={right:goal}
    for(let i=0;i<140;i++)solveHands(s,name,dt)
    const h=p.motor.right
    assert.equal(h.clipped,reason)
    assert.ok(Math.abs(h.error-gap(p.hand,goal))<1e-7)
    assert.ok(p.motor.limit.includes((h.error*100).toFixed(1)+' cm'))
  }
})

test('a working arm publishes the gap between an impossible lift target and the landed palm',()=>{
  const s=createWorld(),name='Nia',p=s.people[name]
  Object.assign(p,{x:0,y:0,z:2,yaw:0})
  snapPose(s,name)
  p.action={op:'raise',target:'right'}
  const asked={x:.24,y:2.46,z:1.88}
  p.hand=asked
  solveHands(s,name,dt)
  const h=p.motor.right
  assert.ok(h.busy&&h.clipped==='reach')
  assert.ok(Math.abs(h.reachGap-gap(p.hand,asked))<1e-7)
  assert.ok(h.reachGap>.45)
  assert.ok(p.motor.limit.includes((h.reachGap*100).toFixed(1)+' cm'))
})

test('a low placement cannot put the palm through the support thigh',()=>{
  const s=createWorld(),name='Leo',p=s.people[name]
  Object.assign(p,{x:0,y:0,z:2,yaw:0,crouch:.44})
  snapPose(s,name)
  p.action={op:'place'}
  p.knees={right:{x:.103,y:.32,z:1.88}}
  const asked={x:.103,y:.375,z:2.008}
  p.hand=asked
  solveHands(s,name,dt)
  const h=p.motor.right
  assert.equal(h.blocked,'right thigh')
  assert.ok(h.reachGap>.04)
  assert.ok(Math.abs(h.reachGap-gap(p.hand,asked))<1e-7)
})
