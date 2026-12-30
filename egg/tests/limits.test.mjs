import test from 'node:test'
import assert from 'node:assert/strict'
import {segmentDistance2,capsuleHit,constrainJoints,jointTarget,driveAngle,jointLimits,maxSpeed,intersects,guardTrunk,obstacles} from '../web/limits.js'
import {createWorld,tick,snapPose,createStage} from '../web/engine.js'
import {scenario} from './lab/movement-scenes.mjs'
import {feelText} from '../web/touch.js'
import {gripFor} from '../web/motion/grip.js'

const v=(x=0,y=0,z=0)=>({x,y,z}),dt=1/60
test('capsules handle points, crossing interiors, parallel and disjoint spines',()=>{
  assert.equal(segmentDistance2(v(),v(),v(1),v(2)),1)
  assert.equal(segmentDistance2(v(),v(1),v(.4,-1),v(.4,2)),0)
  assert.equal(segmentDistance2(v(),v(1),v(.4,1),v(2,1)),1)
  assert.equal(segmentDistance2(v(),v(1),v(2),v(4)),1)
  assert.equal(segmentDistance2(v(2),v(4),v(),v(1)),1)
  assert.equal(intersects(v(-1),v(1),['post',-.01,.01,-1,1,-1,1]),true)
  const head={a:v(0,1),b:v(0,1.1),r:.1,low:1,high:1.1,id:'head'}
  assert.equal(capsuleHit(v(-1,1),v(1,1),.04,[head]),'head')
  assert.equal(capsuleHit(v(-1,.85),v(1,.85),.04,[head]),null)
})
test('imported objects use their measured dimensions for hand obstacles',()=>{
  const s=createWorld(true),p=s.people.Leo
  s.items.t900={x:2.25,y:.75,z:0,half:[1.5,.75,.25],kg:12}
  const box=obstacles(s,p).find(row=>row[0]==='t900')
  assert.deepEqual(box,['t900',.75,3.75,0,1.5,-.25,.25])
  assert.equal(intersects(v(0,1),v(.8,1),box),true)
  assert.equal(intersects(v(0,1,.4),v(.8,1,.4),box),false)
})
test('joint limits share range at extreme abduction, flexion and rotation',()=>{
  const p={motor:{},joints:{headPitch:50,headYaw:75,torsoYaw:48,torsoPitch:-45,leftElbow:145,leftWrist:80,rightShoulder:175,rightShoulderOut:155}}
  assert.ok(constrainJoints(p))
  assert.ok(p.joints.headPitch<40&&p.joints.torsoPitch>-40)
  assert.equal(p.joints.leftWrist,68)
  assert.equal(jointTarget({rightElbow:145},'rightWrist',-65),-65)
  assert.equal(jointTarget({rightElbow:145},'rightWrist',-80),-68)
  const s=createWorld(),j=s.people.Leo.joints={leftElbow:145,leftWrist:-65}
  snapPose(s,'Leo')
  assert.equal(j.leftWrist,-58)
  assert.ok(p.joints.rightShoulderOut<50)
  assert.equal(p.joints.rightShoulderOut,jointTarget(p.joints,'rightShoulderOut',155))
  assert.ok(jointTarget({leftKnee:0},'leftHip',110)<jointTarget({leftKnee:90},'leftHip',110))
  assert.match(p.motor.limit,/cannot/)
  for(const k in jointLimits){
    let current=0
    const rates={}
    for(let i=0;i<150;i++){
      const next=driveAngle(rates,k,current,999,dt)
      assert.ok(Math.abs(next-current)<=maxSpeed(k)*dt+1e-7)
      assert.ok(next<=jointLimits[k][1]+1e-7)
      current=next
    }
    assert.ok(Math.abs(current-jointLimits[k][1])<1e-6)
  }
})
test('an elbow accelerates, brakes and reverses across a saved score',()=>{
  let rates={},x=0,velocity=0
  for(let i=0;i<100;i++){
    if(i===10)rates=JSON.parse(JSON.stringify(rates))
    const next=driveAngle(rates,'leftElbow',x,i<22?135:10,dt)
    const speed=(next-x)/dt
    assert.ok(Math.abs(speed-velocity)<=2150*dt+1e-6)
    velocity=speed;x=next
  }
  assert.ok(Math.abs(x-10)<1e-6)
})
test('a blocked bow and a backward arm goal give useful feedback',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,z:2,yaw:0})
  snapPose(s,'Leo')
  p.motor.lean=.76
  guardTrunk(s,p,[['shelf',-.4,.4,1.2,2,1.4,1.66]])
  assert.ok(p.motor.lean<.76)
  assert.match(feelText(s,'Leo'),/shelf/)
  createStage(s).hold('Leo','right',v(.31,1.42,2.65))
  for(let i=0;i<65;i++)tick(s,dt)
  assert.match(feelText(s,'Leo'),/arm does not go further back/)
  assert.ok(p.hand.z<2.6)
})
test('a nearby resident blocks a reach and moving away frees the palm',()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  Object.assign(p,{x:0,z:2,yaw:0});Object.assign(q,{x:.24,z:1.4,yaw:Math.PI})
  s.people.You.away=true
  snapPose(s,'Leo');snapPose(s,'Nia')
  const stage=createStage(s)
  stage.hold('Leo','right',v(.24,1.31,1.45))
  for(let i=0;i<70;i++)tick(s,dt)
  assert.match(p.motor.right.blocked,/Nia/)
  assert.ok(p.hand.z>1.55)
  q.away=true
  for(let i=0;i<60;i++)tick(s,dt)
  assert.equal(p.motor.right.blocked,null)
  assert.ok(Math.abs(p.hand.z-1.45)<.005)
})
test('a lateral step never crosses the supporting shin and a push transfers pressure before release',()=>{
  for(const name of ['Leo','Nia']){
    const walk=scenario('side',name)
    for(let i=0;i<walk.frames;i++){
      tick(walk.s,dt)
      assert.ok(walk.p.feet.right.x-walk.p.feet.left.x>.12)
    }
    const {s,p,frames}=scenario('push',name)
    let contacts=0
    for(let i=0;i<frames;i++){
      tick(s,dt)
      if(p.action?.stroke&&!p.action.recovery){
        contacts++
        for(const hand of [p.hand,p.left])assert.ok(Math.abs(hand.z-s.items.cube.z-.26)<.019)
      }
    }
    assert.ok(contacts>8&&s.items.cube.z<1.25)
    assert.equal(p.crouch,0)
    assert.equal(p.action,null)
  }
  assert.equal(gripFor('handle',.038).contact,.038)
})
