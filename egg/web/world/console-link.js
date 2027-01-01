// Bind one console kit to world object IDs. The host owns object placement,
// plug reach, available supply power, and routing physical contacts to the kit.
import * as kit from './console-kit.js'

const deviceRoles = ['supply', 'console', 'tv', 'controller']
const cableKinds = {
  powerLead1: 'lead1',
  powerLead2: 'lead2',
  controllerCable: 'controller',
  videoCable: 'display'
}
const cableRoles = Object.keys(cableKinds)
const roles = [...deviceRoles, ...cableRoles]

function roleOf(state, candidates, deviceId) {
  return candidates.find(role => state.devices[role] === deviceId)
}

// Store this plain object under a host-owned worldSim entry. Read live
// connectivity and TV output from status() and frame() after loading it.
export function createConsoleLink(ids) {
  if (!ids || typeof ids !== 'object') return null
  const values = roles.map(role => Object.hasOwn(ids, role) ? ids[role] : undefined)
  if (values.some(id => typeof id !== 'string' || !id.trim())) return null
  if (new Set(values).size !== roles.length) return null
  return {
    devices: Object.fromEntries(roles.map((role, index) => [role, values[index]])),
    tvInput: 'video',
    kit: kit.createKit()
  }
}

export function plug(state, cableId, end, deviceId, port) {
  const cable = roleOf(state, cableRoles, cableId)
  const device = roleOf(state, deviceRoles, deviceId)
  if (!cable || !device || typeof port !== 'string') return false
  const kitDevice = device === 'controller' ? 'pad' : device
  return kit.plug(state.kit, cableKinds[cable], end, kitDevice + '.' + port)
}

export function unplug(state, cableId, end) {
  const cable = roleOf(state, cableRoles, cableId)
  return !!cable && kit.unplug(state.kit, cableKinds[cable], end)
}

export function connections(state, cableId) {
  const cable = roleOf(state, cableRoles, cableId)
  if (!cable) return null
  return state.kit.cables[cableKinds[cable]].map(endpoint => {
    if (!endpoint) return null
    const [device, port] = endpoint.split('.')
    const role = device === 'pad' ? 'controller' : device
    return {deviceId: state.devices[role], port}
  })
}

export function setPower(state, deviceId, on) {
  const device = roleOf(state, deviceRoles, deviceId)
  return kit.setPower(state.kit, device, on)
}

export function setTVInput(state, tvId, input) {
  if (tvId !== state.devices.tv || (input !== 'video' && input !== 'other')) return false
  state.tvInput = input
  return true
}

export function button(state, controllerId, who, key, down) {
  if (controllerId !== state.devices.controller) return false
  return kit.button(state.kit, who, key, down)
}

// Status describes the powered devices and their physical signal path.
export function status(state) {
  return kit.status(state.kit)
}

export function frame(state, tvId) {
  if (tvId !== state.devices.tv) return null
  if (state.tvInput === 'video') return kit.frame(state.kit)
  return {mode: status(state).tv ? 'no-signal' : 'off', rows: []}
}
