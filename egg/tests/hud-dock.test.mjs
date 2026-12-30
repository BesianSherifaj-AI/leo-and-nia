import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {indexCatalogue, resultRowHeight, searchCatalogue} from '../web/hud/search.js'
import {settingsAddress} from '../web/hud/controls.js'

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
  handle(s).click()
  fetches[0].finish()
  await turn()
  s.frame()
  const panel = s.$('observer-dock-panel')
  assert.ok(panel?.querySelector('.dock-results'), s.root.querySelector('.observer-error')?.textContent)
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
    row('e', 'Teleport', {scope: 'device', category: 'Sound', apply: 'restart', risk: 'consequential', default: 'unknown'}),
    row('distant', 'Weather', {effect: 'old'})
  ], commands: [], readouts: []})
  assert.deepEqual(searchCatalogue(index, 'téLePort OLD').map(row => row.id), ['a', 'b', 'c'])
  assert.deepEqual(searchCatalogue(index, 'TELEPORT', {
    category: 'Sound', scope: 'window', apply: 'restart', risk: 'consequential', changed: true
  }, () => true).map(row => row.id), ['d'])
  assert.deepEqual(searchCatalogue(index, '', {changed: true}, row => ({a: 0, b: 'unknown', c: 2, e: 5})[row.id]).map(row => row.id), ['c'])
  assert.deepEqual(searchCatalogue(index, 'distant').map(row => row.id), ['distant'])
  assert.equal(searchCatalogue(entries, '').length, 1041)
  assert.equal(entries.filter(row => settingsAddress(row)).length, 50)
  assert.ok(entries.filter(row => row.scope === 'resident' || row.group === 'commands').every(row => !settingsAddress(row)))
})

test('HUD off and closed never load or subscribe; reopening aborts or reuses the catalogue; no shared storage writes', async () => {
  const s = await loadStudio()
  const fetches = catalogueFetch(), settings = settingsFixture(s)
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
  assert.equal(fetches.length, 0)
  assert.equal(settings.subscribed(), 0)
  s.writes.length = 0
  for (let i = 0; i < 4; i++) s.frame()
  assert.equal(s.writes.filter(write => s.$('observer-dock').contains(write.node)).length, 0)
  handle(s).click()
  assert.equal(fetches.length, 1)
  label(s.$('observer-dock'), 'Close control dock').click()
  assert.ok(fetches[0].signal.aborted)
  fetches[0].finish()
  await turn()
  assert.equal(settings.subscribed(), 0)
  handle(s).click()
  fetches[1].finish()
  await turn()
  assert.equal(settings.subscriptions.size, 3)
  s.layers().click()
  s.hud().querySelector('[aria-controls=observer-dock]').click()
  assert.equal(settings.subscriptions.size, 0)
  assert.equal(s.$('observer-dock').hidden, true)
  s.hud().querySelector('[aria-controls=observer-dock]').click()
  handle(s).click()
  assert.equal(fetches.length, 2)
  s.master().click()
  assert.equal(settings.subscriptions.size, 0)
  assert.equal(s.$('observer-dock-panel'), undefined)
  assert.deepEqual(settings.writes, [])
  assert.ok(writes.length && writes.every(key => key === 'egg.observer'))
})

test('the fixture draws only the visible results, gives the dock an excluded edge and isolates game events', async t => {
  const {s, settings, panel, search, list, rows, query} = await openStudio()
  const region = s.$('observer-dock'), picture = s.$('world').box, root = s.hud().box
  const left = root.left+parseFloat(region.style.left), top = root.top+parseFloat(region.style.top)
  const width = parseFloat(region.style.width), height = parseFloat(region.style.height)
  const right = left+width, bottom = top+height
  assert.ok(width > 0 && height > 0)
  assert.ok(right <= picture.left+picture.width*.175 || left >= picture.left+picture.width*.825 ||
    bottom <= picture.top+picture.height*.175 || top >= picture.top+picture.height*.825)
  for (const node of ['top', 'cams', 'tools', 'command'].map(s.$)) {
    const b = node.box
    assert.ok(right <= b.left || left >= b.left+b.width || bottom <= b.top || top >= b.top+b.height, node.id)
  }
  let peak = 0
  for (const offset of [0, 4001, 15362, 1041*resultRowHeight-list.clientHeight]) {
    list.scrollTop = offset
    list.onscroll()
    peak = Math.max(peak, rows.children.length)
    assert.ok(rows.children.length <= Math.ceil(list.clientHeight/resultRowHeight)+3)
    assert.equal(rows.children[0].getAttribute('aria-setsize'), '1041')
  }
  t.diagnostic(`${peak} result nodes maximum from 1,041 records in the ${list.clientHeight}px fixture viewport.`)
  assert.equal(globalThis.document.activeElement, search)
  s.$('menu').hidden = false
  s.reset()
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'pointermove', 'keydown', 'keyup', 'input', 'change', 'click']) {
    assert.ok(gesture(s, type, search).stopped, type)
  }
  assert.equal(s.$('menu').hidden, false)
  assert.deepEqual(s.sceneCalls, [])
  assert.deepEqual(s.sent, [])
  assert.deepEqual(settings.writes, [])
  query('world.speed')
  assert.ok(gesture(s, 'keydown', search, {key: 'ArrowDown'}).defaultPrevented)
  assert.equal(document.activeElement, list)
  for (const key of ['Home', 'End', 'ArrowUp', 'PageDown']) gesture(s, 'keydown', list, {key})
  assert.ok(list.getAttribute('aria-activedescendant'))
  assert.ok(gesture(s, 'keydown', list, {key: 'Escape'}).defaultPrevented)
  assert.equal(document.activeElement, s.$('world'))
  assert.equal(settings.subscriptions.size, 0)
})

test('the selected option renders authoritative provenance and confirmation; page routes and commands stay inert', async () => {
  const {s, settings, panel, detail, query} = await openStudio({effects: .5})
  query('world.speed')
  const input = label(detail, 'New value for Time')
  assert.ok(input, detail.textContent)
  assert.match(detail.textContent, /Read back from the world at tick 40/)
  assert.deepEqual([input.type, input.min, input.max, input.step, input.value], ['number', .1, 10, .1, '1'])
  input.value = '3'
  input.oninput()
  assert.equal(settings.writes.length, 0)
  gesture(s, 'keydown', input, {key: 'Enter'})
  assert.deepEqual(settings.writes, [['world.sim', {speed: 3}, {expectedRevision: 0}]])
  assert.equal(input.value, '1')
  assert.match(detail.textContent, /Sent to the settings client/)
  settings.answer({ok: true, code: 'applied', ownerEpoch: 'fixture', appliedTick: 41, revisionAfter: 1, effective: {speed: 3}})
  await turn()
  assert.equal(input.value, '1')
  assert.match(detail.textContent, /Applied at tick 41.*Waiting for readback/)
  settings.publish('world.sim', {speed: 3}, 1, 1, 41)
  assert.equal(input.value, '3')
  assert.match(detail.textContent, /Applied at tick 41.*Confirmed by world readback/)
  input.value = '4'
  input.oninput()
  gesture(s, 'keydown', input, {key: 'Enter'})
  settings.answer({ok: false, code: 'stale_revision'})
  await turn()
  assert.match(detail.textContent, /Change refused.*The world changed first/)
  assert.equal(input.value, '3')
  const changed = panel.querySelector('input[type=checkbox]')
  changed.checked = true
  changed.onchange()
  assert.ok(panel.querySelector('.dock-result'))
  settings.publish('world.sim', {speed: 1}, 2, 2, 42)
  assert.match(detail.textContent, /No matching results/)
  changed.checked = false
  changed.onchange()
  query('prefs.audio.effects')
  assert.match(detail.textContent, /saved value/)
  assert.match(detail.textContent, /Change it in:.*Sound in this window/)
  assert.match(detail.textContent, /Not connected to this dock yet/)
  assert.equal(detail.querySelector('.dock-editor'), undefined)
  query('action.desk_calendar_cancel')
  assert.match(detail.textContent, /Destructive/)
  assert.match(detail.textContent, /Owner command/)
  assert.equal(detail.querySelector('.dock-editor'), undefined)
  query('settings.wishes')
  assert.match(detail.textContent, /Cannot be read here/)
  assert.match(detail.textContent, /No behavior-changing owner route was found/)
  assert.equal(settings.writes.length, 2)
})

test('a compact Studio uses an edge band and closes safely when no clear slot fits', async () => {
  const {s, settings, search} = await openStudio()
  const region = s.$('observer-dock')
  s.$('world').box = {left: 100, top: 70, width: 700, height: 550}
  s.$('cams').box = {left: 340, top: 80, width: 300, height: 40}
  s.frame()
  assert.ok(region.classList.contains('is-open'))
  const top = parseFloat(region.style.top), height = parseFloat(region.style.height)
  assert.ok(top+height <= 550*.175 || top >= 550*.825)
  search.focus()
  s.$('world').box = {left: 100, top: 70, width: 380, height: 260}
  s.frame()
  assert.equal(s.$('observer-dock-panel'), undefined)
  assert.equal(settings.subscriptions.size, 0)
  assert.equal(document.activeElement, s.$('world'))
})
