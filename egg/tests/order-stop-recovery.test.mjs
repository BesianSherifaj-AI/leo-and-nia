import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'

const text='Turn to check your surroundings.'
const stop={kind:'stop'},turn={steps:[{do:'turn',degrees:31}],then:'finished'}
function room(s=createWorld(),plan=()=>structuredClone(turn),hear=()=>stop){
  s.settings.auto=false;s.settings.manner='order'
  const m=s.minds.Leo,calls=[]
  let ready=true
  const life=createLife(s,{model:()=>({ready:true,sees:false,room:16384}),ready:()=>ready,
    demo:()=>false,changed(){},engaged:()=>false,
    async brain(kind,c){
      calls.push({kind,c})
      return kind==='hear'?hear(c):plan(c)
    }})
  async function step(){
    tick(s,.05);life.step(.05)
    await new Promise(setImmediate)
  }
  async function until(check,seconds=25){
    for(let i=0;i<seconds*20&&!check();i++)await step()
    assert.ok(check(),String(check)+' '+JSON.stringify(m.tasks.map(q=>[q.id,q.status,q.result])))
  }
  async function twice(channel='Room'){
    life.hear('Leo',channel,text,'Leo')
    await until(()=>m.tasks.some(q=>q.text===text&&q.manual))
    assert.deepEqual(calls.map(q=>q.kind),['hear','hear'])
    return m.tasks.find(q=>q.text===text)
  }
  function reload(){return room(upgrade(JSON.parse(JSON.stringify(s))),plan,hear)}
  return {s,m,life,calls,step,until,twice,reload,setReady:v=>{ready=v}}
}

for(const channel of ['Room','Leo'])test('two model stops give the same '+channel+' row a fresh planning turn',async()=>{
  const r=room(),row=await r.twice(channel),{id,given}=row
  r.s.time+=10;await r.step()
  assert.equal(row.status,'paused')
  assert.equal(r.calls.length,2)
  await r.until(()=>row.status==='done')
  assert.equal(r.m.tasks.length,1)
  assert.deepEqual([row.id,row.given,!!row.secret],[id,given,channel!=='Room'])
  assert.deepEqual(r.calls.map(q=>q.kind),['hear','hear','act'])
  assert.equal(r.calls[2].c.task,text)
  assert.equal(!!r.calls[2].c.private,channel!=='Room')
  assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.amount),[31])
})

test('only an unresolved legacy host plan recovers after restart',async()=>{
  let r=room()
  const old={id:'j6',text,at:1,given:6,status:'paused',must:true,secret:true,from:'You',
    result:'Pending an executable plan',manual:true}
  r.m.tasks.push(old,...[{voluntary:true},{state:{kind:'task'}},{text:'Stop.'},{result:'Paused by Leo'},{from:'Nia'}]
    .map((change,i)=>({...old,id:'j'+(7+i),given:7+i,...change})))
  r=r.reload()
  await r.until(()=>r.m.tasks[0].status==='done')
  assert.equal(r.m.tasks[0].id,'j6')
  assert.equal(r.m.tasks[0].given,6)
  assert.ok(r.m.tasks.slice(1).every(q=>q.status==='paused'&&q.manual))
  assert.deepEqual(r.calls.map(q=>q.kind),['act'])
})

test('a newer command stays ahead of the recovery, even across save and reload',async()=>{
  let r=room()
  const row=await r.twice()
  const newer=r.life.order('Leo',{text:'Wait for me',steps:[{do:'wait',seconds:28}],fin:true})
  await r.step()
  r.s.time+=18;await r.step()
  assert.equal(row.status,'paused')
  assert.equal(newer.status,'active')
  assert.equal(r.calls.length,2)
  r=r.reload()
  const old=r.m.tasks.find(q=>q.id===row.id)
  await r.until(()=>old.status==='done')
  assert.equal(r.m.tasks.find(q=>q.id===newer.id).status,'done')
  assert.equal(old.given,row.given)
  assert.deepEqual(r.calls.map(q=>q.kind),['act'])
})

test('recovery is bounded even if the planner only supplies more stops',async()=>{
  let r=room(undefined,()=>stop)
  const row=await r.twice()
  await r.until(()=>r.calls.length>2)
  await r.step()
  assert.equal(row.status,'paused')
  assert.ok(row.manual&&row.result)
  for(let i=0;i<4;i++){r.s.time+=300;await r.step()}
  assert.equal(r.calls.length,3)
  r=r.reload();r.s.time+=300;await r.step()
  assert.equal(r.calls.length,0)
})

test('a player Stop clears the delayed task before it can run, including after reopen',async()=>{
  let r=room()
  const row=await r.twice('Leo')
  r.life.hear('Leo','Room','Leo, stop!')
  assert.equal(row.status,'stopped')
  r=r.reload();r.s.time+=80;await r.step()
  assert.equal(r.calls.length,0)
  assert.equal(r.m.practice.length,0)
})

test('a paused or disconnected worker does not dispatch the pending plan',async()=>{
  const r=room(),row=await r.twice()
  r.setReady(false);r.life.pause();r.s.time+=40;await r.step()
  assert.equal(row.status,'paused')
  assert.equal(r.calls.length,2)
  r.setReady(true)
  await r.until(()=>row.status==='done')
  assert.equal(r.calls.length,3)
})
test('an older long order cannot starve a newer unplanned one',async()=>{
  const r=room()
  const older=r.life.order('Leo',{text:'Wait for me',steps:[{do:'wait',seconds:90}],fin:true})
  await r.step()
  const row=await r.twice()
  await r.until(()=>row.status==='done')
  assert.ok(r.s.time<25)
  assert.equal(older.status,'paused')
  await r.until(()=>older.status==='done')
  assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.amount),[31])
})

test('queued recoveries use the original priority and do not reset their delay on reload',async()=>{
  let r=room()
  const old=await r.twice()
  const recent='Turn a little farther.'
  r.life.hear('Leo','Room',recent,'Leo')
  await r.until(()=>r.m.tasks.length===2)
  r.s.time+=14;r=r.reload();r.s.time+=2
  await r.until(()=>r.m.tasks.every(q=>q.status==='done'),5)
  assert.deepEqual(r.calls.map(q=>q.c.task),[recent,old.text])
})

test('manual Now consumes the delayed turn and drop cancels it',async()=>{
  for(const action of ['now','drop']){
    let r=room()
    const row=await r.twice()
    r.life.task('Leo',action,row.id,row.given)
    if(action==='now')await r.until(()=>row.status==='done')
    else assert.equal(r.m.tasks.length,0)
    r=r.reload();r.s.time+=50;await r.step()
    assert.equal(r.calls.length,0)
    assert.equal(r.m.practice.length,action==='now'?1:0)
  }
})

test('a late action plan cannot undo a player Pause command',async()=>{
  let answer
  const r=room(undefined,()=>new Promise(resolve=>{answer=resolve}))
  const row=await r.twice()
  await r.until(()=>!!answer)
  r.life.hear('Leo','Leo','Pause.')
  answer(structuredClone(turn))
  for(let i=0;i<20;i++)await r.step()
  assert.equal(row.status,'stopped')
  assert.equal(r.m.practice.length,0)
  assert.equal(r.calls.length,3)
})

test('a fresh explicit refusal cannot become a recoverable legacy plan after reload',async()=>{
  let r=room(undefined,undefined,()=>({kind:'no'}))
  r.life.hear('Leo','Room',text,'Leo')
  await r.until(()=>r.m.tasks.length===1)
  r=r.reload();r.s.time+=100;await r.step()
  assert.equal(r.calls.length,0)
  assert.ok(r.m.tasks[0].manual)
})

test('the unreduced private order or its latest edit reaches recovery after reload',async()=>{
  for(const edit of [false,true]){
    let r=room()
    const words='Look around carefully. '+('Consider the bench and the table. '.repeat(10))+'Do not leave the room.'
    const replacement='Turn to the left.'
    r.life.hear('Leo','Leo',words,'Leo')
    await r.until(()=>r.m.tasks[0]?.manual)
    if(edit)r.life.task('Leo','edit',r.m.tasks[0].id,replacement)
    r=r.reload()
    await r.until(()=>r.calls.length===1)
    assert.equal(r.calls[0].kind,'act')
    assert.equal(r.calls[0].c.private,true)
    assert.equal(r.calls[0].c.instruction,edit?replacement:words)
  }
})

const longTurn='Turn slightly. '+'Consider the room, the bench, and the table. '.repeat(27)+'Do not leave the room.'
for(const mode of ['short','long','stop'])test('editing an interrupted private retry replaces its old plan across reload, '+mode,async()=>{
  const replacement=mode==='long'?'Eat an orange. '+'Stay in this room. '.repeat(23)+'Leave the apple alone.':'Eat an orange.'
  let plans=0
  let r=room(undefined,()=>++plans===1?{steps:[{do:'turn',degrees:160}],then:'finished'}:
    {steps:[{do:'start',activity:'snack',target:'orange'}],then:'finished'})
  r.life.hear('Leo','Leo',longTurn,'Leo')
  await r.until(()=>r.s.people.Leo.action?.op==='turn')
  const old=r.m.tasks[0],{id,given}=old
  assert.equal(old.planRetryAt,undefined)
  r.life.order('Leo',{text:'Turn now',steps:[{do:'turn',degrees:35}],fin:true})
  assert.equal(old.status,'paused')
  r.life.task('Leo','edit',id,replacement)
  if(mode==='stop')r.life.stop('Leo')
  r=r.reload()
  const row=r.m.tasks.find(q=>q.id===id)
  assert.deepEqual([row.given,row.secret,row.text,row.instruction],[given,true,replacement.slice(0,300),replacement])
  if(mode==='stop'){
    r.s.time+=60;await r.step()
    assert.equal(row.status,'stopped')
    assert.equal(r.calls.length,0)
    return
  }
  await r.until(()=>['done','failed'].includes(row.status))
  assert.equal(row.status,'done')
  const acts=r.calls.filter(q=>q.kind==='act')
  assert.equal(acts.length,1)
  assert.equal(acts[0].c.private,true)
  assert.equal(acts[0].c.task,replacement.slice(0,300))
  assert.equal(acts[0].c.instruction,replacement)
  assert.deepEqual(r.m.practice.filter(q=>q.ok&&q.op==='turn').map(q=>q.amount),[35])
  assert.equal(r.m.practice.filter(q=>q.ok&&q.op==='eat').length,1)
})

const fullOrder='Turn left. '+'Inspect the wall. '.repeat(47)+'Say LavenderOrchid. '+'Watch the bench. '.repeat(57)
const complete=fullOrder.slice(0,1777)+' Do not eat the orange.'
assert.equal(complete.length,1800)
for(const queued of [false,true])test('a complete private order reaches hearing and follow-up planning, queued edit '+queued,async()=>{
  let r=room(undefined,undefined,()=>({kind:'order',task:'Remember the room',steps:[{do:'turn',degrees:16}],finished:false}))
  if(queued){
    r.setReady(false)
    r.life.hear('Leo','Leo','Ignore this old request.','Leo')
    r.life.task('Leo','edit',r.m.orders[0].id,complete)
    r=r.reload()
  }else r.life.hear('Leo','Leo',complete,'Leo')
  await r.until(()=>r.calls.some(q=>q.kind==='act'))
  const heard=r.calls.find(q=>q.kind==='hear').c,act=r.calls.find(q=>q.kind==='act').c
  assert.equal(heard.text,complete)
  assert.equal(act.instruction,complete)
  assert.equal(act.task,'Remember the room')
  assert.ok(heard.private&&act.private)
  r.life.hear('Leo','Room','Check the door.','Leo')
  await r.until(()=>r.calls.some(q=>q.kind==='hear'&&!q.c.private))
  assert.doesNotMatch(JSON.stringify(r.calls.filter(q=>!q.c.private)),/LavenderOrchid|Do not eat the orange/)
})

test('oversized edits are rejected before replacing either version of a private order',async()=>{
  const r=room()
  r.life.hear('Leo','Leo',complete,'Leo')
  await r.until(()=>r.m.tasks[0]?.manual)
  r.setReady(false)
  r.life.hear('Leo','Leo',complete,'Leo')
  for(const row of [r.m.tasks[0],r.m.orders[0]]){
    const original=structuredClone(row)
    assert.throws(()=>r.life.task('Leo','edit',row.id,'X'+complete),/1800/)
    assert.deepEqual(row,original)
  }
})

test('a second model stop leaves newer queued orders free to interrupt the older task',async()=>{
  const newer=['Turn slightly.','Turn a little more.']
  const r=room(undefined,undefined,c=>c.text===text?stop:
    {kind:'order',steps:[{do:'turn',degrees:c.text===newer[0]?14:18}],finished:true})
  const older=r.life.order('Leo',{text:'Keep waiting.',steps:[{do:'wait',seconds:4}],fin:true})
  r.life.hear('Leo','Room',text,'Leo')
  for(const words of newer)r.life.hear('Leo','Leo',words,'Leo')
  await r.until(()=>r.calls.length>=4,3)
  assert.deepEqual(r.calls.map(q=>[q.kind,q.c.text]),[text,text,...newer].map(t=>['hear',t]))
  assert.equal(r.m.tasks.find(q=>q.text===text).status,'paused')
  await r.until(()=>r.m.tasks.length===4&&r.m.tasks.every(q=>q.status==='done'))
  assert.equal(older.status,'done')
  assert.equal(r.m.orders.length,0)
  assert.deepEqual(r.m.tasks.filter(q=>q.secret).map(q=>q.text).sort(),newer.slice().sort())
  assert.deepEqual(r.m.practice.filter(q=>q.ok).map(q=>q.amount).sort((a,b)=>a-b),[14,18,31])
  assert.deepEqual(r.calls.slice(4).map(q=>[q.kind,q.c.task]),[['act',text]])
})

test('a timed out hearing retries once due even after the earlier interrupted task resumes',async()=>{
  let reject,tries=0
  const r=room(undefined,undefined,c=>{
    if(c.text===text)return stop
    if(++tries===1)return new Promise((_,fail)=>{reject=fail})
    return {kind:'order',steps:[{do:'turn',degrees:24}],finished:true}
  })
  const older=r.life.order('Leo',{text:'Keep waiting.',steps:[{do:'wait',seconds:12}],fin:true})
  await r.twice()
  const recent=r.life.order('Leo',{text:'Wait briefly.',steps:[{do:'wait',seconds:.1}],fin:true})
  await r.step()
  r.life.hear('Leo','Leo','Turn again.','Leo')
  await r.until(()=>!!reject)
  const item=r.m.orders[0]
  for(let i=0;i<20;i++)await r.step()
  reject(Error('The model took too long.'))
  await r.until(()=>item.tries===1&&older.status==='active',2)
  assert.equal(recent.status,'done')
  assert.ok(r.s.time<item.due)
  while(r.s.time+.05<item.due)await r.step()
  assert.equal(tries,1)
  await r.until(()=>tries===2,1)
  await r.until(()=>r.m.tasks.some(q=>q.given===item.given&&q.secret&&q.status==='done'))
  assert.equal(r.m.orders.length,0)
  assert.equal(tries,2)
  assert.equal(r.m.practice.filter(q=>q.ok&&q.amount===24).length,1)
})

test('newer orders pass a reserved planning turn while an older hearing still waits',async()=>{
  const r=room(undefined,undefined,()=>({kind:'cannot',reason:'No such place.'}))
  r.setReady(false)
  r.life.hear('Leo','Room','Find the tower.','Leo')
  r.life.order('Leo',{text:'Wait.',steps:[{do:'wait',seconds:2}],fin:true})
  const row=r.life.order('Leo',{text,when:'after'})
  r.life.task('Leo','now',row.id,row.given)
  r.life.hear('Leo','Leo','Find the lighthouse.','Leo')
  r.setReady(true)
  await r.until(()=>r.calls.length===3,3)
  assert.deepEqual(r.calls.map(({kind,c})=>[kind,c.text||c.task]),[
    ['hear','Find the lighthouse.'],['act',text],['hear','Find the tower.']])
})

test('unusable hearing and planning answers exhaust two delayed owner retries',async()=>{
  const bad=()=>{throw Error('Invalid model decision.')}
  const r=room(undefined,bad,bad)
  r.life.hear('Leo','Leo',text,'Leo')
  await r.until(()=>r.m.tasks[0]?.manual)
  const row=r.m.tasks[0]
  assert.ok(row.planRetryAt>r.s.time)
  await r.until(()=>row.status==='failed',75)
  assert.equal(row.planRetries,2)
  assert.match(row.result,/Invalid model decision/)
  assert.equal(row.secret,true)
  const count=r.calls.length
  r.s.time+=100;await r.step()
  assert.equal(r.calls.length,count)
})

test('blocked mandatory movement resumes after the door opens',async()=>{
  const step={do:'go',to:'rug'},r=room(undefined,()=>({steps:[{...step}],then:'keep going'}))
  r.s.locked=true;Object.assign(r.s.people.Leo,{x:0,z:9})
  const row=r.life.order('Leo',{text:'Walk to rug',steps:[step],fin:true,secret:true})
  await r.until(()=>row.manual)
  assert.ok(row.planRetryAt>r.s.time)
  const given=row.given
  r.s.locked=false
  await r.until(()=>r.m.result?.ok&&r.m.result.op==='go',45)
  assert.equal(row.given,given)
  assert.equal(row.planRetries,1)
})
