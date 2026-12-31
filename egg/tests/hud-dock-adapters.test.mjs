import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {adapterIds, createPageAdapters, settingsCallbacks} from '../web/hud/adapters.js'
import {indexCatalogue} from '../web/hud/search.js'
import {getLanguage,msg} from '../web/lang.js'

const entries = indexCatalogue(JSON.parse(readFileSync(new URL('../web/hud/catalog.json', import.meta.url))))
const wanted = {
  'prefs.audio.master': .45, 'prefs.audio.voice': .45, 'prefs.audio.piano': .45,
  'prefs.audio.effects': .45, 'prefs.audio.music': .45, 'prefs.quality': 'high',
  'prefs.tags': false, 'prefs.guiRepair': true, 'prefs.speech': 'de', 'prefs.sayNow': true,
  'prefs.liveMicDelay': 3000, 'graphics.step': 'low', 'graphics.detail': 3,
  'graphics.shadows': 'off', 'graphics.effects': 'off', 'graphics.surfaces': 'off',
  'graphics.size': 'small', 'graphics.world': 'simple', 'graphics.auto': false,
  'prefs.crewState': 'closed', 'prefs.sideState': 'closed', 'prefs.clean': true,
  'interface.language': 'de', 'studio.sound': true
}

export async function probeAdapters() {
  const hook = registerHooks({load(url, context, next) {
    const result = next(url, context)
    if (!url.includes('/egg/web/app.js?fixture=')) return result
    const source = String(result.source)
      .replace('dockStudio:()=>', 'dockStudio:globalThis.dockTestBridge=()=>')
    assert.notEqual(source, String(result.source), 'capture the actual Studio adapter bridge')
    return {...result, source: source + `
      // Use the simulated devices supplied by the existing Studio fixture.
      sound.set=()=>{};sound.start=()=>{}
      liveMic.delay=value=>{prefs.liveMicDelay=value;app.keep()}
    `}
  }})
  let s
  try { s = await loadStudio() } finally { hook.deregister() }
  globalThis.fetch = async url => {
    assert.equal(new URL(url).protocol, 'file:')
    return {ok: true, json: () => JSON.parse(readFileSync(url, 'utf8'))}
  }
  const page = globalThis.dockTestBridge()
  delete globalThis.dockTestBridge
  const adapters = createPageAdapters(page), controls = settingsCallbacks(page.settings)
  const originalLabels = {
    master: 'Everything', voice: 'Voices', piano: 'Piano', effects: 'World sounds', music: 'Background music',
    quality: 'Picture quality', tags: 'Name tags here', guiRepair: 'Repaired layout', speech: 'My language',
    sayNow: 'Send at once', liveMicDelay: 'Live microphone auto-send'
  }
  function consumer(row) {
    const [group, key] = row.id.split('.')
    if (group === 'graphics') return [() => page.graphics.get(key), 'Studio Graphics getter']
    if (group === 'interface') return [getLanguage, 'Studio language dictionary']
    if (row.id === 'studio.sound') return [() => s.$('sound').getAttribute('aria-pressed') === 'true', 'Top-bar sound switch']
    if (key === 'clean') return [() => document.body.classList.contains('clean'), 'Studio hide-panels state']
    if (['sideState', 'crewState'].includes(key)) return [() => page.layout.state(key.slice(0, -5)), 'Studio Layout state']
    return [controls.get(originalLabels[row.id.split('.').at(-1)]).get, 'Original Studio Settings getter']
  }
  const results = []
  assert.deepEqual(Object.keys(wanted).sort(), [...adapterIds].sort())
  s.reset()
  for (const id of adapterIds) {
    const row = entries.find(item => item.id === id)
    const [get, probe] = consumer(row)
    const actual = get()
    assert.equal(adapters.read(row).value, actual, id)
    const next = actual !== wanted[id] && (row.type !== 'choice' || row.choices.includes(wanted[id])) ? wanted[id]
      : row.type === 'toggle' ? !actual : row.type === 'choice' ? row.choices.find(value => value !== actual) : row.min
    assert.notEqual(next, actual, id)
    assert.deepEqual(await adapters.write(row, next), {ok: true}, id)
    const reading = adapters.read(row)
    assert.equal(reading.value, next, id)
    assert.equal(get(), next, id)
    if (id === 'graphics.world') {
      assert.equal(reading.staged, true)
      assert.equal(reading.active, actual)
    }
    assert.deepEqual(await adapters.write(row, actual), {ok: true}, id)
    assert.equal(get(), actual, id)
    results.push({id, actual, next, readback: reading.value, active: reading.active, restored: get(), risk: row.risk, probe})
  }
  assert.deepEqual(s.sent, [])
  return results
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  test('each dock adapter invokes its original Studio setter and reads that state back', async () => {
    assert.equal((await probeAdapters()).length, adapterIds.length)
  })

  test('R5-04 ? either preset can restore the same saved custom graphics after reopening',async()=>{
    const {createGraphics}=await import('../web/graphics.js')
    const prefs={quality:'mid'}, configuration=createGraphics({prefs,save(){},apply(){return {ok:true}}})
    configuration.set('detail',3)
    configuration.set('shadows','off')
    configuration.set('world','simple')
    const original=configuration.snapshot(), recovery={}
    const setting=entries.find(row=>row.id==='prefs.quality'), step=entries.find(row=>row.id==='graphics.step')
    const page={graphics:configuration,settings:ui=>ui.pick(msg('Picture quality'),['mid','high'],()=>prefs.quality,v=>configuration.step(v==='mid'?'medium':v))}
    for (const [first,second] of [[setting,step],[step,setting]]) {
      const open=createPageAdapters(page,recovery)
      assert.deepEqual(await open.write(first,'high'),{ok:true})
      const reopened=createPageAdapters(page,recovery)
      assert.deepEqual(await reopened.write(second,second===step?'medium':'mid'),{ok:true})
      assert.notDeepEqual(configuration.snapshot(),original)
      assert.ok(reopened.restore(second))
      assert.deepEqual(configuration.snapshot(),original)
    }
  })

  test('R5-15 ? saved name tags retain their value alongside the effective HUD override',()=>{
    const row=entries.find(row=>row.id==='prefs.tags')
    const dock=createPageAdapters({settings:ui=>ui.toggle(msg('Name tags here'),()=>true,()=>{}),namesOverridden:()=>true})
    assert.deepEqual(dock.read(row),{value:true,active:false,overridden:true,source:'window'})
  })
}
