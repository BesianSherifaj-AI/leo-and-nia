import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '../web/vendor/three.module.min.js'
import {consoleLeadViewLimit, createConsoleLeadView, projectConsoleLeads} from '../web/console-lead-view.js'
import {consoleLeadBundle} from '../web/console-leads.js'
import {worldSnapshot, serializeSnapshot} from '../web/snapshot.js'
import {createConsoleLink, plug, unplug} from '../web/world/console-link.js'

const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
function addRig(s, number) {
  const devices = Object.fromEntries(roles.map((role, i) => [role, 't' + (number * roles.length + i + 1)]))
  const link = createConsoleLink(devices)
  s.worldSim.consoleLinks['private-rig-' + number] = link
  for (const [i, id] of Object.values(devices).entries()) {
    s.items[id] = {x: number + i / 8, y: 1, z: 1, yaw: .2, half: [.15, .09, .07]}
    s.things.push({id, yaw: .62})
  }
  assert.ok(plug(link, devices.videoCable, 0, devices.tv, 'video'))
  assert.ok(plug(link, devices.videoCable, 1, devices.console, 'video'))
  return link
}
function fixture() {
  const s = {time: 0, people: {}, things: [], items: {}, grid: {spin: {}, darts: []},
    worldSim: {version: 1, consoleLinks: {}}}
  return {s, link: addRig(s, 0)}
}

const packet = s => JSON.parse(serializeSnapshot({...worldSnapshot(s, {gearFor: () => ({})}), consoleLeads: projectConsoleLeads(s)}))
function geometry(parent) {
  const mesh = parent.children[0].children[0]
  return {mesh, vertices: mesh.geometry.getAttribute('position').array}
}

test('snapshot-only rendering matches the live lead bundle across wiring, hand and visibility changes', t => {
  const {s, link} = fixture()
  const {videoCable, console: box} = link.devices
  link.contacts = [{who: 'private contact', side: 'left', key: 'light'}]
  link.kit.game = {x: 1, y: 4, lit: []}
  const scene = new Group(), direct = new Group()
  const viewer = createConsoleLeadView(scene), resources = []
  const render = consoleLeadBundle(direct, resource => { resources.push(resource); return resource })
  t.after(() => { viewer.dispose(); for (const resource of resources) resource.dispose() })

  function compare() {
    const snap = packet(s)
    assert.equal(snap.items[box].yaw, undefined)
    assert.equal(snap.items[box].half, undefined)
    const encoded = JSON.stringify(snap.consoleLeads)
    assert.doesNotMatch(encoded, /private contact|private-rig|contacts|game|tvInput/)
    viewer.update(snap)
    render(s, link)
    const got = geometry(scene), expected = direct.children[0].geometry
    assert.equal(got.mesh.geometry.drawRange.count, expected.drawRange.count)
    const positions = expected.getAttribute('position').array
    assert.equal(got.vertices.length, positions.length)
    for (let i = 0; i < positions.length; i++) {
      assert.ok(Math.abs(got.vertices[i] - positions[i]) <= .0002, String(i))
    }
  }

  const before = JSON.stringify(s)
  compare()
  const {mesh} = geometry(scene)
  const initial = mesh.geometry.drawRange.count
  assert.ok(initial > 0)
  assert.equal(JSON.stringify(s), before)
  const version = mesh.geometry.getAttribute('position').version
  compare()
  assert.strictEqual(geometry(scene).mesh, mesh)
  assert.equal(mesh.geometry.getAttribute('position').version, version)

  s.people.Leo = {heldLeft: videoCable, left: {x: 1, y: 1.6, z: .4}}
  compare()
  assert.ok(mesh.geometry.drawRange.count > initial)
  assert.ok(unplug(link, videoCable, 0))
  compare()
  assert.equal(mesh.geometry.drawRange.count, initial)
  s.people.Leo = {held: videoCable, hand: {x: 1, y: 1.1, z: .5}}
  compare()
  s.items[videoCable].lost = true
  compare()
  assert.equal(mesh.geometry.drawRange.count, initial * .75)
  delete s.items[videoCable].lost
  delete s.people.Leo
  s.items[videoCable].hidden = true
  compare()
  assert.equal(mesh.geometry.drawRange.count, initial * .75)
})

test('receiver caps meshes, drops malformed rows, and disposes only its owned resources once', () => {
  const {s, link} = fixture()
  const root = new Group(), sibling = new Group()
  root.add(sibling)
  const view = createConsoleLeadView(root)
  const first = packet(s)
  view.update({items: first.items, people: {}, consoleLeads: [{devices: link.devices, cables: {}}]})
  assert.deepEqual(root.children, [sibling])
  view.update(first)
  const old = root.children[1].children[0]
  let disposedGeometry = 0, disposedMaterial = 0
  old.geometry.addEventListener('dispose', () => disposedGeometry++)
  old.material.addEventListener('dispose', () => disposedMaterial++)

  for (let i = 1; i <= consoleLeadViewLimit; i++) addRig(s, i)
  assert.equal(projectConsoleLeads(s).length, consoleLeadViewLimit)
  const next = packet(s)
  next.consoleLeads = [next.consoleLeads[0], ...next.consoleLeads, ...next.consoleLeads]
  view.update(next)
  assert.ok(root.children.length <= consoleLeadViewLimit + 1)
  assert.strictEqual(root.children[1].children[0], old)
  assert.equal(disposedGeometry, 0)
  view.update({...next, consoleLeads: []})
  assert.deepEqual(root.children, [sibling])
  assert.deepEqual([disposedGeometry, disposedMaterial], [1, 1])

  view.update(first)
  const replacement = root.children[1].children[0]
  let remaining = 0
  replacement.geometry.addEventListener('dispose', () => remaining++)
  view.dispose()
  view.dispose()
  view.update(first)
  assert.deepEqual(root.children, [sibling])
  assert.equal(remaining, 1)
})
