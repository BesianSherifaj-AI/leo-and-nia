import test from 'node:test'
import assert from 'node:assert/strict'
import {createMuscles,muscleNames,muscleInfo} from '../web/muscles.js'
import {createWorld,enqueue,halt,tick} from '../web/engine.js'
import {goalFor} from '../web/life.js'
import {mind,rig} from './life-rig.js'
import {loadRig} from './rig.mjs'
import {createMotion} from '../web/motion.js'

const flex={op:'muscle',cmd:'tense',muscle:'biceps',side:'left',level:.8,seconds:2}
const hold=(c,seconds,p={},load)=>{
  for(let i=0;i<Math.round(seconds*60);i++)c.update(1/60,p,load)
}
const at=(c,name,side='left')=>c.values[c.names.indexOf(name)+(side==='left'?0:c.names.length)]

test('the shader palette is stable, bilateral and independent for every channel',()=>{
  const c=createMuscles(),original=c.values
  assert.equal(c.names,muscleNames)
  assert.equal(new Set(c.names).size,30)
  assert.ok(c.values instanceof Float32Array)
  assert.equal(c.values.length,60)
  hold(c,.25)
  assert.ok(c.values.every(v=>v===0))
  c.tense('hand','left',1,.1)
  c.update(1)
  assert.ok(at(c,'hand')<.01)
  for(const side of ['left','right'])for(const name of c.names){
    assert.ok(c.tense(name,side,.8,.5))
    hold(c,.5)
    assert.ok(at(c,name,side)>.79)
    assert.ok(at(c,name,side==='left'?'right':'left')<.4)
    hold(c,1)
    assert.ok(at(c,name,side)<.4)
  }
  assert.equal(c.values,original)
  for(const args of [['unknown','left',1],['biceps','other',1],['biceps','left',NaN],['biceps','right',2]])
    assert.equal(c.tense(...args),false)
  c.tense('biceps','both',1)
  hold(c,2)
  c.tense('biceps','right',0)
  hold(c,1)
  assert.ok(at(c,'biceps')>.99&&at(c,'biceps','right')<.01)
  assert.ok(c.values.every(v=>v>=0&&v<=1))
})

test('gravity uses the solved lever, including reversed elbow torque, and grip tracks the load',()=>{
  const c=createMuscles(),p={x:0,y:0,z:0,yaw:0,elbows:{left:{x:-.21,y:1.125,z:0}},
    left:{x:-.21,y:.835,z:0},motor:{left:{load:5}}}
  hold(c,1,p)
  const vertical=at(c,'biceps')
  assert.ok(vertical<.01&&at(c,'hand')>.45)
  p.left={x:-.21,y:1.125,z:-.29}
  hold(c,1,p)
  assert.ok(at(c,'biceps')>.55&&at(c,'biceps','right')<.01)
  assert.ok(at(c,'deltoid_front')>.25&&at(c,'forearm_flexors')>.3)
  hold(c,1,p,{left:0})
  assert.ok(at(c,'biceps')<.1&&at(c,'hand')<.01)
  p.elbows.left.y=1.705
  p.left={x:-.21,y:1.705,z:.29}
  hold(c,1,p)
  assert.ok(at(c,'triceps')>.45&&at(c,'biceps')<.01)
})

test('changing joint angles recruits antagonists and knee load follows contact',()=>{
  const c=createMuscles()
  hold(c,.5)
  c.update(.05,{joints:{rightElbow:70}})
  assert.ok(at(c,'biceps','right')>.25)
  c.update(.05,{joints:{rightElbow:5}})
  assert.ok(at(c,'triceps','right')>.25)
  hold(c,.5,{crouch:.5,feet:{left:{support:1},right:{support:0}}})
  assert.ok(at(c,'vastus_lateralis')>.45&&at(c,'vastus_lateralis','right')<.01)
  assert.ok(at(c,'soleus')>.2&&at(c,'soleus','right')<.01)
})

test('the final skinning joints override an unreachable hand goal',()=>{
  const byName={}
  const names=['upperarm','lowerarm','hand','thigh','calf','foot']
  for(const [i,name] of names.entries()){
    const elements=new Float32Array(16)
    elements[12]=-.21;elements[13]=[1.415,1.125,.835,.9,.5,.1][i]
    byName[name+'_l']={matrixWorld:{elements},updateWorldMatrix(){}}
  }
  const c=createMuscles({who:'nia',skeleton:{byName}})
  hold(c,1,{left:{x:0,y:0,z:-10}},{left:6})
  assert.ok(at(c,'biceps')<.01)
  byName.hand_l.matrixWorld.elements[13]=1.125
  byName.hand_l.matrixWorld.elements[14]=-.29
  hold(c,1,{},{left:6})
  assert.ok(at(c,'biceps')>.65)
})

test('both fitted rigs consume the engine action after IK without altering the pose',async()=>{
  for(const name of ['Leo','Nia']){
    const who=name.toLowerCase(),body=await loadRig(who),s=createWorld(),p=s.people[name]
    const c=createMuscles({who,skeleton:{byName:body.bones}}),motion=createMotion(body)
    enqueue(s,name,[flex])
    tick(s,.5)
    motion.update(p,{dt:1/60,s})
    const pose=JSON.stringify(p),rotation=body.bones.lowerarm_l.quaternion.clone()
    hold(c,.5,p,s)
    assert.equal(JSON.stringify(p),pose)
    assert.ok(body.bones.lowerarm_l.quaternion.equals(rotation))
    assert.ok(at(c,'biceps')>.79&&at(c,'biceps','right')<.25)
  }
})

test('headless timing, recovery, interruption, validation and plain save state',()=>{
  const s=createWorld(),p=s.people.Leo
  tick(s,.1)
  assert.equal(p.action,null)
  for(const invalid of [{level:1.1},{muscle:'no'},{side:'Leo'},{seconds:0},{cmd:'relax'}])
    assert.throws(()=>enqueue(s,'Leo',[{...flex,...invalid}]))
  assert.equal(p.queue.length,0)
  enqueue(s,'Leo',[flex])
  tick(s,1)
  assert.match(muscleInfo(p),/left biceps 80%/)
  const copy=JSON.parse(JSON.stringify(s))
  tick(s,1)
  assert.equal(p.action,null)
  assert.match(s.minds.Leo.result.result,/left biceps 80%.*fatigue left biceps 5%/)
  tick(copy,1)
  assert.equal(copy.people.Leo.action,null)
  assert.equal(copy.minds.Leo.result.ok,true)
  for(let i=0;i<16;i++)tick(s,1)
  assert.doesNotMatch(muscleInfo(p),/left biceps 5%/)
  enqueue(s,'Leo',[flex])
  tick(s,.25)
  halt(s,'Leo')
  tick(s,1)
  assert.equal(p.action,null)
  assert.doesNotMatch(muscleInfo(p),/left biceps 80%/)
})

test('the resident chooses both actions and receives the measured result before the next choice',async()=>{
  const turns=[flex,{cmd:'relax',side:'left',muscle:'biceps',seconds:1}]
  const m=mind({moves:()=>({moves:[turns.shift()],then:turns.length?'keep going':'finished',say:'',see:''})})
  const {s,life,run}=rig({brain:m.brain})
  s.settings.auto=false
  life.direct('Nia',goalFor('dance','',{host:true}))
  await run(7)
  const records=m.asked.filter(([k])=>k==='moves').map(([,c])=>c)
  assert.equal(records.length,2)
  assert.match(records[1].done.at(-1),/Tensed at 80% for 2 s.*left biceps/)
  assert.match(records[1].movement.muscles,/Estimated fatigue/)
  assert.match(s.minds.Nia.result.result,/Released voluntary effort.*left biceps/)
  assert.equal(s.minds.Leo.practice.some(a=>a.op==='muscle'),false)
})

test('a carried mass acts at the palm while the forearm still loads its own midpoint',()=>{
  const byName={}
  for(const [i,name] of ['upperarm','lowerarm','hand','thigh','calf','foot'].entries()){
    const y=[1.4,1.1,1.1,.9,.5,.1][i],z=i===2?-.25:0
    const elements=[1,0,0,0,0,0,-1,0,0,1,0,0,-.21,y,z,1]
    byName[name+'_l']={matrixWorld:{elements},updateWorldMatrix(){}}
  }
  const c=createMuscles({skeleton:{byName,marks:{palm_l:[0,.06,0]}}})
  const p={sense:{body:{bodyKg:70}}}
  hold(c,1,p,{left:5})
  const Nm=9.81*(5*.31+.022*70*.125)
  assert.ok(Math.abs(at(c,'biceps')*27-Nm)<.001)
  assert.ok(Math.abs(at(c,'deltoid_front')*46-Nm)<.001)
  // Turn the hand back. The forearm stays still.
  byName.hand_l.matrixWorld.elements[6]=1
  hold(c,1,p,{left:5})
  assert.ok(Math.abs(at(c,'biceps')*27-9.81*(5*.19+.022*70*.125))<.002)
})

test('straight elbow bracing is continuous across a small bend under load',()=>{
  const byName={}
  for(const [i,name] of ['upperarm','lowerarm','hand','thigh','calf','foot'].entries()){
    const y=i<3?1.4:.9-.38*(i-3),z=i<3?-.25*i:0
    const elements=[1,0,0,0,0,1,0,0,0,0,1,0,-.21,y,z,1]
    byName[name+'_l']={matrixWorld:{elements},updateWorldMatrix(){}}
  }
  const c=createMuscles({skeleton:{byName,marks:{palm_l:[0,0,-.06]}}})
  hold(c,1,{},{left:5})
  const brace=at(c,'biceps')
  assert.ok(brace>.6)
  for(const delta of [-.005,.005]){
    byName.hand_l.matrixWorld.elements[13]=1.4+delta
    hold(c,1,{},{left:5})
    assert.ok(Math.abs(at(c,'biceps')-brace)<.05&&at(c,'triceps')<.12)
  }
})
