// “No, … instead” takes the earlier order back. Leo sat down as he was told and then went back to
// his jumps, because the older order stayed open and came up again without a question.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {replacesOrder,contradictsOrder} from '../web/orderbook.js'

function runWorld(answer){
  const s=createWorld(),calls=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,c]);return structuredClone(answer(k,c))},ready:()=>true,
    model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const step=async()=>{tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
  async function run(seconds){for(let i=0;i<seconds*20;i++)await step()}
  async function until(check,limit=1500){
    for(let i=0;i<limit&&!check();i++)await step()
    assert.ok(check(),JSON.stringify(s.minds.Leo.tasks)+' '+String(s.minds.Leo.error||'world deadline'))
  }
  return {s,life,run,until,row:re=>s.minds.Leo.tasks.find(q=>re.test(q.text)),acts:()=>calls.filter(q=>q[0]==='act').map(q=>q[1]),
    did:op=>s.minds.Leo.practice.filter(q=>q.op===op&&q.ok).length}
}
const order=(steps,extra={})=>({kind:'order',steps,finished:true,...extra})
const plans=c=>/sit/i.test(c.text)?order([{do:'sit'}]):/wave|turn/i.test(c.text)?order([{do:'turn',degrees:90}]):
  /garden/i.test(c.text)?order([{do:'go',to:'garden'}]):order([{do:'jump',times:10}])

test('an order that is replaced in the host’s own words never comes back',async()=>{
  for(const when of ['now','after']){
    const r=runWorld((k,c)=>k==='hear'?{...plans(c),when}:{steps:[],then:'finished'})
    r.life.hear('Leo','Room','Leo, jump ten times.','Leo')
    await r.until(()=>r.did('jump')>=2)
    r.life.hear('Leo','Room','Leo, sit down on the bench instead.','Leo')
    await r.until(()=>r.row(/sit/)?.status==='done')
    const jumps=r.did('jump')
    await r.run(8)
    assert.equal(r.row(/jump/).status,'stopped');assert.equal(r.row(/jump/).result,'Replaced by your newer order')
    assert.equal(r.did('jump'),jumps);assert.equal(r.acts().length,0)
    assert.ok(r.s.people.Leo.seated)
  }
})

test('only the last open order is replaced, an older one stays open',async()=>{
  const r=runWorld((k,c)=>k==='hear'?plans(c):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, walk to the garden.','Leo')
  await r.until(()=>r.row(/garden/)?.status==='active');await r.run(.5)
  r.life.hear('Leo','Room','Leo, jump ten times.','Leo')
  await r.until(()=>r.did('jump')>=1)
  r.life.hear('Leo','Room','Leo, no, turn to the right.','Leo')
  await r.until(()=>r.row(/turn/)?.status==='done')
  assert.equal(r.row(/jump/).status,'stopped')
  await r.until(()=>r.row(/garden/).status==='done')
})

test('a correction right after a short order ended leaves the older work open',async()=>{
  const r=runWorld((k,c)=>k==='hear'?plans(c):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, walk to the garden.','Leo')
  await r.until(()=>r.row(/garden/)?.status==='active');await r.run(.5)
  r.life.hear('Leo','Room','Leo, turn to the right.','Leo')
  await r.until(()=>r.row(/turn/)?.status==='done')
  r.life.hear('Leo','Room','Leo, no, jump.','Leo')
  await r.until(()=>r.row(/jump/)?.status==='done')
  assert.notEqual(r.row(/garden/).status,'stopped')
  await r.until(()=>r.row(/garden/).status==='done')
})

test('a plain second order leaves the first one open, and each keeps its own result',async()=>{
  const r=runWorld((k,c)=>k==='hear'?plans(c):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, walk to the garden.','Leo')
  await r.until(()=>r.row(/garden/)?.status==='active');await r.run(.5)
  r.life.hear('Leo','Room','Leo, turn to the right.','Leo')
  await r.until(()=>r.row(/turn/)?.status==='done')
  assert.match(r.row(/turn/).result,/^turn 90/);assert.notEqual(r.row(/garden/).status,'stopped')
  await r.until(()=>r.row(/garden/).status==='done')
  assert.match(r.row(/garden/).result,/Arrived at garden/)
})

test('an interrupted trip does not resume after a newer order for another place',async()=>{
  const go=c=>order(/table, then/i.test(c.text)?['table','garden'].map(to=>({do:'go',to})):[{do:'go',to:/garden/i.test(c.text)?'garden':/table/i.test(c.text)?'table':'You'}])
  for(const [newer,gone] of [['Leo, come here.',true],['Leo, go to the table, then to the garden.',false],['Leo, go to the table first.',false]]){
    const r=runWorld((k,c)=>k==='hear'?go(c):{steps:[],then:'finished'})
    r.life.hear('Leo','Room','Leo, go to the garden.','Leo')
    await r.until(()=>r.row(/garden\.$/)?.status==='active');await r.run(1)
    const old=r.s.minds.Leo.tasks[0]
    r.life.hear('Leo','Room',newer,'Leo')
    await r.until(()=>r.s.minds.Leo.tasks.some(q=>q!==old&&q.status==='done'))
    await r.run(3)
    assert.equal(old.status==='stopped',gone,newer)
    if(gone){await r.run(20);assert.ok(!r.s.minds.Leo.practice.some(q=>q.op==='go'&&q.ok&&q.to==='garden'))}
  }
})

test('which plain orders contradict each other',()=>{
  const s=createWorld()
  for(const [older,newer] of [['Go to the garden.','Come here.'],['Sit on the bench.','Go to the table.'],['Sit down.','Stand up.'],['Sit on the bench.','Stand up.']])
    assert.equal(contradictsOrder(s,'Leo',older,newer),true,older+' '+newer)
  for(const [older,newer] of [['Come here.','Leo, sit down.'],['Go to the table.','Sit.'],['Go to the garden.','Jump twice.'],['Go to the garden.','Stand up.'],['Draw a star.','Come here.'],['Go to the garden and jump.','Come here.'],['Go to the garden.','Go to the table first.'],
    ['Go to the garden.','Come here and then wave.']])
    assert.equal(contradictsOrder(s,'Leo',older,newer),false,older+' '+newer)
})

test('which words take the last order back',()=>{
  const s=createWorld()
  for(const text of ['Leo, no, leave the apple. Pick up the ball instead.','No, sit down.','Sit on the bench instead!','Forget that. Come here.','Forget about it and sit down.',
    'Not that, the red one.','I would rather you sit down.','Rather sit down.','Never mind, come here.','Leo, stop. Come to me.','Stop jumping and sit down.','Mjaft, sit down.',
    'Actually, come here.','Cancel that, sit down.','I changed my mind, sit down.','No more jumps, sit on the bench.'])
    assert.equal(replacesOrder(s,'Leo',text),true,text)
  for(const text of ['Sit down.','Then wave.','No problem, jump.','No, keep going.','Use the pen instead of the spray.','Forget that I like tea.','Don’t forget the apple.',
    'Draw a rather big house.','Say “no, sit down”.','Stop at the table.','After that sit down instead.','Is there no apple?',
    'Actually, jump as well.','There are no more jumps, sit down.'])
    assert.equal(replacesOrder(s,'Leo',text),false,text)
})
