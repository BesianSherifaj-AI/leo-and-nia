import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {runDevices} from '../web/circuits.js'
import {scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {heldReading,senses,bodyText} from '../web/senses.js'

const own=(s,n='Leo')=>scene(s,n,attention(s,n,true))
const count=(v,re)=>(JSON.stringify(v).match(re)||[]).length

function compass(){
  const s=createWorld(),reader=spawnThing(s,{name:'Compass',parts:[{shape:'box',size:[1,1,1]}]},{x:1,y:1,z:1})
  s.worldSim={version:1,compass:{version:1,readerItem:reader.id,coils:[]}}
  s.people.Leo.held=reader.id
  return {s,reader}
}

test('the holder of a compass is told its bearing once, in their own turn and in the full view',()=>{
  const {s}=compass(),line='Your compass needle points 0° clockwise from north.'
  assert.equal(heldReading(s,'Leo'),line)
  assert.equal(own(s).reading,line)
  assert.equal(count(own(s),/compass needle/g),1)
  assert.equal(count(scene(s,'Leo'),/compass needle/g),1)
  assert.equal(senses(s,'Leo').body,bodyText(s,'Leo')+' '+line)
  const before=JSON.stringify(s)
  heldReading(s,'Leo')
  assert.equal(JSON.stringify(s),before)
})

test('nobody else is told, and neither is a holder who put it down or sleeps',()=>{
  const {s,reader}=compass()
  assert.equal(heldReading(s,'Nia'),'')
  assert.ok(!Object.hasOwn(own(s,'Nia'),'reading'))
  s.people.Leo.asleep=true
  assert.ok(!Object.hasOwn(own(s),'reading'))
  s.people.Leo.asleep=false
  s.people.Leo.held=null;s.people.Leo.heldLeft=reader.id
  assert.ok(own(s).reading)
  s.people.Leo.heldLeft=null
  assert.ok(!Object.hasOwn(own(s),'reading'))
})

test('a world without an instrument has the same turn as before, with no reading field',()=>{
  const s=createWorld(),plain=JSON.stringify(own(s))
  s.worldSim={version:1}
  assert.equal(JSON.stringify(own(s)),plain)
  assert.ok(!plain.includes('"reading"'))
  assert.equal(senses(s,'Leo').body,bodyText(s,'Leo'))
})

test('the meter in the hand that is looked at is read in the same turn',()=>{
  const s=createWorld(),at={x:1,y:1,z:1}
  const reader=spawnThing(s,{name:'Meter',parts:[{shape:'box',size:[1,1,1]}]},at)
  const lamp=spawnThing(s,{name:'Lamp',v:2,parts:[{kind:'battery',id:'cell',at:[-.1,0,0]},{kind:'bulb',id:'light',at:[.1,0,0]}],
    links:[{a:'cell.plus',b:'light.plus'},{a:'cell.minus',b:'light.minus'}]},at)
  s.worldSim={version:1,environmentMeter:{version:1,readerItem:reader.id,lamp:{thing:lamp.id,part:'light'}}}
  s.people.Leo.held=reader.id;s.minds.Leo.focus='body:rightHand';s.items[reader.id].x+=2
  runDevices(s,.1)
  assert.match(own(s).reading,/^Meter estimates lamp contribution \d+ lx\.$/)
  assert.equal(count(scene(s,'Leo'),/Meter estimates/g),1)
})
