import {checkAssembly, isMachine} from '../circuits.js'
import {createKit, frame, plug, setPower} from './console-kit.js'
import {setTVInput} from './console-link.js'
import {consoleOp, installConsoleRig, prepareConsoleAction} from './console-world.js'

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const index = value => Number.isSafeInteger(value) && value >= 0

function validationBoard() {
  const kit = createKit()
  for (const [cable, a, b] of [
    ['lead1', 'supply.1', 'console.power'],
    ['lead2', 'supply.2', 'tv.power'],
    ['display', 'console.video', 'tv.video']
  ]) {
    plug(kit, cable, 0, a)
    plug(kit, cable, 1, b)
  }
  for (const role of ['supply', 'console', 'tv']) setPower(kit, role, true)
  return frame(kit).rows
}

const board = validationBoard()
const width = board[0].length
const tile = (x, y) => board[y]?.[x]

function validGame(game) {
  if (!record(game) || !index(game.x) || !index(game.y) || !Array.isArray(game.lit)) return false
  const here = tile(game.x, game.y)
  return here && here !== '#' && new Set(game.lit).size === game.lit.length &&
    game.lit.every(id => index(id) && tile(id % width, Math.floor(id / width)) === '*')
}

function restoreKit(link, saved) {
  for (const cable of Object.keys(link.kit.cables)) {
    const pair = saved?.cables?.[cable]
    if (!Array.isArray(pair) || pair.length !== 2) continue
    for (const [end, port] of pair.entries()) {
      if (typeof port === 'string') plug(link.kit, cable, end, port)
    }
  }
  for (const role of ['supply', 'console', 'tv']) setPower(link.kit, role, saved?.[role])
  const game = saved?.game
  if (validGame(game)) {
    link.kit.game = {x: game.x, y: game.y, lit: [...game.lit]}
  }
}

function restoreContacts(world, name, link, saved) {
  function validKey(key, hand) {
    try {
      prepareConsoleAction(world, {rig: name, event: {op: 'button', deviceId: link.devices.controller, key, hand, down: false}})
      return true
    } catch {
      return false
    }
  }
  const held = link.kit.held
  for (const key of Object.keys(saved.kit?.held ?? {})) {
    if (validKey(key, 'right')) held[key] = []
  }
  if (!Array.isArray(saved.contacts)) return
  link.contacts = []
  // Rebuild the held tokens from physical contacts without replaying any presses.
  for (const row of saved.contacts) {
    if (!record(row)) continue
    const {who, side, key} = row
    if (typeof who !== 'string' || !who.trim() || !Object.hasOwn(world.people ?? {}, who) ||
        (side !== 'left' && side !== 'right') || !validKey(key, side)) continue
    const personHand = JSON.stringify([who, side])
    const keysHeld = held[key] ??= []
    if (keysHeld.includes(personHand)) continue
    keysHeld.push(personHand)
    link.contacts.push({who, side, key})
  }
}

function restoreActions(s) {
  function recover(action) {
    if (action?.op !== consoleOp) return action
    try {
      const prepared = prepareConsoleAction(s, action)
      return {...action, ...prepared}
    } catch {
      // Run the normal failure path, even when the saved grip or target is invalid.
      return {op: consoleOp, hand: 'right', event: null, t: 0}
    }
  }
  for (const person of Object.values(s.people ?? {})) {
    if (person.action?.op === consoleOp) person.action = recover(person.action)
    if (Array.isArray(person.queue)) person.queue = person.queue.map(recover)
  }
}

// The bin keeps the owner's original thing and loose item together until expiry.
// Validate against those records without placing anything back in the live scene.
function includeBinnedProps(world, saved) {
  if (!Array.isArray(world.bin) || !world.bin.length) return
  const claimed = new Set(Object.values(saved).flatMap(row => Object.values(row?.devices ?? {})))
  const now = Date.now()
  world.items = {...world.items}
  world.things = [...world.things]
  for (const entry of world.bin) {
    const {id, until, data} = entry ?? {}
    if (!claimed.has(id) || typeof id !== 'string' || Object.hasOwn(Object.prototype, id) ||
        !Number.isFinite(until) || until <= now || data?.form !== false ||
        data.obj?.id !== id || !Array.isArray(data.obj.parts) || !data.obj.parts.length ||
        !record(data.item) || ![data.item.x, data.item.y, data.item.z].every(Number.isFinite) ||
        Object.hasOwn(world.items, id) || world.things.some(t => t.id === id)) continue
    if (isMachine(data.obj)) {
      try { checkAssembly(data.obj, world.work?.shelf) } catch { continue }
    } else if (!data.obj.made && !data.obj.parts.every(p => [p?.at, p?.size, p?.tilt].every(
      v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)))) continue
    world.things.push(data.obj)
    world.items[id] = {...data.item, hidden: true}
  }
}

// Call once during upgrade, after the host has recovered its saved objects.
export function restoreConsoleLinks(s) {
  const sim = s.worldSim
  if (!record(sim) || sim.version !== 1 || !Object.hasOwn(sim, 'consoleLinks')) return restoreActions(s)
  const saved = sim.consoleLinks
  const world = {...s, worldSim: {version: 1, consoleLinks: {}}}
  if (record(saved)) includeBinnedProps(world, saved)
  if (record(saved)) for (const [name, row] of Object.entries(saved)) {
    if (!record(row)) continue
    const link = installConsoleRig(world, name, row, true)
    if (!link) continue
    setTVInput(link, link.devices.tv, row.tvInput)
    restoreKit(link, row.kit)
    if (!link.ready) setPower(link.kit, 'supply', false)
    restoreContacts(world, name, link, row)
  }
  sim.consoleLinks = world.worldSim.consoleLinks
  restoreActions(s)
}
