import {test} from 'node:test'
import assert from 'node:assert/strict'
import {airTemperature} from '../web/clock.js'
import {advanceThermal} from '../web/world/thermal-step.js'
import {create,dtMax,step} from '../web/world/heat.js'

const body={id:'pot',heatCapacityJK:100,tempC:20}
const warm=()=>({thermal:create({bodies:[body],sources:[{id:'pot',powerW:100}]})})
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b)

test('legacy and empty worlds stay untouched',()=>{
  for(const s of [{},{thermal:create()}]){
    const original=structuredClone(s)
    advanceThermal(s,.1)
    assert.deepEqual(s,original)
  }
})
test('insulated heating survives serialization at the halfway point',()=>{
  const full=warm(),half=warm()
  advanceThermal(full,1)
  advanceThermal(half,.5)
  const resumed=JSON.parse(JSON.stringify(half))
  advanceThermal(resumed,.5)
  close(full.thermal.bodies[0].tempC,21)
  assert.deepEqual(resumed,full)
})
test('outdoor exchange follows the current weather and preserves link settings',()=>{
  const s={sky:{sync:false,weather:'clear',hour:12},place:{lat:45},
    thermal:create({bodies:[body],ambient:{tempC:120,conductanceWK:10}})}
  for(const weather of ['clear','snow']){
    s.sky.weather=weather
    const temp=s.thermal.bodies[0].tempC,air=airTemperature(s)
    advanceThermal(s,.25)
    close(s.thermal.bodies[0].tempC,air+(temp-air)*Math.exp(-.025))
    assert.equal(s.thermal.ambient.tempC,120)
  }
})
test('coupled bodies use bounded equal substeps without dropping time',()=>{
  const s=warm()
  s.thermal.bodies.push({...body,id:'plate',tempC:15})
  s.thermal.links.push({a:'pot',b:'plate',conductanceWK:10})
  let expected=s.thermal
  const dt=2.5*dtMax
  for(let i=0;i<3;i++)expected=step(expected,null,dt/3).state
  advanceThermal(s,dt)
  assert.deepEqual(s.thermal,expected)
})
test('zero duration and invalid durations leave the state intact',()=>{
  const s=warm(),original=s.thermal
  advanceThermal(s,0)
  for(const dt of [-1,NaN,Infinity])assert.throws(()=>advanceThermal(s,dt),RangeError)
  assert.equal(s.thermal,original)
})
test('bad saved temperatures, links, capacities and power leave the whole world unchanged',()=>{
  for(const fields of [
    {bodies:[null]}, {bodies:[{...body,tempC:null}]}, {bodies:[{...body,tempC:-274}]},
    {bodies:[{...body,heatCapacityJK:0}]}, {sources:[{id:'pot',powerW:NaN}]},
    {ambient:{conductanceWK:0,tempC:Infinity}}, {links:null},
    {links:[{a:'pot',b:'missing',conductanceWK:1}]},
    {bodies:[body,{...body,id:'lid'}],links:[{a:'pot',b:'lid',conductanceWK:1e14}]}
  ]){
    const s={...warm(),people:{Leo:{held:'pot'}}}
    Object.assign(s.thermal,fields)
    const before=structuredClone(s)
    assert.equal(advanceThermal(s,1/60),false)
    assert.deepEqual(s,before)
  }
})
test('late substep failure never commits a partially advanced thermal state',()=>{
  const s=warm()
  s.thermal.sources[0].powerW=-200000
  const original=structuredClone(s)
  assert.equal(advanceThermal(s,.2),false)
  assert.deepEqual(s,original)
})
