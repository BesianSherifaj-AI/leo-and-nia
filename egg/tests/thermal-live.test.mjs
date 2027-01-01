import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick} from '../web/engine.js'
import {create,read} from '../web/world/heat.js'

test('one second of simulation heats an insulated body one degree even across reload',()=>{
  const s=createWorld()
  s.thermal=create({bodies:[{id:'plate',heatCapacityJK:100,tempC:20}],sources:[{id:'plate',powerW:100}]})
  tick(s,.5)
  const copy=upgrade(JSON.parse(JSON.stringify(s)))
  for(const w of [s,copy]){
    tick(w,.5)
    assert.ok(Math.abs(read(w.thermal,'plate').tempC-21)<1e-8)
  }
})
