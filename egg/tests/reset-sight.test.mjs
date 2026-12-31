// A clock that starts again must not leave the eyes waiting for the old time. No model or browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,reset,tick,upgrade} from '../web/engine.js'

const run=(s,seconds)=>{for(let t=0;t<seconds;t+=.05)tick(s,.05)}
const looks=s=>Object.values(s.minds).reduce((sum,m)=>sum+Object.values(m.seen).filter(q=>q.at>s.time-.3).length,0)
const old=()=>{const s=createWorld();s.time=146013;run(s,.3);assert.ok(looks(s)>0,'control: they see things');return s}

test('sight goes on after Reset Everything',()=>{
  const s=old()
  s.flight={by:'Leo',at:s.time,from:{x:0,z:0}};s.boxOpen=s.time+1.5
  reset(s,'Everything')
  assert.equal(s.sensed,undefined);assert.equal(s.flight,undefined);assert.equal(s.boxOpen,undefined)
  run(s,2)
  assert.ok(looks(s)>0,'they see things again')
  assert.ok(s.sensed<=s.time)
})
test('a save with a stamp from before the reset is healed on load',()=>{
  const s=old(),fresh=createWorld()
  const save=JSON.parse(JSON.stringify({...fresh,sensed:s.sensed,flight:{by:'Leo',at:s.time,from:{x:0,z:0}},boxOpen:s.time}))
  const back=upgrade(save)
  assert.equal(back.sensed,undefined);assert.equal(back.flight,undefined);assert.equal(back.boxOpen,undefined)
  run(back,2);assert.ok(looks(back)>0)
})
test('a clock that went back by itself also refreshes sight',()=>{
  const s=createWorld();run(s,1);s.sensed=9999
  run(s,2);assert.ok(looks(s)>0);assert.ok(s.sensed<=s.time)
})
test('a healthy save keeps its stamps',()=>{
  const s=createWorld();run(s,1);const at=s.sensed;s.boxOpen=s.time+1
  const back=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(back.sensed,at);assert.equal(back.boxOpen,s.boxOpen)
})
