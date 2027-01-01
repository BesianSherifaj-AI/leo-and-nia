import assert from 'node:assert/strict'
import test from 'node:test'
import {checkAssembly,partSpec} from '../web/circuits.js'
import {flow} from '../web/fluid.js'
import {layout} from '../web/machinePlant.js'
import {liveAir} from '../web/world/air.js'
import {advanceTankWeather} from '../web/world/tank-weather.js'

const id='reservoir',dt=.1
const dry={rainMmH:0,tempC:20,windMps:3,humidity:.46}
const rain={...dry,rainMmH:3}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`)

function machine({fill=.5,tap=false}={}){
  const box=checkAssembly({
    parts:[{id,kind:'tank',params:{fill}},...(tap?[{id:'tap',kind:'tap',at:[.15,0,0]}]:[])],
    links:tap?[{a:id+'.outlet',b:'tap.inlet'}]:[]
  })
  assert.deepEqual(box.faults,[])
  const specs=new Map(box.parts.map(part=>[part.id,partSpec(part)]))
  const c={...box,specs,connected:new Map(),d:{},sensors:{},signals:Object.fromEntries(box.parts.map(p=>[p.id,{}]))}
  Object.assign(c,layout(c))
  const spec=specs.get(id)
  // An upright test tank with a full-width opening over the XZ footprint.
  const opening={open:true,indoor:false,areaM2:spec.size[0]*spec.size[2]}
  return {c,opening,capacity:spec.ratings.litres}
}

function budget(before,after,{rainLitres,overflowLitres,evaporatedLitres}){
  close(after-before,rainLitres-overflowLitres-evaporatedLitres)
}

test('weather leaves first-seen litres to the hose step and preserves partial fill',()=>{
  const {c,opening,capacity}=machine()
  assert.equal(advanceTankWeather(c,id,opening,rain,dt),undefined)
  assert.equal(Object.hasOwn(c.d,'litres'),false)
  // A previously initialized device may acquire another tank.
  c.d.litres={another:.2}
  assert.equal(advanceTankWeather(c,id,opening,rain,dt),undefined)
  assert.deepEqual(c.d.litres,{another:.2})

  flow(c)
  const owner=c.d.litres
  close(owner[id],capacity*.5)
  const ledger=advanceTankWeather(c,id,opening,rain,dt)
  assert.strictEqual(c.d.litres,owner)
  assert.equal(owner.another,.2)
  assert.ok(owner[id]>capacity*.5)
  assert.equal(c.signals[id].litres,owner[id])
  budget(capacity*.5,owner[id],ledger)
})

test('only explicitly open tanks with known shelter are eligible',()=>{
  const {c,opening,capacity}=machine({tap:true})
  flow(c)
  for(const opt of [undefined,{}, {...opening,open:false},{...opening,open:1},
    Object.create(opening),{...opening,indoor:undefined}]){
    assert.equal(advanceTankWeather(c,id,opt,rain,dt),undefined)
  }
  c.d.litres.tap=.125
  assert.equal(advanceTankWeather(c,'tap',opening,rain,dt),undefined)
  assert.equal(c.d.litres.tap,.125)
  close(c.d.litres[id],capacity*.5-dt*c.signals.tap.flowLps)
  // The saved tank exists, but a fresh set of signals has no current flow result.
  c.signals[id]={}
  assert.equal(advanceTankWeather(c,id,opening,rain,dt),undefined)
  assert.deepEqual(c.signals[id],{})
})

test('hose outflow and sampled outdoor weather share one litre balance',()=>{
  const {c,opening,capacity}=machine({tap:true})
  const air=liveAir({sky:{hour:12,weather:'rain'},place:{lat:45,lon:0}})
  flow(c)
  const signal=c.signals[id],{flowLps,inLps}=signal
  const hoseChange=dt*(inLps-flowLps)
  assert.ok(flowLps>0)
  close(c.d.litres[id],capacity*.5+hoseChange)

  const ledger=advanceTankWeather(c,id,opening,air,dt)
  close(ledger.rainLitres,air.rainMmH*opening.areaM2*dt/3600)
  assert.ok(ledger.evaporatedLitres>0)
  close(c.d.litres[id]-capacity*.5,hoseChange+ledger.rainLitres-ledger.overflowLitres-ledger.evaporatedLitres)
  assert.equal(signal.litres,c.d.litres[id])
  assert.equal(signal.flowLps,flowLps)
  assert.equal(signal.inLps,inLps)

  const nextStart=c.d.litres[id]
  flow(c)
  close(c.d.litres[id],nextStart+dt*(signal.inLps-signal.flowLps))
})

test('full tank overflows after evaporation and stays at rated capacity',()=>{
  const {c,opening,capacity}=machine({fill:1})
  flow(c)
  const ledger=advanceTankWeather(c,id,opening,rain,dt)
  assert.ok(ledger.rainLitres>ledger.evaporatedLitres)
  assert.ok(ledger.overflowLitres>0)
  close(c.d.litres[id],capacity)
  budget(capacity,c.d.litres[id],ledger)
})

test('shelter blocks rain while exposed water evaporates into supplied indoor air',()=>{
  const {c,opening}=machine()
  flow(c)
  const before=c.d.litres[id]
  const localAir={...rain,windMps:0,humidity:.5}
  const ledger=advanceTankWeather(c,id,{...opening,indoor:true},localAir,dt)
  assert.equal(ledger.rainLitres,0)
  assert.equal(ledger.overflowLitres,0)
  assert.ok(ledger.evaporatedLitres>0)
  assert.ok(c.d.litres[id]<before)
  assert.equal(localAir.rainMmH,rain.rainMmH)
  budget(before,c.d.litres[id],ledger)
})

test('evaporation cannot overdraw a tank and snow does not fill it',()=>{
  const {c,opening}=machine({fill:1e-8})
  flow(c)
  const before=c.d.litres[id]
  const loss=advanceTankWeather(c,id,opening,dry,3600)
  assert.equal(c.d.litres[id],0)
  assert.equal(loss.evaporatedLitres,before)
  budget(before,0,loss)

  flow(c)
  const snow=liveAir({sky:{hour:12,weather:'snow'},place:{lat:45,lon:0}})
  assert.ok(snow.snowMmH>0)
  const ledger=advanceTankWeather(c,id,opening,snow,dt)
  assert.deepEqual(ledger,{rainLitres:0,overflowLitres:0,evaporatedLitres:0})
  assert.equal(c.d.litres[id],0)
})

test('out-of-range air and invalid opening leave the hose result in place',()=>{
  const {c,opening,capacity}=machine()
  flow(c)
  assert.equal(advanceTankWeather(c,id,opening,{...rain,tempC:-46},dt),undefined)
  assert.equal(advanceTankWeather(c,id,{...opening,areaM2:-1},rain,dt),undefined)
  assert.equal(c.d.litres[id],capacity*.5)
  assert.equal(c.signals[id].litres,capacity*.5)
})
