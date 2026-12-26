import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,snapPose,enqueue,halt} from '../web/engine.js'
import {stepFeet} from '../web/stride.js'
import {loadRig} from './rig.mjs'
import {createMotion} from '../web/motion.js'
import {createSoft} from '../web/soft.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {stations} from '../web/places.js'
import {playHands,pianoKey} from '../web/motion/keys.js'
import {keyPosition} from '../web/deskkeys.js'

const dt=1/60
function scene(name='Leo',at={x:0,z:2.2,yaw:0}){
  const s=createWorld(),p=s.people[name]
  for(const [who,other] of Object.entries(s.people))if(who!==name)other.away=true
  Object.assign(p,at);snapPose(s,name)
  return {s,p}
}
for(const name of ['Leo','Nia']){
  test(name+' heel and toe contacts, sagittal swing and shared breath',async t=>{
    const {s,p}=scene(name),b=await loadRig(name.toLowerCase()),motion=createMotion(b),soft=createSoft(b)
    const at=k=>new Vector3().setFromMatrixPosition(b.bones[k].matrixWorld)
    let slide=0,peak=0,low=180,high=-180,heel=false,toe=false,planted={},steps=0,prior,maxRate=0
    s.practiceRoom=true
    const info={name,s,dt,t:0,alive:true}
    for(let i=0;i<210;i++){
      p.z-=1.35*dt;stepFeet(s,name,dt)
      info.t+=dt;motion.update(p,info);soft.update(dt,p,info)
      b.root.updateMatrixWorld(true)
      if(i<42)continue
      const q=b.bones.calf_r.quaternion
      if(prior)maxRate=Math.max(maxRate,q.angleTo(prior)*180/Math.PI)
      prior=q.clone()
      const hip=at('thigh_r'),knee=at('calf_r'),foot=at('foot_r')
      const flex=Math.atan2(hip.z-knee.z,hip.y-knee.y)*180/Math.PI
      low=Math.min(low,flex);high=Math.max(high,flex)
      peak=Math.max(peak,hip.sub(knee).angleTo(knee.clone().sub(foot))*180/Math.PI)
      for(const [side,k] of [['left','_l'],['right','_r']]){
        const shoe=p.feet[side]
        if(!shoe.support){delete planted[side];continue}
        heel||=shoe.roll>.09;toe||=shoe.roll<-.16
        const v=new Vector3().fromArray(b.marks['sole'+k]).applyMatrix4(b.bones['foot'+k].matrixWorld)
        if(!planted[side])steps++
        const ref=planted[side]??=v
        slide=Math.max(slide,Math.hypot(ref.x-v.x,ref.z-v.z))
      }
    }
    assert.ok(heel&&toe&&steps>=5&&steps<=7)
    assert.ok(slide<.005&&peak>56&&peak<66)
    assert.ok(low< -6&&high>27)
    assert.ok(maxRate<6,'knee rotation '+maxRate+' degrees/frame')
    const volume=info.breathVolume
    assert.ok(Number.isFinite(volume))
    p.face={breath:false};motion.update(p,info);assert.equal(info.breathVolume,volume)
    t.diagnostic('1.35 m/s, slide '+(slide*1000).toFixed(3)+' mm, peak knee '+peak.toFixed(1)+'°, thigh '+low.toFixed(1)+' to '+high.toFixed(1)+'°')
  })
  for(const kind of ['computer','piano'])test(name+' finger pads reach actual '+kind+' keys and release',{todo:kind==='piano'?'the 88 real keys and one hand controller, team 5 round 2':false},async t=>{
    const {s,p}=scene(name,stations[kind][0]),b=await loadRig(name.toLowerCase()),motion=createMotion(b)
    const desk=kind==='computer'
    enqueue(s,name,[desk?{op:'type',text:'asdf jkl;zxcv',seconds:3}:
      {op:'perform',notes:[[.43,55,.24],[.81,65,.34],[1.15,60,.21],[1.46,67,.24]]}])
    const fingers=new Set()
    let worst=0,count=0
    for(let i=0;i<200;i++){
      tick(s,dt);motion.update(p,{dt,name,s});b.root.updateMatrixWorld(true)
      for(const [side,k] of [['left','_l'],['right','_r']]){
        for(const [digit,goal] of Object.entries(p.motor[side].pads||{})){
          if(goal.weight<.985)continue
          const tip=b.bones[digit+'_03'+k]
          // Bind-space estimate, not a mesh collision or an authored pad mark.
          const pad=new Vector3(0,tip.position.length()*.73,0).applyMatrix4(tip.matrixWorld)
          if(desk){
            const key=keyPosition(p.action.lastKey.key)
            assert.ok(Math.abs(key.z-goal.z)<1e-6&&goal.y<key.y)
          }else assert.ok(p.action.notes.some(([at,m,d])=>pad.distanceTo(pianoKey(m,p.action.t>=at&&p.action.t<at+d))<.004))
          worst=Math.max(worst,pad.distanceTo(goal));count++;fingers.add(side+digit)
        }
      }
    }
    assert.ok(count>=15&&fingers.size>=2&&worst<.004)
    assert.ok(!p.motor.left.pads&&!p.motor.right.pads)
    t.diagnostic(count+' near-full presses, peak estimated pad error '+(worst*1000).toFixed(2)+' mm')
  })
}
test('a chosen turn leads with the eyes, cleans up on interruption and respects an existing pose',()=>{
  const {s,p}=scene()
  enqueue(s,'Leo',[{op:'turn',amount:90}]);tick(s,.045)
  assert.ok(p.joints.eyeYaw>0&&!p.joints.headYaw&&p.yaw===0)
  halt(s,'Leo');assert.deepEqual(p.joints,{})
  p.joints.eyeYaw=-10
  enqueue(s,'Leo',[{op:'turn',amount:50}]);tick(s,1)
  assert.equal(p.joints.eyeYaw,-10)
})
test('floor recline is explicit, stays down across a save and gets up on request',()=>{
  const {s,p}=scene()
  enqueue(s,'Leo',[{op:'sitdown'},{op:'lie'}])
  tick(s,1);tick(s,1);tick(s,.5)
  assert.equal(p.recline,1);assert.ok(p.ground&&!p.asleep&&!p.action)
  const restored=JSON.parse(JSON.stringify(s)),q=restored.people.Leo
  tick(restored,1);assert.equal(q.recline,1)
  enqueue(restored,'Leo',[{op:'getup'}]);tick(restored,1);tick(restored,1)
  assert.ok(!q.ground&&!q.recline&&!q.crouch&&!q.action)
})
test('catch requires a choice and a reachable interception',()=>{
  for(const [x,chosen] of [[.16,true],[.16,false],[1.25,true]]){
    const {s,p}=scene()
    Object.assign(s.items.ball,{x,y:1.48,z:.42,vz:3.7,vy:1.05,vx:0})
    if(chosen)enqueue(s,'Leo',[{op:'catch',target:'ball',amount:1}])
    tick(s,1);tick(s,.1)
    assert.equal(p.held,chosen&&x<1?'ball':null)
  }
})
test('ordinary text-free typing cannot fabricate a key',()=>{
  const {s,p}=scene('Leo',stations.computer[0])
  enqueue(s,'Leo',[{op:'type',seconds:2}]);tick(s,.8)
  assert.deepEqual(p.motor.left.pads,{})
  assert.deepEqual(p.motor.right.pads,{})
})
test('opposite hand and foot anchor to each rung through a climb',()=>{
  const {s,p}=scene()
  p.action={op:'climb',up:true}
  let prior={},observed=0
  for(let i=0;i<48;i++){
    p.y+=1.6*dt;stepFeet(s,'Leo',dt)
    for(const side of ['left','right']){
      const f=p.feet[side],palm=side==='left'?p.hand:p.left
      if(!f.support){delete prior[side];continue}
      if(prior[side]){
        assert.ok(Math.abs(prior[side].foot-f.y)<1e-8)
        assert.ok(Math.abs(prior[side].palm-palm.y)<1e-8)
        observed++
      }
      prior[side]={foot:f.y,palm:palm.y}
    }
  }
  assert.ok(observed>30)
})
test('steering and braking follow actual vehicle motion only while seated',()=>{
  const {s,p}=scene(),vehicle={id:'seat',v:3,steer:.8}
  s.things.push(vehicle);p.ride=vehicle.id;p.crouch=.45;stepFeet(s,'Leo',0)
  stepFeet(s,'Leo',dt);vehicle.v=2.7;stepFeet(s,'Leo',dt)
  const bank=p.motor.cycle.bank,lean=p.motor.lean
  assert.ok(bank<0&&lean>.1)
  stepFeet(s,'Leo',0)
  assert.equal(p.motor.cycle.bank,bank)
  assert.equal(p.motor.lean,lean)
  delete p.ride;stepFeet(s,'Leo',dt)
  assert.equal(p.gait.corner,undefined)
})
test('external score can specify string contacts and separate stick grips',()=>{
  const {s,p}=scene(),position={x:.18,y:1.1,z:1.9}
  const note={position,hand:'right',finger:'ring',normal:{x:0,y:0,z:1},at:.4,duration:.21}
  const playing={instrument:'guitar',notes:[note],time:.47}
  p.action={op:'perform',t:.5,playing}
  playHands(s,'Leo',dt)
  assert.deepEqual(p.motor.right.pads.ring,{...position,weight:1})
  assert.deepEqual(p.motor.right.keyNormal,note.normal)
  playing.instrument='mallets';note.grip='handle'
  playHands(s,'Leo',dt)
  assert.deepEqual(p.motor.right.pads,{})
  assert.ok(p.motor.right.fingers.middle>.6)
  p.action=null;playHands(s,'Leo',dt)
  assert.equal(p.motor.right.keyed,undefined)
})

test('a desk seat faces its keyboard, independent of the bench orientation',()=>{
  const {s,p}=scene('Nia',stations.computer[0])
  p.seatAnchor={x:p.x-.417,y:0,z:p.z,yaw:p.yaw,desk:true};p.crouch=.345;p.sitProgress=1
  stepFeet(s,'Nia',dt)
  for(const foot of Object.values(p.feet)){
    assert.ok(Math.abs(foot.yaw-p.yaw)<.1&&foot.x<p.x-.4)
    assert.ok(foot.support&&foot.y===0)
  }
  assert.ok(p.feet.left.z>p.feet.right.z)
})

for(const name of ['Leo','Nia'])test(name+' marker follows the ink, fingers close around the shaft',async()=>{
  const {s,p}=scene(name,{z:-3.39,x:-.45,yaw:0,held:'pen'})
  const rig=await loadRig(name.toLowerCase()),motion=createMotion(rig)
  enqueue(s,name,[{op:'draw',target:'board',points:[[.44,.67],[.49,.49],[.57,.63],[.75,.49]]}])
  let checks=0
  for(let i=0;i<150;i++){
    const count=s.lines.length
    tick(s,dt)
    if(count===s.lines.length)continue
    const pen=s.items.pen,[,,u,v]=s.lines.at(-1)
    assert.ok(Math.hypot(pen.x-4*(u-.5),pen.y-2.65+2*v,pen.z+4.1)<.001)
    assert.ok(Math.hypot(p.hand.x-pen.x,p.hand.y-pen.y,p.hand.z-pen.z)<1e-6)
    motion.update(p,{dt,name,s});rig.root.updateMatrixWorld(true)
    for(const digit of ['thumb','index','middle','ring','pinky']){
      const tip=rig.bones[digit+'_03_r']
      const pad=new Vector3(0,tip.position.length()*.73,0).applyMatrix4(tip.matrixWorld)
      const radius=Math.hypot(pad.x-pen.x,pad.y-pen.y)
      assert.ok(radius>.032&&radius<.044,digit+' radius '+radius)
    }
    checks++
  }
  assert.ok(checks>=12&&!p.motor.right.writing)
})
