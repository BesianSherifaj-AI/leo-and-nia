import test from 'node:test'
import assert from 'node:assert/strict'
import {checkAssembly,device,runDevices} from '../web/circuits.js'
import {airTemperature} from '../web/clock.js'
import {lines,sheet} from '../web/sheet.js'

function machine(id,x,z,heat=''){
  const extra=heat?`;add h ${heat};power b h`:''
  const ops=sheet(lines('add b battery;add t temperature;power b t'+extra))
  const box=checkAssembly({size:'big',parts:ops.filter(p=>p.op==='add'),
    links:ops.filter(p=>p.op==='connect').map(({a,b})=>({a,b}))})
  assert.deepEqual(box.faults,[])
  return {id,v:2,x,y:0,z,yaw:0,size:'big',done:box.parts.length,parts:box.parts,links:box.links}
}

function snowyWorld(...things){
  return {time:0,people:{},items:{},things,sky:{hour:12,weather:'snow'},grid:{cells:{},shots:[]}}
}

test('temperature sensors distinguish snowy air and room temperature and preserve overrides',()=>{
  const s=snowyWorld(machine('yard',15,19),machine('room',0,0))
  const outdoors=airTemperature(s)
  assert.ok(outdoors<=-1)
  const first=runDevices(s,.1).signals
  assert.equal(first.yard.t.out,outdoors)
  assert.equal(first.room.t.out,21.5)

  device(s,'room').celsius=24
  s.sky.celsius=5
  const overrides=runDevices(s,.1,{yard:{t:{celsius:0}}}).signals
  assert.equal(overrides.yard.t.out,0)
  assert.equal(overrides.room.t.out,24)
  assert.equal(runDevices(s,.1).signals.yard.t.out,5)
})

test('temperature uses the rotated sensor location until a live part pose is available',()=>{
  const t=machine('edge',7.3,0)
  t.yaw=Math.PI/2
  t.parts.find(p=>p.id==='t').at=[0,0,-.2]
  const s=snowyWorld(t)
  assert.equal(runDevices(s,.1).signals.edge.t.out,airTemperature(s))

  device(s,'edge').pose={t:{x:7,y:0,z:0}}
  assert.equal(runDevices(s,.1).signals.edge.t.out,21.5)
})

test('heaters warm from local air and report the committed temperature on the next sample',()=>{
  const s=snowyWorld(machine('outside',0,0,'heater'),machine('inside',15,19,'heater'))
  s.items.outside={x:15,y:0,z:19}
  s.items.inside={x:0,y:0,z:0}
  const outdoors=airTemperature(s)
  const first=runDevices(s,.1).signals
  const warmed={}
  for(const [id,ambient] of [['outside',outdoors],['inside',21.5]]){
    const d=device(s,id)
    assert.equal(first[id].t.out,ambient)
    assert.ok(first[id].h.watts>0)
    warmed[id]=ambient+.1*first[id].h.watts/Math.max(2,d.massKg*80)
    assert.equal(d.celsius,warmed[id])
  }
  const second=runDevices(s,.1,{outside:{t:{celsius:0}}}).signals
  assert.equal(second.outside.t.out,0)
  assert.equal(second.inside.t.out,warmed.inside)
  assert.ok(device(s,'outside').celsius>warmed.outside)
})

test('a weatherless bench retains its 20 degree baseline',()=>{
  const s=snowyWorld(machine('bench',15,19,'cooler'))
  delete s.sky
  const first=runDevices(s,.1).signals.bench
  assert.equal(first.t.out,20)
  assert.ok(first.h.watts<0)
  assert.ok(device(s,'bench').celsius<20)
})
