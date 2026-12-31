import {validateSettingsPatch} from '../settings-validation.js'
import {worldScopes} from '../settings-transaction.js'
import {isKnown, sameValue} from './search.js'

const routePrefix = 'settings.apply:'
const scalarTypes = new Set(['toggle', 'choice', 'number', 'text'])
const timeoutMs = 5000
export const clockFieldValue = hour => Number.isFinite(hour) ? Math.floor(hour*10)/10 : hour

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
      row.max_exclusive && value === row.max) ||
      row.type === 'choice' && !row.choices.includes(value) ||
      row.type === 'text' && (typeof value !== 'string' || value.length > row.max)) return {code: 'invalid_value'}
  const patch = member ? {[key]: {[member]: value}} : {[key]: value}
  if (scope === 'world.sky' && key === 'weather') patch.stay = value !== 'clear' && snapshot.active.stay
  if (scope === 'world.sky' && key === 'stay') patch.weather = snapshot.active.weather
  const code = validateSettingsPatch(scope, patch)
  return code ? {code} : {scope, patch}
}

export function createDockControls(client, {changed, connected = () => true,
  schedule = setTimeout, cancel = clearTimeout, remembered = new Map(), rows = new Map(), manual = false} = {}) {
  const fresh = new Set(), live = new Map(), fields = new Map(), observed = new Map(), reads = new Map(), stops = []
  const snapshots = remembered
  let active = true, transport, goalCount, requested = !manual

  function update(row, phase, fields = {}) {
    Object.assign(row, fields, {phase})
    changed?.(row.id)
  }

  function complete(row, snapshot) {
    const ack = row.ack
    if (row.phase !== 'acknowledged' || !ack || !snapshot || snapshot.ownerEpoch !== ack.ownerEpoch ||
        snapshot.revision < ack.revisionAfter || snapshot.ownerTick < (ack.appliedTick ?? ack.ownerTick) ||
        snapshot.sampleSeq <= row.base.sampleSeq) return
    const value = settingValue(row.address, snapshot.active)
    if (!isKnown(value)) return
    cancel(row.timer)
    const applied = settingValue(row.address, ack.effective)
    // The worker keeps the same sky revision while a running clock advances.
    // Any explicit time change gets a new revision, including the legacy control.
    const advanced = row.id === 'sky.hour' && Number.isFinite(applied) && value !== applied &&
      ack.effective.sync === false && snapshot.active.sync === false && snapshot.active.rate > 0
    if (snapshot.revision !== ack.revisionAfter || !sameValue(value, applied) && !advanced) {
      update(row, 'unconfirmed')
      return
    }
    update(row, 'confirmed', {value, tick: ack.appliedTick, revision: snapshot.revision, advanced,
      normalized: !sameValue(row.requested, applied)})
  }

  function receive(scope, snapshot) {
    if (!active) return
    const before = snapshots.get(scope)
    if (before?.ownerEpoch === snapshot.ownerEpoch && (snapshot.sampleSeq <= before.sampleSeq ||
        snapshot.revision < before.revision || snapshot.ownerTick < before.ownerTick)) return
    const pendingAck = [...rows.values()].find(row => row.address.scope === scope && row.phase === 'acknowledged')?.ack
    if (pendingAck?.ownerEpoch === snapshot.ownerEpoch && (snapshot.revision < pendingAck.revisionAfter ||
        snapshot.ownerTick < (pendingAck.appliedTick ?? pendingAck.ownerTick))) return
    snapshots.set(scope, snapshot)
    fresh.add(scope)
    live.delete(scope)
    fields.delete(scope)
    reads.delete(scope)
    for (const [id, row] of rows) {
      if (row.address.scope !== scope) continue
      if (row.phase === 'confirmed' && (row.ack.ownerEpoch !== snapshot.ownerEpoch ||
          !sameValue(row.value, settingValue(row.address, snapshot.active)))) rows.delete(id)
      else complete(row, snapshot)
    }
    changed?.()
  }

  function subscribe() {
    if (!requested || !connected()) return
    transport = client?.openDock ? client.openDock(receive, {status(scope, code) {
      reads.set(scope, code)
      changed?.()
    }}) : client
    if (!client?.openDock) for (const scope of worldScopes) {
      const stop = client?.onChange(scope, snapshot => receive(scope, snapshot))
      if (stop) stops.push(stop)
    }
  }
  subscribe()

  function startTimer(row) {
    cancel(row.timer)
    row.timer = schedule(() => {
      if (active && rows.get(row.id) === row) update(row, 'unconfirmed')
    }, timeoutMs)
  }

  async function apply(option, value) {
    const address = settingsAddress(option)
    if (!active || !address) return {ok: false, code: 'forbidden'}
    const latest = rows.get(option.id)
    const base = snapshots.get(address.scope)
    if (!base || !fresh.has(address.scope) || !connected() || !transport || pending(address.scope)) return {ok: false, code: 'unavailable'}
    const {scope, patch, code} = dockPatch(option, value, snapshot(option))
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
    fresh.delete(scope)
    startTimer(row)
    changed?.(row.id)
    let ack
    try { ack = await transport.apply(scope, patch, {expectedRevision: base.revision}) }
    catch { ack = {ok: false, code: 'outcome_unknown'} }
    if (!active || rows.get(row.id) !== row || row.phase !== 'sent') return ack
    if (!ack.ok) {
      cancel(row.timer)
      update(row, ['outcome_unknown', 'wrong_epoch'].includes(ack.code) ? 'unconfirmed' : 'refused', {code: ack.code})
    } else {
      update(row, 'acknowledged', {ack, tick: ack.appliedTick})
      startTimer(row)
      complete(row, snapshots.get(scope))
    }
    return ack
  }

  function pending(scope) {
    return [...rows.values()].some(row => row.address.scope === scope && ['sent', 'acknowledged'].includes(row.phase))
  }

  function scopeSnapshot(scope) {
    const base = snapshots.get(scope)
    return base && {...base, fresh: fresh.has(scope), fields: fields.get(scope),
      active: live.has(scope) ? {...base.active, ...live.get(scope)} : base.active}
  }
  function snapshot(row) { return scopeSnapshot(settingsAddress(row)?.scope) }

  function observe(room) {
    if (!active || !transport || !connected() || !room) return
    const {s, h} = room
    const sky = s?.sky
    const scopes = {
      'world.sim': {speed: h?.settings?.speed, paused: s?.paused},
      'world.settings': h?.settings,
      'world.sky': sky && {hour: sky.hour, rate: sky.rate, sync: sky.sync, lights: sky.lights,
        weather: sky.weather, stay: Number.isFinite(s.time) && (sky.until ?? 0)-s.time > 1e8}
    }
    const buildingCount = s?.show?.goal?.mode === 'builds' ? s.show.goal.now : undefined
    let updated = buildingCount !== goalCount
    goalCount = buildingCount
    for (const [scope, values] of Object.entries(scopes)) {
      if (!values) continue
      const before = observed.get(scope) ?? (fresh.has(scope) ? snapshots.get(scope)?.active : undefined)
      observed.set(scope, values)
      if (!before) continue
      for (const [key, value] of Object.entries(values)) {
        if (scope === 'world.settings' && key === 'speed' || !isKnown(value) || sameValue(before[key], value)) continue
        if (!live.has(scope)) live.set(scope, {})
        live.get(scope)[key] = value
        if (!fields.has(scope)) fields.set(scope, new Set())
        const updatedFields = fields.get(scope)
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          for (const [member, next] of Object.entries(value)) {
            if (!sameValue(before[key]?.[member], next)) updatedFields.add(key+'.'+member)
          }
        }
        updatedFields.add(key)
        if (scope !== 'world.sky' || key !== 'hour' || clockFieldValue(before[key]) !== clockFieldValue(value) ||
            rows.get('sky.hour')?.phase === 'confirmed') updated = true
      }
    }
    if (updated) {
      for (const [id, row] of rows) {
        if (row.phase === 'confirmed' && !sameValue(row.value, settingValue(row.address, scopeSnapshot(row.address.scope)?.active))) rows.delete(id)
      }
      changed?.()
    }
  }

  function disconnect() {
    transport?.close?.()
    transport = null
    for (const stop of stops.splice(0)) stop()
    fresh.clear()
    live.clear()
    fields.clear()
    reads.clear()
    observed.clear()
    goalCount = undefined
    for (const [id, row] of rows) {
      cancel(row.timer)
      if (['sent', 'acknowledged'].includes(row.phase)) row.phase = 'unconfirmed'
      else if (row.phase !== 'unconfirmed') rows.delete(id)
    }
  }

  function refresh(scope) {
    requested = true
    if (!transport) subscribe()
    else if (transport.refresh) transport.refresh(scope)
    else for (const key of scope ? [scope] : worldScopes) {
      Promise.resolve(transport.read?.(key)).then(result => { if (result) receive(key, result) })
    }
  }

  return {apply, snapshot, scopeSnapshot, observe, refresh, readStatus: row => reads.get(settingsAddress(row)?.scope), pending: row => pending(settingsAddress(row)?.scope),
    invalidate(next = client) { disconnect(); client = next; subscribe(); changed?.() },
    status: row => rows.get(row.id), isConnected: () => !!transport && connected(),
    close() { active = false; disconnect() }}
}
