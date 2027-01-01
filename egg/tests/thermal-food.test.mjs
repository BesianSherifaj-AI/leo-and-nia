import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,reset,snapPose,tick,upgrade} from '../web/engine.js'
import {removeThing} from '../web/open.js'
import {touch} from '../web/senses.js'
import {stirStation} from '../web/motion/stir.js'
import {airTemperature} from '../web/clock.js'
import {create,read} from '../web/world/heat.js'
import {materialSI} from '../web/world/materials-si.js'
import {advanceThermal} from '../web/world/thermal-step.js'
import {BODY_LIMIT,DISH,heatDish,heatThing,placeAir,sweepHeat} from '../web/world/thermal-things.js'

const world=()=>{const s=createWorld();s.sky.weather='snow';s.pantry.potato=9;return s}
const dish=(s,n)=>s.things.find(t=>t.food&&t.by===n)
const word=(s,n)=>touch(s,n).find(t=>t.includes(' hand, about '))?.match(/\b(cold|cool|lukewarm|warm|hot)\b/)?.[0]
const run=(s,seconds)=>{for(let t=0;t<seconds;t+=.05)tick(s,.05)}
const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))
function act(s,n,action){
  enqueue(s,n,[action])
  for(let i=0;i<4000;i++){tick(s,.05);if(!s.people[n].action&&!s.people[n].queue.length)break}
}
const stand=(s,n,at)=>{Object.assign(s.people[n],at,{y:0});snapPose(s,n)}
function cook(s,n,name='soup'){
  stand(s,n,stirStation)
  act(s,n,{op:'cook',put:['potato','water'],seconds:5,dish:name})
  assert.ok(dish(s,n),s.minds[n].result?.result)
}
const row=(s,id)=>s.things.push({id,name:'soup',by:'Leo',food:{hot:0,text:'mild'},parts:[],does:[]})

test('a cooked dish is felt hot, then warm, then as cool as the room, also across a reload',()=>{
  let s=world()
  assert.equal(s.thermal,undefined)
  cook(s,'Leo')
  const id=dish(s,'Leo').id,timer=dish(s,'Leo').food.hot
  assert.equal(s.people.Leo.held,id)
  assert.ok(read(s.thermal,id).tempC>60)
  assert.equal(word(s,'Leo'),'hot')
  // In the room the hand and the food.hot timer stop saying hot at about the same moment.
  run(s,timer-s.time-5)
  assert.equal(word(s,'Leo'),'hot')
  run(s,10)
  assert.equal(word(s,'Leo'),'warm')
  const before=read(s.thermal,id)
  s=reload(s)
  assert.deepEqual(read(s.thermal,id),before)
  assert.equal(word(s,'Leo'),'warm')
  run(s,10)
  assert.ok(read(s.thermal,id).tempC<before.tempC)
  run(s,900)
  assert.equal(s.people.Leo.held,id)
  assert.ok(Math.abs(read(s.thermal,id).tempC-21.5)<1)
  assert.equal(word(s,'Leo'),'cool')
  assert.equal(dish(s,'Leo').food.hot,timer)
})

test('snow outside: the room keeps a dish cool, carried out it turns cold, held or lying',()=>{
  let s=world()
  cook(s,'Leo')
  const id=dish(s,'Leo').id,temp=()=>read(s.thermal,id).tempC
  run(s,1000)
  assert.ok(airTemperature(s)<0)
  assert.equal(word(s,'Leo'),'cool')
  stand(s,'Leo',{x:0,z:30})
  s=reload(s)
  const indoors=temp()
  assert.ok(indoors>20)
  run(s,400)
  assert.equal(s.people.Leo.held,id)
  assert.equal(word(s,'Leo'),'cold')
  const outdoors=temp()
  assert.ok(outdoors<indoors-10)
  // Lying in the room again, with nobody near: its own place counts.
  s.people.Leo.held=null
  Object.assign(s.items[id],{x:0,y:.1,z:.4,vx:0,vy:0,vz:0})
  s=reload(s)
  run(s,100)
  assert.ok(temp()>outdoors+5)
})

test('the room reaches only bodies that are things, never a linked network',()=>{
  const s=world()
  row(s,'t1');row(s,'t2');s.items.t1=s.items.t2={x:0,y:1,z:.4,vx:0,vy:0,vz:0}
  const body=id=>({id,heatCapacityJK:100,tempC:21.5})
  s.thermal=create({bodies:['t1','plate','t2','lid'].map(body),links:[{a:'t2',b:'lid',conductanceWK:1}],ambient:{tempC:0,conductanceWK:1}})
  advanceThermal(s,10,placeAir(s))
  assert.deepEqual(s.thermal.bodies.map(b=>b.id),['t1','plate','t2','lid'])
  assert.ok(Math.abs(read(s.thermal,'t1').tempC-21.5)<1e-9)
  for(const id of ['plate','t2','lid'])assert.ok(read(s.thermal,id).tempC<20,id)
})

test('eating, deleting and resetting remove the body and leave no thermal state',()=>{
  const s=world()
  cook(s,'Leo')
  const id=dish(s,'Leo').id
  act(s,'Leo',{op:'eat'})
  assert.equal(s.things.some(t=>t.id===id),false)
  assert.equal(s.thermal,undefined)
  row(s,'t90');row(s,'t91');heatDish(s,'t90');heatDish(s,'t91')
  s.items.t90=s.items.t91={x:0,y:1,z:0,vx:0,vy:0,vz:0}
  removeThing(s,'t90')
  tick(s,.05)
  assert.deepEqual(s.thermal.bodies.map(b=>b.id),['t91'])
  reset(s,'Creations')
  tick(s,.05)
  assert.equal(s.thermal,undefined)
})

test('two residents each feel only their own dish',()=>{
  const s=world()
  cook(s,'Leo','stew')
  stand(s,'Leo',{x:-1.35,z:.15})
  cook(s,'Nia','broth')
  const a=dish(s,'Leo').id,b=dish(s,'Nia').id
  s.people.Leo.held=a;s.people.Nia.held=b
  s.thermal.bodies.find(q=>q.id===a).tempC=30
  assert.equal(word(s,'Leo'),'warm')
  assert.equal(word(s,'Nia'),'hot')
  act(s,'Nia',{op:'eat'})
  assert.equal(read(s.thermal,b),undefined)
  assert.ok(read(s.thermal,a))
  assert.equal(word(s,'Nia'),undefined)
  assert.equal(word(s,'Leo'),'warm')
})

test('the oldest dish gives way at the cap, other heat bodies and their links stay',()=>{
  const s=world()
  s.thermal=create({bodies:[{id:'plate',heatCapacityJK:100,tempC:20},{id:'lid',heatCapacityJK:100,tempC:20}],
    links:[{a:'plate',b:'lid',conductanceWK:1}],sources:[{id:'plate',powerW:1}],ambient:{tempC:20,conductanceWK:1}})
  for(let i=1;i<=BODY_LIMIT+2;i++){row(s,'t'+i);assert.equal(heatDish(s,'t'+i),true)}
  const ids=s.thermal.bodies.map(b=>b.id)
  assert.deepEqual(ids.slice(0,3),['plate','lid','t3'])
  assert.equal(ids.length,BODY_LIMIT+2)
  assert.equal(s.thermal.links.length,1)
  assert.equal(s.thermal.sources.length,1)
  assert.equal(s.thermal.ambient.conductanceWK,1)
  heatDish(s,'t3')
  assert.equal(s.thermal.bodies.filter(b=>b.id==='t3').length,1)
})

test('capacity comes from mass and specific heat, cooling follows the stated time constant',()=>{
  const s=world()
  row(s,'t1');heatDish(s,'t1')
  const c=DISH.massKg*DISH.specificHeatJkgK
  assert.equal(read(s.thermal,'t1').heatCapacityJK,c)
  assert.ok(Math.abs(c/s.thermal.ambient.conductanceWK-DISH.coolingS)<1e-9)
  row(s,'t2')
  assert.equal(heatThing(s,'t2',{tempC:80,massKg:.5,material:'steel'}),true)
  assert.equal(read(s.thermal,'t2').heatCapacityJK,.5*materialSI('steel').specificHeatJkgK)
  const before=JSON.stringify(s.thermal)
  for(const bad of [{tempC:NaN,massKg:1},{tempC:-300,massKg:1},{tempC:20,massKg:0},{tempC:20,massKg:1,material:'nonsense'}])
    assert.equal(heatThing(s,'t2',bad),false)
  assert.equal(JSON.stringify(s.thermal),before)
})

test('an insulated network of somebody else is never given air',()=>{
  const s=world()
  s.thermal=create({bodies:[{id:'plate',heatCapacityJK:100,tempC:20}]})
  const before=JSON.stringify(s.thermal)
  row(s,'t1')
  assert.equal(heatDish(s,'t1'),false)
  assert.equal(JSON.stringify(s.thermal),before)
})

test('hot food from an old save keeps the words of its timer and gets no thermal state',()=>{
  let s=world()
  cook(s,'Leo')
  delete s.thermal
  dish(s,'Leo').food.hot=s.time+20
  s=reload(s)
  assert.equal(word(s,'Leo'),'hot')
  run(s,21)
  assert.equal(word(s,'Leo'),'lukewarm')
  assert.equal('thermal' in s,false)
})

test('damaged thermal state stops neither cooking nor eating',()=>{
  for(const bad of [{bodies:5},{bodies:[null]},{bodies:[{id:'t1',heatCapacityJK:-1,tempC:1}]},{bodies:[{id:'t999',heatCapacityJK:1,tempC:1}],links:7}]){
    const s=world();s.thermal=bad
    const kept=JSON.stringify(bad)
    cook(s,'Leo')
    assert.ok(dish(s,'Leo'),kept)
    assert.equal(word(s,'Leo'),'hot')
    act(s,'Leo',{op:'eat'})
    assert.equal(dish(s,'Leo'),undefined)
    assert.equal(JSON.stringify(s.thermal),kept)
  }
  for(const empty of [null,5,{}]){
    const s=world();s.thermal=empty
    cook(s,'Leo')
    assert.ok(read(s.thermal,dish(s,'Leo').id))
  }
  sweepHeat({})
})
