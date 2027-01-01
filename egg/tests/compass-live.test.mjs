import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {runDevices} from '../web/circuits.js'
import {ready, advance, dispose} from '../web/mechanics.js'
import {senses} from '../web/senses.js'
import {heldCompassDeg} from '../web/world/compass-live.js'
import {readCompassDeg} from '../web/world/compass-reading.js'

const reading = s => heldCompassDeg(s, 'Leo')
const shown = s => senses(s, 'Leo').body
const copy = s => JSON.parse(JSON.stringify(s))

test('legacy and future worlds leave ordinary sensory text unchanged', () => {
  const s = createWorld(), body = shown(s)
  for (const state of [undefined, {}, {version: 1}, {version: 2, compass: {version: 1}}]) {
    s.worldSim = state
    assert.equal(reading(s), null)
    assert.equal(shown(s), body)
  }
})

test('the held instrument reads the solved current at the rotated magnet part, including after save/load', async () => {
  const s = createWorld()
  const reader = spawnThing(s, {name: 'Compass', parts: [{shape: 'box', size: [1,1,1]}]}, {x:18.12,y:2,z:18})
  const source = spawnThing(s, {name: 'Coil', v:2, parts:[
    {id:'cell', kind:'battery', at:[-.09,0,0]}, {id:'coil', kind:'magnet', at:[.03,0,0], rot:[0,90,0]}
  ], links:[{a:'cell.plus',b:'coil.plus'}, {a:'coil.minus',b:'cell.minus'}]}, {x:18,y:2,z:18})
  s.people.Leo.heldLeft = reader.id
  s.worldSim = {version:1, compass:{version:1, readerItem:reader.id, coils:[{
    thing:source.id, part:'coil', localNorthAxis:{x:0,y:0,z:1}, turns:100, areaM2:.002, minDistanceM:.02
  }]}}
  assert.equal(reading(s),null)
  const solved = runDevices(s,.1)
  await ready(s)
  try {
    advance(s,1/60,{},solved.drives)
    const device=s.work.devices[source.id], position=device.pose.coil, signal=device.signals.coil
    assert.equal(signal.amps,.6)
    const expected=readCompassDeg(s.items[reader.id],[{position, signal, calibration:{
      kind:'coil',northAxis:{x:1,y:0,z:0},turns:100,areaM2:.002,minDistanceM:.02
    }}])
    assert.ok(expected>1 && expected<90, String(expected))
    assert.ok(Math.abs(reading(s)-expected)<.001)
    const saved=copy(s)
    assert.match(shown(s),new RegExp('compass needle points '+Math.round(expected)+'°'))
    assert.doesNotMatch(senses(s,'Nia').body,/compass needle/)
    assert.equal(reading(saved),reading(s))
    assert.equal(shown(saved),shown(s))
    saved.items[reader.id].x+=10
    assert.ok(reading(saved)<.01)
    const before=copy(s)
    reading(s)
    assert.deepEqual(copy(s),before)
    for(const change of [
      w=>{w.people.Leo.heldLeft=null}, w=>{w.items[reader.id].lost=true},
      w=>{delete w.work.devices[source.id].signals.coil.amps},
      w=>{delete w.work.devices[source.id].pose.coil}, w=>{w.work.devices[source.id].physics='error'},
      w=>{w.worldSim.compass.coils=[]}, w=>{w.worldSim.compass.coils[0].turns=0},
      w=>{w.worldSim.compass.coils[0].part='missing'}, w=>{w.worldSim.compass.coils.push(w.worldSim.compass.coils[0])}
    ]){
      const other=copy(s);change(other)
      assert.equal(reading(other),null)
      assert.doesNotMatch(shown(other),/compass needle/)
    }
    s.people.Leo.asleep=true
    assert.doesNotMatch(shown(s),/compass needle/)
  } finally {dispose(s)}
})
