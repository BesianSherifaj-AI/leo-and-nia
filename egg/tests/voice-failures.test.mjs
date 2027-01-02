import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createSpeech} from '../web/speech.js'

const settle=()=>new Promise(resolve=>setImmediate(resolve))
function room(api,deadline){
  const s=createWorld(),events=[],voiceStatus=(...event)=>events.push(event)
  const speech=createSpeech(s,api,voiceStatus,deadline)
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak,voiceStatus})
  return {s,life,speech,events}
}
test('rejection and negative reply mark silent fallback privately',async()=>{
  for(const api of [async()=>{throw Error('private')},async()=>({ok:false})]){
    const {s,life,speech,events}=room(api)
    life.caption('Leo','Hello')
    await settle();life.step(0)
    assert.equal(s.caption.silent,true)
    assert.deepEqual(events,[['preparing',s.caption.id],['silent',s.caption.id]])
    assert.equal('silent' in speech.caption(),false)
  }
})
test('a slow voice behind another speaker keeps its chance; at its own turn it gives up after six seconds',async()=>{
  let finish
  const {s,life,events}=room(()=>new Promise(r=>finish=r))
  s.caption={who:'Nia',until:s.time+10}
  life.caption('Leo','Hello')
  life.step(6.1)
  assert.equal(events.at(-1)[0],'preparing')
  s.caption=null
  life.step(.1)
  assert.equal(events.at(-1)[0],'silent')
  finish({ok:true,timeline:{seconds:1}});await settle()
  const row=s.caption?.who==='Leo'?s.caption:s.lines2[0]
  assert.equal(row.key,undefined)
  assert.equal(row.silent,true)
})
test('only chatter is coalesced behind mandatory lines',async()=>{
  const {s,life}=room(async()=>({ok:true,timeline:{seconds:1}}))
  const say=(text,by)=>life.caption('Leo',text,null,by)
  say('first',{turn:{order:true}});say('second',{turn:{host:true}})
  say('task',{task:1});say('conversation',{talk:{id:1}})
  say('old');say('new')
  assert.deepEqual(s.lines2.map(q=>q.text),['first','second','task','conversation','new'])
  await settle()
})
for(const mode of ['reject','timeout','empty'])test('interrupted continuation releases caption on '+mode,async()=>{
  const timeline={seconds:.3,next:'more'}
  let signal
  const {s,life,speech,events}=room(async(_,data,abort)=>{
    if(data.id)return {ok:true,timeline}
    signal=abort
    if(mode==='reject')throw Error('private')
    if(mode==='empty')return {}
    return new Promise(()=>{})
  },15)
  life.caption('Leo','Hello there')
  await settle();life.step(0)
  if(mode==='timeout'){
    speech.step(.4)
    await new Promise(r=>setTimeout(r,35))
    assert.equal(signal.aborted,true)
  }
  assert.equal(timeline.interrupted,true)
  assert.equal(timeline.next,undefined)
  assert.deepEqual(events.at(-1),['interrupted',s.caption.id])
  assert.equal('interrupted' in speech.caption(),false)
  s.settings.voice=false;life.caption('Nia','Next')
  for(let i=0;i<12;i++){speech.step(.1);s.time+=.1;life.step(.1)}
  assert.equal(s.people.Leo.speaking,false)
  assert.equal(s.caption.who,'Nia')
})
