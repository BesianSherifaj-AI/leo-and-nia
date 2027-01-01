import {isMachine, partSpec} from '../circuits.js'
import {displays} from '../machineKit.js'
import {consoleTVFrame} from '../console-tv.js'
import {consoleThing, contactTarget, performConsoleContact, consoleLeadRefusal, consoleReachRefusal, reconcile} from './console-contact.js'
import {createConsoleLink, setPower} from './console-link.js'

export const consoleOp = 'console-contact'
const cableRoles = ['powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
const cableKeys = {powerLead1: 'lead1', powerLead2: 'lead2', controllerCable: 'controller', videoCable: 'display'}
const allRoles = ['supply', 'console', 'tv', 'controller', ...cableRoles]
const deviceRoles = ['supply', 'console', 'tv', 'controller']
const buttons = ['left', 'right', 'up', 'down', 'light', 'restart']
const id = value => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) && !Object.hasOwn(Object.prototype, value)
const record = value => value && typeof value === 'object' && !Array.isArray(value)
const rigs = s => s.worldSim?.version === 1 ? s.worldSim.consoleLinks : undefined
const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined
const item = (s, key) => own(s.items, key)
const available = object => object && !object.hidden && !object.lost && [object.x, object.y, object.z].every(Number.isFinite)
const palm = (person, hand) => person[hand === 'left' ? 'left' : 'hand']
const held = (person, hand) => person[hand === 'left' ? 'heldLeft' : 'held']
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const rigNotReady = 'The console rig is not ready. Check that its connected props are in place.'

function machinePart(s, objectId, partId) {
  const thing = consoleThing(s, objectId)
  return isMachine(thing) && Array.isArray(thing.parts) ? thing.parts.find(p => p?.id === partId) : null
}

function propReady(s, devices, role) {
  const key = devices[role]
  if (!available(item(s, key))) return false
  const thing = consoleThing(s, key)
  if (role === 'supply' || role === 'tv') {
    return isMachine(thing) && Array.isArray(thing.parts) && thing.done >= thing.parts.length
  }
  return !Array.isArray(thing?.parts) || thing.done == null || thing.done >= thing.parts.length
}

function ready(s, devices, cables) {
  for (const role of allRoles) {
    if (propReady(s, devices, role)) continue
    // A spare lead has no electrical path. Either connected end makes it
    // part of the rig again. Installation still requires all eight props.
    const ends = cables?.[cableKeys[role]]
    if (!(cableKeys[role] && Array.isArray(ends) && ends.length === 2 && ends[0] === null && ends[1] === null)) return false
  }
  return true
}

export function consoleLink(s, name) {
  return own(rigs(s), name) ?? null
}

// The host places the eight props before binding them, just as it does for
// other physical assemblies. The DC terminal is a named, real machine part.
export function installConsoleRig(s, name, {devices, sourcePart, screenPart, kit} = {}, restoring = false) {
  if (!id(name) || !id(sourcePart) || !id(screenPart)) return null
  if (s.worldSim !== undefined && (!record(s.worldSim) || s.worldSim.version !== 1)) return null
  const installed = rigs(s)
  if (installed !== undefined && (!record(installed) || Object.hasOwn(installed, name))) return null
  const link = createConsoleLink(devices)
  if (!link) return null
  const parts = Object.values(link.devices)
  if (parts.some(key => {
    const prop = item(s, key)
    return !id(key) || !record(prop) || ![prop.x, prop.y, prop.z].every(Number.isFinite)
  })) return null
  const usable = ready(s, link.devices, restoring ? kit?.cables : null)
  if (!usable && !restoring) return null
  link.ready = usable
  if (Object.values(installed || {}).some(other => Object.values(other?.devices ?? {}).some(key => parts.includes(key)))) return null
  const terminal = machinePart(s, link.devices.supply, sourcePart)
  if (!terminal || !partSpec(terminal).ratings.A || !displays.has(machinePart(s, link.devices.tv, screenPart)?.kind)) return null
  s.worldSim ??= {version: 1}
  const links = s.worldSim.consoleLinks ??= {}
  links[name] = Object.assign(link, {sourcePart, screenPart})
  return link
}

function reconcileRig(s, link) {
  const {supply} = link.devices
  link.ready = ready(s, link.devices, link.kit.cables)
  if (!link.ready) {
    setPower(link, supply, false)
    return
  }
  const device = own(s.work?.devices, supply)
  const terminal = own(device?.signals, link.sourcePart)
  // Read the workshop solver's last terminal sample. The kit observes power
  // availability and does not model load current at the workshop terminals.
  const powered = !!machinePart(s, supply, link.sourcePart) && !own(device?.damage, link.sourcePart) &&
    terminal?.powered === true && Number.isFinite(terminal.plus) && Number.isFinite(terminal.minus) && terminal.plus > terminal.minus
  setPower(link, supply, powered)
  reconcile(s, link)
}

export function stepConsoleWorld(s) {
  for (const link of Object.values(rigs(s) || {})) reconcileRig(s, link)
}

export function consoleDisplay(s, tvId) {
  const link = Object.values(rigs(s) || {}).find(link => link.devices.tv === tvId)
  return link ? {part: link.screenPart, frame: consoleTVFrame(link, tvId)} : null
}

export function prepareConsoleAction(s, action) {
  const link = consoleLink(s, action?.rig)
  const event = action?.event
  if (!link || !record(event)) throw Error('Choose an installed console rig and a contact.')
  const {op, cableId, end, deviceId, port, on, input, key, down, hand = 'right'} = event
  if (!['left', 'right'].includes(hand)) throw Error('Choose the left or right hand.')
  const step = fields => ({op: consoleOp, rig: action.rig, hand, target: deviceId ?? cableId, event: {op, hand, ...fields}})
  if (op === 'plug' || op === 'unplug') {
    const validCable = cableRoles.some(role => link.devices[role] === cableId)
    const validPort = deviceRoles.some(role => link.devices[role] === deviceId) && typeof port === 'string'
    if (validCable && (end === 0 || end === 1) && validPort) return step({cableId, end, deviceId, port})
  }
  if (op === 'power' && [link.devices.console, link.devices.tv].includes(deviceId) && typeof on === 'boolean') return step({deviceId, on})
  if (op === 'input' && deviceId === link.devices.tv && ['video', 'other'].includes(input)) return step({deviceId, input})
  if (op === 'button' && deviceId === link.devices.controller && buttons.includes(key) && typeof down === 'boolean') return step({deviceId, key, down})
  throw Error('Invalid console contact.')
}

// Entry for a host that already has a solved hand pose. The motor action uses
// the same entry after its palm passes through the normal world hand solver.
export function consoleWorldContact(s, name, who, event) {
  return contactFailure(s, name, who, event) === null
}

function contactFailure(s, name, who, event) {
  let action
  try { action = prepareConsoleAction(s, {rig: name, event}) } catch { return 'Invalid console contact.' }
  const link = consoleLink(s, name)
  reconcileRig(s, link)
  if (!link.ready) return rigNotReady
  if (action.event.cableId) {
    const role = cableRoles.find(key => link.devices[key] === action.event.cableId)
    if (!propReady(s, link.devices, role)) return 'The selected lead is not available.'
  }
  return performConsoleContact(s, link, who, action.event)
}

export function consoleHands(person) {
  const action = person.action
  if (action?.op !== consoleOp || !action.consolePalm || !action.event || action.event.cableId) return null
  return {[action.hand]: action.consoleApproach ?? action.consolePalm}
}

export function advanceConsoleAction(s, who, person, action, dt, kit, end) {
  const {event, hand, rig} = action
  if (!record(event)) return end(false, 'Invalid console contact.')
  if (event.op === 'button' && !event.down) {
    const reason = contactFailure(s, rig, who, event)
    return end(reason === null, reason ?? 'Released the controller button.')
  }
  delete action.consolePalm
  delete action.consoleApproach
  const link = consoleLink(s, rig)
  if (!link) return end(false, 'The console rig is missing.')
  if (!ready(s, link.devices, link.kit.cables)) return end(false, rigNotReady)
  if (person.away || person.fall || person.air || person.ride || person.seated || person.sitProgress) return end(false, 'Stand near the console controls.')
  if (event.cableId ? held(person, hand) !== event.cableId : held(person, hand)) {
    return end(false, event.cableId ? 'Take the cable in the selected hand first.' : 'Free the selected hand first.')
  }
  const target = contactTarget(s, link, event)
  if (!target) return end(false, event.cableId ? 'That port is not on the selected device.' : 'The console contact point is unavailable.')
  const horizontal = Math.hypot(target.x - person.x, target.z - person.z)
  if (horizontal > .69) return end(false, 'Move within reach of the console contact.')
  if (action.t > 1.7) return end(false, consoleReachRefusal(s, link, person, event))
  const reason = consoleLeadRefusal(s, link, event)
  if (reason) return end(false, reason)
  const bend = Math.max(action.bend, Math.min(.68, 1.16 - (target.y - person.y)))
  if (bend > action.bend) action.contactBend = true
  const progress = Math.min(action.t / .48, 1)
  const ease = progress * progress * (3 - 2 * progress)
  person.crouch = action.bend + (bend - action.bend) * ease
  kit.rest(person)
  action.consolePalm = target
  if (event.cableId) {
    person[hand === 'left' ? 'left' : 'hand'] = kit.mix(action.origin, target, ease)
  } else if (action.t < .46 && target.y < person.y + 1.22) {
    // Lift off before reaching across a shelf. A direct low path can wedge
    // the forearm against the facing edge even when the port itself is clear.
    action.consoleApproach = {...action.origin, y: Math.max(action.origin.y, target.y + .18)}
  }
}

export function observeConsoleAction(s, who, person, finish) {
  const action = person.action
  if (action?.op !== consoleOp || !action.consolePalm || distance(palm(person, action.hand), action.consolePalm) > .015) return
  const reason = contactFailure(s, action.rig, who, action.event), ok = reason === null
  // Let the next solved idle movement leave the button from the contact pose.
  if (ok && action.event.op === 'button' && action.event.down) action.pads = {[action.hand]: true}
  finish(s, who, ok, reason ?? 'Console contact made.')
}
