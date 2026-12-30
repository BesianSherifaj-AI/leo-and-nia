// Worker boundary tests. The model can finish at any moment, including after
// its evidence goes stale or the owner changes the active sensory channels.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {freshBody} from '../web/senses.js'
import {createLife} from '../web/life.js'

const quiet={mode:'pass',say:''}
const finish=async()=>{for(let i=0;i<9;i++)await null}
function room({motion='list',manner='ask',eyes,answer}={}){
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia,m=s.minds.Leo
  Object.assign(p,{x:0,z:1.5,yaw:0,pitch:-.32,sense:{...freshBody(),body:{contacts:[]}}})
  Object.assign(q,{x:0,z:-1,yaw:Math.PI,pitch:0,sense:{...freshBody(),body:{contacts:[]}}})
  Object.assign(s.items.apple,{x:.4,z:-.5,y:.8})
  Object.assign(s.items.ball,{x:-.5,z:-.7,y:.16})
  s.time=10;s.sky.hour=12;s.people.You.away=true;s.settings={motion,manner,auto:false}
  const calls=[],clips=[],gestures=[],pending=[]
  const life=createLife(s,{model:()=>({ready:true,room:48000,sees:!!eyes}),ready:()=>true,demo:()=>false,
    changed(){},engaged:()=>false,eyes,playCues:(_,n,cues)=>gestures.push(cues),speak:r=>clips.push(r),
    brain:(k,c)=>{
      calls.push({k,c:structuredClone(c)})
      return answer?answer(k,c):new Promise(resolve=>pending.push(resolve))
    }})
  const step=async(dt=.3)=>{s.time+=dt;life.step();await finish()}
  const send=(text='What changed?',channel='Room')=>life.hear('Leo',channel,text,'Leo')
  const resolve=async r=>{assert.ok(pending.length,'No decision in flight');pending.shift()(r);await finish()}
  return {s,m,p,q,life,calls,clips,gestures,send,resolve,step}
}
const work={kind:'yes',steps:[{do:'take',what:'apple'}],task:'pick up the apple',finished:true,
  reply:'old answer',express:[{at:'start',seconds:1,moves:[{part:'nod',amount:.5}]}],edits:[{slot:0,text:'old slot'}]}

test('the next turn gets real times and movement from the interval spent deciding',async()=>{
  const r=room()
  r.send()
  r.s.items.ball.x+=1.2;await r.step(.5)
  r.life.tell('Nia','Can you hear me?')
  await r.step(3.5);await r.resolve(quiet)
  assert.equal(r.calls.length,1)
  r.send()
  const c=r.calls[1].c
  assert.equal(c.image,undefined);assert.equal(c.motion.during,true)
  assert.match(c.motion.lines.join(' '),/3.5s ago .*basketball moved 1.2 m right/)
  assert.match(c.motion.lines.join(' '),/Nia said/)
  assert.ok(!JSON.stringify(r.s.minds.Leo).includes('basketball moved'))
})
test('a taken target invalidates the complete uncommitted reply and refreshes the same private question',async()=>{
  const r=room()
  r.send('Pick the apple up?','Leo')
  r.q.heldLeft='apple';await r.step(8)
  await r.resolve(work)
  assert.equal(r.m.working[0],'');assert.ok(!r.m.doing)
  assert.deepEqual([r.s.chat.length,r.clips.length,r.gestures.length,r.p.queue.length],[0,0,0,0])
  await r.step()
  const {c,k}=r.calls.at(-1)
  assert.equal(r.calls.length,2);assert.equal(k,'hear')
  assert.equal(c.text,'Pick the apple up?');assert.equal(c.private,true);assert.equal(c.must,false)
  assert.match(c.motion.lines.join(' '),/Nia picked up the apple/)
  assert.equal(c.motion.recheck,true);assert.ok(!c.small.includes('apple'))
  await r.resolve({kind:'talk',reply:'I saw Nia take it.'})
  assert.equal(r.s.chat.length,1);assert.equal(r.s.chat[0].channel,'Leo');assert.equal(r.clips.length,0)
})
test('a contact interrupts an Order before delivery and a fresh Order keeps its authority',async()=>{
  const r=room({manner:'order',motion:'off'})
  r.send('Please walk forward.')
  r.p.sense.body.contacts=[{part:'left hand',other:'Nia’s right hand'}]
  await r.step(2);await r.resolve({...work,kind:'order',steps:[{do:'walk',forward:1}]})
  await r.step()
  assert.equal(r.calls.length,2)
  const c=r.calls[1].c
  assert.equal(c.must,true);assert.equal(c.source,'host');assert.equal(c.motion.recheck,true)
  assert.match(c.feedback,/Contact/);assert.equal(r.s.chat.length,0)
  await r.resolve({kind:'order',steps:[{do:'wait',seconds:3}],finished:true,reply:''})
  assert.equal(r.m.tasks[0].must,true);assert.equal(r.m.tasks[0].status,'active')
})
test('a falling object can interrupt action without forcing a response to the next event',async()=>{
  const r=room()
  r.send()
  r.s.items.apple.y=.11;await r.step(1);await r.resolve({kind:'talk',reply:'Old.'})
  await r.step()
  assert.equal(r.calls.length,2);assert.match(r.calls[1].c.feedback,/fell/)
  r.p.sense.body.contacts=[{part:'right hand',other:'Nia’s right hand'}]
  await r.step(2);await r.resolve(quiet);await r.step(5)
  assert.equal(r.calls.length,2);assert.deepEqual(r.clips,[])
})
test('a second host Order waits for the first answer, then cancellation and reset stay final',async()=>{
  const r=room({manner:'order'})
  r.send('First');await r.step()
  r.send('New')
  assert.equal(r.calls.length,1)
  await r.resolve({kind:'cannot',reason:'Cannot carry that out.'})
  assert.equal(r.s.chat.length,0);assert.ok(!r.m.doing)
  await r.step()
  assert.equal(r.calls[1].c.text,'New',JSON.stringify(r.calls.map(q=>[q.k,q.c.text])))
  r.life.stop('Leo');await r.resolve({kind:'talk',reply:'too late'})
  r.life.reset();await r.step()
  r.send('After reset')
  assert.ok(!JSON.stringify(r.calls.at(-1).c.motion||{}).includes('basketball'))
  assert.equal(r.s.chat.length,0)
})
test('a queued step checks its target again after an explicitly chosen delay',async()=>{
  const r=room()
  r.send()
  await r.resolve({...work,reply:'',express:[],steps:[{do:'wait',seconds:3},{do:'take',what:'apple'}]})
  await r.step()
  r.q.held='apple';await r.step(1);await r.step(3);await r.step()
  assert.equal(r.calls.at(-1).k,'act')
  assert.match(r.calls.at(-1).c.feedback,/visible|held|available/)
  assert.equal(r.p.action,null);assert.equal(r.p.queue.length,0)
})
test('stale work is bounded even if the scene never settles',async()=>{
  const r=room({manner:'order'})
  r.send()
  for(let i=0;i<3;i++){
    r.p.x+=.6;await r.step(3)
    await r.resolve({kind:'order',steps:[{do:'walk',forward:1}],finished:true,reply:'Yes.'})
    await r.step()
  }
  // Three looks in a row, then a pause. The order itself is not dropped: it is asked again later.
  await r.step(1)
  assert.equal(r.calls.length,3);assert.equal(r.clips.length,0)
  assert.equal(r.m.orders.length,1);assert.ok(r.m.orders[0].due>r.s.time)
  await r.step(10)
  assert.equal(r.calls.length,4);assert.equal(r.calls[3].k,'hear')
  assert.ok(!r.m.tasks.some(t=>t.manual))
})
test('list mode avoids camera reads and disabled senses cannot reappear in memory',async()=>{
  let reads=0
  const r=room({eyes:()=>{reads++;return 'data:image/jpeg;base64,AA=='}})
  r.send();r.s.items.ball.x+=1;await r.step()
  r.m.vision=false;r.m.hearing=false
  r.life.tell('Nia','A sound');await r.resolve(quiet);await r.step()
  r.send();const c=r.calls[1].c
  assert.equal(reads,0);assert.ok(!c.image)
  assert.doesNotMatch(JSON.stringify(c.motion||{}),/A sound|basketball/)
  assert.doesNotMatch(JSON.stringify(r.s),/data:image/)
})
test('off keeps a single view and no deferred question saves a camera frame',async()=>{
  let reads=0
  const r=room({motion:'off',eyes:()=>{reads++;return 'data:image/jpeg;base64,AA=='}})
  r.send('Recall this','Leo')
  assert.match(r.calls[0].c.image,/data:image/)
  await r.resolve({mode:'later',seconds:4})
  assert.equal(reads,1);assert.doesNotMatch(JSON.stringify(r.m.pending),/data:image/)
  await r.step(4.1);assert.equal(reads,2)
  await r.resolve(quiet)
})
test('a silent answer remains silent even if the environment changes',async()=>{
  const r=room()
  r.send();r.s.items.apple.y=.11;await r.step()
  await r.resolve({kind:'talk',reply:''});await r.step()
  assert.equal(r.calls.length,1);assert.equal(r.clips.length,0)
})
test('a queued clip is heard at playback, and a private exchange stays out of a public prompt',async()=>{
  const r=room()
  r.life.tell('Leo','My turn.')
  r.life.tell('Nia','Now mine.')
  assert.ok(!r.m.heard?.length)
  await r.step(2.5)
  assert.match(r.m.heard.at(-1).what,/Now mine/);assert.equal(r.m.heard.at(-1).at,r.s.time)
  r.send('Private amber','Leo')
  await r.resolve({kind:'talk',reply:'Private quartz'})
  r.send('Public')
  assert.doesNotMatch(JSON.stringify(r.calls.at(-1).c),/amber|quartz/)
  assert.match(r.m.story.join(' '),/amber/)
})
test('a delay never grants permission to discard a newly acquired possession',async()=>{
  const r=room()
  r.p.held='apple'
  r.send()
  await r.resolve({kind:'yes',steps:[{do:'wait',seconds:3},{do:'drop'}],finished:true})
  await r.step()
  r.p.held='orange';await r.step(4);await r.step()
  assert.equal(r.calls.at(-1).k,'act');assert.match(r.calls.at(-1).c.feedback,/hands changed/)
  assert.equal(r.p.held,'orange');assert.equal(r.p.queue.length,0)
})
