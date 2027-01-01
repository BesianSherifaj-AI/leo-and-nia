import assert from 'node:assert/strict'
import {test} from 'node:test'
import {catalogueIds,lookup} from '../web/material-data.js'
import {materialSI,pairFriction} from '../web/world/materials-si.js'

test('stock SI numbers are inherited and new properties are positive and classified',()=>{
  let insulators=0
  for(const id of catalogueIds){
    const m=materialSI(id), stock=lookup(id,{})
    assert.equal(m.density,stock.density,id)
    assert.equal(m.thermalWmK,stock.heat,id)
    assert.equal(m.electricSm,stock.conductivity,id)
    for(const n of [m.density,m.thermalWmK,m.specificHeatJkgK,m.muR]){
      assert.ok(Number.isFinite(n)&&n>0,id)
    }
    assert.ok(Number.isFinite(m.electricSm)&&m.electricSm>=0,id)
    if(m.electricSm===0)insulators++
    for(const source of Object.values(m.sources))assert.match(source.class,/^(handbook|estimate)$/)
    assert.ok(m.sources.specificHeatJkgK.note&&m.sources.muR.note)
  }
  assert.ok(insulators>0)
})

test('specific heats agree with handbook values for the stated conditions within ten percent',()=>{
  const reference={
    copper:385, // NIST Chemistry WebBook SRD 69, solid heat capacity near 298 K
    steel:440, // EN 1993-1-2:2005 §3.4.1.2, carbon steel at 20 °C
    water:4182, // IAPWS R6-95(2018), liquid at 20 °C and 0.1 MPa
    oak:1237, // USDA Wood Handbook FPL-GTR-282 ch. 4, oven-dry at 20 °C
    ice:2097 // IAPWS R10-06(2009), ice Ih near 0 °C and 0.1 MPa
  }
  for(const [id,want] of Object.entries(reference)){
    const m=materialSI(id)
    assert.equal(m.sources.specificHeatJkgK.class,'handbook',id)
    assert.ok(Math.abs(m.specificHeatJkgK/want-1)<=.1,id)
  }
  assert.ok(materialSI('steel').muR>materialSI('copper').muR)
})

test('dry and wet friction are symmetric and ordered across all catalogue pairs',()=>{
  for(const [i,a] of catalogueIds.entries())for(const b of catalogueIds.slice(i)){
    const dry=pairFriction(a,b,false), wet=pairFriction(a,b,true)
    assert.deepEqual(dry,pairFriction(b,a,false))
    assert.deepEqual(wet,pairFriction(b,a,true))
    for(const f of [dry,wet])assert.ok(Number.isFinite(f.static)&&f.static>=f.kinetic&&f.kinetic>0)
    assert.ok(wet.static<=dry.static&&wet.kinetic<=dry.kinetic)
  }
  assert.ok(pairFriction('rubber','concrete',false).static>pairFriction('steel','ice',false).static)
})

test('stock aliases work and unknown IDs are refused without consulting custom state',()=>{
  assert.deepEqual(materialSI('stainless steel'),materialSI('stainless'))
  for(const id of ['missing','constructor','__proto__',null,{}]){
    assert.throws(()=>materialSI(id),RangeError)
    assert.throws(()=>pairFriction('steel',id,false),RangeError)
  }
  assert.throws(()=>pairFriction('steel','oak',NaN),TypeError)
})
