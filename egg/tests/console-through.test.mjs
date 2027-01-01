import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, owner, tick} from '../web/engine.js'
import {connections} from '../web/world/console-link.js'
import {contactPoint} from '../web/world/console-contact.js'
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

function run(s, resident, observe = () => {}) {
  const actor = s.people[resident]
  const before = s.minds[resident].practice.length
  let steps = 0
  for (let i = 0; i < 1200 && (actor.action || actor.queue.length); i++) {
    const {x, z} = actor
    tick(s, 1 / 30)
    observe()
    const moved = Math.hypot(x - actor.x, z - actor.z)
    assert.ok(moved < .13, 'continuous walking displacement')
    if (moved > .001) steps++
  }
  assert.equal(actor.action, null, actor.touch)
  assert.equal(actor.queue.length, 0)
  return {steps, results: s.minds[resident].practice.slice(before).map(({op, ok}) => [op, ok])}
}

test('Leo walks a single power lead between supply and console and releases it', t => {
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

  const link = consoleLink(s, name)
  const first = {deviceId: devices.supply, port: '1'}
  const second = {deviceId: devices.console, port: 'power'}
  const anchor = contactPoint(s, link, event)
  let previousDistance = 0
  let lost = null
  assert.equal(approachConsole(s, who, name, {...event, ...second, end: 1}), true)
  const carried = run(s, who, () => {
    const actor = s.people[who]
    const palm = actor.hand
    const distance = Math.hypot(palm.x-anchor.x, palm.y-anchor.y, palm.z-anchor.z)
    if (!lost && !connections(link, devices.powerLead1)[0]) {
      lost = {op: actor.action?.op, previousDistance, distance, x: actor.x, z: actor.z, cableOwner: owner(s, devices.powerLead1)}
    }
    previousDistance = distance
  })
  assert.equal(lost, null, 'First endpoint detached during transit: ' + JSON.stringify(lost))
  t.diagnostic('Second approach: ' + JSON.stringify(carried) + ', endpoints: ' + JSON.stringify(connections(link, devices.powerLead1)))
  assert.deepEqual(carried.results, [['go', true], ['go', true], ['console-contact', true]], s.people[who].touch)
  assert.deepEqual(connections(link, devices.powerLead1), [first, second])
  enqueue(s, who, [{op: 'drop', hand: 'right'}])
  assert.deepEqual(run(s, who).results, [['drop', true]], s.people[who].touch)
  assert.equal(owner(s, devices.powerLead1), null)
  for (let i = 0; i < 60; i++) {
    tick(s, 1 / 30)
    assert.deepEqual(connections(link, devices.powerLead1), [first, second])
  }
})
