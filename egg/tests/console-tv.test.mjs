import test from 'node:test'
import assert from 'node:assert/strict'
import {Group, SRGBColorSpace} from '../web/vendor/three.module.min.js'
import {machineView} from '../web/workview.js'
import {consoleTVFrame} from '../web/console-tv.js'
import {gear} from '../web/workshop.js'
import {button, createConsoleLink, frame, plug, setPower, setTVInput, unplug} from '../web/world/console-link.js'
import {restoreConsoleLinks} from '../web/world/console-restore.js'
import {installConsoleRig} from '../web/world/console-world.js'

const ids = {
  supply: 'outlet', console: 'console', tv: 'display', controller: 'controller',
  powerLead1: 'console-lead', powerLead2: 'tv-lead', videoCable: 'video-lead',
  controllerCable: 'controller-lead'
}

function wire(link, cable, a, aPort, b, bPort) {
  assert.ok(plug(link, cable, 0, a, aPort))
  assert.ok(plug(link, cable, 1, b, bPort))
}

function tap(link, key) {
  const applied = button(link, ids.controller, 'Nia', key, true)
  button(link, ids.controller, 'Nia', key, false)
  return applied
}

function placedTV() {
  const things = [
    {id: ids.supply, v: 2, parts: [{kind: 'battery', id: 'out', at: [0, 0, 0]}], links: [], done: 1},
    {id: ids.tv, v: 2, parts: [{kind: 'screen', id: 'screen', at: [0, 0, 0]}], links: [], done: 1}
  ]
  const items = Object.fromEntries(Object.values(ids).map((id, x) => [id, {x, y: 0, z: 0}]))
  const s = {things, items}
  const link = installConsoleRig(s, 'den', {devices: ids, sourcePart: 'out', screenPart: 'screen'})
  assert.ok(link)
  return {s, link}
}

// The TV uses drawPixels at its native 256×128 size, so its Canvas2D transforms
// are identity. Rasterize the solid fills and record text calls without a DOM or GPU.
function makeCanvas() {
  const canvas = {width: 0, height: 0}
  const fills = new Map()
  const texts = []
  const context = {
    fillStyle: '',
    save() {},
    restore() {},
    translate(x, y) { assert.deepEqual([x, y], [0, 0]) },
    scale(x, y) { assert.deepEqual([x, y], [1, 1]) },
    beginPath() {},
    rect(x, y, w, h) { assert.deepEqual([x, y, w, h], [0, 0, canvas.width, canvas.height]) },
    clip() {},
    fillRect(x, y, w, h) {
      if (w === canvas.width && h === canvas.height) texts.length = 0
      for (let row = y; row < y + h; row++) {
        for (let col = x; col < x + w; col++) fills.set(row * canvas.width + col, this.fillStyle)
      }
    },
    fillText(text) { texts.push(text) }
  }
  return Object.assign(canvas, {
    getContext(kind) { assert.equal(kind, '2d'); return context },
    pixel(x, y) { return fills.get(y * canvas.width + x) },
    texts
  })
}

test('a workshop TV mesh displays and updates console-link pixels and releases its texture', t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('TV rendering should be local'))
  const previousDocument = globalThis.document
  globalThis.document = {
    createElement(tag) { assert.equal(tag, 'canvas'); return makeCanvas() }
  }
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  })

  const link = createConsoleLink(ids)
  const parent = new Group()
  const part = 'screen'
  const display = machineView(parent, {
    id: ids.tv, parts: [{kind: 'screen', id: part, at: [0, 0, 0]}]
  })
  t.after(() => display.dispose())
  assert.deepEqual(display.errors, [])
  const panel = display.records.get(part).node.children.flatMap(node => node.children)
    .find(mesh => mesh.material?.map?.isCanvasTexture)
  assert.ok(panel?.isMesh)
  assert.equal(panel.parent.parent.parent, display.root)
  assert.equal(display.root.parent, parent)
  assert.ok(panel.geometry.attributes.uv)
  assert.ok(panel.visible)
  const texture = panel.material.map
  const canvas = texture.image
  assert.equal(texture.colorSpace, SRGBColorSpace)
  const update = (source = link) => display.update({
    display: {part, frame: consoleTVFrame(source, ids.tv)}
  })

  update()
  const off = canvas.pixel(128, 64)
  const offVersion = texture.version
  assert.deepEqual(canvas.texts, [])
  update()
  update(null)
  assert.equal(texture.version, offVersion)

  wire(link, ids.powerLead1, ids.supply, '1', ids.console, 'power')
  wire(link, ids.powerLead2, ids.supply, '2', ids.tv, 'power')
  wire(link, ids.controllerCable, ids.controller, 'out', ids.console, 'pad')
  for (const device of [ids.supply, ids.console, ids.tv]) assert.ok(setPower(link, device, true))
  update()
  const noSignal = canvas.pixel(128, 64)
  assert.notEqual(noSignal, off)
  assert.deepEqual(canvas.texts, ['NO SIGNAL'])
  assert.equal(texture.version, offVersion + 1)

  wire(link, ids.videoCable, ids.console, 'video', ids.tv, 'video')
  update()
  assert.deepEqual(canvas.texts, ['BEACONS', '0'])
  assert.equal(texture.version, offVersion + 2)
  const pixel = (column, row) => canvas.pixel(23 + column * 22, 20 + row * 22)
  const player = pixel(0, 4)
  const floor = pixel(1, 4)
  assert.equal(new Set([player, floor, pixel(1, 1), pixel(4, 0)]).size, 4)
  assert.ok(tap(link, 'right'))
  update()
  assert.equal(pixel(0, 4), floor)
  assert.equal(pixel(1, 4), player)
  assert.equal(texture.version, offVersion + 3)

  assert.ok(unplug(link, ids.videoCable, 1))
  update()
  assert.equal(canvas.pixel(128, 64), noSignal)
  assert.deepEqual(canvas.texts, ['NO SIGNAL'])
  assert.ok(plug(link, ids.videoCable, 1, ids.tv, 'video'))
  update()
  assert.equal(pixel(0, 4), floor)
  assert.equal(pixel(1, 4), player)

  assert.ok(setTVInput(link, ids.tv, 'other'))
  update()
  assert.deepEqual(canvas.texts, ['NO SIGNAL'])
  assert.ok(setTVInput(link, ids.tv, 'video'))
  assert.ok(unplug(link, ids.powerLead2, 1))
  update()
  assert.equal(canvas.pixel(128, 64), off)
  assert.deepEqual(canvas.texts, [])
  assert.ok(plug(link, ids.powerLead2, 1, ids.tv, 'power'))
  update()
  assert.equal(pixel(1, 4), player)

  const unlitBeacon = pixel(2, 2)
  for (const key of 'right up up light down right right down light up up up up light'.split(' ')) {
    assert.ok(tap(link, key), key)
  }
  update()
  assert.deepEqual(canvas.texts, ['BEACONS', '3', 'COMPLETE'])
  assert.notEqual(pixel(2, 2), unlitBeacon)
  assert.ok(tap(link, 'restart'))
  update()
  assert.deepEqual(canvas.texts, ['BEACONS', '0'])
  assert.equal(pixel(0, 4), player)
  assert.equal(pixel(2, 2), unlitBeacon)

  let textureDisposals = 0
  let materialDisposals = 0
  texture.addEventListener('dispose', () => textureDisposals++)
  panel.material.addEventListener('dispose', () => materialDisposals++)
  display.dispose()
  assert.equal(parent.children.length, 0)
  assert.equal(textureDisposals, 1)
  assert.equal(materialDisposals, 1)
})

test('the visual revision changes when lighting a covered beacon leaves its rows unchanged', () => {
  const {s, link} = placedTV()
  wire(link, ids.powerLead1, ids.supply, '1', ids.console, 'power')
  wire(link, ids.powerLead2, ids.supply, '2', ids.tv, 'power')
  wire(link, ids.controllerCable, ids.controller, 'out', ids.console, 'pad')
  wire(link, ids.videoCable, ids.console, 'video', ids.tv, 'video')
  for (const device of [ids.supply, ids.console, ids.tv]) assert.ok(setPower(link, device, true))
  for (const key of ['up', 'up', 'up', 'up', 'right', 'right', 'right', 'right']) assert.ok(tap(link, key))
  const rows = frame(link, ids.tv).rows
  const unlit = gear(s, ids.tv).display.frame
  assert.ok(tap(link, 'light'))
  assert.deepEqual(frame(link, ids.tv).rows, rows)
  const lit = gear(s, ids.tv).display.frame
  assert.notEqual(lit.visual, unlit.visual)
  assert.strictEqual(gear(s, ids.tv).display.frame, lit)
  assert.deepEqual(lit, consoleTVFrame(JSON.parse(JSON.stringify(link)), ids.tv))
  assert.deepEqual(consoleTVFrame(link, 'other-tv'), consoleTVFrame(null, ids.tv))
})

test('gear reuses the picture and reads live power, input and wiring before showing it', () => {
  const {s, link} = placedTV()
  const get = (world = s) => gear(world, ids.tv).display.frame
  const off = get()
  assert.equal(off.visual, 'console-tv/off')
  assert.strictEqual(get(), off)

  wire(link, ids.powerLead1, ids.supply, '1', ids.console, 'power')
  wire(link, ids.powerLead2, ids.supply, '2', ids.tv, 'power')
  wire(link, ids.controllerCable, ids.controller, 'out', ids.console, 'pad')
  for (const device of [ids.supply, ids.console, ids.tv]) assert.ok(setPower(link, device, true))
  const noSignal = get()
  assert.deepEqual(noSignal.ops.filter(([kind]) => kind === 't').map(op => op[3]), ['NO SIGNAL'])
  assert.strictEqual(get(), noSignal)

  wire(link, ids.videoCable, ids.console, 'video', ids.tv, 'video')
  const opening = get()
  assert.equal(gear(s, ids.tv).display.part, 'screen')
  for (let i = 0; i < 32; i++) assert.strictEqual(get(), opening)
  assert.ok(tap(link, 'restart'))
  assert.strictEqual(get(), opening, 'a restart at the starting position leaves the picture unchanged')
  assert.ok(tap(link, 'right'))
  const moved = get()
  assert.notEqual(moved.visual, opening.visual)
  assert.strictEqual(get(), moved)

  assert.ok(setTVInput(link, ids.tv, 'other'))
  assert.strictEqual(get(), noSignal)
  assert.ok(tap(link, 'right'))
  assert.ok(setTVInput(link, ids.tv, 'video'))
  const newPosition = get()
  assert.notEqual(newPosition.visual, moved.visual)

  assert.ok(unplug(link, ids.videoCable, 1))
  assert.strictEqual(get(), noSignal)
  assert.ok(plug(link, ids.videoCable, 1, ids.tv, 'video'))
  assert.strictEqual(get(), newPosition)
  assert.ok(setPower(link, ids.console, false))
  assert.strictEqual(get(), noSignal)
  assert.ok(setPower(link, ids.console, true))
  assert.strictEqual(get(), newPosition)
  assert.ok(unplug(link, ids.powerLead2, 1))
  assert.strictEqual(get(), off)
  assert.ok(plug(link, ids.powerLead2, 1, ids.tv, 'power'))
  assert.strictEqual(get(), newPosition)

  link.ready = false
  assert.strictEqual(get(), off)
  assert.ok(tap(link, 'restart'))
  assert.strictEqual(get(), off)
  link.ready = true
  assert.deepEqual(get(), opening)

  const save = JSON.stringify(s)
  assert.ok(!save.includes('console-tv/'))
  const loaded = JSON.parse(save)
  restoreConsoleLinks(loaded)
  const restoredState = JSON.stringify(loaded)
  const reloaded = get(loaded)
  assert.notStrictEqual(reloaded, get(), 'the loaded link starts with a fresh runtime cache')
  assert.deepEqual(reloaded, get())
  assert.strictEqual(get(loaded), reloaded)
  assert.equal(JSON.stringify(loaded), restoredState)
  assert.ok(tap(loaded.worldSim.consoleLinks.den, 'right'))
  assert.notEqual(get(loaded).visual, get().visual)
})
