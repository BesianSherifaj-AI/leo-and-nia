import {enqueue, obstacleAt} from '../engine.js'
import {contactPoint, contactTarget} from './console-contact.js'
import {consoleLink, prepareConsoleAction} from './console-world.js'

// Plan a normal walk to a free stance on the working side of the device.
// The engine plans the route, turns on arrival and cancels the queued reach
// if walking fails. The reach measures the live palm and device positions.
export function planConsoleApproach(s, who, rig, event) {
  const person = s.people[who]
  if (!person || person.away) return null
  const action = prepareConsoleAction(s, {rig, event})
  if (action.event.op === 'button' && !action.event.down) return [action]
  const link = consoleLink(s, rig)
  const target = contactTarget(s, link, action.event)
  if (!target) return null
  const mark = contactPoint(s, link, action.event)
  const handOffset = action.hand === 'right' ? .19 : -.19
  const face = Math.atan2(mark.x - target.x, target.z - mark.z)
  const headings = action.event.op === 'button' ? [0, Math.PI, Math.PI / 2, -Math.PI / 2] : [face]
  for (const yaw of headings) {
    for (const gap of [.41, .46, .51, .56, .60]) {
      const x = target.x - Math.cos(yaw) * handOffset - Math.sin(yaw) * gap
      const z = target.z - Math.sin(yaw) * handOffset + Math.cos(yaw) * gap
      if (obstacleAt(s, who, x, z, person.y, false, false, true)) continue
      const outer = {x: x - Math.sin(yaw) * .65, z: z + Math.cos(yaw) * .65}
      const steps = []
      if (Math.hypot(person.x - x, person.z - z) > 1 &&
          !obstacleAt(s, who, outer.x, outer.z, person.y, false, false, true)) {
        steps.push({op: 'go', how: 'walk', to: outer, near: .12})
      }
      steps.push({op: 'go', how: 'walk', to: {x, z, yaw}, near: .012}, action)
      return steps
    }
  }
  return null
}

export function approachConsole(s, who, rig, event) {
  const steps = planConsoleApproach(s, who, rig, event)
  if (!steps) return false
  enqueue(s, who, steps)
  return true
}
