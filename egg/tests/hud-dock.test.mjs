import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {indexCatalogue, resultRowHeight, searchCatalogue} from '../web/hud/search.js'
import {settingsAddress} from '../web/hud/controls.js'
import {showCommand} from '../web/hud/dock-places.js'

const catalogue = JSON.parse(readFileSync(new URL('../web/hud/catalog.json', import.meta.url)))
const entries = indexCatalogue(catalogue)
const turn = () => new Promise(setImmediate)
const label = (node, name) => node.querySelector('[aria-label="'+name+'"]')
const handle = s => s.$('observer-dock').querySelector('.dock-handle')

function catalogueFetch() {
  const calls = []
  globalThis.fetch = (url, options) => {
    assert.ok(String(url).endsWith('/hud/catalog.json'))
    return new Promise(resolve => calls.push({signal: options.signal, finish: () => resolve({
      ok: true, json: () => catalogue
    })}))
  }
  return calls
}

function settingsFixture(s) {
  const subscriptions = new Map(), writes = []
  let subscribed = 0, answer
  const values = {
    'world.sim': {speed: 1, paused: false}, 'world.sky': {hour: 4, rate: 0, weather: 'rain'},
    'world.settings': {goal: {mode: 'manual', now: 1}, powers: {jump: true}}
  }
  const packet = (scope, revision, seq, tick) => ({scope, ownerEpoch: 'fixture', revision, sampleSeq: seq,
    ownerTick: tick, active: {...values[scope]}})
  s.room.settings = {
    onChange(scope, listener) {
      subscribed++
      subscriptions.set(scope, listener)
      listener(packet(scope, 0, 0, 40))
      return () => subscriptions.delete(scope)
    },
    apply(scope, patch, revision) {
      writes.push([scope, patch, revision])
      return new Promise(resolve => { answer = resolve })
    }
  }
  return {subscriptions, writes, subscribed: () => subscribed, answer: result => answer(result),
    publish(scope, patch, revision, seq, tick) {
      Object.assign(values[scope], patch)
      subscriptions.get(scope)?.(packet(scope, revision, seq, tick))
    }}
}

async function openStudio(initial) {
  const s = await loadStudio(initial)
  const fetches = catalogueFetch(), settings = settingsFixture(s)
  s.master().click()
  s.frame()
  handle(s).focus()
  handle(s).click()
  fetches[0].finish()
  await turn()
  s.frame()
  const panel = s.$('observer-dock-panel')
  assert.ok(panel?.querySelector('.dock-results'), s.root.querySelector('.observer-error')?.textContent)
  panel.querySelector('[data-dock-refresh]').click()
  const search = panel.querySelector('.dock-search'), list = panel.querySelector('.dock-results')
  const detail = panel.querySelector('.dock-detail'), rows = panel.querySelector('.dock-rows')
  function query(value) { search.value = value; search.oninput() }
  return {s, fetches, settings, panel, search, list, rows, detail, query}
}

function gesture(s, type, target, extra = {}) {
  const event = {target, code: 'KeyW', key: 'w', stopped: false, defaultPrevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.defaultPrevented = true }, ...extra}
  if (type === 'pointerdown') for (const capture of s.listeners.pointerdown ?? []) capture(event)
  for (let node = target; node && !event.stopped; node = node.parentElement) node['on'+type]?.(event)
  if (!event.stopped && type !== 'pointerdown') {
    for (const handler of s.listeners[type] ?? []) handler(event)
  }
  return event
}

test('search normalizes accents and case, requires every word and ranks label, alias, and other fields', () => {
  const row = (id, label, fields = {}) => ({id, label, category: 'World', menu_path: 'World options',
    aliases: [], scope: 'world', apply: 'live', risk: 'none', default: 1, ...fields})
  const index = indexCatalogue({options: [
    row('c', 'C item', {effect: 'téléport now', menu_path: 'Old controls'}),
    row('b', 'B item', {aliases: ['Teleport'], menu_path: 'Old controls'}),
    row('a', 'Téléport', {menu_path: 'Old controls', default: 0}),
    row('d', 'Teleport', {category: 'Sound', scope: 'window', apply: 'restart', risk: 'consequential', default: false}),
    row('e', 'Teleport', {scope: 'device', category: 'Sound', apply: 'restart', risk: 'consequential', default: null}),
    row('distant', 'Weather', {effect: 'old'})
  ], commands: [], readouts: []})
  assert.deepEqual(searchCatalogue(index, 'téLePort OLD').map(row => row.id), ['a', 'b', 'c'])
  assert.deepEqual(searchCatalogue(index, 'TELEPORT', {
    category: 'Sound', scope: 'window', apply: 'restart', risk: 'consequential', changed: true
  }, () => true).map(row => row.id), ['d'])
  assert.deepEqual(searchCatalogue(index, '', {changed: true}, row => ({a: 0, b: 'unknown', c: 2, e: 5})[row.id]).map(row => row.id), ['b', 'c'])
  const literalDefault = indexCatalogue({options: [row('literal', 'Literal default', {default: 'unknown'})], commands: [], readouts: []})
  assert.equal(searchCatalogue(literalDefault, '', {changed: true}, () => '').length, 1)
  assert.deepEqual(searchCatalogue(index, '', {risk: 'consequential'}).map(row => row.id), ['d', 'e'])
  assert.deepEqual(searchCatalogue(index, 'distant').map(row => row.id), ['distant'])
  assert.equal(searchCatalogue(entries, '').length, entries.length)
  assert.equal(entries.filter(row => settingsAddress(row)).length, 50)
  assert.ok(entries.filter(row => row.scope === 'resident' || row.group === 'commands').every(row => !settingsAddress(row)))
})

test('HUD off and closed never load or subscribe; reopening aborts or reuses the catalogue; no shared storage writes', async () => {
  const s = await loadStudio()
  const fetches = catalogueFetch(), settings = settingsFixture(s)
  const timer = globalThis.setInterval, repeating = []
  globalThis.setInterval = (...args) => { repeating.push(args); return timer(...args) }
  const originals = localStorage.setItem
  const writes = []
  localStorage.setItem = (key, value) => { writes.push(key); originals(key, value) }
  assert.equal(s.hud().hidden, true)
  s.frame()
  s.callbacks.state('live')
  assert.equal(s.$('observer-dock'), undefined)
  s.master().click()
  s.frame()
  assert.equal(s.$('observer-dock').children.length, 1)
  const handlers = () => Object.keys(s.$('observer-dock') ?? {}).filter(key =>
    key.startsWith('on') && typeof s.$('observer-dock')[key] === 'function')
  assert.deepEqual(handlers(), [])
  assert.equal(fetches.length, 0)
  assert.equal(settings.subscribed(), 0)
  s.writes.length = 0
  for (let i = 0; i < 4; i++) s.frame()
  assert.equal(s.writes.filter(write => s.$('observer-dock').contains(write.node)).length, 0)
  s.room.h.inside=true
  s.$('world').focus()
  s.key('KeyA')
  s.key('KeyV')
  handle(s).click()
  assert.deepEqual(s.sent,[['keys',['KeyA']]],'pointer opening preserves the current Studio input')
  assert.deepEqual(s.micCalls,['start'])
  assert.ok(document.activeElement===s.$('world'))
  assert.equal(settings.subscribed(),0)
  s.dispatch('keyup',handle(s),{code:'KeyA'})
  s.dispatch('keyup',handle(s),{code:'KeyV'})
  assert.deepEqual(s.sent,[['keys',['KeyA']],['keys',[]]])
  assert.deepEqual(s.micCalls,['start','stop'])
  s.room.h.inside=false
  assert.equal(fetches.length, 1)
  label(s.$('observer-dock'), 'Close control dock').click()
  assert.ok(fetches[0].signal.aborted)
  fetches[0].finish()
  await turn()
  assert.equal(settings.subscribed(), 0)
  handle(s).click()
  fetches[1].finish()
  await turn()
  assert.equal(settings.subscriptions.size, 0)
  s.$('observer-dock-panel').querySelector('[data-dock-refresh]').click()
  assert.equal(settings.subscriptions.size, 3)
  assert.ok(handlers().length)
  s.layers().click()
  s.hud().querySelector('[aria-controls=observer-dock]').click()
  assert.equal(settings.subscriptions.size, 0)
  assert.equal(s.$('observer-dock').hidden, true)
  assert.deepEqual(handlers(), [])
  s.hud().querySelector('[aria-controls=observer-dock]').click()
  handle(s).click()
  assert.equal(fetches.length, 2)
  s.master().click()
  assert.equal(settings.subscriptions.size, 0)
  assert.equal(s.$('observer-dock-panel'), undefined)
  assert.deepEqual(handlers(), [])
  assert.deepEqual(settings.writes, [])
  assert.ok(writes.length && writes.every(key => key === 'egg.observer'))
  assert.deepEqual(repeating, [])
  globalThis.setInterval = timer
})

test('the fixture draws only the visible results, gives the dock an excluded edge and isolates game events', async t => {
  const {s, settings, panel, search, list, rows, query} = await openStudio()
  const region = s.$('observer-dock'), picture = s.$('world').box, root = s.hud().box
  const left = root.left+parseFloat(region.style.left), top = root.top+parseFloat(region.style.top)
  const width = parseFloat(region.style.width), height = parseFloat(region.style.height)
  const right = left+width, bottom = top+height
  assert.ok(width >= 360 && height >= 520)
  const middle = picture.left+picture.width/2
  assert.ok(right <= middle || left >= middle)
  for (const node of ['top', 'cams', 'tools', 'command'].map(s.$)) {
    const b = node.box
    assert.ok(right <= b.left || left >= b.left+b.width || bottom <= b.top || top >= b.top+b.height, node.id)
  }
  let peak = 0
  const limit = entries.length*resultRowHeight-list.clientHeight
  for (const offset of [...Array.from({length: Math.ceil(limit/41)}, (_, n) => n*41), limit-.5, limit]) {
    list.scrollTop = offset
    list.onscroll()
    peak = Math.max(peak, rows.children.length)
    assert.ok(rows.children.length <= Math.ceil(list.clientHeight/resultRowHeight)+3)
    assert.equal(rows.children[0].getAttribute('aria-setsize'), String(entries.length))
  }
  assert.equal(peak, Math.ceil(list.clientHeight/resultRowHeight)+3)
  t.diagnostic(`${peak} result rows maximum from ${entries.length} records in the ${list.clientHeight}px fixture viewport.`)
  assert.ok(document.activeElement === search, 'Key-open focuses search')
  s.$('menu').hidden = false
  s.reset()
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'pointermove', 'keydown', 'contextmenu', 'input', 'change', 'click']) {
    assert.ok(gesture(s, type, search).stopped, type)
  }
  assert.equal(s.$('menu').hidden, false)
  assert.deepEqual(s.sceneCalls, [])
  assert.deepEqual(s.sent, [])
  assert.deepEqual(settings.writes, [])
  query('world.speed')
  assert.ok(gesture(s, 'keydown', search, {key: 'ArrowDown'}).defaultPrevented)
  assert.ok(document.activeElement === list, 'Result list receives focus')
  for (const key of ['Home', 'End', 'ArrowUp', 'PageDown']) gesture(s, 'keydown', list, {key})
  assert.ok(list.getAttribute('aria-activedescendant'))
  assert.ok(gesture(s, 'keydown', list, {key: 'Escape'}).defaultPrevented)
  assert.ok(document.activeElement === s.$('world'), 'Focus returns to Studio')
  assert.equal(settings.subscriptions.size, 0)
})

test('focus handoff releases game movement and still passes keyup to Studio', async () => {
  const {s, search} = await openStudio()
  s.room.h.inside = true
  s.$('world').focus()
  s.reset()
  s.key('KeyW')
  assert.deepEqual(s.sent, [['keys', ['KeyW']]])
  search.focus()
  gesture(s, 'focusin', search, {relatedTarget: s.$('world')})
  assert.deepEqual(s.sent.at(-1), ['keys', []])
  assert.equal(gesture(s, 'keyup', search, {code: 'KeyW'}).stopped, false)
  s.$('world').focus()
  s.key('KeyD')
  assert.deepEqual(s.sent, [['keys', ['KeyW']], ['keys', []], ['keys', ['KeyD']]])
})

test('the editor arms, preserves newer drafts and retires receipts on newer values', async () => {
  const {s, settings, detail, query} = await openStudio({effects: .5})
  const enter = input => gesture(s, 'keydown', input, {key: 'Enter'})
  query('world.speed')
  const input = label(detail, 'New value for World speed')
  assert.ok(input, detail.textContent)
  assert.match(detail.textContent, /Read back from the world at tick 40/)
  assert.deepEqual([input.type, input.min, input.max, input.step, input.value], ['number', .1, 10, .1, '1'])
  input.value = '3'
  input.oninput()
  enter(input)
  assert.equal(settings.writes.length, 0)
  assert.match(detail.textContent, /Press Apply again to confirm/)
  gesture(s, 'keydown', input, {key: 'Enter', repeat: true})
  assert.equal(settings.writes.length, 0)
  enter(input)
  assert.deepEqual(settings.writes, [['world.sim', {speed: 3}, {expectedRevision: 0}]])
  input.value = '4'
  input.oninput()
  settings.answer({ok: true, code: 'applied', ownerEpoch: 'fixture', appliedTick: 41, revisionAfter: 1, effective: {speed: 3}})
  await turn()
  assert.match(detail.textContent, /Acknowledged. Waiting for readback/)
  assert.doesNotMatch(detail.textContent, /Applied at tick/)
  settings.publish('world.sim', {speed: 3}, 1, 1, 41)
  assert.equal(input.value, '4')
  assert.match(detail.textContent, /Applied at tick 41.*Confirmed by world readback/)
  settings.publish('world.sim', {speed: 5}, 2, 2, 42)
  assert.equal(input.value, '4')
  assert.match(detail.textContent, /The world changed to 5 meanwhile/)
  assert.doesNotMatch(detail.textContent, /Applied at tick/)
  enter(input)
  assert.equal(settings.writes.length, 1)
  enter(input)
  assert.deepEqual(settings.writes.at(-1), ['world.sim', {speed: 4}, {expectedRevision: 2}])
  settings.answer({ok: false, code: 'stale_revision'})
  await turn()
  assert.match(detail.textContent, /Change refused.*The world changed first/)
  assert.equal(input.value, '4')

  query('settings.powers.jump')
  const toggle = label(detail, 'New value for Jumping')
  assert.ok(toggle, detail.textContent)
  const before = settings.writes.length
  toggle.click()
  assert.ok(gesture(s, 'keydown', toggle, {key: 'Enter', repeat: true}).defaultPrevented)
  assert.equal(settings.writes.length, before)
  toggle.click()
  assert.deepEqual(settings.writes.at(-1), ['world.settings', {powers: {jump: false}}, {expectedRevision: 0}])
  settings.answer({ok: false, code: 'no_effect'})
  await turn()
  query('cmd.quit')
  const show = detail.querySelector('.dock-show')
  assert.equal(show?.textContent, 'Show me', detail.textContent)
  s.reset()
  show.click()
  assert.match(s.$('quit').style.outline, /2px/)
  assert.deepEqual(s.sent, [])
  query('world.save')
  const showSave = detail.querySelector('.dock-show')
  assert.equal(showSave?.textContent, 'Show me', detail.textContent)
  const setTimer = globalThis.setTimeout
  let removeRing
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay !== 2000) return setTimer(callback, delay, ...args)
    removeRing = callback
    return 0
  }
  try { showSave.click() } finally { globalThis.setTimeout = setTimer }
  assert.equal(s.$('panel').dataset.id, 'settings')
  const save = [...s.$('panel').querySelectorAll('button')].find(button => /2px/.test(button.style.outline ?? ''))
  assert.equal(save?.textContent, 'Save now')
  assert.match(save?.style.outline, /2px/)
  assert.deepEqual(s.sent, [])
  assert.equal(typeof removeRing, 'function')
  removeRing()
  assert.doesNotMatch(save.style.outline ?? '', /2px/)
  query('physics advance cap')
  assert.doesNotMatch(detail.textContent, /\b(?:null|undefined|NaN)\b/)
  query('settings.wishes')
  assert.match(detail.textContent, /No behavior-changing owner route was found/)
  for (const id of ['prefs.crewWidth', 'prefs.follow', 'prefs.layouts', 'prefs.sideWidth', 'prefs.who']) {
    query(id)
    assert.match(detail.textContent, /Cannot be read here/, id)
    assert.doesNotMatch(detail.textContent, /This window.s current value/, id)
  }
  settings.publish('world.settings', {goal: {mode: 'builds', now: 7}, poll: 60, motion: {width: 512}}, 2, 2, 42)
  s.room.s.show = {goal: {mode: 'builds', now: 15}}
  s.callbacks.snapshot(s.room.s)
  query('settings.goal.now')
  assert.match(detail.textContent, /Current: 7 · Building count: 15/)
  s.room.s.show.goal.now = 16
  s.callbacks.snapshot(s.room.s)
  assert.match(detail.textContent, /Current: 7 · Building count: 16/)
  for (const [id, value] of [['settings.poll', '60'], ['settings.motion.width', '512']]) {
    query(id)
    assert.equal(detail.querySelector('input').value, value, id)
  }
})

test('Show me selects the original editor control inside its own panel', () => {
  const command = entries.find(row => row.id === 'build.editor.undo')
  assert.deepEqual(command.place, {page: 'editor', id: 'undo', shadow: true})
  const group = {open: false}
  const undo = {style: {outline: ''}, closest: name => name === 'details' ? group : null,
    click: () => assert.fail('Show me clicked Undo')}
  const panel = {querySelector(selector) {
    assert.equal(selector, '.editor-host > div')
    return {shadowRoot: {getElementById: id => id === 'undo' ? undo : null}}
  }}
  assert.equal(showCommand(command.place, {show: page => page === 'editor' ? panel : null}), true)
  assert.equal(group.open, true)
  assert.match(undo.style.outline, /2px/)
})

test('a compact Studio uses an edge band or a focusable stage overlay', async () => {
  const {s, settings, search} = await openStudio()
  const region = s.$('observer-dock')
  s.$('world').box = {left: 100, top: 70, width: 480, height: 550}
  s.$('cams').box = {left: 340, top: 80, width: 300, height: 40}
  s.frame()
  assert.ok(region.classList.contains('is-open'))
  const top = parseFloat(region.style.top), height = parseFloat(region.style.height)
  assert.ok(top >= 550*.5 && top+height <= 550)
  assert.ok(height >= 240 && height <= 550*.45)
  search.focus()
  s.$('world').box = {left: 100, top: 70, width: 320, height: 322}
  s.$('cams').box = {left: 100, top: 170, width: 320, height: 110}
  for (const dir of ['ltr','rtl']) {
    document.documentElement.dir=dir
    s.frame()
    assert.ok(region.classList.contains('dock-compact'),dir)
    assert.ok(!region.hidden)
    assert.equal(parseFloat(region.style.height),Math.floor(322*.45))
    assert.ok(s.$('observer-dock-panel'))
  }
  document.documentElement.dir='ltr'
  assert.equal(settings.subscriptions.size, 3)
  gesture(s, 'keydown', search, {key:'Escape'})
  assert.equal(settings.subscriptions.size, 0)
  assert.ok(!handle(s).disabled)
  assert.equal(handle(s).getAttribute('aria-label'), 'Control dock (covers the stage)')
  handle(s).focus(); handle(s).click()
  assert.ok(document.activeElement === s.$('observer-dock-panel').querySelector('.dock-search'))
})

test('R5-09 | a Studio field returning to its old value keeps its Studio provenance',async()=>{
  const {createDockControls}=await import('../web/hud/controls.js')
  const {createValueReader}=await import('../web/hud/dock-values.js')
  const room={live:true,role:'host',s:{}}, row=entries.find(item=>item.id==='world.speed')
  const controls=createDockControls({onChange(scope,receive){
    if(scope==='world.sim')receive({ownerEpoch:'owner',sampleSeq:1,ownerTick:10,revision:0,active:{speed:1}})
  }})
  const values=createValueReader(controls,()=>room,()=>({}),{getItem:()=>null})
  values.refresh()
  assert.deepEqual(values.read(row),{value:1,effective:undefined,source:'world',tick:10})
  for(const speed of [2,1]){
    room.h={settings:{speed}}
    controls.observe(room)
    assert.deepEqual(values.read(row),{value:speed,effective:undefined,source:'studio'})
  }
  controls.close()
})

test('R5-11 | voice preview navigation highlights the identified Voices button without playing it',()=>{
  const {place}=entries.find(row=>row.id==='resident.voice.preview')
  const button={style:{},closest:()=>null,getAttribute:()=> 'voice-preview',click:()=>assert.fail('Played voice')}
  const panel={querySelectorAll:selector=>selector==='[data-dock-control]'?[button]:[]}
  assert.equal(showCommand(place,{show:page=>page==='voices'?panel:null}),true)
  assert.match(button.style.outline,/2px/)
})
