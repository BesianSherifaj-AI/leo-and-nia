import test from 'node:test'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {installConsoleRig,stepConsoleWorld} from '../web/world/console-world.js'
import {restoreConsoleLinks} from '../web/world/console-restore.js'
import {connections,frame,plug,setPower,unplug} from '../web/world/console-link.js'

function fixture(count=10){
  const s=createWorld()
  const devices={}
  const designs={
    supply:{v:2,name:'Supply',parts:[{kind:'voltmeter',id:'output'}],links:[]},
    tv:{v:2,name:'TV',parts:[{kind:'screen',id:'screen'}],links:[]}
  }
  // Put each model behind the unbound props in lookup order, as in the intake reproduction.
  for(let i=0;i<count-8;i++)s.things.push({id:'unused'+i})
  for(const [i,role] of ['supply','console','tv','controller','powerLead1','powerLead2','controllerCable','videoCable'].entries()){
    devices[role]=spawnThing(s,designs[role]??{name:role,parts:[{shape:'box',size:[2,2,2]}]},{x:2.5+i*.10,y:.8,z:1}).id
  }
  const link=installConsoleRig(s,'den',{devices,sourcePart:'output',screenPart:'screen'})
  for(const [role,a,ap,b,bp] of [['powerLead1','supply','1','console','power'],['powerLead2','supply','2','tv','power'],['controllerCable','controller','out','console','pad'],['videoCable','console','video','tv','video']]){
    assert.ok(plug(link,devices[role],0,devices[a],ap))
    assert.ok(plug(link,devices[role],1,devices[b],bp))
  }
  for(const r of ['console','tv'])setPower(link,devices[r],true)
  s.work??={devices:{}}
  s.work.devices[devices.supply]={signals:{output:{powered:true,plus:6,minus:0}}}
  stepConsoleWorld(s)
  assert.equal(frame(link,devices.tv).mode,'play')
  return {s,link,devices}
}

test('a disconnected stored lead leaves the TV playing through ticks and reload',()=>{
  const {s,link,devices:d}=fixture()
  for(const end of [0,1])assert.ok(unplug(link,d.controllerCable,end))
  s.items[d.controllerCable].hidden=9e12
  for(const w of [s,JSON.parse(JSON.stringify(s))]){
    if(w!==s)restoreConsoleLinks(w)
    const rig=w.worldSim.consoleLinks.den
    assert.equal(rig.ready,true)
    stepConsoleWorld(w)
    assert.equal(frame(rig,d.tv).mode,'play')
    assert.deepEqual(connections(rig,d.controllerCable),[null,null])
    const attached=connections(rig,d.videoCable)
    w.items[d.videoCable].lost=true
    stepConsoleWorld(w)
    assert.equal(rig.ready,false)
    assert.equal(frame(rig,d.tv).mode,'off')
    assert.deepEqual(connections(rig,d.videoCable),attached)
    delete w.items[d.videoCable].lost
    stepConsoleWorld(w)
    assert.equal(frame(rig,d.tv).mode,'play')
  }
})

test('a lead attached at just one end must still be present and finished',()=>{
  const {s,link,devices:d}=fixture()
  assert.ok(unplug(link,d.controllerCable,0))
  const attached=connections(link,d.controllerCable)
  const prop=s.things.find(t=>t.id===d.controllerCable)
  prop.done=0
  stepConsoleWorld(s)
  assert.equal(link.ready,false)
  assert.deepEqual(connections(link,d.controllerCable),attached)
  prop.done=prop.parts.length
  stepConsoleWorld(s)
  assert.equal(frame(link,d.tv).mode,'play')
})

test('readiness uses current props after reorder, replacement, deletion and return',()=>{
  const {s,link,devices:d}=fixture(400)
  const i=s.things.findIndex(t=>t.id===d.supply)
  const original=s.things[i]
  s.things.reverse()
  const j=s.things.indexOf(original)
  s.things[j]={...original,done:0}
  stepConsoleWorld(s)
  assert.equal(link.ready,false)
  s.things.splice(j,1)
  stepConsoleWorld(s)
  assert.equal(link.ready,false)
  s.things=[...s.things,original]
  stepConsoleWorld(s)
  assert.equal(link.ready,true)
  s.items[d.supply]={...s.items[d.supply],hidden:true}
  stepConsoleWorld(s)
  assert.equal(link.ready,false)
})

test('per-rig steady tick cost at 10 and 400 world things',()=>{
  for(const count of [10,400]){
    const {s,link,devices}=fixture(count)
    for(let i=0;i<2000;i++)stepConsoleWorld(s)
    const timings=[]
    for(let pass=0;pass<7;pass++){
      const t=performance.now()
      for(let i=0;i<3000;i++)stepConsoleWorld(s)
      timings.push((performance.now()-t)/3)
    }
    timings.sort((a,b)=>a-b)
    console.log(count+' things, median '+timings[3].toFixed(3)+' µs per tick (7 × 3000)')
    assert.equal(frame(link,devices.tv).mode,'play')
  }
})
