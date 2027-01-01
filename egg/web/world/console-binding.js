import {sources} from '../machineKit.js'
import {consoleLink, installConsoleRig} from './console-world.js'

// The author supplies the placed prop IDs and names the two workshop terminals.
// An unpowered or disconnected supply can still be bound and wired later.
export function bindConsoleRig(world, name, config) {
  const devices = config?.devices
  if (!devices || typeof devices !== 'object' || Array.isArray(devices) || Object.keys(devices).length !== 8) return null
  const placed = new Map(world.things.map(thing => [thing.id, thing]))
  for (const id of Object.values(devices)) {
    const prop = placed.get(id)
    if (!prop || !prop.parts?.length || !(prop.done >= prop.parts.length)) return null
  }
  const supply = placed.get(devices.supply)
  if (!supply?.parts.some(part => sources.has(part.kind))) return null

  const existing = consoleLink(world, name)
  if (!existing) return installConsoleRig(world, name, config)
  if (existing.sourcePart !== config.sourcePart || existing.screenPart !== config.screenPart ||
      !existing.devices || Object.entries(existing.devices).some(([role, id]) => devices[role] !== id)) return null
  // Recheck current hardware and ownership without overwriting live kit state.
  const consoleLinks = {...world.worldSim.consoleLinks}
  delete consoleLinks[name]
  const probe = {...world, worldSim: {...world.worldSim, consoleLinks}}
  return installConsoleRig(probe, name, config) ? existing : null
}
