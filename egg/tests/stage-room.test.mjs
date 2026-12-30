import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createStageRoom} from '../web/stageroom.js'
import {createSpeech} from '../web/speech.js'
import {createBeat,pace} from '../web/stagebeat.js'

const row={id:'A-1',who:'both',mode:'ask',user:'River',kind:'free',text:'Act like a robot'}
function setup(reply=()=>({kind:'no'}),state=createWorld()){
  const calls=[],requests=[]
  const s=state
  s.settings={...s.settings,auto:false,manner:'order',speed:1}
  const fixture={online:true,answer:()=>({delivery:row})}
  const life=createLife(s,{ready:()=>fixture.online,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:fixture.online,sees:false,room:13000}),brain:async(kind,c)=>{
      if(kind!=='hear')return {mode:'pass'}
      calls.push(c)
      return reply(c)
    }})
  const stage=createStageRoom(s,life,async(path,d)=>{
    assert.equal(path,'stagefeed');requests.push(d);return fixture.answer(d)
  },()=>fixture.online,()=>{})
  return Object.assign(fixture,{s,stage,life,calls,requests})
}
const settle=()=>new Promise(resolve=>setImmediate(resolve))

test('a hold blocks an automatic delivery already in flight, while manual Play still works',async()=>{
  const f=setup(),{s,stage,calls,requests}=f
  stage.command('keep',{who:'both'})
  let resolve
  f.answer=()=>new Promise(done=>{resolve=done})
  const flight=stage.poll(1)
  s.settings.approve=true;stage.holdRequests()
  s.settings.approve=false;stage.holdRequests()
  resolve({delivery:row,automatic:true})
  await flight;await settle()
  assert.equal(calls.length,0)
  assert.equal(s.stageReceipt,undefined)
  f.answer=()=>({delivery:row})
  await stage.poll(1000);await settle()
  assert.equal(requests.at(-1).hold,true)
  assert.equal(s.stageReceipt,row.id)
  assert.equal(calls.length,2)
  await stage.poll(2000)
  assert.equal(requests.at(-1).hold,undefined)
})

test('Ask goes only to minds on stage. Refusal, missing model and reconnect cause no automatic move',async()=>{
  const f=setup(),{s,stage,calls,requests}=f
  await stage.poll(1);assert.equal(requests.length,0)
  stage.command('bring',{who:'Leo'})
  await stage.poll(1000);assert.deepEqual(requests[0].ready,['Leo'])
  assert.equal(calls.length,0)
  stage.command('keep',{who:'both'})
  f.online=false
  await stage.poll(2000);assert.equal(requests.at(-1).model,false);assert.equal(calls.length,0)
  f.online=true
  await stage.poll(3000);await settle()
  assert.deepEqual(calls.map(c=>[c.name,c.source,c.must,c.free,c.private]),
    [['Leo','viewer',false,true,false],['Nia','viewer',false,true,false]])
  for(const c of calls){
    assert.match(c.text,/Act like a robot/)
    assert.match(c.text,/River/)
    assert.equal(s.people[c.name].action,null)
    assert.equal(s.minds[c.name].tasks.length,0)
  }
  assert.match(stage.describe('Nia'),/cannot leave/)
  f.answer=()=>{throw Error('Offline')}
  await stage.poll(4000)
  assert.match(stage.host().failure,/Retrying/);assert.equal(requests.at(-1).ack,row.id)
  assert.equal(stage.public().failure,undefined)
  f.answer=()=>({delivery:row,current:row,queue:['hidden'],voters:['private']})
  await stage.poll(7000);await settle()
  assert.equal(calls.length,2)
  const output=JSON.stringify(stage.public())
  assert.ok(!/queue|hidden|delivery|voters|private/.test(output))
  const resumed=setup(undefined,JSON.parse(JSON.stringify(s)))
  await resumed.stage.poll(8000)
  assert.equal(resumed.requests[0].ack,row.id);assert.equal(resumed.calls.length,0)
})

test('host-selected Order bypasses global Ask only for its intended recipient and survives deliberation',async()=>{
  let turns=0
  const f=setup(()=>++turns===1?{mode:'think',text:'Consider my options'}:{kind:'cannot',reason:'My hand is busy.'})
  const {stage,s,life,calls}=f
  s.settings.manner='ask'
  stage.command('bring',{who:'both'})
  f.answer=()=>({delivery:{...row,who:'Nia',mode:'order'}})
  await stage.poll(1000);await settle()
  assert.equal(s.minds.Nia.pending[0].viewer,'River')
  life.step(.02);await settle()
  assert.equal(calls.length,2)
  for(const c of calls)assert.deepEqual([c.name,c.must,c.free,c.source],['Nia',true,false,'viewer'])
  assert.equal(s.minds.Nia.tasks.at(-1).status,'failed')
  assert.equal(s.minds.Leo.tasks.length,0)
  assert.equal(s.settings.manner,'ask')
})

test('a consenting resident supplies the plan and the viewer is credited',async()=>{
  const f=setup(()=>({kind:'yes',steps:[{do:'jump'}],finished:true}))
  f.stage.command('bring',{who:'Leo'})
  f.answer=()=>({delivery:{...row,who:'Leo'}})
  await f.stage.poll(1);await settle()
  const task=f.s.minds.Leo.tasks.at(-1)
  assert.deepEqual([task.from,task.text,task.must,task.choice],['Viewer River',row.text,false,true])
  assert.equal(f.s.minds.Leo.doing.jobs[0].do,'jump')
})

test('closing during a request releases controls, invalidates the late response and preserves the private library',async()=>{
  const f=setup(),{stage,s}=f
  let resume
  stage.command('keep',{who:'both'})
  stage.command('savePose',{name:'Private rehearsal',who:'both'})
  f.answer=()=>new Promise(done=>{resume=done})
  const pending=stage.poll(1)
  await stage.poll(5000)
  assert.equal(f.requests.length,1)
  stage.command('set',{active:false})
  resume({delivery:row,current:row})
  await pending
  assert.equal(f.calls.length,0)
  assert.equal(stage.public().people.Leo.keep,false)
  assert.equal(stage.public().chat.current,undefined)
  assert.equal(stage.describe('Leo'),'')
  assert.deepEqual(stage.host().poses,['Private rehearsal'])
  assert.doesNotMatch(JSON.stringify(stage.public()),/Private rehearsal/)
  assert.throws(()=>stage.command('pull',{who:'Leo'}))
  stage.reset('Everything')
  assert.equal(s.stage.active,false)
  assert.deepEqual(stage.host().poses,[])
})

test('slow motion preserves wall-clock speech and uses the same beat phase as the lights',()=>{
  const {s,stage}=setup()
  const speech=createSpeech(s,()=>{})
  stage.command('set',{active:true,beat:true,bpm:120,speed:.25})
  assert.throws(()=>stage.command('set',{speed:1,light:Infinity}))
  assert.equal(pace(s),.25)
  s.caption={who:'Leo',at:s.time,until:s.time+1,elapsed:0,text:'Good morning.'}
  const taps=[],beat=createBeat()
  const param={setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}}
  const ac={currentTime:0,createGain:()=>({gain:param,connect(){}}),
    createOscillator:()=>({frequency:param,start(){taps.push(ac.currentTime)},connect(){},stop(){}})}
  for(let i=0;i<180;i++){
    ac.currentTime=i/60
    beat(s,ac,{});speech.step(1/60);stage.advance(1/60)
  }
  assert.ok(Math.abs(s.time-.75)<1e-6)
  assert.ok(Math.abs(speech.caption().elapsed-3)<1e-6)
  assert.ok(taps.length===2&&Math.abs(taps[1]-2)<.02)
  stage.command('set',{active:false})
  assert.equal(pace(s),1)
  assert.equal(beat(s,ac,{}),false)
})
