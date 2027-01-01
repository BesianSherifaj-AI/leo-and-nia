import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld, enqueue, snapPose, tick} from '../web/engine.js'
import {god} from '../web/god.js'
import {spawnThing} from '../web/kits.js'
import {publicView} from '../web/public-view.js'
import {worldSnapshot} from '../web/snapshot.js'
import {contactPoint, contactTarget} from '../web/world/console-contact.js'
import {connections, plug} from '../web/world/console-link.js'
import {installConsoleRig} from '../web/world/console-world.js'

const rig = 'den', who = 'Leo'
const layout = {
  supply: [2.76, 1.22, [.15, .07, .078]], console: [3.16, 1.05, [.17, .055, .19]],
  tv: [3.77, 1.05, [.265, .19, .19]], controller: [3.43, 1.47, [.098, .028, .052]],
  powerLead1: [2.84, .68, [.03, .025, .02]], powerLead2: [3.19, .68, [.03, .025, .02]],
  controllerCable: [3.54, .68, [.03, .025, .02]], videoCable: [3.89, .68, [.03, .025, .02]]
}

function room() {
  const s = createWorld()
  const designs = {
    supply: {v: 2, name: 'Supply', parts: [{id: 'output', kind: 'battery'}], links: []},
    tv: {v: 2, name: 'TV', parts: [{id: 'screen', kind: 'screen'}], links: []}
  }
  const devices = Object.fromEntries(Object.entries(layout).map(([role, [x, z, half]]) => {
    const design = designs[role] ?? {name: role, parts: [{shape: 'box', size: [6, 2, 4]}]}
    const {id} = spawnThing(s, design, {x, y: .78, z})
    Object.assign(s.items[id], {y: .78 + half[1], half, fixed: 600})
    return [role, id]
  }))
  const link = installConsoleRig(s, rig, {devices, sourcePart: 'output', screenPart: 'screen'})
  assert.ok(link)
  return {s, devices, link}
}

function atSocket(s, link, event) {
  const at = contactPoint(s, link, event), aim = contactTarget(s, link, event)
  const yaw = Math.atan2(at.x - aim.x, aim.z - at.z)
  Object.assign(s.people[who], {
    x: aim.x - Math.cos(yaw) * .19 - Math.sin(yaw) * .42,
    y: 0,
    z: aim.z - Math.sin(yaw) * .19 + Math.cos(yaw) * .42,
    yaw
  })
  snapPose(s, who)
}

function refuse(s, event, reason) {
  const witness = s.minds.Nia
  const prior = [witness.result, witness.practice.length, s.chat.length]
  enqueue(s, who, [{op: 'console-contact', rig, event}])
  for (let i = 0; i < 140 && (s.people[who].action || s.people[who].queue.length); i++) tick(s, 1 / 60)
  const receipt = s.minds[who].practice.at(-1)
  assert.equal(receipt?.op, 'console-contact')
  assert.equal(receipt.ok, false)
  assert.equal(receipt.result, reason)
  assert.equal(s.people[who].touch, reason)
  assert.deepEqual([witness.result, witness.practice.length, s.chat.length], prior)
  assert.ok(!(s.people.Nia.sense?.felt ?? []).some(row => row.text === reason))
  const snap = worldSnapshot(s, {gearFor: () => ({})})
  assert.ok(!JSON.stringify(publicView('A', {snap})).includes(reason))
}
const plugEvent = (d, port = '1') => ({op: 'plug', deviceId: d.supply, cableId: d.powerLead1, end: 0, port})

test('an unknown port and an occupied socket return distinct private motor receipts', () => {
  const wrong = room()
  god(wrong.s, {}).give(who, wrong.devices.powerLead1)
  refuse(wrong.s, plugEvent(wrong.devices, 'missing'), 'That port is not on the selected device.')
  assert.deepEqual(connections(wrong.link, wrong.devices.powerLead1), [null, null])

  const {s, devices, link} = room()
  const event = plugEvent(devices)
  assert.ok(plug(link, devices.powerLead2, 0, devices.supply, '1'))
  atSocket(s, link, event)
  god(s, {}).give(who, devices.powerLead1)
  refuse(s, event, 'That console port is already occupied.')
  assert.deepEqual(connections(link, devices.powerLead1), [null, null])
  assert.deepEqual(connections(link, devices.powerLead2), [{deviceId: devices.supply, port: '1'}, null])
})

test('the motor reports a short lead before attempting the second socket', () => {
  const {s, devices, link} = room()
  assert.ok(plug(link, devices.powerLead1, 0, devices.supply, '1'))
  s.items[devices.console].x += 2.8
  const event = {op: 'plug', deviceId: devices.console, port: 'power', cableId: devices.powerLead1, end: 1}
  atSocket(s, link, event)
  god(s, {}).give(who, devices.powerLead1)
  refuse(s, event, 'This lead is too short to reach that port.')
  assert.equal(connections(link, devices.powerLead1)[1], null)
})

test('a rig made unavailable after installation says what is wrong to the actor', () => {
  const {s, devices, link} = room()
  s.items[devices.tv].hidden = true
  const event = {op: 'power', deviceId: devices.console, on: true}
  refuse(s, event, 'The console rig is not ready. Check that its connected props are in place.')
  assert.equal(link.kit.console, false)
})

test('an object covering the port yields a private obstructed-hand receipt', () => {
  const {s, devices, link} = room()
  const event = plugEvent(devices)
  atSocket(s, link, event)
  god(s, {}).give(who, devices.powerLead1)
  const port = contactPoint(s, link, event), palm = contactTarget(s, link, event)
  const centre = Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, (port[axis] + palm[axis]) / 2]))
  Object.assign(s.items.block, centre, {half: [.03, .045, .015], fixed: 600})
  refuse(s, event, 'Something blocks my hand from reaching the console contact.')
  assert.deepEqual(connections(link, devices.powerLead1), [null, null])
})
