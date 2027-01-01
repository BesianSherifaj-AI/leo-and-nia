// Eight placed props bound as one console rig, the way the host's installation leaves them.
import assert from 'node:assert/strict'
import {createWorld} from '../../web/engine.js'
import {spawnThing} from '../../web/kits.js'
import {installConsoleRig} from '../../web/world/console-world.js'

export const name = 'den'
const height = .78
const layout = {
  supply: [2.76, 1.22, [.15, .07, .078]],
  console: [3.16, 1.05, [.17, .055, .19]],
  tv: [3.77, 1.05, [.265, .19, .19]],
  controller: [3.43, 1.47, [.098, .028, .052]],
  powerLead1: [2.84, .68, [.03, .025, .02]],
  powerLead2: [3.19, .68, [.03, .025, .02]],
  controllerCable: [3.54, .68, [.03, .025, .02]],
  videoCable: [3.89, .68, [.03, .025, .02]]
}

// Everything that takes a plug faces the far side of the table, so no lead has to go around it.
const backwards = {supply: [2.72, .86], controller: [3.43, .80]}

export function fixture({sameSide = false} = {}) {
  const s = createWorld()
  for (const [i, id] of ['apple', 'orange', 'block'].entries()) Object.assign(s.items[id], {x: -3.6 + i * .45, y: .65, z: -1.5})
  const supply = {v: 2, name: '6 V supply', size: 'hand', parts: [
    {kind: 'battery', id: 'cell', at: [-.055, 0, 0]},
    {kind: 'voltmeter', id: 'output', at: [.05, 0, 0]}
  ], links: [{a: 'cell.plus', b: 'output.plus'}, {a: 'cell.minus', b: 'output.minus'}]}
  const tv = {v: 2, name: 'Television', size: 'table', parts: [
    {kind: 'screen', id: 'screen', at: [0, .03, .08], size: [.39, .29, .02], rot: [0, 180, 0]}
  ], links: []}
  for (const role of ['tv', 'console']) {
    const [x, z, [width, , depth]] = layout[role]
    const stand = spawnThing(s, {name: `${role} stand`, size: 'table', parts: [{shape: 'box', size: [width * 2 / .062, .08 / .062, depth * 2 / .062]}]}, {x, y: height, z})
    Object.assign(s.items[stand.id], {y: height + .04, half: [width, .04, depth], kg: 2})
  }
  const devices = Object.fromEntries(Object.entries(layout).map(([role, [x, z, half]]) => {
    const design = {supply, tv}[role] ?? {name: role, parts: [{shape: 'box', size: [6, 2, 4]}]}
    if (sameSide && backwards[role]) [x, z] = backwards[role]
    const yaw = (role === 'controller') !== (sameSide && !!backwards[role]) ? Math.PI : 0
    const {id} = spawnThing(s, design, {x, y: height, z}, yaw)
    Object.assign(s.items[id], {y: height + half[1] + (role === 'tv' || role === 'console' ? .08 : 0), half, yaw, kg: .25})
    return [role, id]
  }))
  const config = {devices, sourcePart: 'output', screenPart: 'screen'}
  assert.ok(installConsoleRig(s, name, config))
  return {s, devices, event: {op: 'power', deviceId: devices.console, on: true}}
}
