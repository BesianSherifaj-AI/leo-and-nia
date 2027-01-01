import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, obstacleAt, owner, snapPose, tick} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {connections, frame, plug, setPower, status} from '../web/world/console-link.js'
import {contactTarget} from '../web/world/console-contact.js'
import {consoleWorldContact, installConsoleRig, stepConsoleWorld} from '../web/world/console-world.js'

const name = 'den'
const residents = ['Leo', 'Nia']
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

function createConsoleWorldFixture() {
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
  const link = installConsoleRig(s, name, config)
  assert.ok(link)
  const wiring = [
    [devices.powerLead1, devices.supply, '1', devices.console, 'power'],
    [devices.powerLead2, devices.supply, '2', devices.tv, 'power'],
    [devices.controllerCable, devices.controller, 'out', devices.console, 'pad'],
    [devices.videoCable, devices.tv, 'video', devices.console, 'video']
  ]
  return {s, devices, link, wiring}
}

const slots = ['held', 'heldLeft', 'belt', 'pocket']
const left = 'left'
const right = 'right'

function stand(s, who, x, z, yaw) {
  assert.equal(obstacleAt(s, who, x, z, 0, false, false, true), '', `${who} stance`)
  Object.assign(s.people[who], {x, y: 0, z, yaw, crouch: 0})
  snapPose(s, who)
}

function finishOrders(s, id) {
  for (let i = 0; i < 220; i++) {
    if (residents.every(who => {
      const p = s.people[who]
      return !p.queue.length && !p.action && !p.lower
    })) return
    tick(s, 1 / 60)
    const claims = Object.values(s.people).flatMap(person => slots.filter(slot => person[slot] === id))
    assert.ok(claims.length <= 1, `${id} appeared in more than one grip`)
  }
  assert.fail('Timed out waiting for resident orders')
}

function result(s, who, op, ok, explanation) {
  const record = s.minds[who].practice.at(-1)
  assert.equal(record?.op, op, s.people[who].touch)
  assert.equal(record.ok, ok, s.people[who].touch)
  if (explanation) assert.match(s.people[who].touch, explanation)
}

const take = (target, hand) => ({op: 'take', target, hand})
const drop = hand => ({op: 'drop', hand})
const control = event => ({op: 'console-contact', rig: name, event})
const socket = (op, cableId, end, deviceId, port, hand) => ({op, cableId, end, deviceId, port, hand})

for (const reversed of [false, true]) {
  const requesters = reversed ? residents.slice().reverse() : residents
  test(`same-tick cable take orders leave one grip and only the current holder can change the port (${requesters.join(' then ')})`, () => {
    const {s, devices, link} = createConsoleWorldFixture()
    if (reversed) s.people = Object.fromEntries(Object.entries(s.people).reverse())
    const cable = devices.powerLead2
    const at = s.items[cable]
    const hand = {Leo: left, Nia: right}
    stand(s, 'Leo', at.x + .31, .24, Math.PI)
    stand(s, 'Nia', at.x - .31, .24, Math.PI)
    const event = socket('plug', cable, 0, devices.tv, 'power')
    for (const who of requesters) {
      enqueue(s, who, [take(cable, hand[who])])
    }

    tick(s, 1 / 60)
    assert.equal(s.people.Leo.action?.op, 'take')
    assert.equal(s.people.Nia.action?.op, 'take')
    finishOrders(s, cable)

    const winner = owner(s, cable)
    const [first, second] = requesters
    assert.equal(winner, first)
    const loser = second
    result(s, winner, 'take', true)
    result(s, loser, 'take', false, /already carried or stored| has the /i)
    assert.deepEqual(connections(link, cable), [null, null])

    const port = contactTarget(s, link, event)
    const placeAtPort = (who, side) => stand(s, who, port.x + (side === right ? .19 : -.19), .28, Math.PI)
    stand(s, loser, 0, -.5, 0)
    placeAtPort(winner, hand[winner])
    enqueue(s, winner, [control({...event, hand: hand[winner]})])
    enqueue(s, loser, [control({...event, hand: hand[loser]})])
    finishOrders(s, cable)
    result(s, winner, 'console-contact', true)
    result(s, loser, 'console-contact', false, /take the cable in the selected hand/i)
    assert.deepEqual(connections(link, cable), [{deviceId: devices.tv, port: 'power'}, null])

    enqueue(s, winner, [drop(hand[winner])])
    finishOrders(s, cable)
    result(s, winner, 'drop', true)
    assert.equal(owner(s, cable), null)
    stand(s, winner, 0, -1.2, 0)

    const loose = s.items[cable]
    stand(s, loser, loose.x + (hand[loser] === right ? .19 : -.19), .25, Math.PI)
    enqueue(s, loser, [take(cable, hand[loser])])
    finishOrders(s, cable)
    result(s, loser, 'take', true)
    assert.equal(owner(s, cable), loser)

    placeAtPort(loser, hand[loser])
    const remove = {...event, op: 'unplug'}
    enqueue(s, winner, [control({...remove, hand: hand[winner]})])
    enqueue(s, loser, [control({...remove, hand: hand[loser]})])
    finishOrders(s, cable)
    result(s, winner, 'console-contact', false, /take the cable in the selected hand/i)
    result(s, loser, 'console-contact', true)
    assert.deepEqual(connections(link, cable), [null, null])
    assert.equal(owner(s, cable), loser)
  })
}

test('controller accepts one key edge until both residents lift, then recognizes a fresh contact', () => {
  const {s, devices, link, wiring} = createConsoleWorldFixture()
  // Set up the signal path through the kit link API so contention checks only
  // controller contact. Supply availability still comes from workshop power.
  for (const [cable, first, firstPort, second, secondPort] of wiring) {
    assert.equal(plug(link, cable, 0, first, firstPort), true)
    assert.equal(plug(link, cable, 1, second, secondPort), true)
  }
  assert.equal(setPower(link, devices.console, true), true)
  assert.equal(setPower(link, devices.tv, true), true)
  tick(s, .12)
  assert.deepEqual(status(link), {console: true, tv: true, controller: true, video: true})

  const down = {op: 'button', deviceId: devices.controller, key: 'right', down: true}
  const aim = contactTarget(s, link, down)
  stand(s, 'Leo', aim.x - .31, aim.z + .42, 0)
  stand(s, 'Nia', aim.x + .31, aim.z + .42, 0)

  // The host entry consumes solved palm positions. Keep both palms at the
  // mark so the overlap persists beyond a motor action's idle withdrawal.
  const placePalm = (who, side, point) => { s.people[who][side === left ? 'left' : 'hand'] = {...point} }
  const press = (who, hand, pressed = true) => consoleWorldContact(s, name, who, {...down, hand, down: pressed})
  const row = () => frame(link, devices.tv).rows[4]
  const away = {...aim, y: aim.y + .15}
  assert.equal(row(), '@..#*')

  placePalm('Leo', right, aim)
  assert.equal(press('Leo', right), true)
  assert.equal(row(), '.@.#*')
  placePalm('Nia', left, aim)
  assert.equal(press('Nia', left), true)
  assert.deepEqual(link.contacts, [
    {who: 'Leo', side: right, key: 'right'},
    {who: 'Nia', side: left, key: 'right'}
  ])
  assert.equal(row(), '.@.#*')

  placePalm('Leo', right, away)
  stepConsoleWorld(s)
  assert.deepEqual(link.contacts, [{who: 'Nia', side: left, key: 'right'}])
  assert.equal(press('Leo', right, false), false)
  placePalm('Leo', right, aim)
  assert.equal(press('Leo', right), true)
  assert.equal(row(), '.@.#*')

  placePalm('Leo', right, away)
  placePalm('Nia', left, away)
  stepConsoleWorld(s)
  assert.deepEqual(link.contacts, [])
  placePalm('Nia', left, aim)
  assert.equal(press('Nia', left), true)
  assert.equal(row(), '..@#*')
})

test('a physical controller is claimed by one hand under overlapping take orders', () => {
  const {s, devices} = createConsoleWorldFixture()
  const controller = devices.controller
  const at = s.items[controller]
  const hand = {Leo: right, Nia: left}
  stand(s, 'Leo', at.x - .31, at.z + .45, 0)
  stand(s, 'Nia', at.x + .31, at.z + .45, 0)
  for (const who of residents) enqueue(s, who, [take(controller, hand[who])])

  tick(s, 1 / 60)
  assert.equal(s.people.Leo.action?.op, 'take')
  assert.equal(s.people.Nia.action?.op, 'take')
  finishOrders(s, controller)

  const winner = owner(s, controller)
  assert.ok(residents.includes(winner))
  const loser = residents.find(who => who !== winner)
  result(s, winner, 'take', true)
  result(s, loser, 'take', false, /already carried or stored| has the /i)
  enqueue(s, winner, [drop(hand[winner])])
  finishOrders(s, controller)
  assert.equal(owner(s, controller), null)

  stand(s, winner, 0, -.5, 0)
  const loose = s.items[controller]
  stand(s, loser, loose.x + (hand[loser] === right ? -.19 : .19), Math.max(1.82, loose.z + .41), 0)
  enqueue(s, loser, [take(controller, hand[loser])])
  finishOrders(s, controller)
  result(s, loser, 'take', true)
  assert.equal(owner(s, controller), loser)
})
