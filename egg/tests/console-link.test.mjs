import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createConsoleLink, connections, plug, unplug, setPower, setTVInput, status, button, frame
} from '../web/world/console-link.js'

const devices = {
  supply: 'wall-outlet',
  console: 'den-console',
  tv: 'den-tv',
  controller: 'den-pad',
  controllerCable: 'usb-lead',
  videoCable: 'video-lead',
  powerLead1: 'first-mains-lead',
  powerLead2: 'second-mains-lead'
}

const wiring = [
  [devices.powerLead1, devices.console, 'power', devices.supply, '2'],
  [devices.powerLead2, devices.supply, '1', devices.tv, 'power'],
  [devices.controllerCable, devices.controller, 'out', devices.console, 'pad'],
  [devices.videoCable, devices.tv, 'video', devices.console, 'video']
]

function rig() {
  const state = createConsoleLink(devices)
  for (const [cable, first, firstPort, second, secondPort] of wiring) {
    assert.ok(plug(state, cable, 0, first, firstPort))
    assert.ok(plug(state, cable, 1, second, secondPort))
  }
  for (const device of [devices.supply, devices.console, devices.tv]) {
    assert.ok(setPower(state, device, true))
  }
  return state
}

function tap(state, key, who = 'Nia') {
  const fired = button(state, devices.controller, who, key, true)
  button(state, devices.controller, who, key, false)
  return fired
}

test('a new rig owns distinct object bindings and starts with loose leads and the TV off', () => {
  const objectIds = {...devices}
  const state = createConsoleLink(objectIds)
  objectIds.tv = 'moved'
  assert.deepEqual(connections(state, devices.videoCable), [null, null])
  assert.deepEqual(status(state), {console: false, tv: false, controller: false, video: false})
  assert.deepEqual(frame(state, devices.tv), {mode: 'off', rows: []})
  assert.equal(frame(state, objectIds.tv), null)
  assert.equal(connections(state, devices.console), null)
  assert.equal(createConsoleLink(null), null)
  assert.equal(createConsoleLink({...devices, tv: devices.console}), null)
  assert.equal(createConsoleLink({...devices, videoCable: ''}), null)
  const {controller, ...incomplete} = devices
  assert.equal(createConsoleLink(incomplete), null)
})

test('physical ports report dangling and connected ends in end order', () => {
  const state = createConsoleLink(devices)
  const cable = devices.videoCable
  assert.ok(plug(state, cable, 1, devices.tv, 'video'))
  assert.deepEqual(connections(state, cable), [null, {deviceId: devices.tv, port: 'video'}])
  assert.ok(plug(state, cable, 0, devices.console, 'video'))
  const ends = connections(state, cable)
  assert.deepEqual(ends, [
    {deviceId: devices.console, port: 'video'},
    {deviceId: devices.tv, port: 'video'}
  ])
  ends[1].deviceId = 'unrelated-tv'
  assert.equal(connections(state, cable)[1].deviceId, devices.tv)
  assert.ok(unplug(state, cable, 1))
  assert.deepEqual(connections(state, cable), [{deviceId: devices.console, port: 'video'}, null])
})

test('incompatible devices, ports, lead ends and occupied connections leave the rig unchanged', () => {
  const state = createConsoleLink(devices)
  assert.ok(plug(state, devices.powerLead1, 0, devices.supply, '1'))
  const before = structuredClone(state)
  const invalidPlugs = [
    [devices.powerLead1, 1, devices.supply, '2'],
    [devices.powerLead1, 0, devices.console, 'power'],
    [devices.powerLead2, 0, devices.supply, '1'],
    [devices.controllerCable, 0, devices.tv, 'video'],
    [devices.videoCable, 2, devices.console, 'video'],
    [devices.videoCable, 0, devices.console, 'constructor'],
    [devices.videoCable, 0, 'different-console', 'video'],
    ['display', 0, devices.console, 'video']
  ]
  for (const args of invalidPlugs) assert.equal(plug(state, ...args), false)
  assert.equal(unplug(state, devices.powerLead1, 1), false)
  assert.equal(unplug(state, devices.powerLead1, -1), false)
  assert.equal(unplug(state, devices.controller, 0), false)
  assert.equal(setPower(state, devices.controller, true), false)
  assert.equal(setPower(state, devices.tv, 1), false)
  assert.equal(setTVInput(state, devices.console, 'other'), false)
  assert.equal(setTVInput(state, devices.tv, 'component'), false)
  assert.equal(button(state, 'different-pad', 'Nia', 'right', true), false)
  assert.equal(button(state, devices.controller, 'Nia', 'pause', true), false)
  assert.deepEqual(state, before)
})

test('the console and TV require power, and the TV only shows the selected video input', () => {
  const state = rig()
  assert.deepEqual(status(state), {console: true, tv: true, controller: true, video: true})
  assert.equal(frame(state, devices.tv).rows[4], '@..#*')
  assert.ok(setTVInput(state, devices.tv, 'other'))
  assert.deepEqual(frame(state, devices.tv), {mode: 'no-signal', rows: []})
  assert.ok(tap(state, 'right'))
  assert.ok(setTVInput(state, devices.tv, 'video'))
  assert.equal(frame(state, devices.tv).rows[4], '.@.#*')
  assert.ok(setPower(state, devices.tv, false))
  assert.deepEqual(frame(state, devices.tv), {mode: 'off', rows: []})
  assert.ok(setPower(state, devices.tv, true))
  assert.ok(setPower(state, devices.console, false))
  assert.deepEqual(frame(state, devices.tv), {mode: 'no-signal', rows: []})
  assert.equal(tap(state, 'right'), false)
  assert.ok(setPower(state, devices.console, true))
  assert.ok(setPower(state, devices.supply, false))
  assert.deepEqual(frame(state, devices.tv), {mode: 'off', rows: []})
  assert.equal(tap(state, 'right'), false)
  assert.ok(setPower(state, devices.supply, true))
  assert.equal(frame(state, devices.tv).rows[4], '.@.#*')
})

test('video and power lead removal and replug update the TV without losing play state', () => {
  const state = rig()
  assert.ok(tap(state, 'right'))
  const removals = [
    [devices.videoCable, 1, devices.console, 'video', 'no-signal'],
    [devices.powerLead1, 1, devices.supply, '2', 'no-signal'],
    [devices.powerLead2, 1, devices.tv, 'power', 'off']
  ]
  for (const [cable, end, device, port, mode] of removals) {
    assert.ok(unplug(state, cable, end))
    assert.deepEqual(frame(state, devices.tv), {mode, rows: []})
    assert.ok(plug(state, cable, end, device, port))
    assert.equal(frame(state, devices.tv).rows[4], '.@.#*')
  }
})

test('both residents share the physical button edge across controller disconnect and reconnect', () => {
  const state = rig()
  const press = (who, down) => button(state, devices.controller, who, 'right', down)
  assert.ok(press('Leo', true))
  assert.equal(press('Nia', true), false)
  assert.equal(press('Leo', false), false)
  assert.ok(unplug(state, devices.controllerCable, 0))
  assert.equal(status(state).controller, false)
  assert.equal(press('Leo', true), false)
  assert.ok(plug(state, devices.controllerCable, 0, devices.controller, 'out'))
  assert.equal(press('Leo', true), false)
  assert.equal(frame(state, devices.tv).rows[4], '.@.#*')
  press('Nia', false)
  press('Leo', false)
  assert.ok(tap(state, 'right', 'Nia'))
  assert.equal(frame(state, devices.tv).rows[4], '..@#*')
})

test('JSON reload preserves selected input, detached ends, game progress and held contacts', () => {
  const state = rig()
  assert.ok(button(state, devices.controller, 'Nia', 'right', true))
  assert.ok(setTVInput(state, devices.tv, 'other'))
  assert.ok(unplug(state, devices.videoCable, 1))
  const worldSim = {version: 1, consoleLinks: {den: state}}
  const loaded = JSON.parse(JSON.stringify(worldSim)).consoleLinks.den
  assert.deepEqual(loaded, state)
  assert.deepEqual(connections(loaded, devices.videoCable), [
    {deviceId: devices.tv, port: 'video'}, null
  ])
  assert.ok(plug(loaded, devices.videoCable, 1, devices.console, 'video'))
  assert.deepEqual(frame(loaded, devices.tv), {mode: 'no-signal', rows: []})
  assert.ok(setTVInput(loaded, devices.tv, 'video'))
  assert.equal(frame(loaded, devices.tv).rows[4], '.@.#*')
  assert.equal(button(loaded, devices.controller, 'Nia', 'right', true), false)
  button(loaded, devices.controller, 'Nia', 'right', false)
  assert.ok(tap(loaded, 'right'))
  assert.equal(frame(loaded, devices.tv).rows[4], '..@#*')
  assert.equal(status(state).video, false)
})
