import test from 'node:test'
import assert from 'node:assert/strict'
import {book,create,read,step,dtMax} from '../web/world/energy-book.js'
import {checkAssembly,device,runDevices} from '../web/circuits.js'
import {lines,sheet} from '../web/sheet.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y)
function fixture(text){
  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines('add b battery;'+text))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
    else Object.assign(data.parts.find(p=>p.id===q.id),q)
  }
  const {parts,links}=checkAssembly(data)
  const thing={v:2,id:'m',x:-16,y:0,z:4,yaw:0,size:'big',done:parts.length,parts,links}
  const s={time:0,people:{},items:{},things:[thing],sky:{hour:12},grid:{cells:{},shots:[]}}
  const d=device(s,'m')
  d.chargeJ.b=1000
  return {s,d}
}
function measure(text,samples){
  const {s,d}=fixture(text)
  let state=create(d)
  for(let i=0;i<samples;i++){
    s.time+=dtMax
    runDevices(s,dtMax,{m:{sun:{light:1}}})
    state=step(state,d,dtMax)
    if(i===299)state=JSON.parse(JSON.stringify(state))
  }
  const t=read(state)
  console.log(text,JSON.stringify(t))
  near(t.sourceJ-t.storedJ,1000-d.chargeJ.b+(d.signals.sun?.amps??0)*6*dtMax*samples)
  return {t,d}
}

test('battery and lit lamp close over 600 samples with a midpoint reload',()=>{
  const {t,d}=measure('add l lamp;power b l;wire b.plus l.in',600)
  assert.ok(d.signals.l.lit>0)
  near(t.sourceJ,54);near(t.loadJ,54)
  assert.ok(Math.abs(t.errorJ)<.02*t.sourceJ)
  near(book(d,60).sourceJ,t.sourceJ)
})
test('heater and motor count electrical input once, excluding thermal output',()=>{
  const {t,d}=measure('add h heater;add m motor;power b h m;wire b.plus m.in',600)
  assert.equal(d.signals.h.watts,8)
  assert.ok(d.signals.m.radSec>0)
  near(t.sourceJ,549.9);near(t.loadJ,549.9)
  assert.ok(Math.abs(t.errorJ)<.02*t.sourceJ)
})
test('known gap: charging stores 90 percent, with no reported joule loss',()=>{
  const {t,d}=measure('add sun solar;power sun b',10)
  assert.ok(d.signals.sun.watts>t.sourceJ)
  near(t.sourceJ,3.78);near(t.storedJ,3.402);near(t.errorJ,.378)
  near(book(d,1).storedJ,t.storedJ)
  assert.equal(t.lossJ,0)
})
test('known gap: short drains a cell at zero terminal voltage without measured losses',()=>{
  const {t,d}=measure('wire b.plus b.minus',1)
  assert.ok(d.faults.some(f=>f.code==='short'))
  near(t.sourceJ,5.4);near(t.errorJ,5.4)
  assert.equal(t.loadJ,0);assert.equal(t.lossJ,0)
})
test('a changed cell reading is independent of unchanged load signals',()=>{
  const {s,d}=fixture('add l lamp;power b l;wire b.plus l.in')
  const initial=create(d)
  runDevices(s,.1)
  d.chargeJ.b-=1
  const prior=structuredClone({initial,d})
  const next=step(initial,d,.1)
  near(read(next).errorJ,1)
  assert.deepEqual({initial,d},prior)
  assert.deepEqual(step(initial,d,.1),next)
  read(next).sourceJ=0
  near(read(next).sourceJ,1.09)
})
test('invalid times, charge baselines and electrical samples fail without mutation',()=>{
  const d={signals:{b:{plus:6,amps:1}},chargeJ:{b:2}}
  for(const dt of [NaN,-1,Infinity])assert.throws(()=>book(d,dt),RangeError)
  for(const k of ['watts','amps','plus','chargeJ','chargingA','availableA']){
    assert.throws(()=>book({signals:{b:{[k]:Infinity}}},.1),RangeError)
  }
  assert.throws(()=>create({chargeJ:{b:NaN}}),RangeError)
  assert.throws(()=>step(create(),d,.1),RangeError)
  assert.throws(()=>step(create({chargeJ:{b:1}}),d,0),RangeError)
  assert.deepEqual(book(d,0),read(create()))
})
