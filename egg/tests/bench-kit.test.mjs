// The bench tools through the host's own commands only: nothing is injected into the world.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,reset,tick,upgrade} from '../web/engine.js'
import {compile,scene,surroundings} from '../web/agent.js'
import {god} from '../web/god.js'
import {gadgets,sets,spawnable} from '../web/kits.js'
import {worldSnapshot} from '../web/snapshot.js'
import {massKg} from '../web/weight.js'

const top={x:3.45,y:.78,z:1.05,support:true}
const kinds=['driver','hammer','nail','screw','wood']
const of=(s,kind)=>s.things.find(t=>t.benchKind===kind)?.id
const idle=p=>!p.action&&!p.queue.length
function settle(s,n='Leo',limit=40){
  for(let t=0;t<limit&&!idle(s.people[n]);t+=.05)tick(s,.05)
  assert.ok(idle(s.people[n]),'still busy: '+s.people[n].action?.op)
  return s.people[n].touch
}
function step(s,what,at,n='Leo'){
  const job=compile(s,n,{do:'use',what,at})
  assert.ok(!job.bad,job.result)
  enqueue(s,n,job.ops)
  return settle(s,n)
}
function bench(){
  const s=createWorld(),host=god(s,{});s.people.You.away=true
  host.thing('spawn','bench tool set',top)
  return {s,host}
}
const load=s=>upgrade(JSON.parse(JSON.stringify(s)))

test('one host command places the five pieces on the clicked table, and they are in the drawn snapshot',()=>{
  const {s}=bench()
  assert.deepEqual(s.things.map(t=>t.benchKind).sort(),kinds)
  for(let i=0;i<60;i++)tick(s,1/60)
  const snap=worldSnapshot(s,{printer:null,gearFor:t=>({yaw:t.yaw,done:t.done})})
  for(const t of s.things){
    const b=s.items[t.id],q=snap.items[t.id]
    assert.equal(b.benchKind,t.benchKind)
    assert.ok(q&&!q.hidden&&t.parts.length&&t.done===t.parts.length,t.name)
    assert.ok(Math.abs(b.y-b.half[1]-.78)<.01,t.name+' rests on the table, '+b.y)
    assert.equal(massKg(t.id,b,s),b.kg)
  }
  assert.deepEqual(s.things.map(t=>t.name).sort(),['hammer','nail 1','screw 1','screwdriver','wooden block'])
})
test('each piece can also be placed alone, and further ones get their own number',()=>{
  const s=createWorld(),host=god(s,{})
  for(const k of ['block','nail','nail','hammer','hammer','screw','screwdriver'])host.thing('spawn',k,{x:-14,z:9})
  assert.deepEqual(s.things.map(t=>t.name),['wooden block','nail 1','nail 2','hammer','hammer 2','screw 1','screwdriver'])
  host.thing('drop',s.things[1].id)
  assert.equal(host.thing('spawn','nail',{x:-14,z:9}).name,'nail 1')
  const copy=host.thing('spawn',of(s,'hammer'),{x:-12,z:9})
  assert.equal(copy.name,'hammer 3');assert.equal(s.items[copy.id].benchKind,'hammer')
})
test('the set needs a furniture top with room, says so, and leaves nothing behind when refused',()=>{
  const s=createWorld(),host=god(s,{}),items=Object.keys(s.items)
  assert.throws(()=>host.thing('spawn','bench tool set',{x:0,z:2}),/table/)
  assert.throws(()=>host.thing('spawn','bench tool set',{x:3.175,y:.94,z:5.2,support:true}),/room/)
  assert.deepEqual(s.things,[]);assert.deepEqual(Object.keys(s.items),items)
})
test('Leo seats and drives a nail and a screw in the same block through ordinary steps, and it survives a save',()=>{
  const {s}=bench()
  assert.match(step(s,of(s,'nail'),of(s,'wood')),/^Seated/)
  assert.match(step(s,of(s,'hammer'),of(s,'nail')),/Nail depth/)
  const first=s.fasteners[of(s,'nail')].depthM;assert.ok(first>0)
  step(s,of(s,'hammer'),of(s,'nail'));assert.ok(s.fasteners[of(s,'nail')].depthM>first)
  enqueue(s,'Leo',compile(s,'Leo',{do:'drop'}).ops);settle(s)
  assert.match(step(s,of(s,'screw'),of(s,'wood')),/^Seated/)
  assert.match(step(s,of(s,'driver'),of(s,'screw')),/Screw depth/)
  assert.equal(s.fasteners[of(s,'screw')].depthM,.001)
  const again=load(s)
  assert.deepEqual(again.fasteners,s.fasteners)
  for(const t of s.things)assert.deepEqual(again.things.find(q=>q.id===t.id),t)
  for(const t of s.things)assert.equal(again.items[t.id].benchKind,t.benchKind)
  step(again,of(again,'driver'),of(again,'screw'))
  assert.equal(again.fasteners[of(again,'screw')].depthM,.002)
})
test('the host clamps and releases the block; a loose block refuses a nail in plain words',()=>{
  const {s,host}=bench(),wood=of(s,'wood'),nail=of(s,'nail'),row=()=>s.things.find(t=>t.id===wood)
  assert.ok(row().clamped);const jaws=row().parts.length
  s.time+=1e6;assert.ok(s.items[wood].fixed>s.time,'the clamp does not run out');s.time-=1e6
  host.thing('unclamp',wood)
  assert.ok(!row().clamped&&!s.items[wood].fixed&&row().parts.length<jaws)
  assert.match(step(s,nail,wood),/block is not clamped/i)
  assert.equal(s.fasteners,undefined);assert.equal(s.people.Leo.held||s.people.Leo.heldLeft,nail)
  const loose=load(s);assert.ok(!loose.items[wood].fixed)
  host.thing('clamp',wood);assert.ok(row().clamped&&row().parts.length===jaws&&row().done===jaws)
  const saved=load(s);assert.ok(saved.items[wood].fixed>saved.time)
  assert.match(step(saved,nail,wood),/^Seated/)
  assert.throws(()=>host.thing('clamp',nail),/block/)
})
test('a held block cannot be clamped, and a clamped one comes loose when the host moves it',()=>{
  const {s,host}=bench(),wood=of(s,'wood'),nail=of(s,'nail')
  step(s,nail,wood)
  host.thing('move',wood,{x:-2,z:1});assert.ok(!s.items[wood].fixed)
  tick(s,1);assert.ok(s.items[wood].y<.1);assert.ok(Math.hypot(s.items[nail].x-s.items[wood].x,s.items[nail].z-s.items[wood].z)<.2)
  host.thing('move',nail,{x:-1,z:2});tick(s,1)
  assert.ok(!s.fasteners[nail]);assert.ok(Math.abs(s.items[nail].x+1)<.05)
  host.give('Leo',wood);assert.throws(()=>host.thing('clamp',wood),/put it down/i)
})
test('a reset of the surroundings keeps the tools usable',()=>{
  const {s}=bench();reset(s,'Environment')
  for(const t of s.things){assert.equal(s.items[t.id].benchKind,t.benchKind);assert.ok(s.items[t.id].half)}
  assert.ok(s.items[of(s,'wood')].fixed>s.time)
})
test('a world without the kit is the same as before',()=>{
  const s=createWorld()
  assert.ok(!/benchKind|clamped|fasteners/.test(JSON.stringify(s)))
  const t=god(s,{}).thing('spawn','lantern',{x:-14,z:9})
  assert.deepEqual(Object.keys(s.items[t.id]),['x','y','z','vx','vy','vz'])
  assert.ok(!('benchKind' in t)&&!('clamped' in t));assert.equal(t.name,'Warm Lantern')
  for(const view of [scene(s,'Leo'),scene(s,'Leo',{targets:[]})])assert.ok(!('bench' in view))
})
test('the Director offers every old gadget and the new ones',()=>{
  for(const k of ['car','foam blaster','drone','party machine','windmill','lantern','robot','plane','fountain'])assert.ok(gadgets[k],k)
  assert.deepEqual(Object.keys(spawnable),[...Object.keys(gadgets),...Object.keys(sets)])
  for(const g of Object.values(spawnable))assert.ok(g.name&&g.what)
})
