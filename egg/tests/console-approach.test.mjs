import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, owner, tick} from '../web/engine.js'
import {connections} from '../web/world/console-link.js'
import {put} from '../web/grid.js'
import {spawnThing} from '../web/kits.js'
import {approachConsole} from '../web/world/console-approach.js'
import {consoleLink, installConsoleRig} from '../web/world/console-world.js'

const name = 'den'
const who = 'Leo'
const height = .78
const layout = {
  supply: [2.76, 1.22, [.15, .07, .078]],
  console: [3.16, 1.05, [.17, .055, .19]],
  tv: [3.77, 1.05, [.265, .19, .19]],
  controller: [3.43, 1.47, [.098, .028, .052]],
  powerLead1: [2.84, .68, [.03, .025, .02]],
  powerLead2: [3.19, .68, [.03, .025, .02]],
  controllerCable: [3.54, .68, [.03, .025, .02]],
  videoCable: [3.89, .68, [.03, .025, .02]]
}

function fixture() {
  const s = createWorld()
  for (const [i, id] of ['apple', 'orange', 'block'].entries()) Object.assign(s.items[id], {x: -3.6 + i * .45, y: .65, z: -1.5})
  const supply = {v: 2, name: '6 V supply', size: 'hand', parts: [
    {kind: 'battery', id: 'cell', at: [-.055, 0, 0]},
    {kind: 'voltmeter', id: 'output', at: [.05, 0, 0]}
  ], links: [{a: 'cell.plus', b: 'output.plus'}, {a: 'cell.minus', b: 'output.minus'}]}
  const tv = {v: 2, name: 'Television', size: 'table', parts: [
    {kind: 'screen', id: 'screen', at: [0, .03, .08], size: [.39, .29, .02], rot: [0, 180, 0]}
  ], links: []}
  for (const role of ['tv', 'console']) {
    const [x, z, [width, , depth]] = layout[role]
    const stand = spawnThing(s, {name: `${role} stand`, size: 'table', parts: [{shape: 'box', size: [width * 2 / .062, .08 / .062, depth * 2 / .062]}]}, {x, y: height, z})
    Object.assign(s.items[stand.id], {y: height + .04, half: [width, .04, depth], kg: 2})
  }
  const devices = Object.fromEntries(Object.entries(layout).map(([role, [x, z, half]]) => {
    const design = {supply, tv}[role] ?? {name: role, parts: [{shape: 'box', size: [6, 2, 4]}]}
    const yaw = role === 'controller' ? Math.PI : 0
    const {id} = spawnThing(s, design, {x, y: height, z}, yaw)
    Object.assign(s.items[id], {y: height + half[1] + (role === 'tv' || role === 'console' ? .08 : 0), half, yaw, kg: .25})
    return [role, id]
  }))
  const config = {devices, sourcePart: 'output', screenPart: 'screen'}
  assert.ok(installConsoleRig(s, name, config))
  return {s, devices, event: {op: 'power', deviceId: devices.console, on: true}}
}

function walk(s, event, resident = who, minimum = 4) {
  const actor = s.people[resident]
  const device = s.items[event.deviceId]
  assert.ok(Math.hypot(actor.x - device.x, actor.z - device.z) > minimum)
  assert.equal(approachConsole(s, resident, name, event), true)
  assert.deepEqual(actor.queue.map(a => a.op), ['go', 'go', 'console-contact'])
  assert.ok(actor.queue.slice(0, -1).every(a => a.how === 'walk'))
  return run(s, resident)
}

function run(s, resident) {
  const actor = s.people[resident]
  const before = s.minds[resident].practice.length
  let steps = 0
  for (let i = 0; i < 1200 && (actor.action || actor.queue.length); i++) {
    const {x, z} = actor
    tick(s, 1 / 30)
    const moved = Math.hypot(x - actor.x, z - actor.z)
    assert.ok(moved < .13, 'continuous walking displacement')
    if (moved > .001) steps++
  }
  assert.equal(actor.action, null, actor.touch)
  assert.equal(actor.queue.length, 0)
  return {steps, results: s.minds[resident].practice.slice(before).map(({op, ok}) => [op, ok])}
}

test('Leo walks from spawn to the console and presses its power switch', () => {
  const {s, event} = fixture()
  const {steps, results} = walk(s, event)
  assert.ok(steps > 25, s.people[who].touch)
  assert.deepEqual(results, [['go', true], ['go', true], ['console-contact', true]], s.people[who].touch)
  assert.equal(consoleLink(s, name).kit.console, true)
})

test('a solid enclosure blocks the walk and cancels contact', () => {
  const {s, event} = fixture()
  for (let x = -5; x <= -1; x++) for (let z = -2; z <= 2; z++) {
    if (x !== -5 && x !== -1 && z !== -2 && z !== 2) continue
    for (let y = 0; y < 4; y++) put(s, x, y, z, ['stone'])
  }
  const {results} = walk(s, event)
  assert.deepEqual(results, [['go', false]], s.people[who].touch)
  assert.match(s.people[who].touch, /Blocked by blocks/i)
  assert.equal(consoleLink(s, name).kit.console, false)
})

test('Nia walks from spawn and presses the controller with her right hand', () => {
  const {s, devices} = fixture()
  const event = {op: 'button', deviceId: devices.controller, key: 'right', down: true}
  const {steps, results} = walk(s, event, 'Nia', 2)
  assert.ok(steps > 25, s.people.Nia.touch)
  assert.deepEqual(results, [['go', true], ['go', true], ['console-contact', true]], s.people.Nia.touch)
  assert.deepEqual(consoleLink(s, name).contacts, [{who: 'Nia', side: 'right', key: 'right'}])
})

test('Leo takes a power lead, carries it to the supply, and plugs it in', () => {
  const {s, devices} = fixture()
  const cable = s.items[devices.powerLead1]
  const x = cable.x + .19
  enqueue(s, who, [
    {op: 'go', how: 'walk', to: {x, z: cable.z - 1.15}, near: .10},
    {op: 'go', how: 'walk', to: {x, z: cable.z - .42, yaw: Math.PI}, near: .012},
    {op: 'take', target: devices.powerLead1, hand: 'right'}
  ])
  const pickup = run(s, who)
  assert.deepEqual(pickup.results, [['go', true], ['go', true], ['take', true]], s.people[who].touch)
  assert.equal(owner(s, devices.powerLead1), who)
  const event = {op: 'plug', deviceId: devices.supply, cableId: devices.powerLead1, end: 0, port: '1'}
  const {steps, results} = walk(s, event, who, .9)
  assert.ok(steps > 25, s.people[who].touch)
  assert.deepEqual(results, [['go', true], ['go', true], ['console-contact', true]], s.people[who].touch)
  assert.equal(owner(s, devices.powerLead1), who)
  assert.deepEqual(connections(consoleLink(s, name), devices.powerLead1), [{deviceId: devices.supply, port: '1'}, null])
})
