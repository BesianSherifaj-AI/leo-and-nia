// The beds of the running world follow world/growth.js alone: indoor air, the light at the bed, no rain.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {lifeStep} from '../web/activities.js'
import {growthFactors,step} from '../web/world/growth.js'
import {luxAt} from '../web/world/lux.js'
import {surroundingHeat} from '../web/senses.js'
import {solids,stations} from '../web/places.js'
import {checkAssembly,setControl,device} from '../web/circuits.js'
import {controlPoint} from '../web/workshop.js'
import {sheet,lines} from '../web/sheet.js'
import {god} from '../web/god.js'
import {gadgets} from '../web/kits.js'

const DRY_S=260,RIPEN_S=200,TOLERANCE=1e-9
const near=(got,want,tolerance=TOLERANCE)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const bed=(grown=.2,water=.8,seed='corn')=>({seed,grown,water,by:'Nia',at:0})
// The clock stands still, so the light is the same for the whole test.
function world({hour=12,weather='clear',beds=[bed()]}={}){
  const s=createWorld()
  s.settings={...s.settings,auto:false,manner:'order',voice:false};s.place=null
  Object.assign(s.sky,{hour,weather,rate:0,until:0})
  beds.forEach((b,i)=>{s.garden[i]=b})
  return s
}
const spot=(slot=0)=>({x:stations.garden[slot].x,y:solids.garden.top,z:solids.garden.z})
const run=(s,seconds,dt=.05)=>{for(let i=0;i<Math.round(seconds/dt);i++)tick(s,dt)}
const life=(s,seconds,dt)=>{for(let i=0;i<Math.round(seconds/dt);i++){s.time+=dt;lifeStep(s,dt,{owner(){},noise(){},surface:()=>0})}}
// Spots on a battery with a switch, held over the first bed.
function lamp(s,height=.25){
  const names=['l0','l1','l2','l3'],data={size:'table',parts:[],links:[]}
  const text=['add b battery','add k switch',...names.map(n=>'add '+n+' spot'),'power b k '+names.join(' '),...names.map(n=>'wire k.out '+n+'.in')].join(';')
  for(const q of sheet(lines(text))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
    else Object.assign(data.parts.find(p=>p.id===q.id),q)
  }
  const {parts,links,faults}=checkAssembly(data),at=spot();assert.deepEqual(faults,[])
  const t={v:2,id:'t1',name:'Bed lamp',does:[],x:at.x,y:at.y+height,z:at.z,yaw:0,size:'table',done:parts.length,parts,links}
  s.things.push(t)
  return {turn:on=>setControl(s,'t1','k',on?1:0),
    sources:()=>names.map(n=>({...controlPoint(s,t,n),lumens:device(s,'t1').signals[n].lumens,lit:true}))}
}

test('one tick changes a bed by exactly the one step of growth.js, so no second rule runs',()=>{
  for(const [hour,weather] of [[12,'clear'],[12,'rain'],[9,'snow'],[0,'clear']])for(const dt of [.05,.1]){
    const s=world({hour,weather,beds:[bed(.2,.3),null,bed(.6,.9)]}),before=structuredClone(s.garden)
    const view=[0,2].map(slot=>({slot,...before[slot],lux:luxAt(s,spot(slot)).lux,tempC:surroundingHeat(s,spot(slot)),rainMmH:0}))
    const {deltas}=step(undefined,{beds:view},dt)
    tick(s,dt)
    for(const d of deltas){
      near(s.garden[d.slot].grown-before[d.slot].grown,d.grownDelta,1e-12)
      near(s.garden[d.slot].water-before[d.slot].water,d.waterDelta,1e-12)
      near(d.waterDelta,-dt/DRY_S,1e-12)
    }
    assert.equal(s.garden[1],null)
  }
})

test('a well kept bed at noon ripens in the old wet time, once and not twice as fast',()=>{
  const s=world({beds:[bed(.04,1)]})
  let t=0
  for(;t<400&&s.garden[0].grown<1;t+=.1){if(s.garden[0].water<.7)s.garden[0].water=1;tick(s,.1)}
  near(t,.96*RIPEN_S,1)
})

test('the water book closes over split and unsplit steps',()=>{
  const parts=[]
  for(const dt of [.05,.5,5,25]){
    const s=world({beds:[bed(.04,.55),bed(.04,.02),bed(1,.5)]}),b=s.garden
    let inflow=0
    for(const seconds of [50,75]){
      life(s,seconds,dt)
      inflow+=1-b[0].water;b[0].water=1
    }
    life(s,100,dt)
    near(b[0].water-.55,inflow-225/DRY_S)
    assert.equal(b[1].water,0)
    near(b[2].water,0)
    parts.push(b.slice(0,3).map(x=>[x.grown,x.water]))
  }
  for(const p of parts.slice(1))p.forEach((x,i)=>x.forEach((v,j)=>near(v,parts[0][i][j],1e-7)))
})

test('watering by hand and from the fountain are the only water that comes in',()=>{
  for(const fountain of [false,true]){
    const s=world({weather:'rain',beds:[bed(.2,.3)]})
    Object.assign(s.people.Leo,{x:stations.garden[0].x,z:stations.garden[0].z,y:0})
    if(fountain)god(s,{}).thing('spawn','fountain',{x:8.4,z:4}).on=true
    enqueue(s,'Leo',[{op:'water',amount:1,...(fountain?{target:'t1'}:{})}])
    let t=0,inflow=0
    for(let i=0;i<400;i++){
      const was=s.garden[0].water
      tick(s,.05);t+=.05
      // The engine may split a tick, so the soil can dry a little after the pouring.
      if(s.garden[0].water>was){assert.ok(s.garden[0].water>=1-.05/DRY_S);inflow+=s.garden[0].water-was+.05/DRY_S}
    }
    assert.ok(inflow>.69&&inflow<.75,String(inflow))
    near(s.garden[0].water-.3,inflow-t/DRY_S)
  }
})

test('a ripe bed stays ripe, keeps drying at the same pace and is harvested as before',()=>{
  const s=world({beds:[bed(1,.5,'carrot'),bed(.9999,.5)]}),had=s.pantry.carrot||0
  run(s,26)
  assert.equal(s.garden[0].grown,1);assert.equal(s.garden[1].grown,1)
  near(s.garden[0].water,.4);near(s.garden[1].water,.4)
  run(s,120)
  assert.equal(s.garden[0].grown,1);assert.equal(s.garden[0].water,0)
  Object.assign(s.people.Leo,{x:stations.garden[0].x,z:stations.garden[0].z,y:0})
  enqueue(s,'Leo',[{op:'harvest',amount:1}]);run(s,8)
  assert.equal(s.garden[0],null);assert.equal(s.pantry.carrot,had+5);assert.equal(s.basket,1)
  assert.equal(s.worldSim.growth.beds[0],undefined)
})

test('no rain falls indoors, not even in a storm',()=>{
  for(const weather of ['rain','snow','storm']){
    const s=world({weather,beds:[bed(.2,.5),bed(.2,0)]})
    life(s,26,.1)
    near(s.garden[0].water,.4);assert.equal(s.garden[1].water,0);assert.equal(s.garden[1].grown,.2)
  }
})

test('the beds have the warmth of the room, in the frost outside as well',()=>{
  const s=world({weather:'snow'})
  assert.ok(surroundingHeat(s,{x:40,y:0,z:40})<=0)
  assert.equal(growthFactors({lux:1e5,water:1,tempC:surroundingHeat(s,spot())}).temp,1)
  life(s,10,.1)
  const light=growthFactors({lux:luxAt(s,spot()).lux,water:1,tempC:20}).light
  assert.ok(light>0);near(s.garden[0].grown-.2,10*light/RIPEN_S,1e-7)
})

test('night gives no growth, a lamp at the bed does while it is on',()=>{
  const s=world({hour:0,beds:[bed(.2,1),null,null,bed(.2,1)]}),l=lamp(s)
  for(const on of [false,true,false]){
    // A bed looks at its light every five seconds.
    l.turn(on);run(s,5.1)
    const before=s.garden.map(b=>b?.grown)
    run(s,10)
    const rate=(s.garden[0].grown-before[0])/10*RIPEN_S
    if(on){
      const {lamps,lux}=luxAt(s,spot(),l.sources())
      near(lamps,lux,.001)
      assert.ok(rate>.2);near(rate,growthFactors({lux,water:1,tempC:21.5}).light,1e-6)
    }else assert.equal(rate,0)
    assert.equal(s.garden[3].grown,.2,'too far from the lamp')
  }
  s.items.t1={x:spot().x,y:1,z:spot().z,hidden:1e9};l.turn(true);life(s,5,.1)
  const before=s.garden[0].grown
  life(s,5,.1);assert.equal(s.garden[0].grown,before,'a lamp that is put away')
})

test('a damaged lamp position or a lamp without parts does not stop the garden',()=>{
  const s=world(),l=lamp(s);l.turn(true);run(s,.5)
  s.work.devices.t1.pose={l0:{x:null,y:NaN,z:3}};s.things.push({id:'t2',name:'Lamp',does:['light'],on:true,x:3,y:1,z:3})
  const before=s.garden[0].grown
  life(s,1,.1);assert.ok(s.garden[0].grown>before)
})

test('the bed stays the only owner, beside it is stress alone',()=>{
  const s=world({beds:[bed(.2,0)]})
  run(s,60)
  assert.deepEqual(Object.keys(s.garden[0]).sort(),['at','by','grown','seed','water'])
  assert.equal(s.worldSim.version,1);assert.deepEqual(Object.keys(s.worldSim.growth),['version','beds'])
  assert.deepEqual(Object.keys(s.worldSim.growth.beds),['0'])
  assert.deepEqual(Object.keys(s.worldSim.growth.beds[0]),['stress'])
  assert.ok(s.worldSim.growth.beds[0].stress>.3)
  const empty=world({beds:[]});run(empty,1);assert.equal(empty.worldSim?.growth,undefined)
})

test('an old save plays on, and a reload in between changes nothing',()=>{
  const s=world({beds:[bed(.2,.9)]});assert.equal(s.worldSim,undefined)
  const other=JSON.parse(JSON.stringify(s))
  life(s,20,.1);life(other,10,.1)
  const again=JSON.parse(JSON.stringify(other));life(again,10,.1)
  assert.deepEqual(again.garden,s.garden);assert.deepEqual(again.worldSim,s.worldSim)
  // Beds of old or damaged saves without their numbers.
  const bare=world({beds:[{seed:'corn',grown:.2},{seed:'corn',grown:.2,water:null},{seed:'corn'},{seed:'corn',grown:7,water:-3}]})
  life(bare,1,.1)
  assert.deepEqual(bare.garden.map(b=>[b.grown,b.water]),[[.2,0],[.2,0],[0,0],[1,0]])
})

test('damaged or newer side state never blocks the garden',()=>{
  const good=world();life(good,10,.1)
  for(const damaged of [5,'x',[],null,{version:1,growth:5},{version:1,growth:null},{version:1,growth:{version:1,beds:{0:{stress:9}}}},
    {version:1,growth:{version:1,beds:{x:{stress:0}}}},{version:1,growth:{version:1,beds:null}},{version:1,growth:{version:'?'}}]){
    const s=world();s.worldSim=structuredClone(damaged);life(s,10,.1)
    assert.deepEqual(s.garden,good.garden,JSON.stringify(damaged));assert.deepEqual(s.worldSim.growth,good.worldSim.growth)
  }
  for(const newer of [{version:1,growth:{version:2,beds:{0:{stress:'?'}},more:1}},{version:2,growth:{any:1}}]){
    const s=world();s.worldSim=structuredClone(newer);life(s,10,.1)
    assert.deepEqual(s.garden,good.garden);assert.deepEqual(s.worldSim,newer)
  }
  const s=world();s.worldSim={version:1,physiology:{version:1,people:{}}};life(s,1,.1)
  assert.deepEqual(s.worldSim.physiology,{version:1,people:{}})
})

test('a step of no time leaves the garden as it is',()=>{
  const s=world({beds:[bed(.2,.5),bed(1,.5)]}),before=structuredClone(s.garden)
  lifeStep(s,0,{owner(){},noise(){},surface:()=>0});assert.deepEqual(s.garden,before)
})

test('the light at the beds is traced once in five seconds, not in every tick',()=>{
  const s=world({beds:[bed(),bed()]}),l=lamp(s);l.turn(true);run(s,.2)
  let reads=0
  const signals=s.work.devices.t1.signals,q=signals.l0,lumens=q.lumens
  Object.defineProperty(q,'lumens',{get(){reads++;return lumens},configurable:true})
  const k={owner(){},noise(){},surface:()=>0}
  for(let i=0;i<600;i++){s.time+=1/60;lifeStep(s,1/60,k)}
  assert.ok(reads>=2&&reads<=3,String(reads))
})
