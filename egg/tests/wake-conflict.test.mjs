import test from 'node:test'
import assert from 'node:assert/strict'
import {tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {rig,mind} from './life-rig.js'

const sleep=(minutes=1)=>({do:'start',activity:'sleep',minutes})
const plan=(steps,finished=true)=>({kind:'order',steps,finished})
const opening='Go to sleep.',wake='Wake up now.'
function setup(hear,act){
  const model=mind({hear,act,choose:()=>({mode:'pass'})})
  const r=rig({brain:model.brain})
  r.s.settings.auto=false;r.s.settings.manner='order'
  return {...r,...model}
}

test('068: an open acknowledgement of waking cannot hand a real sleeper back to a one-minute nap',async()=>{
  for(const channel of ['Room','Nia']){
    const {s,life,run,asked}=setup(c=>c.text===opening?plan([sleep(30)]):plan([{do:'say',text:'Ready.'}],false),
      {steps:[sleep(1)],then:'finished'})
    life.hear('Nia','Room',opening,'Nia');await run(20)
    assert.ok(s.people.Nia.asleep)
    life.hear('Nia',channel,wake,'Nia');assert.ok(!s.people.Nia.asleep)
    await run(20,()=>assert.ok(!s.people.Nia.asleep))
    const rows=s.minds.Nia.tasks
    assert.equal(rows.find(r=>r.instruction===wake)?.status,'done')
    assert.match(rows.find(r=>r.instruction===opening)?.result||'',/ended early/)
    assert.equal(asked.filter(([kind])=>kind==='act').length,0)
    assert.ok(s.chat.some(q=>q.channel===channel&&q.from==='Nia'&&q.text==='Ready.'))
  }
})

test('068: a physically interrupted open lie-and-nap plan does not reclaim the body after reaching the host',async()=>{
  const first='Lie down and take a nap.'
  const {s,life,run,asked,brain}=setup(c=>c.text===first?
    plan([{do:'stand'},{do:'go',to:'bench'},sleep(20)],false):plan([{do:'go',to:'You'}]),
    {steps:[{do:'go',to:'bench'},{do:'lie down'},sleep(20)],then:'keep going'})
  life.hear('Leo','Room',first,'Leo');await run(25)
  assert.ok(s.people.Leo.asleep)
  life.hear('Leo','Room','Come here to me.','Leo')
  assert.equal(s.people.Leo.asleep,false)
  await run(.5)
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  const again=createLife(saved,{brain,ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null})
  for(let i=0;i<600;i++){tick(saved,.05);again.step();await null;assert.equal(saved.people.Leo.asleep,false)}
  assert.equal(asked.filter(([kind])=>kind==='act').length,0)
  const rows=saved.minds.Leo.tasks
  assert.equal(rows.find(r=>r.woke)?.status,'done')
  assert.match(rows.find(r=>r.instruction===first)?.result||'',/ended early/)
})

test('a contradictory first plan cannot nap on a plain wake but a later explicit sleep still runs',async()=>{
  for(const activity of ['sleep','nap']){
    const {s,life,run}=setup(c=>plan([{...sleep(),activity}]))
    life.hear('Nia','Room','Nia, please wake up.','Nia')
    await run(10,()=>assert.ok(!s.people.Nia.asleep))
    assert.equal(s.minds.Nia.tasks[0].status,'done')
    life.hear('Nia','Room',opening,'Nia');await run(20)
    assert.ok(s.people.Nia.asleep)
  }
})

test('a newer plain wake supersedes only an older plain sleep that never reached sleep',async()=>{
  const {s,life,run}=setup(()=>plan([]))
  const old=life.order('Nia',{text:opening,steps:[{do:'wait',seconds:8},sleep()],fin:true})
  const peer=life.order('Leo',{text:opening,steps:[sleep()],fin:true})
  const other=life.order('Nia',{text:'Jump once.',steps:[{do:'jump',times:1}],fin:true,when:'after'})
  await run(.25)
  life.order('Nia',{text:wake,steps:[],fin:true,secret:true})
  await run(22)
  assert.equal(old.status,'stopped')
  assert.equal(other.status,'done')
  assert.equal(peer.status,'active')
  assert.ok(!s.people.Nia.asleep)
  assert.ok(s.people.Leo.asleep)
})

test('an older late sleep plan is stale, while a fresh or compound request can nap',async()=>{
  const {s,life,run}=setup(()=>plan([]))
  life.order('Nia',{text:wake,steps:[],given:2,fin:true})
  await run(1)
  const old=life.order('Nia',{text:opening,steps:[sleep()],given:1,fin:true})
  await run(12)
  assert.equal(old.status,'stopped')
  assert.ok(!s.people.Nia.asleep)
  life.order('Nia',{text:'Wake up then go to sleep.',steps:[sleep()],given:3,fin:true})
  await run(18)
  assert.ok(s.people.Nia.asleep)
})

test('a conditional, mixed or deliberately open order retains its own plan',async()=>{
  for(const text of ['Wake up when I call.','Wake up and take a nap.',wake]){
    const {s,life,run}=setup(()=>plan([]))
    const row=life.order('Nia',{text,steps:[sleep()],fin:text!==wake})
    await run(16)
    assert.equal(row.status,'active')
    assert.ok(s.people.Nia.asleep)
  }
})

test('a wake during the physical transition to sleep prevents the old unfinished row from retrying',async()=>{
  const {s,life,run}=setup(()=>plan([]),{steps:[sleep()],then:'finished'})
  const old=life.order('Nia',{text:opening,steps:[sleep()],fin:true})
  let woke=false
  await run(20,()=>{
    const p=s.people.Nia
    if(!woke&&p.action?.op==='nap'&&!p.asleep){
      woke=true
      life.order('Nia',{text:wake,steps:[],fin:true})
    }
    if(woke)assert.ok(!p.asleep)
  })
  assert.ok(woke)
  assert.equal(old.status,'stopped')
})

test('a wake does not erase the next part of an independent compound sleep order',async()=>{
  const {s,life,run}=setup(()=>plan([]))
  const first=life.order('Nia',{text:'Sleep then jump once.',steps:[sleep(),{do:'jump',times:1}],fin:true})
  await run(15);assert.ok(s.people.Nia.asleep)
  life.order('Nia',{text:wake,steps:[],fin:true})
  await run(12)
  assert.equal(first.status,'done')
  assert.ok(s.minds.Nia.practice.some(q=>q.op==='jump'&&q.ok))
})

test('a completed wake is not a standing prohibition on autonomous sleep',async()=>{
  const model=mind({choose:c=>({do:c.activityNames.nap,minutes:1})})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=true;s.minds.Leo.initiative=false
  const row=life.order('Nia',{text:wake,steps:[],fin:true})
  await run(16)
  assert.equal(row.status,'done')
  assert.ok(model.asked.some(([kind])=>kind==='choose'))
  assert.ok(s.people.Nia.asleep)
})

test('an old private sleep retry expires on wake without changing a deliberate panel pause',async()=>{
  const {s,life,run,brain,asked}=setup(c=>c.text===opening?{kind:'stop'}:plan([{do:'say',text:'Ready.'}]),
    {steps:[sleep()],then:'finished'})
  const chat=god(s,life)
  chat.chat('Nia',opening,'Nia',true,false,'order')
  await run(3)
  const old=s.minds.Nia.tasks.find(q=>q.text===opening)
  assert.ok(old.manual&&Number.isFinite(old.planRetryAt))
  const held={...old,id:'j901',manual:true,voluntary:true,planRetryAt:null,result:'Paused by Nia'}
  s.minds.Nia.tasks.push(held)
  chat.chat('Room',wake,'Nia',true,false,'order')
  await run(3)
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  const again=createLife(saved,{brain,ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null})
  for(let i=0;i<500;i++){tick(saved,.05);again.step();await null;assert.ok(!saved.people.Nia.asleep)}
  const row=id=>saved.minds.Nia.tasks.find(q=>q.id===id)
  assert.equal(row(old.id).status,'stopped')
  assert.equal(row(old.id).planRetryAt,undefined)
  assert.equal(row(held.id).status,'paused')
  assert.equal(row(held.id).planRetryAt,null)
  assert.equal(asked.filter(([kind])=>kind==='act').length,0)
})

test('an already-awake spoken confirmation stops only an earlier simple nap, using the original age',async()=>{
  for(const text of [opening,'Jump after waiting.']){
    const model=mind({hear:c=>plan(c.text===opening?[sleep()]:[{do:'wait',seconds:3},{do:'jump',times:1}]),
      quick:{way:'already',kind:'talk',finished:true,so:{posture:'standing'}}})
    const {s,life,run}=rig({brain:model.brain})
    s.settings.auto=false;s.settings.manner='order'
    const host=god(s,life)
    host.chat('Room',text,'Nia',true,false,'order')
    await run(.5)
    const old=s.minds.Nia.tasks.find(q=>q.instruction===text)
    assert.equal(old.status,'active')
    host.chat('Room',wake,'Nia',true,false,{spoken:true,manner:'order'})
    const given=s.orderSeq
    await run(18,()=>assert.ok(!s.people.Nia.asleep))
    assert.equal(model.asked.filter(([kind])=>kind==='quick').length,1)
    const row=s.minds.Nia.tasks.find(q=>q.text===wake)
    assert.equal(row.result,'Already so')
    assert.equal(row.given,given)
    assert.equal(old.status,text===opening?'stopped':'done')
    if(text!==opening)assert.ok(s.minds.Nia.practice.some(q=>q.op==='jump'&&q.ok))
  }
})
