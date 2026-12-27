import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stepFeet} from '../web/stride.js'
import {solveHands} from '../web/hands.js'
import {createMotion} from '../web/motion.js'
import {createWorld,snapPose} from '../web/engine.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {movementRig} from './lab/movement-rig.mjs'
import {activity} from './lab/movement-live.mjs'
const dt=1/60

for(const [name,step] of [['Leo',.68],['Nia',.62]]){
  test(name+' transfers weight over a narrow footprint at 1.3 m/s',async t=>{
    const s=createWorld(),p=s.people[name],b=await movementRig(name),motion=createMotion(b)
    s.practiceRoom=true
    for(const k in s.people)if(k!==name)s.people[k].away=true
    Object.assign(p,{x:0,z:3,yaw:0});snapPose(s,name)
    const stride=[],width=[],hip=[],swing=[],knee=[]
    const world=k=>new Vector3().setFromMatrixPosition(b.bones[k].matrixWorld)
    for(let i=0;i<330;i++){
      p.z-=1.3*dt;s.time+=dt;stepFeet(s,name,dt);solveHands(s,name,dt)
      motion.update(p,{s,dt,name});b.root.updateMatrixWorld(true)
      if(i<75)continue
      hip.push(world('pelvis').y)
      const arm=world('lowerarm_l').sub(world('upperarm_l'))
      swing.push(Math.atan2(arm.z,-arm.y)*180/Math.PI)
      if(!p.gait.swing){
        const {left,right}=p.feet,k=left.z<right.z?'_l':'_r'
        stride.push(Math.abs(left.z-right.z));width.push(Math.abs(left.x-right.x))
        knee.push(world('foot'+k).sub(world('calf'+k)).angleTo(world('calf'+k).sub(world('thigh'+k)))*180/Math.PI)
      }
    }
    const mean=a=>a.reduce((n,x)=>n+x,0)/a.length,span=a=>Math.max(...a)-Math.min(...a)
    t.diagnostic('step '+mean(stride).toFixed(3)+' m, width '+mean(width).toFixed(3)+' m, pelvis '+span(hip).toFixed(3)+' m, arm half excursion '+(span(swing)/2).toFixed(1)+' deg, knee at strike '+mean(knee).toFixed(1)+' deg')
    assert.ok(stride.length>=7&&Math.abs(mean(stride)-step)<.01)
    assert.ok(width.every(d=>d>.08&&d<.101))
    assert.ok(span(hip)>.03&&span(hip)<.05&&mean(knee)<21)
    assert.ok(span(swing)>37&&span(swing)<51)
  })
}
test('a seated palm stays on its measured thigh support through a breath',()=>{
  const {p,step}=activity('bench')
  step(120)
  for(let i=0;i<100;i++){
    step(1)
    for(const [key,x,y] of [['hand',-.115,.673],['left',.115,.653]]){
      const q=p[key]
      assert.ok(Math.hypot(q.x-p.x-x,q.y-y,q.z-p.z-.245)<.008)
    }
  }
})
test('playing follows the instrument and releases the head to a chosen gaze',()=>{
  const {s,p,step}=activity('guitar')
  step(75)
  assert.ok(p.joints.headPitch< -10)
  p.face={gaze:{yaw:1,pitch:.2}}
  step(2)
  assert.equal(p.joints.headPitch,undefined)
  assert.equal(p.face.gaze.pitch,.2)
  s.tune.over=true;step(1)
  assert.equal(p.motor.instrument,undefined)
})
test('quiet stance transfers load without adding an action or gaze',()=>{
  const {s,p,n}=activity('idle')
  const start=p.motor.pose.weight
  for(let i=0;i<1200;i++)stepFeet(s,n,dt)
  assert.ok(start*p.motor.pose.weight<0)
  assert.ok(!p.action&&!p.face?.gaze&&!p.gesture?.right)
})
test('an elevated board stroke keeps the shorter palm inside its contact tolerance',async()=>{
  const {s,p,n,step}=activity('draw'),b=await movementRig(n),motion=createMotion(b)
  let count=0
  for(let i=0;i<260;i++){
    step(1);motion.update(p,{dt,s,name:n});b.settle(p);b.root.updateMatrixWorld(true)
    if(p.hand.y<1.8||!p.motor.right.busy)continue
    const palm=new Vector3().fromArray(b.marks.palm_r).applyMatrix4(b.bones.hand_r.matrixWorld)
    assert.ok(palm.distanceTo(p.hand)<.008)
    count++
  }
  assert.ok(count>10)
})
test('ending a guard lets the hand descend before passive settling',async()=>{
  const {s,p,n,step}=activity('arena'),b=await movementRig(n),motion=createMotion(b)
  let last,released=false
  for(let i=0;i<200;i++){
    const raised=!!p.goals?.right
    step(1);motion.update(p,{dt,s,name:n});b.settle(p);b.root.updateMatrixWorld(true)
    const hand=new Vector3().setFromMatrixPosition(b.bones.hand_r.matrixWorld)
    if(raised&&!p.goals?.right)released=true
    if(released)assert.ok(hand.distanceTo(last)<.045)
    last=hand
  }
  assert.ok(released)
})
