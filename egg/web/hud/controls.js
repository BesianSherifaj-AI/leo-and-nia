import {validateSettingsPatch} from '../settings-validation.js'
import {worldScopes} from '../settings-transaction.js'
import {isKnown, sameValue} from './search.js'

const routePrefix = 'settings.apply:'
const scalarTypes = new Set(['toggle', 'choice', 'number', 'text'])
const timeoutMs = 5000

export function settingsAddress(row) {
  if (!row || row.group !== 'options' || row.scope !== 'world' || !row.route.startsWith(routePrefix)) return null
  const scope = row.route.slice(routePrefix.length)
  if (!worldScopes.includes(scope)) return null
  const parts = row.id.split('.')
  if (scope === 'world.sim' && parts[0] === 'world' && ['speed', 'paused'].includes(parts[1]) ||
      scope === 'world.sky' && parts[0] === 'sky' ||
      scope === 'world.settings' && parts[0] === 'settings' && parts[1] !== 'wishes') {
    return {scope, key: parts[1], member: parts[2]}
  }
  return null
}

export function settingValue(address, values) {
  const value = values?.[address.key]
  return address.member ? value?.[address.member] : value
}

export function controlProblem(row, snapshot) {
  if (!settingsAddress(row)) return 'unconnected'
  if (!scalarTypes.has(row.type)) return 'group'
  if (row.type === 'choice' && (!Array.isArray(row.choices) || !row.choices.length) ||
      row.type === 'number' && (!Number.isFinite(row.min) || !Number.isFinite(row.max)) ||
      row.type === 'text' && !Number.isSafeInteger(row.max)) return 'unknown_limits'
  if (row.id === 'sky.stay' && snapshot?.active.weather === 'clear') return 'clear_weather'
  if (row.id === 'settings.goal.now' && snapshot?.active.goal?.mode === 'builds') return 'manual_goal'
  return null
}

// Linked weather fields go through one owner revision. Changing time or rate
// lets the sky owner perform its documented clock-sync transition.
export function dockPatch(row, value, snapshot) {
  const address = settingsAddress(row)
  const problem = controlProblem(row, snapshot)
  if (problem) return {code: problem}
  const {key, member, scope} = address
  if (row.type === 'number' && (!Number.isFinite(value) || value < row.min || value > row.max ||
      row.id === 'sky.hour' && value === row.max) ||
      row.type === 'choice' && !row.choices.includes(value) ||
      row.type === 'text' && (typeof value !== 'string' || value.length > row.max)) return {code: 'invalid_value'}
  const patch = member ? {[key]: {[member]: value}} : {[key]: value}
  if (scope === 'world.sky' && key === 'weather') patch.stay = value !== 'clear' && snapshot.active.stay
  if (scope === 'world.sky' && key === 'stay') patch.weather = snapshot.active.weather
  const code = validateSettingsPatch(scope, patch)
  return code ? {code} : {scope, patch}
}

// The transport owns coalescing, operation IDs, revision checks and reconnect
// recovery. This adapter owns just the dock's display and its readback gate.
export function createDockControls(client, {changed, connected = () => true,
  schedule = setTimeout, cancel = clearTimeout} = {}) {
  const snapshots = new Map(), rows = new Map(), stops = []
  let active = true

  function update(row, phase, fields = {}) {
    Object.assign(row, fields, {phase})
    changed?.(row.id)
  }

  function complete(row, snapshot) {
    const ack = row.ack
    if (!ack || !snapshot || snapshot.ownerEpoch !== ack.ownerEpoch ||
        snapshot.revision < ack.revisionAfter || snapshot.ownerTick < (ack.appliedTick ?? ack.ownerTick) ||
        snapshot.sampleSeq <= row.base.sampleSeq && ack.code !== 'unchanged') return
    const value = settingValue(row.address, snapshot.active)
    if (!isKnown(value)) return
    cancel(row.timer)
    update(row, 'confirmed', {value, tick: ack.appliedTick,
      updated: !sameValue(value, settingValue(row.address, ack.effective)),
      normalized: !sameValue(row.requested, settingValue(row.address, ack.effective))})
  }

  for (const scope of worldScopes) {
    const stop = client?.onChange(scope, snapshot => {
      if (!active) return
      snapshots.set(scope, snapshot)
      for (const row of rows.values()) {
        if (row.address.scope === scope && row.phase !== 'confirmed') complete(row, snapshot)
      }
      changed?.()
    })
    if (stop) stops.push(stop)
  }

  function startTimer(row) {
    cancel(row.timer)
    row.timer = schedule(() => {
      if (active && rows.get(row.id) === row) update(row, 'timeout')
    }, timeoutMs)
  }

  async function apply(option, value) {
    const address = settingsAddress(option)
    if (!active || !address) return {ok: false, code: 'forbidden'}
    const latest = rows.get(option.id)
    const base = snapshots.get(address.scope)
    if (!base || !connected() || !client || latest?.phase === 'timeout') return {ok: false, code: 'unavailable'}
    const {scope, patch, code} = dockPatch(option, value, base)
    if (code) {
      // Keep a prior sent intent correlated if a second, invalid draft is rejected locally.
      if (latest && ['sent', 'acknowledged'].includes(latest.phase)) return {ok: false, code}
      rows.set(option.id, {id: option.id, address, phase: 'refused', code})
      changed?.(option.id)
      return {ok: false, code}
    }
    cancel(latest?.timer)
    const row = {id: option.id, address, base, requested: value, phase: 'sent'}
    rows.set(option.id, row)
    startTimer(row)
    changed?.(row.id)
    let ack
    try { ack = await client.apply(scope, patch, {expectedRevision: base.revision}) }
    catch { ack = {ok: false, code: 'unavailable'} }
    if (!active || rows.get(row.id) !== row) return ack
    if (!ack.ok) {
      cancel(row.timer)
      update(row, 'refused', {code: ack.code})
    } else {
      update(row, 'acknowledged', {ack, tick: ack.appliedTick})
      startTimer(row)
      complete(row, snapshots.get(scope))
    }
    return ack
  }

  return {apply, snapshot: row => snapshots.get(settingsAddress(row)?.scope),
    scopeSnapshot: scope => snapshots.get(scope),
    invalidate: () => snapshots.clear(),
    status: row => rows.get(row.id),
    isConnected: () => !!client && connected(),
    close() {
      active = false
      for (const stop of stops) stop()
      for (const row of rows.values()) cancel(row.timer)
      rows.clear()
      snapshots.clear()
    }}
}
