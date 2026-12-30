import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {god} from '../web/god.js'
import {gadgets,spawnThing} from '../web/kits.js'
import {useThing} from '../web/open.js'

test('switching off a gadget does not emit another effect',()=>{
  const s=createWorld(),t=spawnThing(s,gadgets['party machine'],{x:20,y:0,z:20})
  const on=useThing(s,t,'You',null,{random:()=>.5}),count=s.grid.shots.length
  assert.match(on,/confetti/);assert.ok(count>0);assert.equal(t.on,true)
  const off=useThing(s,t,'You',null,{random:()=>.5})
  assert.match(off,/off/);assert.doesNotMatch(off,/confetti|tone/);assert.equal(s.grid.shots.length,count)
})
test('fountain switches off quietly while a non-switchable blaster can fire twice',()=>{
  const s=createWorld(),k={random:()=>.5},f=spawnThing(s,gadgets.fountain,{x:20,y:0,z:20})
  useThing(s,f,'You',null,k);const count=s.grid.shots.length
  assert.ok(count>0);assert.match(useThing(s,f,'You',null,k),/off/);assert.equal(s.grid.shots.length,count)
  const b=spawnThing(s,gadgets['foam blaster'],{x:23,y:0,z:20})
  useThing(s,b,'You',null,k);const fired=s.grid.shots.length
  useThing(s,b,'You',null,k);assert.ok(s.grid.shots.length>fired)
})
test('undo and redo a stamped machine together with its Buildings row',()=>{
  const s=createWorld();s.people.You.away=true
  const host=god(s,{}),row=host.stamp('lamp and lever',{x:20,z:20}),count=Object.keys(s.grid.cells).length
  assert.ok(count>0);assert.ok(s.grid.makes.some(m=>m.id===row.id))
  host.block('undo');assert.equal(Object.keys(s.grid.cells).length,0);assert.ok(!s.grid.makes.some(m=>m.id===row.id))
  host.block('redo');assert.equal(Object.keys(s.grid.cells).length,count);assert.ok(s.grid.makes.some(m=>m.id===row.id))
})
