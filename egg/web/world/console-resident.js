import {approachConsole} from './console-approach.js'
import {contactTarget} from './console-contact.js'
import {connections, plug} from './console-link.js'
import {consoleLink, prepareConsoleAction} from './console-world.js'

function canConnect(s, link, event) {
  const {cableId, end, deviceId, port} = event
  const cable = s.items?.[cableId]
  if (!cable || cable.hidden || cable.lost || ![cable.x, cable.y, cable.z].every(Number.isFinite)) return false
  if (event.op === 'unplug') {
    const endpoint = connections(link, cableId)?.[end]
    return endpoint?.deviceId === deviceId && endpoint.port === port
  }
  // Reuse the kit's socket and occupancy rules on a disposable cable table.
  const cables = structuredClone(link.kit.cables)
  return plug({...link, kit: {...link.kit, cables}}, cableId, end, deviceId, port)
}

// Return only fields accepted by the physical motor. Planning does not
// reserve a socket, move a body, or change a held controller contact.
export function residentConsoleEvent(s, who, rig, event) {
  if (typeof who !== 'string' || !Object.hasOwn(s.minds ?? {}, who) ||
      !Object.hasOwn(s.people ?? {}, who) || typeof rig !== 'string' || s.practiceRoom) return null
  const person = s.people[who], link = consoleLink(s, rig)
  if (!person || person.away || person.asleep || link?.ready !== true) return null
  let action
  try {
    action = prepareConsoleAction(s, {rig, event})
  } catch {
    return null
  }
  const e = action.event
  if (e.op === 'button' && !e.down) {
    return link.contacts?.some(c => c.who === who && c.side === e.hand && c.key === e.key) ? e : null
  }
  if (person.fall || person.air || person.ride || person.ground || person.seated || person.sitProgress) return null
  const held = e.hand === 'left' ? person.heldLeft : person.held
  if (e.cableId ? held !== e.cableId || !canConnect(s, link, e) : held) return null
  return contactTarget(s, link, e) ? e : null
}

// True means the approach and contact were queued. Only the motor's result
// can confirm that the route and the final contact succeeded.
export function useResidentConsole(s, who, rig, event) {
  const checked = residentConsoleEvent(s, who, rig, event)
  return checked !== null && approachConsole(s, who, rig, checked)
}
