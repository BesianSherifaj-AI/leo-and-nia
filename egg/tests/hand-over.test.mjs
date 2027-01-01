// An order to bring a thing is not done while the thing is still in the hand. Both residents
// answered “bring me the apple” with take, go, “Here you go.” and an arm forward, and no give ran.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {handOver} from '../web/orderbook.js'

function runWorld(answer,item='apple'){
  const s=createWorld(),calls=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(k,c)=>{
    if(c.name!=='Leo')return {mode:'pass'}
    calls.push([k,c]);return structuredClone(answer(k,c,calls.filter(q=>q[0]===k).length))
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const host=god(s,life)
  if(item)host.give('Leo',item)
  async function until(check,limit=1500){
    for(let i=0;i<limit&&!check();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(check(),JSON.stringify(s.minds.Leo.tasks)+' '+String(s.minds.Leo.error||'world deadline'))
  }
  return {s,life,until,row:()=>s.minds.Leo.tasks.find(q=>q.must),acts:()=>calls.filter(q=>q[0]==='act').map(q=>q[1])}
}
const order=steps=>({kind:'order',steps,finished:true})
const come=[{do:'go',to:'You'},{do:'say',text:'Here you go.'},{do:'body',poses:[{right_arm:'forward'}]}]
const reminder='- The host’s order is not done yet. You still hold the apple; it was not given to You.'
const gives=s=>s.minds.Leo.practice.filter(q=>q.op==='give'&&q.ok)

test('finished without a give is answered with the fact, and the resident chooses the give',async()=>{
  const r=runWorld(k=>k==='hear'?order(come):{steps:[{do:'give',who:'You'}],then:'finished'})
  r.life.hear('Leo','Room','Leo, bring me the apple.','Leo')
  await r.until(()=>r.acts().length===1)
  assert.equal(r.acts()[0].done.at(-1),reminder)
  assert.equal(r.row().status,'active');assert.equal(gives(r.s).length,0,'nothing is given for the resident')
  await r.until(()=>gives(r.s).length===1)
  assert.equal(gives(r.s)[0].target,'You')
})

test('after two reminders without a give the order rests with the true reason',async()=>{
  const r=runWorld((k,c,i)=>k==='hear'?order(come):{steps:i<3?[{do:'say',text:'Here.'}]:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, bring me the apple.','Leo')
  await r.until(()=>r.row()?.status==='paused')
  assert.equal(r.acts().length,2)
  assert.equal(r.row().manual,true)
  assert.equal(r.row().block.reason,'Leo still holds the apple. It was not given to the host.')
  assert.equal(r.s.people.Leo.held,'apple')
  // Play asks once more. With nothing done it ends as not done.
  r.life.task('Leo','now',r.row().id)
  await r.until(()=>r.row()?.status==='failed')
  assert.equal(r.acts().length,3)
})

test('a give to the other resident counts only for the one who was named',async()=>{
  const r=runWorld((k,c,i)=>k==='hear'?order([{do:'go',to:'You'}]):{steps:i===1?[{do:'give',who:'Nia'}]:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, hand the apple to Nia.','Leo')
  await r.until(()=>r.acts().length===1)
  assert.match(r.acts()[0].done.at(-1),/You still hold the apple; it was not given to Nia\.$/)
  await r.until(()=>gives(r.s).some(q=>q.target==='Nia'))
})

test('other orders with a thing in the hand close as before',async()=>{
  for(const text of ['Leo, pick up the apple.','Leo, bring the apple.','Leo, show me the apple.','Leo, give me a smile.','Leo, do not give me the apple.']){
    const r=runWorld(k=>k==='hear'?order([{do:'jump',times:1}]):{steps:[],then:'finished'})
    r.life.hear('Leo','Room',text,'Leo')
    await r.until(()=>r.row()?.status==='done')
    assert.equal(r.acts().length,0,text)
  }
})

// This order stood in the list above and closed as done, only because the apple in his hand is not the orange.
// The host named the orange and never got it, so the order stays open and then rests with the true reason.
test('another thing in the hand does not finish an order for the orange',async()=>{
  const r=runWorld(k=>k==='hear'?order([{do:'jump',times:1}]):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Leo, bring me the orange.','Leo')
  await r.until(()=>['done','failed','paused'].includes(r.row()?.status))
  assert.equal(r.row().status,'paused')
  assert.equal(r.acts().length,2)
  assert.equal(r.acts()[0].done.at(-1),'- The host’s order is not done yet. The orange was not given to You.')
  assert.equal(r.row().block.reason,'The orange was not given to the host.')
})

test('only a clear verb with a receiver is a hand-over',()=>{
  const s=createWorld(),of=t=>{const q=handOver(s,'Leo',t);return q&&[q.who,q.thing]}
  for(const [text,who,thing] of [['Leo, bring me the apple.','You','apple'],['Can you fetch me the red pen, please?','You','red pen'],
    ['Go to the table and bring me the apple from there now','You','apple'],['Pick up the apple and give it to Nia.','Nia','it'],
    ['Pass Nia the ball!','Nia','ball'],['hand the apple over to me','You','apple']])assert.deepEqual(of(text),[who,thing],text)
  for(const text of ['Pick up the apple.','Fetch the apple.','Go to Nia.','Why did you give me the apple?','Say “bring me the apple”.',
    'When it rains, bring me the apple.','Never give Nia the apple.','Leo, give the apple to Leo.'])assert.equal(of(text),null,text)
})
