import {readGraphics, stepOf} from '../graphics.js'
import {settingsAddress, settingValue} from './controls.js'
import {isKnown, sameValue} from './search.js'

const prefsKeys = {
  'prefs.audio.effects': 'effects', 'prefs.audio.master': 'master', 'prefs.audio.music': 'music',
  'prefs.audio.piano': 'piano', 'prefs.audio.voice': 'voice', 'prefs.guiRepair': 'guiRepair',
  'prefs.panel': 'panel', 'prefs.quality': 'quality', 'prefs.tags': 'tags', 'prefs.speech': 'speech',
  'prefs.sayNow': 'sayNow', 'prefs.liveMic': 'liveMic', 'prefs.liveMicDelay': 'liveMicDelay',
  'prefs.layouts': 'layouts', 'prefs.crewWidth': 'crewWidth', 'prefs.sideWidth': 'sideWidth'
}
const graphicsKeys = new Set(['auto', 'detail', 'effects', 'shadows', 'size', 'step', 'surfaces', 'world', 'base', 'chosen'])

export function createValueReader(controls, connection, windowState, storage, adapters) {
  let saved, state, graphicsState, world, host
  function refresh() {
    try { saved = JSON.parse(storage.getItem('egg')) } catch { saved = null }
    state = windowState?.()
    graphicsState = state?.prefs && readGraphics(state.prefs)
    const room = connection()
    world = room?.live && room.role === 'host' ? room.s : undefined
    host = world && room.h
  }
  function read(row) {
    if (adapters?.has(row)) return adapters.read(row)
    const address = settingsAddress(row)
    if (address || row.id === 'settings.wishes') {
      const snapshot = address ? controls.snapshot(row) : controls.scopeSnapshot('world.settings')
      const value = address ? settingValue(address, snapshot?.active) : snapshot?.active?.wishes
      if (isKnown(value)) {
        const effective = row.id === 'settings.goal.now' && snapshot.active.goal?.mode === 'builds' &&
          world?.show?.goal?.mode === 'builds' ? world.show.goal.now : undefined
        const field = address?.member ? address.key+'.'+address.member : address?.key ?? 'wishes'
        const source = !snapshot.fresh ? 'stale' : snapshot.fields?.has(field) ? 'studio' : 'world'
        return {value, effective, source, ...(source === 'world' && {tick: snapshot.ownerTick})}
      }
      return {}
    }
    if (row.scope === 'world' || row.scope === 'stage') {
      const known = {
        'animals.enabled': world?.wildlife?.enabled, 'wildlife.enabled': world?.wildlife?.enabled,
        'place.name': host?.place?.name, 'place.latitude': host?.place?.lat, 'place.longitude': host?.place?.lon,
        'world.door.locked': world?.locked, 'world.scenery': world?.scenery,
        'mind.pinned': state?.pinned
      }
      const field = row.id.startsWith('stage.') ? row.id.slice(6) : ''
      const value = ['active', 'backdrop', 'beat', 'bpm', 'camera', 'light', 'marks', 'speed'].includes(field)
        ? world?.stage?.[field] : known[row.id]
      return isKnown(value) ? {value, source: 'studio'} : {}
    }
    if (row.scope !== 'window' && row.scope !== 'device') return {}
    const observer = row.id.startsWith('observer.') ? state?.observer?.[row.id.slice(9)] : undefined
    if (typeof observer === 'boolean') return {value: observer, source: 'window'}
    const prefs = state?.prefs
    const key = prefsKeys[row.id], graphics = row.id.split('.')[1]
    if (prefs && key) {
      const value = prefs[key]
      return isKnown(value) ? {value, source: Object.hasOwn(saved ?? {}, key) && sameValue(saved[key], value) ? 'saved' : 'window'} : {}
    }
    if (prefs && row.id.startsWith('graphics.') && row.id.split('.').length === 2 && graphicsKeys.has(graphics)) {
      const value = graphics === 'step' ? stepOf(graphicsState) : graphics === 'base' ? prefs.quality : graphicsState[graphics]
      const stored = saved?.graphics?.base === prefs.quality && Object.hasOwn(saved?.graphics ?? {}, graphics) &&
        sameValue(saved.graphics[graphics], value)
      return isKnown(value) ? {value, source: stored ? 'saved' : 'configured'} : {}
    }
    const known = {
      'view.camera': state?.view, 'prefs.follow': state?.following,
      'prefs.who': state?.who, 'prefs.clean': state?.clean, 'studio.sound': state?.speaker,
      'graphics.detail.drawn': state?.picture?.detail?.drawn,
      'prefs.recipient': state?.recipient, 'prefs.crewState': state?.crew, 'prefs.sideState': state?.side
    }
    if (row.id.startsWith('brush.') || row.id.startsWith('form.')) {
      const [group, field] = row.id.split('.')
      const value = state?.[group]?.[field]
      return isKnown(value) ? {value, source: 'window'} : {}
    }
    return isKnown(known[row.id]) ? {value: known[row.id], source: 'window'} : {}
  }
  return {read, refresh}
}
