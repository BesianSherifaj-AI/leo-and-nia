import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stepWorldPace} from '../web/pace.js'
import {createGraphics, pictureTier, resolveGraphics, shadowSteps} from '../web/graphics.js'

// Run the CLI's read-only check path in this process as well as checking its output.
process.argv.push('--check')
const {result} = await import('../../tools/hud/build-catalog.mjs')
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
  for (const entry of runtime[group]) assert.deepEqual(Object.keys(entry), runtimeFields.split(' '), entry.id)
}
for (const key of allowlist) {
  const id = 'settings.' + key
  assert(catalog.options.some(entry => entry.setting_key === key && (entry.id === id || entry.aliases.includes(id))), id)
}
for (const entry of catalog.options.filter(entry => entry.id.startsWith('resident.mood.'))) assert.equal(entry.route, 'none', entry.id)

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

console.log('HUD catalogue, runtime projection, and two isolated consumer probes passed.')
