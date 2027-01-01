import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, tick, upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {button, connections, frame, plug, setPower, setTVInput} from '../web/world/console-link.js'
import {restoreConsoleLinks} from '../web/world/console-restore.js'
import {consoleDisplay, installConsoleRig, stepConsoleWorld} from '../web/world/console-world.js'

const roundTrip = value => JSON.parse(JSON.stringify(value))
const buttonContact = {who: 'Nia', side: 'right', key: 'right'}
const token = JSON.stringify([buttonContact.who, buttonContact.side])

function buildRig(world, name) {
  const supply = {v: 2, name: 'Supply', parts: [{kind: 'voltmeter', id: 'output'}], links: []}
  const tv = {v: 2, name: 'Television', parts: [{kind: 'screen', id: 'screen'}], links: []}
  const prop = {name: 'Prop', parts: [{shape: 'box', size: [2, 2, 2]}]}
  const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
  const devices = Object.fromEntries(roles.map((role, i) => {
    const {id} = spawnThing(world, {supply, tv}[role] ?? prop, {x: 2.5 + i * .15, y: .78, z: 1})
    return [role, id]
  }))
  const link = installConsoleRig(world, name, {devices, sourcePart: 'output', screenPart: 'screen'})
  assert.ok(link)
  return link
}

function load(saved) {
  const world = upgrade(roundTrip(saved))
  restoreConsoleLinks(world)
  return world
}

function wire(link) {
  const ids = link.devices
  for (const [role, a, aPort, b, bPort] of [
    ['powerLead1', 'supply', '1', 'console', 'power'],
    ['powerLead2', 'supply', '2', 'tv', 'power'],
    ['controllerCable', 'controller', 'out', 'console', 'pad'],
    ['videoCable', 'tv', 'video', 'console', 'video']
  ]) {
    assert.equal(plug(link, ids[role], 0, ids[a], aPort), true)
    assert.equal(plug(link, ids[role], 1, ids[b], bPort), true)
  }
  for (const role of ['supply', 'console', 'tv']) assert.equal(setPower(link, ids[role], true), true)
}

test('legacy and future world simulations keep their existing state', () => {
  const world = createWorld()
  assert.equal(load(world).worldSim, undefined)
  world.worldSim = {version: 1, water: {tanks: {tank: {litres: 2, capacityLitres: 3}}}}
  assert.deepEqual(load(world).worldSim, world.worldSim)
  world.worldSim = {version: 2, consoleLinks: ['future']}
  assert.deepEqual(load(world).worldSim, world.worldSim)
})

test('a valid installed console saves cabling, power, input, game and held buttons', () => {
  const world = createWorld()
  const link = buildRig(world, 'den')
  wire(link)
  assert.equal(button(link, link.devices.controller, token, 'right', true), true)
  assert.equal(button(link, link.devices.controller, token, 'light', false), false)
  link.contacts = [buttonContact]
  assert.equal(frame(link, link.devices.tv).rows[4], '.@.#*')
  assert.equal(setTVInput(link, link.devices.tv, 'other'), true)

  const restored = load(world)
  const savedLink = restored.worldSim.consoleLinks.den
  assert.deepEqual(savedLink, link)
  assert.equal(button(savedLink, link.devices.controller, token, 'right', true), false)
  assert.equal(savedLink.kit.game.x, 1)
  assert.equal(consoleDisplay(restored, link.devices.tv).part, 'screen')
  restoreConsoleLinks(restored)
  assert.deepEqual(restored.worldSim.consoleLinks.den, link)
})

test('invalid console collections and orphaned or conflicting bindings are pruned', () => {
  const world = createWorld()
  const good = buildRig(world, 'den')
  const orphan = buildRig(world, 'orphan')
  const badScreen = buildRig(world, 'badScreen')
  delete world.items[orphan.devices.controllerCable]
  badScreen.screenPart = 'vanished'
  Object.assign(world.worldSim.consoleLinks, {missing: null, conflict: good})
  Object.defineProperty(world.worldSim.consoleLinks, '__proto__', {value: good, enumerable: true})
  const loaded = load(world)
  assert.deepEqual(Object.keys(loaded.worldSim.consoleLinks), ['den'])
  assert.equal(consoleDisplay(loaded, orphan.devices.tv), null)
  assert.doesNotThrow(() => stepConsoleWorld(loaded))
  for (const bad of [null, false, 7, 'old console', [null]]) {
    world.worldSim.consoleLinks = bad
    assert.deepEqual(load(world).worldSim.consoleLinks, {})
  }
})

test('malformed cable pairs and contacts cannot break the first tick', () => {
  const world = createWorld()
  const link = buildRig(world, 'den')
  const ids = link.devices
  wire(link)
  link.kit.cables.display = {0: 'tv.video', 1: null}
  link.kit.cables.lead2 = ['supply.1', 'tv.power']
  link.kit.cables.controller[0] = ['pad.out']
  link.kit.cables.unknown = null
  link.kit.held = {right: 5, down: ['phantom']}
  link.kit.game = {x: 1, y: 1, lit: null}
  link.tvInput = {}
  link.contacts = [null, buttonContact, buttonContact, {...buttonContact, who: 'ghost'}, {...buttonContact, key: '__proto__'}]

  const restored = load(world)
  const savedLink = restored.worldSim.consoleLinks.den
  assert.deepEqual(connections(savedLink, ids.powerLead1), connections(link, ids.powerLead1))
  assert.deepEqual(connections(savedLink, ids.powerLead2), [null, {deviceId: ids.tv, port: 'power'}])
  assert.deepEqual(connections(savedLink, ids.controllerCable), [null, {deviceId: ids.console, port: 'pad'}])
  assert.deepEqual(connections(savedLink, ids.videoCable), [null, null])
  assert.deepEqual(savedLink.contacts, [buttonContact])
  assert.deepEqual(savedLink.kit.held, {right: [token], down: []})
  assert.deepEqual(savedLink.kit.game, {x: 0, y: 4, lit: []})
  assert.equal(savedLink.tvInput, 'video')
  assert.doesNotThrow(() => {
    tick(restored, 1 / 60)
    stepConsoleWorld(restored)
    consoleDisplay(restored, ids.tv)
  })
})


test('gamestate with impossible positions or fabricated lit beacons resets safely', () => {
  const world = createWorld()
  const link = buildRig(world, 'den')
  for (const game of [
    {x: 10, y: 4, lit: []},
    {x: 1, y: 1, lit: []},
    {x: 2, y: 4, lit: [0, 1, 2]}
  ]) {
    link.kit.game = game
    assert.deepEqual(load(world).worldSim.consoleLinks.den.kit.game, {x: 0, y: 4, lit: []})
  }
  link.kit.game = {x: 2, y: 2, lit: [12, 4]}
  assert.deepEqual(load(world).worldSim.consoleLinks.den.kit.game, link.kit.game)
})

test('temporarily unavailable props retain wiring and game through load and ticks', () => {
  const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
  for (const role of roles) for (const condition of ['hidden', 'lost', 'unfinished']) {
    const world = createWorld()
    const link = buildRig(world, 'den')
    wire(link)
    assert.equal(button(link, link.devices.controller, token, 'right', true), true)
    const id = link.devices[role]
    function change(s, paused) {
      const thing = s.things.find(t => t.id === id)
      if (condition === 'unfinished') thing.done = paused ? 0 : thing.parts.length
      else s.items[id][condition] = paused
    }
    change(world, true)
    const restored = load(world)
    const rig = restored.worldSim.consoleLinks.den
    assert.ok(rig, role)
    for (let i = 0; i < 3; i++) {
      assert.equal(rig.ready, false, role)
      assert.equal(frame(rig, rig.devices.tv).mode, 'off', role)
      assert.deepEqual(rig.kit.cables, link.kit.cables)
      assert.deepEqual(rig.kit.game, link.kit.game)
      tick(restored, 1 / 60)
    }
    change(restored, false)
    restored.work.devices[rig.devices.supply] = {signals: {output: {powered: true, plus: 6, minus: 0}}}
    stepConsoleWorld(restored)
    assert.equal(rig.ready, true, role)
    assert.equal(frame(rig, rig.devices.tv).rows[4], '.@.#*', role)
  }
})

test('malformed saved console contacts fail normally from the queue or mid-reach', () => {
  for (const active of [false, true]) for (const event of [undefined, {}, {op: 'button', down: false}]) {
    const world = createWorld()
    const link = buildRig(world, 'den')
    const p = world.people.Nia
    const action = {op: 'console-contact', rig: 'den', hand: 'invalid', target: link.devices.controller, event}
    if (active) p.action = {...action, t: .2, bend: 0, origin: {...p.hand}, consolePalm: {...p.hand}}
    else p.queue.push(action)
    const restored = load(world)
    tick(restored, 1 / 60)
    const result = restored.minds.Nia.practice.at(-1)
    assert.equal(result?.op, action.op)
    assert.equal(result.ok, false)
    assert.match(result.result, /invalid console contact/i)
  }
})
