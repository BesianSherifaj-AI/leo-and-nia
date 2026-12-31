import assert from 'node:assert/strict'
import {test} from 'node:test'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {deskSender} from '../web/deskpanel.js'

const prefs = {observer: {enabled: true, labels: false, dock: false, diagnostics: true}}
const refresh = studio => studio.callbacks.change('host', studio.room.h)
const control = (region, cls) => region.querySelector('.observer-'+cls)
const has = (node, re) => assert.match(node.textContent, re)
const lacks = (node, re) => assert.doesNotMatch(node.textContent, re)

test('inspection, hover, freeze and keyboard reading keep both residents separate and send nothing', async () => {
  const studio = await loadStudio(prefs)
  const {room, frame, $, reset, sent, hover, key, sceneCalls} = studio
  const rail = $('observer-inspector'), strip = $('observer-diagnostics')
  const thought = 'SENTINEL_PRIVATE_THOUGHT_0841'
  room.s.people = {Leo: {x: 1, y: 2, z: 3, held: 'cup', action: {op: 'reach'},
    hand: {x: 1, y: 2, z: 4}, elbows: {right: {x: 0, y: 1, z: 4}}, goals: {right: {x: 1, y: 3, z: 4}}},
    Nia: {x: 89, y: 92, z: 999, held: 'NIA_ONLY'}}
  room.s.minds = {Leo: {...room.s.minds.Leo, mood: {energy: 42}, thinking: null, doing: {kind: 'build', title: thought}},
    Nia: {...room.s.minds.Nia, mood: {energy: 99}, thinking: 'NIA_REQUEST_KEY'}}
  room.s.time = 30
  room.s.events = [{who: 'Leo', residentId: 'leo', kind: 'garden', at: 16, text: thought},
    {who: 'Nia', residentId: 'nia', kind: 'score', at: 23}]
  room.h.minds = {Leo: {...room.h.minds.Leo, thought, story: [{text: thought}], last: {ok: false, text: thought},
    tasks: [{state: 'doing', must: true, at: 10, text: thought}, {state: 'done', at: 99, secret: true, text: thought}]},
    Nia: {...room.h.minds.Nia, thought, last: {ok: true}}}
  studio.callbacks.snapshot(room.s)
  frame()
  refresh(studio)
  reset()
  const saved = studio.stored()
  studio.choose('leo')
  hover({clientX: 420, clientY: 330})
  frame(250)
  has(rail, /Leo.*observed body snapshot/)
  has(rail, /body readings follow the roster packet/)
  has(rail, /World positionX 1 · Y 2 · Z 3 m/)
  has(rail, /World X\/Y projection.*Target X 1 · Y 3 · Z 4 m · Achieved X 1 · Y 2 · Z 4 m/)
  const [achieved, targets] = rail.querySelector('svg').children
  assert.match(achieved.getAttribute('d'), /^M[\d,]+L[\d,]+/)
  assert.match(targets.getAttribute('d'), /^M[\d,]+L[\d,]+/)
  has(rail, /RequestOrder · doing/)
  has(rail, /Current operationreach/)
  has(rail, /OutcomeLast operation reported failure/)
  has(rail, /Garden work recorded.*produced 14 world s ago · at 16 world s/)
  has(rail, /Energy42 \/ 100/)
  has(rail, /Studio does not receive the eye frame.*This body draws head turn and gaze/)
  lacks(rail, /NIA_ONLY|Z 999|Score recorded|doing now/i)
  lacks(studio.hud(), new RegExp(thought+'|NIA_REQUEST_KEY'))
  assert.equal(rail.querySelector('img'), undefined)
  assert.equal(rail.querySelector('meter').getAttribute('aria-hidden'), 'true')
  const reading = $('observer-inspector-readings')
  assert.equal(reading.getAttribute('tabindex'), '0')
  reading.focus()
  for (const code of ['ArrowDown','KeyW','KeyZ']) key(code, reading, {ctrlKey: code==='KeyZ'})
  const freeze = reading.querySelector('button')
  freeze.click()
  assert.equal(freeze.getAttribute('aria-pressed'), 'true')
  const note = reading.querySelector('.observer-spine').querySelector('.observer-evidence')
  assert.equal(note.textContent, 'Display readings are frozen.')
  assert.equal(note.hidden, false)
  const spine = reading.querySelector('.observer-spine')
  const frozen = spine.textContent
  room.s.people = {...room.s.people, Leo: {...room.s.people.Leo, x: 15}}
  room.s.minds = {...room.s.minds}
  studio.callbacks.snapshot(room.s)
  frame(500)
  assert.equal(spine.textContent, frozen)
  assert.equal(room.s.people.Leo.x, 15)
  studio.choose('nia')
  frame(250)
  has(rail, /Nia.*NIA_ONLY.*Energy99/)
  lacks(rail, /Garden work recorded|Energy42/)
  assert.equal(freeze.getAttribute('aria-pressed'), 'false')
  control(strip, 'diagnostics-handle').click()
  frame(100)
  assert.equal(document.activeElement, reading)
  assert.equal($('observer-diagnostics-readings').getAttribute('tabindex'), '0')
  lacks(studio.hud(), new RegExp(thought+'|NIA_REQUEST_KEY'))
  assert.deepEqual(sent, [])
  assert.deepEqual(studio.stored(), saved)
  assert.ok(!sceneCalls.some(([op]) => /capture|eye|select/i.test(op)))
})

test('face note follows the selected body mode and reports engine cues separately', async () => {
  const studio = await loadStudio(prefs)
  const {room, frame, $, sent} = studio
  const rail = $('observer-inspector')
  room.s.show = {...room.s.show, bodies:'simple'}
  room.s.people = {...room.s.people, Leo:{residentId:'leo',blink:true,face:{gaze:{x:1,y:2,z:3}}}}
  studio.callbacks.snapshot(room.s)
  studio.choose('leo')
  frame(250)
  has(rail, /Simple body draws head turn, gaze and lids/)
  has(rail, /Engine face stateBlink cue enabled · Gaze target published/)
  lacks(rail, /body readings follow the roster packet/)
  room.s.show = {...room.s.show, bodies:'real'}
  room.s.people = {...room.s.people, Mira:{residentId:'mira',blink:false}}
  room.s.minds = {...room.s.minds, Mira:{...room.s.minds.Leo,residentId:'mira'}}
  studio.callbacks.snapshot(room.s)
  studio.choose('mira')
  frame(250)
  has(rail, /This body draws head turn, gaze and face shapes/)
  has(rail, /Engine face stateBlink cue disabled/)
  assert.deepEqual(sent, [])
})

test('clicking a telemetry control cannot blur a focused Studio computer canvas', async () => {
  const studio = await loadStudio(prefs)
  const {$, room, frame, clickBody, sent, reset} = studio
  clickBody('Leo');frame()
  const desk = document.createElement('canvas')
  $('panel').append(desk)
  desk.onblur = () => deskSender(room, 'nia')('program','input',{type:'release'})
  desk.focus()
  reset()
  const rail = $('observer-inspector'), strip = $('observer-diagnostics')
  for (const [region,target] of [[rail,$('observer-inspector-readings').querySelector('button')],
    [strip,control(strip,'diagnostics-handle')]]) {
    const pointer = {target,prevented:false,preventDefault(){this.prevented=true}}
    for(let node=target;node;node=node.parentElement)node.onpointerdown?.(pointer)
    if (!pointer.prevented) target.focus()
    target.click()
    frame(250)
    assert.ok(pointer.prevented)
    assert.equal(document.activeElement, desk)
  }
  assert.deepEqual(sent, [])
  desk.blur()
  assert.deepEqual(sent, [['program','input',{type:'release'},undefined,undefined,'nia']])
})

test('exceptions in telemetry frame and host callbacks leave the Studio running', async () => {
  {
    const studio = await loadStudio(prefs)
    control(studio.$('observer-diagnostics'),'diagnostics-handle').click()
    studio.scene.picture.info = () => { throw Error('fixture renderer error') }
    assert.doesNotThrow(() => studio.frame())
    assert.ok(studio.hud().hidden)
    assert.match(studio.root.querySelector('.observer-error').textContent,/fixture renderer error/)
    studio.reset();studio.frame(200)
    assert.ok(studio.sceneCalls.some(([op]) => op==='render'))

    const host = await loadStudio(prefs)
    assert.doesNotThrow(() => host.callbacks.change('host', {get minds(){throw Error('fixture packet error')}}))
    assert.ok(host.hud().hidden)
    assert.match(host.root.querySelector('.observer-error').textContent,/fixture packet error/)
    host.reset();host.frame(200)
    assert.ok(host.sceneCalls.some(([op]) => op==='render'))
  }
})

test('diagnostics shows draw and renderer measurements, state changes, and missing values after disconnect', async () => {
  const studio = await loadStudio(prefs)
  const {$, room, frame, scene, clickBody, listeners} = studio
  const strip = $('observer-diagnostics'), rail = $('observer-inspector')
  room.s.paused = false
  room.h.worldSpeed = .75
  room.s.minds = {Leo: {...room.s.minds.Leo, thinking: null}, Nia: {...room.s.minds.Nia, thinking: 'opaque'}}
  scene.picture.info = () => ({quality: 'medium', pictures: 12, render: {calls: 80, triangles: 300}})
  control(strip, 'diagnostics-handle').click()
  clickBody('Leo')
  frame()
  has(strip, /Last state change seen by Studionot measured/)
  room.s.people = {Leo: {x: 0, y: 1, z: 2}}
  studio.callbacks.snapshot(room.s)
  refresh(studio)
  for (let i=0;i<10;i++) frame(20)
  frame(100)
  has(strip, /Frame intervals over up to 2 s.*ms.*app.js frame\(now\) after scene.render/)
  has(strip, /\d+(\.\d+)? draws\/s/)
  assert.match(strip.querySelector('path').getAttribute('d'), /^M.*L/)
  has(strip, /Picture quality tiermedium.*scene.picture.info\(\).quality/)
  has(strip, /Scene pass draw calls80.*scene.picture.info\(\).render.calls/)
  has(strip, /Allocated texturesnot measured.*scene.picture.info\(\).memory.textures/)
  has(strip, /Resident processingNia.*room.s.minds\[n\].thinking/)
  has(strip, /Residents reporting \/ total1 \/ 2/)
  has(strip, /World speed0.75 ×.*room.h.worldSpeed/)
  has(strip, /PausedNo.*room.s.paused/)
  room.s.paused = true
  scene.drew = false
  room.live = false
  studio.callbacks.state('waiting')
  document.hidden = true
  for (const run of listeners.visibilitychange) run({target: document})
  frame(3500)
  document.hidden = false
  frame(100)
  has(rail, /Offline.*Select a resident to inspect/)
  lacks(rail, /observed body snapshot/)
  has(strip, /Studio linkOffline.*room.live/)
  has(strip, /Last state change seen by Studionot measured/)
  has(strip, /Pausednot measured.*room.s.paused/)
  has(strip, /Frame intervals · not measured/)
  assert.equal(strip.querySelector('path').getAttribute('d'), '')
})

test('counting page measures both update ceilings, unchanged DOM, and off-layer work', async () => {
  const studio = await loadStudio(prefs)
  const {room, frame, $, writes, scene, clickBody, master} = studio
  const rail = $('observer-inspector'), strip = $('observer-diagnostics')
  let rendererReads = 0, ownerReads = 0
  scene.picture.info = () => {rendererReads++;return {quality:'medium'}}
  let energy = 0
  room.h.minds = {...room.h.minds, Leo:{...room.h.minds.Leo, mood:{get energy(){ownerReads++;return energy}}}}
  frame()
  refresh(studio)
  control(strip, 'diagnostics-handle').click()
  clickBody('Leo')
  frame(250)
  rendererReads = ownerReads = 0
  let railUpdates = 0, traceUpdates = 0
  for (let i=0;i<100;i++) {
    writes.length = 0
    energy = i+1
    room.s.people = {...room.s.people, Leo: {x: i, y: 0, z: 0}}
    frame(10)
    railUpdates += Number(writes.some(write => write.region === rail.id))
    traceUpdates += writes.filter(write => write.node.tagName === 'PATH' && write.op === 'attr:d').length
  }
  assert.equal(ownerReads, 4)
  assert.equal(railUpdates, 4)
  assert.equal(rendererReads, 10)
  assert.equal(traceUpdates, 10)

  const switches = $('observer-options').children
  switches[1].click()
  writes.length = ownerReads = rendererReads = 0
  frame(300)
  assert.equal(ownerReads, 0)
  assert.ok(rendererReads > 0)
  assert.ok(!writes.some(write => write.region === rail.id))
  switches[1].click();switches[3].click()
  writes.length = ownerReads = rendererReads = 0
  frame(300)
  assert.ok(ownerReads > 0)
  assert.equal(rendererReads, 0)
  assert.ok(!writes.some(write => write.region === strip.id))
  master().click()
  writes.length = ownerReads = rendererReads = 0
  frame(250);frame(250)
  assert.deepEqual([ownerReads, rendererReads, writes.length], [0, 0, 0])

  const stable = await loadStudio(prefs)
  stable.scene.drew = false
  control(stable.$('observer-diagnostics'), 'diagnostics-handle').click()
  stable.clickBody('Leo')
  stable.frame(250)
  stable.writes.length = 0
  stable.frame(250);stable.frame(250)
  assert.deepEqual(stable.writes.map(({region,op}) => [region,op]), [])
})

test('1440 × 900 reserves the middle, mirrors the rail and collapses at narrow widths', async () => {
  const studio = await loadStudio(prefs)
  const {root, $, frame, key} = studio
  const rail = $('observer-inspector'), strip = $('observer-diagnostics')
  const rect = node => Object.fromEntries(['left','top','width','height'].map(k => [k, parseFloat(node.style[k])]))
  const outside = (box, w, h) => box.left+box.width <= w*.175 || box.left >= w*.825 ||
    box.top+box.height <= h*.175 || box.top >= h*.825
  $('world').box.height = $('observer').box.height = 900
  control(strip, 'diagnostics-handle').click()
  frame()
  const ltr = rect(rail)
  assert.equal(ltr.width, 232)
  for (const region of [rail,strip]) assert.ok(outside(rect(region),1440,900))

  root.dir = 'rtl'
  $('side').hidden = false
  $('side').box = {left:100,top:110,width:238,height:225}
  frame()
  const rtl = rect(rail)
  assert.equal(rtl.left, 1440-ltr.left-ltr.width)
  assert.ok(rtl.top >= 110+225-70)
  for (const region of [rail,strip]) assert.ok(outside(rect(region),1440,900))
  const eyes = $('hud').querySelector('.eye-toggle')
  eyes.box = {left:100,top:335,width:180,height:55}
  studio.room.h.hud = {n:'Leo',clock:'12:00',date:'Day 1',air:21,energy:50,food:50,warm:21,wet:0,held:[],near:[]}
  $('cams').children.find(button => button.value === 'eyes').click()
  frame()
  assert.ok(rect(rail).top >= 335+55-70)

  key('Escape', $('observer-diagnostics-readings'))
  root.dir = 'ltr'
  $('world').box.width = $('observer').box.width = 600
  $('cams').box = {left:135,top:80,width:520,height:54}
  frame()
  for (const region of [rail,strip]) {
    assert.ok(rect(region).width >= 24 && rect(region).width <= 30)
    assert.ok(rect(region).height >= 24 && rect(region).height <= 30)
    assert.ok(outside(rect(region),600,900))
  }
  const handle = control(rail, 'rail-handle')
  assert.equal(handle.getAttribute('aria-label'), 'Inspector')
  handle.click();frame()
  assert.equal(handle.getAttribute('aria-expanded'), 'true')
  $('observer-inspector-readings').focus()
  assert.equal(document.activeElement, $('observer-inspector-readings'))
  key('Escape', $('observer-inspector-readings'));frame()
  assert.equal(document.activeElement, $('world'))
  assert.equal(rect(rail).width, 26)
})

test('the inspector badges are one Tab stop with arrow keys', async () => {
  const studio = await loadStudio({observer: {enabled: true, labels: true, dock: false, diagnostics: false}})
  const {frame, $, sent, reset} = studio
  studio.choose('leo')
  frame(250)
  reset()
  const scroll = $('observer-inspector-readings')
  const shown = scroll.querySelectorAll('li').filter(row => !row.hidden).map(row => row.querySelector('.observer-badge'))
  const stops = () => shown.filter(badge => badge.getAttribute('tabindex') === '0')
  const press = (key, target, more = {}) => {
    const event = {key, target, preventDefault() { this.defaultPrevented = true }, ...more}
    scroll.onkeydown(event)
    return !!event.defaultPrevented
  }
  assert.ok(shown.length > 3)
  assert.equal(stops().length, 1)
  stops()[0].focus()
  const first = shown.indexOf(document.activeElement)
  assert.equal(press('ArrowDown', document.activeElement), true)
  assert.equal(document.activeElement, shown[first+1])
  assert.deepEqual(stops(), [shown[first+1]])
  press('End', document.activeElement)
  assert.equal(document.activeElement, shown.at(-1))
  press('ArrowDown', document.activeElement)
  assert.equal(document.activeElement, shown.at(-1))
  press('Home', document.activeElement)
  assert.equal(document.activeElement, shown[0])
  assert.equal(press('ArrowDown', scroll), false, 'the arrows still scroll the page of readings')
  assert.equal(press('ArrowDown', shown[0], {ctrlKey: true}), false)
  assert.equal(sent.length, 0)
})
