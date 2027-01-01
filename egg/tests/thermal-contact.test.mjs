import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {placeImported} from '../web/imports.js'
import {DISH,contactLinks,heatDish,placeAir,sweepHeat} from '../web/world/thermal-things.js'
import {advanceThermal} from '../web/world/thermal-step.js'
import {create,read} from '../web/world/heat.js'

const near=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} differs from ${b}`)
const temp=(s,id)=>read(s.thermal,id).tempC
function pair(){
  const s=createWorld()
  Object.assign(s.sky,{sync:false,hour:12,weather:'snow'})
  const asset={name:'steel plate',kind:'mesh',format:'mesh',bounds:[1,.1,1],hash:'1'.repeat(64),
    volume:.1,surface:2.4,triangles:12,bytes:592,sourceSize:.35}
  const r=placeImported(s,'You',asset,{name:asset.name,material:'steel',place:'floor'})
  assert.ok(r.ok,r.text)
  const metal=r.id,dish='t800',p=s.items[metal]
  s.things.push({id:dish,name:'Soup',food:{parts:['water']},does:[],parts:[{at:[5,1,5],size:[7,3,7],tilt:[0,0,0]}]})
  s.items[dish]={x:p.x,y:p.y+p.half[1]+.12,z:p.z,vx:0,vy:0,vz:0}
  heatDish(s,dish)
  tick(s,.02)
  return {s,dish,metal}
}

test('a real engine tick transfers dish heat to the plate, releases contact and preserves it through reload',()=>{
  const {s,dish,metal}=pair()
  assert.equal(contactLinks(s,s.thermal).length,1)
  assert.ok(temp(s,metal)>21.5)
  const separate=structuredClone(s)
  separate.items[dish].x+=1
  assert.deepEqual(contactLinks(separate,separate.thermal),[])
  const resumed=upgrade(JSON.parse(JSON.stringify(s)))
  for(const world of [s,separate,resumed])advanceThermal(world,5,placeAir(world))
  assert.ok(temp(s,dish)<temp(separate,dish))
  assert.ok(temp(s,metal)>temp(separate,metal))
  near(temp(s,dish),temp(resumed,dish))
  assert.deepEqual(s.thermal.links,[])
  s.people.Leo.held=dish
  assert.deepEqual(contactLinks(s,s.thermal),[])
  s.people.Leo.held=null
  s.things=s.things.filter(t=>t.id!==metal)
  sweepHeat(s)
  assert.deepEqual(contactLinks(s,s.thermal),[])
  assert.equal(read(s.thermal,metal),undefined)
})

test('indoor linked heat balances joules against its local air to 1e-6',()=>{
  const {s,dish,metal}=pair(),c=DISH.massKg*DISH.specificHeatJkgK
  const t0=21.5,k=s.thermal.ambient.conductanceWK,dt=8
  for(const b of s.thermal.bodies)b.heatCapacityJK=c
  const total=()=>c*(temp(s,dish)+temp(s,metal))
  const before=total()
  near(placeAir(s)(dish),t0)
  near(placeAir(s)(metal),t0)
  advanceThermal(s,dt,placeAir(s))
  // Equal capacities: contact cancels in total energy, the local bath is the only external flux.
  const airJ=(2*c*t0-before)*(-Math.expm1(-k*dt/c))
  near(total()-before,airJ)
})

test('each physical contact endpoint can meet a different bath',()=>{
  const {s,dish,metal}=pair()
  const c=100,k=3,dt=2
  s.thermal=create({bodies:[dish,metal].map(id=>({id,heatCapacityJK:c,tempC:20})),
    ambient:{tempC:0,conductanceWK:k}})
  assert.equal(contactLinks(s,s.thermal).length,1)
  advanceThermal(s,dt,id=>id===dish?21.5:-4)
  const totalJ=c*(temp(s,dish)+temp(s,metal)-40)
  near(totalJ,(c*(21.5-4-40))*(-Math.expm1(-k*dt/c)))
  assert.ok(temp(s,dish)>temp(s,metal))
  assert.deepEqual(s.thermal.sources,[])
  assert.deepEqual(s.thermal.links,[])
})

test('a manual circuit keeps its endpoints and data',()=>{
  const {s,dish,metal}=pair()
  s.thermal.links.push({a:metal,b:dish,conductanceWK:2})
  s.thermal.sources.push({id:metal,powerW:2})
  const {links,sources}=structuredClone(s.thermal)
  assert.deepEqual(contactLinks(s,s.thermal),[])
  advanceThermal(s,.1,placeAir(s))
  assert.deepEqual(s.thermal.links,links)
  assert.deepEqual(s.thermal.sources,sources)
})

test('contact work is capped and edges and near misses exchange no heat',()=>{
  const {s,dish,metal}=pair(),plate=s.items[metal],bowl=s.items[dish]
  bowl.y+=.002
  assert.deepEqual(contactLinks(s,s.thermal),[])
  bowl.y-=.002
  bowl.x=plate.x+plate.half[0]+.12
  assert.deepEqual(contactLinks(s,s.thermal),[])
  const make=i=>{
    const id='t'+(1000+i),y=i%2===0?.1:.3
    s.things.push({id,material:'steel'})
    s.items[id]={x:2,y,z:0,half:[.1,.1,.1]}
    s.thermal.bodies.push({id,heatCapacityJK:100,tempC:25})
  }
  for(let i=0;i<70;i++)make(i)
  assert.equal(contactLinks(s,s.thermal).length,32)
})
