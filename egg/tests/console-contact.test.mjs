import test from 'node:test'
import assert from 'node:assert/strict'
import {contact, contactPoint, contactTarget, reconcile} from '../web/world/console-contact.js'
import {connections, createConsoleLink, setPower, status, frame} from '../web/world/console-link.js'

const ids = {
  supply: 'outlet', console: 'console', tv: 'tv', controller: 'controller',
  powerLead1: 'power-a', powerLead2: 'power-b', controllerCable: 'usb', videoCable: 'video'
}
const item = (x, z, half) => ({x, y: .95, z, half})
const socket = (op, cableId, end, deviceId, port, hand = 'right') => ({op, cableId, end, deviceId, port, hand})
const pad = (key, down, hand = 'right') => ({op: 'button', deviceId: ids.controller, key, down, hand})
const power = (deviceId, on = true) => ({op: 'power', deviceId, on})

function setup() {
  const link = createConsoleLink(ids)
  const s = {
    practiceRoom: true,
    people: {Leo: {x: 0, y: 0, z: 0, crouch: 0}},
    items: {
      [ids.supply]: item(-.5, -.55, [.15, .07, .08]),
      [ids.console]: item(0, -.55, [.17, .055, .11]),
      [ids.tv]: item(.54, -.52, [.265, .19, .09]),
      [ids.controller]: item(0, .2, [.098, .028, .052]),
      ...Object.fromEntries(['powerLead1', 'powerLead2', 'controllerCable', 'videoCable'].map((role, i) =>
        [ids[role], item(-1.2, i * .09, [.03, .025, .02])]))
    }
  }
  return {s, link, leo: s.people.Leo}
}

function reach({s, link, leo}, event) {
  const palm = event.hand === 'left' ? 'left' : 'hand'
  const grip = palm === 'left' ? 'heldLeft' : 'held'
  leo[palm] = contactTarget(s, link, event)
  assert.ok(leo[palm], 'the socket or control exists')
  if (leo[grip]) Object.assign(s.items[leo[grip]], leo[palm])
}

function touch(rig, event) {
  reach(rig, event)
  return contact(rig.s, rig.link, 'Leo', event)
}

function wire(rig, cable, first, firstPort, second, secondPort) {
  rig.leo.held = cable
  assert.ok(touch(rig, socket('plug', cable, 0, first, firstPort)))
  assert.ok(touch(rig, socket('plug', cable, 1, second, secondPort)))
  rig.leo.held = null
}

test('plug and removal require the correct existing grip, exact endpoint and reachable world port', () => {
  const rig = setup()
  const {s, link, leo} = rig
  const lead = ids.powerLead1, event = socket('plug', lead, 0, ids.console, 'power', 'left')

  leo.belt = lead
  assert.equal(touch(rig, event), false)
  leo.belt = null
  leo.held = lead
  assert.equal(touch(rig, event), false)
  leo.held = null
  leo.heldLeft = lead
  leo.left.y += .24
  assert.equal(contact(s, link, 'Leo', event), false)
  assert.equal(touch(rig, {...event, port: 'pad'}), false)
  assert.equal(touch(rig, event), true)
  assert.deepEqual(connections(link, lead), [{deviceId: ids.console, port: 'power'}, null])

  assert.equal(touch(rig, {...event, op: 'unplug', deviceId: ids.tv}), false)
  leo.heldLeft = null
  assert.equal(touch(rig, {...event, op: 'unplug'}), false)
  leo.heldLeft = lead
  s.items[lead].hidden = true
  assert.equal(touch(rig, {...event, op: 'unplug'}), false)
  s.items[lead].hidden = false
  assert.equal(touch(rig, {...event, op: 'unplug'}), true)
  assert.deepEqual(connections(link, lead), [null, null])
})

test('socket reach follows live translation and yaw and refuses a blocked approach', () => {
  const rig = setup()
  const {s, link, leo} = rig
  const event = socket('plug', ids.powerLead1, 0, ids.console, 'power')
  leo.held = ids.powerLead1
  reach(rig, event)
  const before = contactPoint(s, link, event)
  const device = s.items[ids.console]
  device.x += .21
  device.yaw = -Math.PI / 2
  s.things = [{id: ids.console, yaw: Math.PI / 2}]
  const after = contactPoint(s, link, event)
  assert.ok(after.x > before.x + .43)
  assert.ok(Math.abs(after.z - (-.55 - .68 * .17)) < 1e-12)
  assert.equal(contact(s, link, 'Leo', event), false)

  const aim = contactTarget(s, link, event)
  s.items.blocker = {x: (aim.x + after.x) / 2, y: aim.y, z: aim.z, half: [.01, .01, .01]}
  assert.equal(touch(rig, event), false)
  delete s.items.blocker
  assert.equal(touch(rig, event), true)
})

test('the loose end cannot stretch to a remote port and pulling a held lead frees its anchor', () => {
  const rig = setup()
  const {s, link, leo} = rig
  const lead = ids.videoCable
  leo.held = lead
  assert.ok(touch(rig, socket('plug', lead, 0, ids.tv, 'video')))
  s.items[ids.console].x = -2.2
  leo.x = -2
  assert.equal(touch(rig, socket('plug', lead, 1, ids.console, 'video')), false)
  assert.deepEqual(connections(link, lead), [{deviceId: ids.tv, port: 'video'}, null])
  reconcile(s, link)
  assert.deepEqual(connections(link, lead), [null, null])
})

test('moving a connected device breaks both the signal path and the displaced endpoint', () => {
  const rig = setup()
  const {s, link} = rig
  wire(rig, ids.powerLead1, ids.supply, '1', ids.console, 'power')
  wire(rig, ids.powerLead2, ids.tv, 'power', ids.supply, '2')
  wire(rig, ids.videoCable, ids.tv, 'video', ids.console, 'video')
  setPower(link, ids.supply, true)
  assert.ok(touch(rig, power(ids.console)))
  assert.ok(touch(rig, power(ids.tv)))
  reconcile(s, link)
  assert.equal(frame(link, ids.tv).mode, 'play')
  s.items[ids.tv].x = 2.7
  reconcile(s, link)
  assert.equal(frame(link, ids.tv).mode, 'off')
  assert.deepEqual(connections(link, ids.videoCable), [null, {deviceId: ids.console, port: 'video'}])
  delete s.items[ids.console]
  reconcile(s, link)
  assert.deepEqual(connections(link, ids.videoCable), [null, null])
  assert.deepEqual(connections(link, ids.powerLead1), [{deviceId: ids.supply, port: '1'}, null])
})

test('physical switches establish the TV frame and distinct resting hands share button edges', () => {
  const rig = setup()
  const {s, link, leo} = rig
  wire(rig, ids.powerLead1, ids.console, 'power', ids.supply, '2')
  wire(rig, ids.powerLead2, ids.supply, '1', ids.tv, 'power')
  wire(rig, ids.controllerCable, ids.controller, 'out', ids.console, 'pad')
  wire(rig, ids.videoCable, ids.tv, 'video', ids.console, 'video')
  setPower(link, ids.supply, true)
  assert.equal(contact(s, link, 'Leo', power(ids.console)), false)
  assert.ok(touch(rig, power(ids.console)))
  assert.ok(touch(rig, power(ids.tv)))
  assert.deepEqual(status(link), {console: true, tv: true, controller: true, video: true})

  assert.equal(contact(s, link, 'Leo', pad('right', true)), false)
  assert.ok(touch(rig, pad('right', true)))
  assert.ok(touch(rig, pad('right', true, 'left')))
  assert.equal(frame(link, ids.tv).rows[4], '.@.#*')
  leo.hand = {x: .7, y: .9, z: .2}
  reconcile(s, link)
  assert.ok(touch(rig, pad('right', true)))
  assert.equal(frame(link, ids.tv).rows[4], '.@.#*')
  leo.hand = leo.left = {x: .7, y: .9, z: .2}
  reconcile(s, link)
  assert.ok(touch(rig, pad('right', true)))
  assert.equal(frame(link, ids.tv).rows[4], '..@#*')
  assert.equal(contact(s, link, 'Leo', pad('left', false)), false)
  assert.equal(contact(s, link, 'Leo', pad('right', false)), true)

  const input = {op: 'input', deviceId: ids.tv, input: 'other'}
  assert.equal(contact(s, link, 'Leo', input), false)
  assert.ok(touch(rig, input))
  assert.equal(frame(link, ids.tv).mode, 'no-signal')
  assert.ok(touch(rig, {...input, input: 'video'}))
  assert.equal(frame(link, ids.tv).mode, 'play')
})
