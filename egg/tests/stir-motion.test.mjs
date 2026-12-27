import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from '../web/vendor/three.module.min.js'
import {createSpoon} from '../web/motion/props.js'
import {stir,stirGrip,stirStation} from '../web/motion/stir.js'
import {gazeAngles} from '../web/express.js'
import {createWorld,enqueue,tick,snapPose,halt} from '../web/engine.js'

const dt=1/60,near=(x,y,tol=1e-6)=>assert.ok(Math.abs(x-y)<tol,x+' vs '+y)
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function cook(){
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,stirStation,{y:0})
  snapPose(s,'Leo')
  return {s,p}
}

test('a 15 second stir keeps the bowl below the rim and both grips on their tools',()=>{
  const {p}=cook(),a=p.action={op:'cook',began:1,seconds:15}
  const root=new Group(),animate=createSpoon({root,meshes:[{}]})
  root.position.set(3.54,.02,4.67);root.rotation.y=-3.12;root.scale.setScalar(.92)
  let maxSpeed=0,crossings=0,previous
  for(let i=0;i<900;i++){
    const t=i*dt
    a.t=a.began+t
    stir(p,a,t,dt)
    const {tip,grip}=a.spoon
    near(Math.hypot(tip.x-3.556,tip.z-5.177),.046)
    near(gap(grip,tip),.224)
    assert.ok(tip.y-.036>.954&&tip.y+.036<1.09)
    const u=(1.09-tip.y)/(grip.y-tip.y)
    assert.ok(Math.hypot(tip.x-3.556+(grip.x-tip.x)*u,tip.z-5.177+(grip.z-tip.z)*u)+.009<.119)
    if(t<.65)continue
    if(previous){
      maxSpeed=Math.max(maxSpeed,gap(previous,p.hand)/dt)
      if(previous.x<3.482&&p.hand.x>=3.482)crossings++
    }
    previous=p.hand
    assert.ok(gap(p.hand,grip)<.023)
    const handle={x:3.727,y:1.059,z:5.177}
    near(gap(p.left,handle)-.009-.016,0)
    const normal=stirGrip(p,'left').normal
    near(gap(new Vector3().copy(p.left).addScaledVector(normal,.016),handle),.009)
    assert.ok(p.hand.y<1.23&&Math.abs(p.elbows.right.x-p.x+.284)<.009)
    if(i%30===0){
      animate(p)
      const spoon=root.children[0]
      assert.ok(spoon.visible&&gap(spoon.localToWorld(new Vector3()),tip)<1e-6)
      near(gap(spoon.localToWorld(new Vector3(0,.224,0)),grip),0)
    }
  }
  assert.ok(maxSpeed<.14&&crossings>=7)
  near(gazeAngles(p).pitch,Math.atan2(1.036-1.6,5.177-4.67))
  assert.equal(root.children.length,1)
  p.action=null;animate(p)
  assert.equal(root.children[0].visible,false)
  assert.equal(stirGrip(p,'right'),null)
})

test('explicit gaze remains in charge while the cook works',()=>{
  const {p}=cook(),a=p.action={op:'cook',began:1,t:3}
  p.face={gaze:{yaw:2.91,pitch:.13}}
  const before=structuredClone(p.face)
  stir(p,a,2,dt)
  assert.deepEqual(p.face,before)
  assert.equal(p.joints.headPitch,undefined)
  assert.equal(p.joints.eyePitch,undefined)
  near(gazeAngles(p).yaw,2.91)
  near(gazeAngles(p).pitch,.13)
})

test('cook approaches the actual burner, stirs only during work and serves without eating',()=>{
  const {s,p}=cook()
  Object.assign(p,{x:3.2,z:4.56})
  snapPose(s,'Leo')
  enqueue(s,'Leo',[{op:'cook',put:['water','salt'],seconds:5}])
  let contacts=0
  for(let i=0;i<540;i++){
    tick(s,dt)
    if(!p.action)break
    if(!s.pot){assert.equal(p.action.spoon,undefined);continue}
    if(p.action.t-p.action.began<1)continue
    near(4.92-p.z,.25,.036)
    assert.ok(gap(p.hand,p.action.spoon.grip)<.023)
    assert.ok(p.motor.right.curl.middle>.7)
    assert.ok(p.motor.left.normal.y<-.7)
    assert.equal(p.gesture??null,null)
    contacts++
  }
  assert.ok(contacts>200,p.touch)
  assert.equal(p.action,null)
  assert.equal(s.pot,null)
  assert.ok(s.things.some(q=>q.id===p.held&&q.food))
  assert.equal(p.joints.headPitch,undefined)
  assert.equal(p.queue.length,0)
})

test('interrupting the work releases the cooking pose and the spoon',()=>{
  const {s,p}=cook()
  enqueue(s,'Leo',[{op:'cook',put:['water'],seconds:15}])
  for(let i=0;i<100;i++)tick(s,dt)
  assert.ok(p.action?.spoon)
  halt(s,'Leo')
  assert.equal(s.pot,null)
  assert.equal(stirGrip(p,'left'),null)
  assert.equal(p.joints.torsoPitch,undefined)
  assert.equal(p.joints.headPitch,undefined)
  assert.equal(p.elbows?.right,undefined)
})

test('occupied hands leave the pot and the existing grip alone',()=>{
  const {s,p}=cook()
  p.held='apple'
  enqueue(s,'Leo',[{op:'cook',put:['water'],seconds:5}])
  tick(s,dt)
  assert.equal(p.held,'apple')
  assert.match(p.touch,/both hands free/)
  assert.ok(!p.action&&!s.pot)
})
