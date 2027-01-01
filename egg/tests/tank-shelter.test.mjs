import assert from 'node:assert/strict'
import test from 'node:test'
import {partSpec, runDevices} from '../web/circuits.js'
import {createWorld} from '../web/engine.js'
import {checkForm} from '../web/forms.js'
import {B, put} from '../web/grid.js'
import {spawnThing} from '../web/kits.js'
import {roofed} from '../web/senses.js'
import {setTankOpening} from '../web/world/tank-live.js'

// world/tank-live.js keeps its own copy of the roofed() rule, because the machine solver must not
// import senses.js. These cases ask both at the same point, so a change to one alone is caught.
const field = {x: 15.25, y: 0.3, z: 19.25}

function ask(at, cover = () => {}) {
  const s = createWorld()
  Object.assign(s.sky, {sync: false, weather: 'rain', hour: 12})
  const t = spawnThing(s, {v: 2, name: 'Rain tank', size: 'table', links: [],
    parts: [{id: 'tank', kind: 'tank', size: 'medium', params: {fill: 0}}]}, at)
  assert.equal(setTankOpening(s, t.id, 'tank', 1), true)
  const {x, y, z} = s.items[t.id]
  const opening = {x, y: y + partSpec(t.parts[0]).size[1] / 2, z}
  cover(s, opening)
  const dry = runDevices(s, 0.1).signals[t.id].tank.litres === 0
  return {roof: roofed(s, opening), dry, opening}
}

test('rooms, the deck and open ground agree with the body shelter rule', () => {
  const seen = new Set()
  for (const [x, z] of [[0, 0], [3, 2], [-4, 1], [0, 5.9], [0, 7.5], [1.7, 9], [0, 12.1], [15.25, 19.25], [-18.3, 14.2], [20.1, -16.4]]) {
    const {roof, dry} = ask({x, y: 0.5, z})
    assert.equal(dry, roof, `at ${x}, ${z}`)
    seen.add(roof)
  }
  assert.equal(seen.size, 2)
})

test('a block at any height covers the tank exactly where it covers a body, and also when lower', () => {
  const seen = new Set()
  for (let k = 1; k <= 36; k++) {
    const {roof, dry, opening} = ask(field, (s, p) =>
      put(s, Math.floor(p.x / B), k, Math.floor(p.z / B), ['stone', 0]))
    const low = (k + 0.5) * B < opening.y + 2.2
    assert.equal(dry, low || roof, `block ${k}`)
    if (!low) seen.add(roof)
  }
  assert.equal(seen.size, 2)
  const beside = ask(field, (s, p) => put(s, Math.floor(p.x / B) + 1, 8, Math.floor(p.z / B), ['stone', 0]))
  assert.deepEqual([beside.roof, beside.dry], [false, false])
})

test('a thin shaped roof that shelters a body also shelters the tank, and one out of range shelters neither', () => {
  const roofAt = (up, aside = 0) => ask(field, (s, p) =>
    s.forms.push(checkForm({shape: 'box', x: p.x + aside, y: p.y + up, z: p.z, w: 0.4, h: 0.1, d: 0.4})))
  let covered = 0
  for (let up = 0.5; up <= 20; up += 0.5) {
    const {roof, dry} = roofAt(up)
    if (roof) { covered++; assert.equal(dry, true, `roof ${up} m above`) }
    if (up > 14.5) assert.deepEqual([roof, dry], [false, false], `roof ${up} m above`)
  }
  for (const up of [2.4, 3, 4, 5, 6.5, 8, 10]) {
    const {roof, dry} = roofAt(up)
    assert.deepEqual([roof, dry], [true, true], `roof ${up} m above`)
  }
  assert.ok(covered >= 6)
  const beside = roofAt(4, 1)
  assert.deepEqual([beside.roof, beside.dry], [false, false])
})
