import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from '../web/vendor/three.module.min.js'
import {restPalm,solveHands} from '../web/hands.js'
import {createArms} from '../web/arms.js'
import {gripFor} from '../web/motion/grip.js'
import {loadRig} from './rig.mjs'

const dt=1/60,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function fixture(){
  const p={x:0,y:0,z:0,yaw:0,crouch:0}
  p.hand=restPalm(p,1);p.left=restPalm(p,-1)
  const s={people:{Leo:p},practiceRoom:true,items:{}}
  function run(n=1){while(n--)solveHands(s,'Leo',dt)}
  run(30)
  return {s,p,run}
}

test('ten item geometries, numbered spares and unknown shapes have bounded grips',()=>{
  const {p,run}=fixture(),poses=new Set()
  for(const id of ['pen','cup','ball','box','plate','lever','button','cable','block','handle','pen2','unknown']){
    const palm=p.hand
    p.held=id;run(12)
    assert.equal(p.hand,palm)
    const {normal,curl,spread,gripHeight}=p.motor.right
    assert.ok([...Object.values(curl),spread,gripHeight].every(x=>x>=0&&x<=1))
    if(['ball','block','plate'].includes(id))assert.ok(normal.y>.999)
    poses.add(Object.values(curl).map(x=>x.toFixed(3)).join('/'))
  }
  assert.equal(poses.size,10)
  assert.ok(gripFor('handle',.024).curl[2]>gripFor('handle',.068).curl[2])
})

for(const side of ['left','right'])test(side+' pen opens before contact and releases on cancellation',()=>{
  const {p,run}=fixture(),key=side==='right'?'hand':'left',slot=side==='right'?'held':'heldLeft'
  const m=p.motor[side],idle={...m.curl},palm=p[key]
  p.action={op:'take',target:'pen2',hand:side}
  for(let i=1;i<=33;i++){
    p.action.t=i*dt
    if(i===33)p[slot]='pen2'
    run()
    if(i===17)assert.ok(m.spread>.24&&m.curl.thumb<idle.thumb)
    assert.equal(p[key],palm)
  }
  assert.ok(Math.abs(m.curl.thumb-gripFor('pen').curl[0])<.01)
  delete p.action;delete p[slot];run(40)
  for(const k in idle)assert.ok(Math.abs(idle[k]-m.curl[k])<1e-6)
  assert.ok(dist(p[key],palm)<1e-6)
})

test('selected control and gadget shape determine the working grip',()=>{
  const {s,p,run}=fixture()
  s.things=[{id:'t4',parts:[{id:'a',kind:'button'},{id:'b',kind:'lever',size:[.04,.1,.04]}]}]
  p.action={op:'control',thing:'t4',part:'a',side:'left',reaching:1,t:1.5}
  run(30)
  assert.ok(p.motor.left.curl.index<.03&&p.motor.left.curl.middle>.5)
  assert.ok(p.motor.right.curl.index>.15)
  p.action.part='b';run()
  assert.ok(p.motor.left.curl.index>.6)
  delete p.action
  s.things[0].parts=[{shape:'dish',size:[4,.3,4]}]
  p.held='t4';run(20)
  assert.ok(p.motor.right.normal.y>.99&&p.motor.right.curl.index<.1)
})

test('a chosen reach prepares the fingers, brakes smoothly and lets the wrist settle',t=>{
  const {p,run}=fixture(),m=p.motor.right
  p.gesture={right:{at:[.32,.08,.38],palm:'up',fingers:[.5,.25,.3,.4,.75]},ease:1}
  let peak=0,arrival=0,trail=0
  for(let i=1;i<=60;i++){
    const before=p.hand
    run();arrival=dist(p.hand,before)/dt
    peak=Math.max(peak,arrival);trail=Math.max(trail,Math.abs(m.follow))
    if(i===51)assert.ok(m.curl.pinky===.75&&p.hand.y<1.38)
  }
  assert.ok(peak<2&&arrival<.004&&trail>.02&&trail<=.11)
  assert.ok(Math.abs(m.follow)>.001&&m.normal.y>.999)
  run(16)
  assert.ok(Math.abs(m.follow)<.0001)
  assert.ok(dist(p.hand,{x:.32,y:1.385,z:-.38})<1e-6)
  t.diagnostic('final approach '+(1000*arrival).toFixed(2)+' mm/s, peak wrist trail '+(trail*180/Math.PI).toFixed(2)+' degrees')
})

test('only free arms follow opposite strides and elbow flexion',()=>{
  const {p,run}=fixture()
  p.motor.drive=1.35/1.65
  p.motor.cycle={arm:.09,elbow:0}
  const r=restPalm(p,1),l=restPalm(p,-1)
  assert.ok(Math.abs(l.z-r.z-.18)<1e-6)
  assert.ok(r.y<.86&&l.y>.80&&r.x<.26)
  run(3)
  assert.ok(p.motor.right.follow>0&&p.motor.left.follow>0)
  p.motor.cycle.elbow=.65
  assert.ok(restPalm(p,1).y>r.y+.08)
  p.held='pen';const target=p.hand;run(16)
  assert.equal(p.hand,target)
})

for(const who of ['leo','nia'])test(who+' pinch spacing and controller overrides preserve the palm',async t=>{
  const body=await loadRig(who),arms=createArms(body),{p,run}=fixture()
  p.held='pen';p.hand={x:.31,y:1.05,z:-.36};run(16)
  const update=()=>{
    arms.update(p);body.root.updateMatrixWorld(true)
    const at=key=>new Vector3().setFromMatrixPosition(body.bones[key].matrixWorld)
    const palm=at('hand_r').lerp(at('middle_01_r'),.5)
    assert.ok(dist(palm,p.hand)<.0001)
  }
  update()
  // Rig has no fingertip markers. Sample 17 mm along each distal phalanx.
  const tip=d=>new Vector3(0,.017,0).applyMatrix4(body.bones[d+'_03_r'].matrixWorld)
  const gap=dist(tip('thumb'),tip('index'))
  assert.ok(gap>.02&&gap<.034)
  const prev=tip('index'),ring=tip('ring')
  p.motor.right.fingers={index:0};update()
  assert.ok(dist(prev,tip('index'))>.035&&dist(ring,tip('ring'))<1e-6)
  p.motor.right.fingers=[0,0,0,0,0];update()
  assert.ok(dist(ring,tip('ring'))>.035)
  t.diagnostic('estimated pen pinch gap '+(gap*1000).toFixed(1)+' mm')
})
