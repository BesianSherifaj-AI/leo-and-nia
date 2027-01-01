import {readCompassDeg} from './compass-reading.js'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const vector = value => [value?.x, value?.y, value?.z].every(Number.isFinite)

// Mechanics saves the part's local-to-world rotation alongside its centre in metres.
function worldAxis(pose, axis) {
  if (!vector(pose) || !vector(axis)) return null
  const {qx, qy, qz, qw} = pose
  if (![qx, qy, qz, qw].every(Number.isFinite)) return null
  const length = Math.hypot(qx, qy, qz, qw)
  if (Math.abs(length - 1) > .001) return null
  const x = qx / length, y = qy / length, z = qz / length, w = qw / length
  const tx = 2 * (y * axis.z - z * axis.y)
  const ty = 2 * (z * axis.x - x * axis.z)
  const tz = 2 * (x * axis.y - y * axis.x)
  return {x: axis.x + w * tx + y * tz - z * ty,
    y: axis.y + w * ty + z * tx - x * tz, z: axis.z + w * tz + x * ty - y * tx}
}

// A magnet nobody calibrated makes the needle worthless near it. From this distance on even a strong
// one moves it by less than a degree, and it is left out.
const FAR_M = 3
function farAway(s, thing, part, reader) {
  const at = [s.work?.devices?.[thing.id]?.pose?.[part.id], s.items?.[thing.id], thing].find(vector)
  return !!at && Math.hypot(at.x - reader.x, at.y - reader.y, at.z - reader.z) > FAR_M
}

// Optional host configuration in worldSim.compass: {version:1, readerItem, coils}.
// Each coil names its thing and part and supplies turns, areaM2, minDistanceM and a
// localNorthAxis for positive current. The solver owns current, position and rotation.
export function heldCompassDeg(s, who) {
  const config = s.worldSim?.compass
  if (s.worldSim?.version !== 1 || config?.version !== 1 || !Array.isArray(config.coils)) return null
  const person = s.people?.[who], id = config.readerItem
  if (!person || person.away || typeof id !== 'string' || !id || ![person.held, person.heldLeft].includes(id)) return null
  const reader = Object.hasOwn(s.items ?? {}, id) && s.items[id]
  if (!vector(reader) || reader.hidden || reader.lost || !Array.isArray(s.things)) return null

  // A coil that was taken out of the world acts on nothing.
  const coils = config.coils.filter(row => !record(row) || s.things.some(thing => thing?.id === row.thing))
  const sources = []
  for (const thing of s.things) {
    if (!Array.isArray(thing?.parts) || !(thing.done >= thing.parts.length)) continue
    for (const part of thing.parts) {
      if (part?.kind !== 'magnet') continue
      const matches = coils.filter(row => record(row) && row.thing === thing.id && row.part === part.id)
      if (!matches.length && farAway(s, thing, part, reader)) continue
      if (matches.length !== 1) return null
      const device = s.work?.devices?.[thing.id], item = s.items?.[thing.id]
      if (device?.physics !== 'running' || item?.hidden || item?.lost) return null
      const position = device.pose?.[part.id], row = matches[0]
      const northAxis = worldAxis(position, row.localNorthAxis)
      sources.push({position, calibration: {...row, kind: 'coil', northAxis}, signal: device.signals?.[part.id]})
    }
  }
  return sources.length === coils.length ? readCompassDeg(reader, sources) : null
}
