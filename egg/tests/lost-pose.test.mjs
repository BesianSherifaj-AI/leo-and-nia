import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'

const finite=q=>['x','y','z','vx','vy','vz'].every(k=>Number.isFinite(q[k]))
test('a loose thing with a broken coordinate returns to its last good place and rests there',()=>{
  const s=createWorld();tick(s,1)
  const {x,y,z}=s.items.apple,orange={...s.items.orange}
  for(const [k,v] of [['x',NaN],['y',Infinity],['z',undefined],['vx',NaN]]){
    s.items.apple[k]=v
    tick(s,1)
    const a=s.items.apple
    assert.ok(finite(a),k+' '+JSON.stringify(a))
    assert.ok(Math.hypot(a.x-x,a.y-y,a.z-z)<.02,k+' '+JSON.stringify(a))
  }
  assert.ok(Math.hypot(s.items.orange.x-orange.x,s.items.orange.z-orange.z)<.001)
})
test('without a good place in this session it goes to its home',()=>{
  const s=createWorld(),{x,z}=s.items.apple
  s.items.apple.x=NaN;tick(s,1)
  assert.ok(finite(s.items.apple)&&Math.hypot(s.items.apple.x-x,s.items.apple.z-z)<.02)
})
test('a thing without velocities is healthy and stays where it was put',()=>{
  const s=createWorld()
  s.items.apple={x:1.5,y:.1,z:2.5};tick(s,1)
  assert.ok(Math.hypot(s.items.apple.x-1.5,s.items.apple.z-2.5)<.02,JSON.stringify(s.items.apple))
})
