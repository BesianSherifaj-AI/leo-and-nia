import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'

const n='Leo',mate='Nia',turn={do:'turn',degrees:20}
const finished={steps:[turn],then:'finished'}
const flush=()=>new Promise(setImmediate)
function room(s=createWorld()){
  const calls=[],cancelled=[],m=s.minds[n],p=s.people[n]
  Object.assign(s.settings,{auto:false,manner:'order',voice:false})
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:true,room:16384,sees:false}),cancelBrain:name=>cancelled.push(name),
    brain(kind,c){const answer=Promise.withResolvers();calls.push({kind,c,answer});return answer.promise}})
  async function run(check,max=600){
    for(let i=0;i<max&&!check();i++){tick(s,.05);life.step(.05);await flush()}
    return !!check()
  }
  const viewer=()=>life.hear(n,'Room','wave',n,null,{mode:'order',user:'You',text:'wave'})
  const ownerPaused=(extra={})=>m.tasks.push({id:'hold',given:1,text:'Earlier order',sourceKind:'owner',sourceName:'You',from:'You',must:true,status:'paused',manual:true,...extra})
  return {s,m,p,calls,cancelled,life,run,viewer,ownerPaused}
}

for(const status of ['manual','blocked','session limit','declined'])test('V1 a '+status+' owner row does not hold a viewer hearing',async()=>{
  const r=room()
  r.ownerPaused(status==='blocked'?{block:{reason:'Locked',tries:3}}:status==='declined'?{status:'failed'}:{result:status})
  r.viewer()
  assert.ok(await r.run(()=>r.calls.some(q=>q.kind==='hear'),30))
  assert.equal(r.calls.find(q=>q.kind==='hear').c.source,'viewer')
})

for(const busy of [false,true])test('V1 an accepted game '+(busy?'expires with a reason while the invitee is busy':'starts beside a manual pause'),async()=>{
  const r=room(),other=r.s.minds[mate]
  if(busy)r.life.order(n,{text:'Hold position',goal:{kind:'rest',data:{seconds:0}}})
  else r.ownerPaused()
  const row=r.life.order(mate,{text:'Play together',goal:{kind:'game',data:{with:n}}})
  const question=()=>r.calls.find(q=>q.kind==='asked'&&q.c.name===n)
  assert.ok(await r.run(question))
  assert.equal(question().c.orderActive,busy)
  question().answer.resolve({answer:'yes, after this'});await flush()
  if(busy){
    assert.equal(row.status,'active')
    r.s.time+=60
    assert.ok(await r.run(()=>!other.pair,15))
    assert.equal(row.status,'stopped');assert.match(row.result,/expired/i)
  }else assert.ok(await r.run(()=>other.doing?.kind==='game'&&r.m.doing?.kind==='game'))
})

test('V1 an accepted Stream invitation expires even when new owner work holds the inviter',async()=>{
  const r=room(),other=r.s.minds[mate]
  r.life.order(n,{text:'Hold position',goal:{kind:'rest',data:{seconds:0}}})
  const row=r.life.order(mate,{text:'Play together',sourceKind:'stream',sourceName:'Room',goal:{kind:'game',data:{with:n}}})
  const question=()=>r.calls.find(q=>q.kind==='asked'&&q.c.name===n)
  assert.ok(await r.run(question))
  question().answer.resolve({answer:'yes, after this'});await flush()
  assert.equal(other.pair?.accepted,true)
  other.tasks.push({id:'owner-next',text:'Owner work',sourceKind:'owner',must:true,status:'waiting'})
  r.s.time+=60
  assert.ok(await r.run(()=>!other.pair,15))
  assert.equal(row.status,'stopped');assert.match(row.result,/expired/i)
})

for(const action of ['now','up','hearing'])test('V2 the owner can promote a Stream '+action,async()=>{
  const r=room(),owner=r.life.order(n,{text:'Owner work'})
  assert.ok(await r.run(()=>r.calls.some(q=>q.kind==='act')))
  const old=r.calls.find(q=>q.kind==='act'),count=r.cancelled.length
  if(action==='hearing'){
    r.viewer()
    const item=r.life.orderList(n)[0]
    r.life.task(n,'now',item.id,item.given)
    assert.ok(await r.run(()=>r.calls.some(q=>q.kind==='hear'),40))
    r.calls.find(q=>q.kind==='hear').answer.resolve({kind:'order',task:'Wave',steps:[turn],finished:true,when:'after'})
    assert.ok(await r.run(()=>r.m.tasks.some(q=>q.sourceKind==='stream'&&q.status==='done')))
  }else{
    const row=r.life.order(n,{text:'Viewer work',sourceKind:'stream',sourceName:'You',from:'Viewer You'})
    r.life.task(n,action,row.id,action==='now'?row.given:undefined)
    assert.equal(row.status,'active')
    assert.equal(r.m.tasks[0],row)
  }
  assert.ok(r.cancelled.length>count)
  old.answer.resolve(finished);await flush()
  assert.equal(owner.status,'paused')
})

function blockedRoom(){
  const r=room();r.s.locked=true;Object.assign(r.p,{x:0,z:9})
  const row=r.life.order(n,{text:'Inspect the outside',steps:[{do:'go',to:'rug'}],fin:false,secret:true})
  const calls=()=>r.calls.filter(q=>q.kind==='act'&&q.c.name===n)
  return {...r,row,acts:calls}
}

test('V3 a different successful tool clears a blockage and permits completion',async()=>{
  const r=blockedRoom()
  assert.ok(await r.run(()=>r.acts().length===1))
  assert.match(r.row.block?.reason,/locked/i)
  r.acts()[0].answer.resolve(finished)
  assert.ok(await r.run(()=>r.row.status==='done',150),r.life.blockedText(r.row))
  assert.equal(r.row.block,undefined)
  assert.equal(r.m.result?.ok,true)
})

test('V3 Play discards a blockage and starts a fresh try',async()=>{
  const r=blockedRoom()
  for(let i=0;i<2;i++){
    assert.ok(await r.run(()=>r.acts().length===i+1))
    r.acts()[i].answer.resolve({steps:[{do:'go',to:'rug'}],then:'keep going'})
  }
  assert.ok(await r.run(()=>r.row.manual))
  assert.match(r.life.blockedText(r.row),/paused: blocked:.*locked/i)
  r.s.locked=false;r.life.task(n,'now',r.row.id,r.row.given)
  assert.equal(r.row.block,undefined)
  assert.ok(await r.run(()=>r.acts().length===3));r.acts()[2].answer.resolve({steps:[{do:'go',to:'rug'}],then:'finished'})
  assert.ok(await r.run(()=>r.row.status==='done'),r.row.result)
  assert.ok(r.m.practice.some(q=>q.op==='go'&&q.ok&&q.to==='rug'))
})

test('V4 a pending retry says so, but a settled blockage does not',async()=>{
  const r=blockedRoom()
  assert.ok(await r.run(()=>r.acts().length===1))
  assert.match(r.life.blockedStatus(n),/trying another way/)
  r.acts()[0].answer.resolve({steps:[{do:'start',activity:'rest awake',minutes:0}],then:'keep going'})
  assert.ok(await r.run(()=>r.m.doing?.kind==='rest'&&r.m.doing.since!==undefined))
  assert.match(r.life.label(n),/doing nothing/i)
  assert.match(r.life.blockedStatus(n),/^blocked: .*locked/i)
  assert.doesNotMatch(r.life.blockedStatus(n),/trying another way/)
  assert.equal(r.life.thinking(n),null)
})

test('V4 the private Now snapshot and panel retain activity, thinking and last result beside blockage',()=>{
  // No browser is needed for the worker projection and its Now bindings.
  const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
  assert.match(read('worker.js'),/label,blocked,thinking:life\.thinking\(n\),last:result\?/)
  assert.match(read('panels.js'),/text\(blockage,[^\n]+\)[^\n]+blockage\.hidden/)
})

test('V5 a senderless soft row from an old save can be moved, edited and removed by the resident',async()=>{
  const s=createWorld(),m=s.minds[n]
  m.tasks.push(...['j1','j2'].map(id=>({id,text:id,from:null,status:'paused',must:false,manual:true})))
  upgrade(s)
  const r=room(s)
  assert.deepEqual(m.tasks.map(q=>[q.sourceKind,q.sourceName]),[['resident',n],['resident',n]])
  s.settings.auto=m.initiative=true
  for(const [i,orderChange] of [{op:'down',id:'j1'},{op:'edit',id:'j1',text:'Edited plan'},{op:'drop',id:'j1'}].entries()){
    const choices=()=>r.calls.filter(q=>q.kind==='choose'&&q.c.name===n)
    assert.ok(await r.run(()=>choices().length>i));choices()[i].answer.resolve({orderChange});await flush()
    if(i===0)assert.deepEqual(m.tasks.map(q=>q.id),['j2','j1'])
    if(i===1)assert.equal(m.tasks[1].text,'Edited plan')
  }
  assert.deepEqual(m.tasks.map(q=>q.id),['j2'])
})

test('V7 an accepted owner Ask runs beside a hand-paused owner Order',async()=>{
  const r=room();r.ownerPaused()
  r.life.hear(n,'Room','Could you turn?',n,null,null,'ask')
  assert.ok(await r.run(()=>r.calls.length===1))
  r.calls[0].answer.resolve({kind:'yes',task:'Turn',steps:[turn],finished:true})
  assert.ok(await r.run(()=>r.m.tasks.some(q=>q.from==='You'&&!q.must&&q.status==='done'),90))
  assert.equal(r.m.result?.op,'turn')
})

test('V8 a queued viewer Order is heard exactly once after sleep',async()=>{
  const r=room(),row=r.life.order(n,{text:'Sleep',goal:{kind:'nap',data:{seconds:0}}})
  r.viewer()
  assert.ok(await r.run(()=>r.p.asleep))
  // A saved sleeper can have a completed sleep order and an overnight hearing.
  row.status='done'
  await r.run(()=>false,45)
  assert.equal(r.calls.filter(q=>q.kind==='hear').length,0)
  r.life.order(n,{text:'Wake up',steps:[turn],fin:true})
  assert.ok(await r.run(()=>r.calls.some(q=>q.kind==='hear')))
  assert.equal(r.p.asleep,false)
  r.calls.find(q=>q.kind==='hear').answer.resolve({kind:'cannot',reason:'No room to wave.'})
  await r.run(()=>false,30)
  assert.equal(r.calls.filter(q=>q.kind==='hear').length,1)
})
