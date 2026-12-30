import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {judge,orderParts,witness} from '../web/orderbook.js'

const laps=(times,around='table')=>({do:'circle',around,times})
const three='Walk around the table three times.'
function session(plans,{s=createWorld(),finished=true,replan}={}){
  const m=s.minds.Leo,acts=[],p=s.people.Leo
  s.rng=3;s.settings.auto=false;s.settings.manner='order'
  const model={provider:'local',isolated:true,slots:2,ready:true,sees:false,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>false,monotonic:()=>s.time,
    changed(){},engaged:()=>false,eyes:()=>null,brain:async(kind,c)=>{
      if(kind==='hear')return {kind:'order',steps:plans.shift(),finished}
      if(kind==='act'){
        acts.push(c)
        return replan?replan(acts.length):{steps:[laps(10)],then:acts.length===3?'finished':'keep going'}
      }
      return {}
    }})
  async function until(check){
    for(let i=0;i<6200;i++){
      tick(s,.05);life.step(.05);await null
      if(check())return
    }
    assert.fail('Timed out waiting for the expected body or order state')
  }
  return {s,m,p,life,acts,until,hear:text=>life.hear('Leo','Room',text),
    did:()=>m.practice.filter(q=>q.op==='circle'&&q.ok)}
}
async function play(text,steps,finished=false){
  const {m,acts,until,hear,did}=session([steps],{finished})
  hear(text)
  await until(()=>m.tasks[0]?.status==='done'||m.tasks[0]?.status==='failed'||(text!==three&&acts.length))
  return {row:m.tasks[0],acts,did:did()}
}

test('a measured three laps completes an unfinished answer before the next three ten-lap plans',async()=>{
  const {row,acts,did}=await play(three,[laps(3)])
  assert.equal(row.status,'done')
  assert.equal(acts.length,0,did.map(q=>q.result).join(' / '))
  assert.deepEqual(did.map(q=>q.laps),[3])
  assert.match(row.result,/table.*3/)
})

test('count split across movement steps stops at the boundary even with another lap queued',async()=>{
  const {row,acts,did}=await play(three,[laps(1),laps(2),laps(1)])
  assert.equal(row.status,'done')
  assert.equal(acts.length,0)
  assert.deepEqual(did.map(q=>q.laps),[1,2])
  assert.match(row.result,/table.*3/)
})

test('an early finished claim with only one of two laps must go back for correction',async()=>{
  const {row,acts}=await play('Circle the table twice.',[laps(1)],true)
  assert.equal(row.status,'active')
  assert.equal(acts.length,1)
  assert.equal(row.again,true)
  assert.match(acts[0].done.join(' '),/1 of 2/)
})

test('a matching count around another target is insufficient',async()=>{
  const {row,acts}=await play('Walk around the piano once.',[laps(1)],true)
  assert.equal(row.status,'active')
  assert.equal(acts.length,1)
  assert.equal(row.again,true)
  assert.match(acts[0].done.join(' '),/0 of 1 laps around piano/)
})

test('conditional, open and multi-part movement stays with the model',async()=>{
  for(const text of ['Keep walking around the table.','Walk around the table twice and keep going.',
      'Walk around the table twice and say hello.','Walk around the table twice until I stop you.']){
    const {row,acts}=await play(text,[laps(2)])
    assert.equal(row.status,'active',text)
    assert.equal(acts.length,1,text)
  }
})

test('planned, failed or unrelated laps cannot serve as body evidence',()=>{
  const s=createWorld(),m=s.minds.Leo,row={text:three,parts:orderParts(s,'Leo',three).parts}
  witness(s,'Leo',row)
  for(const change of [{ok:false,laps:3},{ok:true,times:3},{ok:true,laps:3,orbit:'station:piano'},{ok:true,laps:2.99}]){
    m.practice.push({op:'circle',to:'table',result:'Walked around table 3 times',orbit:'furniture:table',...change})
    m.results=(m.results||0)+1;witness(s,'Leo',row)
    assert.equal(judge(s,'Leo',row).miss,true)
  }
})

test('a longer selected movement respects the remaining budget of this order',async()=>{
  const {row,acts,did}=await play(three,[laps(1),laps(10)],true)
  assert.deepEqual(did.map(q=>q.laps),[1,2])
  assert.equal(acts.length,0)
  assert.equal(row.status,'done')
})

test('walking, running and explicitly continuing require independent evidence',()=>{
  const s=createWorld(),m=s.minds.Leo,text='Run around the table 2 times.'
  const row={text,parts:orderParts(s,'Leo',text).parts}
  witness(s,'Leo',row)
  for(const run of [false,true]){
    m.practice.push({op:'circle',orbit:'furniture:table',ok:true,laps:2,run})
    m.results=(m.results||0)+1;witness(s,'Leo',row)
    assert.equal(judge(s,'Leo',row).sure,run)
  }
  for(const text of ['Circle the table.', 'Circle the table 0 times.', 'Circle the table twice and repeat.', 'Circle the table twice every hour.']){
    assert.equal(orderParts(s,'Leo',text).parts.some(q=>q.kind==='circle'),false,text)
  }
})

test('interruptions keep only the full laps of this order, with no result invented for the cut step',async()=>{
  const a=session([[laps(3)],[{do:'turn',degrees:30}],[{do:'turn',degrees:60}]])
  a.hear(three)
  await a.until(()=>a.p.action?.sum>=2.1*Math.PI)
  const row=a.m.tasks[0]
  a.hear('Turn 30 degrees.')
  await a.until(()=>a.p.action?.times===2&&a.p.action.sum>=1.7*Math.PI)
  assert.equal(row.saw.laps,1)
  assert.equal(a.did().length,0)
  a.hear('Turn 60 degrees.')
  await a.until(()=>a.m.tasks.length===3&&a.m.tasks.every(q=>q.status==='done'))
  assert.deepEqual(a.did().map(q=>q.laps),[2])
  assert.match(row.result,/table.*3/)
  assert.equal(a.acts.length,0)
})

test('Stop discards an interrupted lap budget even for the same words in a new order',async()=>{
  const a=session([[laps(3)],[laps(3)]])
  a.hear(three)
  await a.until(()=>a.p.action?.sum>=2.1*Math.PI)
  const old=a.m.tasks[0]
  a.life.stop('Leo')
  assert.equal(old.status,'stopped')
  a.hear(three)
  await a.until(()=>a.m.tasks[0]?.status==='done')
  assert.notEqual(old.id,a.m.tasks[0].id)
  assert.deepEqual(a.did().map(q=>q.laps),[3])
})

test('the wrong pace is sent for correction before extra laps can start',async()=>{
  const a=session([[laps(10)]],{replan:()=>({steps:[{...laps(10),run:true}],then:'finished'})})
  a.hear('Run around the table three times.')
  await a.until(()=>a.p.action?.op==='circle')
  assert.equal(a.acts.length,1)
  assert.match(a.acts[0].done.join(' '),/running/)
  assert.equal(a.p.action.run,true)
  assert.equal(a.p.action.times,3)
  assert.equal(a.did().length,0)
})

test('a legacy active order starts watching at load before its first result, skipping history',async()=>{
  const a=session([[laps(3)]])
  a.hear(three)
  await a.until(()=>a.p.action?.sum>=2.1*Math.PI)
  const saved=JSON.parse(JSON.stringify(a.s)),m=saved.minds.Leo
  delete m.tasks[0].parts
  delete m.tasks[0].saw
  delete saved.people.Leo.action.orbit
  m.practice.push({op:'circle',ok:true,laps:3,run:false,orbit:'furniture:table'})
  m.results=(m.results||0)+1
  m.doing.sent=m.results
  const b=session([],{s:upgrade(saved)}),row=b.m.tasks[0]
  assert.equal(row.saw?.seen,m.results)
  assert.equal(row.saw.laps,undefined)
  await b.until(()=>['failed','done'].includes(row.status))
  assert.equal(row.status,'done')
  assert.deepEqual(b.did().map(q=>q.laps),[3,3])
  assert.match(row.result,/table.*3/)
  assert.equal(b.acts.length,0)
})
