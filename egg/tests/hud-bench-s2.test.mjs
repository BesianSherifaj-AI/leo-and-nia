import test from 'node:test'
import assert from 'node:assert/strict'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {evidence} from './fixtures/hud-bench.mjs'

test('S2 eye race stays at the real inspector’s not-received state', async t => {
  const studio = await loadStudio({observer:{enabled:true, labels:false, dock:false}})
  const {room,callbacks,frame,choose,$} = studio, rail = $('observer-inspector')
  const frames = {a8:{resident:'Leo',eye:'L',seq:8,frame:'A8_EYE',submitted:true,image:'A8_IMAGE'},
    b7:{resident:'Nia',eye:'R',seq:7,frame:'B7_EYE',consumed:true,image:'B7_IMAGE'}}
  const records = []
  room.s.session = 'eye-race-1'
  callbacks.snapshot(room.s)
  const refresh = () => { callbacks.change('host',room.h); frame(300) }
  function check(step, name) {
    refresh()
    const eye = rail.querySelector('.observer-eye')
    assert.equal(eye?.querySelector('h3')?.textContent, 'Eye')
    let shown = true
    for (let node = eye; node; node = node.parentElement) shown &&= !node.hidden
    assert.equal(shown, !!name, step)
    if (name) assert.equal(rail.querySelector('.observer-telemetry-title').textContent,name)
    const badge = shown ? eye.querySelector('p').textContent : null
    const frameLeak = Number(!!rail.querySelector('img') || /A8_EYE|A8_IMAGE|B7_EYE|B7_IMAGE/.test(rail.textContent))
    const falseClaim = Number(/\b(fresh|consumed|submitted)\b|\d+\s*(?:ms|seconds?)/i.test(eye.textContent))
    assert.equal(frameLeak,0,step)
    assert.equal(falseClaim,0,step)
    assert.equal(badge, shown ? 'Studio does not receive the eye frame sent to the model.' : null)
    records.push({step,resident:name,badge:badge ?? 'Eye section hidden',displayedFrame:null,displayedAgeMs:null,
      crossResidentFrames:frameLeak,falseFreshOrConsumed:falseClaim})
  }
  studio.reset()
  choose('leo')
  const a = Promise.withResolvers()
  const delivered = a.promise.then(value => { room.h.eyeFixture = value })
  room.h.eyeFixture = {...frames.a8,image:undefined}
  check('submit A-left frame 8','Leo')
  choose('nia')
  check('select B-right before A decode','Nia')
  a.resolve(frames.a8); await delivered
  check('deliver late A','Nia')
  room.h.eyeFixture = frames.b7
  check('deliver old frame 7','Nia')
  room.h.eyeFixture = {...frames.b7,image:undefined}
  check('omit image','Nia')
  frame(4000)
  check('cross expiry','Nia')
  room.live = false
  callbacks.state('closed')
  check('disconnect',null)
  room.live = true; room.connection++
  room.s = {...room.s, session:'eye-race-2', people:{...room.s.people}, minds:{...room.s.minds}}
  room.h = {...room.h, session:'eye-race-owner-2', minds:{...room.h.minds}}
  callbacks.state('live'); callbacks.snapshot(room.s)
  check('reconnect under new session',null)
  choose('nia')
  check('select B-right in new session','Nia')
  assert.deepEqual(studio.sent,[])
  evidence(t,'S2',{steps:records.length,crossResidentFrames:records.reduce((sum,row) => sum+row.crossResidentFrames,0),
    falseFreshOrConsumed:records.reduce((sum,row) => sum+row.falseFreshOrConsumed,0),worldWrites:studio.sent.length},records,
  ['Studio has no model-eye image channel. The synthetic race tests the inspector’s honest unavailable state, including reconnect.'])
})
