import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createStageRoom} from '../web/stageroom.js'

const flush=()=>new Promise(setImmediate)
const turn={do:'turn',degrees:20}
const finish={steps:[turn],then:'finished'}
function room(n,speed=1,s=createWorld()){
  const calls=[],cancelled=[],m=s.minds[n],p=s.people[n]
  Object.assign(s.settings,{speed,auto:false,manner:'order',voice:false})
  let delivery
  const ready=()=>true
  const life=createLife(s,{ready,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:true,room:16384,sees:false}),cancelBrain:k=>cancelled.push(k),
    brain(kind,c){const answer=Promise.withResolvers();calls.push({kind,c,answer});return answer.promise}})
  const stage=createStageRoom(s,life,async()=>({enabled:true,delivery}),ready,()=>{})
  async function run(check,max=800){
    for(let i=0;i<max&&!check();i++){stage.advance(.05);life.step(.05);await flush()}
    return !!check()
  }
  async function deliver(mode,user='Owner'){
    if(!s.stage.active)bring()
    delivery={id:'t1',mode,user,text:'wave',who:n,kind:'wave'}
    await stage.poll(2000);await flush()
    assert.equal(s.stageReceipt,delivery.id)
  }
  const bring=()=>stage.command('bring',{who:n})
  return {s,life,calls,cancelled,m,p,run,deliver,bring,reload(){const copy=structuredClone(s);upgrade(copy);return room(n,speed,copy)}}
}

for(const [n,speed,user] of [['Leo',1,'Owner'],['Nia',10,'You']]){
  test(n+' keeps viewer Orders behind active, waiting and paused owner work',async()=>{
    const r=room(n,speed),{life,m,calls,cancelled}=r
    r.bring()
    await r.run(()=>false,20)
    const first=life.order(n,{text:'PRIVATE-FIRST',secret:true})
    const second=life.order(n,{text:'PRIVATE-SECOND',secret:true,when:'after'})
    assert.ok(await r.run(()=>calls.length===1))
    const count=cancelled.length
    await r.deliver('order',user)
    assert.equal(cancelled.length,count)
    assert.equal(calls.length,1)
    assert.deepEqual(life.orderList(n).map(q=>[q.sourceKind,q.sourceName]),[['stream',user]])
    calls[0].answer.resolve(finish)
    assert.ok(await r.run(()=>calls.length===2))
    assert.equal(first.status,'done',JSON.stringify(calls.map(q=>[q.kind,q.c.name,q.c.task,q.c.feedback])))
    assert.equal(calls[1].c.task,second.text)
    assert.equal(second.status,'active')
    calls[1].answer.resolve(finish)
    assert.ok(await r.run(()=>calls.length===3))
    assert.equal(second.status,'done')
    assert.equal(calls[2].c.source,'viewer')
    assert.equal(calls[2].c.streamOrder,true)
    assert.doesNotMatch(calls[2].c.text,/host made/i)
    calls[2].answer.resolve({kind:'order',steps:[turn],finished:false})
    assert.ok(await r.run(()=>calls.length===4))
    assert.equal(calls[3].c.source,'viewer')
    calls[3].answer.resolve({steps:[],then:'finished'})
    assert.ok(await r.run(()=>m.tasks.some(q=>q.sourceKind==='stream'&&q.status==='done')))

    const paused=room(n,speed)
    paused.m.tasks.push({id:'owner',text:'Hold',from:'You',sourceKind:'owner',sourceName:'You',status:'paused',must:true,manual:true})
    await paused.deliver('order',user)
    assert.ok(await paused.run(()=>paused.calls.length===1))
    assert.equal(paused.calls[0].c.source,'viewer')
    assert.equal(paused.m.tasks.find(q=>q.id==='owner').status,'paused')
  })

  test(n+' keeps an owner invitation open while answering an unrelated request',async()=>{
    const r=room(n,speed),mate=n==='Leo'?'Nia':'Leo'
    r.m.asks.push({from:mate,text:'Unrelated request',at:r.s.time})
    const row=r.life.order(n,{text:'Play tic-tac-toe with '+mate,goal:{kind:'game',data:{with:mate}}})
    const invitation=r.m.pair.id
    const request=()=>r.calls.find(q=>q.kind==='asked'&&q.c.name===n)
    assert.ok(await r.run(()=>request()))
    assert.equal(request().c.orderActive,true)
    request().answer.resolve({answer:'yes, now'})
    await flush()
    assert.equal(r.m.pair.id,invitation)
    assert.equal(row.status,'active')
    assert.equal(r.m.tasks.find(q=>q.text==='Unrelated request').status,'waiting')
    const consent=()=>r.calls.find(q=>q.kind==='asked'&&q.c.name===mate)
    assert.ok(await r.run(()=>consent()))
    consent().answer.resolve({answer:'no'})
    await flush()
    assert.equal(row.status,'stopped')
    assert.match(row.result,/declined/)
    assert.ok(await r.run(()=>r.m.tasks.find(q=>q.text==='Unrelated request').status==='active'))
  })

  test(n+' gets a work turn even if it alternates Earlier and Later',async()=>{
    const r=room(n,speed),{life,m,calls}=r
    const owner=life.order(n,{text:'Turn 20 degrees',secret:true})
    const heading=r.p.yaw
    const one=life.order(n,{text:'Watch',soft:true,from:'Peer',sourceKind:'resident',when:'after'})
    const two=life.order(n,{text:'Run',soft:true,from:'Peer',sourceKind:'resident',when:'after'})
    assert.ok(await r.run(()=>calls.length===1))
    assert.equal(calls[0].c.orderChangesAllowed,true)
    calls[0].answer.resolve({orderChange:{op:'down',id:one.id}});await flush()
    assert.ok(await r.run(()=>calls.length===2))
    assert.ok(m.tasks.indexOf(one)>m.tasks.indexOf(two))
    calls[1].answer.resolve({orderChange:{op:'up',id:one.id}});await flush()
    assert.ok(await r.run(()=>calls.length===3))
    assert.ok(m.tasks.indexOf(one)>m.tasks.indexOf(two))
    assert.equal(calls[2].c.orderChangesAllowed,false)
    assert.equal(calls[2].c.task,owner.text)
    calls[2].answer.resolve({steps:[{...turn}],then:'finished'})
    assert.ok(await r.run(()=>owner.status==='done'))
    assert.deepEqual([m.result?.op,m.result?.ok,m.result?.amount],['turn',true,20])
    assert.ok(Math.abs(Math.abs(r.p.yaw-heading)-Math.PI/9)<.01)
  })
}

test('a promoted owner activity asks how to continue without a voluntary pause',async()=>{
  const r=room('Leo'),{life,m,calls}=r
  const row=life.order('Leo',{text:'Stay put',goal:{kind:'rest',data:{seconds:120}}})
  assert.ok(await r.run(()=>m.doing?.since!==undefined))
  life.order('Leo',{text:'Inspect lamp'})
  assert.ok(await r.run(()=>calls.length===1))
  life.task('Leo','up',row.id)
  assert.ok(await r.run(()=>calls.some(q=>q.kind==='step')))
  const ask=calls.find(q=>q.kind==='step')
  assert.deepEqual(ask.c.options,['resume doing nothing'])
  ask.answer.resolve({next:'leave paused'})
  await r.run(()=>calls.length>2,30)
  assert.equal(row.status,'active')
  assert.equal(row.manual,undefined)
})

test('a viewer Ask remains a voluntary Stream activity when accepted',async()=>{
  const r=room('Nia')
  await r.deliver('ask','You')
  assert.ok(await r.run(()=>r.calls.length===1))
  assert.equal(r.calls[0].c.free,true)
  assert.deepEqual(r.life.orderList('Nia'),[])
  r.calls[0].answer.resolve({kind:'yes',steps:[turn],finished:false})
  assert.ok(await r.run(()=>r.calls.length===2))
  const row=r.m.tasks[0]
  assert.deepEqual([row.sourceKind,row.sourceName,row.must,row.choice],['stream','You',false,true])
  assert.equal(r.calls[1].c.source,'viewer')
  r.calls[1].answer.resolve({mode:'pause'});await flush()
  assert.equal(row.voluntary,true)
  assert.equal(row.status,'paused')
  r.life.task('Nia','now',row.id)
  assert.equal(row.status,'active')
  const owner=r.life.order('Nia',{text:'Host work',steps:[turn],fin:true,when:'after'})
  assert.equal(owner.status,'active')
  assert.equal(row.status,'paused')
  assert.equal(r.reload().m.tasks.find(q=>q.id===row.id).choice,true)
})

test('explicit and saved viewer rows are absent from private owner hearings and work',async()=>{
  const s=createWorld()
  s.minds.Leo.tasks.push({id:'viewer',sourceKind:'stream',sourceName:'Owner',from:'Viewer Owner',text:'VIEWER-SENTINEL',status:'paused',must:true,manual:true},
    {id:'legacy',from:'Viewer You',text:'VIEWER-LEGACY',status:'paused',must:true,manual:true})
  const r=room('Leo',1,s)
  r.life.hear('Leo','Leo','Private task')
  assert.ok(await r.run(()=>r.calls.length===1))
  assert.doesNotMatch(JSON.stringify(r.calls[0].c.queue),/VIEWER-SENTINEL|VIEWER-LEGACY/)
  r.calls[0].answer.resolve({kind:'order',steps:[turn],finished:false})
  assert.ok(await r.run(()=>r.calls.length===2))
  for(const key of ['queue','orderRows'])assert.doesNotMatch(JSON.stringify(r.calls[1].c[key]),/VIEWER-SENTINEL|VIEWER-LEGACY/)
})

test('Now drops the old blockage when a private turn order is heard and succeeds',async()=>{
  const r=room('Leo',10);r.s.locked=true;Object.assign(r.p,{x:0,z:9})
  const row=r.life.order('Leo',{text:'Walk to rug',steps:[{do:'go',to:'rug'}],fin:true,secret:true})
  assert.ok(await r.run(()=>r.calls.length===1))
  for(let i=0;i<2;i++){
    assert.ok(await r.run(()=>r.calls.length===i+1))
    r.calls[i].answer.resolve({steps:[{do:'go',to:'rug'}],then:'keep going'})
  }
  assert.ok(await r.run(()=>row.manual))
  assert.match(r.life.blockedStatus('Leo'),/paused: blocked:.*locked/i)
  assert.match(r.reload().life.blockedStatus('Leo'),/paused: blocked:.*locked/i)
  r.life.hear('Leo','Leo','Another private order')
  assert.ok(await r.run(()=>r.calls.length===3))
  assert.equal(r.life.blockedStatus('Leo'),'')
  r.calls[2].answer.resolve({kind:'order',task:'Turn',steps:[turn],finished:true})
  assert.ok(await r.run(()=>r.m.tasks.some(q=>q.status==='done')))
  assert.equal(r.life.blockedStatus('Leo'),'')
  assert.match(r.m.result.result,/Turned/)
  assert.match(r.life.blockedText(row),/paused: blocked:.*locked/i)
})
