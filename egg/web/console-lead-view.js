import {Group} from './vendor/three.module.min.js'
import {consoleLeadBundle} from './console-leads.js'
import {itemWidth, itemHeight, itemDepth} from './item-spec.js'

export const consoleLeadViewLimit = 16
const socketRoles = ['supply', 'console', 'tv', 'controller']
const roles = [...socketRoles, 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
const powerPorts = ['supply.1', 'supply.2', 'console.power', 'tv.power']
const ports = {lead1: powerPorts, lead2: powerPorts, controller: ['pad.out', 'console.pad'],
  display: ['console.video', 'tv.video']}
const cableKeys = Object.keys(ports)
const validId = id => typeof id === 'string' && /^[\w-]{1,40}$/.test(id) && !Object.hasOwn(Object.prototype, id)
const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined
const finite = p => p && [p.x, p.y, p.z].every(v => Number.isFinite(v) && Math.abs(v) <= 4096)
const available = p => finite(p) && !p.hidden && !p.lost

function validRow(row) {
  const ids = roles.map(role => own(row?.devices, role))
  if (!ids.every(validId) || new Set(ids).size !== roles.length) return false
  return cableKeys.every(key => {
    const pair = own(row.cables, key)
    return Array.isArray(pair) && pair.length === 2 &&
      [pair[0], pair[1]].every(port => port === null || ports[key].includes(port))
  }) && socketRoles.every(role => {
    if (row.hidden.includes(row.devices[role])) return true
    const socket = own(row.sockets, role)
    return Number.isFinite(socket?.yaw) && Array.isArray(socket.half) && socket.half.length === 3 &&
      [socket.half[0], socket.half[1], socket.half[2]].every(v => Number.isFinite(v) && v > 0 && v <= 128)
  })
}

function packetRow(row) {
  return Array.isArray(row?.hidden) && row.hidden.length <= roles.length &&
    [...row.hidden].every(id => validId(id) && roles.some(role => own(row.devices, role) === id)) && validRow(row)
}

// Explicit projection for a full or delta scene packet. The renderer never
// receives the game, controller contacts, power state or saved rig names.
export function projectConsoleLeads(s) {
  const rows = []
  const links = s.worldSim?.version === 1 ? s.worldSim.consoleLinks : null
  for (const name in links) {
    if (!Object.hasOwn(links, name)) continue
    const link = links[name]
    const devices = Object.fromEntries(roles.map(role => [role, own(link?.devices, role)]))
    if (!Object.values(devices).every(validId)) continue
    const cables = Object.fromEntries(cableKeys.map(key => {
      const pair = own(link.kit?.cables, key)
      return [key, Array.isArray(pair) && pair.length === 2 ? [pair[0], pair[1]] : null]
    }))
    const hidden = Object.values(devices).filter(id => !available(own(s.items, id)))
    const sockets = {}
    for (const role of socketRoles) {
      const id = devices[role]
      if (hidden.includes(id)) continue
      const item = s.items[id]
      const angle = s.things?.find(thing => thing.id === id)?.yaw ?? item.yaw
      sockets[role] = {yaw: Number.isFinite(angle) ? angle : 0,
        half: [itemWidth(id, item), itemHeight(id, item), itemDepth(id, item)]}
    }
    const row = {devices, cables, hidden, sockets}
    if (!validRow(row)) continue
    rows.push(row)
    if (rows.length >= consoleLeadViewLimit) break
  }
  return rows
}

function renderRig(parent) {
  const root = new Group(), resources = []
  const draw = consoleLeadBundle(root, resource => { resources.push(resource); return resource })
  parent.add(root)
  return {draw, dispose() {
    root.removeFromParent()
    for (const resource of resources) resource.dispose()
  }}
}

export function createConsoleLeadView(parent) {
  const views = new Map()
  let disposed = false
  function remove(id, view) {
    view.dispose()
    views.delete(id)
  }
  return {
    update(scene) {
      if (disposed) return
      const next = new Map()
      const rows = Array.isArray(scene?.consoleLeads) ? scene.consoleLeads : []
      for (let i = 0; i < Math.min(rows.length, consoleLeadViewLimit); i++) {
        const row = rows[i]
        if (packetRow(row) && !next.has(row.devices.tv)) next.set(row.devices.tv, row)
      }
      for (const [id, view] of views) if (!next.has(id)) remove(id, view)
      if (!next.size) return
      const ids = new Set([...next.values()].flatMap(row => roles.map(role => row.devices[role])))
      const people = [], pocketed = new Set()
      for (const p of Object.values(scene.people ?? {})) {
        if (!p) continue
        if (ids.has(p.pocket)) pocketed.add(p.pocket)
        if (!p.away && (ids.has(p.held) || ids.has(p.heldLeft))) {
          people.push({held: p.held, heldLeft: p.heldLeft,
            hand: finite(p.hand) ? p.hand : null, left: finite(p.left) ? p.left : null})
        }
      }
      for (const [id, row] of next) {
        const items = {}
        for (const role of roles) {
          const key = row.devices[role], item = own(scene.items, key)
          if (row.hidden.includes(key) || pocketed.has(key) || !available(item)) continue
          const socket = socketRoles.includes(role) ? own(row.sockets, role) : null
          items[key] = socket ? {x: item.x, y: item.y, z: item.z, half: socket.half, yaw: socket.yaw} : item
        }
        let view = views.get(id)
        if (!view) { view = renderRig(parent); views.set(id, view) }
        view.draw({items, people}, {devices: row.devices, kit: {cables: row.cables}})
      }
    },
    dispose() {
      disposed = true
      for (const [id, view] of views) remove(id, view)
    }
  }
}
