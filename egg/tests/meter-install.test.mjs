import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {runDevices} from '../web/circuits.js'
import {installMeter} from '../web/world/meter-install.js'
import {environmentObservation} from '../web/world/environment-live.js'

function setup(){
  const s=createWorld(),at={x:1,y:1,z:1}
  const reader=spawnThing(s,{name:'Survey meter',size:'hand',parts:[{shape:'box',size:[1,1,1]}]},at)
  const lamp=spawnThing(s,{name:'Survey lamp',v:2,parts:[
    {kind:'battery',id:'supply',at:[-.1,0,0]}, {kind:'bulb',id:'bulbA',at:[.1,0,0]}
  ],links:[{a:'supply.plus',b:'bulbA.plus'},{a:'supply.minus',b:'bulbA.minus'}]},at)
  return {s,reader,lamp,request:{readerItem:reader.id,lamp:{thing:lamp.id,part:'bulbA'}}}
}

test('installing a powered lamp binds its solved intensity to a focused held meter across reload',()=>{
  const {s,reader,lamp,request}=setup()
  runDevices(s,.1)
  delete s.worldSim
  assert.ok(installMeter(s,request).ok)
  assert.deepEqual(s.worldSim,{version:1,environmentMeter:{version:1,...request}})
  const read=w=>environmentObservation(w,'Leo')
  assert.equal(read(s),'')
  s.people.Leo.heldLeft=reader.id
  s.minds.Leo.focus='body:rightHand'
  assert.equal(read(s),'')
  s.minds.Leo.focus='body:leftHand'
  const lx=w=>Number(read(w).match(/lamp contribution (\d+) lx\./)[1])
  s.items[reader.id].x+=1
  const near=lx(s)
  s.items[reader.id].x+=2
  const far=lx(s)
  assert.ok(near>far&&far>0)
  assert.equal(environmentObservation(s,'Nia'),'')
  const loaded=upgrade(JSON.parse(JSON.stringify(s)))
  runDevices(loaded,.1)
  assert.equal(lx(loaded),far)
  loaded.things=loaded.things.filter(t=>t.id!==lamp.id)
  assert.equal(read(loaded),'')
})

test('installation preserves the tone and other world systems and leaves newer versions alone',()=>{
  const {s,request}=setup()
  runDevices(s,.1)
  const existing={version:1,readerItem:request.readerItem,tone:{thing:request.lamp.thing,part:'beeper',note:12,dbAt1m:70}}
  s.worldSim={version:1,environmentMeter:existing,compass:{version:1}}
  assert.ok(installMeter(s,request).ok)
  assert.deepEqual(s.worldSim.environmentMeter.tone,existing.tone)
  assert.deepEqual(s.worldSim.compass,{version:1})
  for(const configure of [w=>{w.worldSim.version=2},w=>{w.worldSim.environmentMeter.version=2},
    w=>{w.worldSim.environmentMeter.readerItem='other'},w=>{w.worldSim=null},
    w=>{w.worldSim.environmentMeter.tone.note='middle C'}]){
    const w=structuredClone(s);configure(w)
    const before=JSON.stringify(w)
    assert.equal(installMeter(w,request).ok,false)
    assert.equal(JSON.stringify(w),before)
  }
})

test('unsolved, absent, hidden, unfinished and ineligible bindings cannot create meter state',()=>{
  const {s,reader,lamp,request}=setup()
  delete s.worldSim
  assert.equal(installMeter(s,request).ok,false)
  assert.equal(s.worldSim,undefined)
  runDevices(s,.1)
  for(const alter of [w=>{w.things=w.things.filter(t=>t.id!==lamp.id)},
    w=>{w.items[reader.id].hidden=true},w=>{w.items[lamp.id].lost=true},
    w=>{w.things.find(t=>t.id===reader.id).big=2},w=>{w.things.find(t=>t.id===lamp.id).done=0},
    w=>{w.work.devices[lamp.id].signals.bulbA.lumens=0},w=>{w.work.devices[lamp.id].physics='stored'}]){
    const w=structuredClone(s);alter(w)
    assert.equal(installMeter(w,request).ok,false)
    assert.equal(w.worldSim,undefined)
    assert.equal(environmentObservation(w,'Leo'),'')
  }
  assert.equal(installMeter(s,{...request,lamp:{thing:lamp.id,part:'supply'}}).ok,false)
})

test('only a passive hand prop outside other instrument and console bindings can be installed',()=>{
  const {s,request}=setup()
  runDevices(s,.1)
  s.worldSim={version:1,environmentMeter:{version:1,readerItem:request.readerItem,
    lamp:{thing:'previous',part:'oldBulb'}}}
  const reader=w=>w.things.find(t=>t.id===request.readerItem)
  for(const change of [
    w=>{reader(w).size='table'}, w=>{reader(w).food=true},
    w=>{reader(w).benchKind='hammer'}, w=>{reader(w).does=['water']},
    w=>{Object.assign(reader(w),{v:2,links:[]})},
    w=>{Object.assign(reader(w),{parts:[],done:0})},
    w=>{w.worldSim.compass={version:1,readerItem:request.readerItem,coils:[]}},
    w=>{w.worldSim.compass={version:1,readerItem:'other',coils:[{thing:request.lamp.thing}]}},
    w=>{w.worldSim.consoleLinks={bench:{devices:{controller:request.readerItem}}}},
    w=>{w.worldSim.consoleLinks={bench:{devices:{supply:request.lamp.thing}}}}
  ]){
    const w=structuredClone(s);change(w)
    const before=structuredClone(w.worldSim)
    assert.equal(installMeter(w,request).ok,false)
    assert.deepEqual(w.worldSim,before)
  }
  s.worldSim.compass={version:1,readerItem:'elsewhere',coils:[]}
  s.worldSim.consoleLinks={bench:{devices:{controller:'another'}}}
  assert.ok(installMeter(s,request).ok)
})
