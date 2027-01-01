import assert from 'node:assert/strict'
import test from 'node:test'
import {device, partSpec, runDevices} from '../web/circuits.js'
import {createWorld, upgrade} from '../web/engine.js'
import {checkForm} from '../web/forms.js'
import {B, put} from '../web/grid.js'
import {spawnThing} from '../web/kits.js'
import {apply, gear, init} from '../web/workshop.js'
import {setTankOpening} from '../web/world/tank-live.js'
import {liveAir} from '../web/world/air.js'
import {step as waterStep} from '../web/world/water.js'

const dt = 0.1
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`)
const field = {x: 15.25, y: 0.3, z: 19.25}

function world() {
  const s = createWorld()
  Object.assign(s.sky, {sync: false, weather: 'rain', hour: 12})
  return s
}

function design({fill = 0.5, tap = false, rot, localAt, size = 'medium'} = {}) {
  return {
    v: 2, name: 'Rain tank', size: 'table',
    parts: [
      {id: 'tank', kind: 'tank', size, at: localAt, rot, params: {fill}},
      ...(tap ? [{id: 'tap', kind: 'tap', at: [0.19, 0, 0]}] : [])
    ],
    links: tap ? [{a: 'tank.outlet', b: 'tap.inlet'}] : []
  }
}

function place(s, options, at, yaw) {
  const t = spawnThing(s, design(options), at, yaw)
  if (options.open !== undefined) assert.equal(setTankOpening(s, t.id, 'tank', options.open), true)
  return t
}

function expected(s, machine, litres, indoor = false, areaScale = 1) {
  const part = machine.parts[0], spec = partSpec(part)
  const {rainMmH, ...air} = liveAir(s)
  const areaM2 = spec.size[0] * spec.size[2] * s.work.devices[machine.id].tankOpenings.tank * areaScale
  return waterStep({litres, capacityLitres: spec.ratings.litres},
    {...air, rainMmH: indoor ? 0 : rainMmH, areaM2}, dt).tank.litres
}

const saved = (s, t) => s.work.devices[t.id].litres.tank
const worldResult = (s, t, duration = dt) => runDevices(s, duration).signals[t.id]

test('the Workshop builds a tank with a sized capacity and authored opening fraction', () => {
  const s = world()
  init(s)
  const command = text => apply(s, 'You', {rev: s.work.drafts.You?.rev ?? 0, ops: [{op: 'sheet', text}]})
  const built = command('new assembly Collector; add tank tank .02 0 0 size .2 .11 .15 fill .4; test; save; build')
  assert.ok(built.ok && built.job, built.text)
  const t = spawnThing(s, built.job.thing, field)
  const rated = partSpec(t.parts[0]).ratings
  for (const [thing, part, amount] of [
    [t.id, 'tank', 1.1], [t.id, 'tank', NaN], [t.id, 'tank', '0.5'], [t.id, 'tap', 1],
    ['missing', 'tank', 1], [t.id, '__proto__', 1], ['constructor', 'tank', 1]
  ]) assert.equal(setTankOpening(s, thing, part, amount), false)
  assert.equal(setTankOpening(s, t.id, 'tank', 0.5), true)
  assert.equal(Object.hasOwn(t.parts[0].params, 'open'), false)
  close(rated.litres, 0.8 * 2 * 1.5)
  const first = worldResult(s, t).tank
  close(first.litres, expected(s, t, 0.4 * rated.litres))
  assert.ok(first.litres > 0.4 * rated.litres)
  close(first.massKg, first.litres)
  close(gear(s, t.id).massKg, partSpec(t.parts[0]).kg + first.litres)
})

test('rain is applied after hose flow once per committed electrical sample', () => {
  const s = world(), t = place(s, {open: 1, tap: true}, field)
  assert.equal(worldResult(s, t, 0.04), undefined)
  assert.equal(s.work?.devices?.[t.id]?.litres, undefined)
  const first = worldResult(s, t, 0.06)
  const initLitres = partSpec(t.parts[0]).ratings.litres * 0.5
  assert.ok(first.tap.flowLps > 0)
  close(first.tank.litres, expected(s, t, initLitres - first.tap.flowLps * dt))
  const previous = saved(s, t)
  assert.strictEqual(worldResult(s, t, 0), first)
  assert.strictEqual(worldResult(s, t, 0.04), first)
  assert.equal(saved(s, t), previous)
  const second = worldResult(s, t, 0.06)
  close(second.tank.litres, expected(s, t, previous - second.tap.flowLps * dt))
  assert.equal(second.tank.litres, saved(s, t))

  const s2 = world(), t2 = place(s2, {open: 1, tap: true}, field)
  close(worldResult(s2, t2, 0.2).tank.litres, second.tank.litres)
})

test('rooms, overhead forms and low blocks shelter the opening at its actual position', () => {
  const s = world()
  const uncovered = place(s, {open: 1}, field)
  const room = place(s, {open: 1}, {x: 0, y: 0.5, z: 0})
  const underForm = place(s, {open: 1, localAt: [0.2, 0, 0]}, {x: 17.25, y: 0.3, z: 19.25}, Math.PI / 2)
  s.forms.push(checkForm({shape: 'box', x: 17.25, y: 1.25, z: 19.45, w: 0.2, h: 0.04, d: 0.2}))
  const underBlock = place(s, {open: 1}, {x: 19.25, y: 0.3, z: 19.25})
  put(s, Math.floor(19.25 / B), 2, Math.floor(19.25 / B), ['stone', 0])

  const {signals} = runDevices(s, dt)
  close(signals[uncovered.id].tank.litres, expected(s, uncovered, 0.4))
  assert.ok(saved(s, uncovered) > 0.4)
  for (const t of [room, underForm, underBlock]) {
    close(signals[t.id].tank.litres, expected(s, t, 0.4, true))
    assert.ok(saved(s, t) < 0.4, t.id)
  }
})

test('the opening uses projected area and a full tank stays within its rated volume', () => {
  const s = world()
  const tilted = place(s, {open: 1, rot: [60, 0, 0]}, field)
  const onSide = place(s, {open: 1, rot: [90, 0, 0]}, field)
  const full = place(s, {open: 1, fill: 1}, field)
  const {signals} = runDevices(s, dt)
  close(signals[tilted.id].tank.litres, expected(s, tilted, 0.4, false, 0.5))
  close(signals[onSide.id].tank.litres, 0.4)
  close(signals[full.id].tank.litres, partSpec(full.parts[0]).ratings.litres)
})

test('an empty tank takes liquid rain from the current weather but never snow', () => {
  const s = world(), t = place(s, {open: 1, fill: 0}, field)
  s.sky.weather = 'snow'
  assert.ok(liveAir(s).snowMmH > 0)
  close(worldResult(s, t).tank.litres, 0)
  s.sky.weather = 'rain'
  const rained = worldResult(s, t).tank.litres
  assert.ok(rained > 0)
  s.sky.weather = 'clear'
  const dried = worldResult(s, t).tank.litres
  assert.ok(dried < rained)
  close(dried, expected(s, t, rained))
})

test('a solved moving tank uses its current pose for sky exposure', () => {
  const s = world(), t = place(s, {open: 1}, field)
  const pose = {x: 0, y: 0.6, z: 0, qx: 0, qy: 0, qz: 0, qw: 1}
  device(s, t.id).pose = {tank: pose}
  const covered = worldResult(s, t).tank.litres
  close(covered, expected(s, t, 0.4, true))
  Object.assign(pose, field)
  const outdoors = worldResult(s, t).tank.litres
  assert.ok(outdoors > covered)
  close(outdoors, expected(s, t, covered))
})

test('legacy closed tanks keep committed litres and an open tank resumes from one saved balance', () => {
  const s = world()
  const open = place(s, {open: 0.25}, field)
  const old = place(s, {tap: true}, field)
  const closed = place(s, {open: 0}, field)
  const first = runDevices(s, dt).signals
  close(first[old.id].tank.litres, 0.4 - dt * first[old.id].tap.flowLps)
  close(first[closed.id].tank.litres, 0.4)
  const openLitres = saved(s, open), oldLitres = saved(s, old)
  const reloaded = upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(Object.hasOwn(reloaded.things.find(t => t.id === open.id).parts[0].params, 'open'), false)
  assert.equal(reloaded.work.devices[open.id].tankOpenings.tank, 0.25)
  assert.equal(Object.hasOwn(reloaded.things.find(t => t.id === old.id).parts[0].params, 'open'), false)
  assert.equal(saved(reloaded, open), openLitres)
  assert.equal(saved(reloaded, old), oldLitres)
  const loadedSignals = runDevices(reloaded, dt).signals
  close(loadedSignals[open.id].tank.litres, expected(reloaded, open, openLitres))
  close(loadedSignals[old.id].tank.litres, oldLitres - dt * loadedSignals[old.id].tap.flowLps)
  close(loadedSignals[closed.id].tank.litres, 0.4)
  assert.deepEqual(reloaded.work.devices[open.id].litres, {tank: loadedSignals[open.id].tank.litres})
})

test('closing a tank and malformed saved openings leave the committed water alone', () => {
  const s = world(), t = place(s, {open: 1}, field)
  const wet = worldResult(s, t).tank.litres
  assert.ok(wet > 0.4)
  assert.equal(setTankOpening(s, t.id, 'tank', 0), true)
  const d = s.work.devices[t.id]
  assert.equal(Object.hasOwn(d.tankOpenings, 'tank'), false)
  for (const config of [d.tankOpenings, null, [], {tank: '1'}, {tank: 2}, {tank: -1}, {other: 1}]) {
    d.tankOpenings = config
    assert.equal(worldResult(s, t).tank.litres, wet)
  }
})
