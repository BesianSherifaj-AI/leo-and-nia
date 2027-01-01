import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
import {spawnable} from '../web/kits.js'
import {isMachine,runDevices} from '../web/circuits.js'
import {instrumentChoices,instrumentCommand} from '../web/instrument-install.js'
import {scene} from '../web/agent.js'
import {attention} from '../web/attention.js'

test('a host-placed meter reports lamp lux only to its holder, including after reload',()=>{
  const s=createWorld(),host=god(s,{})
  const config=structuredClone(s.worldSim)
  const meter=host.thing('spawn','environment meter',{x:18,y:0,z:19})
  assert.equal(meter.name,spawnable['environment meter'].name)
  assert.equal(meter.by,'You')
  assert.equal(meter.size,'hand')
  assert.equal(meter.big,0)
  assert.equal(isMachine(meter),false)
  assert.deepEqual(meter.does,[])
  assert.equal(meter.done,meter.parts.length)
  assert.ok([s.items[meter.id].x,s.items[meter.id].y,s.items[meter.id].z].every(Number.isFinite))
  assert.deepEqual(s.worldSim,config)

  const lamp=host.thing('spawn',{name:'Test lamp',v:2,parts:[
    {id:'cell',kind:'battery',at:[-.1,0,0]},{id:'part',kind:'bulb',at:[.1,0,0]}],
    links:[{a:'cell.plus',b:'part.plus'},{a:'cell.minus',b:'part.minus'}]},{x:22,y:0,z:19})
  runDevices(s,.1)
  assert.ok(s.work.devices[lamp.id].signals.part.lumens>0)
  assert.deepEqual(s.worldSim,config)
  const request={readerItem:meter.id,lamp:{thing:lamp.id,part:'part'}}
  const choices=instrumentChoices(s)
  assert.ok(choices.readers.some(row=>row.id===meter.id))
  assert.ok(choices.lamps.some(row=>row.thing===lamp.id&&row.part==='part'))
  const result=instrumentCommand(s,'meter-install',request)
  assert.equal(result.ok,true,result.text)
  assert.deepEqual(s.worldSim.environmentMeter,{version:1,...request})

  const resident=(world,name)=>scene(world,name,attention(world,name,true))
  const holderLux=world=>{
    const view=resident(world,'Leo')
    assert.match(view.reading,/^Meter estimates lamp contribution (\d+) lx\.$/)
    assert.equal(JSON.stringify(view).split('Meter estimates lamp contribution').length,2)
    return Number(view.reading.match(/(\d+) lx/)[1])
  }
  const silent=(world,name)=>{
    const view=resident(world,name)
    assert.ok(!Object.hasOwn(view,'reading'))
    assert.doesNotMatch(JSON.stringify(view),/Meter estimates lamp contribution/)
  }
  const placeHolder=distance=>{
    const origin=s.items[lamp.id],position={x:origin.x+distance,y:origin.y,z:origin.z}
    Object.assign(s.items[meter.id],position)
    Object.assign(s.people.Leo,{x:position.x,z:position.z})
  }
  s.people.Leo.heldLeft=meter.id
  s.minds.Leo.focus='body:leftHand'
  s.minds.Nia.focus='body:leftHand'
  placeHolder(.4)
  const near=holderLux(s)
  silent(s,'Nia')
  placeHolder(1.5)
  const far=holderLux(s)
  assert.ok(near>far&&far>0,`near ${near} lx, far ${far} lx`)

  const loaded=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(loaded.worldSim.environmentMeter,{version:1,...request})
  assert.equal(loaded.people.Leo.heldLeft,meter.id)
  assert.equal(loaded.minds.Leo.focus,'body:leftHand')
  runDevices(loaded,.1)
  assert.equal(holderLux(loaded),far)
  silent(loaded,'Nia')
  god(loaded,{}).thing('drop',lamp.id)
  assert.ok(!loaded.things.some(t=>t.id===lamp.id))
  silent(loaded,'Leo')
  silent(loaded,'Nia')
})
