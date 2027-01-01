import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '../web/vendor/three.module.min.js'
import {createConsoleLeadView, projectConsoleLeads} from '../web/console-lead-view.js'
import {publicView} from '../web/public-view.js'
import {createConsoleLink, plug, unplug} from '../web/world/console-link.js'
import {realWorker} from './screen-rig.mjs'

const roles = ['supply', 'console', 'tv', 'controller', 'powerLead1', 'powerLead2', 'controllerCable', 'videoCable']
const devices = Object.fromEntries(roles.map((role, i) => [role, 't' + (9001 + i)]))

function addRig(s) {
  const link = createConsoleLink(devices)
  assert.ok(link)
  for (const [i, id] of Object.values(devices).entries()) {
    s.items[id] = {x: 1 + i / 8, y: 1, z: 1, yaw: .2, half: [.15, .09, .07], still: true}
  }
  s.worldSim ??= {version: 1}
  s.worldSim.consoleLinks = {'private-rig': link}
  assert.ok(plug(link, devices.videoCable, 0, devices.tv, 'video'))
  return link
}
const scenes = r => r.packetsFor('viewer').filter(p => p.snap)
const carrying = r => scenes(r).filter(p => Object.hasOwn(p.snap, 'consoleLeads'))

test('a world without a rig never mentions leads, in full or later packets', t => realWorker(t, async r => {
  await r.input('attach')
  await r.tick(40)
  assert.ok(scenes(r).some(p => p.full) && scenes(r).length > 2)
  assert.equal(carrying(r).length, 0)
  assert.ok(!r.packets.some(p => p.includes('consoleLeads')))
}))

test('leads travel in the first packet, then only on change, and the mesh goes with the rig', t => realWorker(t, async r => {
  const link = addRig(r.s), root = new Group(), view = createConsoleLeadView(root)
  t.after(() => view.dispose())
  let scene = {}
  // The same merge as remote.js: a full packet starts afresh, a delta overlays.
  async function run(n = 12) {
    r.packets.length = 0
    await r.tick(n)
    for (const p of scenes(r)) scene = p.full ? {...p.snap} : Object.assign(scene, p.snap)
    view.update(scene)
    return carrying(r)
  }
  await r.input('attach')
  let sent = await run()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].full, true)
  assert.deepEqual(sent[0].snap.consoleLeads, JSON.parse(JSON.stringify(projectConsoleLeads(r.s))))
  assert.deepEqual(sent[0].snap.consoleLeads[0].cables.display, ['tv.video', null])
  assert.equal(root.children.length, 1)
  const drawn = root.children[0].children[0].geometry.drawRange.count
  assert.ok(drawn > 0)
  assert.equal((await run()).length, 0)

  assert.ok(plug(link, devices.videoCable, 1, devices.console, 'video'))
  sent = await run()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].full, false)
  assert.deepEqual(sent[0].snap.consoleLeads[0].cables.display, ['tv.video', 'console.video'])
  link.contacts = [{who: 'Leo', side: 'left', key: 'light'}]
  assert.equal((await run()).length, 0)
  assert.ok(unplug(link, devices.videoCable, 0))
  assert.equal((await run()).length, 1)

  await r.input('attach')
  sent = await run()
  assert.deepEqual(sent.map(p => p.full), [true])

  delete r.s.worldSim.consoleLinks['private-rig']
  sent = await run()
  assert.deepEqual(sent.map(p => p.snap.consoleLeads), [[]])
  assert.equal(root.children.length, 0)
  assert.equal((await run()).length, 0)
  await r.input('attach')
  assert.equal((await run()).length, 0)
}))

test('the public scene keeps only the drawn fields of a lead row', () => {
  const s = {items: {}, things: [], people: {}}
  addRig(s)
  const [row] = projectConsoleLeads(s), secret = 'PRIVATE words'
  const clean = JSON.parse(JSON.stringify(row)), dirty = structuredClone(clean)
  Object.assign(dirty, {name: secret, contacts: [{who: secret}], game: {lit: [secret]}, power: {tv: true}})
  Object.assign(dirty.devices, {spare: 't1', owner: secret})
  dirty.cables.audio = ['tv.video', null]
  dirty.sockets.tv.label = secret
  dirty.sockets.videoCable = {yaw: 1, half: [1, 1, 1]}
  const send = snap => publicView('A', JSON.parse(JSON.stringify(publicView('A', {snap}, true)))).snap
  assert.deepEqual(send({consoleLeads: [dirty]}), {consoleLeads: [clean]})
  assert.deepEqual(send({consoleLeads: []}), {consoleLeads: []})
  assert.deepEqual(send({worldSim: s.worldSim, consoleLinks: s.worldSim.consoleLinks, time: 1}), {time: 1})

  const bad = structuredClone(clean)
  bad.devices.tv = secret
  bad.cables.display = [secret, 'pad.out']
  bad.hidden = [secret]
  bad.sockets.tv = {yaw: secret, half: [secret, {x: 1}]}
  const out = send({consoleLeads: [bad]})
  assert.ok(!JSON.stringify(out).includes(secret))
  assert.deepEqual(out.consoleLeads[0].cables.display, [])
  const root = new Group(), view = createConsoleLeadView(root)
  view.update({items: s.items, people: {}, ...out})
  assert.equal(root.children.length, 0)
  view.dispose()
})
