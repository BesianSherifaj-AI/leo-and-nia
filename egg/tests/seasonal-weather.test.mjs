import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,reset,tick,upgrade} from '../web/engine.js'
import {god,skySettings} from '../web/god.js'
import {controlProblem,dockPatch} from '../web/hud/controls.js'
import {publicView} from '../web/public-view.js'
import {worldSnapshot} from '../web/snapshot.js'
import {rig} from './life-rig.js'
import {readFileSync} from 'node:fs'

const catalog=JSON.parse(readFileSync(new URL('../web/hud/catalog.json',import.meta.url),'utf8'))

function world(lat=64){
  const s=createWorld()
  s.place={name:'',lat,lon:0}
  Object.assign(s.sky,{sync:false,hour:12,rate:0})
  return s
}

function at(s,time){
  s.time=time
  tick(s,.01)
}

function front(s){
  at(s,s.weatherCycle.next)
  return s.sky.weather
}

test('fronts follow the season and hemisphere, while the tropics get rain',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,15,12)})
  const north=world(64),south=world(-64),equator=world(0)
  const forecasts=[north,south,equator].map(s=>{
    at(s,0)
    assert.equal(s.sky.weather,'clear')
    return Array.from({length:36},()=>front(s))
  })
  assert.ok(forecasts[0].includes('snow'))
  assert.ok(forecasts[1].includes('rain'))
  assert.ok(forecasts[2].includes('rain'))
  for(const goodWeather of forecasts.slice(1))assert.ok(!goodWeather.includes('snow'))
  for(const climates of forecasts)assert.ok(climates.includes('clear'))
})

test('the same future fronts follow a saved state even after loading on another date of the same season',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,15,12)})
  const s=world()
  god(s,{}).sky({weather:'rain'})
  at(s,0)
  const save=JSON.stringify(s)
  assert.equal(s.sky.weatherCycle,undefined)
  at(s,241)
  for(let i=0;i<36&&s.sky.weather==='clear';i++)front(s)
  const inProgress=JSON.stringify(s),rainOrSnow=s.sky.weather
  assert.ok(['rain','snow'].includes(rainOrSnow))
  const uninterrupted=Array.from({length:24},()=>[front(s),s.weatherCycle.next])
  t.mock.timers.setTime(new Date(2027,1,10,12).getTime())
  const loaded=JSON.parse(save)
  upgrade(loaded)
  assert.equal(loaded.sky.weather,'rain')
  at(loaded,241)
  for(let i=0;i<36&&loaded.sky.weather==='clear';i++)front(loaded)
  assert.equal(loaded.sky.weather,rainOrSnow)
  assert.deepEqual(Array.from({length:24},()=>[front(loaded),loaded.weatherCycle.next]),uninterrupted)
  assert.deepEqual(loaded.weatherCycle,s.weatherCycle)
  const active=JSON.parse(inProgress)
  upgrade(active)
  at(active,active.weatherCycle.next-1)
  assert.equal(active.sky.weather,rainOrSnow)
  assert.deepEqual(Array.from({length:24},()=>[front(active),active.weatherCycle.next]),uninterrupted)
})

test('legacy and transactional host weather preempt a due front, including Clear and Stay',()=>{
  const s=world(),host=god(s,{})
  at(s,0)
  s.time=s.weatherCycle.next
  const pending={...s.weatherCycle}
  host.sky({weather:'rain'})
  const deadline=s.time+240
  assert.equal(s.sky.until,deadline)
  at(s,s.time)
  assert.equal(s.sky.weather,'rain')
  assert.deepEqual(s.weatherCycle,pending)
  at(s,deadline-.1)
  assert.equal(s.sky.weather,'rain')
  at(s,deadline+.1)
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.sky.until,0)
  assert.ok(s.weatherCycle.next>s.time)

  s.time=s.weatherCycle.next
  host.sky({weather:'clear'})
  assert.equal(s.sky.until,s.time+240)
  const candidate=host.prepareSettings('world.sky',{weather:'clear',stay:true})
  assert.equal(typeof candidate.commit,'function')
  candidate.commit()
  const stayDeadline=s.sky.until
  assert.equal(stayDeadline,s.time+1e9)
  assert.equal(skySettings(s.sky,s.time).stay,true)
  at(s,s.time+10000)
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.sky.until,stayDeadline)
  host.sky({weather:'snow',stay:true})
  at(s,s.time+500)
  assert.equal(s.sky.weather,'snow')
  assert.equal(skySettings(s.sky,s.time).stay,true)
})

test('old timed, stay and undated choices retain their meaning and Environment clears the forecast',()=>{
  const s=world()
  delete s.weatherCycle
  Object.assign(s.sky,{weather:'snow',until:420})
  upgrade(s)
  at(s,419)
  assert.equal(s.sky.weather,'snow')
  assert.ok(s.weatherCycle)
  at(s,421)
  assert.equal(s.sky.weather,'clear')

  const staying=world()
  delete staying.weatherCycle
  Object.assign(staying.sky,{weather:'aurora',until:1e9})
  upgrade(staying)
  at(staying,5000)
  assert.equal(staying.sky.weather,'aurora')
  Object.assign(staying.sky,{weather:'rain',until:0})
  at(staying,6000)
  assert.equal(staying.sky.weather,'rain')

  at(s,422)
  assert.ok(s.weatherCycle)
  reset(s,'Environment')
  assert.equal(s.sky.weather,'clear')
  assert.equal(s.weatherCycle,null)
})

test('a clear sky called by the audience holds as long as its other weather, even when a front is due',()=>{
  const {s,life}=rig()
  s.place={name:'',lat:64,lon:0}
  at(s,0)
  for(let i=0;i<40;i++){
    s.time=s.weatherCycle.next
    s.sky.weather=s.weatherCycle.weather='clear'
    life.request({kind:'weather',idea:'clear',user:'Sun fan'})
    assert.equal(s.sky.until,s.time+240)
    at(s,s.time)
    assert.equal(s.sky.weather,'clear')
    at(s,s.time+239)
    assert.equal(s.sky.weather,'clear')
    at(s,s.time+2)
    assert.equal(s.sky.until,0)
  }
})

test('the HUD dock can keep a clear sky and carries Stay over to it',()=>{
  const row=id=>({...catalog.options.find(r=>r.id===id),group:'options'})
  const clear={active:{weather:'clear',stay:false}},rain={active:{weather:'rain',stay:true}}
  assert.equal(controlProblem(row('sky.stay'),clear),null)
  assert.deepEqual(dockPatch(row('sky.stay'),true,clear).patch,{stay:true,weather:'clear'})
  assert.deepEqual(dockPatch(row('sky.weather'),'clear',rain).patch,{weather:'clear',stay:true})
  const s=world(),host=god(s,{})
  at(s,0)
  host.prepareSettings('world.sky',dockPatch(row('sky.stay'),true,clear).patch).commit()
  const saved=JSON.parse(JSON.stringify(s))
  upgrade(saved)
  at(saved,50000)
  assert.equal(saved.sky.weather,'clear')
  assert.equal(skySettings(saved.sky,saved.time).stay,true)
})

test('an automatic front stays out of what viewers receive',()=>{
  const s=world()
  at(s,0)
  const shown=publicView('A',{snap:{...worldSnapshot(s,{printer:null,gearFor:()=>null}),weatherCycle:s.weatherCycle}})
  assert.equal(shown.snap.sky.weather,'clear')
  assert.ok(!JSON.stringify(shown).includes('weatherCycle'))
  assert.ok(!JSON.stringify(shown).includes('seed'))
})
