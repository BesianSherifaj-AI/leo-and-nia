// MUTATION: egg/web/life.js, line 1685, old: if(row.must&&i>=0)m.tasks.splice(i,0,row);else m.tasks.push(row), new: if(false)m.tasks.splice(i,0,row);else m.tasks.push(row)
// MUTATION: egg/web/life.js, line 2033, old: for(const r of s.minds[n].tasks)if(ripe(r)&&r.from)closeRow(n,r.id,'stopped','Stopped'), new: for(const r of s.minds[n].tasks)if(false)closeRow(n,r.id,'stopped','Stopped')
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

function fixture(){
  const s=createWorld(),calls=[],cancelled=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:true,room:16384,sees:false}),cancelBrain:n=>cancelled.push(n),
    brain(kind,context){
      const answer=Promise.withResolvers()
      calls.push({kind,context,answer})
      return answer.promise
    }})
  async function step(){
    tick(s,.05)
    life.step(.05)
    await new Promise(setImmediate)
  }
  async function until(check,ticks=300){
    for(let i=0;i<ticks&&!check();i++)await step()
    assert.ok(check(),'Timed out at '+s.time+' '+JSON.stringify(Object.fromEntries(['Leo','Nia'].map(n=>{
      const m=s.minds[n];return [n,{log:m.doing?.log,error:m.error,results:m.results,tasks:m.tasks.map(t=>[t.status,t.block,t.result])}]
    })))+' '+calls.map(c=>[c.kind,c.context.feedback]))
  }
  return {s,life,calls,cancelled,step,until,body:s.people.Leo,mind:s.minds.Leo}
}

test('the panel and the acting mind put waiting host orders ahead of an accepted peer request',async()=>{
  const {life,calls,step,mind}=fixture()
  life.task('Leo','add',null,'Inspect the lamp')
  life.order('Leo',{text:'Check the bench',from:'Nia',soft:true,when:'after'})
  life.task('Leo','add',null,'Check the gate')
  life.task('Leo','add',null,'Check the path')
  await step()
  assert.equal(calls.length,1)
  const [{kind,context}]=calls
  assert.deepEqual([kind,context.name,context.task,context.must],['act','Leo','Inspect the lamp',true])
  assert.deepEqual(context.queue,[
    'order from your host: Check the gate',
    'order from your host: Check the path',
    'Nia asked you: Check the bench'
  ])
  assert.deepEqual(mind.tasks.map(row=>row.text),['Inspect the lamp','Check the gate','Check the path','Check the bench'])
})

test('Stop retires waiting orders as well as the one already with the mind',async()=>{
  const {life,calls,step,mind}=fixture()
  life.task('Leo','add',null,'Inspect the lamp')
  life.task('Leo','add',null,'Check the gate')
  await step()
  assert.deepEqual(mind.tasks.map(row=>row.status),['active','waiting'])
  assert.equal(calls.length,1)
  life.stop('Leo')
  calls[0].answer.resolve({steps:[],then:'finished'})
  life.resume('Leo')
  await step()
  assert.deepEqual(mind.tasks.map(row=>row.status),['stopped','stopped'])
  assert.ok(!mind.doing)
  assert.equal(calls.length,1)
})

for(const finish of [false,true])test('late task commands cannot change a '+(finish?'finished':'stopped')+' row',async()=>{
  const {life,calls,step,mind}=fixture()
  life.order('Leo',{text:'Turn',steps:[{do:'turn',degrees:4}],fin:true})
  const row=mind.tasks[0]
  if(finish){
    for(let i=0;i<160&&row.status==='active';i++)await step()
    assert.equal(row.status,'done')
  }else life.stop('Leo')
  life.task('Leo','add',null,'Next')
  const before=structuredClone(mind.tasks)
  for(const what of ['now','now','edit','up','down','drop']){
    life.task('Leo',what,row.id,'Changed')
    assert.deepEqual(mind.tasks,before,what)
  }
  assert.equal(calls.length,0)
})

for(const active of [true,false])test('Remove on a '+(active?'walking':'finished')+' row removes it and leaves the body still',async()=>{
  const {life,mind,step,body}=fixture()
  life.order('Leo',{text:'Move',steps:[active?{do:'walk',forward:4}:{do:'turn',degrees:4}],fin:true})
  const [row]=mind.tasks
  for(let i=0;i<(active?10:100);i++)await step()
  assert.equal(row.status,active?'active':'done')
  life.task('Leo','drop',row.id)
  assert.deepEqual(mind.tasks,[])
  assert.equal(mind.doing,null)
  const {x,z}=body
  for(let i=0;i<40;i++)await step()
  assert.equal(Math.hypot(body.x-x,body.z-z),0)
})

test('only Stop and remove can change an active row from the panel',async()=>{
  const {life,mind,step}=fixture()
  life.task('Leo','add',null,'Check the gate')
  life.task('Leo','add',null,'Check the bench')
  await step()
  const [row]=mind.tasks,before=structuredClone(mind.tasks),work=mind.doing
  assert.equal(row.status,'active')
  for(const what of ['edit','down','now']){
    life.task('Leo',what,row.id,what==='edit'?'Changed':row.given)
    assert.deepEqual(mind.tasks,before,what)
    assert.equal(mind.doing,work)
  }
})

for(const n of ['Leo','Nia'])test('Earlier crosses running work, keeps progress and cancels the stale decision for '+n,async()=>{
  const {s,life,calls,cancelled,until}=fixture(),m=s.minds[n]
  const promoted=life.order(n,{text:'Inspect the garden',steps:[{do:'turn',degrees:20}],fin:false})
  await until(()=>calls.length===1)
  const first=calls[0],saved=m.doing
  assert.ok(saved.log.some(l=>l.includes('turn')))
  const running=life.order(n,{text:'Inspect the lamp'})
  const later=life.order(n,{text:'Inspect the bench',when:'after'})
  await until(()=>calls.length===2)
  const old=calls[1],oldState=m.doing,count=cancelled.length
  life.task(n,'down',promoted.id)
  assert.deepEqual(m.tasks.map(t=>t.id),[running.id,later.id,promoted.id])
  life.task(n,'up',promoted.id)
  assert.equal(m.doing,oldState)
  assert.equal(cancelled.length,count)
  life.task(n,'up',promoted.id)
  assert.equal(running.status,'paused')
  assert.equal(running.state,oldState)
  assert.equal(promoted.status,'active')
  assert.equal(m.doing,saved)
  assert.deepEqual(m.tasks.map(t=>t.id),[promoted.id,running.id,later.id])
  assert.deepEqual(cancelled.slice(count),[n])
  for(const call of [first,old])call.answer.resolve({steps:[{do:'turn',degrees:-99}],then:'finished'})
  await until(()=>calls.length===3)
  assert.equal(calls[2].context.task,promoted.text)
  assert.ok(calls[2].context.done.some(l=>l.includes('turn')))
  assert.equal(m.practice.filter(r=>r.op==='turn').length,1)
})

test('the boundary between pending hearings and task rows does not reorder either queue',async()=>{
  const {life,mind,calls,until}=fixture()
  const row=life.order('Leo',{text:'Inspect the lamp'})
  await until(()=>calls.length===1)
  life.hear('Leo','Leo','Inspect the fence')
  const waiting=life.order('Leo',{text:'Inspect the gate',when:'after'})
  life.suspend('Leo')
  const hearing=life.orderList('Leo')[0]
  assert.ok(hearing)
  assert.equal(hearing.queue,'hearing')
  life.task('Leo','down',hearing.id)
  life.task('Leo','up',row.id)
  assert.deepEqual(mind.tasks.map(t=>t.id),[row.id,waiting.id])
  assert.equal(life.orderList('Leo')[0].id,hearing.id)
})

test('a pending hearing moved ahead of a live hearing takes the next model turn',async()=>{
  const {life,calls,cancelled,until}=fixture()
  life.hear('Leo','Leo','Inspect the fence')
  await until(()=>calls.length===1)
  life.hear('Leo','Leo','Inspect the gate')
  const [old,promoted]=life.orderList('Leo'),count=cancelled.length
  life.task('Leo','up',promoted.id)
  assert.deepEqual(life.orderList('Leo').map(t=>t.id),[promoted.id,old.id])
  assert.deepEqual(cancelled.slice(count),['Leo'])
  calls[0].answer.resolve({kind:'talk',reply:'Superseded'})
  await until(()=>calls.length===2)
  assert.equal(calls[1].context.text,promoted.text)
  assert.equal(calls[1].context.private,true)
})

for(const command of ['up','now'])test((command==='up'?'Earlier':'Play')+' asks again before resuming the paused rest plan',async()=>{
  const {life,mind,calls,cancelled,until}=fixture()
  const paused=life.order('Leo',{text:'doing nothing',goal:{kind:'rest',data:{seconds:120}},soft:true,from:null,sourceKind:'resident',sourceName:'Leo'})
  await until(()=>mind.doing?.since!==undefined)
  const rest=mind.doing,desk=life.order('Leo',{text:'at the computer',goal:{kind:'computer'},soft:true,from:null,sourceKind:'resident',sourceName:'Leo'})
  await until(()=>calls.some(q=>q.kind==='code'),800)
  const code=calls.find(q=>q.kind==='code'),work=mind.doing,count=cancelled.length
  assert.equal(paused.state,rest)
  life.task('Leo',command,paused.id,paused.given)
  assert.equal(mind.tasks[0],paused)
  assert.equal(desk.status,'paused');assert.equal(desk.state,work)
  assert.equal(mind.doing,rest);assert.equal(mind.doing.seconds,120)
  assert.deepEqual(cancelled.slice(count),['Leo'])
  code.answer.resolve({do:'leave'})
  await until(()=>calls.some(q=>q.kind==='step'))
  const decision=calls.find(q=>q.kind==='step')
  assert.deepEqual(decision.context.options,['resume doing nothing','leave paused'])
  decision.answer.resolve({next:'resume doing nothing'})
  await until(()=>!rest.priorityDecision)
  assert.equal(paused.status,'active');assert.equal(mind.doing,rest)
})

test('a priority change pauses a pending partner invitation and Play asks for fresh consent',async()=>{
  const {life,mind}=fixture()
  life.order('Leo',{text:'Inspect the lamp'})
  const pair=life.order('Leo',{text:'Play tic-tac-toe with Nia',goal:{kind:'game',data:{with:'Nia'}},when:'after'})
  const next=life.order('Leo',{text:'Inspect the bench',when:'after'})
  life.task('Leo','now',pair.id,pair.given)
  const invitation=mind.pair.id
  life.task('Leo','up',next.id)
  life.task('Leo','up',next.id)
  assert.equal(next.status,'active');assert.equal(pair.status,'paused')
  assert.equal(mind.pair,undefined)
  life.task('Leo','now',pair.id,pair.given)
  assert.equal(pair.status,'active');assert.notEqual(mind.pair.id,invitation)
  assert.equal(mind.doing,null)
})

test('an ongoing shared activity keeps its state and waits for consent before fresh planning',async()=>{
  const {life,mind,calls,until}=fixture()
  const pair=life.order('Leo',{text:'Play tic-tac-toe with Nia',goal:{kind:'game',data:{with:'Nia'}}})
  await until(()=>calls.some(q=>q.kind==='asked'))
  calls.find(q=>q.kind==='asked').answer.resolve({answer:'yes, now'})
  await until(()=>mind.doing?.kind==='game')
  const game=mind.doing,next=life.order('Leo',{text:'Inspect the bench',when:'after'})
  life.task('Leo','up',next.id)
  assert.equal(pair.status,'paused');assert.equal(pair.state,game)
  life.task('Leo','now',pair.id,pair.given)
  assert.equal(mind.doing,null)
  await until(()=>calls.filter(q=>q.kind==='asked').length===2)
  calls.filter(q=>q.kind==='asked')[1].answer.resolve({answer:'yes, now'})
  await until(()=>calls.some(q=>q.kind==='step'&&q.context.name==='Leo'))
  assert.equal(mind.doing,game)
  assert.ok(calls.some(q=>q.context.options?.includes('resume tic-tac-toe')))
})

for(const n of ['Leo','Nia'])test('a locked-door walk stays visible through three failures and Play retries for '+n,async()=>{
  const {s,life,calls,until}=fixture(),m=s.minds[n]
  s.locked=true;Object.assign(s.people[n],{x:0,z:9})
  const steps=()=>[{do:'go',to:'rug'}]
  const row=life.order(n,{text:'Walk to the brown mat outside the Egg door, then stop.',secret:true,steps:steps(),fin:true})
  const reason='Could not get to rug. The door of the Egg is locked, the host has closed it'
  for(let i=0;i<3;i++){
    await until(()=>m.practice.filter(r=>r.op==='go'&&!r.ok).length===i+1&&(i===2?row.status==='paused':calls.length===i+1))
    assert.equal(m.result.result,reason)
    assert.equal(row.block?.reason,reason)
    assert.equal(row.block?.tries,i+1)
    assert.equal(life.blockedStatus(n),(i===2?'paused: ':'')+'blocked: '+reason+(i===2?'':', trying another way'))
    assert.ok(!life.label(n).includes(reason))
    if(i<2)calls[i].answer.resolve({steps:steps(),then:'finished'})
  }
  assert.ok(row.manual&&row.state)
  life.task(n,'now',row.id,row.given)
  await until(()=>calls.length===3)
  assert.equal(row.status,'active')
  assert.equal(row.block,undefined)
  assert.equal(calls[2].context.private,true)
  calls[2].answer.resolve({steps:[],then:'finished'})
  await until(()=>row.status==='failed')
  assert.equal(row.result,'No progress after Play.')
  assert.equal(m.tasks[0],row)
})

test('a successful measured walk after Play clears the blockage and completes the order',async()=>{
  const {s,life,calls,until,mind}=fixture()
  s.locked=true;Object.assign(s.people.Leo,{x:0,z:9});s.people.Nia.away=true
  const steps=()=>[{do:'go',to:'rug'}]
  const row=life.order('Leo',{text:'Walk to the rug.',steps:steps(),fin:true})
  await until(()=>row.block&&calls.length===1)
  calls[0].answer.resolve({steps:[],then:'finished'})
  await until(()=>row.status==='paused')
  s.locked=false
  life.task('Leo','now',row.id,row.given)
  await until(()=>calls.length===2)
  calls[1].answer.resolve({steps:steps(),then:'finished'})
  await until(()=>row.status==='done',800)
  assert.ok(mind.practice.some(r=>r.ok&&r.op==='go'&&r.to==='rug'))
  assert.equal(life.blockedStatus('Leo'),'')
})
