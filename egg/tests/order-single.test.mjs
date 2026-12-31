import test from 'node:test'
import assert from 'node:assert/strict'
import {rig,mind} from './life-rig.js'
import {orderParts,judge} from '../web/orderbook.js'

const snack=target=>({do:'start',activity:'snack',target})
const orange=snack('orange'),bench={do:'go',to:'bench'},lap={do:'circle',around:'table',times:1}
async function replay(n,text,step,repeat=step,channel='Room',finished=false){
  const model=mind({
    hear:()=>({kind:'order',task:'My plan',steps:[step],finished}),
    act:()=>({steps:[repeat],then:'finished'})
  })
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.settings.manner='order'
  life.hear(n,channel,text,n)
  const m=s.minds[n]
  for(let i=0;i<60&&!['done','failed'].includes(m.tasks[0]?.status);i++)await run(1)
  return {row:m.tasks[0],acts:model.asked.filter(([kind])=>kind==='act').length,did:m.practice.filter(q=>q.ok)}
}
test('finished false after one orange does not invite another meal',async()=>{
  const {row,acts,did}=await replay('Leo','Eat an orange.',orange,snack('apple'))
  assert.deepEqual(did.filter(q=>q.op==='eat').map(q=>q.food),['orange'])
  assert.equal(acts,0)
  assert.equal(row.status,'done')
  assert.match(row.result,/ate the orange/i)
})
test('finished false after arriving at the bench does not invite another trip',async()=>{
  const {row,acts,did}=await replay('Nia','Walk to the bench.',bench)
  assert.equal(did.filter(q=>q.op==='go').length,1)
  assert.equal(acts,0)
  assert.equal(row.status,'done')
  assert.match(row.result,/bench/i)
})

test('a measured run closes both a run request and an ordinary trip',async()=>{
  for(const text of ['Run to the bench.','Go to the bench.']){
    const {row,acts,did}=await replay('Nia',text,{...bench,run:true})
    assert.equal(did.find(q=>q.op==='go')?.how,'run')
    assert.equal(acts,0)
    assert.equal(row.status,'done')
  }
})
test('finished false after one lap around the table does not invite another lap',async()=>{
  const {row,acts,did}=await replay('Leo','Walk around the table once.',lap)
  assert.deepEqual(did.filter(q=>q.op==='circle').map(q=>q.laps),[1])
  assert.equal(acts,0)
  assert.equal(row.status,'done')
})

test('a wrong bite or destination gets a correction instead of an automatic completion',async()=>{
  const meal=await replay('Leo','Eat an orange.',snack('apple'),orange)
  assert.equal(meal.acts,1)
  assert.deepEqual(meal.did.filter(q=>q.op==='eat').map(q=>q.food),['apple','orange'])
  assert.equal(meal.row.status,'done')
  const trip=await replay('Nia','Walk to the bench.',{do:'go',to:'piano'},bench)
  assert.equal(trip.acts,1)
  assert.deepEqual(trip.did.filter(q=>q.op==='go').map(q=>q.to),['piano','bench'])
  assert.equal(trip.row.status,'done')
})

test('a repeated or compound request keeps its next decision after the first success',async()=>{
  const say={do:'say',text:'Ready.'}
  for(const [text,first] of [
    ['Eat two oranges.',orange],['Eat an orange and say ready.',orange],
    ['Walk to the bench twice.',bench],['Walk to the bench and say ready.',bench]
  ]){
    const {acts,did}=await replay('Nia',text,first,say)
    assert.ok(did.some(q=>q.op===(first===orange?'eat':'go')),text)
    assert.ok(acts>0,text)
  }
})

test('a second private walk already at the destination gets its own arrival receipt',async()=>{
  const model=mind({
    hear:()=>({kind:'order',steps:[bench],finished:false}),
    act:()=>({steps:[],then:'finished'})
  })
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.settings.manner='order'
  for(let i=0;i<2;i++){
    life.hear('Nia','Nia','Walk to the bench.','Nia')
    await run(10)
  }
  const m=s.minds.Nia
  assert.deepEqual(m.tasks.map(q=>[q.secret,q.status]),[[true,'done'],[true,'done']])
  assert.deepEqual(m.practice.filter(q=>q.op==='go'&&q.ok).map(q=>q.to),['bench','bench'])
  assert.equal(model.asked.filter(([k])=>k==='act').length,0)
})

test('standing near the bench alone leaves the walk order open for a real trip',async()=>{
  const model=mind({
    hear:()=>({kind:'order',steps:[{do:'turn',degrees:30}],finished:false}),
    act:()=>({steps:[bench],then:'finished'})
  })
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.settings.manner='order'
  Object.assign(s.people.Nia,{x:-1.4,z:-1.5})
  life.hear('Nia','Room','Walk to the bench.','Nia')
  await run(10)
  assert.equal(model.asked.filter(([k])=>k==='act').length,1)
  assert.ok(s.minds.Nia.practice.some(q=>q.op==='go'&&q.ok&&q.to==='bench'))
  assert.equal(s.minds.Nia.tasks[0].status,'done')
})

test('a second destination named without a repeated verb still needs a decision',async()=>{
  for(const text of ['Walk to the bench, then Nia.','Go to the bench and then Nia.']){
    const {acts,did,row}=await replay('Leo',text,bench,{do:'go',to:'Nia'})
    assert.equal(acts,1,text)
    assert.deepEqual(did.filter(q=>q.op==='go').map(q=>q.to),['bench','Nia'])
    assert.equal(row.status,'done')
  }
})

test('a single destination can be a resident or a place with a polite ending',async()=>{
  for(const [text,step] of [['Leo, please walk to the bench, thank you.',bench],['Walk to the bench, Leo.',bench],['Go to Nia.',{do:'go',to:'Nia'}]]){
    const {acts,did,row}=await replay('Leo',text,step)
    assert.equal(acts,0,text)
    assert.deepEqual(did.filter(q=>q.op==='go').map(q=>q.to),[step.to])
    assert.equal(row.status,'done')
  }
})

test('a premature finished answer still needs the next spoken destination',async()=>{
  for(const [text,channel] of [
    ['Walk to the bench and then Nia.','Leo'],['Walk to the bench, then Nia.','Room'],
    ['Leo please walk to the bench then to Nia please','Leo'],['Could you walk to the bench and then Nia?','Room'],
    ['Go to the bench. Then, Nia!','Room'],['Walk to the bench and then go to Nia.','Leo']
  ]){
    const {acts,did,row}=await replay('Leo',text,bench,{do:'go',to:'Nia'},channel,true)
    assert.equal(acts,1,text)
    assert.deepEqual(did.filter(q=>q.op==='go').map(q=>q.to),['bench','Nia'],text)
    assert.equal(row.status,'done',text)
    assert.equal(!!row.secret,channel==='Leo',text)
  }
})

test('a route needs separate arrivals in order even if both stops were nearby',()=>{
  const {s}=rig(),text='Walk to the bench, then the piano and then back to the bench.'
  const check=(...places)=>judge(s,'Leo',{text,saw:{places:{bench:0,piano:0},did:places.map(to=>({op:'go',ok:true,to}))}})
  assert.deepEqual(check().parts.map(q=>q.place),['bench','piano','bench'])
  assert.ok(check('bench').miss)
  assert.ok(check('piano','bench','bench').miss)
  assert.ok(check('bench','piano').miss)
  assert.ok(check('bench','piano','bench').sure)
})

test('an address, a meal or intervening speech does not borrow the walk verb',()=>{
  const {s}=rig()
  for(const [text,places] of [
    ['Walk to the bench, Leo.',['bench']],['Walk to the bench then say Nia.',['bench']],
    ['Walk to the bench and say hello then Nia.',['bench']],['Eat an orange then Nia.',[]],
    ['Say bench then Nia.',[]],['Walk to the bench and then sit down.',['bench']]
  ])assert.deepEqual(orderParts(s,'Leo',text).parts.filter(q=>q.kind==='go').map(q=>q.place),places,text)
})
