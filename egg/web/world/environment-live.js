import {lights} from '../machineKit.js'
import {isMachine} from '../circuits.js'
import {luxAt} from './lux.js'
import {levelAt} from './sound-level.js'

const point = value => [value?.x, value?.y, value?.z].every(Number.isFinite)

// The same place as controlPoint in workshop.js. Its own copy, because senses.js imports this file
// and must not pull in the workshop and the desk. environment-live.test.mjs compares the two.
function partPoint(s, thing, part) {
  const pose = s.work?.devices?.[thing.id]?.pose?.[part.id]
  if (pose) return pose
  const at = s.items?.[thing.id] ?? thing, [x, y, z] = part.at, yaw = thing.yaw || 0
  const c = Math.cos(yaw), n = Math.sin(yaw)
  return {x: at.x + x * c - z * n, y: at.y + y, z: at.z + x * n + z * c}
}

// Inspect one identified part, using the moving body's solved pose or the
// workshop's placement transform for a stationary machine.
function source(s, binding) {
  if (typeof binding?.thing !== 'string' || typeof binding.part !== 'string') return null
  const thing = s.things?.find(t => t.id === binding.thing)
  if (!isMachine(thing) || !Array.isArray(thing.parts) || thing.done !== thing.parts.length) return null
  const item = s.items?.[thing.id]
  if ((!item && !thing.big) || item?.hidden || item?.lost) return null
  const part = thing.parts.find(p => p?.id === binding.part)
  const device = s.work?.devices?.[thing.id], signal = device?.signals?.[binding.part]
  if (!part || !signal || (device.physics && device.physics !== 'running' && device.physics !== 'held')) return null
  if (!device.pose?.[part.id] && (device.physics || !point(item ?? thing) ||
      !Array.isArray(part.at) || part.at.length !== 3 || !part.at.every(Number.isFinite))) return null
  const at = partPoint(s, thing, part)
  return point(at) ? {at, part, signal} : null
}

function lampLine(s, meter, binding) {
  const lamp = source(s, binding)
  if (!lamp || !lights.has(lamp.part.kind) || lamp.part.kind === 'laser') return ''
  const {lumens,lit} = lamp.signal
  if (!(lumens > 0 && lit > 0) || !Number.isFinite(lumens) || !Number.isFinite(lit)) return ''
  const contribution = luxAt(s, meter, [{...lamp.at, lumens, lit:true}]).lamps
  return 'lamp contribution '+Math.round(contribution)+' lx'
}

function soundLine(s, meter, binding) {
  const emitter = source(s, binding)
  if (!emitter || !['speaker','buzzer'].includes(emitter.part.kind) || emitter.signal.powered !== true ||
      !Number.isInteger(binding.note) || binding.note < 0 || binding.note > 24 ||
      emitter.signal.note !== binding.note || !Number.isFinite(binding.dbAt1m)) return ''
  const {dbSpl} = levelAt(s, meter, [{...emitter.at, dbAt1m:binding.dbAt1m}])
  return 'tone contribution '+Math.round(dbSpl)+' dB SPL'
}

// Optional scene data: environmentMeter {version:1, readerItem, lamp?, tone?}.
// Both bindings name {thing, part}. A tone also specifies the reference note
// and its level at one metre. Ambient speech and music have no such calibration.
export function environmentObservation(s, name) {
  const config = s.worldSim?.environmentMeter
  if (s.worldSim?.version !== 1 || config?.version !== 1 || typeof config.readerItem !== 'string') return ''
  const person = s.people?.[name], focus = s.minds?.[name]?.focus
  const slot = focus === 'body:rightHand' ? 'held' : focus === 'body:leftHand' ? 'heldLeft' : null
  if (!slot || !person || person.away || person[slot] !== config.readerItem) return ''
  const meter = s.items?.[config.readerItem]
  if (!point(meter) || meter.hidden || meter.lost || !s.grid?.cells || !Number.isFinite(s.sky?.hour)) return ''
  const lines = []
  for (const [binding, read] of [[config.lamp, lampLine], [config.tone, soundLine]]) {
    if (!binding) continue
    try {
      const line = read(s, meter, binding)
      if (line) lines.push(line)
    } catch (e) {
      if (!(e instanceof RangeError)) throw e
    }
  }
  return lines.length ? ' Meter estimates '+lines.join(', ')+'.' : ''
}
