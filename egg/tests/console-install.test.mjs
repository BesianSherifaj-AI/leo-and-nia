import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {consoleLink} from '../web/world/console-world.js'
import {consoleInstallChoices,installPlacedConsole} from '../web/world/console-install.js'
import {connections,plug} from '../web/world/console-link.js'

function setup() {
  const s=createWorld(), devices={}
  const designs={
    supply:{v:2,name:'Power pack',parts:[{id:'cell',kind:'battery'}],links:[]},
    tv:{v:2,name:'Television',parts:[{id:'panel',kind:'screen'}],links:[]}
  }
  for(const [i,role] of ['supply','tv','console','controller','powerLead1','powerLead2','controllerCable','videoCable'].entries()){
    devices[role]=spawnThing(s,designs[role]??{name:role,parts:[{shape:'box',size:[2,2,2]}]},
      {x:12+i*.6,y:.7,z:16}).id
  }
  return {s,request:{name:'den',devices,sourcePart:'cell',screenPart:'panel'}}
}

test('host selects placed props and real terminals; wiring and binding survive the released upgrade path',()=>{
  const {s,request}=setup(), d=request.devices
  const before=JSON.stringify([s.things,s.items])
  const choices=consoleInstallChoices(s)
  assert.equal(choices.length,8)
  assert.deepEqual(choices.find(r=>r.id===d.supply).sourceParts,['cell'])
  assert.deepEqual(choices.find(r=>r.id===d.tv).screenParts,['panel'])
  assert.equal(consoleLink(s,'den'),null)
  assert.ok(installPlacedConsole(s,request).ok)
  assert.equal(JSON.stringify([s.things,s.items]),before)
  assert.deepEqual(consoleInstallChoices(s),[])
  const rig=consoleLink(s,'den')
  assert.deepEqual(rig.devices,d)
  assert.ok(plug(rig,d.powerLead1,0,d.supply,'1'))
  const saved=JSON.stringify(rig)
  for(const name of ['den','other'])assert.equal(installPlacedConsole(s,{...request,name}).ok,false)
  assert.equal(JSON.stringify(rig),saved)
  assert.equal(consoleLink(s,'other'),null)
  const restored=consoleLink(upgrade(JSON.parse(JSON.stringify(s))),'den')
  assert.deepEqual(restored.devices,d)
  assert.deepEqual(connections(restored,d.powerLead1),[{deviceId:d.supply,port:'1'},null])
})

test('stale, incomplete, ambiguous or incompatible selections create no binding',()=>{
  const {s,request}=setup(), d=request.devices
  const invalid=[
    {...request,devices:{...d,videoCable:d.powerLead1}},
    {...request,devices:{...d,videoCable:'absent'}},
    {...request,devices:{...d,spare:'other'}},
    {...request,sourcePart:'absent'}, {...request,screenPart:'absent'},
    {...request,devices:{...d,supply:d.tv,tv:d.supply}},
    {...request,name:'__proto__'}
  ]
  for(const req of invalid){
    assert.equal(installPlacedConsole(s,req).ok,false)
    assert.equal(s.worldSim?.consoleLinks,undefined)
  }
  consoleInstallChoices(s)
  s.items[d.videoCable].hidden=true
  assert.equal(installPlacedConsole(s,request).ok,false)
  assert.ok(!consoleInstallChoices(s).some(q=>q.id===d.videoCable))
  delete s.items[d.videoCable].hidden
  s.things.find(t=>t.id===d.videoCable).done=0
  assert.equal(installPlacedConsole(s,request).ok,false)
  assert.equal(s.worldSim?.consoleLinks,undefined)
})
