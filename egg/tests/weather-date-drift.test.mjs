import test from 'node:test'
import assert from 'node:assert/strict'
import {dateText,season} from '../web/clock.js'
import {stepWeather} from '../web/world/weather-cycle.js'

const july=new Date(2027,6,15,12),january=new Date(2028,0,15,12)
const copy=s=>JSON.parse(JSON.stringify(s))
function world(lat=64){
  const s={time:0,sky:{hour:12,rate:1,sync:false,weather:'clear',until:0},place:{lat,lon:20}}
  stepWeather(s)
  return s
}
const fronts=(s,count)=>Array.from({length:count},()=>{
  s.time=s.weatherCycle.next
  stepWeather(s)
  return [s.sky.weather,s.weatherCycle.next]
})
const kinds=rows=>new Set(rows.map(([weather])=>weather))

test('a world left running all through a visible summer never gets snow, and the visible winter does',t=>{
  t.mock.timers.enable({apis:['Date'],now:july})
  const s=world()
  const summer=fronts(s,1500) // Far more than 180 turns of the 24 minute sky.
  assert.ok(s.time>180*1440)
  assert.match(dateText(s),/15 July 2027/)
  assert.equal(season(s),'summer')
  assert.deepEqual([...kinds(summer)].sort(),['clear','rain'])
  t.mock.timers.setTime(january.getTime())
  assert.equal(season(s),'winter')
  assert.ok(kinds(fronts(s,60)).has('snow'))
})

test('the south has the season its residents see',t=>{
  t.mock.timers.enable({apis:['Date'],now:january})
  const s=world(-64)
  assert.equal(season(s),'summer')
  assert.ok(!kinds(fronts(s,1500)).has('snow'))
  t.mock.timers.setTime(july.getTime())
  assert.equal(season(s),'winter')
  assert.ok(kinds(fronts(s,60)).has('snow'))
})

test('a reload in the same visible season has the same future, in another season that season rules',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,5,2,12)})
  const s=world()
  fronts(s,5)
  const save=copy(s),future=fronts(s,200)
  t.mock.timers.setTime(new Date(2027,7,30,12).getTime())
  assert.equal(season(save),'summer')
  assert.deepEqual(fronts(copy(save),200),future)
  t.mock.timers.setTime(january.getTime())
  assert.ok(kinds(fronts(copy(save),200)).has('snow'))
})

test('a save of the released version, with the old calendar in it, loads and follows the visible season',t=>{
  t.mock.timers.enable({apis:['Date'],now:july})
  const s={time:180*1440,sky:{hour:12,rate:1,sync:false,weather:'clear',until:0},place:{lat:64,lon:20},
    weatherCycle:{day:Date.UTC(2027,6,15)/864e5,started:0,seed:0,next:180*1440,weather:'clear'}}
  stepWeather(s)
  assert.equal(s.sky.weather,'rain','seed 0 is a wet front in both seasons, and it is summer')
  assert.ok(!kinds(fronts(s,300)).has('snow'))
})

test('a host choice and Stay hold over a change of the visible season',t=>{
  for(const until of [541,1e9]){
    t.mock.timers.reset()
    t.mock.timers.enable({apis:['Date'],now:july})
    const s=world()
    s.time=s.weatherCycle.next
    Object.assign(s.sky,{weather:'snow',until})
    const held=copy(s)
    t.mock.timers.setTime(january.getTime())
    stepWeather(s)
    assert.deepEqual(s,held)
    s.time=until+1
    stepWeather(s)
    assert.equal(s.sky.weather,'clear')
    assert.equal(s.sky.until,0)
    assert.equal(s.weatherCycle.seed,held.weatherCycle.seed)
    assert.equal(s.weatherCycle.next,s.time+300)
  }
})
