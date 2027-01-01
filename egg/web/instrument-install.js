import {isMachine} from './circuits.js'
import {bounds,denied} from './locks.js'
import {lights} from './machineKit.js'
import {installMeter} from './world/meter-install.js'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const own = (value,key) => Object.hasOwn(value ?? {},key) ? value[key] : undefined
const point = value => [value?.x,value?.y,value?.z].every(Number.isFinite)
const available = value => point(value) && !value.hidden && !value.lost
const finished = t => Array.isArray(t?.parts) && t.parts.length > 0 && t.done === t.parts.length
const passiveProp = t => t.size === 'hand' && !t.big && !isMachine(t) && !t.food && !t.benchKind && !t.does?.length
const validId = value => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) && !Object.hasOwn(Object.prototype,value)
const compassPart = t => t.compassPart === 'reader' || t.compassPart === 'coil'
const refuse = text => ({ok:false,text})

function indexThings(s) {
  const things = new Map()
  for (const t of s.things) {
    if (validId(t?.id)) things.set(t.id,things.has(t.id) ? null : t)
  }
  return things
}

function availableThing(s,t) {
  if (!finished(t)) return false
  return available(t.big && !Object.hasOwn(s.items ?? {},t.id) ? t : own(s.items,t.id))
}

function litLamp(s,t,p) {
  const d = own(s.work?.devices,t.id), signal = own(d?.signals,p.id), pose = own(d?.pose,p.id)
  if (signal?.powered !== true || !Number.isFinite(signal.lit) || signal.lit <= 0 ||
      !Number.isFinite(signal.lumens) || signal.lumens <= 0) return false
  if (d.physics && !['running','held'].includes(d.physics)) return false
  if (pose || d.physics) return point(pose)
  return Array.isArray(p.at) && p.at.length === 3 && p.at.every(Number.isFinite) && Number.isFinite(t.yaw ?? 0)
}

function editableMeter(meter) {
  if (meter === undefined) return true
  if (!record(meter) || meter.version !== 1 || !validId(meter.readerItem)) return false
  const tone = meter.tone
  return tone === undefined || record(tone) && validId(tone.thing) && validId(tone.part) &&
    Number.isInteger(tone.note) && tone.note >= 0 && tone.note <= 24 && Number.isFinite(tone.dbAt1m)
}

// The authenticated owner route supplies placed IDs. The meter installer owns the binding and save.
export function instrumentCommand(s,op,request) {
  if (op !== 'meter-install') return refuse('Use the meter installation command.')
  if (!Array.isArray(s?.things) || !record(request) || !validId(request.readerItem)) return refuse('Choose a placed meter prop.')
  if (!validId(request.lamp?.thing) || !validId(request.lamp.part)) return refuse('Choose a placed lamp part.')
  const things = indexThings(s)
  for (const id of [request.readerItem,request.lamp.thing]) {
    const t = things.get(id)
    if (!availableThing(s,t)) return refuse('Choose an available, finished prop for '+id+'.')
    if (compassPart(t)) return refuse('Choose props outside the compass and console rigs.')
    const lock = denied(s,'You',bounds(s,t),id)
    if (lock) return refuse(lock)
  }
  const lamp = things.get(request.lamp.thing)
  if (lamp.parts.filter(p=>p?.id === request.lamp.part).length > 1) return refuse('Choose an unambiguous lamp part.')
  return installMeter(s,request)
}

// The owner picker gets IDs and names only. Current signals and calibration
// stay in the world, and command submission revalidates the selected objects.
export function instrumentChoices(s) {
  const readers = [],lamps = [],choices = {readers,lamps}
  const sim = s?.worldSim, meter = sim?.environmentMeter
  if (!Array.isArray(s?.things) || sim !== undefined && (!record(sim) || sim.version !== 1) || !editableMeter(meter)) return choices
  const reserved = new Set([sim?.compass?.readerItem])
  if (Array.isArray(sim?.compass?.coils)) for (const row of sim.compass.coils) reserved.add(row?.thing)
  for (const rig of Object.values(sim?.consoleLinks ?? {})) {
    for (const id of Object.values(rig?.devices ?? {})) reserved.add(id)
  }

  for (const [id,t] of indexThings(s)) {
    if (reserved.has(id) || !availableThing(s,t) || compassPart(t) || denied(s,'You',bounds(s,t),id)) continue
    const name = t.name || id
    if (passiveProp(t) && (!meter || meter.readerItem === id)) readers.push({id,name})
    if (!isMachine(t)) continue

    const parts = new Map()
    for (const p of t.parts) if (validId(p?.id)) parts.set(p.id,parts.has(p.id) ? null : p)
    for (const [part,p] of parts) {
      if (p && lights.has(p.kind) && p.kind !== 'laser' && litLamp(s,t,p)) lamps.push({thing:id,part,name})
    }
  }
  return choices
}
