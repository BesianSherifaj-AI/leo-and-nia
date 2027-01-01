import assert from 'node:assert/strict'
import {test} from 'node:test'
import {activityMet,comfort,create,dtMax,read,step,waterInL} from '../web/world/physiology.js'

const close=(got,want,tolerance=1e-9)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const room={asleep:false,met:1.2,airC:21.5,windMps:0,humidity:.5,wet:0,food:78,energy:82,hour:12,clockRate:1}
const leo=extra=>({name:'Leo',...room,...extra})
const HOUR=3600
const one=(extra,dt=1,state=create())=>{const r=step(state,{people:[leo(extra)]},dt);return {state:r.state,...r.changes[0]}}

test('the ISO 7730 table is met for dry clothes',()=>{
  // tdb, tr, air speed, rh, met, clo, PMV: rows of the pythermalcomfort validation set with tdb = tr.
  for(const [airC,windMps,humidity,met,clo,pmv] of [
    [22,.1,.6,1.2,.5,-.8],[27,.1,.6,1.2,.5,.8],[27,.3,.6,1.2,.5,.4],[19,.1,.4,1.2,1,-.6],
    [23.5,.3,.4,1.2,1,.1],[22,.1,.6,1.6,.5,.1],[27,.1,.6,1.6,.5,1.2],[27,.3,.6,1.6,.5,.9]
  ])close(comfort({airC,windMps,humidity,met,clo,wet:0}).pmv,pmv,.06)
})

test('cold, wind and wet clothes each cost heat, warmth and work bring it back',()=>{
  const w=extra=>comfort({...room,...extra}).balanceWm2
  assert.ok(w({airC:5})<w({airC:15})&&w({airC:15})<w({}))
  assert.ok(w({airC:10,windMps:5})<w({airC:10}))
  let last=Infinity
  for(const wet of [0,.25,.5,1]){const b=w({airC:10,windMps:4,humidity:.8,wet});assert.ok(b<last);last=b}
  assert.ok(w({airC:10,met:4})>w({airC:10}))
  assert.ok(w({airC:10,clo:2})>w({airC:10}))
  assert.equal(comfort(room).felt,'comfortable')
  assert.equal(comfort({...room,airC:4,windMps:5,wet:1}).felt,'shivering')
  assert.equal(comfort({...room,airC:16}).felt,'chilly')
  assert.equal(comfort({...room,airC:29}).felt,'warm')
  assert.equal(comfort({...room,airC:40}).felt,'overheating')
})

test('comfort stays finite and bounded over every allowed air',()=>{
  for(const airC of [-90,-20,0,30,60,100])for(const windMps of [0,.1,40])for(const wet of [0,1])
    for(const met of [.7,12])for(const clo of [0,4])for(const humidity of [0,1]){
      const c=comfort({airC,windMps,humidity,met,clo,wet})
      assert.ok(Number.isFinite(c.balanceWm2)&&c.pmv>=-3&&c.pmv<=3&&c.sweatLh>=0&&c.sweatLh<=1,JSON.stringify(c))
    }
})

test('activity follows the published walking rates and today\'s busy and idle food rates',()=>{
  assert.equal(activityMet({asleep:true,speedMps:2}),.7)
  assert.equal(activityMet({reclining:true}),.8)
  assert.equal(activityMet({seated:true}),1)
  assert.equal(activityMet({}),1.2)
  for(const [speedMps,met] of [[.9,2],[1.2,2.6],[1.8,3.8]])close(activityMet({speedMps}),met)
  close(activityMet({busy:true,effort:1}),4)
  assert.ok(activityMet({speedMps:1.2,loadKg:20})>activityMet({speedMps:1.2}))
  assert.equal(activityMet({busy:true,effort:1,speedMps:20,loadKg:500}),12)
  close(one({met:activityMet({})}).foodDelta,-.006)
  close(one({met:activityMet({busy:true})}).foodDelta,-.011)
})

test('burned energy and food points keep one book, and food never leaves 0 to 100',()=>{
  let food=78,burned=0,state=create(),taken=0
  for(const met of [.7,1,2.2,4]){
    const r=one({met,food},600,state);state=r.state;food+=r.foodDelta;taken-=r.foodDelta;burned+=r.burnedKJ
  }
  close(burned/taken,one({}).burnedKJ/.006,1e-6)
  assert.equal(one({food:.001},600).foodDelta,-.001)
  assert.equal(one({food:0},600).foodDelta,0)
})

test('water is lost at rest, faster in heat and work, and drinking brings it back',()=>{
  const day=one({},24*HOUR).state.people.Leo.waterDeficitL
  assert.ok(day>2.2&&day<3.3,String(day)) // output of one sedentary man, 2.2 to 3.2 L a day
  assert.ok(one({airC:33,met:3},HOUR).waterDeltaL>3*one({},HOUR).waterDeltaL)
  const dry=one({},24*HOUR),drank=one({drunkL:1},0,dry.state)
  close(drank.state.people.Leo.waterDeficitL,day-1)
  assert.ok(drank.thirst<dry.thirst)
  assert.equal(one({drunkL:9},0,dry.state).state.people.Leo.waterDeficitL,0)
  assert.equal(one({airC:40,met:6},86400).state.people.Leo.waterDeficitL,7)
  for(const litres of Object.values(waterInL))assert.ok(litres>0&&litres<.5)
})

test('thirst starts between one and two percent of the body mass',()=>{
  const at=waterDeficitL=>read(create({people:{Leo:{waterDeficitL,sleepPressure:.3}}}),'Leo').thirst
  assert.equal(at(.6),0);assert.ok(at(1.4)>0);assert.ok(at(2.8)>at(1.4));assert.equal(at(7),1)
})

test('sleep pressure rises awake, faster at work, and falls asleep with the published times',()=>{
  const p=(extra,h,state)=>one(extra,h*HOUR,state).state
  const s=state=>state.people.Leo.sleepPressure
  const tired=p({},16)
  close(1-s(tired),(1-s(create({people:{Leo:{waterDeficitL:0,sleepPressure:.3}}})))*Math.exp(-16/18.18),1e-9)
  assert.ok(s(p({met:4},16))>s(tired))
  const slept=p({asleep:true,met:.7},8,tired)
  close(s(slept),s(tired)*Math.exp(-8/4.2),1e-9)
  // The world clock, not the simulation, sets the night.
  close(s(one({clockRate:60},60).state),s(one({},HOUR).state),1e-12)
  assert.equal(s(one({clockRate:0},HOUR).state),.3)
})

test('a night without sleep ends very sleepy, a slept one awake',()=>{
  let state=create({people:{Leo:{waterDeficitL:0,sleepPressure:.1}}})
  const evening=one({hour:23},16*HOUR,state)
  assert.equal(evening.sleepFelt,'sleepy')
  assert.equal(one({hour:7},8*HOUR,evening.state).sleepFelt,'very sleepy')
  assert.equal(one({hour:7,asleep:true,met:.7},8*HOUR,evening.state).sleepFelt,'awake')
})

test('fatigue reads sleepiness and the existing energy together',()=>{
  const f=(energy,sleepPressure)=>one({energy},0,create({people:{Leo:{waterDeficitL:0,sleepPressure}}})).fatigue
  assert.ok(f(100,.3)<f(50,.3)&&f(50,.3)<f(50,.8))
  assert.equal(f(0,.3),1)
})

test('one long step equals many short ones',()=>{
  for(const extra of [{},{asleep:true,met:.7},{airC:36,met:4,food:2},{airC:3,windMps:6,wet:1}]){
    const whole=one(extra,3600)
    let state=create(),food=leo(extra).food,burned=0
    for(let i=0;i<3600;i+=dtMax){const r=one({...extra,food},dtMax,state);state=r.state;food+=r.foodDelta;burned+=r.burnedKJ}
    for(const k of ['waterDeficitL','sleepPressure'])close(state.people.Leo[k],whole.state.people.Leo[k],1e-8)
    close(food,leo(extra).food+whole.foodDelta,1e-8);close(burned,whole.burnedKJ,1e-6)
  }
})

test('inputs are read only, equal input gives equal output, and the state survives JSON',()=>{
  const freeze=o=>{Object.values(o).forEach(v=>v&&typeof v==='object'&&freeze(v));return Object.freeze(o)}
  const state=freeze(one({},500).state),view=freeze({people:[leo(),{...leo({wet:1}),name:'Nia'}]})
  const a=step(state,view,60)
  assert.deepEqual(a,step(JSON.parse(JSON.stringify(state)),view,60))
  assert.deepEqual(JSON.parse(JSON.stringify(a.state)),a.state)
  assert.deepEqual(create(a.state),a.state)
})

test('only what nobody else owns is kept, and no action comes out',()=>{
  const r=step(create(),{people:[leo()]},1)
  assert.deepEqual(Object.keys(r.state).sort(),['people','version'])
  assert.deepEqual(Object.keys(r.state.people.Leo).sort(),['sleepPressure','waterDeficitL'])
  assert.deepEqual(Object.keys(r.changes[0]).sort(),['balanceWm2','burnedKJ','fatigue','felt','foodDelta','name','pmv','sleepFelt','sleepiness','sweatLh','thirst','waterDeltaL'])
})

test('a resident who is away keeps the state, a missing state starts fresh',()=>{
  const both=step(undefined,{people:[leo(),{...leo(),name:'Nia'}]},600).state
  const later=step(both,{people:[leo()]},600).state
  assert.deepEqual(later.people.Nia,both.people.Nia)
  assert.equal(read(undefined,'Leo'),undefined);assert.equal(read(create(),'Leo'),undefined)
  assert.equal(read(both,'toString'),undefined)
  assert.equal(read(both,'Leo').waterDeficitL,both.people.Leo.waterDeficitL)
})

test('a newer version comes back untouched, without changes',()=>{
  const newer=Object.freeze({version:2,anything:{a:1}}),r=step(newer,{people:[leo()]},1)
  assert.equal(r.state,newer);assert.deepEqual(r.changes,[]);assert.equal(read(newer,'Leo'),undefined)
  assert.throws(()=>create(newer),RangeError)
})

test('bad numbers, damaged states and doubled names are refused',()=>{
  for(const k of ['met','airC','windMps','humidity','wet','food','energy','hour','clockRate','clo','drunkL'])
    for(const bad of [NaN,Infinity,-Infinity,'1',null,-1000])
      assert.throws(()=>one({[k]:bad}),RangeError,k+' '+bad)
  for(const dt of [NaN,Infinity,-1,86401,undefined])assert.throws(()=>step(create(),{people:[leo()]},dt),RangeError)
  for(const asleep of [undefined,1])assert.throws(()=>one({asleep}),RangeError)
  for(const people of [null,{Leo:null},{Leo:{waterDeficitL:-1,sleepPressure:.3}},{Leo:{waterDeficitL:0,sleepPressure:NaN}}])
    assert.throws(()=>step({version:1,people},{people:[leo()]},1),RangeError)
  assert.throws(()=>step(create(),{people:[leo(),leo()]},1),RangeError)
  for(const name of ['','__proto__',7])assert.throws(()=>one({name}),RangeError)
  assert.throws(()=>activityMet({speedMps:NaN}),RangeError)
})
