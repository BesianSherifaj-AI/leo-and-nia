import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick} from '../web/engine.js'
import {checkAssembly,device} from '../web/circuits.js'
import {lines,sheet} from '../web/sheet.js'
import {airAt} from '../web/world/air.js'

const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))

test('engine publishes live wind to a wheel on the tick that rain expires',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,6,14,12)})
  const s=createWorld()
  Object.assign(s.sky,{hour:7.25,sync:false,weather:'rain',until:s.time+.19})
  s.place={name:'',lat:-33.92,lon:18.42}
  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines('add b battery;add w windWheel;add g generator;snap w g;power g b'))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
    else Object.assign(data.parts.find(p=>p.id===q.id),q)
  }
  const {parts,links,faults}=checkAssembly(data)
  assert.deepEqual(faults,[])
  s.things.push({id:'m',v:2,x:-16,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links})
  const saved=reload(s)
  assert.equal(saved.sky.windMps,undefined)
  const d=device(saved,'m')
  d.chargeJ.b=0
  tick(saved,.1)
  assert.equal(saved.sky.weather,'rain')
  const rainy=airAt(saved).windMps
  assert.equal(saved.sky.windMps,rainy)
  assert.equal(d.signals.w.windMps,rainy)
  tick(saved,.1)
  assert.equal(saved.sky.weather,'clear')
  const clear=airAt(saved).windMps
  assert.ok(clear<rainy)
  assert.equal(saved.sky.windMps,clear)
  assert.equal(d.signals.w.windMps,clear)
})

test('automatic wind tolerates malformed legacy coordinates and preserves strict sampling',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,6,14,12)})
  for(const [place,fallback] of [
    [{lat:'unknown',lon:18},{lat:45,lon:18}],
    [{lat:-32,lon:'missing'},{lat:-32,lon:0}],
    [{lat:1e308,lon:200},{lat:45,lon:0}]
  ]){
    const s=reload(createWorld())
    s.place={...place}
    if(!Number.isFinite(place.lat)||!Number.isFinite(place.lon))assert.throws(()=>airAt(s),RangeError)
    tick(s,.1)
    assert.deepEqual(s.place,place)
    assert.equal(s.sky.windMps,airAt({sky:s.sky,place:fallback}).windMps)
  }
})
