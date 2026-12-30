import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {chestPoint} from '../web/hands.js'
import {createStage,stageMoves} from '../web/stage.js'
import {createLife} from '../web/life.js'

const dt=1/60,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const radius=p=>Math.hypot(p.x,p.z-9.18)
function rig(s=createWorld()){
  const facts=[],p=s.people.Leo,q=s.people.Nia
  let now=0
  const stage=createStage(s,null,(n,msg)=>facts.push([n,msg]),()=>now)
  const command=(op,data={},who='Leo')=>stage.command(op,{who,...data})
  const status=(n='Leo')=>stage.public().people[n]
  function run(count=1){
    for(let i=0;i<count;i++){
      now+=dt
      if(stage.active()){stage.before(dt);tick(s,dt,stage);stage.step(dt)}
      else tick(s,dt)
      for(const resident of [p,q])if(resident)assert.ok(Number.isFinite(resident.x+resident.y+resident.z+resident.yaw))
    }
  }
  return {s,p,q,stage,facts,command,status,run}
}
test('bringing a seated rider resets anchors, carries a held prop and keeps minds independent',()=>{
  const {s,p,q,stage,facts,command,status,run}=rig()
  assert.equal(stage.active(),false);assert.equal(stage.describe('Leo'),'')
  const face=p.face={v:{browOuterUpLeft:.64}},mind=s.minds.Leo
  Object.assign(p,{seated:true,sitProgress:1,ride:'cart',held:'apple',speaking:true})
  s.things.push({id:'cart',rider:'Leo',x:21,z:2})
  command('bring',{},'both')
  assert.equal(s.things.at(-1).rider,null)
  assert.equal(p.sitProgress,0);assert.equal(p.ride,null)
  assert.equal(p.x,-.59);assert.equal(q.x,.59);assert.equal(p.z,9.18)
  assert.equal(p.yaw,Math.PI);assert.equal(dist(s.items.apple,p.hand),0)
  assert.equal(status().override,false);assert.equal(p.face,face);assert.equal(s.minds.Leo,mind);assert.ok(p.speaking)
  assert.ok(facts.some(([n,x])=>n==='Leo'&&/host moved/.test(x)))
  s.things.pop()
  command('keep',{},'both');run()
  assert.ok(status().keep);assert.match(stage.describe('Leo'),/cannot leave/)
  assert.ok(facts.some(([n,x])=>n==='Nia'&&/cannot leave/.test(x)))
  assert.equal(stage.describe('You'),'')
})
test('Keep blocks a real motor at the rim, survives reload, corrects external jumps and releases',()=>{
  const {s,p,command,run}=rig()
  command('keep')
  enqueue(s,'Leo',[{op:'walk',amount:3}])
  run(120)
  assert.ok(radius(p)<=1.18&&radius(p)>1.14)
  assert.equal(s.minds.Leo.result.ok,false)
  assert.match(s.minds.Leo.result.result,/stage boundary/)
  const r=rig(JSON.parse(JSON.stringify(s)))
  assert.ok(r.status().keep)
  r.p.x=11;r.p.z=20;r.run()
  assert.ok(radius(r.p)<=1.18)
  r.command('release');assert.equal(r.stage.active(),false)
  enqueue(r.s,'Leo',[{op:'walk',amount:2}]);r.run(100)
  assert.ok(radius(r.p)>1.18);assert.equal(r.s.minds.Leo.result.ok,true)
  delete r.s.people.Nia;delete r.s.minds.Nia
  assert.doesNotThrow(()=>r.command('release',{},'both'))
})
test('world-space drive follows collisions, stops on lost input and honours Keep',()=>{
  const {p,q,run,command,status,stage}=rig()
  command('keep',{},'both')
  const axes={x:1,z:0,turn:.42}
  command('drive',axes);run(6)
  assert.ok(p.x>-.5&&Math.abs(p.yaw)<3.1)
  run(30);const stopped=p.x;run(20)
  assert.equal(p.x,stopped);assert.equal(status().move,'')
  for(let i=0;i<20;i++){command('drive',axes);run(6)}
  assert.ok(dist(p,q)>=.51);assert.match(status().limit,/Nia/)
  for(let i=0;i<16;i++){command('drive',{x:0,z:1,turn:0});run(6)}
  assert.ok(radius(p)<=1.18);assert.match(status().limit,/stage boundary/)
  stage.disconnect();assert.ok(status().keep);assert.equal(status().move,'')
  command('release',{},'both');assert.equal(stage.active(),false)
})
test('springs move both palms and soles with constrained reach, free the body on drop or timeout',()=>{
  for(const part of ['leftHand','rightHand','leftFoot','rightFoot']){
    const {p,stage,status,command,run}=rig()
    command('bring')
    const arm=part.endsWith('Hand'),left=part.startsWith('left'),side=left?'left':'right'
    const get=()=>arm?p[left?'left':'hand']:p.feet[side]
    const start={...get()},delta={part,x:left?.18:-.18,y:.46,z:.19}
    command('pull',delta);run()
    const key=arm?side:part
    assert.ok(p.goals[key].live)
    assert.ok(get().y>start.y&&get().y<start.y+.04)
    run(24)
    assert.ok(get().y-start.y>.41,part);assert.equal(status().pull,part)
    assert.match(stage.describe('Leo'),/host is pulling/)
    const mid={...get()}
    command('pull',delta);run(12)
    assert.ok(dist(mid,get())<.003,'refresh does not accumulate its offset')
    command('pull',{...delta,x:left?4:-4,y:4,z:4});run(30)
    assert.match(status().limit,/reach/)
    // On this mark yaw is pi. Lifting a sole shifts the pelvis onto the
    // supporting leg, and the shoulders follow the moving chest.
    const {shift,advance,drop}=p.motor
    const socket=arm?chestPoint(p,[left?-.21:.21,.11,0]):
      {x:p.x+(left?.103:-.103)-shift,y:p.y+.91-p.crouch-drop,z:p.z+advance}
    const hinge=(arm?p.elbows:p.knees)[side],end={...get(),y:get().y+(arm?0:.104)}
    const length=arm?.29:.403
    assert.ok(Math.abs(dist(socket,hinge)-length)<1e-5,part)
    assert.ok(Math.abs(dist(hinge,end)-length)<1e-5,part)
    assert.ok(get().y>=0)
    if(arm)command('drop')
    run(60)
    assert.equal(status().pull,'');assert.equal(stage.active(),false)
    assert.equal(p.goals?.[key],undefined)
    assert.ok(dist(get(),start)<.02)
  }
})
test('head spring keeps anatomical limits and leaves the eyes, face and voice alone',()=>{
  const {p,command,run,stage}=rig()
  command('bring')
  const face=p.face={v:{eyeSquintLeft:.4},head:{tilt:2}}
  p.speaking=true;p.joints={eyeYaw:11,headYaw:9,headPitch:6}
  command('pull',{part:'head',x:1,y:1,z:0});run(35)
  assert.ok(p.joints.headYaw>=-75&&p.joints.headYaw< -73)
  // At full yaw the shared anatomical envelope reduces pitch from 50° to 32°.
  assert.ok(p.joints.headPitch>=32&&p.joints.headPitch<32.01)
  assert.equal(p.joints.eyeYaw,11);assert.equal(p.face,face);assert.ok(p.speaking)
  stage.disconnect();run()
  assert.deepEqual(p.joints,{eyeYaw:11,headYaw:9,headPitch:6})
})
test('a resident still hears, replies and completes an independent movement while a palm is held',async()=>{
  const {s,p,command,run,status}=rig(),calls=[],spoken=[]
  s.settings={auto:false,manner:'ask',wishes:'free'}
  const life=createLife(s,{brain:async(kind,c)=>{
    calls.push([kind,c.name])
    return kind==='hear'?{kind:'talk',reply:'I would like a break.'}:{mode:'pass',say:''}
  },ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,
  model:()=>({ready:true,sees:false,room:48000}),speak:r=>{spoken.push(r.text);return {timeline:{seconds:.5}}}})
  command('keep')
  command('pull',{part:'rightHand',x:-.2,y:.38,z:.12})
  enqueue(s,'Leo',[{op:'walk',amount:.32}])
  life.hear('Leo','Room','Anything to say?','Leo')
  for(let i=0;i<14;i++){run(3);life.step(.05);await null;await null}
  assert.equal(status().pull,'rightHand')
  assert.ok(calls.some(([kind,n])=>kind==='hear'&&n==='Leo'))
  assert.ok(spoken.includes('I would like a break.'))
  assert.ok(p.z>9.47);assert.equal(s.minds.Leo.practice.find(a=>a.op==='walk')?.ok,true)
})
test('snapshots keep the dragged hand, mirror both ways and never copy faces or eye aim',()=>{
  const {p,q,stage,command,status,run}=rig()
  command('keep',{},'both')
  q.face={v:{jawOpen:.3}};q.joints={eyeYaw:17}
  command('pull',{part:'rightHand',x:-.23,y:.73,z:.18});run(30)
  const at={...p.hand}
  command('freeze');command('drop');run(10)
  assert.equal(status().pull,'');assert.ok(status().frozen);assert.ok(dist(at,p.hand)<1e-6)
  command('mirror',{},'Nia');run()
  assert.ok(Math.abs(q.left.x+p.hand.x)<1e-6&&Math.abs(q.left.y-p.hand.y)<1e-6)
  assert.equal(q.joints.eyeYaw,17);assert.equal(q.face.v.jawOpen,.3)
  assert.throws(()=>command('mirror'),/not mirroring/)
  command('savePose',{name:'private rehearsal'},'both')
  assert.ok(!JSON.stringify(stage.public()).includes('private rehearsal'))
  command('thaw',{},'both');command('pose',{name:'private rehearsal'},'both');run()
  assert.ok(dist(at,p.hand)<1e-6)
  command('thaw',{},'both');command('mirror')
  command('move',{move:'wave'},'Nia');run(45)
  assert.ok(q.hand.y>1.6&&Math.abs(q.hand.y-p.left.y)<1e-5)
  assert.equal(status().mirror,'Nia')
  command('move',{move:'jump'},'Nia');run(34)
  assert.ok(p.air&&p.y>.6&&Math.abs(q.y-p.y)<1e-6)
  command('thaw');run(50);assert.equal(p.y,0)
})
test('an interrupted tick returns the motor queue, and a reload removes a temporary frozen neck',()=>{
  const {s,p,stage,run,command}=rig()
  command('keep')
  p.joints={headYaw:8}
  command('pull',{part:'head',x:1,y:0,z:0});run(22)
  command('freeze');run()
  assert.ok(p.joints.headYaw< -70)
  const restored=rig(JSON.parse(JSON.stringify(s)))
  assert.equal(restored.p.joints.headYaw,8);assert.ok(restored.status().keep)
  assert.equal(restored.status().frozen,false)
  command('thaw')
  enqueue(s,'Leo',[{op:'walk',amount:.4}])
  const own=p.queue
  command('move',{move:'dance'})
  stage.before(dt);assert.notEqual(p.queue,own)
  stage.step(dt);assert.equal(p.queue,own)
  assert.equal(p.queue[0].op,'walk');assert.equal(stage.public().people.Leo.move,'')
})
test('a saved routine plays on either resident after JSON reload and leaves their own queue intact',()=>{
  const {s,p,command,run}=rig()
  command('keep',{},'both')
  command('pull',{part:'head',x:-.24,y:0,z:0});run(28)
  command('savePose',{name:'look'})
  command('saveRoutine',{name:'test',steps:[{pose:'look',seconds:.4},{move:'wave'},{op:'jump'}]})
  const copy=rig(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(copy.stage.host(),{poses:['look'],routines:['test']})
  assert.equal(copy.status().pull,'')
  enqueue(copy.s,'Nia',[{op:'turn',amount:25}])
  copy.command('routine',{name:'test'},'Nia');copy.run(12)
  assert.ok(Math.abs(copy.q.joints.headYaw-p.joints.headYaw)<1e-6)
  copy.run(45);assert.ok(copy.q.hand.y>1.65)
  assert.equal(copy.q.queue[0]?.op,'turn');assert.equal(copy.s.minds.Nia.practice.length,0)
  copy.run(88);assert.ok(copy.q.y>.2)
  copy.run(120)
  assert.equal(copy.status('Nia').move,'');assert.equal(copy.q.y,0)
  assert.deepEqual(copy.s.minds.Nia.practice.map(r=>r.op),['turn'])
  assert.throws(()=>copy.command('deletePose',{name:'look'}),/still uses/)
  copy.command('deleteRoutine',{name:'test'});copy.command('deletePose',{name:'look'})
  assert.deepEqual(copy.stage.host(),{poses:[],routines:[]})
})
test('all physical presets complete, without host actions earning skills, answering tasks or awarding mood',()=>{
  const {s,command,status,run}=rig()
  command('keep')
  const m=s.minds.Leo
  m.current='pending';m.requests.pending={status:'active'}
  for(const move of stageMoves){
    m.mood.energy=s.minds.Nia.mood.energy=0
    command('move',{move})
    for(let i=0;status().move&&i<480;i++)run()
    assert.equal(status().move,'',move);assert.equal(status().limit,'',move)
    assert.deepEqual(m.mood,s.minds.Nia.mood,move)
  }
  command('move',{steps:[{op:'body',frames:[{time:.6,joints:{leftShoulder:80},turn:20}]}]})
  run(90)
  assert.deepEqual(m.mood,s.minds.Nia.mood)
  m.mood.energy=s.minds.Nia.mood.energy=0
  command('move',{steps:[{op:'raise',target:'right',amount:1.5}]})
  for(let i=0;status().move&&i<180;i++)run()
  assert.equal(status().move,'');assert.equal(status().limit,'')
  assert.deepEqual(m.mood,s.minds.Nia.mood)
  assert.deepEqual(m.requests.pending,{status:'active'})
  assert.deepEqual(s.skills.Leo,{});assert.equal(m.practice.length,0)
})
for(const name of ['Leo','Nia'])test(name+' jumps from the Stage at zero energy without spending resident energy',()=>{
  const {s,command,status,run}=rig(),p=s.people[name],other=name==='Leo'?'Nia':'Leo'
  command('keep',{},name)
  s.minds[name].mood.energy=s.minds[other].mood.energy=0
  command('move',{move:'jump'},name)
  let peak=0
  for(let i=0;status(name).move&&i<120;i++){run();peak=Math.max(peak,p.y)}
  assert.ok(peak>.7,`jump peaked at ${peak} m: ${status(name).limit}`)
  assert.equal(status(name).move,'');assert.equal(status(name).limit,'');assert.equal(p.y,0)
  assert.deepEqual(s.minds[name].mood,s.minds[other].mood)
  enqueue(s,name,[{op:'jump'}]);run()
  assert.equal(s.minds[name].result.ok,false)
  assert.match(s.minds[name].result.result,/energy needs 1\.00 points/)
  s.minds[name].mood.energy=s.minds[other].mood.energy=10
  enqueue(s,name,[{op:'jump'}]);run(120)
  assert.equal(s.minds[name].result.ok,true)
  assert.ok(Math.abs(s.minds[other].mood.energy-s.minds[name].mood.energy-1)<1e-8)
})
test('malformed controls fail before either resident or the library changes',()=>{
  const {s,p,command,stage,run}=rig()
  command('keep',{},'both')
  const bad=[
    ['drive',{x:NaN,z:0,turn:0}],['drive',{x:1,z:2,turn:0}],['pull',{part:'wing',x:0,y:1,z:0}],
    ['pull',{part:'head',x:null,y:1,z:0}],['move',{move:'__proto__'}],['move',{steps:[{op:'build'}]}],
    ['move',{steps:[{op:'pose',joint:'constructor',amount:1}]}],['move',{steps:[{op:'raise',target:'right',amount:99}]}],
    ['move',{steps:[{op:'body',frames:[{joints:{leftHip:Infinity}}]}]}],['move',{steps:[{op:'dance',moves:[]}]}],
    ['savePose',{name:' '}],['savePose',{name:'a'.repeat(41)}],['saveRoutine',{name:'a',steps:Array(25).fill({move:'wave'})}],
    ['saveRoutine',{name:'x',steps:[{move:'wave'},{pose:'unknown'}]}],['mirror',{}],['set',{active:false}]]
  const start=JSON.stringify(s)
  for(const [op,data] of bad)assert.throws(()=>command(op,data,'both'),Error,op)
  assert.throws(()=>command('bring',{},'__proto__'))
  assert.equal(JSON.stringify(s),start)
  p.held='apple';snapPose(s,'Leo')
  assert.throws(()=>command('pull',{part:'rightHand',x:0,y:.4,z:0},'both'),/Free the right hand/)
  command('move',{steps:[{op:'walk',amount:3},{op:'jump'}]});run(120)
  assert.match(stage.public().people.Leo.limit,/stage boundary/)
  assert.equal(p.y,0);assert.equal(s.minds.Leo.practice.length,0)
})
