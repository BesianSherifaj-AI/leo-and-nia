import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'

function room(s=createWorld()){
  let ready=false
  const calls=[]
  s.settings.auto=false
  const life=createLife(s,{ready:()=>ready,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready,room:16384,sees:false}),
    brain(kind,c){const answer=Promise.withResolvers();calls.push({kind,c,answer});return answer.promise}})
  async function until(check){
    for(let i=0;i<100&&!check();i++){
      tick(s,.05);life.step(.05);await new Promise(setImmediate)
    }
    assert.ok(check(),'Timed out waiting for '+check)
  }
  return {s,life,calls,until,ready:()=>{ready=true}}
}

const source=q=>[q.sourceKind,q.sourceName]
const reload=r=>{const s=JSON.parse(JSON.stringify(r.s));upgrade(s);return room(s)}

for(const [n,peer] of [['Leo','Nia'],['Nia','Leo']])test('ingress, accepted requests and reload preserve the source for '+n,async()=>{
  let r=room(),m=r.s.minds[n]
  r.life.task(n,'add',null,'Inspect the rose')
  r.life.hear(n,n,'Walk to the bench',n)
  r.life.hear(n,'Room','Audience request',n,null,{mode:'order',user:'You',text:'Wave to the stage'})
  assert.deepEqual(m.tasks.map(source),[['owner','You']])
  assert.deepEqual(r.life.orderList(n).map(source),[['owner','You'],['stream','You']])
  r=reload(r);m=r.s.minds[n]
  assert.deepEqual(r.life.orderList(n).map(source),[['owner','You'],['stream','You']])
  r.ready()
  await r.until(()=>r.calls[0]?.kind==='hear')
  r.calls[0].answer.resolve({kind:'cannot',reason:'Bench unavailable'})
  await r.until(()=>m.tasks.some(q=>q.result==='Bench unavailable'))
  assert.equal(r.calls.length,1)
  r.life.task(n,'drop',m.tasks.find(q=>q.text==='Inspect the rose').id)
  await r.until(()=>r.calls[1]?.kind==='hear')
  r.calls[1].answer.resolve({kind:'order',task:'Wave at the crowd',steps:[],when:'after'})
  await r.until(()=>m.tasks.some(q=>q.text==='Wave to the stage'))
  assert.deepEqual(source(m.tasks.find(q=>q.result==='Bench unavailable')),['owner','You'])
  const stream=m.tasks.find(q=>q.text==='Wave to the stage')
  assert.deepEqual(source(stream),['stream','You'])
  assert.notEqual(stream.from,'You')
  assert.deepEqual(reload(r).s.minds[n].tasks.map(source),m.tasks.map(source))
  r=room();m=r.s.minds[n]
  r.life.order(peer,{text:'Ask a peer about the light',steps:[{do:'ask',who:n,text:'Check the light'}],
    fin:true,soft:true,sourceKind:'resident',sourceName:peer})
  r.ready()
  await r.until(()=>r.calls.some(q=>q.kind==='asked'))
  const ask=r.calls.find(q=>q.kind==='asked')
  assert.deepEqual([ask.c.name,ask.c.from,ask.c.text],[n,peer,'Check the light'])
  assert.equal(m.tasks.some(q=>q.text==='Check the light'),false)
  ask.answer.resolve({answer:'yes, after this'})
  await r.until(()=>m.tasks.some(q=>q.text==='Check the light'))
  assert.deepEqual(source(m.tasks.find(q=>q.text==='Check the light')),['resident',peer])
  assert.deepEqual(reload(r).s.minds[n].tasks.map(source),m.tasks.map(source))
})

test('legacy rows use only the documented evidence, and explicit sources survive',()=>{
  const s=createWorld(),m=s.minds.Leo
  m.tasks=[
    {from:'You',must:true},{from:'Viewer Nia',must:false},{from:'Nia',must:false},
    {from:'You',must:false},{from:'A visitor',must:false},{from:'Nia',must:true},{from:null},
    {from:'You',must:true,sourceKind:'ai',sourceName:'Model A'}
  ].map((row,i)=>({id:'j'+i,text:'Saved row',status:'waiting',...row}))
  m.orders=[
    {channel:'Room',must:true},{channel:'Room',must:true,viewer:'Nia'}
  ].map((row,i)=>({id:'w'+i,seq:i+1,text:'Saved hearing',...row}))
  m.pending.push({kind:'hear',item:'w1',must:true,source:'host',data:{text:'Saved viewer hearing'}})
  room(s)
  assert.deepEqual(m.tasks.map(source),[
    ['owner','You'],['stream','Nia'],['resident','Nia'],['unknown','You'],
    ['unknown','A visitor'],['unknown','Nia'],['resident','Leo'],['ai','Model A']
  ])
  assert.deepEqual(m.orders.map(source),[['owner','You'],['stream','Nia']])
  assert.equal(m.tasks[3].must,false)
  assert.deepEqual([m.pending[0].source,...source(m.pending[0])],['viewer','stream','Nia'])
})

function mutatingRoom(n,peer){
  const s=createWorld(),m=s.minds[n]
  m.tasks=[
    ['owner','You'],['stream','You'],['resident',peer],['resident',n],['ai','Model A'],['unknown',null]
  ].map(([sourceKind,sourceName],i)=>({id:'j'+(i+1),given:i+1,text:'Task '+i,status:'paused',
    manual:true,sourceKind,sourceName,from:sourceName,must:i<2||sourceKind==='unknown'}))
  s.jobId=m.tasks.length
  const r=room(s)
  r.life.order(n,{text:'Observe the room'})
  r.ready()
  return {...r,m,next:async i=>{await r.until(()=>r.calls.length>i);return r.calls[i]}}
}

for(const [n,peer] of [['Leo','Nia'],['Nia','Leo']])test('model orders edits are authorized for each source on '+n+'’s own list',async()=>{
  const r=mutatingRoom(n,peer),m=r.m,[owner,stream,a,b,ai,unknown]=m.tasks.slice(-6)
  let i=0
  const attempt=async(op,id,text)=>{
    const call=await r.next(i)
    assert.equal(call.kind,'act')
    assert.equal(call.c.name,n)
    call.answer.resolve({orderChange:{op,id,text,actor:'owner',resident:peer,sourceKind:'resident'}})
    const work=await r.next(++i)
    work.answer.resolve({steps:[],then:'keep going'})
    await r.next(++i)
    return work.c.orderFeedback
  }
  const before=structuredClone(m.tasks.slice(1))
  const first=await r.next(0)
  assert.ok(first.c.orderRows.some(q=>q.id===a.id&&q.sourceKind==='resident'))
  for(const row of [owner,stream,ai,unknown]){
    for(const op of ['up','down','edit','drop'])
      assert.equal(await attempt(op,row.id,'New words'),'This order comes from '+row.sourceKind+'. Only the owner can change it.')
  }
  assert.match(await attempt('up',a.id),/stream.*only the owner/i)
  assert.match(await attempt('down',b.id),/ai.*only the owner/i)
  assert.deepEqual(m.tasks.slice(1),before)
  assert.match(await attempt('up',b.id),/moved earlier/i)
  assert.deepEqual(m.tasks.slice(3,5).map(q=>q.id),[b.id,a.id])
  assert.match(await attempt('down',b.id),/moved later/i)
  assert.deepEqual(m.tasks.slice(3,5).map(q=>q.id),[a.id,b.id])
  a.goal={kind:'rest',data:{}}
  assert.match(await attempt('edit',a.id,'New words'),/changed/i)
  assert.equal(a.text,'New words')
  assert.equal(a.goal,undefined)
  assert.deepEqual(source(a),['resident',peer])
  assert.match(await attempt('drop',a.id),/removed/i)
  assert.ok(!m.tasks.includes(a))
  assert.deepEqual(r.s.minds[peer].tasks,[])
})

test('the host can edit, move and remove every source without relabeling it',()=>{
  const {life,m}=mutatingRoom('Leo','Nia')
  for(const row of m.tasks.slice(1)){
    const original=source(row)
    life.task('Leo','edit',row.id,'Owner edit')
    assert.equal(row.text,'Owner edit')
    life.task('Leo','up',row.id)
    assert.equal(m.tasks[0],row)
    assert.deepEqual(source(row),original)
    life.task('Leo','drop',row.id)
    assert.ok(!m.tasks.includes(row))
  }
})

test('a public decision cannot see or mutate a guessed private order or another resident’s row',async()=>{
  const r=mutatingRoom('Leo','Nia'),secret=r.m.tasks.find(q=>q.id==='j3')
  secret.secret=true;secret.text='PRIVATE_ORDER_TARGET'
  r.s.minds.Nia.tasks.push({id:'other',text:'OTHER_RESIDENT_ORDER',sourceKind:'resident',sourceName:'Nia',status:'waiting',manual:true})
  const first=await r.next(0)
  assert.doesNotMatch(JSON.stringify(first.c),/PRIVATE_ORDER_TARGET|OTHER_RESIDENT_ORDER/)
  first.answer.resolve({orderChange:{op:'drop',id:secret.id}})
  const second=await r.next(1)
  assert.equal(second.c.orderFeedback,'No available order has that ID.')
  second.answer.resolve({steps:[],then:'keep going'})
  ;(await r.next(2)).answer.resolve({orderChange:{op:'edit',id:'other',text:'Changed elsewhere'}})
  assert.equal((await r.next(3)).c.orderFeedback,'No available order has that ID.')
  assert.ok(r.m.tasks.includes(secret))
  assert.equal(r.s.minds.Nia.tasks[0].text,'OTHER_RESIDENT_ORDER')
})
