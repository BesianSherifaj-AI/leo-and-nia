// A compass and a coil through the host's own commands: the needle in the resident's own turn.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {scene} from '../web/agent.js'
import {god} from '../web/god.js'
import {spawnThing} from '../web/kits.js'
import {ready,dispose} from '../web/mechanics.js'
import {senses} from '../web/senses.js'
import {control} from '../web/workshop.js'
import {heldCompassDeg} from '../web/world/compass-live.js'

const reading=s=>heldCompassDeg(s,'Leo'),sentence=s=>/compass needle points (\d+)°/.exec(senses(s,'Leo').body)?.[1]
const run=(s,n)=>{for(let i=0;i<n;i++)tick(s,1/60)}
function world(){
  const s=createWorld(),host=god(s,{});s.people.You.away=true;s.settings={...s.settings,auto:false}
  Object.assign(s.people.Leo,{x:-14,z:9,yaw:0})
  return {s,host}
}

test('the host places a compass: the one who holds it reads north, and a save keeps it',()=>{
  const {s,host}=world()
  assert.equal(s.worldSim,undefined)
  const compass=host.thing('spawn','compass',{x:-14,z:8.5})
  assert.equal(s.worldSim.version,1);assert.equal(s.worldSim.compass.readerItem,compass.id)
  assert.equal(sentence(s),undefined,'nothing while it lies there')
  host.give('Leo',compass.id);run(s,5)
  assert.ok(Math.min(reading(s),360-reading(s))<.01);assert.ok(['0','360'].includes(sentence(s)))
  assert.doesNotMatch(senses(s,'Nia').body,/compass/)
  const again=upgrade(JSON.parse(JSON.stringify(s)))
  assert.equal(sentence(again),sentence(s));assert.ok(JSON.stringify(scene(again,'Leo')).includes('Compass'))
  assert.throws(()=>host.thing('spawn','compass',{x:-13,z:8.5}),/already a compass/)
  host.thing('drop',compass.id)
  const next=host.thing('spawn','compass',{x:-13,z:8.5}).id
  assert.equal(s.worldSim.compass.readerItem,next)
})
test('a switched-on coil the host placed turns the needle, off it does not, and its removal leaves north',async()=>{
  const {s,host}=world()
  try{
    const compass=host.thing('spawn','compass',{x:-14,z:8.5});host.give('Leo',compass.id);run(s,5)
    const at=s.items[compass.id]
    const coil=host.thing('spawn','test coil',{x:at.x-.1,z:at.z-.35})
    await ready(s)
    assert.deepEqual(s.worldSim.compass.coils.map(row=>row.thing),[coil.id])
    run(s,60)
    const turned=()=>Math.min(reading(s),360-reading(s))
    assert.ok(turned()<.1,'off: '+reading(s))
    assert.ok(control(s,'You',coil.id,'switch',1).ok);run(s,20)
    assert.ok(turned()>1,'on: '+reading(s))
    const again=upgrade(JSON.parse(JSON.stringify(s)))
    // A loaded world starts with its machine switches off. The calibration is kept, so the coil works again at once.
    assert.deepEqual(again.worldSim.compass,s.worldSim.compass)
    try{
      assert.ok(control(again,'You',coil.id,'switch',1).ok);run(again,20)
      assert.ok(Math.abs(reading(again)-reading(s))<.5,reading(again)+' after the save')
    }finally{dispose(again)}
    host.thing('drop',coil.id);run(s,2)
    assert.ok(turned()<.01,'removed: '+reading(s))
  }finally{dispose(s)}
})
test('an unlisted magnet silences the needle only when it is near',()=>{
  const {s,host}=world()
  const compass=host.thing('spawn','compass',{x:-14,z:8.5});host.give('Leo',compass.id);run(s,5)
  const magnet=spawnThing(s,{v:2,name:'Crane',parts:[{id:'m',kind:'magnet'}],links:[]},{x:-4,y:0,z:9})
  assert.ok(reading(s)!==null)
  s.items[magnet.id].x=-13;magnet.x=-13
  assert.equal(reading(s),null)
})
test('a world from a newer version is left alone, and other gadgets make no instrument state',()=>{
  const {s,host}=world()
  host.thing('spawn','lantern',{x:-14,z:9});assert.equal(s.worldSim,undefined)
  s.worldSim={version:2};const things=s.things.length
  assert.throws(()=>host.thing('spawn','compass',{x:-14,z:8.5}),/does not know/)
  assert.deepEqual(s.worldSim,{version:2});assert.equal(s.things.length,things)
})
test('the picture builder keeps its templates and draws the compass from its plain parts',async()=>{
  const {pattern}=await import('../web/crafted.js'),{gadgets}=await import('../web/kits.js')
  assert.equal(pattern(gadgets.lantern),'lantern');assert.ok(!pattern(gadgets.compass))
})
