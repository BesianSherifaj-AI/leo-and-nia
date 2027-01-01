import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {checkAssembly,device,runDevices} from '../web/circuits.js'
import {lines,sheet} from '../web/sheet.js'
import {airAt} from '../web/world/air.js'

const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))

test('the engine reloads air inputs and the wind wheel uses the saved wind',t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2027,6,14,12)})
  const s=createWorld()
  Object.assign(s.sky,{hour:7.25,sync:false,weather:'clear'})
  s.place={name:'',lat:-33.92,lon:18.42}
  const air=airAt(s)

  const legacy=reload(s)
  assert.equal(legacy.sky.windMps,undefined)
  assert.deepEqual(airAt(legacy),air)

  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines('add b battery;add w windWheel;add g generator;snap w g;power g b'))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
    else Object.assign(data.parts.find(p=>p.id===q.id),q)
  }
  const {parts,links,faults}=checkAssembly(data)
  assert.deepEqual(faults,[])
  s.things.push({id:'m',v:2,x:-16,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links})
  s.sky.windMps=air.windMps

  const saved=reload(s)
  assert.equal(saved.sky.windMps,air.windMps)
  assert.deepEqual(airAt(saved),air)
  const d=device(saved,'m');d.chargeJ.b=0
  for(let i=0;i<8;i++){saved.time+=.1;runDevices(saved,.1)}
  assert.equal(d.signals.w.windMps,air.windMps)
  assert.ok(d.chargeJ.b>0)
})
