// Real order loop with deterministic, delayed decisions. No network or images.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade,housing} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'

const wait=[{do:'wait',seconds:24}]
function studio(reply,{state=createWorld(),online=true}={}){
  const s=state,m=s.minds.Nia,calls=[]
  s.settings.auto=false;s.settings.manner='order'
  const model={provider:'local',isolated:true,ready:online,generation:1,slots:2,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>model.ready,demo:()=>false,engaged:()=>false,monotonic:()=>s.time,
    random:()=>.41,changed(){},eyes:()=>null,brain:async(k,c)=>{calls.push({k,text:c.text,task:c.task});return reply?.(k,c)||{mode:'pass'}}})
  async function step(seconds){
    for(let i=0;i<seconds*20;i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
  }
  return {s,m,calls,life,model,step,chat:text=>god(s,life).chat('Nia',text,'Nia',model.ready,!model.ready)}
}

for(const text of ['Please quit walking.','Nia, stop moving!','Please stop walking.'])test('offline host can immediately halt work with '+text,async()=>{
  const r=studio(null,{online:false})
  const old=r.life.order('Nia',{text:'Go to garden',steps:wait})
  const other=r.life.order('Leo',{text:'Go to piano',steps:wait})
  const note=r.chat(text)
  assert.equal(old.status,'stopped',note)
  assert.equal(other.status,'active')
  assert.equal(r.calls.length,0)
})

test('a compound order after an urgent stop retains the new action',async()=>{
  const r=studio(()=>({kind:'order',steps:[{do:'jump'}],finished:true}))
  const old=r.life.order('Nia',{text:'Go to garden',steps:wait})
  r.chat('Stop! Jump.')
  assert.equal(old.status,'stopped')
  await r.step(1)
  assert.ok(r.calls.some(c=>c.k==='hear'&&/jump/i.test(c.text)))
})

for(const text of ['Stop! Jump.','Stop walking and then jump.'])test('Manual stops older work and accepts a complete follow-up: '+text,async()=>{
  const r=studio(null,{online:false})
  const old=r.life.order('Nia',{text:'Go to garden',steps:wait})
  const other=r.life.order('Leo',{text:'Go to piano',steps:wait})
  const note=r.chat(text)
  assert.equal(old.status,'stopped',note)
  assert.equal(other.status,'active')
  assert.match(note,/Order sent/)
  assert.deepEqual(r.s.people.Nia.queue.map(q=>q.op),['jump'])
  assert.equal(r.calls.length,0)
})

test('Manual keeps a conditional sentence intact but still respects a separate Stop',()=>{
  const r=studio(null,{online:false})
  const old=r.life.order('Nia',{text:'Go to garden',steps:wait})
  assert.match(r.chat('Stop when you get there and jump.'),/Chat only/)
  assert.equal(old.status,'active')
  assert.match(r.chat('Stop! Jump if you see Leo.'),/Stopped/)
  assert.equal(old.status,'stopped')
  assert.equal(r.s.people.Nia.queue.length,0)
})

test('Manual never sends a second command to a different recipient',()=>{
  const r=studio(null,{online:false})
  const old=r.life.order('Nia',{text:'Go to garden',steps:wait})
  const other=r.life.order('Leo',{text:'Go to piano',steps:wait})
  const note=god(r.s,r.life).chat('Room','Nia, stop! Leo, jump.',undefined,false,true,'order')
  assert.match(note,/Stopped .*Nia.*recipient/)
  assert.equal(old.status,'stopped')
  assert.equal(other.status,'active')
  assert.equal(r.s.people.Nia.queue.length,0)
  assert.ok(!r.s.people.Leo.queue.some(q=>q.op==='jump'))
})

test('a deferred hearing keeps its age after reopening and cannot starve newer work',async t=>{
  const r=studio(k=>k==='hear'?{mode:'later',seconds:1}:null)
  r.chat('Prior')
  await r.step(.25)
  assert.equal(r.m.pending.length,1)
  const newer=r.life.order('Nia',{text:'Newer',steps:[],fin:false})
  const opened=studio(k=>k==='hear'?{mode:'attend'}:k==='act'?{steps:wait,then:'finished'}:null,{state:structuredClone(r.s)})
  await opened.step(4)
  t.diagnostic(JSON.stringify([opened.m.pending.map(q=>[q.given,q.item]),opened.m.orders.map(q=>[q.given,q.id]),newer.given,opened.calls.length]))
  assert.ok(opened.calls.some(c=>c.k==='act'&&c.task==='Newer'))
  assert.equal(opened.m.pending[0]?.given??opened.m.orders[0]?.given,r.m.orders[0].given)
})

for(const deferred of [false,true])test('a saved '+(deferred?'deferred':'unanswered')+' order waits behind a newer manual follow',async()=>{
  const first=studio(()=>deferred?{mode:'later',seconds:1}:new Promise(()=>{}))
  first.chat('Go to the whiteboard.')
  await first.step(.2)
  assert.equal(first.m.orders.length,1)
  const r=studio(k=>k==='hear'?{kind:'order',steps:wait,finished:true}:null,
    {state:upgrade(JSON.parse(JSON.stringify(first.s))),online:false})
  const p=r.s.people.Nia
  Object.assign(r.s.people.You,{x:0,z:5.6,away:false})
  assert.match(r.chat('Follow me.'),/Order sent/)
  await r.step(2)
  assert.equal(p.action?.op,'follow')
  r.life.modelLost()
  r.model.ready=true
  r.model.generation++
  await r.step(4)
  assert.equal(p.action?.op,'follow')
  assert.equal(r.m.tasks.some(row=>row.status==='active'),false)
  assert.deepEqual(r.life.orderList('Nia').map(row=>row.text),['Go to the whiteboard.'])
  r.life.stop('Nia')
  await r.step(1)
  assert.equal(p.action,null)
  assert.deepEqual(r.life.orderList('Nia'),[])
})

test('an older chat resumes when the newer manual turn actually ends',async()=>{
  const first=studio(()=>new Promise(()=>{}))
  first.chat('Walk forward six metres.')
  await first.step(.1)
  const r=studio(k=>k==='hear'?{kind:'order',steps:[{do:'walk',forward:6}],finished:true}:null,
    {state:upgrade(JSON.parse(JSON.stringify(first.s))),online:false})
  const p=r.s.people.Nia,yaw=p.yaw
  r.chat('Turn right.')
  assert.ok(p.queue.length)
  r.life.modelLost()
  r.model.ready=true
  await r.step(3)
  assert.ok(Math.abs(Math.cos(p.yaw-yaw))<.001)
  assert.deepEqual(r.calls.filter(c=>c.k==='hear').map(c=>c.text),['Walk forward six metres.'])
  assert.equal(p.action?.op,'walk')
  assert.equal(r.m.tasks.find(row=>row.text==='Walk forward six metres.')?.status,'active')
})

for(const [text,op] of [
  ['Stop, Nia! Jump.','jump'],['Stop Nia and jump.','jump'],['Stop, Nia.',''],
  ['Nia, stop! Walk towards Leo.','go'],['Nia, stop! High five Leo.','greet'],['Nia, stop! Fist bump Leo.','greet']
])test('Manual resolves the address of the stop separately from its target: '+text,()=>{
  const r=studio(null,{online:false})
  const old=r.life.order('Nia',{text:'Garden',steps:wait}),other=r.life.order('Leo',{text:'Piano',steps:wait})
  const note=god(r.s,r.life).chat('Room',text,undefined,false,true,'order')
  assert.deepEqual([old.status,other.status],['stopped','active'],note)
  assert.deepEqual(r.s.people.Nia.queue.map(q=>q.op),op?[op]:[],note)
})

test('A paired address before Stop stays together',()=>{
  const r=studio(null,{online:false})
  const note=god(r.s,r.life).chat('Room','Leo and Nia, stop! Jump.',undefined,false,true,'order')
  for(const n of ['Leo','Nia'])assert.deepEqual(r.s.people[n].queue.map(q=>q.op),['jump'],note)
})

for(const [text,stop,follow] of [
  ['Nia, stop! Leo, jump.',true,false],['Nia, stop! Please Leo, jump.',true,false],['Stop, Nia! Jump.',true,true],
  ['Nia, stop when you get there and jump.',false,false],['Nia, stop if Leo falls down.',false,false],
  ["Nia, don't stop and jump.",false,false]
])test('Connected stops only the intended resident for an immediate order: '+text,()=>{
  const r=studio(()=>new Promise(()=>{}))
  const old=r.life.order('Nia',{text:'Garden',steps:wait}),other=r.life.order('Leo',{text:'Piano',steps:wait})
  god(r.s,r.life).chat('Room',text,undefined,true,false,'order')
  assert.deepEqual([old.status,other.status],[stop?'stopped':'active','active'])
  if(stop){
    assert.equal(r.s.minds.Leo.orders.length,0)
    assert.equal(r.m.orders.length,follow?1:0)
    if(follow)assert.match(r.m.orders[0].text,/jump/i)
  }
})

test('A private Stop clears an earlier unanswered order even across reload and reconnect',async()=>{
  const first=studio(()=>new Promise(()=>{}))
  first.chat('Go to the piano.')
  await first.step(.2)
  assert.equal(first.m.orders.length,1)
  const r=studio(null,{state:upgrade(JSON.parse(JSON.stringify(first.s))),online:false})
  assert.match(r.chat('Stop! Jump.'),/Order sent/)
  assert.deepEqual(r.s.people.Nia.queue.map(q=>q.op),['jump'])
  r.life.modelLost();r.model.ready=true;r.model.generation++
  await r.step(3)
  assert.ok(!r.calls.some(c=>c.k==='hear'))
  assert.deepEqual(r.life.orderList('Nia'),[])
})

test('Manual holds a private continuation addressed politely to someone else',()=>{
  const r=studio(null,{online:false})
  const other=r.life.order('Leo',{text:'Piano',steps:wait})
  assert.match(r.chat('Stop! Can you Leo, jump.'),/recipient/)
  assert.equal(other.status,'active')
  assert.equal(r.s.people.Nia.queue.length,0)
  assert.equal(r.s.chat.at(-1).channel,'Nia')
})

for(const text of ['Stop, Nia...', 'Could you Nia, stop!!!', 'Nia, stop!!!   ']){
  test('Repeated punctuation never becomes an order after '+text,async()=>{
    const r=studio(()=>new Promise(()=>{}))
    const old=r.life.order('Nia',{text:'Garden',steps:wait})
    god(r.s,r.life).chat('Room',text,undefined,true,false,'order')
    await r.step(.2)
    assert.equal(old.status,'stopped')
    assert.equal(r.m.orders.length,0)
    assert.ok(!r.calls.some(c=>c.k==='hear'))
  })
}

for(const online of [true,false])for(const after of ['', ' Jump.']){
  test('A trailing pair addresses exactly those two residents, online='+online+' continuation='+after,()=>{
    const state=createWorld()
    addResident(state,'Mira',{},housing(state))
    const r=studio(()=>new Promise(()=>{}),{state,online})
    const rows=['Leo','Nia','Mira'].map(n=>r.life.order(n,{text:'Wait',steps:wait}))
    god(r.s,r.life).chat('Room','Stop, Leo and Nia!!!'+after,undefined,online,!online,'order')
    assert.deepEqual(rows.map(row=>row.status),['stopped','stopped','active'])
    for(const n of ['Leo','Nia','Mira']){
      const targeted=after&&n!=='Mira'
      assert.deepEqual(r.s.minds[n].orders.map(q=>q.text),targeted&&online?['Jump.']:[])
      assert.deepEqual(r.s.people[n].queue.map(q=>q.op),targeted&&!online?['jump']:[])
    }
  })
}
