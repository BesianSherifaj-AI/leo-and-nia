import {controls} from '../ui.js'
import {getLanguage, setLanguage} from '../lang.js'
import {isKnown, sameValue} from './search.js'

// Capture the actual Settings callbacks without mounting a second panel or
// starting its refreshers. In particular, this bypasses slider event throttling.
export function settingsCallbacks(make) {
  const fields = new Map(), ui = controls([])
  if (!make) return fields
  const capture = (label, get, set) => { if (label?.english) fields.set(label.english, {get, set}) }
  make({...ui,
    slider(label, spec) { capture(label, spec.get, spec.set); return ui.slider(label, spec) },
    toggle(label, get, set, note) { capture(label, get, set); return ui.toggle(label, get, set, note) },
    pick(label, choices, get, set, note) { capture(label, get, set); return ui.pick(label, choices, get, set, note) }
  })
  return fields
}

const settings = {
  'prefs.audio.master': 'Everything', 'prefs.audio.voice': 'Voices', 'prefs.audio.piano': 'Piano',
  'prefs.audio.effects': 'World sounds', 'prefs.audio.music': 'Background music',
  'prefs.quality': 'Picture quality', 'prefs.tags': 'Name tags here', 'prefs.guiRepair': 'Repaired layout',
  'prefs.speech': 'My language', 'prefs.sayNow': 'Send at once', 'prefs.liveMicDelay': 'Live microphone auto-send'
}
const preset = new Set(['graphics.step', 'prefs.quality'])
const graphics = ['step', 'detail', 'shadows', 'effects', 'surfaces', 'size', 'world', 'auto']
const layout = {'prefs.crewState': 'crew', 'prefs.sideState': 'side'}

export const adapterIds = [...Object.keys(settings), ...graphics.map(key => 'graphics.'+key),
  ...Object.keys(layout), 'prefs.clean', 'interface.language', 'studio.sound']

export function createPageAdapters(studio, recovery = {}) {
  const fields = settingsCallbacks(studio?.settings)
  const adapters = new Map()
  for (const [id, label] of Object.entries(settings)) {
    const field = fields.get(label)
    if (field) adapters.set(id, field)
  }
  if (studio?.graphics) for (const key of graphics) {
    const get = () => studio.graphics.get(key)
    adapters.set('graphics.'+key, {
      get: key === 'detail' ? () => {
        const detail = studio.picture?.()?.detail
        return detail?.asked === get() ? detail.drawn ?? get() : get()
      } : get,
      set: value => studio.graphics.change(key, value),
      ...(key === 'world' && {active: studio.activeWorld})
    })
  }
  if (adapters.has('prefs.tags')) adapters.get('prefs.tags').overridden = studio?.namesOverridden
  if (studio?.layout) for (const [id, key] of Object.entries(layout)) {
    adapters.set(id, {get: () => studio.layout.state(key), set: value => studio.layout.set(key, value)})
  }
  if (studio?.clean) adapters.set('prefs.clean', studio.clean)
  if (studio?.sound) adapters.set('studio.sound', studio.sound)
  adapters.set('interface.language', {get: getLanguage, set: setLanguage})

  const config = studio?.graphics
  const canRestore = row => preset.has(row.id) && recovery.saved && sameValue(config.snapshot(), recovery.applied)
  const read = row => {
    const adapter = adapters.get(row.id)
    const value = adapter?.get()
    return isKnown(value) ? {value, source: 'window', ...(adapter.overridden?.() && {overridden: true, active: false}), ...(adapter.active && {staged: true, active: adapter.active()})} : {}
  }
  async function write(row, value) {
    const adapter = adapters.get(row.id)
    const valid = row.type === 'toggle' ? typeof value === 'boolean' : row.type === 'choice' ? row.choices.includes(value) :
      row.type === 'number' && Number.isFinite(value) && value >= row.min && value <= row.max &&
      (!row.step || Math.abs((value-row.min)/row.step-Math.round((value-row.min)/row.step)) < 1e-7)
    if (!valid || !adapter || !isKnown(adapter.get())) return {ok: false, code: 'invalid_value'}
    try {
      if (preset.has(row.id) && config?.snapshot) {
        const before = config.snapshot()
        const result = adapter.set(value)
        const after = config.snapshot()
        if (!sameValue(before, after) && result !== false && result?.ok !== false) {
          if (!recovery.saved || !sameValue(before, recovery.applied)) recovery.saved = before
          recovery.applied = after
        }
        if (result === false || result?.ok === false || !sameValue(read(row).value, value)) return {ok: false, code: 'no_effect'}
        return {ok: true}
      }
      const result = await adapter.set(value)
      if (result === false || result?.ok === false || !sameValue(read(row).value, value)) return {ok: false, code: 'no_effect'}
      return {ok: true}
    } catch { return {ok: false, code: 'unavailable'} }
  }
  function restore(row) {
    if (!canRestore(row)) return false
    if (config.restore(recovery.saved)?.ok === false || !sameValue(config.snapshot(), recovery.saved)) return false
    recovery.saved = recovery.applied = null
    return true
  }
  return {read, write, canRestore, restore, has: row => adapters.has(row.id)}
}

export function adapterReason(row) {
  if (row.id === 'prefs.layouts') return 'Layout presets also switch cameras and can update the world’s peek feed. Use the original Layouts menu.'
  if (row.id === 'prefs.liveMic') return 'Use the original microphone switch to control device permission and recording.'
  if (row.id === 'prefs.crewWidth' || row.id === 'prefs.sideWidth') return 'The Studio owns panel widths through the resize grip.'
  if (row.id.startsWith('mind.')) return 'Model controls can change the linked service or its memory allocation. Use the Mind panel.'
  if (/^(Director|Private Director|Computer|Egg desktop|Stream|Game screen)\b/.test(row.menu_path ?? '')) return 'This setting belongs to another window or device.'
  if (/^(block\.|build\.|plan\.|preview\.|brush\.|form\.|board\.)/.test(row.id)) return 'Use the original tool, where the active selection, preview or draft determines what this edits.'
  if (row.route.startsWith('command:')) return 'The original control can send a command or call a service.'
  return 'This control has no standalone Studio setter that the dock can call safely.'
}
