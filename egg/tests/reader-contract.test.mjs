import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {partSpec, runDevices, setControl} from '../web/circuits.js'
import {spawnThing} from '../web/kits.js'
import {controlReading} from '../web/makerInput.js'
import {advance, dispose, ready} from '../web/mechanics.js'
import {senses} from '../web/senses.js'
import {gear} from '../web/workshop.js'
import {liveAir} from '../web/world/air.js'
import {heldCompassDeg} from '../web/world/compass-live.js'
import {readEnergy} from '../web/world/energy-live.js'
import {setTankOpening} from '../web/world/tank-live.js'
import {step as waterStep} from '../web/world/water.js'

// What a measured value reaches today. senses().body is the host's view of a resident
// (worker.js sends it to the screen); scene() is what the resident's own turn is given.
const dt = 0.1
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`)
const sentence = deg => `Your compass needle points ${Math.round(deg) % 360}° clockwise from north.`
const sample = s => advance(s, 1 / 60, {}, runDevices(s, dt).drives)

function world() {
  const s = createWorld()
  Object.assign(s.sky, {hour: 12, sync: false, weather: 'rain'})
  return s
}

function compassWorld() {
  const s = world()
  const coil = spawnThing(s, {
    name: 'Controlled coil', v: 2,
    parts: [
      {id: 'battery', kind: 'battery', at: [-.16, 0, 0]},
      {id: 'level', kind: 'slider', at: [-.06, 0, 0]},
      {id: 'coil', kind: 'magnet', at: [.06, 0, 0], rot: [0, 90, 0]}
    ],
    links: [
      ...['level', 'coil'].flatMap(id => ['plus', 'minus'].map(pin =>
        ({a: 'battery.' + pin, b: id + '.' + pin}))),
      {a: 'level.out', b: 'coil.in'}
    ]
  }, {x: 18, y: 2, z: 18})
  const reader = spawnThing(s, {name: 'Compass', parts: [{shape: 'box', size: [1, 1, 1]}]}, {x: 18.18, y: 2, z: 18})
  s.people.Leo.heldLeft = reader.id
  s.worldSim = {version: 1, compass: {version: 1, readerItem: reader.id, coils: [{
    thing: coil.id, part: 'coil', turns: 100, areaM2: .002, minDistanceM: .02, localNorthAxis: {x: 0, y: 0, z: 1}
  }]}}
  return {s, coil}
}

function tankWorld() {
  const s = world()
  const tank = spawnThing(s, {
    name: 'Collector', v: 2,
    parts: [{id: 'water', kind: 'tank', params: {fill: .5}}, {id: 'tap', kind: 'tap', at: [.15, 0, 0]}],
    links: [{a: 'water.outlet', b: 'tap.inlet'}]
  }, {x: 25, y: .5, z: 18})
  assert.ok(setTankOpening(s, tank.id, 'water', 1))
  return {s, tank}
}

test('the compass reading follows the committed coil current into the host view of the holder only', async () => {
  const {s, coil} = compassWorld()
  const look = () => {
    sample(s)
    const heading = heldCompassDeg(s, 'Leo')
    assert.ok(Number.isFinite(heading))
    assert.equal(senses(s, 'Leo').body.split(sentence(heading)).length, 2)
    assert.doesNotMatch(senses(s, 'Nia').body, /compass needle/)
    return {heading, amps: gear(s, coil.id).signals.coil.amps, loadJ: readEnergy(s.work.devices[coil.id]).loadJ}
  }
  await ready(s)
  try {
    const low = look()
    assert.ok(setControl(s, coil.id, 'level', 1).ok)
    const transition = look(), high = look()
    assert.equal(transition.amps, low.amps, 'a wired input uses the previous committed output')
    assert.ok(high.amps > low.amps * 20)
    assert.ok(high.heading > low.heading + 10, JSON.stringify({low, high}))
    assert.ok(high.loadJ - transition.loadJ > transition.loadJ - low.loadJ)
  } finally { dispose(s) }
})

test('an open tank shows hose flow and live weather as one volume in the Workshop view and the control receipt', async () => {
  const {s, tank} = tankWorld()
  const spec = partSpec(tank.parts[0]), start = spec.ratings.litres / 2
  let prior = start
  await ready(s)
  try {
    for (let i = 0; i < 3; i++) {
      sample(s)
      const {litres, inLps, flowLps, massKg} = gear(s, tank.id).signals.water
      assert.ok(flowLps > 0)
      const hose = prior + dt * (inLps - flowLps)
      const weather = waterStep({litres: hose, capacityLitres: spec.ratings.litres},
        {...liveAir(s), areaM2: spec.size[0] * spec.size[2]}, dt)
      assert.ok(weather.rainLitres > 0)
      assert.notEqual(litres, hose, 'the rain is part of the reading')
      close(litres, weather.tank.litres)
      assert.equal(litres, s.work.devices[tank.id].litres.water)
      assert.equal(massKg, litres)
      assert.ok(controlReading(s, tank.id).includes(`water tank holds ${+litres.toPrecision(2)} litres`))
      prior = litres
    }
    assert.ok(prior < start, 'the tap drains faster than the rain fills')
    assert.equal(s.worldSim?.water, undefined)
  } finally { dispose(s) }
})

test('repeated readings change nothing; the first one only creates the default body-sense record', async () => {
  for (const [{s, coil, tank}, read] of [
    [compassWorld(), (s, id) => [heldCompassDeg(s, 'Leo'), senses(s, 'Leo').body, gear(s, id)]],
    [tankWorld(), (s, id) => [controlReading(s, id), gear(s, id)]]
  ]) {
    await ready(s)
    try {
      sample(s)
      const id = (coil ?? tank).id, fresh = JSON.parse(JSON.stringify(s)), first = JSON.stringify(read(s, id))
      // The first body view creates the resident's default body-sense record; the readings add nothing else.
      const before = JSON.stringify(s), after = JSON.parse(before)
      if (coil) {
        assert.equal(fresh.people.Leo.sense, undefined)
        delete after.people.Leo.sense
      }
      assert.ok(JSON.stringify(after) === JSON.stringify(fresh), 'the first reading changed measured state')
      for (let i = 0; i < 3; i++) assert.equal(JSON.stringify(read(s, id)), first)
      assert.ok(JSON.stringify(s) === before, 'a repeated reading changed the state')
    } finally { dispose(s) }
  }
})

// Task 23 satisfies this; then remove the todo mark.
test("the holder's own turn has the compass sentence exactly once, and nobody else's has it",
  {todo: 'task 23: scene() does not carry a held reading yet'}, async () => {
    const {s} = compassWorld()
    await ready(s)
    try {
      sample(s)
      const turn = n => JSON.stringify(scene(s, n, attention(s, n)))
      assert.doesNotMatch(turn('Nia'), /compass needle/)
      assert.equal(turn('Leo').split(sentence(heldCompassDeg(s, 'Leo'))).length - 1, 1)
    } finally { dispose(s) }
  })
