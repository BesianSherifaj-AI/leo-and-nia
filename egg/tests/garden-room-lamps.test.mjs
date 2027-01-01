// Ordinary lamps light the garden beds: stated flux, distance, walls, and only while they are on.
import test,{mock} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {lampFlux,lifeStep,roomLamps} from '../web/activities.js'
import {growthFactors} from '../web/world/growth.js'
import {luxAt} from '../web/world/lux.js'
import {put} from '../web/grid.js'
import {solids,stations} from '../web/places.js'

const RIPEN_S=200
const near=(got,want,tolerance=1e-9)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const spot=(slot=0)=>({x:stations.garden[slot].x,y:solids.garden.top,z:solids.garden.z})
function night(){
  const s=createWorld()
  s.settings={...s.settings,auto:false,manner:'order',voice:false};s.place=null
  Object.assign(s.sky,{hour:0,weather:'clear',rate:0,until:0})
  s.garden[0]={seed:'corn',grown:.2,water:1,by:'Nia',at:0}
  return s
}
const life=(s,seconds,dt=.1)=>{for(let i=0;i<Math.round(seconds/dt);i++){s.time+=dt;lifeStep(s,dt,{owner(){},noise(){},surface:()=>0})}}
function grows(s){life(s,5);const before=s.garden[0].grown;life(s,10);return (s.garden[0].grown-before)/10*RIPEN_S}
function lantern(s,at,more={}){
  const t={id:'t1',name:'Lamp',size:'table',does:['light'],on:true,done:1,big:0,parts:[],yaw:0,...at,...more}
  s.things.push(t);if(!t.big)s.items.t1={...at,vx:0,vy:0,vz:0}
  return t
}
// The bed out in the yard on a mild summer night, for the length of one test.
function inYard(x,z,work){
  const was={...solids.garden},places=stations.garden.map(q=>({...q}))
  Object.assign(solids.garden,{x,z});stations.garden.forEach(q=>Object.assign(q,{x,z:z-.72}))
  mock.timers.enable({apis:['Date'],now:new Date(2026,6,15)})
  try{work()}finally{mock.timers.reset();Object.assign(solids.garden,was);stations.garden.forEach((q,i)=>Object.assign(q,places[i]))}
}

test('a lit lamp close over the bed gives slow growth by its flux and distance, switched off none',()=>{
  const s=night(),at=spot(),t=lantern(s,{x:at.x,y:at.y+.35,z:at.z})
  const lux=lampFlux.table/(4*Math.PI*.35**2)
  near(luxAt(s,at,roomLamps(s)).lamps,lux)
  near(grows(s),growthFactors({lux:luxAt(s,at,roomLamps(s)).lux,water:1,tempC:21.5}).light,1e-6)
  assert.ok(grows(s)>0)
  t.on=false;assert.deepEqual(roomLamps(s),[]);assert.equal(grows(s),0)
  t.on=true;assert.ok(grows(s)>0)
  s.items.t1.hidden=1e9;assert.equal(grows(s),0,'put away')
})

test('each doubling of the distance leaves a quarter, and a lamp too weak to matter is not traced',()=>{
  const s=night(),at=spot();lantern(s,{x:at.x,y:at.y+.5,z:at.z})
  const close=luxAt(s,at,roomLamps(s)).lamps
  s.items.t1.y=at.y+1
  near(luxAt(s,at,roomLamps(s)).lamps,close/4)
  s.items.t1.x=at.x-9;assert.deepEqual(roomLamps(s),[])
  // A big lamp stands on the floor, its light is 1.2 m up.
  const big=night();lantern(big,{x:at.x+1.5,y:0,z:at.z},{size:'big',big:1.5})
  near(luxAt(big,at,roomLamps(big)).lamps,lampFlux.big/(4*Math.PI*(1.5**2+(1.2-at.y)**2)))
})

test('headlights and the eyes of a flying toy are no lamps, damaged places are left out',()=>{
  const at=spot()
  for(const more of [{does:['light','drive']},{does:['fly','light']},{does:['light','water']},{does:[]},{size:'ride'},{size:'toString'}]){
    const s=night();lantern(s,{x:at.x,y:at.y+.3,z:at.z},more);assert.deepEqual(roomLamps(s),[],JSON.stringify(more))
  }
  const s=night();lantern(s,{x:at.x,y:NaN,z:null});assert.deepEqual(roomLamps(s),[]);assert.equal(grows(s),0)
})

test('a bed in the yard gets nothing from a living-room lamp behind the wall of the Egg',()=>{
  // The wall stands between the lamp and the bed, 0.6 m apart.
  inYard(8.1,0,()=>{
    const s=night(),at=spot();lantern(s,{x:7.1,y:at.y,z:at.z},{size:'big'})
    assert.equal(luxAt(s,at,[{x:7.1,y:at.y,z:at.z,lumens:lampFlux.big,lit:true}]).lamps,0,'the wall ends its light')
    assert.deepEqual(roomLamps(s),[],'and it is not traced each time')
    assert.equal(grows(s),0)
    s.items.t1.x=at.x-.3;assert.ok(grows(s)>0,'the same lamp carried out to the bed')
  })
})

test('a lamp block shines with power only, and a brick wall keeps its light from the bed',()=>{
  inYard(14.25,12.25,()=>{
    const s=night()
    put(s,27,1,24,['lamp',0,0]);life(s,.1);assert.deepEqual(roomLamps(s),[])
    put(s,26,1,24,['battery',0,1]);for(let i=0;i<8;i++)tick(s,.05)
    assert.equal(roomLamps(s).length,1)
    assert.ok(grows(s)>0)
    put(s,27,1,24,null);put(s,26,1,24,null)
    put(s,26,1,24,['lamp',0,0]);put(s,25,1,24,['battery',0,1]);for(let i=0;i<8;i++)tick(s,.05)
    const open=luxAt(s,spot(),roomLamps(s)).lamps;assert.ok(open>0)
    for(const y of [0,1,2])for(const z of [23,24,25])put(s,27,y,z,['brick',0,0])
    assert.equal(roomLamps(s).length,1)
    assert.equal(luxAt(s,spot(),roomLamps(s)).lamps,0);assert.equal(grows(s),0)
  })
})

const noon=()=>{const s=night();s.sky.hour=12;return s}
test('a malformed bed is left alone and never stops the tick, its neighbours grow as ever',()=>{
  const good=noon();for(let i=0;i<40;i++)tick(good,.05)
  for(const bad of [true,'corn',7,[],[{seed:'corn'}],{seed:'corn',grown:.2,water:1}]){
    const s=noon();s.garden[4]=structuredClone(bad)
    if(Array.isArray(bad)||typeof bad!=='object')s.garden[1]=structuredClone(bad)
    for(let i=0;i<40;i++)tick(s,.05)
    assert.deepEqual(s.garden[0],good.garden[0],JSON.stringify(bad));assert.deepEqual(s.garden[4],bad)
    assert.deepEqual(s.worldSim.growth,good.worldSim.growth)
  }
  const only=noon();only.garden=[true,null,null,null];life(only,1);assert.equal(only.worldSim?.growth,undefined)
})
test('a place without coordinates or a damaged sky never stops the tick, the free clock lights the beds',()=>{
  for(const place of [{name:'x'},{lat:'a',lon:'b'},{},5,'x',[]]){
    const s=noon();s.place=place
    for(let i=0;i<40;i++)tick(s,.05)
    assert.ok(s.garden[0].grown>.2,JSON.stringify(place))
  }
  for(const sky of [{sun:{az:null,alt:null}},{sun:{}}]){const s=noon();Object.assign(s.sky,sky);life(s,1);assert.ok(s.garden[0].grown>.2,JSON.stringify(sky))}
})
test('damaged things beside the bed light nothing and stop nothing',()=>{
  const s=night();s.things.push(null,{id:'t8',on:true,size:'hand',does:'light',parts:[]},{id:'t9',on:true,size:'hand',parts:[]})
  life(s,1);assert.equal(s.garden[0].grown,.2)
})
test('one ceiling lamp at 2 m and one desk lamp at half a metre stay under the light a plant starts at',()=>{
  const light=(lumens,d)=>growthFactors({lux:lumens/(4*Math.PI*d*d),water:1,tempC:21.5}).light
  assert.equal(light(lampFlux.ceiling,2),0);assert.equal(light(lampFlux.desk,.5),0)
})
