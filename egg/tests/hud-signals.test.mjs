import assert from 'node:assert/strict'
import {test} from 'node:test'
import {ageSince, modelPending, residentSignals} from '../web/hud/signals.js'

const clock = {now: 1250, bodyAt: 1000, mindAt: 1100, ownerAt: 1200}
const pick = (signals, id) => signals.find(row => row.id === id)

test('a resident signal adapter has no dependency on the other resident', () => {
  const selected = {body: {x: 1, y: 0, z: 3}, mind: {label: 'Walking', mood: {energy: 21}}, owner: {last: {ok: false}}}
  const poison = {body: {x: 900, y: 900, z: 900, held: 'POISON'}, mind: {label: 'POISON', mood: {energy: 999}},
    owner: {last: {ok: true}, thought: 'POISON'}, events: [{kind: 'garden', at: 999}]}
  const absent = residentSignals(selected, clock)
  assert.deepEqual(residentSignals({...selected, Nia: poison}, clock), absent)
  const trap = Object.defineProperty({...selected}, 'Nia', {get() { throw Error('other resident accessed') }})
  assert.deepEqual(residentSignals(trap, clock), absent)
})

test('signal provenance keeps monotonic observation age and original world time distinct', () => {
  const rows = residentSignals({body: {x: 0, y: 1, z: 2, action: {op: 'reach'}}, mind: {thinking: 'opaque-key'},
    owner: {tasks: [{at: 13, status: 'waiting', must: true}, {at: 20, state: 'doing', secret: true}], last: {ok: false}},
    events: [{at: 17, kind: 'garden', text: 'DO NOT SHOW'}]}, clock)
  assert.deepEqual(pick(rows, 'position'), {id: 'position', label: 'World position', value: [0, 1, 2],
    unit: 'm', source: 'room.s.people[n].{x,y,z}', at: 1000, age: 250, kind: 'observed'})
  assert.deepEqual(pick(rows, 'request').value, {worldAt: 13, status: 'waiting', order: true})
  assert.equal(pick(rows, 'motion').value, 'reach')
  assert.equal(pick(rows, 'outcome').value, false)
  assert.deepEqual(pick(rows, 'event').value, {label: 'Garden work recorded', worldAt: 17})
  assert.equal(pick(rows, 'event').age, 150)
  assert.equal(pick(rows, 'pending').value, true)
  assert.doesNotMatch(JSON.stringify(rows), /opaque-key|DO NOT SHOW/)
  assert.equal(ageSince(20, 30), null)
  assert.equal(ageSince(20, 0), 20)
})

test('missing measurements stay missing and zero and false stay measurable', () => {
  const rows = residentSignals({mind: {mood: {energy: 0, focus: NaN}}, owner: {mood: {focus: 47}}}, clock)
  assert.equal(pick(rows, 'energy').value, 0)
  assert.equal(pick(rows, 'focus').value, 47)
  assert.equal(pick(rows, 'focus').source, 'room.h.minds[n].mood.focus')
  for (const id of ['position', 'speaking', 'pending', 'leftHeld', 'fun', 'request', 'outcome']) {
    const signal = pick(rows, id)
    assert.equal(signal.kind, 'not-measured')
    assert.equal(signal.value, null)
    assert.equal(signal.at, null)
    assert.equal(signal.age, null)
  }
  assert.equal(modelPending({thinking: null}), false)
  assert.equal(modelPending({thinking: 'longer thought'}), null)
  assert.equal(modelPending({thinking: true}), null)
  assert.equal(pick(residentSignals({body: {}}, clock), 'speaking').value, false)
})

test('same-snapshot pose comparisons and optional published activity ignore unrelated fields', () => {
  const body = {hand: {x: 1, y: 2, z: 3}, elbows: {left: {x: 4, y: 5, z: 6}},
    goals: {right: {x: 1, y: 2, z: 4}, leftKnee: {x: 5, y: 6, z: 7}}, joints: {leftElbow: 0, missing: Infinity},
    face: {v: {anger: 1}}}
  const rows = residentSignals({body, mind: {doing: {kind: 'make', next: {kind: 'walk', thought: 'SENTINEL'}, thought: 'SENTINEL'}}}, clock)
  assert.deepEqual(pick(rows, 'rightPose').value, {actual: [1, 2, 3], target: [1, 2, 4]})
  assert.deepEqual(pick(rows, 'leftElbowPose').value, [4, 5, 6])
  assert.deepEqual(pick(rows, 'joints').value, {leftElbow: 0})
  assert.equal(pick(rows, 'leftKneePose'), undefined)
  assert.equal(pick(rows, 'now'), undefined)
  assert.equal(pick(rows, 'next').source, 'room.s.minds[n].doing.next')
  assert.equal(pick(rows, 'next').value, 'walk')
  assert.equal(pick(residentSignals({mind: {now: 'Sorting tools'}}, clock), 'now').value, 'Sorting tools')
  assert.doesNotMatch(JSON.stringify(rows), /SENTINEL|anger/)
})
