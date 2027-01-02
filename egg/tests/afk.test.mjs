// A resident is never left standing without a pending or running decision, whatever the model does.
// The stand-ins answer like a lazy, a slow, a failing and a malformed model. They choose; the engine only asks.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createEvents} from '../web/thoughtEvents.js'
import {freshFacts} from '../web/freshfacts.js'
import {createRecorder} from '../web/recorder.js'

// Real seconds pass at 1/20 s a step; the world goes `speed` times as fast.
function world(brain,{speed=1,seed=3,mono}={}){
  const s=createWorld(),released=[];s.rng=seed;s.settings.speed=speed
  for(const m of Object.values(s.minds))m.initiative=true
  let q=seed*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const clock={t:0}
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,
    changed(){},speak(){},random,monotonic:mono?()=>clock.t:undefined,released:(n,why)=>released.push([n,why])})
  const run=async(seconds,each,sense)=>{for(let t=0;t<seconds;t+=.05){
    const k=Math.max(1,Math.round(speed));for(let i=0;i<k;i++)tick(s,.05)
    sense?.();life.step(.05);clock.t+=.05
    for(let i=0;i<8;i++)await null
    each?.()
  }}
  return {s,life,run,released,clock}
}
// The longest time (real seconds) somebody stood without a body action, a thought or a chosen rest.
function gaps(w,asked=[]){
  let seen=0;const now={Leo:0,Nia:0},most={Leo:0,Nia:0}
  return {most,each(){const fresh=asked.slice(seen).map(q=>q[2].name);seen=asked.length;for(const n of ['Leo','Nia']){
    const p=w.s.people[n],m=w.s.minds[n],busy=fresh.includes(n)||p.action||p.queue.length||w.life.label(n)==='Deciding what to do'||m.doing?.kind==='rest'&&m.doing.since!==undefined||p.asleep
    now[n]=busy?0:now[n]+.05;most[n]=Math.max(most[n],now[n])
  }}}
}
const chooses=asked=>asked.filter(q=>q[0]==='choose')
const recording=f=>{const asked=[];return {asked,brain:async(kind,c)=>{asked.push([kind,structuredClone({...c,image:undefined}),c]);return f(kind,c,asked)}}}

test('a hand that keeps resting on the other one is one contact, not a new alarm every second',()=>{
  const s=createWorld(),events=createEvents(s)
  s.people.Leo.sense={body:{contacts:[]}};s.people.Nia.sense={body:{contacts:[]}}
  const beat=on=>{s.people.Nia.sense.body.contacts=on?[{part:'right hand',other:'Leo’s side'.replace('’',"'")}]:[];s.time+=.3;events.sample('Nia')}
  for(let i=0;i<4;i++)beat(false)
  const first=events.mark('Nia');beat(true)
  assert.match(events.since('Nia',first).critical||'',/Contact/)
  let urgent=0
  for(let i=0;i<60;i++){const mark=events.mark('Nia');beat(i%2===0);if(events.since('Nia',mark).important)urgent++}
  assert.equal(urgent,0)
})

for(const speed of [1,10])test('a model that fails every time is asked again soon and never given up, speed '+speed,async()=>{
  const {asked,brain}=recording(()=>{throw Error('That answer was unclear. Nothing was done.')})
  const w=world(brain,{speed}),g=gaps(w,asked)
  await w.run(150,()=>g.each())
  assert.ok(Math.max(g.most.Leo,g.most.Nia)<25,JSON.stringify(g.most))
  assert.ok(chooses(asked).length>=12&&chooses(asked).length<80,'asked '+chooses(asked).length)
  assert.match(w.s.minds.Leo.error,/unclear/)
  assert.ok(chooses(asked).slice(2).some(([,c])=>/unclear/.test(c.feedback)),'the next question names the fault')
})

test('a malformed or impossible choice comes back as a hint within seconds',async()=>{
  const {asked,brain}=recording(()=>({do:'fly to the moon'}))
  const w=world(brain),g=gaps(w,asked)
  await w.run(60,()=>g.each())
  assert.ok(Math.max(g.most.Leo,g.most.Nia)<12,JSON.stringify(g.most))
  assert.ok(chooses(asked).some(([,c])=>/fly to the moon.*no longer possible/.test(c.feedback)))
})

test('passing again and again brings fresh facts about the place, not the same empty question',async()=>{
  const {asked,brain}=recording(()=>({mode:'pass'}))
  const w=world(brain),g=gaps(w,asked)
  await w.run(120,()=>g.each())
  assert.ok(Math.max(g.most.Leo,g.most.Nia)<20,JSON.stringify(g.most))
  const last=chooses(asked).at(-1)[1]
  assert.ok(last.freshFacts.some(t=>/have not moved/.test(t)),JSON.stringify(last.freshFacts))
  assert.ok(last.freshFacts.some(t=>/Near you/.test(t)))
  assert.ok(last.freshFacts.some(t=>/Possible here and not done by you lately/.test(t)))
  assert.ok(!w.s.minds.Leo.doing,'nothing was chosen for them')
})

test('an open-ended nothing stays their own choice and is looked at again every few minutes',async()=>{
  const {asked,brain}=recording(kind=>kind==='choose'?{do:'nothing',minutes:0}:{mode:'pass'})
  const w=world(brain)
  await w.run(620)
  assert.equal(w.s.minds.Leo.doing?.kind,'rest')
  assert.equal(w.life.label('Leo'),'Doing nothing')
  const looks=asked.filter(([k,c])=>k==='look'&&c.resting)
  assert.ok(looks.length>=2&&looks.length<=8,'looked up '+looks.length+' times')
  assert.match(looks[0][1].spot,/You chose to do nothing/)
})

test('a thought that never comes back is given up with the reason in the log',async()=>{
  const asked=[];let hang=true
  const w=world((kind,c)=>{asked.push(kind);return hang?new Promise(()=>{}):Promise.resolve({mode:'pass'})},{mono:true})
  await w.run(5);const before=asked.length
  w.clock.t+=700;hang=false
  await w.run(20)
  assert.ok(w.released.some(([,why])=>/no answer for \d+ minutes/.test(why)),JSON.stringify(w.released))
  assert.ok(asked.length>before)
})

test('after one more look a decision is carried out although the room stays lively',async()=>{
  // Every single thought is interrupted by something new that does not touch what was chosen.
  let w;const {brain}=recording(kind=>{
    if(w)w.bump()
    return kind==='choose'?{do:'stretch'}:{mode:'pass'}
  })
  w=world(brain);let i=0
  w.bump=()=>{i++;for(const n of ['Leo','Nia']){const q=(w.s.people[n].sense??={});q.body={...q.body,impact:{at:w.s.time,part:'arm',other:'ball '+i,forceN:20}}}}
  const kinds=new Set()
  await w.run(60,()=>{for(const n of ['Leo','Nia'])if(w.s.minds[n].doing)kinds.add(w.s.minds[n].doing.kind)})
  assert.ok(kinds.has('stretch'),[...kinds].join()+' '+w.s.minds.Leo.error)
})

test('without a model the host is told so instead of seeing an idle resident',()=>{
  const s=createWorld();let on=false
  const life=createLife(s,{brain:async()=>({}),ready:()=>on,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  assert.equal(life.modelState('Leo'),'none');on=true;assert.equal(life.modelState('Leo'),'idle')
})

test('the facts name what is there and never tell anybody what to do',()=>{
  const s=createWorld();s.time=500
  const text=freshFacts(s,'Leo',{since:200,spoken:3,quiet:2,options:[{kind:'draw',name:'drawing'}],tasks:['a drawing of a fox']}).join('\n')
  assert.match(text,/5 minutes and spoke 3 times/);assert.match(text,/a drawing of a fox/);assert.match(text,/Near you: /)
  assert.doesNotMatch(text,/\b(should|must|try to|why not|you could)\b/i)
})

test('an invitation that is put off for half an hour does not hold the one who asked',async()=>{
  const {asked,brain}=recording((kind,c)=>c.name==='Leo'&&kind==='choose'&&!asked.some(q=>q[0]==='asked')?{do:'talk',with:'Nia'}:
    c.name==='Nia'&&kind!=='choose'?{mode:'later',seconds:1800}:{mode:'pass'})
  const w=world(brain),g=gaps(w,asked)
  let invited=false
  await w.run(240,()=>{g.each();invited||=!!w.s.minds.Leo.pair})
  assert.ok(invited,'the invitation was made')
  assert.ok(g.most.Leo<75,JSON.stringify(g.most)+JSON.stringify(w.released))
})

test('a host message whose thought got lost is asked again, not dropped',async()=>{
  const asked=[];let hang=true
  const w=world((kind,c)=>{asked.push([kind,c.name,c.text]);return hang?new Promise(()=>{}):Promise.resolve({mode:'pass'})},{mono:true})
  w.life.hear('Leo','Room','Please wave to me.','Leo')
  await w.run(4)
  assert.ok(asked.some(q=>q[0]==='hear'&&/wave/.test(q[2])),JSON.stringify(asked))
  asked.length=0;hang=false;w.clock.t+=700
  await w.run(20)
  assert.ok(asked.some(q=>q[0]==='hear'&&/wave/.test(q[2])),JSON.stringify(asked.slice(0,6)))
})

test('a hand flickering on the other one no longer freezes both, as in the log of 1 January 2027',async()=>{
  // World ten times as fast, a model that needs four seconds, one hand resting on the other's side.
  let now=0,x=1;const jobs=[],acted={Leo:0,Nia:0},kinds=['stretch','look around','walk outside','drawing or painting']
  const w=world((k,c)=>new Promise(r=>jobs.push([now+4,()=>r(k==='choose'?{do:kinds[(x=x*7+3)%11%4]}:k==='step'?{next:c.options[0]}:k==='act'?{steps:[{do:'walk',forward:1}]}:{mode:'pass'})])),{speed:10})
  Object.assign(w.s.people.Nia,{x:.6,z:1.5});Object.assign(w.s.people.Leo,{x:0,z:1.5})
  await w.run(100,()=>{
    now+=.05
    for(const j of jobs.splice(0))j[0]<=now?j[1]():jobs.push(j)
    for(const n of ['Leo','Nia'])if(w.s.people[n].action||w.s.people[n].queue.length)acted[n]++
  },()=>{
    const q=w.s.people.Nia.sense;if(q?.body)q.body={...q.body,contacts:Math.floor(now*2)%2?[{part:'right hand',other:"Leo's side"}]:[]}
  })
  assert.ok(acted.Leo>40&&acted.Nia>40,JSON.stringify(acted)+w.s.minds.Nia.error)
})

// ---- Added by the checker ----
function still(extra={},speed=1){
  const {asked,brain}=recording(()=>({mode:'pass'}))
  const w=world(extra.brain||brain,{speed});w.asked=asked
  return w
}
test('a picture that expired in a long queue does not make the watchdog throw the host order away',async()=>{
  const s=createWorld(),released=[],calls=[],clock={t:0};s.rng=3
  for(const m of Object.values(s.minds))m.initiative=false
  let slot,fail
  const life=createLife(s,{ready:()=>true,demo:()=>false,model:()=>({ready:true,sees:true,provider:'local',generation:1}),
    brain:(kind,c,first,timeout,generation,at,onRequest)=>new Promise((yes,no)=>{
      calls.push(kind);onRequest?.(true)
      fail=()=>{onRequest?.(false);no(Error('Eye picture expired before inference.'))}
    }),
    waitForSlot:()=>new Promise(r=>{slot=r}),picture:()=>null,eyes:()=>'data:image/jpeg;base64,AAAA',engaged:()=>false,
    changed(){},speak(){},monotonic:()=>clock.t,released:(n,why)=>released.push(why)})
  const go=async k=>{for(let i=0;i<k;i++){tick(s,.05);life.step(.05);clock.t+=.05;for(let j=0;j<12;j++)await null}}
  life.hear('Leo','Room','Please wave to me.','Leo')
  await go(40)
  assert.equal(calls[0],'hear')
  clock.t+=200;fail();await go(20)
  assert.ok(slot,'it waits for a free place')
  assert.deepEqual(released,[])
  slot();await go(20)
  assert.deepEqual(calls,['hear','hear']);assert.deepEqual(released,[])
})

test('an offer nobody takes ends after a minute, and the reason is known',async()=>{
  const w=still(),{Leo:p,Nia:q}=w.s.people
  for(const m of Object.values(w.s.minds))m.initiative=m===w.s.minds.Leo
  Object.assign(p,{x:0,z:1.5});Object.assign(q,{x:0,z:.6})
  p.held='apple';enqueue(w.s,'Leo',[{op:'give',target:'Nia'}])
  await w.run(50);assert.equal(p.offer,'Nia');assert.equal(w.released.length,0)
  await w.run(20)
  assert.equal(p.offer,null)
  assert.ok(w.released.some(([n,why])=>n==='Leo'&&/Nia did not take the apple/.test(why)),JSON.stringify(w.released))
})

const shared=()=>({kind:'draw',with:'Nia',mine:true,pending:true,at:0,log:[],jobs:[],ops:[]})
test('a work step without a result is let go, and so is shared work nobody continues',async()=>{
  const w=still(),m=w.s.minds.Leo
  w.s.minds.Nia.initiative=false
  m.doing={kind:'computer',mine:true,pending:true,at:w.s.time,log:[],jobs:[]}
  await w.run(230);assert.equal(w.released.length,0)
  await w.run(20);assert.match(w.released[0]?.[1]||'',/brought no result/)
})

test('shared work is not broken off while the other one is busy with it',async()=>{
  const run=async busy=>{
    const w=still();w.s.minds.Nia.initiative=false
    const a=w.s.minds.Leo.doing={...shared(),kind:'talk',pending:false,revisit:{kind:'line',due:1e9}}
    await w.run(300,undefined,()=>{w.s.people.Nia.queue=busy?[{op:'emote',target:'nod'}]:[]})
    return a.failure
  }
  assert.equal(await run(true),undefined)
  assert.match(await run(false)||'',/Nobody went on/)
})

test('a resident whose own initiative is off is not asked about the rest',async()=>{
  const {asked,brain}=recording(kind=>kind==='choose'?{do:'nothing',minutes:0}:{mode:'pass'})
  const w=world(brain)
  await w.run(10);assert.equal(w.s.minds.Leo.doing?.kind,'rest')
  for(const m of Object.values(w.s.minds))m.initiative=false
  await w.run(300)
  assert.equal(asked.filter(q=>q[0]==='look').length,0)
})

test('an activity without a body step is not counted as a decision that led to nothing',async()=>{
  const w=still(),m=w.s.minds.Leo
  const quiet=()=>chooses(w.asked).filter(q=>q[2].name==='Leo').at(-1)[1].freshFacts?.find(t=>/led to no activity/.test(t))
  await w.run(60);assert.match(quiet()||'',/free decisions led to no activity/)
  const before=chooses(w.asked).length
  m.doing={kind:'computer',mine:true,pending:true,at:w.s.time,log:[],jobs:[]}
  await w.run(2);m.doing=null
  while(chooses(w.asked).filter(q=>q[2].name==='Leo').length&&chooses(w.asked).slice(before).every(q=>q[2].name!=='Leo'))await w.run(1)
  assert.equal(quiet(),undefined)
})

test('the facts name the things in view, and the list of other activities is not always the same six',async()=>{
  const w=still()
  await w.run(150)
  const facts=chooses(w.asked).map(q=>q[1].freshFacts).filter(Boolean)
  assert.ok(facts.some(f=>f.some(t=>/^In view around you: /.test(t))),JSON.stringify(facts.at(-1)))
  assert.ok(new Set(facts.map(f=>f.find(t=>/not done by you lately/.test(t)))).size>1)
})

test('the flight recorder keeps the kind of wait and never the sentence',()=>{
  const sent=[],r=createRecorder(async(path,body)=>{sent.push(body)},()=>createWorld())
  r.released('Leo','Nia did not take the secret letter. The offer ended.')
  return r.close().then(()=>{
    const text=JSON.stringify(sent)
    assert.match(text,/"source":"watchdog"/);assert.match(text,/"kind":"offer"/);assert.doesNotMatch(text,/secret letter/)
  })
})
