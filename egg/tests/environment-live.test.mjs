import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {runDevices} from '../web/circuits.js'
import {controlPoint} from '../web/workshop.js'
import {senses} from '../web/senses.js'
import {environmentObservation} from '../web/world/environment-live.js'

const read = s => environmentObservation(s, 'Leo')
const copy = value => JSON.parse(JSON.stringify(value))

function setup() {
  const s = createWorld(), at = {x:1, y:1, z:1}
  const reader = spawnThing(s, {name:'Meter', parts:[{shape:'box',size:[1,1,1]}]}, at)
  const thing = spawnThing(s, {name:'Bench', v:2, parts:[
    {kind:'battery', id:'cell', at:[-.1,0,0]}, {kind:'bulb', id:'light', at:[.1,0,0]},
    {kind:'buzzer', id:'beep', at:[0,0,.1]}
  ], links:[
    {a:'cell.plus', b:'light.plus'}, {a:'cell.minus', b:'light.minus'},
    {a:'cell.plus', b:'beep.plus'}, {a:'cell.minus', b:'beep.minus'}
  ]}, at)
  const config = {version:1, readerItem:reader.id, lamp:{thing:thing.id,part:'light'},
    tone:{thing:thing.id,part:'beep',note:12,dbAt1m:70}}
  s.worldSim = {version:1, environmentMeter:config}
  s.people.Leo.held = reader.id
  s.minds.Leo.focus = 'body:rightHand'
  s.items[reader.id].x += 2
  return {s, reader, thing, config}
}

test('the focused meter reports only the named solved lamp and calibrated sounding tone', () => {
  const {s, reader, thing} = setup()
  assert.equal(read(s), '')
  runDevices(s,.1)
  const device = s.work.devices[thing.id], meter = s.items[reader.id]
  assert.equal(device.signals.beep.note, 12)
  assert.ok(device.signals.light.lumens>0)
  const distance = part => {
    const q = controlPoint(s,thing,part)
    return Math.hypot(meter.x-q.x, meter.y-q.y, meter.z-q.z)
  }
  const lx = Math.round(device.signals.light.lumens/(4*Math.PI*distance('light')**2))
  const db = Math.round(70-20*Math.log10(distance('beep')))
  const expected = ' Meter estimates lamp contribution '+lx+' lx, tone contribution '+db+' dB SPL.'
  const before = copy(s)
  assert.equal(read(s),expected)
  assert.deepEqual(copy(s),before)
  assert.equal(read(copy(s)),expected)
  const withMeter=senses(s,'Leo')
  assert.ok(withMeter.body.endsWith(expected))
  const {environmentMeter}=s.worldSim
  delete s.worldSim.environmentMeter
  const without=senses(s,'Leo')
  assert.deepEqual(withMeter,{...without,body:without.body+expected})
  s.worldSim.environmentMeter=environmentMeter
  s.minds.Leo.focus='body:leftHand'
  assert.equal(read(s),'')
  s.people.Leo.held=null;s.people.Leo.heldLeft=reader.id
  assert.equal(read(s),expected)
  meter.x+=2
  assert.notEqual(read(s),expected)
})

test('old saves, unread meters and unsupported or uncalibrated sources add no observation', () => {
  const {s, reader, thing, config}=setup()
  runDevices(s,.1)
  for(const mutate of [
    w=>{delete w.worldSim}, w=>{w.worldSim.version=2}, w=>{w.worldSim.environmentMeter.version=9},
    w=>{w.people.Leo.held=null}, w=>{w.items[reader.id].hidden=true}, w=>{w.minds.Leo.focus=null},
    w=>{w.items[thing.id].lost=true}, w=>{w.things.find(t=>t.id===thing.id).done=0},
    w=>{w.work.devices[thing.id].physics='stored'}
  ]){
    const other=copy(s);mutate(other);assert.equal(read(other),'')
  }
  s.people.Leo.asleep=true
  assert.doesNotMatch(senses(s,'Leo').body,/Meter estimates/)
  delete config.lamp
  for(const change of [w=>{delete w.worldSim.environmentMeter.tone.dbAt1m},
      w=>{w.worldSim.environmentMeter.tone.note=0}, w=>{w.work.devices[thing.id].signals.beep.powered=false},
      w=>{w.worldSim.environmentMeter.tone.part='light'}, w=>{w.worldSim.environmentMeter.tone.dbAt1m=250}]){
    const other=copy(s);change(other);assert.equal(read(other),'')
  }
})

test('the meter measures from the same point the workshop uses, turned or moving', () => {
  const {s, reader, thing} = setup()
  runDevices(s,.1)
  const meter = s.items[reader.id], {lumens} = s.work.devices[thing.id].signals.light
  const lux = () => {
    const q = controlPoint(s,thing,'light')
    return Math.round(lumens/(4*Math.PI*Math.hypot(meter.x-q.x, meter.y-q.y, meter.z-q.z)**2))
  }
  Object.assign(meter,{x:1.5,y:1,z:1})
  const seen = new Set()
  for (const yaw of [0,.7,Math.PI/2,Math.PI]) {
    thing.yaw = yaw
    assert.ok(read(s).includes('lamp contribution '+lux()+' lx'), 'yaw '+yaw)
    seen.add(lux())
  }
  assert.ok(seen.size>=3)
  Object.assign(s.work.devices[thing.id],{physics:'running',pose:{light:{x:2.2,y:1.1,z:1.3}}})
  assert.ok(read(s).includes('lamp contribution '+lux()+' lx'), 'solved pose')
})
