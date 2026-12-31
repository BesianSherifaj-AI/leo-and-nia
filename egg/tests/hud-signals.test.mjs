import assert from 'node:assert/strict'
import {test} from 'node:test'
import {ageSince, invalid, processing, publicActivityLabel, residentSignals} from '../web/hud/signals.js'
import {changeClock} from '../web/hud/readings.js'

const pick = (signals, id) => signals.find(row => row.id === id)

test('a resident signal adapter has no dependency on the other resident', () => {
  const selected = {body: {x: 1, y: 0, z: 3}, mind: {label: 'Walking', mood: {energy: 21}}, owner: {last: {ok: false}}}
  const poison = {body: {x: 900, y: 900, z: 900, held: 'POISON'}, mind: {label: 'POISON', mood: {energy: 999}},
    owner: {last: {ok: true}, thought: 'POISON'}, events: [{kind: 'garden', at: 999}]}
  const readings = input => residentSignals(input).map(row => ({...row,label:String(row.label)}))
  const absent = readings(selected)
  assert.deepEqual(readings({...selected, Nia: poison}), absent)
  const trap = Object.defineProperty({...selected}, 'Nia', {get() { throw Error('other resident accessed') }})
  assert.deepEqual(readings(trap), absent)
})

test('signal provenance keeps monotonic observation age and original world time distinct', () => {
  const rows = residentSignals({body: {x: 0, y: 1, z: 2, action: {op: 'reach'}},
    mind: {thinking: 'opaque-key', doing: {kind: 'build', at: 12}},
    owner: {tasks: [{at: 13, status: 'waiting', must: true}, {at: 20, state: 'doing', secret: true}], last: {ok: false}},
    event: {at: 17, kind: 'garden', text: 'DO NOT SHOW'}})
  const position = pick(rows, 'position')
  assert.deepEqual({...position,label:String(position.label)}, {id: 'position', label: 'World position', value: [0, 1, 2],
    type: 'point', source: 'room.s.people[n].{x,y,z}', at: null, kind: 'observed'})
  assert.deepEqual(pick(rows, 'request').value, {listed: 13, status: 'waiting', order: true})
  assert.equal(pick(rows, 'motion').value, 'reach')
  assert.equal(pick(rows, 'outcome').value, false)
  const event = pick(rows, 'event')
  assert.deepEqual(event.value, {event: 'garden', at: 17})
  assert.equal(pick(rows,'doing').at,12)
  const observations = changeClock()
  assert.equal(observations.seen('event',event.value,1100),null)
  assert.equal(observations.seen('event',{...event.value},1200),null)
  assert.equal(observations.seen('event',{...event.value,at:18},1250),0)
  assert.equal(observations.seen('event',{...event.value,at:18},1400),150)
  assert.equal(pick(rows, 'pending').value, true)
  assert.doesNotMatch(JSON.stringify(rows), /opaque-key|DO NOT SHOW/)
  assert.equal(ageSince(20, 30), null)
  assert.equal(ageSince(20, 0), 20)
})

test('missing measurements stay missing and zero and false stay measurable', () => {
  const rows = residentSignals({mind: {mood: {energy: 0, focus: NaN}}, owner: {mood: {focus: 47}}})
  assert.equal(pick(rows, 'energy').value, 0)
  assert.equal(pick(rows, 'focus').kind, 'invalid')
  const fallback = pick(residentSignals({mind:{mood:{energy:0}},owner:{mood:{focus:47}}}), 'focus')
  assert.equal(fallback.value, 47)
  assert.equal(fallback.source, 'room.h.minds[n].mood.focus')
  for (const id of ['position', 'speaking', 'pending', 'leftHeld', 'fun', 'request', 'outcome']) {
    const signal = pick(rows, id)
    assert.equal(signal.kind, 'not-measured')
    assert.equal(signal.value, null)
    assert.equal(signal.at, null)
  }
  assert.equal(processing({thinking: null}), false)
  assert.equal(processing({thinking: 'longer thought'}), true)
  assert.equal(processing({thinking: true}), invalid)
  for (const id of ['speaking','rightHeld','leftHeld']) assert.equal(pick(residentSignals({body: {}}), id).kind, 'not-measured')
})

test('same-snapshot pose comparisons and optional published activity ignore unrelated fields', () => {
  const body = {hand: {x: 1, y: 2, z: 3}, elbows: {left: {x: 4, y: 5, z: 6}},
    goals: {right: {x: 1, y: 2, z: 4}, leftKnee: {x: 5, y: 6, z: 7}}, joints: {leftElbow: 0},
    face: {v: {anger: 1}}}
  const rows = residentSignals({body, mind: {doing: {kind: 'build', next: {kind: 'walk', thought: 'SENTINEL'}, thought: 'SENTINEL'}}})
  assert.deepEqual(pick(rows, 'rightPose').value, {actual: [1, 2, 3], target: [1, 2, 4]})
  assert.deepEqual(pick(rows, 'leftElbowPose').value, {actual:[4, 5, 6]})
  assert.deepEqual(pick(rows, 'joints').value, [['leftElbow', 0]])
  assert.equal(pick(residentSignals({body:{joints:{leftElbow:0,missing:7}}}), 'joints').kind, 'invalid')
  assert.equal(pick(rows, 'leftKneePose').kind, 'not-measured')
  assert.equal(pick(rows, 'now'), undefined)
  assert.equal(pick(rows, 'next'), undefined)
  assert.equal(pick(residentSignals({mind: {now: 'Sorting tools'}}), 'now'), undefined)
  assert.equal(publicActivityLabel({label:'Gardening'}),'Gardening')
  assert.equal(publicActivityLabel({label:'Gardening',doing:{next:{secret:true}}}),'')
  assert.equal(publicActivityLabel({label:'SENTINEL'}),'')
  assert.doesNotMatch(JSON.stringify(rows), /SENTINEL|anger/)
})
