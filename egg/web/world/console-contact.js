import {itemDepth, itemHeight, itemWidth} from '../item-spec.js'
import {intersects, obstacles} from '../limits.js'
import {shellContact} from '../world-contact.js'
import {button, connections, plug, setPower, setTVInput, unplug} from './console-link.js'

// Contact marks in fractions of the device half sizes. Faces are at +Z,
// including the TV whose screen is turned 180° in the workshop fixture.
const marks = {
  supply: {ports: {'1': [-.45, 0, 1], '2': [.45, 0, 1]}},
  console: {
    ports: {power: [-.68, 0, -1], pad: [0, 0, -1], video: [.68, 0, -1]},
    power: [.67, 0, 1]
  },
  tv: {
    ports: {power: [-.58, -.66, -1], video: [.58, -.66, -1]},
    power: [.78, -.85, 1],
    input: [.52, -.85, 1]
  },
  controller: {
    ports: {out: [0, 0, -1]},
    keys: {
      left: [-.78, 1, 0], right: [-.20, 1, 0],
      up: [-.49, 1, -.58], down: [-.49, 1, .58],
      light: [.45, 1, .36], restart: [.65, 1, -.54]
    }
  }
}

const lengths = {powerLead1: 2, powerLead2: 2, controllerCable: 1.65, videoCable: 2}
const hands = {
  left: {grip: 'heldLeft', palm: 'left'},
  right: {grip: 'held', palm: 'hand'}
}
const point = p => p && [p.x, p.y, p.z].every(Number.isFinite)
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined
const missesContact = 'Move within reach of the console contact.'
const blockedHand = 'Something blocks my hand from reaching the console contact.'
const shortLead = 'This lead is too short to reach that port.'
const invalidContact = 'The selected console contact could not be made.'
const liveItem = (s, id) => {
  const item = own(s.items, id)
  return point(item) && !item.hidden && !item.lost ? item : null
}

// Cache array locations, not props. Verify the ID at its old position on every
// access so in-place edits, swaps and same-length replacements are visible.
const slotCache = new WeakMap()
export function consoleThing(s, id) {
  const things = s.things
  if (!Array.isArray(things)) return undefined
  let slots = slotCache.get(things)
  if (!slots) {
    slots = new Map()
    slotCache.set(things, slots)
  }
  const index = slots.get(id)
  if (index !== undefined && things[index]?.id === id) return things[index]
  const at = things.findIndex(t => t.id === id)
  if (at < 0) {
    slots.delete(id)
    return undefined
  }
  if (slots.size >= things.length) slots.clear()
  slots.set(id, at)
  return things[at]
}

function site(s, link, event) {
  const {deviceId, op, port, key} = event
  const role = Object.keys(marks).find(role => link.devices[role] === deviceId)
  const body = liveItem(s, deviceId)
  if (!role || !body) return null
  const face = marks[role]
  const local = op === 'plug' || op === 'unplug' ? own(face.ports, port)
    : op === 'button' ? own(face.keys, key)
    : op === 'power' || op === 'input' ? face[op] : null
  if (!local) return null
  const half = [itemWidth(deviceId, body), itemHeight(deviceId, body), itemDepth(deviceId, body)]
  if (half.some(value => !(value > 0) || !Number.isFinite(value))) return null
  const [x, y, z] = local.map((value, axis) => value * half[axis])
  const angle = consoleThing(s, deviceId)?.yaw ?? body.yaw
  const yaw = Number.isFinite(angle) ? angle : 0
  const c = Math.cos(yaw), sn = Math.sin(yaw)
  // Workshop views rotate the placed part around +Y by negative world yaw.
  return {
    point: {x: body.x + c * x - sn * z, y: body.y + y, z: body.z + c * z + sn * x},
    normal: op === 'button' ? {x: 0, y: 1, z: 0} : {x: -sn * local[2], y: 0, z: c * local[2]}
  }
}

export function contactPoint(s, link, event) {
  return site(s, link, event)?.point ?? null
}

function palmTarget(s, event, {point: at, normal}) {
  const cable = event.op === 'plug' || event.op === 'unplug' ? liveItem(s, event.cableId) : null
  const radius = cable ? Math.max(.042, itemWidth(event.cableId, cable), itemDepth(event.cableId, cable)) : .042
  const gap = radius + .005
  return {x: at.x + gap * normal.x, y: at.y + gap * normal.y, z: at.z + gap * normal.z}
}

// Aim the ordinary hand solver at the free side of the surface.
export function contactTarget(s, link, event) {
  const at = site(s, link, event)
  return at ? palmTarget(s, event, at) : null
}

function blockedAt(s, resident, hand, event, from, to) {
  return shellContact(s, from, to, 0) || obstacles(s, resident).some(box =>
    box[0] !== event.deviceId && box[0] !== resident[hand.grip] && intersects(from, to, box, 0))
}

function contactRefusal(s, resident, hand, event, at) {
  if (!point(resident) || resident.away || resident.fall) return missesContact
  const palm = resident[hand.palm]
  if (!point(palm) || Math.hypot(palm.x - resident.x, palm.z - resident.z) > 1) return missesContact
  const reach = event.op === 'button' ? .02 : .03
  if (distance(palm, palmTarget(s, event, at)) > reach) return missesContact
  return blockedAt(s, resident, hand, event, palm, at.point) ? blockedHand : null
}

export function consoleReachRefusal(s, link, resident, event) {
  const at = site(s, link, event), side = event.hand ?? 'right', hand = own(hands, side)
  if (at && hand && (resident.motor?.[side]?.blocked ||
      blockedAt(s, resident, hand, event, palmTarget(s, event, at), at.point))) return blockedHand
  return missesContact
}

function cableLength(link, id) {
  const role = Object.keys(lengths).find(role => link.devices[role] === id)
  return lengths[role]
}

function anchor(s, link, endpoint) {
  return endpoint ? contactPoint(s, link, {...endpoint, op: 'plug'}) : null
}

// If the sockets themselves cannot be joined, no valid palm position can
// bring the plug there. Check before moving the hand can pull the far end out.
export function consoleLeadRefusal(s, link, event) {
  if (event.op !== 'plug') return null
  const other = anchor(s, link, connections(link, event.cableId)?.[1 - event.end])
  const at = contactPoint(s, link, event)
  return at && other && distance(at, other) > cableLength(link, event.cableId) ? shortLead : null
}

function performPlugContact(s, link, resident, hand, event, at) {
  const {cableId, end, deviceId, port, op} = event
  const cable = liveItem(s, cableId)
  const pair = connections(link, cableId)
  if (!cable || !pair || (end !== 0 && end !== 1)) return invalidContact
  if (resident[hand.grip] !== cableId || distance(cable, resident[hand.palm]) > .1) {
    return 'Take the cable in the selected hand first.'
  }

  const samePort = endpoint => endpoint?.deviceId === deviceId && endpoint.port === port
  if (op === 'unplug') {
    return samePort(pair[end]) && unplug(link, cableId, end) ? null : 'That lead end is not connected to this port.'
  }
  if (pair[end]) return 'That lead end is already connected.'
  if (Object.keys(lengths).some(role => connections(link, link.devices[role]).some(samePort))) {
    return 'That console port is already occupied.'
  }

  const other = anchor(s, link, pair[1 - end])
  const palm = resident[hand.palm]
  if (pair[1 - end] && !other) return 'The other end of the lead is not available.'
  if (other && distance(at.point, palm) + distance(palm, other) > cableLength(link, cableId)) return shortLead
  // A lead of the wrong kind keeps the general sentence: console-world.test.mjs holds it to that.
  return plug(link, cableId, end, deviceId, port) ? null : invalidContact
}

function controllerContact(link, who, side, key, down) {
  if (!link.contacts && !down) return false
  const positions = link.contacts ??= []
  const index = positions.findIndex(contact => contact.who === who && contact.side === side && contact.key === key)
  if (down === (index !== -1)) return down
  if (down) positions.push({who, side, key})
  else positions.splice(index, 1)
  button(link, link.devices.controller, JSON.stringify([who, side]), key, down)
  return true
}

// The existing Boolean API stays available to the fixture and host.
export function contact(s, link, who, event) {
  return performConsoleContact(s, link, who, event) === null
}

export function performConsoleContact(s, link, who, event) {
  if (!event) return invalidContact
  const side = event.hand ?? 'right'
  const hand = own(hands, side)
  if (!hand || typeof who !== 'string' || !who.trim()) return invalidContact
  if (event.op === 'button' && event.deviceId === link.devices.controller && event.down === false) {
    return controllerContact(link, who, side, event.key, false) ? null : 'There is no matching button contact.'
  }
  const at = site(s, link, event)
  const resident = own(s.people, who)
  if (!at) return invalidContact
  const reason = contactRefusal(s, resident, hand, event, at)
  if (reason) return reason
  if (event.op === 'plug' || event.op === 'unplug') return performPlugContact(s, link, resident, hand, event, at)
  if (resident[hand.grip]) return 'Free the selected hand first.'
  if (event.op === 'power') return setPower(link, event.deviceId, event.on) ? null : invalidContact
  if (event.op === 'input') return setTVInput(link, event.deviceId, event.input) ? null : invalidContact
  return event.down === true && controllerContact(link, who, side, event.key, true) ? null : invalidContact
}

function cableGrip(s, id) {
  for (const person of Object.values(s.people ?? {})) {
    if (person.away) continue
    for (const {grip, palm} of Object.values(hands)) {
      if (person[grip] === id && point(person[palm])) return person[palm]
    }
  }
  return null
}

function reconcileCable(s, link, id, length) {
  const cable = liveItem(s, id)
  const pair = connections(link, id)
  const places = pair.map(endpoint => anchor(s, link, endpoint))
  for (const end of [0, 1]) {
    if (pair[end] && (!cable || !places[end])) {
      unplug(link, id, end)
      places[end] = null
    }
  }
  if (!cable || !places.some(Boolean)) return

  const grip = cableGrip(s, id)
  const at = grip ?? cable
  const [a, b] = places
  if (a && b) {
    const span = grip ? distance(a, at) + distance(at, b) : distance(a, b)
    if (span <= length) return
    const end = distance(a, at) > distance(b, at) ? 0 : 1
    unplug(link, id, end)
    places[end] = null
  }
  for (const end of [0, 1]) {
    if (places[end] && distance(places[end], at) > length) unplug(link, id, end)
  }
}

export function reconcile(s, link) {
  for (const [role, length] of Object.entries(lengths)) reconcileCable(s, link, link.devices[role], length)
  for (const {who, side, key} of (link.contacts ?? []).slice()) {
    const event = {op: 'button', deviceId: link.devices.controller, key}
    const resident = own(s.people, who), hand = own(hands, side), at = site(s, link, event)
    if (!hand || !at || contactRefusal(s, resident, hand, event, at) || resident[hand.grip]) {
      controllerContact(link, who, side, key, false)
    }
  }
}
