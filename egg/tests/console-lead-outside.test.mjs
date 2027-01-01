import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {createConsoleLink, plug} from '../web/world/console-link.js'
import {projectConsoleLeads} from '../web/console-lead-view.js'
import {createWorld} from '../web/engine.js'

// The real outside.js on a stand-in page. Nothing is painted: only the scene graph is read.
const context = new Proxy({}, {
  get: (o, key) => key in o ? o[key] : key === 'measureText' ? () => ({width: 10}) :
    /Gradient/.test(key) ? () => ({addColorStop() {}}) :
      /ImageData/.test(key) ? (w, h) => ({data: new Uint8ClampedArray(w * h * 4 || 4)}) : () => {},
  set: (o, key, value) => { o[key] = value; return true }
})
const page = {
  document: {createElement: () => ({width: 1, height: 1, getContext: () => context}), getElementById: () => null,
    createElementNS: () => ({addEventListener() {}, removeEventListener() {}, style: {}})},
  Path2D: class { constructor() { return new Proxy(this, {get: () => () => {}}) } },
  Worker: undefined,
  fetch: async () => { throw Error('No network in this test') }
}

function maker() {
  const {Group, Mesh} = T, keep = r => r
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g }
  const mesh = (parent, geometry, paint, x = 0, y = 0, z = 0) => {
    const m = new Mesh(geometry, paint?.isMaterial ? paint : new T.MeshStandardMaterial({color: paint ?? '#ffffff'}))
    m.position.set(x, y, z); parent.add(m); return m
  }
  const texture = (w, h, draw) => { draw?.(context, w, h); return new T.CanvasTexture(page.document.createElement('canvas')) }
  const cube = () => new T.BoxGeometry(1, 1, 1)
  return {group, mesh, texture, keep, rand: () => .5, contact() {}, scrap: r => r.removeFromParent(), release: r => r.dispose(),
    box: (p, w, h, d, c, x, y, z) => mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z),
    cyl: (p, a, b, h, c, x, y, z) => mesh(p, new T.CylinderGeometry(a, b, h, 8), c, x, y, z),
    pipe: (p, points, r, c) => mesh(p, cube(), c), bake: g => mesh(g, cube())}
}

test('the real land view draws the leads, drops them with the rig, and frees them on closing', async t => {
  for (const [key, value] of Object.entries(page)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, {value, configurable: true, writable: true})
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key])
  }
  t.mock.method(console, 'warn', () => {})
  const {createOutside} = await import('../web/outside.js')
  const scene = new T.Group(), make = maker()
  const view = createOutside({scene, parent: new T.Group(), fx: new T.Group(), make, dot: make.texture(1, 1),
    gl: {compile() {}, capabilities: {getMaxAnisotropy: () => 1}}, assetHeaders: {}})
  const world = createWorld()
  const s = {...world, blocks: world.grid.cells, notes: {}, sheets: {}, gear: {}, shots: [], darts: [], spin: {},
    felled: [], news: {all: true, n: 1, list: []}}
  const camera = {position: new T.Vector3()}
  const draw = () => view.animate(s, .016, 0, 0, camera)
  const leads = () => {
    const found = []
    view.gear.traverse(m => { if (m.isMesh && m.geometry.drawRange.count > 0 && Number.isFinite(m.geometry.drawRange.count)) found.push(m) })
    return found
  }
  draw()
  assert.equal(leads().length, 0)
  const before = view.gear.children.length

  const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
  const devices = Object.fromEntries(roles.map((role, i) => [role, 't' + (9001 + i)]))
  for (const [i, id] of Object.values(devices).entries()) s.items[id] = {x: 1 + i / 8, y: 1, z: 1, yaw: 0, half: [.15, .09, .07]}
  const link = createConsoleLink(devices)
  assert.ok(plug(link, devices.videoCable, 0, devices.tv, 'video'))
  s.consoleLeads = projectConsoleLeads({...s, worldSim: {version: 1, consoleLinks: {den: link}}})
  draw()
  assert.equal(view.gear.children.length, before + 1)
  const [mesh] = leads()
  assert.ok(mesh)
  let freed = 0
  mesh.geometry.addEventListener('dispose', () => freed++)
  draw()
  assert.equal(leads()[0], mesh)
  s.consoleLeads = []
  draw()
  assert.deepEqual([view.gear.children.length, freed], [before, 1])

  s.consoleLeads = projectConsoleLeads({...s, worldSim: {version: 1, consoleLinks: {den: link}}})
  draw()
  leads()[0].geometry.addEventListener('dispose', () => freed++)
  view.dispose()
  assert.deepEqual([leads().length, freed], [0, 2])
})
