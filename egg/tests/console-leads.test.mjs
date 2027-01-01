import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '../web/vendor/three.module.min.js'
import {consoleLeadPaths, consoleLeadBundle} from '../web/console-leads.js'
import {createConsoleLink, plug, unplug} from '../web/world/console-link.js'
import {contactPoint} from '../web/world/console-contact.js'

function fixture() {
  const ids = ['supply','tv','controller','console','controllerCable','videoCable','powerLead1','powerLead2']
  const link = createConsoleLink(Object.fromEntries(ids.map(id => [id, id])))
  const world = {things: [], people: {}, items: Object.fromEntries(ids.map((id, i) => [id, {x:i/8,y:1,z:1,yaw:.64,half:[.1,.1,.1]}]))}
  return {world, link}
}

test('live endpoints follow the rotated sockets, loose prop and either solved hand', () => {
  const {world, link} = fixture()
  const paths = () => consoleLeadPaths(world, link).find(p => p.id === 'videoCable').ends.map(p => p.point)
  assert.ok(plug(link,'videoCable',0,'tv','video'))
  assert.ok(plug(link,'videoCable',1,'console','video'))
  const anchor = deviceId => contactPoint(world, link, {op:'plug', deviceId, port:'video'})
  assert.deepEqual(paths(), [anchor('tv'),anchor('console')])
  const palm = {x:.1,y:1.3,z:.34}
  world.people.Mira = {heldLeft:'videoCable',left:palm}
  assert.deepEqual(paths(), [anchor('tv'),palm,anchor('console')])
  assert.ok(unplug(link,'videoCable',0))
  world.people.Mira = {held:'videoCable',hand:palm}
  assert.deepEqual(paths(), [palm,anchor('console')])
  delete world.people.Mira
  const {x,y,z} = world.items.videoCable
  assert.deepEqual(paths(), [{x,y,z},anchor('console')])
  delete world.items.console
  assert.notDeepEqual(paths()[1], anchor('console'))
  assert.equal(paths()[1].x, x + .075)
})

test('CPU mesh updates drop removed leads and rigs without changing world state', () => {
  const {world, link} = fixture()
  const root = new Group()
  const update = consoleLeadBundle(root, resource => resource)
  const snapshot = JSON.stringify({world,link})
  const count = () => root.children[0].geometry.drawRange.count
  update(world,link)
  const full = count()
  assert.ok(full > 0)
  assert.equal(JSON.stringify({world,link}), snapshot)
  delete world.items.videoCable
  update(world,link)
  assert.equal(count(),full * .75)
  assert.ok(consoleLeadPaths(world,link).every(path => path.id !== 'videoCable'))
  update(world,null)
  assert.equal(count(),0)
})
