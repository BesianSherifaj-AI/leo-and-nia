import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,upgrade,tick,reset,createStage,reviewMove,readMove,
  moveInfo,context,applyImpulse,snapPose,jointLimits} from '../web/engine.js'
import {chestPoint,chestOffset} from '../web/hands.js'
import {keep,teach,learn,moveTurn} from '../web/moves.js'
import {senses} from '../web/senses.js'

const key=(t,values)=>({t,values})
const bloom=[key(0,{torsoYaw:0,right:[.24,0,.2]}),key(.5,{torsoYaw:20,right:[.32,.12,.28],soft:.8}),key(1,{torsoYaw:0,right:[.24,0,.2]})]
const step=(s,k)=>{for(let i=0;i<k;i++)tick(s,1/60)}
function play(s,action,n='Leo'){
  const p=s.people[n]
  enqueue(s,n,[{op:'move',...action}])
  for(let i=0;(p.action||p.queue.length)&&i<1800;i++)tick(s,1/60)
  assert.ok(!p.action&&!p.queue.length,'Movement did not finish')
  return s.minds[n].result
}
const close=(x,y,epsilon=.0001)=>assert.ok(Math.abs(x-y)<epsilon,x+' differs from '+y)
const copy=s=>upgrade(JSON.parse(JSON.stringify(s)))

test('the compact model reply runs through the worker and replays the actual solved poses',()=>{
  const s=createWorld()
  const result=play(s,{op:'dance',moves:[{name:'bloom',keys:bloom}]},'Nia')
  assert.ok(result.ok,result.result)
  const {draft,frames,report}=reviewMove(s,'Nia')
  assert.deepEqual(draft,{name:'bloom',by:'Nia',keys:bloom})
  assert.equal(frames.length,3)
  assert.ok(report.start>0,'the first palm key needs a wind-up')
  assert.ok(report.maxMiss<.015)
  for(const [i,p] of frames.entries()){
    assert.ok(!p.action&&!p.queue&&!p.sense)
    assert.ok(p.feet.left.support||p.feet.right.support)
    chestOffset(p,p.hand).forEach((v,j)=>close(v,bloom[i].values.right[j],.015))
  }
  assert.equal(s.moves.length,0)
  assert.equal(reviewMove(s,'Leo'),null)
  assert.equal(context(s,'Nia','Nia').movement.draft,'bloom')
  assert.match(JSON.stringify(senses(s,'Nia')),/bloom/)
  assert.deepEqual(s.people.Nia.joints,{})
  assert.ok(!s.people.Nia.goals)
})
test('partial posture choices persist across trials and can return to individual defaults',()=>{
  const s=createWorld(true),p=s.people.Leo
  assert.ok(play(s,{op:'posture',posture:{weight:-.84,relax:.1}}).ok)
  step(s,50);close(p.motor.pose.weight,-.84)
  assert.ok(play(s,{op:'posture',posture:{lean:.13}}).ok)
  assert.ok(!play(s,{op:'posture',posture:{relax:3}}).ok)
  play(s,{keys:[key(.9,{weight:.4,lean:-.2})]})
  assert.deepEqual(p.posture,{weight:-.84,relax:.1,lean:.13})
  assert.ok(play(s,{op:'posture',posture:null}).ok)
  step(s,50);assert.ok(p.motor.pose.weight>0)
})
test('sparse tracks have independent timing, softness changes trajectory and zero is meaningful',()=>{
  const sample=soft=>{
    const s=createWorld(true),p=s.people.Leo
    enqueue(s,'Leo',[{op:'move',keys:[key(.25,{eyeYaw:10}),key(1,{torsoYaw:32,soft}),key(1.3,{eyeYaw:0})]}])
    step(s,15)
    close(p.joints.eyeYaw,10)
    const angle=p.joints.torsoYaw
    step(s,80)
    assert.equal(reviewMove(s,'Leo').report.samples[2].actual.eyeYaw,0)
    return angle
  }
  close(sample(0),8);close(sample(1),3.3125)
})
test('every joint is a legal channel, invalid data rejects the whole batch',()=>{
  const s=createWorld(true)
  const values=Object.fromEntries(Object.keys(jointLimits).map(k=>[k,0]))
  assert.ok(play(s,{keys:[key(.1,values)]}).ok)
  for(const keys of [[],[key(.1,{})],[key(-1,{step:1})],[key(.1,{soft:.4})],
    [key(.2,{step:1}),key(.2,{step:0})],[key(.1,{left:[0,NaN,0]})],[key(1,{torsoYaw:Infinity})],
    [key(.1,{soft:2,weight:0})],[key(.1,{constructor:2})],[key(.1,{madeUp:0})]]){
    assert.throws(()=>enqueue(s,'Leo',[{op:'turn',amount:30},{op:'move',keys}]))
    assert.equal(s.people.Leo.queue.length,0)
  }
  assert.throws(()=>enqueue(s,'Leo',[{op:'move',name:' ',keys:bloom}]))
})
test('limit, speed and support feedback refer to the key that missed',()=>{
  const s=createWorld(true)
  const result=play(s,{keys:[key(.05,{rightElbow:180}),key(.8,{leftHip:35,rightHip:25})]})
  assert.equal(result.ok,false)
  const {limits,samples}=reviewMove(s,'Leo').report
  assert.ok(limits.some(i=>i.t===.05&&/150/.test(i.what)))
  assert.ok(samples[0].actual.rightElbow<15)
  assert.ok(limits.some(i=>i.t===.8&&/support/.test(i.what)))
  assert.ok(['leftHip','rightHip'].some(k=>samples[1].actual[k]===null))
  assert.equal(s.moves.length,0)
})
test('a joint command outside its range reports the cut even when the body reaches the limited target',()=>{
  const s=createWorld()
  play(s,{keys:[key(1.5,{torsoYaw:48}),key(2.5,{torsoYaw:35})]})
  const {limits,samples}=reviewMove(s,'Leo').report
  assert.equal(samples[0].actual.torsoYaw,35)
  assert.ok(limits.some(i=>i.t===1.5&&/torsoYaw.*48.*35.*joint limit/.test(i.what)))
  assert.ok(!limits.some(i=>i.t===2.5&&i.what.includes('torsoYaw')))
  assert.match(moveTurn(s,'Leo',false).result,/torsoYaw.*48.*35.*joint limit/)
})
test('private revision can retime, add and remove keys and explicitly replace a saved copy',()=>{
  const s=createWorld()
  play(s,{keys:[key(.1,{headYaw:90}),key(.2,{headYaw:0})]})
  assert.ok(play(s,{cmd:'keep',name:'Turn'}).ok)
  const initial=readMove(s,'Leo','Turn')
  assert.deepEqual(Object.keys(s.moves[0]).sort(),['by','keys','name'])
  const changes=[{t:.1,at:.5,values:{headYaw:14}},{t:.2,remove:true},{t:1,values:{headYaw:0}}]
  assert.ok(play(s,{cmd:'edit',name:'Turn',changes}).ok)
  assert.deepEqual(readMove(s,'Leo','Turn'),initial)
  assert.ok(!play(s,{cmd:'keep',name:'Turn'}).ok)
  assert.ok(play(s,{cmd:'keep',name:'Turn',replace:true}).ok)
  assert.equal(s.moves.length,1)
  assert.equal(s.moves[0].keys[0].t,.5)
  assert.ok(!play(s,{cmd:'edit',changes:[{t:.5,values:{constructor:1}}]}).ok)
  assert.ok(play(s,{cmd:'review'}).ok)
  assert.deepEqual(reviewMove(s,'Leo').draft.keys,s.moves[0].keys)
  assert.throws(()=>readMove(s,'Nia','Turn'))
  assert.ok(!play(s,{cmd:'play',name:'Turn'},'Nia').ok)
})
test('offer and acceptance are separate choices, receipts are independent and saved',()=>{
  const s=createWorld()
  play(s,{keys:[key(.6,{headPitch:-15})]})
  keep(s,'Leo','Tilt')
  assert.throws(()=>learn(s,'Nia','Leo','Tilt'))
  teach(s,'Leo','Tilt','Nia')
  assert.deepEqual(moveInfo(s,'Nia').lessons,[{by:'Leo',name:'Tilt'}])
  assert.equal(s.people.Nia.action,null)
  assert.deepEqual(moveInfo(s,'Nia').mine,[])
  const r=copy(s)
  assert.ok(play(r,{cmd:'learn',by:'Leo',name:'Tilt',as:'Quiet'},'Nia').ok)
  assert.ok(play(r,{cmd:'play',name:'Quiet'},'Nia').ok)
  assert.equal(r.moveLessons.length,0)
  assert.equal(r.moves[1].by,'Nia')
  assert.notEqual(r.moves[1].keys,r.moves[0].keys)
  reset(r,'Environment');assert.equal(r.moves.length,2)
  reset(r,'Creations');assert.deepEqual(r.moves,[])
  assert.equal(reviewMove(r,'Leo'),null)
})
test('a named routine composes displacements and aligns to a real beat, without guessing missing tempo',()=>{
  const s=createWorld(true)
  play(s,{keys:[key(0,{step:0}),key(1,{step:.15})]})
  keep(s,'Leo','Step')
  const z=s.people.Leo.z
  assert.ok(!play(s,{cmd:'play',name:'Step',sync:true}).ok)
  const at=s.time+.25
  s.tune={at,bpm:120,over:false}
  const r=play(s,{routine:['Step','Step'],name:'Two',sync:true})
  assert.ok(r.ok,r.result)
  const t=reviewMove(s,'Leo')
  close(t.report.start,at)
  close(t.draft.keys.at(-1).values.step,.3)
  close(z-s.people.Leo.z,.3)
  close(t.report.finished-at,1,.04)
  assert.ok(play(s,{cmd:'keep',name:'Pair'}).ok)
})
test('a fall interrupts the trial, gives a time and cause, and waits for a chosen recovery',()=>{
  const s=createWorld(true),p=s.people.Leo
  enqueue(s,'Leo',[{op:'move',keys:[key(1,{rightShoulder:40})]},{op:'walk',amount:2}])
  step(s,12);applyImpulse(s,'Leo',{x:210,z:0});step(s,100)
  const {report}=reviewMove(s,'Leo')
  assert.ok(!report.ok)
  assert.match(report.text,/lost balance/)
  assert.ok(report.balance.some(b=>b.state==='lost'&&b.t>.15&&b.cause))
  assert.equal(p.queue.length,0)
  assert.equal(p.fall.phase,'down')
  assert.match(play(s,{cmd:'review'}).result,/lost balance/)
  assert.equal(p.fall.phase,'down')
  assert.ok(play(s,{op:'getup'}).ok)
  assert.ok(!p.fall&&!p.ground)
})
test('a chosen jump has one impulse, an actual landing and no hovering on completion',()=>{
  const s=createWorld(true),p=s.people.Leo
  enqueue(s,'Leo',[{op:'move',keys:[key(.2,{jump:1}),key(.4,{headPitch:4})]}])
  let count=0,impact=0,high=0,was=false
  for(let i=0;i<120;i++){
    tick(s,1/60)
    if(p.air&&!was)count++
    was=p.air;high=Math.max(high,p.y);impact=Math.max(impact,p.motor.landing)
  }
  assert.equal(count,1);assert.ok(high>.5&&impact>3)
  assert.ok(!p.action&&!p.air);close(p.y,0)
  const report=reviewMove(s,'Leo').report
  assert.equal(report.ok,true,report.text)
  assert.ok(Math.abs(report.flights[0].height-high)<.01)
  assert.match(report.text,/You jumped \d+ cm high, 0\.\d+ s in the air, landed on both feet/)
})
test('a hand limit does not erase a measured jump',()=>{
  const s=createWorld(true)
  play(s,{keys:[key(.2,{jump:1,right:[.9,.6,.8]}),key(.6,{headPitch:5})]})
  const r=reviewMove(s,'Leo').report
  assert.ok(r.ok&&r.limits.length&&!r.exact,r.text)
  assert.ok(r.text.startsWith('You jumped')&&r.text.split('. ').length<=3)
})
test('ordinary jumps and body poses report their own measured flights',()=>{
  for(const row of [{op:'jump'},{op:'body',frames:[{time:.2,jump:true,joints:{}}]}]){
    const s=createWorld()
    const result=play(s,row)
    assert.equal(result.ok,true,result.result)
    assert.match(result.result,/You jumped \d+ cm high, 0\.\d+ s in the air, landed on both feet/)
  }
})
test('stop restores the pre-trial body, a mid-move save resumes, blind review stays nonvisual',()=>{
  const s=createWorld(true),p=s.people.Leo
  p.joints={headYaw:4}
  s.minds.Leo.vision=false
  enqueue(s,'Leo',[{op:'move',keys:[key(1,{crouch:.2,headYaw:15})]}])
  step(s,28);const restored=copy(s)
  halt(s,'Leo')
  close(p.crouch,0);assert.deepEqual(p.joints,{headYaw:4})
  assert.match(reviewMove(s,'Leo').report.text,/Interrupted/)
  step(restored,65)
  const t=reviewMove(restored,'Leo')
  assert.ok(t.report.ok);assert.equal(t.frames.length,0)
  assert.equal(t.report.samples[0].actual.headYaw,15)
})
test('live world holds isolate residents and limbs, reject nonfinite input and expire on reload',()=>{
  const s=createWorld(),p=s.people.Leo,stage=createStage(s)
  p.yaw=.48;snapPose(s,'Leo')
  const q=chestPoint(p,[.32,.1,.28])
  stage.hold('Leo','rightHand',q)
  stage.hold('Leo','leftFoot',[p.x-.12,.12,p.z-.22])
  q.y=100;step(s,48)
  assert.ok(stage.inspect('Leo','right').error<.015)
  assert.equal(stage.inspect('Nia','right').active,false)
  assert.ok(!copy(s).people.Leo.goals)
  assert.throws(()=>stage.hold('Leo','right',[Infinity,0,0]))
  assert.throws(()=>stage.hold('Leo','neck',[0,0,0]))
  stage.release('Leo','leftFoot')
  assert.equal(stage.inspect('Leo','leftFoot').active,false)
  assert.equal(stage.inspect('Leo','right').active,true)
  assert.ok(stage.release('Leo'));assert.equal(stage.release('Leo'),false)
})
test('stage overrides are measured against the authored palm, a working grip has priority',()=>{
  const s=createWorld(),p=s.people.Leo,stage=createStage(s)
  stage.hold('Leo','right',chestPoint(p,[.32,.1,.22]))
  const r=play(s,{keys:[key(.7,{right:[.3,-.15,.24]})]})
  assert.match(r.result,/stage override/)
  assert.ok(reviewMove(s,'Leo').report.maxMiss>.18)
  p.held='ball';step(s,30)
  assert.equal(stage.inspect('Leo','right').reason,'working')
  stage.release('Leo');step(s,10)
  assert.equal(p.held,'ball')
})

test('a step after a turn waits for the join and follows the new bearing',()=>{
  const s=createWorld(true),p=s.people.Leo
  const routine=[{name:'turn',keys:[key(1,{turn:90})]},{name:'step',keys:[key(1,{step:.35})]}]
  enqueue(s,'Leo',[{op:'move',routine}])
  step(s,56);close(p.x,0);close(p.z,0)
  step(s,90);close(p.x,.35);close(p.z,0)
  assert.equal(reviewMove(s,'Leo').report.ok,true)
})
test('joint-only reaches respect obstacles and measured ankle roll is independent of a knee key',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,yaw:0,z:2})
  snapPose(s,'Leo')
  const r=play(s,{keys:[key(1.2,{leftAnkle:20,rightShoulder:80,rightElbow:18})]})
  assert.ok(r.ok,r.result)
  const f=reviewMove(s,'Leo').frames[0]
  close(f.feet.left.roll,20*Math.PI/180)
  assert.ok(f.feet.left.support)
  assert.ok(f.elbows.right)
  // The same arm cannot hit an end pose inside the chest or pass through it.
  const result=play(s,{keys:[key(.6,{right:[0,0,0]})]})
  assert.ok(!result.ok)
  assert.match(result.result,/missed/)
  Object.assign(p,{x:3.25,z:1.83,yaw:0})
  snapPose(s,'Leo')
  const blocked=play(s,{keys:[key(1.3,{rightShoulder:45,rightElbow:5,crouch:.42})]})
  assert.match(blocked.result,/table/)
  const actual=reviewMove(s,'Leo').report.samples[0].actual
  assert.equal(actual.rightShoulder,null)
  assert.ok(actual.right.every(Number.isFinite))
})
test('visual review is bounded, separate from the action and gated at read time',async()=>{
  const {moveTurn}=await import('../web/moves.js')
  const s=createWorld(true)
  play(s,{keys:Array.from({length:18},(_,i)=>key(i*.1,{headYaw:i}))})
  const a=moveTurn(s,'Leo')
  assert.equal(a.actual.length,8);assert.equal(a.total,18)
  assert.equal(a.keys.at(-1).values.headYaw,17)
  a.keys[0].values.headYaw=68
  assert.equal(reviewMove(s,'Leo').draft.keys[0].values.headYaw,0)
  assert.equal(reviewMove(s,'Leo').frames.length,8)
  s.minds.Leo.vision=false
  assert.deepEqual(reviewMove(s,'Leo').frames,[])
})
