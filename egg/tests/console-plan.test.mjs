import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, enqueue, tick} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {approachConsole, planConsoleApproach} from '../web/world/console-approach.js'
import {residentConsoleEvent} from '../web/world/console-resident.js'
import {consoleLink, installConsoleRig, prepareConsoleAction} from '../web/world/console-world.js'

const rig = 'den', who = 'Leo'
const positions = {
  supply: [2.76, 1.22], console: [3.16, 1.05], tv: [3.77, 1.05], controller: [3.43, 1.47],
  powerLead1: [2.84, .68], powerLead2: [3.19, .68], controllerCable: [3.54, .68], videoCable: [3.89, .68]
}
const machines = {
  supply: {v: 2, parts: [{id: 'output', kind: 'battery'}], links: []},
  tv: {v: 2, parts: [{id: 'screen', kind: 'screen'}], links: []}
}

function fixture() {
  const s = createWorld()
  const devices = Object.fromEntries(Object.entries(positions).map(([role, [x, z]]) =>
    [role, spawnThing(s, machines[role] ?? {name: role, parts: [{shape: 'box', size: [2, 1, 2]}]}, {x, y: .78, z}).id]))
  assert.ok(installConsoleRig(s, rig, {devices, sourcePart: 'output', screenPart: 'screen'}))
  return {s, devices, event: {op: 'power', deviceId: devices.console, on: true}}
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) freeze(child)
  }
  return value
}

function surroundActor(s) {
  const {x, z} = s.people[who]
  s.stageControls = {people: {[who]: {keep: {x, z, radius: .3}}}}
}

test('compiler preview returns ordinary walk and contact ops from a frozen world', () => {
  const {s, event} = fixture()
  const before = JSON.stringify(s)
  freeze(s)
  const ready = residentConsoleEvent(s, who, rig, event)
  assert.ok(ready)
  const plan = planConsoleApproach(s, who, rig, ready)
  const again = planConsoleApproach(s, who, rig, ready)
  assert.deepEqual(again, plan)
  assert.notStrictEqual(again[0].to, plan[0].to)
  assert.deepEqual(plan.map(a => a.op), ['go', 'go', 'console-contact'])
  assert.ok(plan.slice(0, -1).every(a => a.how === 'walk'))
  assert.deepEqual(plan.map(a => a.near).slice(0, -1), [.12, .002])
  assert.ok(Number.isFinite(plan[1].to.yaw))
  assert.deepEqual(plan[2], prepareConsoleAction(s, {rig, event}))
  assert.equal(JSON.stringify(s), before)
  assert.deepEqual(s.people.Leo.queue, [])
})

test('the public queueing wrapper and normal compiler dispatch enqueue identical jobs', () => {
  const {s, event, devices} = fixture()
  const a = structuredClone(s), b = structuredClone(s)
  const release = {op: 'button', deviceId: devices.controller, key: 'left', down: false, hand: 'left'}
  for (const step of [event, release]) {
    const plan = planConsoleApproach(a, who, rig, step)
    if (step === release) assert.deepEqual(plan, [prepareConsoleAction(a, {rig, event: release})])
    enqueue(a, who, plan)
    assert.ok(approachConsole(b, who, rig, step))
    assert.deepEqual(a.people.Leo.queue, b.people.Leo.queue)
    assert.equal(consoleLink(a, rig).kit.console, false)
    assert.equal(consoleLink(b, rig).kit.console, false)
  }
})

test('a blocked stance, absent target or invalid event leaves preview and queue unchanged', () => {
  const {s, event} = fixture()
  const blocked = structuredClone(s), hidden = structuredClone(s)
  surroundActor(blocked)
  hidden.items[event.deviceId].hidden = true
  for (const world of [blocked, hidden]) {
    const before = JSON.stringify(world)
    freeze(world)
    assert.equal(planConsoleApproach(world, who, rig, event), null)
    assert.equal(approachConsole(world, who, rig, event), false)
    assert.equal(JSON.stringify(world), before)
  }
  const before = JSON.stringify(s)
  freeze(s)
  assert.equal(planConsoleApproach(s, 'Missing', rig, event), null)
  assert.throws(() => planConsoleApproach(s, who, rig, {...event, deviceId: 'apple'}), /Invalid console contact/)
  assert.throws(() => approachConsole(s, who, rig, {...event, deviceId: 'apple'}), /Invalid console contact/)
  assert.equal(JSON.stringify(s), before)
})

test('the engine revalidates at enqueue and cancels a contact when the walk fails', () => {
  const {s, event} = fixture()
  const plan = planConsoleApproach(s, who, rig, event)
  assert.throws(() => enqueue(s, who, [...plan.slice(0, -1),
    {...plan.at(-1), event: {...plan.at(-1).event, deviceId: 'apple'}}]), /Invalid console contact/)
  assert.deepEqual(s.people.Leo.queue, [])
  enqueue(s, who, plan)
  surroundActor(s)
  const actor = s.people.Leo
  for (let i = 0; i < 400 && (actor.action || actor.queue.length); i++) tick(s, 1 / 30)
  assert.equal(actor.action, null, actor.touch)
  assert.deepEqual(actor.queue, [])
  assert.deepEqual(s.minds.Leo.practice.map(({op, ok}) => [op, ok]), [['go', false]], actor.touch)
  assert.equal(consoleLink(s, rig).kit.console, false)
})
