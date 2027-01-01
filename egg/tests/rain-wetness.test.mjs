import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {bodyStep,roofed,freshBody} from '../web/senses.js'
import {airAt,liveAir} from '../web/world/air.js'

function world(hour,weather='rain'){
  const s=createWorld()
  Object.assign(s.sky,{sync:false,hour,weather,rate:0,until:0})
  s.place={name:'',lat:0,lon:0}
  Object.assign(s.people.Leo,{x:0,z:24,sense:freshBody()})
  Object.assign(s.people.Nia,{x:0,z:0})
  assert.equal(roofed(s,s.people.Leo),false)
  assert.equal(roofed(s,s.people.Nia),true)
  return s
}
function freeze(t){
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,6,14,12)})
}

test('rain follows the hourly rate while a roofed peer stays dry',t=>{
  freeze(t)
  const samples=[6,18].map(hour=>{
    const s=world(hour),{rainMmH}=airAt(s)
    bodyStep(s,1)
    const wet=s.people.Leo.sense.wet
    assert.ok(Math.abs(wet-.02*rainMmH/3)<1e-12)
    assert.equal(s.people.Nia.sense.wet,0)
    return {rainMmH,wet}
  })
  assert.ok(samples[0].rainMmH>samples[1].rainMmH)
  assert.ok(samples[0].wet>samples[1].wet)
})

test('snow uses guarded coordinates, clamps saturation and preserves drying',t=>{
  freeze(t)
  const s=world(6,'snow')
  s.place.lon='missing'
  const b=s.people.Leo.sense
  bodyStep(s,1)
  assert.equal(b.wet,.006*airAt({...s,place:{lat:0,lon:0}}).snowMmH)
  assert.equal(liveAir(s).rainMmH,0)
  b.wet=.999
  bodyStep(s,1)
  assert.equal(b.wet,1)
  s.sky.weather='clear'
  for(const [warm,rate] of [[20,.012],[19,.004]]){
    b.warm=warm;b.wet=.5
    bodyStep(s,1)
    assert.equal(b.wet,.5-rate)
  }
})

test('crossing the rain expiry on a body update dries instead of wetting',t=>{
  freeze(t)
  const s=world(6)
  s.sky.until=s.time+.005
  s.bodyAt=.99
  Object.assign(s.people.Leo.sense,{wet:.5,warm:21})
  tick(s,.01)
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.people.Leo.sense.wet,.5-.012)
})

test('nominal precipitation preserves the original one-second increments',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,1,12)})
  for(const [weather,rate,expected] of [['rain','rainMmH',.02],['snow','snowMmH',.006]]){
    const s=world(0,weather)
    s.place.lat=90 // Jan 1 midnight: the seasonal and daily offsets both vanish.
    assert.equal(airAt(s)[rate],weather==='rain'?3:1)
    bodyStep(s,1)
    assert.equal(s.people.Leo.sense.wet,expected)
  }
})
