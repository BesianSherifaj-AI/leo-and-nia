import {device, isMachine, rotate} from '../circuits.js'
import {inside, near as shapesNear, topAt} from '../forms.js'
import {B, cell, solidAt} from '../grid.js'
import {zone} from '../nav.js'
import {liveAir} from './air.js'
import {advanceTankWeather} from './tank-weather.js'

const validId = id => typeof id === 'string' && !!id && !Object.hasOwn(Object.prototype, id)
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const fraction = value => Number.isFinite(value) && value >= 0 && value <= 1

// A host sets the exposed fraction on a placed tank. Machine designs remain
// readable by older versions whose catalogue does not contain this setting.
export function setTankOpening(s, thingId, partId, open) {
  if (!validId(thingId) || !validId(partId) || !fraction(open)) return false
  const t = s.things?.find(t => t.id === thingId)
  if (!isMachine(t) || !Array.isArray(t.parts) || t.done !== t.parts.length ||
      !t.parts.some(p => p.id === partId && p.kind === 'tank')) return false
  const d = device(s, thingId)
  if (d.tankOpenings !== undefined && !record(d.tankOpenings)) return false
  if (open === 0) {
    if (d.tankOpenings) delete d.tankOpenings[partId]
  } else {
    (d.tankOpenings ??= {})[partId] = open
  }
  return true
}

function opening(c, part, height) {
  const pose = c.d.pose?.[part.id]
  if (pose) {
    const {x, y, z, qx, qy, qz, qw} = pose
    const up = 1 - 2 * (qx * qx + qz * qz)
    return {x: x + height * (qx * qy - qz * qw), y: y + height * up / 2,
      z: z + height * (qy * qz + qx * qw), up}
  }
  const origin = c.s.items?.[c.t.id] ?? c.t
  const yaw = [0, -(c.t.yaw || 0) * 180 / Math.PI, 0]
  const offset = rotate([0, height / 2, 0], part.rot)
  const [x, y, z] = rotate(part.at.map((n, i) => n + offset[i]), yaw)
  return {x: origin.x + x, y: origin.y + y, z: origin.z + z, up: offset[1] / (height / 2)}
}

function sheltered(s, at) {
  const {x, y, z} = at
  if (zone(at) === 'in') return true
  // Keep the body shelter rules without importing the resident sensory stack
  // from the machine solver. A shaped roof can also cover a low aperture.
  const i = Math.floor(x / B), j = Math.floor(z / B)
  for (let k = Math.floor((y + 2.2) / B); k < Math.floor((y + 14) / B); k++) {
    if (cell(s, i, k, j)) return true
  }
  if (shapesNear(s, x, z).some(f => [2.4, 3, 4, 5, 6.5, 8, 10].some(h => inside(f, x, y + h, z))) ||
      topAt(s, x, z, y, 14) > y) return true
  // The standing-body roof probe starts 2.2 m up. A tank can fit beneath a low block.
  for (let h = (Math.floor(y / B) + 0.5) * B; h < y + 2.2; h += B) {
    if (h > y && solidAt(s, x, h, z)) return true
  }
  return false
}

export function sampleTankWeather(c) {
  // The Workshop test stand has no world grid or exposure to the sky.
  const hour = c.s.sky?.hour
  if (!c.s.grid?.cells || !Number.isFinite(hour) || hour < 0 || hour > 24) return
  let air
  for (const part of c.parts) {
    const openings = c.d.tankOpenings
    if (part.kind !== 'tank' || !record(openings) || !Object.hasOwn(openings, part.id)) continue
    const open = openings[part.id]
    if (!fraction(open) || open === 0) continue
    const [width, height, depth] = c.specs.get(part.id).size
    const at = opening(c, part, height)
    if (![at.x, at.y, at.z, at.up].every(Number.isFinite) || at.up <= 1e-9) continue
    // open is the fraction of the top face exposed. Use its horizontal projection.
    const areaM2 = width * depth * open * Math.min(at.up, 1)
    air ??= liveAir(c.s)
    advanceTankWeather(c, part.id, {open: true, indoor: sheltered(c.s, at), areaM2}, air, 0.1)
  }
}
