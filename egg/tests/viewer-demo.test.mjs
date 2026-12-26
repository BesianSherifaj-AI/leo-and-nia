// The browser companion is lab/viewers.py. This part needs no graphics device.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {stations} from '../web/places.js'
import {god} from '../web/god.js'
import {createDirector} from '../web/director.js'
import {Vector3} from '../web/vendor/three.module.min.js'

test('director follows the 10x demo through a ball pickup and a computer visit',async t=>{
  t.mock.method(Math,'random',()=>.43)
  const s=createWorld(),camera=createDirector()
  s.people.You.away=true;s.settings={speed:10,auto:false}
  const life=createLife(s,{ready:()=>false,demo:()=>true,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life)
  life.direct('Leo',goalFor('computer','',{host:true}))
  life.direct('Nia',goalFor('hoops','',{host:true}))
  const place=stations.computer[0]
  let held=false,desk=false,shots=0
  for(let i=0;i<120;i++){
    tick(s,1/6);life.step(1/60);host.step();await Promise.resolve()
    if(i===50||i===100)camera.next()
    camera.update(s,1/60,shot=>{
      assert.ok([...shot.pos,...shot.target,shot.fov].every(Number.isFinite))
      shots++
    },Vector3)
    held||=s.people.Nia.held==='ball'
    desk||=Math.hypot(s.people.Leo.x-place.x,s.people.Leo.z-place.z)<.15
  }
  assert.ok(held,'Nia never picked up the ball')
  assert.ok(desk,'Leo did not reach the computer')
  assert.ok(shots>100)
})
