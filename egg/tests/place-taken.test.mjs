import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {stations} from '../web/places.js'
import {hidden} from '../web/framing.js'

test('a place in use names who stands there and how many places it has',()=>{
  const s=createWorld(),at=stations.computer[0]
  Object.assign(s.people.Leo,{x:at.x,z:at.z,y:0});Object.assign(s.people.Nia,{x:at.x+1.5,z:at.z,y:0})
  enqueue(s,'Nia',[{op:'station',target:'computer'}])
  for(let i=0;i<40;i++)tick(s,1/30)
  const last=s.minds.Nia.practice.at(-1)
  assert.equal(last.ok,false)
  assert.equal(last.result,'Leo stands at the computer. It has one place.')
})
test('the lamp on the desk hides a face from the stream camera, also at the desk',()=>{
  const s=createWorld(),face=[-5.25,1.62,-1.15]
  assert.equal(hidden(s,[-6.1,1.5,-1.95],face,'computer'),true,'through the arm and the head of the lamp')
  assert.equal(hidden(s,[-4.4,1.6,-.2],face,'computer'),false,'the open side stays free')
})
