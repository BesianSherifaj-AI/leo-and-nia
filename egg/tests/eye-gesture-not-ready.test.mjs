import test from 'node:test'
import assert from 'node:assert/strict'
import {createPrivateEyeMemory} from '../web/eye-memory.js'
import {createWorld} from '../web/engine.js'
import {sightLine} from '../web/senses.js'

const jpeg=id=>'data:image/jpeg;base64,'+id

test('a gesture is retried promptly when its first eye sample is not ready',()=>{
  const s=createWorld(),actor=s.people.Leo,watch=s.people.Nia
  Object.assign(actor,{x:0,z:0,yaw:Math.PI/2,action:{op:'emote',target:'clap',t:.3}})
  Object.assign(watch,{x:1.4,z:0,yaw:-Math.PI/2})
  assert.ok(sightLine(s,'Nia').sees({x:actor.x,y:1.3,z:actor.z},'Leo'))
  let now=0
  const asked=[]
  const mem=createPrivateEyeMemory(s,()=>{
    asked.push(now)
    return asked.length===1?undefined:jpeg('gesture')
  },{now:()=>now})
  mem.keep('Nia',jpeg('before'))
  mem.tick(['Nia'])
  assert.deepEqual(asked,[0])
  assert.equal(mem.stats().frames,1)
  now=59;s.time=.059
  mem.tick(['Nia'])
  assert.deepEqual(asked,[0])
  now=60;s.time=.06
  mem.tick(['Nia'])
  assert.deepEqual(asked,[0,60])
  assert.equal(mem.stats().frames,2)
  assert.equal(mem.stats().captures,1)
  now=120;s.time=.12
  mem.tick(['Nia'])
  assert.deepEqual(asked,[0,60])
})
