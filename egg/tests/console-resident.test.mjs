import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, owner, tick} from '../web/engine.js'
import {put} from '../web/grid.js'
import {spawnThing} from '../web/kits.js'
import {connections} from '../web/world/console-link.js'
import {residentConsoleEvent, useResidentConsole} from '../web/world/console-resident.js'
import {installConsoleRig, consoleLink} from '../web/world/console-world.js'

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

test('the resident adapter queues ordinary walking and only powers the console at physical contact', () => {
  const {s, event} = fixture()
  const link = consoleLink(s, name)
  const at = s.items[event.deviceId]
  assert.ok(Math.hypot(s.people.Leo.x - at.x, s.people.Leo.z - at.z) > 4)
  const original = JSON.stringify(s)
  assert.deepEqual(residentConsoleEvent(s, who, name, {...event, speed: 99, how: 'teleport'}),
    {...event, hand: 'right'})
  assert.equal(JSON.stringify(s), original)
  assert.ok(useResidentConsole(s, who, name, event))
  assert.equal(link.kit.console, false)
  assert.deepEqual(s.people.Leo.queue.map(a => a.op), ['go', 'go', 'console-contact'])
  assert.ok(s.people.Leo.queue.slice(0, -1).every(a => a.how === 'walk'))
  const {steps, results} = run(s, who)
  assert.ok(steps > 25)
  assert.deepEqual(results, [['go', true], ['go', true], ['console-contact', true]], s.people.Leo.touch)
  assert.equal(link.kit.console, true)
})

test('wall obstruction produces the ordinary walking refusal and leaves power unchanged', () => {
  const {s, event} = fixture()
  for (let x = -5; x <= -1; x++) for (let z = -2; z <= 2; z++) {
    if (x !== -5 && x !== -1 && z !== -2 && z !== 2) continue
    for (let y = 0; y < 4; y++) put(s, x, y, z, ['stone'])
  }
  assert.ok(useResidentConsole(s, who, name, event))
  assert.deepEqual(run(s, who).results, [['go', false]], s.people.Leo.touch)
  assert.match(s.people.Leo.touch, /Blocked by blocks/i)
  assert.equal(consoleLink(s, name).kit.console, false)
})

test('an installed cable must be held in the selected hand and goes only into a matching free socket', () => {
  const {s, devices} = fixture()
  const link = consoleLink(s, name)
  const cable = s.items[devices.powerLead1]
  const event = {op: 'plug', deviceId: devices.supply, cableId: devices.powerLead1, end: 0, port: '1'}
  assert.equal(useResidentConsole(s, who, name, event), false)
  const x = cable.x + .19
  enqueue(s, who, [
    {op: 'go', how: 'walk', to: {x, z: cable.z - 1.15}, near: .10},
    {op: 'go', how: 'walk', to: {x, z: cable.z - .42, yaw: Math.PI}, near: .012},
    {op: 'take', target: devices.powerLead1, hand: 'right'}
  ])
  assert.deepEqual(run(s, who).results, [['go', true], ['go', true], ['take', true]])
  assert.equal(owner(s, devices.powerLead1), who)

  const before = JSON.stringify(s)
  for (const [resident, step] of [
    [who, {...event, hand: 'left'}],
    ['Nia', event],
    [who, {...event, deviceId: devices.console, port: 'video'}],
    [who, {...event, port: 'missing'}],
    [who, {...event, cableId: 'apple'}],
    [who, {...event, end: 2}],
    [who, {...event, op: 'unplug'}]
  ]) assert.equal(useResidentConsole(s, resident, name, step), false)
  assert.equal(JSON.stringify(s), before)

  assert.ok(useResidentConsole(s, who, name, event))
  assert.deepEqual(connections(link, devices.powerLead1), [null, null])
  assert.deepEqual(run(s, who).results, [['go', true], ['go', true], ['console-contact', true]], s.people.Leo.touch)
  assert.deepEqual(connections(link, devices.powerLead1), [{deviceId: devices.supply, port: '1'}, null])
  assert.equal(useResidentConsole(s, who, name, {...event, port: '2'}), false)
  assert.equal(useResidentConsole(s, who, name, {...event, op: 'unplug', port: '2'}), false)
})

test('a controller release belongs to the original resident, hand and button', () => {
  const {s, devices} = fixture()
  const event = {op: 'button', deviceId: devices.controller, key: 'right', down: true}
  assert.ok(useResidentConsole(s, 'Nia', name, event))
  assert.deepEqual(run(s, 'Nia').results, [['go', true], ['go', true], ['console-contact', true]], s.people.Nia.touch)
  const link = consoleLink(s, name)
  assert.deepEqual(link.contacts, [{who: 'Nia', side: 'right', key: 'right'}])
  const release = {...event, down: false}
  assert.equal(useResidentConsole(s, 'Leo', name, release), false)
  assert.equal(useResidentConsole(s, 'Nia', name, {...release, hand: 'left'}), false)
  assert.equal(useResidentConsole(s, 'Nia', name, {...release, key: 'up'}), false)
  assert.ok(useResidentConsole(s, 'Nia', name, release))
  assert.deepEqual(s.people.Nia.queue.map(a => a.op), ['console-contact'])
  run(s, 'Nia')
  assert.deepEqual(link.contacts, [])
})

test('missing rigs, foreign devices, unavailable residents and malformed requests queue nothing', () => {
  const {s, devices, event} = fixture()
  const before = JSON.stringify(s)
  for (const [resident, rig, request] of [
    ['You', name, event], ['constructor', name, event], [who, 'constructor', event],
    [who, 'missing', event], [who, {toString: () => name}, event], [who, name, null],
    [who, name, []], [who, name, {...event, deviceId: 'apple'}],
    [who, name, {...event, deviceId: devices.supply}],
    [who, name, {...event, on: 'true'}], [who, name, {...event, hand: 'either'}],
    [who, name, {...event, op: 'input', input: 'video'}],
    [who, name, {op: 'button', deviceId: devices.controller, key: 'reset', down: true}]
  ]) assert.equal(useResidentConsole(s, resident, rig, request), false)
  assert.equal(JSON.stringify(s), before)

  s.people.Leo.away = true
  assert.equal(useResidentConsole(s, who, name, event), false)
  s.people.Leo.away = false
  s.items[devices.console].hidden = true
  assert.equal(useResidentConsole(s, who, name, event), false)
  s.items[devices.console].hidden = false
  consoleLink(s, name).ready = false
  assert.equal(useResidentConsole(s, who, name, event), false)
  assert.deepEqual(s.people.Leo.queue, [])
})

test('a valid device and a valid cable from a second installed rig cannot be used with the first rig', () => {
  const {s, devices, event} = fixture()
  const other = Object.fromEntries(Object.entries(devices).map(([role, id]) => {
    const source = s.things.find(t => t.id === id)
    const item = s.items[id]
    return [role, spawnThing(s, source, {x: item.x + 20, y: item.y, z: item.z}).id]
  }))
  assert.ok(installConsoleRig(s, 'other', {devices: other, sourcePart: 'output', screenPart: 'screen'}))
  const original = JSON.stringify(s)
  assert.equal(useResidentConsole(s, who, name, {...event, deviceId: other.console}), false)
  assert.equal(useResidentConsole(s, who, 'other', event), false)
  assert.equal(useResidentConsole(s, who, name,
    {op: 'plug', deviceId: devices.supply, cableId: other.powerLead1, end: 0, port: '1'}), false)
  assert.equal(JSON.stringify(s), original)
})
