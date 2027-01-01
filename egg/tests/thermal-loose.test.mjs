import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {placeImported} from '../web/imports.js'
import {campfire} from '../web/places.js'
import {surroundingHeat,touch} from '../web/senses.js'
import {read} from '../web/world/heat.js'
import {materialSI} from '../web/world/materials-si.js'
import {advanceThermal} from '../web/world/thermal-step.js'
import {BODY_LIMIT,heatDish,placeAir,registerLooseHeat,sweepHeat} from '../web/world/thermal-things.js'

function box(s,material){
  const asset={name:material+' sample',kind:'mesh',format:'mesh',bounds:[1,1,1],hash:'1'.repeat(64),
    volume:1,surface:6,triangles:12,bytes:592,sourceSize:.085}
  const r=placeImported(s,'You',asset,{name:asset.name,material,place:'floor'})
  assert.ok(r.ok,r.text)
  return r.id
}
const copy=s=>upgrade(JSON.parse(JSON.stringify(s)))
const temp=(s,id)=>read(s.thermal,id).tempC
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
const touchLine=(s,id)=>touch(s,'Leo').find(line=>line.includes(s.things.find(t=>t.id===id).name+' in your'))
test('placed wood and steel share their size but cool differently in snow and warm at the fire',()=>{
  let s=createWorld()
  Object.assign(s.sky,{sync:false,hour:12,weather:'snow'})
  const wood=box(s,'wood'),steel=box(s,'steel')
  assert.deepEqual(s.items[wood].half,s.items[steel].half)
  tick(s,.05)
  near(temp(s,wood),21.5);near(temp(s,steel),21.5)
  for(const [id,mat] of [[wood,'wood'],[steel,'steel']])
    near(read(s.thermal,id).heatCapacityJK,s.items[id].kg*materialSI(mat).specificHeatJkgK)
  // Both hands move into identical air, leaving the objects' stored floor positions indoors.
  const p=s.people.Leo
  Object.assign(p,{held:wood,heldLeft:steel,x:0,z:30,y:0})
  assert.ok(surroundingHeat(s,p)<0)
  advanceThermal(s,100,placeAir(s))
  assert.ok(temp(s,wood)<temp(s,steel))
  assert.match(touchLine(s,wood),/wood, cold/)
  assert.match(touchLine(s,steel),/steel, cool/)
  const saved=JSON.stringify(s.thermal)
  s=copy(s)
  assert.equal(JSON.stringify(s.thermal),saved)
  // Warm both loose objects at the same spot, away from their former holder.
  Object.assign(s.people.Leo,{held:null,heldLeft:null})
  const cold=[temp(s,wood),temp(s,steel)]
  for(const id of [wood,steel])Object.assign(s.items[id],campfire)
  const air=placeAir(s)(wood)
  assert.ok(air>cold[0]&&air>cold[1])
  advanceThermal(s,180,placeAir(s))
  for(const [i,id] of [wood,steel].entries())assert.ok(temp(s,id)>cold[i]&&temp(s,id)<=air)
  Object.assign(s.people.Leo,{...campfire,held:wood,heldLeft:steel})
  assert.match(touchLine(s,wood),/wood, cool/)
})

test('automatic enrolment is bounded; removes vanished props, skips food and protects other networks',()=>{
  const s=createWorld(),first=box(s,'wood')
  for(let i=1;i<=BODY_LIMIT+3;i++){
    const id='t'+(100+i)
    s.things.push({...s.things[0],id})
    s.items[id]={...s.items[first]}
  }
  tick(s,.05)
  assert.equal(s.thermal.bodies.length,BODY_LIMIT)
  s.things=s.things.filter(t=>t.id!==first)
  delete s.items[first]
  sweepHeat(s);registerLooseHeat(s)
  assert.equal(s.thermal.bodies.length,BODY_LIMIT)
  assert.ok(!read(s.thermal,first))

  const old=createWorld();tick(old,.05)
  assert.equal(old.thermal,undefined)
  const id=box(old,'steel')
  old.thermal={bodies:[{id:'probe',heatCapacityJK:10,tempC:20}],links:[],sources:[],ambient:null}
  const kept=JSON.stringify(old.thermal)
  registerLooseHeat(old)
  assert.equal(JSON.stringify(old.thermal),kept)
  assert.equal(read(old.thermal,id),undefined)
})

test('a tracked prop leaves the legacy dish cooling curve unchanged',()=>{
  const a=createWorld(),b=createWorld()
  box(b,'wood')
  for(const s of [a,b]){
    s.things.push({id:'t808',name:'soup',food:{},parts:[]})
    s.items.t808={x:0,y:.3,z:.5}
    assert.ok(heatDish(s,'t808'))
    registerLooseHeat(s)
    advanceThermal(s,90,placeAir(s))
  }
  near(temp(a,'t808'),temp(b,'t808'))
})
