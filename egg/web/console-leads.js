import * as T from './vendor/three.module.min.js'
import {cableBundle} from './machinecables.js'
import {connections} from './world/console-link.js'
import {contactPoint, contactTarget} from './world/console-contact.js'

const types = {powerLead1: 'power', powerLead2: 'return', videoCable: 'signal', controllerCable: 'usb'}
const finite = p => p && [p.x, p.y, p.z].every(Number.isFinite)
const pin = (p, axis = [0, -1, 0]) => ({point: {x: p.x, y: p.y, z: p.z}, axis})

function socket(world, link, end) {
  if (!end) return null
  const event = {...end, op: 'plug'}
  const point = contactPoint(world, link, event)
  if (!point) return null
  const target = contactTarget(world, link, event)
  const direction = new T.Vector3().subVectors(target, point).normalize()
  return pin(point, direction.toArray())
}

function grip(world, id) {
  for (const p of Object.values(world.people ?? {})) {
    if (p.away) continue
    if (p.held === id && finite(p.hand)) return pin(p.hand)
    if (p.heldLeft === id && finite(p.left)) return pin(p.left)
  }
  return null
}

// World-space endpoints in cable order. A held, fully patched cable bends at the palm.
export function consoleLeadPaths(world, link) {
  const paths = []
  if (!link) return paths
  for (const [role, type] of Object.entries(types)) {
    const id = link.devices[role]
    const item = world.items?.[id]
    if (!finite(item) || item.hidden || item.lost) continue
    const [a, b] = connections(link, id).map(end => socket(world, link, end))
    const hand = grip(world, id)
    const loose = hand ?? pin(item)
    let ends
    if (a && b) ends = hand ? [a, hand, b] : [a, b]
    else if (a || b) ends = a ? [a, loose] : [loose, b]
    else {
      // The loose plug prop owns the short visible tail on an unpatched lead.
      const p = loose.point
      ends = [loose, pin({x: p.x + .075, y: Math.max(0, p.y - (hand ? .15 : .015)), z: p.z + .055})]
    }
    paths.push({id, type, ends})
  }
  return paths
}

// Create once per rig under an identity world-space group. Call the updater
// with the current link each frame (null hides it), and use the view's disposer.
export function consoleLeadBundle(root, own) {
  function end(type) {
    return {point: new T.Vector3(), port: {type, axis: [0, -1, 0]},
      r: {part: {kind: 'lead'}, spec: {size: [.07, .32, .07]}, node: new T.Object3D()}}
  }
  const slots = Object.values(types).flatMap(type => Array.from({length: 2}, () => [end(type), end(type)]))
  const render = cableBundle(root, slots, own)
  const down = new T.Vector3(0, -1, 0)
  const direction = new T.Vector3()
  return (world, link) => {
    const paths = consoleLeadPaths(world, link)
    for (const [index, type] of Object.values(types).entries()) {
      const path = paths.find(row => row.type === type)
      for (let span = 0; span < 2; span++) {
        const pair = slots[index * 2 + span]
        for (const [side, target] of pair.entries()) {
          target.r.node.visible = !!path?.ends[span + 1]
          if (!target.r.node.visible) continue
          const {axis, point} = path.ends[span + side]
          target.point.copy(point)
          target.r.node.position.copy(point)
          target.r.node.quaternion.setFromUnitVectors(down, direction.fromArray(axis))
        }
      }
    }
    render()
  }
}
