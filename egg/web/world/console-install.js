import {isMachine, partSpec} from '../circuits.js'
import {displays, sources} from '../machineKit.js'
import {bindConsoleRig} from './console-binding.js'
import {consoleLink} from './console-world.js'

const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
const validId = value => typeof value === 'string' && /^[\w-]{1,40}$/.test(value) && !Object.hasOwn(Object.prototype, value)
const refuse = text => ({ok: false, text})

function placed(s, thing) {
  const item = s.items?.[thing.id]
  return item && !item.hidden && !item.lost && [item.x,item.y,item.z].every(Number.isFinite) &&
    thing.parts?.length && thing.done >= thing.parts.length
}

// Host controls use this list for explicit selections. Eligibility can change
// while the picker is open, so installation rechecks the current world.
export function consoleInstallChoices(s) {
  const links = s.worldSim?.version === 1 ? Object.values(s.worldSim.consoleLinks ?? {}) : []
  const claimed = new Set(links.flatMap(link => Object.values(link.devices)))
  return (s.things ?? []).filter(t => placed(s,t) && !claimed.has(t.id)).map(t => {
    const machine = isMachine(t)
    const poweredSupply = machine && t.parts.some(p => sources.has(p.kind))
    return {id: t.id, name: t.name,
      sourceParts: poweredSupply ? t.parts.filter(p => partSpec(p).ratings.A).map(p => p.id) : [],
      screenParts: machine ? t.parts.filter(p => displays.has(p.kind)).map(p => p.id) : []}
  })
}

export function installPlacedConsole(s, request) {
  const {name, devices, sourcePart, screenPart} = request ?? {}
  if (!validId(name)) return refuse('Choose a rig name of 1 to 40 letters, digits, underscores or hyphens.')
  if (consoleLink(s,name)) return refuse('A console rig already uses that name.')
  if (!devices || typeof devices !== 'object' || Array.isArray(devices) || Object.keys(devices).length !== roles.length ||
      !roles.every(role => Object.hasOwn(devices,role) && validId(devices[role]))) {
    return refuse('Choose one placed prop ID for each role: '+roles.join(', ')+'.')
  }
  if (new Set(Object.values(devices)).size !== roles.length) return refuse('Each role needs a different prop.')
  if (!validId(sourcePart) || !validId(screenPart)) return refuse('Choose a supply terminal and a screen part.')
  const link = bindConsoleRig(s,name,{devices,sourcePart,screenPart})
  if (!link) return refuse('Check that all eight props are complete, present and unclaimed, and that the supply and screen have the selected parts.')
  return {ok: true, text: 'Installed console rig '+name+'.'}
}
