import assert from 'node:assert/strict'
import {test} from 'node:test'
import {create,dtMax,growthFactors,read,step} from '../web/world/growth.js'
import {luxAt} from '../web/world/lux.js'
import {airAt} from '../web/world/air.js'
import {zone} from '../web/nav.js'
import {stations} from '../web/places.js'

const close=(got,want,tolerance=1e-9)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const good={lux:20000,water:1,tempC:20,rainMmH:0}
const bed=extra=>({slot:0,seed:'carrot',grown:.04,...good,...extra})
// The caller owns the bed. This is all a hook would do with the deltas.
function run(start,seconds,dt=dtMax,state=create(),each){
  let b={...start}
  for(let t=0;t<seconds-1e-9;t+=dt){
    const r=step(state,{beds:[b]},dt),d=r.deltas[0]
    state=r.state;b={...b,grown:b.grown+d.grownDelta,water:b.water+d.waterDelta}
    assert.ok(d.grownDelta>=0)
    for(const v of [b.grown,b.water,d.stress])assert.ok(v>=0&&v<=1,String(v))
    each?.(b)
  }
  return {bed:b,state}
}
const world=(hour,weather)=>({sky:{hour,weather},grid:{cells:{}},world:[],forms:[]})
const spot={x:stations.garden[0][0]??stations.garden[0].x,y:.55,z:3.4}

test('good light, water and warmth ripen a new bed in the time of the present wet rule',()=>{
  let seconds=0
  const wet={...bed(),rainMmH:3}
  const {bed:done}=run(wet,300,1,create(),b=>{if(b.grown<1)seconds++})
  assert.equal(done.grown,1)
  close(seconds+1,.96*200,1)
  assert.deepEqual(growthFactors(good),{light:1,moisture:1,temp:1,rate:1})
})

test('the planted beds stand inside the Egg and its clear noon is good light',()=>{
  assert.equal(zone(spot),'in')
  assert.equal(growthFactors({...good,lux:luxAt(world(12,'clear'),spot).lux}).light,1)
  const rain=growthFactors({...good,lux:luxAt(world(12,'rain'),spot).lux}).light
  assert.ok(rain>.5&&rain<1,String(rain))
  assert.equal(growthFactors({...good,lux:luxAt(world(0,'clear'),spot).lux}).light,0)
})

test('darkness stalls growth, more light never grows less',()=>{
  assert.equal(step(create(),{beds:[bed({lux:0})]},5).deltas[0].grownDelta,0)
  let last=-1
  for(const lux of [0,100,300,1000,2000,3000,1e5]){
    const {light}=growthFactors({...good,lux})
    assert.ok(light>=last&&light<=1);last=light
  }
  let grown=.04
  run(bed(),100,5,create(),b=>{assert.ok(b.grown>grown);grown=b.grown})
})

test('the scarcest need sets the rate, the others cannot make up for it',()=>{
  const f=growthFactors({lux:1500,water:.2,tempC:12})
  assert.equal(f.rate,Math.min(f.light,f.moisture,f.temp))
  assert.equal(growthFactors({lux:1500,water:.2,tempC:20}).rate,f.moisture)
  assert.ok(f.moisture<f.light&&f.moisture<f.temp)
})

test('drought and frost stall growth and never shrink the plant',()=>{
  for(const extra of [{water:0},{tempC:0},{tempC:-15},{tempC:45}]){
    const d=step(create(),{beds:[bed({grown:.5,...extra})]},60).deltas[0]
    assert.equal(d.grownDelta,0)
  }
})

test('warmth has a range that is best and falls off on both sides',()=>{
  const at=tempC=>growthFactors({...good,tempC}).temp
  assert.equal(at(20),1)
  assert.ok(at(8)>0&&at(8)<at(12)&&at(12)<1)
  assert.ok(at(38)>0&&at(38)<at(33)&&at(33)<1)
})

test('soil dries as fast as today and rain fills it, never above full',()=>{
  const dry=step(create(),{beds:[bed({water:.5})]},26).deltas[0]
  close(dry.waterDelta,-.1)
  const light=step(create(),{beds:[bed({water:.5,rainMmH:.1})]},26).deltas[0].waterDelta
  const rain=step(create(),{beds:[bed({water:.5,rainMmH:3})]},26).deltas[0].waterDelta
  assert.ok(light>dry.waterDelta&&light<0&&rain>0)
  close(rain,.5)
  assert.equal(run(bed({water:.1}),60).bed.water,0)
  assert.equal(step(create(),{beds:[bed({water:0,rainMmH:3})]},5).deltas[0].grownDelta>0,true)
})

test('a ripe bed stays at one while its soil goes on drying',()=>{
  const d=step(create(),{beds:[bed({grown:1})]},26).deltas[0]
  assert.equal(d.grownDelta,0);close(d.waterDelta,-.1)
})

test('one long step equals many short ones, also across dry soil and ripeness',()=>{
  assert.equal(dtMax,5)
  for(const b of [bed(),bed({water:.67}),bed({water:.01}),bed({grown:.99}),bed({water:.2,rainMmH:.1,lux:1500})]){
    const once=run(b,10,10),twice=run(b,10,5),fine=run(b,10,.1)
    for(const [r,tolerance] of [[twice,1e-12],[fine,1e-3]]){
      close(r.bed.grown,once.bed.grown,1e-9)
      close(r.bed.water,once.bed.water,1e-9)
      close(read(r.state,0).stress,read(once.state,0).stress,tolerance)
    }
  }
})

test('stress follows thirst and frost, not the night, and heals',()=>{
  const thirsty=run(bed({water:0}),100)
  assert.ok(read(thirsty.state,0).stress>.3)
  assert.ok(read(run(bed({tempC:-5}),100).state,0).stress>.3)
  assert.equal(read(run(bed({lux:0,rainMmH:3}),100).state,0).stress,0)
  const healed=run(bed({rainMmH:3}),100,5,thirsty.state)
  assert.ok(read(healed.state,0).stress<read(thirsty.state,0).stress)
})

test('side state holds stress only, and a cleared bed is forgotten',()=>{
  const {state}=step(create(),{beds:[bed({water:0}),bed({slot:3})]},5)
  assert.deepEqual(Object.keys(state.beds),['0','3'])
  assert.deepEqual(Object.keys(state.beds[0]),['stress'])
  const later=step(state,{beds:[bed({slot:3})]},5).state
  assert.equal(read(later,0),undefined)
  assert.deepEqual(read(later,3),{stress:0})
})

test('inputs stay untouched and equal inputs give equal results',()=>{
  const state=create(),view={beds:[bed({water:.3})]},before=JSON.stringify([state,view])
  const a=step(state,view,17),b=step(state,view,17)
  assert.deepEqual(a,b)
  assert.equal(JSON.stringify([state,view]),before)
  assert.deepEqual(step(state,view,0).deltas[0],{slot:0,grownDelta:0,waterDelta:0,stress:0})
})

test('save and reload: missing state starts fresh, JSON keeps it, a newer version is not touched',()=>{
  assert.deepEqual(create(),{version:1,beds:{}})
  assert.deepEqual(step(undefined,{beds:[bed()]},5),step(create(),{beds:[bed()]},5))
  const {state}=run(bed({water:.1}),60),copy=JSON.parse(JSON.stringify(state))
  assert.deepEqual(copy,state)
  assert.deepEqual(create(copy),state)
  assert.deepEqual(step(copy,{beds:[bed()]},5),step(state,{beds:[bed()]},5))
  const newer={version:2,beds:{0:{stress:'?'}},extra:1},text=JSON.stringify(newer)
  const r=step(newer,{beds:[bed()]},5)
  assert.equal(r.state,newer)
  assert.deepEqual(r.deltas,[])
  assert.equal(JSON.stringify(newer),text)
  assert.equal(read(newer,0),undefined)
})

test('bad numbers, slots and state are refused',()=>{
  const go=(extra,dt=5,state=create())=>()=>step(state,{beds:[bed(extra)]},dt)
  for(const bad of [NaN,Infinity,-Infinity,undefined,null,'1']){
    for(const key of ['lux','tempC','water','grown'])assert.throws(go({[key]:bad}),RangeError,key)
    assert.throws(()=>step(create(),{beds:[bed()]},bad),RangeError,'dt')
  }
  for(const extra of [{rainMmH:NaN},{rainMmH:-1},{lux:-1},{water:1.1},{water:-.1},{grown:2},{slot:-1},{slot:.5},{slot:'__proto__'}])
    assert.throws(go(extra),RangeError,JSON.stringify(extra))
  assert.throws(go({},-1),RangeError)
  assert.throws(go({},1e9),RangeError,'a step that would loop for ever')
  assert.throws(go({},5,{version:1,beds:{0:{stress:7}}}),RangeError)
  assert.throws(()=>step(create(),{beds:[bed(),bed()]},5),RangeError,'the same bed twice')
  assert.throws(()=>growthFactors({...good,profile:{lightFullLux:0}}),RangeError)
})

test('a rain shower from air.js waters and a long mixed run stays in bounds',()=>{
  const {rainMmH}=airAt(world(12,'rain'))
  assert.ok(run(bed({water:.1,rainMmH}),60).bed.water===1)
  let b=bed({grown:0,water:.5}),state=create()
  for(let i=0;i<5000;i++){
    const r=step(state,{beds:[{...b,lux:(i*977)%9000,tempC:(i*31)%70-20,rainMmH:i%7?0:i%5}]},(i%13)+.1)
    const d=r.deltas[0];state=r.state;b.grown+=d.grownDelta;b.water+=d.waterDelta
    for(const v of [b.grown,b.water,d.stress])assert.ok(v>=0&&v<=1)
    if(b.grown===1)b.grown=0
  }
})

test('the water book closes in rain of 4 and 24 mm an hour, split or not, and full soil takes no more',()=>{
  // 4 mm a day is what the plants use, and dry weather empties full soil in 260 s.
  const USE=4/24,DRY=260
  for(const rainMmH of [4,24])for(const dt of [5,1,.1]){
    const rate=(rainMmH/USE-1)/DRY,start=.1,seconds=rainMmH===4?10:1
    near(run(bed({water:start,rainMmH}),seconds,Math.min(dt,seconds)).bed.water-start,rainMmH/USE/DRY*seconds-seconds/DRY)
    assert.ok(rate*seconds<1-start)
    assert.equal(run(bed({water:start,rainMmH}),60,dt).bed.water,1)
    near(run(bed({water:1,rainMmH}),60,dt).bed.water,1)
  }
  function near(got,want){close(got,want,1e-9)}
})

test('a step of no time changes nothing, and only names a new bed in the side state',()=>{
  const state=create({beds:{0:{stress:.4}}})
  for(const extra of [{},{grown:1},{water:0},{rainMmH:24},{lux:0}]){
    const r=step(state,{beds:[bed(extra)]},0)
    assert.deepEqual(r.state,state);assert.deepEqual(r.deltas,[{slot:0,grownDelta:0,waterDelta:0,stress:.4}])
  }
  assert.deepEqual(step(undefined,{beds:[bed()]},0).state,{version:1,beds:{0:{stress:0}}})
})
