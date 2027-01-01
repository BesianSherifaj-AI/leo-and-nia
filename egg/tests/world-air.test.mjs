import test from 'node:test'
import assert from 'node:assert/strict'
import {airTemperature} from '../web/clock.js'
import {weathers} from '../web/places.js'
import {checkAssembly,device,runDevices} from '../web/circuits.js'
import {lines,sheet} from '../web/sheet.js'
import {airAt,liveAir} from '../web/world/air.js'

const places=[{lat:52.52,lon:13.41},{lat:21.31,lon:-157.86},{lat:-33.92,lon:18.42},{lat:78.22,lon:15.65}]
const words=[...weathers,'storm']
const state=(weather='clear',hour=12,place=places[0])=>({sky:{hour,weather},place})

test('air is repeatable, read-only and uses the existing temperature',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,1,12)})
  const s=state()
  const saved=JSON.stringify(s)
  const q=airAt(s)
  assert.deepEqual(Object.keys(q).sort(),['humidity','pressurePa','rainMmH','snowMmH','tempC','windDir','windMps'])
  assert.deepEqual(airAt(s),q)
  assert.deepEqual(airAt(JSON.parse(saved)),q)
  assert.equal(JSON.stringify(s),saved)
  assert.equal(q.tempC,airTemperature(s))
  assert.notEqual(airAt(state('clear',0)).windMps,q.windMps)
  assert.notEqual(airAt(state('clear',12,places[2])).windDir,q.windDir)
  t.mock.timers.setTime(+new Date(2027,6,1,12))
  assert.notEqual(airAt(s).pressurePa,q.pressurePa)
})

test('every hour of a year across four places stays bounded for all weather words',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,1,12)})
  for(let day=1;day<=365;day++){
    t.mock.timers.setTime(+new Date(2027,0,day,12))
    for(const place of places)for(let hour=0;hour<24;hour++)for(const weather of words){
      const s=state(weather,hour,place),q=airAt(s)
      const label=()=>[day,hour,place.lat,weather,JSON.stringify(q)].join(' ')
      if(!(q.windMps>=0&&q.windMps<=12&&q.windDir>=0&&q.windDir<2*Math.PI&&q.humidity>=0&&q.humidity<=1&&
        q.pressurePa>=97000&&q.pressurePa<=103000&&q.rainMmH>=0&&q.rainMmH<=6&&q.snowMmH>=0&&q.snowMmH<=2&&
        q.tempC>=-30&&q.tempC<=32))assert.fail(label())
      assert.equal(q.tempC,airTemperature(s))
      assert.equal(weather==='rain'?q.rainMmH>0:q.rainMmH===0,true)
      assert.equal(weather==='snow'?q.snowMmH>0:q.snowMmH===0,true)
      if(weather==='clear')assert.ok(Math.abs(q.windMps-3)<=.2)
    }
  }
})

test('wind changes less than 2 m/s per minute within a weather word',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,11,31,12)})
  for(const place of places)for(const weather of words){
    t.mock.timers.setTime(+new Date(2027,11,31,12))
    let wind=airAt(state(weather,0,place)).windMps
    for(let minute=1;minute<1440;minute++){
      const next=airAt(state(weather,minute/60,place)).windMps
      assert.ok(Math.abs(next-wind)<2)
      wind=next
    }
    assert.ok(Math.abs(airAt(state(weather,0,place)).windMps-wind)<2)
    t.mock.timers.setTime(+new Date(2028,0,1,12))
    assert.ok(Math.abs(airAt(state(weather,0,place)).windMps-wind)<2)
  }
})

test('rain is more humid than clear and storm retains the stronger wind',()=>{
  for(const place of places)for(const hour of [0,6,12,18]){
    const clear=airAt(state('clear',hour,place)),rain=airAt(state('rain',hour,place))
    assert.ok(rain.humidity>clear.humidity)
    assert.ok(airAt(state('storm',hour,place)).windMps>rain.windMps)
  }
})

test('legacy state works and non-finite clock or place values are rejected',()=>{
  const s={sky:{hour:10,weather:'clear'}}
  assert.equal(airAt(s).tempC,airTemperature(s))
  assert.throws(()=>airAt(state('clear',NaN)),RangeError)
  assert.throws(()=>airAt(state('clear',12,{lat:Infinity,lon:0})),RangeError)
  assert.throws(()=>airAt(state('clear',12,{lat:0,lon:Infinity})),RangeError)
})

test('publishing calm wind powers the existing wind wheel',()=>{
  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines('add b battery;add w windWheel;add g generator;snap w g;power g b'))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op!=='connect')Object.assign(data.parts.find(p=>p.id===q.id),q)
    if(q.op==='connect')data.links.push({a:q.a,b:q.b})
  }
  const {parts,links,faults}=checkAssembly(data)
  assert.deepEqual(faults,[])
  const s={...state(),time:0,people:{},items:{},grid:{cells:{},shots:[]},
    things:[{id:'m',v:2,x:-16,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links}]}
  const d=device(s,'m');d.chargeJ.b=0
  const {windMps}=airAt(s);s.sky.windMps=windMps
  for(let i=0;i<8;i++){s.time+=.1;runDevices(s,.1)}
  assert.equal(d.signals.w.windMps,windMps)
  assert.ok(d.chargeJ.b>0)
})
test('a broken hour in a save gives the air of the last good hour, or of the first hour of a world',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,0,1,12)})
  for(const hour of [NaN,null,undefined,Infinity])for(const place of [places[0],undefined,{lat:200,lon:0}]){
    const s={sky:{hour,weather:'rain',seenHour:17},place},with_=h=>liveAir({sky:{hour:h,weather:'rain'},place}),saved=structuredClone(s)
    assert.deepEqual(liveAir(s),with_(17));assert.deepEqual(s,saved)
    s.sky.seenHour=hour;assert.deepEqual(liveAir(s),with_(10))
  }
})
