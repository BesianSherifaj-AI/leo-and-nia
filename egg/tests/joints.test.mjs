import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,enqueue,tick,snapPose,jointLimits} from '../web/engine.js'
import {adultJoints,jointRange,jointTarget,linkDistance,limbDistance,driveAngle,createJointPass} from '../web/joints.js'
import {movementRig} from './lab/movement-rig.mjs'
import {runBench,table} from './lab/human-bench.mjs'
import {createMotion} from '../web/motion.js'
import {movement} from '../web/agent.js'

test('the physical table covers each articulated chain and all finger segments',async()=>{
  for(const name of ['Leo','Nia']){
    const {bones}=await movementRig(name)
    const keys=Object.keys(bones).filter(k=>jointRange(k))
    const digits=keys.filter(k=>/^(thumb|index|middle|ring|pinky)_/.test(k))
    assert.equal(digits.length,30)
    for(const n of ['head','neck_01','spine_01','spine_02','spine_03','clavicle','upperarm','lowerarm','lowerarm_twist','hand','thigh','calf','foot','ball']){
      for(const k of bones[n]?[n]:[n+'_l',n+'_r']){
        assert.ok(bones[k]&&jointRange(k),k)
        const spec=jointRange(k)
        assert.ok(spec.speed>0&&spec.acceleration>spec.speed)
        for(const axis of ['x','y','z'])assert.ok(spec[axis][0]<=0&&spec[axis][1]>=0)
      }
    }
  }
  for(const [key,axis,lo,hi] of [['elbow','x',0,150],['wrist','x',-70,70],['wrist','y',-20,35],['forearm','y',-85,85],
    ['hip','x',-20,125],['hip','y',-45,45],['knee','x',0,145],['ankle','x',-50,20],['ankle','z',-20,30]])
    assert.deepEqual(adultJoints[key][axis],[lo,hi])
})

test('command limits, coupled arcs and actual two-link reach agree',()=>{
  for(const side of ['left','right']){
    for(const [part,axis] of [['Knee','knee'],['Hip','hip'],['Elbow','elbow'],['Wrist','wrist'],['Ankle','ankle']]){
      const key=side+part,limits=jointLimits[key]
      assert.equal(limits,adultJoints[axis].x)
      const rates={}
      let theta=0
      for(const target of [...limits,...limits.toReversed(),0]){
        for(let i=0;i<120;i++){
          const next=driveAngle(rates,key,theta,target,1/60)
          assert.ok(Math.abs(theta-next)*60<=adultJoints[axis].speed+1e-6)
          theta=next
        }
        assert.ok(Math.abs(theta-target)<1e-6,key+' '+theta+' wanted '+target)
      }
    }
    const hip=side+'Hip',shoulder=side+'Shoulder'
    assert.equal(jointTarget({},hip,125),90)
    assert.equal(jointTarget({[side+'Knee']:55},hip,125),125)
    assert.ok(jointTarget({[shoulder+'Out']:90},shoulder,-30)>jointTarget({},shoulder,-30))
    assert.equal(jointTarget({},hip,NaN),0)
  }
  for(const [a,b,max] of [[.44,.41,adultJoints.knee.x[1]],[.30,.26,adultJoints.elbow.x[1]]])for(let i=-50;i<=150;i++){
    const d=limbDistance(i/100,a,b,max)
    assert.ok(d<=a+b&&d>=linkDistance(a,b,max))
    assert.ok(Math.acos(Math.min(1,(d*d-a*a-b*b)/(2*a*b)))*180/Math.PI<max+.0001)
  }
})

test('older poses acquire contacts without rewriting the stored movement score',()=>{
  const s=createWorld(),p=s.people.Leo
  snapPose(s,'Leo')
  for(const f of Object.values(p.feet)){delete f.plant;delete f.contact}
  delete p.gait.contactSeq
  s.moves.push({by:'Leo',name:'original',keys:[{t:.5,values:{leftKnee:144}}]})
  const before=structuredClone(s.moves)
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  upgrade(copy)
  assert.deepEqual(copy.moves,before)
  for(const f of Object.values(copy.people.Leo.feet))assert.ok(f.contact&&f.plant.every(Number.isFinite))
  enqueue(copy,'Leo',[{op:'pose',joint:'leftElbow',amount:172}])
  tick(copy,1);tick(copy,.5)
  assert.equal(copy.people.Leo.joints.leftElbow,150)
  assert.match(copy.minds.Leo.result.result,/22\.0 degrees short/)
})

test('a damaged frame cannot lengthen an anchor or poison the next frame',async()=>{
  const body=await movementRig('Nia'),finish=createJointPass(body),hand=body.bones.hand_l
  finish(0,'same')
  const before=hand.quaternion.clone()
  hand.position.multiplyScalar(1.8);hand.scale.multiplyScalar(2)
  hand.quaternion.set(NaN,1,0,1)
  finish(1/60,'same')
  assert.ok(hand.position.equals(body.rest.hand_l.p)&&hand.scale.x<1.01)
  assert.ok(hand.quaternion.angleTo(before)<1e-6)
  hand.quaternion.set(1,0,0,0)
  finish(0,'same')
  assert.ok(hand.quaternion.angleTo(before)<1e-6)
})

test('both residents replay saved angles in the original units',async()=>{
  for(const name of ['Leo','Nia']){
    const values={leftThumb:45,rightThumb:90,leftKnee:135,rightWrist:-70,rightShoulder:-45,torsoYaw:45}
    const s=createWorld()
    s.people[name].joints=values
    s.moves.push({by:name,name:'original',keys:[{t:0,values:{...values}}]})
    const copy=upgrade(JSON.parse(JSON.stringify(s))),p=copy.people[name]
    snapPose(copy,name);tick(copy,1/60)
    assert.equal(p.motor.left.curl.thumb,.5)
    assert.deepEqual(Object.fromEntries(Object.keys(values).map(k=>[k,p.joints[k]])),{...values,torsoYaw:35})
    assert.deepEqual(copy.moves[0].keys[0].values,values)
    const body=await movementRig(name),motion=createMotion(body),thumb=body.bones.thumb_02_l
    motion.update(p,{dt:1/60,s:copy,name})
    const replay=thumb.quaternion.clone()
    motion.update({...p,motor:{...p.motor,left:{...p.motor.left,curl:{...p.motor.left.curl,thumb:.5}}}},{dt:1/60,s:copy,name})
    assert.ok(replay.angleTo(thumb.quaternion)<1e-6)
    p.joints={leftElbow:145,leftWrist:65}
    snapPose(copy,name)
    assert.equal(p.joints.leftWrist,65)
  }
})

test('both residents curl the thumb of a fist on the full command scale',()=>{
  for(const name of ['Leo','Nia']){
    const s=createWorld(),p=s.people[name]
    enqueue(s,name,[{op:'body',frames:movement([{fingers:'fist'}]),hold:true}])
    const peak={left:0,right:0}
    for(let i=0;i<90;i++){
      tick(s,1/60)
      for(const side of ['left','right'])peak[side]=Math.max(peak[side],p.motor[side].curl.thumb)
    }
    for(const side of ['left','right'])assert.ok(Math.abs(peak[side]-80/90)<1e-6,`${name} ${side}: ${peak[side]}`)
  }
  assert.deepEqual(adultJoints.thumbCmc.x,[0,50])
})

test('actual worker and fitted rigs stay within bounds through every named action and move',async t=>{
  const result=await runBench({all:true})
  t.diagnostic(result.runs+' sequences, '+result.frames+' rendered frames, '+JSON.stringify(result.max))
  assert.ok(result.runs>=400&&result.frames>50000)
  assert.equal(result.rows().length,0,'\n'+table(result))
})
