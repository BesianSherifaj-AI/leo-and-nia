import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '../web/vendor/three.module.min.js'
import {consoleTVFrame, restoreConsoleTVFrame} from '../web/console-tv.js'
import {publicView} from '../web/public-view.js'
import {serializeSnapshot, worldSnapshot} from '../web/snapshot.js'
import {gear} from '../web/workshop.js'
import {machineView} from '../web/workview.js'
import {button, plug, setPower, setTVInput, unplug} from '../web/world/console-link.js'
import {installConsoleRig} from '../web/world/console-world.js'

const ids = {
  supply: 'supply', console: 'console', tv: 'tv', controller: 'controller',
  powerLead1: 'lead1', powerLead2: 'lead2', controllerCable: 'padCable', videoCable: 'videoCable'
}
const screen = 'screen'

function studio() {
  const part = {id: screen, kind: 'screen', at: [0, 0, 0]}
  const tv = {id: ids.tv, v: 2, done: 1, parts: [part], links: []}
  const supply = {id: ids.supply, v: 2, done: 1, parts: [{id: 'power', kind: 'battery', at: [0, 0, 0]}], links: []}
  const items = Object.fromEntries(Object.values(ids).map((id, x) => [id, {x, y: 0, z: 0}]))
  const s = {time: 0, people: {}, things: [tv, supply], items, grid: {spin: {}, darts: []}}
  const link = installConsoleRig(s, 'den', {devices: ids, sourcePart: 'power', screenPart: screen})
  assert.ok(link)
  return {s, link, tv}
}

function wire(link, cable, a, aPort, b, bPort) {
  assert.ok(plug(link, cable, 0, a, aPort))
  assert.ok(plug(link, cable, 1, b, bPort))
}
function switchOn(link) {
  wire(link, ids.powerLead1, ids.supply, '1', ids.console, 'power')
  wire(link, ids.powerLead2, ids.supply, '2', ids.tv, 'power')
  wire(link, ids.controllerCable, ids.controller, 'out', ids.console, 'pad')
  wire(link, ids.videoCable, ids.console, 'video', ids.tv, 'video')
  for (const id of [ids.supply, ids.tv, ids.console]) assert.ok(setPower(link, id, true))
}
function tap(link, key) {
  assert.ok(button(link, ids.controller, 'Leo', key, true), key)
  button(link, ids.controller, 'Leo', key, false)
}

const makeSnapshot = s => worldSnapshot(s, {gearFor: t => gear(s, t.id)})
const send = ({snap, full = false}) =>
  publicView('A', JSON.parse(JSON.stringify(publicView('A', {snap, full}, true))))
const bytes = s => Buffer.byteLength(s)

function canvasFactory() {
  const pixels = new Uint32Array(256 * 128), text = []
  let bg
  const context = {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    translate(x, y) { assert.deepEqual([x, y], [0, 0]) },
    scale(x, y) { assert.deepEqual([x, y], [1, 1]) },
    fillRect(x, y, w, h) {
      const color = Number('0x' + this.fillStyle.slice(1))
      if (w === 256 && h === 128) {text.length = 0; bg = this.fillStyle}
      for (let row = y; row < y + h; row++) pixels.fill(color, row * 256 + x, row * 256 + x + w)
    },
    fillText(value, x, y) { text.push([value, x, y, this.fillStyle, this.font]) }
  }
  return {
    getContext: () => context,
    capture: () => ({pixels: pixels.slice(), text: text.slice(), bg})
  }
}

function viewer(t, machine) {
  const view = machineView(new Group(), machine)
  t.after(() => view.dispose())
  const panel = view.records.get(screen).node.children.flatMap(node => node.children)
    .find(mesh => mesh.material?.map?.isCanvasTexture)
  assert.ok(panel)
  const texture = panel.material.map
  return {show: view.update, capture: texture.image.capture, version: () => texture.version}
}

test('each snapshot carries compact TV state through both public projections and renders the same screen', t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('TV artwork is local'))
  const previous = globalThis.document
  globalThis.document = {createElement: canvasFactory}
  t.after(() => {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  })
  const {s, link, tv} = studio()
  const direct = viewer(t, tv), remote = viewer(t, tv)
  function check(full = false) {
    const original = gear(s, ids.tv), snap = makeSnapshot(s)
    const wireGear = send({snap, full}).snap.gear[ids.tv]
    assert.deepEqual(wireGear.display, {part: screen, frame: {visual: original.display.frame.visual}})
    direct.show(original)
    remote.show(wireGear)
    assert.deepEqual(remote.capture(), direct.capture())
    return snap
  }
  check(true)
  switchOn(link)
  const snap = check()
  const game = gear(s, ids.tv)
  assert.ok(game.display.frame.ops.length > 25)
  const original = {...snap, gear: {...snap.gear, [ids.tv]: game}}
  const before = bytes(serializeSnapshot(original)), after = bytes(serializeSnapshot(snap))
  assert.ok(before - after > 1800, `raw snapshot saved only ${before - after} bytes`)
  const publicBefore = bytes(JSON.stringify(publicView('A', {snap: original})))
  const publicAfter = bytes(JSON.stringify(publicView('A', {snap})))
  assert.ok(publicAfter < publicBefore, {publicBefore, publicAfter})
  t.diagnostic(`world snapshot ${before} → ${after} bytes (${before - after} saved); existing public projection ${publicBefore} → ${publicAfter} bytes`)

  const still = remote.version()
  for (let i = 0; i < 3; i++) check()
  assert.equal(remote.version(), still)
  for (const key of 'up up up up right right right right'.split(' ')) tap(link, key)
  check()
  const unlit = remote.capture(), unlitRev = remote.version()
  tap(link, 'light') // The player still covers the same beacon, but the score changes.
  check()
  assert.deepEqual(remote.capture().pixels, unlit.pixels)
  assert.deepEqual(remote.capture().text.map(([text]) => text), ['BEACONS', '1'])
  assert.equal(remote.version(), unlitRev + 1)

  // A new or reconnected viewer can start with this packet, including a
  // legacy projected packet with an empty ops array and a visual string.
  const joined = viewer(t, tv), reconnected = viewer(t, tv)
  const current = send({snap: makeSnapshot(s), full: true}).snap.gear[ids.tv]
  const oldProjection = send({snap: {...snap, gear: {...snap.gear, [ids.tv]: gear(s, ids.tv)}}}).snap.gear[ids.tv]
  assert.deepEqual(oldProjection.display.frame.ops, [])
  joined.show(current)
  reconnected.show(oldProjection)
  assert.deepEqual(joined.capture(), remote.capture())
  assert.deepEqual(reconnected.capture(), remote.capture())

  assert.ok(unplug(link, ids.videoCable, 1))
  check()
  assert.deepEqual(remote.capture().text.map(([text]) => text), ['NO SIGNAL'])
  assert.ok(plug(link, ids.videoCable, 1, ids.tv, 'video'))
  assert.ok(setTVInput(link, ids.tv, 'other'))
  check()
  assert.deepEqual(remote.capture().text.map(([text]) => text), ['NO SIGNAL'])
  assert.ok(setTVInput(link, ids.tv, 'video'))
  check()
  assert.deepEqual(remote.capture().text.map(([text]) => text), ['BEACONS', '1'])
  for (const key of 'down down down left left up light down right right down light'.split(' ')) tap(link, key)
  check()
  assert.deepEqual(remote.capture().text.map(([text]) => text), ['BEACONS', '3', 'COMPLETE'])
  const joinedAfterWin = viewer(t, tv)
  joinedAfterWin.show(send({snap: makeSnapshot(s), full: true}).snap.gear[ids.tv])
  assert.deepEqual(joinedAfterWin.capture(), remote.capture())
  assert.ok(setPower(link, ids.tv, false))
  check()
  assert.deepEqual(remote.capture().text, [])
  assert.equal(remote.capture().bg, '#080d12')
})

test('a normal linked program monitor keeps its own display commands', () => {
  const {s} = studio()
  s.displayLink = ids.tv + '.' + screen
  s.monitor = {w: 256, h: 128, serial: 123, ops: [['t', 1, 2, 'ordinary', '#ffffff', 16]]}
  assert.strictEqual(makeSnapshot(s).gear[ids.tv].display.frame, s.monitor)
  assert.deepEqual(gear(s, ids.tv).display.frame.ops, s.monitor.ops)
})

test('the compact TV decoder rejects malformed state before building a picture', () => {
  const {link} = studio()
  switchOn(link)
  const full = consoleTVFrame(link, ids.tv)
  const prefix = 'console-tv/'
  const [, , rows] = JSON.parse(full.visual.slice(prefix.length))
  for (const invalid of [
    'other/' + full.visual, prefix + '[',
    prefix + ' '.repeat(81),
    prefix + JSON.stringify(['play', 0, rows.slice(1)]),
    prefix + JSON.stringify(['play', 0, [...rows.slice(1), '@....\n']]),
    prefix + JSON.stringify(['play', 0, [...rows.slice(1), '@...x']]),
    prefix + JSON.stringify(['play', 0, [...rows.slice(1), '@@...']]),
    prefix + JSON.stringify(['play', -1, rows]),
    prefix + JSON.stringify(['play', '.5', rows]),
    prefix + JSON.stringify(['play', 0.5, rows]),
    prefix + JSON.stringify(['play', 3, rows]),
    prefix + JSON.stringify(['won', 0, rows]),
    prefix + JSON.stringify(['won', 3, rows]),
    prefix + JSON.stringify(['play', 0, [...rows.slice(1), '@+...']])
  ]) assert.equal(restoreConsoleTVFrame(invalid), null, invalid)
  assert.deepEqual(restoreConsoleTVFrame(full.visual), full)
})
