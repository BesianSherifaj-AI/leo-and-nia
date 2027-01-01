import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createWorld, enqueue, obstacleAt, owner, snapPose, tick, upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {solveHands} from '../web/hands.js'
import {connections, frame, status} from '../web/world/console-link.js'
import {contactTarget} from '../web/world/console-contact.js'
import {
  advanceConsoleAction, consoleDisplay, consoleHands, consoleLink, consoleWorldContact,
  installConsoleRig, observeConsoleAction, prepareConsoleAction, stepConsoleWorld
} from '../web/world/console-world.js'

const name = 'den'
const who = 'Leo'
const second = 'Nia'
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

export function createConsoleWorldFixture() {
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
  const wiring = [
    [devices.powerLead1, devices.supply, '1', devices.console, 'power'],
    [devices.powerLead2, devices.supply, '2', devices.tv, 'power'],
    [devices.controllerCable, devices.controller, 'out', devices.console, 'pad'],
    [devices.videoCable, devices.tv, 'video', devices.console, 'video']
  ]
  return {s, devices, config, wiring}
}

function stand(s, actor, point, front = true, hand = 'right', gap = .41) {
  const yaw = front ? 0 : Math.PI
  const side = hand === 'right' ? 1 : -1
  const p = s.people[actor]
  const x = point.x - Math.cos(yaw) * .19 * side
  const z = point.z + (front ? gap : -gap)
  assert.equal(obstacleAt(s, actor, x, z, 0, false, false, true), '', `${actor} stand at (${x}, ${z})`)
  Object.assign(p, {x, y: 0, z, yaw, crouch: 0})
  snapPose(s, actor)
}

function motor(s, op, target, hand = 'right') {
  enqueue(s, who, [{op, target, hand}])
  const p = s.people[who]
  for (let i = 0; i < 90 && (p.action || p.queue.length || p.lower); i++) tick(s, .05)
  assert.equal(p.action, null, p.touch)
  assert.equal(s.minds[who].practice.at(-1).ok, true, p.touch)
}

function takeCable(s, cable) {
  const point = s.items[cable]
  stand(s, who, point, false, 'right', Math.max(.41, point.z - .28))
  motor(s, 'take', cable)
  assert.equal(owner(s, cable), who)
}

function reach(s, event, actor = who, expected = true) {
  const link = consoleLink(s, name)
  const p = s.people[actor]
  const a = prepareConsoleAction(s, {rig: name, event})
  const target = contactTarget(s, link, a.event)
  assert.ok(target)
  const front = event.op === 'button' ? true : target.z > s.items[event.deviceId].z
  stand(s, actor, target, front, a.hand, front ? Math.max(.41, 1.82 - target.z) : Math.max(.41, target.z - .28))
  Object.assign(a, {t: 0, bend: p.crouch, origin: {...p[a.hand === 'left' ? 'left' : 'hand']}})
  const dt = 1 / 60
  let result
  const end = (ok, text) => { result = {ok, text} }
  const mix = (from, to, amount) => Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, from[axis] + (to[axis] - from[axis]) * amount]))
  function resolve() {
    a.t += dt
    p.action = a
    advanceConsoleAction(s, actor, p, a, dt, {mix, rest() {}}, end)
    const goals = p.goals
    p.goals = {...goals, ...consoleHands(p)}
    solveHands(s, actor, dt)
    p.goals = goals
    p.action = null
  }
  for (let i = 0; i < 110 && !result; i++) {
    // Use the Stage's before-attachment point for grips. An empty hand
    // can run the same hand solve directly without another idle solve.
    if (event.cableId) tick(s, dt, {resolve})
    else resolve()
    p.action = a
    if (!result) observeConsoleAction(s, actor, p, (_s, _who, ...outcome) => end(...outcome))
    p.action = null
  }
  const actual = p[a.hand === 'left' ? 'left' : 'hand']
  assert.equal(result?.ok, expected, `${JSON.stringify(event)} ${result?.text} ${JSON.stringify({target, actual, clipped: p.motor?.[a.hand]?.clipped})}`)
  if (!expected) assert.equal(result.text, 'The selected console contact could not be made.')
}

const plug = (cableId, end, deviceId, port, hand = 'right') => ({op: 'plug', cableId, end, deviceId, port, hand})
const power = (deviceId, on) => ({op: 'power', deviceId, on})
const input = (deviceId, source) => ({op: 'input', deviceId, input: source})
const button = (deviceId, key, down) => ({op: 'button', deviceId, key, down})

test('a placed rig follows solved hands, workshop power and the physical TV display across engine reload', () => {
  const {s, devices, config, wiring} = createConsoleWorldFixture()
  const link = consoleLink(s, name)
  const samples = []
  const sample = (label, world = s) => samples.push({label, tvId: devices.tv, link: structuredClone(consoleLink(world, name))})
  const off = {mode: 'off', rows: []}
  const noSignal = {mode: 'no-signal', rows: []}
  assert.deepEqual(frame(link, devices.tv), off)
  const dark = consoleDisplay(s, devices.tv)
  assert.equal(dark.part, 'screen')
  assert.equal(consoleDisplay(s, devices.console), null)
  sample('off')

  assert.equal(installConsoleRig(s, 'upstairs', config), null)
  assert.equal(installConsoleRig(s, '__proto__', config), null)
  assert.equal(consoleWorldContact(s, name, who, power(devices.supply, true)), false)
  assert.equal(consoleWorldContact(s, name, who, plug(devices.powerLead1, 0, devices.supply, '1')), false)
  assert.equal(consoleWorldContact(s, name, who, plug(devices.powerLead1, 0, devices.controller, 'out')), false)

  tick(s, .12)
  assert.equal(s.work.devices[devices.supply].signals.output.plus, 6)
  stepConsoleWorld(s)
  assert.equal(link.kit.supply, true)
  assert.deepEqual(frame(link, devices.tv), off)

  for (const [cable, first, firstPort, second, secondPort] of wiring) {
    takeCable(s, cable)
    if (cable === devices.powerLead1) {
      reach(s, plug(cable, 0, devices.controller, 'out'), who, false)
      assert.deepEqual(connections(link, cable), [null, null])
    }
    reach(s, plug(cable, 0, first, firstPort))
    reach(s, plug(cable, 1, second, secondPort))
    assert.deepEqual(connections(link, cable), [{deviceId: first, port: firstPort}, {deviceId: second, port: secondPort}])
    motor(s, 'drop')
    assert.equal(owner(s, cable), null)
    stepConsoleWorld(s)
  }
  reach(s, power(devices.tv, true))
  assert.deepEqual(frame(link, devices.tv), noSignal)
  const signalMissing = consoleDisplay(s, devices.tv)
  assert.notEqual(signalMissing.frame.visual, dark.frame.visual)
  sample('no signal')
  reach(s, power(devices.console, true))
  assert.deepEqual(status(link), {console: true, tv: true, controller: true, video: true})
  assert.equal(frame(link, devices.tv).rows[4], '@..#*')
  const playing = consoleDisplay(s, devices.tv)
  assert.notEqual(playing.frame.visual, signalMissing.frame.visual)
  sample('play')

  stand(s, who, {x: 0, z: -.5})
  reach(s, button(devices.controller, 'right', true), second)
  assert.equal(frame(link, devices.tv).rows[4], '.@.#*')
  assert.equal(consoleWorldContact(s, name, second, button(devices.controller, 'right', false)), true)
  assert.notEqual(consoleDisplay(s, devices.tv).frame.visual, playing.frame.visual)
  sample('controller input')
  stand(s, second, {x: 0, z: .9})
  reach(s, input(devices.tv, 'other'))
  assert.deepEqual(frame(link, devices.tv), noSignal)
  sample('input other')
  reach(s, input(devices.tv, 'video'))
  assert.equal(frame(link, devices.tv).rows[4], '.@.#*')

  const cable = devices.videoCable
  takeCable(s, cable)
  const end = plug(cable, 1, devices.console, 'video')
  reach(s, {...end, op: 'unplug'})
  assert.deepEqual(frame(link, devices.tv), noSignal)
  sample('video disconnect')
  reach(s, button(devices.controller, 'right', true), second)
  assert.deepEqual(link.contacts, [{who: second, side: 'right', key: 'right'}])
  assert.equal(connections(link, cable)[1], null)
  const saved = JSON.stringify(s)
  assert.equal(consoleWorldContact(s, name, second, button(devices.controller, 'right', false)), true)
  reach(s, end)
  assert.equal(frame(link, devices.tv).rows[4], '..@#*')
  sample('video reconnect')
  motor(s, 'drop')

  const loaded = upgrade(JSON.parse(saved))
  const loadedLink = consoleLink(loaded, name)
  assert.deepEqual(loadedLink.contacts, [{who: second, side: 'right', key: 'right'}])
  assert.equal(connections(loadedLink, cable)[1], null)
  assert.equal(owner(loaded, cable), who)
  stepConsoleWorld(loaded)
  assert.deepEqual(frame(loadedLink, devices.tv), off)
  tick(loaded, .12)
  stepConsoleWorld(loaded)
  assert.deepEqual(frame(loadedLink, devices.tv), noSignal)
  reach(loaded, end)
  assert.deepEqual(consoleDisplay(loaded, devices.tv), consoleDisplay(s, devices.tv))
  sample('save reload', loaded)

  const assembly = loaded.things.find(t => t.id === devices.supply)
  assembly.links = assembly.links.filter(({a}) => a !== 'cell.minus')
  tick(loaded, .12)
  stepConsoleWorld(loaded)
  assert.equal(loaded.work.devices[devices.supply].signals.output.powered, false)
  assert.deepEqual(frame(consoleLink(loaded, name), devices.tv), off)
  sample('supply return disconnected', loaded)

  if (process.env.CONSOLE_WORLD_EVIDENCE === '1') {
    writeFileSync('world-samples.json', JSON.stringify(samples, null, 2) + '\n')
    writeFileSync('world-save.json', saved + '\n')
  }
})
