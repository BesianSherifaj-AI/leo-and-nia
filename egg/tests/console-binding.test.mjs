import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld, upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {bindConsoleRig} from '../web/world/console-binding.js'
import {consoleLink} from '../web/world/console-world.js'
import {plug, setTVInput} from '../web/world/console-link.js'

function fixture() {
  const world = createWorld()
  function place(design) {
    return spawnThing(world, design, {x: 2, y: .8, z: 1}).id
  }
  function machine(name, parts) {
    return place({v: 2, name, size: 'hand', parts, links: []})
  }
  const devices = {
    supply: machine('Power pack', [{kind: 'battery', id: 'cell'}]),
    tv: machine('Monitor', [{kind: 'screen', id: 'glass'}])
  }
  for (const role of ['console','controller','powerLead1','powerLead2','controllerCable','videoCable']) {
    devices[role] = place({name: role, parts: [{shape: 'box', size: [2, 2, 2]}]})
  }
  return {world, machine, config: {devices, sourcePart: 'cell', screenPart: 'glass'}}
}

test('rebind preserves the placed rig and its wiring before and after engine reload', () => {
  const {world, config} = fixture()
  const rig = bindConsoleRig(world, 'den', config)
  assert.ok(rig)
  assert.deepEqual(rig.devices, config.devices)
  assert.ok(plug(rig, config.devices.videoCable, 0, config.devices.tv, 'video'))
  assert.ok(setTVInput(rig, config.devices.tv, 'other'))
  const saved = structuredClone(rig)
  for (const state of [world, upgrade(JSON.parse(JSON.stringify(world)))]) {
    const current = consoleLink(state, 'den')
    assert.equal(bindConsoleRig(state, 'den', config), current)
    assert.deepEqual(current, saved)
  }
})

test('invalid prop and workshop terminal choices leave the world untouched', () => {
  const {world, config, machine} = fixture()
  const onlyLoad = machine('Meter', [{kind: 'voltmeter', id: 'cell'}])
  const attempt = (changes, fields = {}) => {
    const before = structuredClone(world.worldSim)
    assert.equal(bindConsoleRig(world, 'den', {...config, devices: {...config.devices, ...changes}, ...fields}), null)
    assert.deepEqual(world.worldSim, before)
  }
  attempt({spare: config.devices.console})
  attempt({console: 'apple'})
  attempt({controller: 'missing'})
  attempt({controller: config.devices.console})
  attempt({supply: onlyLoad})
  attempt({tv: config.devices.supply, supply: config.devices.tv})
  const otherPack = machine('Second pack', [{kind: 'battery', id: 'glass'}])
  attempt({tv: otherPack})
  attempt({}, {screenPart: 'missing'})
  attempt({}, {sourcePart: 'missing'})
  world.items[config.devices.videoCable].hidden = true
  attempt({})
})

test('conflicting rig names and claims fail atomically', () => {
  const {world, config} = fixture()
  assert.ok(bindConsoleRig(world, 'den', config))
  const before = structuredClone(world.worldSim)
  assert.equal(bindConsoleRig(world, 'second', config), null)
  const {controller, console: box} = config.devices
  assert.equal(bindConsoleRig(world, 'den', {...config, devices: {...config.devices, controller: box, console: controller}}), null)
  assert.deepEqual(world.worldSim, before)
})
