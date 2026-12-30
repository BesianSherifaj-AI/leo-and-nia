import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createSpeech} from '../web/speech.js'
import {acoustics} from '../web/voiceplay.js'
// The release suite runs this file by name, so what the player does is checked with it.
import './voiceplay.test.mjs'
import './voicefloor.test.mjs'

test('only a chosen overlap runs two independent lines, then promotes the longer line', async()=>{
  const s=createWorld()
  s.people.You.away=true
  const speech=createSpeech(s,async(_,data)=>({ok:true,timeline:{
    seconds:data.who==='Leo'?.6:1.9,shapes:[[0,data.who==='Leo'?21:18]],words:[[0,0,3]]}}))
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak})
  life.tell('Leo','One')
  life.tell('Nia','Two',null,{tone:[{overlap:1}],phone:'Leo'})
  await new Promise(r=>setImmediate(r))
  life.step(0);life.step(0);speech.step(.1)
  assert.equal(speech.caption().other.phone,'Leo')
  assert.equal(speech.mouth('Leo').shapes.viseme_PP,1)
  assert.equal(speech.mouth('Nia').shapes.viseme_FF,1)
  for(let i=0;i<10;i++){s.time+=.1;speech.step(.1);life.step(.1)}
  assert.equal(s.caption.who,'Nia')
  assert.equal(s.people.Leo.speaking,false)
  assert.ok(s.people.Nia.speaking&&s.caption.elapsed>1)
  life.stop?.('Nia')
})

test('listener position and transmission change the passband',()=>{
  const cam={x:0,y:1.55,z:0},axes=[1,0,0,0,0,1,0,0,0,0,1]
  const room=p=>acoustics(p,cam,axes),front={x:0,z:-2}
  assert.ok(room({...front,z:2}).hz<room(front).hz)
  assert.ok(room({...front,vehicle:'car'}).hz<5000)
  const call=room({...front,voicePhone:true})
  assert.ok(call.low>=300&&call.hz<4000&&!call.wet)
  assert.ok(room({...front,z:-20}).gain<room(front).gain)
})
