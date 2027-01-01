// “Bring me the apple” with empty hands is not done while the apple lies where it was.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {notHanded} from '../web/orderbook.js'

function runWorld(hear,act=()=>[],setup){
  const s=createWorld(),acts=[]
  s.settings={auto:false,manner:'order',voice:false}
  const life=createLife(s,{brain:async(k,c)=>{
    if(c.name!=='Leo')return {mode:'pass'}
    if(k==='act')acts.push(c)
    return structuredClone(k==='hear'?{kind:'order',steps:hear,finished:true}:{steps:act(acts.length),then:'finished'})
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  setup?.(s,god(s,life))
  const row=()=>s.minds.Leo.tasks.find(q=>q.must),closed=()=>['done','failed','paused'].includes(row()?.status)
  async function until(check=closed,limit=2500){
    for(let i=0;i<limit&&!check();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(check(),JSON.stringify(s.minds.Leo.tasks))
  }
  return {s,life,acts,row,until}
}
const fact='- The host’s order is not done yet. The apple was not given to You.'

test('nothing taken and nothing given: he reads the fact, then the order rests with the reason',async()=>{
  for(const text of ['Bring me the apple.','Give me the apple.']){
    const r=runWorld([])
    r.life.hear('Leo','Room',text,'Leo')
    await r.until()
    assert.equal(r.row().status,'paused',text)
    assert.equal(r.acts.length,3)
    assert.equal(r.acts[1].done.at(-1),fact)
    assert.equal(r.row().block.reason,'The apple was not given to the host.')
    assert.equal(r.s.people.You.held,null,'nothing is done for him')
  }
})

test('taken and dropped far from the host is not brought',async()=>{
  const r=runWorld([{do:'take',what:'apple'},{do:'drop'}])
  r.life.hear('Leo','Room','Bring me the apple.','Leo')
  await r.until()
  assert.ok(r.s.minds.Leo.practice.some(q=>q.op==='drop'&&q.ok))
  assert.equal(r.row().status,'paused')
})

test('the take and give he then chooses settle it',async()=>{
  const r=runWorld([],i=>i<2?[]:[{do:'take',what:'apple'},{do:'give',who:'You'}])
  r.life.hear('Leo','Room','Bring me the apple.','Leo')
  await r.until(()=>r.s.minds.Leo.practice.some(q=>q.op==='give'&&q.ok&&q.target==='You'))
  assert.equal(r.acts.length,2);assert.equal(r.acts[1].done.at(-1),fact)
  assert.equal(notHanded(r.s,'Leo',r.row()),null)
})

test('put down at the feet of the host, or in the hand of the host already, counts',async()=>{
  const put=runWorld([{do:'take',what:'apple'},{do:'go',to:'You'},{do:'drop'}])
  put.life.hear('Leo','Room','Bring me the apple.','Leo')
  await put.until()
  assert.equal(put.row().status,'done');assert.equal(put.acts.length,0)
  const has=runWorld([],undefined,(s,host)=>host.give('You','apple'))
  has.life.hear('Leo','Room','Give me the apple.','Leo')
  await has.until()
  assert.equal(has.row().status,'done');assert.equal(has.acts.length,1)
})

test('words that name no loose thing, and rows without a record of deeds, are not judged',()=>{
  const s=createWorld()
  for(const text of ['Give me a smile.','Give me a hand.','Bring me some joy.'])assert.equal(notHanded(s,'Leo',{text,hand:true,saw:{did:[]}}),null,text)
  assert.equal(notHanded(s,'Leo',{text:'Bring me the apple.'}),null)
  assert.equal(notHanded(s,'Leo',{text:'Pass me the ball.',hand:true,saw:{did:[{op:'toss',ok:true,to:'You'}]}}),null)
})

test('another thing that was given does not stand for the named one',async()=>{
  let host
  const r=runWorld([{do:'take',what:'apple'},{do:'give',who:'You'}],undefined,(s,h)=>{host=h})
  r.life.hear('Leo','Room','Bring me the orange.','Leo')
  await r.until(()=>r.s.people.Leo.action?.item==='apple'&&r.s.people.Leo.action.op==='handover')
  host.give('You','apple') // the host takes what is held out
  await r.until()
  assert.equal(r.s.people.You.held,'apple')
  assert.ok(r.s.minds.Leo.practice.some(q=>q.op==='give'&&q.ok&&q.target==='You'),'the apple was given')
  assert.equal(r.row().status,'paused')
  assert.equal(r.row().block.reason,'The orange was not given to the host.')
})

test('a give counts for the named thing, for either of two, for “it”, and in an older record without the thing',()=>{
  const s=createWorld(),row=(text,gave)=>({text,hand:true,saw:{did:[{op:'give',ok:true,target:'You',...(gave?{gave}:{})}]}})
  for(const [text,gave] of [['Bring me the orange.','orange'],['Bring me the apple or the orange.','apple'],['Take the apple and give it to me.','apple'],['Bring me the orange.','']])
    assert.equal(notHanded(s,'Leo',row(text,gave)),null,text+gave)
  assert.ok(notHanded(s,'Leo',row('Bring me the orange.','apple')))
})
