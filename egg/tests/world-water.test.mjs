import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as water from '../web/world/water.js'
import {airAt} from '../web/world/air.js'
import {materialSI} from '../web/world/materials-si.js'
import {parts} from '../web/circuits.js'
import {gravity} from '../web/weight.js'

const {waterDensity,airDensity,gravityMps2,owners,buoyancy,drag,coast,collect,evaporate,step}=water
const close=(got,want,tolerance)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const cube=(edgeM,bodyDensity)=>({volumeM3:edgeM**3,heightM:edgeM,massKg:bodyDensity*edgeM**3})
const tank=(litres,capacityLitres=10)=>({litres,capacityLitres})
const air={rainMmH:0,tempC:25,humidity:.5,windMps:3}

// Semi-implicit motion of one upright block. Only the test integrates it.
function settle(body,areaM2,depthM,seconds,floorM=Infinity){
  const dt=.01
  let speedMps=0
  for(let i=0;i<seconds/dt;i++){
    speedMps-=buoyancy({...body,depthM,density:waterDensity}).netN/body.massKg*dt
    if(depthM>0)speedMps=coast({areaM2,speedMps,density:waterDensity,cd:1.05,massKg:body.massKg},dt).speedMps
    depthM+=speedMps*dt
    if(depthM>floorM)return {depthM:floorM,speedMps}
  }
  return {depthM,speedMps}
}

test('constants agree with the numbers the game already uses',()=>{
  assert.equal(waterDensity,998)
  assert.equal(airDensity,1.225)
  assert.equal(gravityMps2,gravity)
})

test('buoyancy is the weight of the displaced fluid, never more than the whole body',()=>{
  const body=cube(.2,650)
  for(const [depthM,part] of [[-1,0],[0,0],[.05,.25],[.2,1],[9,1]]){
    const r=buoyancy({...body,depthM,density:998})
    close(r.buoyancyN,998*9.81*.008*part,1e-9)
    close(r.netN,r.buoyancyN-5.2*9.81,1e-9)
  }
})

test('a 650 kg/m3 block comes to rest at 65 percent depth from above and below',()=>{
  const body=cube(.2,650)
  for(const start of [0,.3]){
    const r=settle(body,.04,start,120)
    close(r.depthM/body.heightM,.65,.0065)
    close(r.speedMps,0,.02)
  }
})

test('a steel block sinks to the floor at no more than its terminal speed',()=>{
  const body=cube(.1,materialSI('steel').density)
  assert.ok(buoyancy({...body,depthM:5,density:998}).netN<0)
  const terminal=Math.sqrt(2*(body.massKg-.998)*9.81/(998*1.05*.01))
  const falling=settle(body,.01,0,1.5)
  assert.ok(falling.depthM>.5&&falling.speedMps>0&&falling.speedMps<=terminal)
  assert.equal(settle(body,.01,0,10,2).depthM,2)
})

test('drag opposes motion and follows the quadratic law',()=>{
  const body={areaM2:.5,density:1.225,cd:1.2}
  close(drag({...body,speedMps:10}),-36.75,1e-9)
  close(drag({...body,speedMps:-10}),36.75,1e-9)
  close(drag({...body,speedMps:20}),4*drag({...body,speedMps:10}),1e-9)
  close(drag({...body,speedMps:0}),0,0)
})

test('drag never turns the motion round, and long steps equal many short ones',()=>{
  for(const speedMps of [-1e6,-3,-1e-9,0,1e-9,3,1e6])for(const dt of [0,1e-3,.1,10,1e9]){
    const body={areaM2:2,speedMps,density:998,cd:1.3,massKg:.01},r=coast(body,dt)
    assert.ok(r.speedMps*speedMps>=0&&Math.abs(r.speedMps)<=Math.abs(speedMps))
    close(r.impulseNs,.01*(r.speedMps-speedMps),1e-9)
  }
  const body={areaM2:.04,speedMps:3,density:998,cd:1.05,massKg:5}
  let speedMps=3
  for(let i=0;i<1000;i++)speedMps=coast({...body,speedMps},.002).speedMps
  close(speedMps,coast(body,2).speedMps,1e-12)
  // The impulse over a tiny step is the instantaneous force times that step.
  close(coast(body,1e-7).impulseNs/1e-7,drag(body),1e-3)
})

test('one millimetre of rain on one square metre is one litre, and the rest overflows',()=>{
  const r=collect(tank(2),6,.5,1800)
  close(r.rainLitres,1.5,1e-12)
  close(r.tank.litres,3.5,1e-12)
  assert.equal(r.overflowLitres,0)
  const full=collect(tank(9.5),6,.5,1800)
  assert.equal(full.tank.litres,10)
  close(full.overflowLitres,1,1e-12)
  assert.deepEqual(collect(tank(2),0,.5,1800).tank,tank(2))
})

test('evaporation follows Penman, stops in saturated air and cannot empty a tank twice',()=>{
  // 25 C, half humidity: 31.6 hPa saturated, 15.8 hPa deficit, 3 m/s gives 10.8 mm a day.
  const day=evaporate(tank(50,100),air,1,86400)
  close(day.evaporatedLitres,10.8,.15)
  close(day.tank.litres,50-day.evaporatedLitres,1e-12)
  const rate=change=>evaporate(tank(50,100),{...air,...change},1,3600).evaporatedLitres
  assert.equal(rate({humidity:1}),0)
  assert.ok(rate({tempC:30})>rate({})&&rate({humidity:.3})>rate({})&&rate({windMps:6})>rate({}))
  const dry=evaporate(tank(.5),air,1,86400)
  assert.equal(dry.tank.litres,0)
  assert.equal(dry.evaporatedLitres,.5)
})

test('rain minus overflow minus evaporation equals the change of litres over a changing year',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,1)})
  const words=['clear','rain','snow','storm','fireflies','aurora','rain']
  let state=tank(.1,.2),rain=0,overflow=0,evaporated=0,seen={full:0,empty:0}
  for(let hour=0;hour<24*365;hour++){
    t.mock.timers.setTime(+new Date(2027,0,1+Math.floor(hour/24)))
    const s={place:{lat:45,lon:0},sky:{hour:hour%24,weather:words[Math.floor(hour/24)%7]}}
    const r=step(state,{...airAt(s),areaM2:.05},3600)
    close(r.rainLitres-r.overflowLitres-r.evaporatedLitres,r.tank.litres-state.litres,1e-9)
    for(const n of [r.rainLitres,r.overflowLitres,r.evaporatedLitres])assert.ok(n>=0)
    assert.ok(r.tank.litres>=0&&r.tank.litres<=.2)
    rain+=r.rainLitres;overflow+=r.overflowLitres;evaporated+=r.evaporatedLitres
    seen.full+=r.tank.litres===.2;seen.empty+=r.tank.litres===0
    state=r.tank
  }
  close(rain-overflow-evaporated,state.litres-.1,1e-9)
  assert.ok(rain>0&&overflow>0&&evaporated>0&&seen.full&&seen.empty,JSON.stringify({rain,overflow,evaporated,seen}))
})

test('one long step equals many short ones with rain and evaporation together',()=>{
  for(const [start,rainMmH] of [[5,0],[5,4],[9.99,4],[.01,0],[0,.1],[10,.1],[0,4]]){
    const view={...air,rainMmH,areaM2:1},whole=step(tank(start),view,7200)
    let small=tank(start)
    const sum={rainLitres:0,overflowLitres:0,evaporatedLitres:0}
    for(let i=0;i<7200;i++){
      const r=step(small,view,1);small=r.tank
      for(const k in sum)sum[k]+=r[k]
    }
    close(small.litres,whole.tank.litres,1e-9)
    for(const k in sum)close(sum[k],whole[k],1e-9)
  }
})

test('a saved tank continues exactly as an unsaved one, and inputs stay unchanged',()=>{
  const view=Object.freeze({...air,rainMmH:2,areaM2:.3}),start=Object.freeze(tank(1/3))
  const worldSim={version:1,water:{tanks:{barrel:step(start,view,10).tank}}}
  const loaded=JSON.parse(JSON.stringify(worldSim))
  assert.deepEqual(loaded,worldSim)
  assert.deepEqual(step(loaded.water.tanks.barrel,view,10),step(worldSim.water.tanks.barrel,view,10))
  assert.equal(start.litres,1/3)
  assert.deepEqual(step(start,view,0).tank,start)
})

test('non-finite and impossible input is refused',()=>{
  const body={...cube(.2,650),depthM:.1,density:998},moving={areaM2:1,speedMps:1,density:998,cd:1,massKg:1}
  const view={...air,areaM2:1}
  const refuses=(call,good,key,bad)=>{for(const n of bad)assert.throws(()=>call({...good,[key]:n}),RangeError,key+' '+n)}
  const odd=[NaN,Infinity,-Infinity,undefined,null,'1']
  assert.doesNotThrow(()=>{buoyancy(body);drag(moving);coast(moving,1);step(tank(1),view,1)})
  for(const key of ['volumeM3','heightM','massKg','density'])refuses(buoyancy,body,key,[...odd,-1])
  refuses(buoyancy,body,'depthM',odd)
  refuses(buoyancy,body,'heightM',[0])
  for(const key of ['areaM2','density','cd'])refuses(drag,moving,key,[...odd,-1])
  refuses(drag,moving,'speedMps',odd)
  refuses(b=>coast(b,1),moving,'massKg',[...odd,-1,0])
  refuses(v=>step(tank(1),v,1),view,'rainMmH',[...odd,-1])
  refuses(v=>step(tank(1),v,1),view,'areaM2',[...odd,-1])
  refuses(v=>step(tank(1),v,1),view,'windMps',[...odd,-1])
  refuses(v=>step(tank(1),v,1),view,'humidity',[...odd,-.1,1.1])
  refuses(v=>step(tank(1),v,1),view,'tempC',[...odd,-46,61])
  for(const dt of [...odd,-1]){
    assert.throws(()=>coast(moving,dt),RangeError)
    assert.throws(()=>step(tank(1),view,dt),RangeError)
    assert.throws(()=>collect(tank(1),1,1,dt),RangeError)
    assert.throws(()=>evaporate(tank(1),air,1,dt),RangeError)
  }
  for(const bad of [tank(-1),tank(11),tank(NaN),tank(1,Infinity),tank(0,-1)])assert.throws(()=>step(bad,view,1),RangeError)
  // Finite input whose result would overflow is refused as well.
  assert.throws(()=>drag({...moving,speedMps:1e200}),RangeError)
  assert.throws(()=>step(tank(1),{...view,rainMmH:1e200,areaM2:1e200},1),RangeError)
})

// Contract: one owner per force. A new kit part with its own lift, drag or displacement
// fails here until it is listed in owners.
test('bodies the game already floats or brakes are refused, so no force is applied twice',()=>{
  const body={...cube(.2,650),depthM:.1,density:998},moving={areaM2:1,speedMps:1,density:998,cd:1,massKg:1}
  const rated=Object.keys(parts).filter(kind=>['displacement','lift','drag'].some(k=>k in parts[kind].ratings))
  assert.deepEqual(rated.sort(),['balloon','float','keel','parachute','wing'])
  for(const kind of [...rated,'boat']){
    assert.match(owners[kind],/^(mechanics|vehicle)\.js/)
    for(const call of [()=>buoyancy({...body,kind}),()=>drag({...moving,kind}),()=>coast({...moving,kind},1)])
      assert.throws(call,/already/,kind)
  }
  assert.doesNotThrow(()=>{buoyancy({...body,kind:'block'});drag({...moving,kind:'constructor'})})
})
