import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stepWorldPace} from '../web/pace.js'
import {createGraphics, pictureTier, resolveGraphics, shadowSteps} from '../web/graphics.js'
import {languages, msg, setLanguage} from '../web/lang.js'
import {indexCatalogue, searchCatalogue, searchText, searchWithCorrection} from '../web/hud/search.js'
import {controlProblem, settingsAddress} from '../web/hud/controls.js'

// Run the CLI's read-only check path in this process as well as checking its output.
process.argv.push('--check')
const {result, studioLabels, extraRecords} = await import('../../tools/hud/build-catalog.mjs')
process.argv.pop()
assert.deepEqual(result.failures, [], 'The generated catalogue and source checks must pass')
assert.equal(result.checks.length, 6)
for (const {name, covered, total, missing} of result.checks) {
  assert(total > 0, name + ' must inspect a nonempty source inventory')
  assert.equal(covered, total, name)
  assert.deepEqual(missing, [], name)
}

const getJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const catalog = getJson('../../docs/hud/catalog.json')
const runtime = getJson('../web/hud/catalog.json')
const optionFields = 'id label category menu_path scope type unit min max step choices default default_source owner validator readers writer message persist apply effect_probe reset undo depends_on conflicts_with permission confidence note route risk'
const commandFields = 'id label category trigger message handler arguments effect undo permission risk confidence note'
const runtimeFields = 'id label category menu_path aliases scope type unit min max step choices default route risk apply permission effect'
const optional = new Set('impact note translation_key studio_labels max_exclusive place'.split(' '))
const fields = {options: optionFields, commands: commandFields, readouts: optionFields, excluded: 'id label category kind reason'}
const ids = new Set()
const allowlist = new Set(result.settingKeys)
const sky = new Set(['hour', 'rate', 'sync', 'weather', 'stay', 'lights'])
for (const [group, required] of Object.entries(fields)) {
  for (const entry of catalog[group]) {
    assert(!ids.has(entry.id), 'Repeated catalogue ID ' + entry.id)
    ids.add(entry.id)
    for (const field of required.split(' ')) assert(Object.hasOwn(entry, field), entry.id + ' missing ' + field)
    if (entry.route?.startsWith('settings.apply:')) {
      if (entry.transaction_key) {
        assert(entry.route === 'settings.apply:world.sky' && sky.has(entry.transaction_key) ||
          entry.route === 'settings.apply:world.sim' && entry.transaction_key === 'paused', entry.id)
      } else {
        assert(allowlist.has(entry.setting_key), entry.id + ' uses a key outside god.js settings')
      }
    }
  }
  if (group === 'excluded') continue
  assert.deepEqual(runtime[group].map(entry => entry.id), catalog[group].map(entry => entry.id))
  for (const entry of runtime[group]) {
    assert.deepEqual(Object.keys(entry).filter(key => !optional.has(key)), runtimeFields.split(' '), entry.id)
  }
}
for (const key of allowlist) {
  const id = 'settings.' + key
  assert(catalog.options.some(entry => entry.setting_key === key && (entry.id === id || entry.aliases.includes(id))), id)
}
for (const entry of catalog.options.filter(entry => entry.id.startsWith('resident.mood.'))) assert.equal(entry.route, 'none', entry.id)

const catalogueIndex = indexCatalogue(runtime)
const search = (label, index = catalogueIndex) => searchCatalogue(index, label)
const studio = studioLabels(new URL('../../', import.meta.url))
assert.ok(studio.sites.length > 300)
assert.ok(!runtime.readouts.some(row => row.id.startsWith('studio.literal.')))
const face = extraRecords.filter(row => row.id.startsWith('resident.face.test.'))
assert.equal(face.length, 23)
for (const row of [...face,...extraRecords.filter(row => row.id.startsWith('original.'))]) {
  assert.ok(search(row.label).some(result => result.id === row.id),row.label)
  assert.equal(row.route,'none')
}
assert.equal(searchWithCorrection(catalogueIndex,'gravtiy').correction,'gravity')
for (const [id,key,value] of [['physics.gravity','unit','m/s²'],['board.speed','unit','×'],
  ['brush.data','unit',null],['plan.argument.deltaX','label','ΔX'],['plan.argument.deltaZ','label','ΔZ'],
  ['block.design.bouncy','label','Bounciness'],['block.design.seeThrough','label','See-through block']]) {
  assert.equal(catalogueIndex.find(row => row.id === id)?.[key],value,id)
}
assert.ok(search('restart').some(row => row.apply === 'restart'))
assert.ok(search('reload').some(row => row.apply === 'reload'))
for (const [label, id] of [['Speed of everything', 'world.speed'], ['Show the landscape', 'world.scenery'],
  ['Remember this model', 'mind.pinned'], ['collision', 'physics.collider'], ['friction', 'physics.collider'], ['mass', 'physics.objectMass']]) {
  assert.ok(search(label).some(row => row.id === id), label + ' must find ' + id)
}
assert.match(search('collision').find(row => row.id === 'physics.collider').effect, /physics\.js.*0\.7.*0\.06.*1\/60/)
assert.match(search('mass').find(row => row.id === 'physics.objectMass').effect, /weight\.js.*650.*24.*0\.3/)
assert.ok(catalogueIndex.every(row => Array.isArray(row.aliases)))
for (const key of ['enabled','labels','inspector','dock','diagnostics']) {
  const row = search('egg.observer').find(row => row.id === 'observer.'+key)
  assert.equal(row.group,'options')
  assert.equal(row.scope,'window')
}
for (const suffix of ['report','diagnose','timeline']) {
  const route = 'blackbox-'+suffix
  const row = search(route).find(row => row.id === 'http.'+route)
  assert.equal(row.group,'commands')
  assert.match(row.route,new RegExp(route))
  assert.equal(row.menu_path,'Studio > Recorder')
}
assert.deepEqual(catalogueIndex.find(row => row.id === 'resident.voice.preview').place,{page:'voices',control:'voice-preview'})
const syntheticAlias = indexCatalogue({options:[],commands:[],readouts:[{id:'fake',label:'Fallback',aliases:'unknown'}]})
assert.equal(syntheticAlias[0].search[1],'')
const edits = catalogueIndex.filter(row => settingsAddress(row) && !controlProblem(row))
assert.equal(edits.length, 47)
for (const row of edits) {
  assert.equal(row.risk, 'consequential', row.id)
  assert.ok(row.impact, row.id)
}
assert.equal(edits.filter(row => row.note?.startsWith('Known gap:')).length, 0)
assert.deepEqual(edits.filter(row => row.note?.startsWith('Behaviour proven: yes')).map(row => row.id).sort(),
  ['settings.approve', 'settings.powers.carry', 'settings.powers.run'])
globalThis.fetch = async url => ({ok: true, json: () => JSON.parse(readFileSync(url, 'utf8'))})
assert.equal(languages.length, 21)
for (const {code} of languages) {
  await setLanguage(code, {save: false})
  const translated = String(msg('Time'))
  const index = indexCatalogue(runtime, key => String(msg(key)))
  const worldSpeed = search(translated, index).find(row => row.id === 'world.speed')
  assert.ok(worldSpeed, code + ': ' + translated)
  assert.equal(worldSpeed.display, String(msg('World speed')))
  assert.ok(search('World speed', index).some(row => row.id === 'world.speed'), code)
  for (const word of ['Physics', 'Gravity']) assert.ok(search(String(msg(word)), index).length, code+': '+word)
  for (const row of index) for (const part of row.menu_path?.split(/\s*(?:>|\/)\s*/) ?? []) {
    for (const token of searchText(msg(part)).split(/\s+/).filter(Boolean))
      assert.ok(row.search[2].includes(token), code + ' ' + row.id + ' ' + token)
  }
}
await setLanguage('sq', {save:false})
assert.equal(String(msg('Director')),'Regjia')
assert.ok(search('Regjia', indexCatalogue(runtime, key => String(msg(key)))).some(row=>row.id === 'animals.name'))
await setLanguage('en', {save: false})

// These use pure production consumers and synthetic data. No worker or renderer starts.
const speed = catalog.options.find(entry => entry.id === 'world.speed')
const state = {settings: {[speed.setting_key]: speed.default}, stage: {active: true, speed: 1}}
function simulatedSeconds() {
  const dt = 0.05
  return Array.from({length: 20}, () => dt * stepWorldPace(state, dt)).reduce((sum, step) => sum + step, 0)
}
assert(Math.abs(simulatedSeconds() - 1) < 1e-9)
state.settings[speed.setting_key] = 4
assert(Math.abs(simulatedSeconds() - 4) < 1e-9)
state.settings[speed.setting_key] = speed.default
assert(Math.abs(simulatedSeconds() - 1) < 1e-9)

const prefs = {quality: 'mid'}
let picture
const graphics = createGraphics({prefs, apply() {
  picture = resolveGraphics(prefs).picture
  return {ok: true}
}})
const tier = {shadow: 2048, far: 1024}
assert(graphics.change('shadows', 'off').ok)
assert.deepEqual(pictureTier([tier], 0, 0, picture), shadowSteps.off)
assert(graphics.change('shadows', 'high').ok)
assert.deepEqual(pictureTier([tier], 0, 0, picture), shadowSteps.high)

console.log('HUD catalogue, runtime projection, all ' + studio.sites.length +
  ' Studio label sites, 21 languages, 47 risk decisions, and two isolated consumer probes passed.')
