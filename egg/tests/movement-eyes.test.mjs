import {test} from 'node:test'
import assert from 'node:assert/strict'
import {measureEyes} from './lab/movement-eyes.mjs'
import {jobs} from './lab/movement-live.mjs'

test('both senses and the director follow the fitted eye centres on the 101-bone rigs',async t=>{
  let peak=0
  for(const job of [...jobs,'crouch','bow','fall','balance','twist','side','jump','lie','walk','run','hug','high five','shoulder touch','idle','turn']){
    const r=await measureEyes(job,1,job==='driving'?520:job==='building'?390:155)
    assert.ok(r.steady<.02&&Math.max(r.peak,r.camera)<.06,JSON.stringify(r))
    peak=Math.max(peak,r.peak)
  }
  t.diagnostic('Peak midpoint error '+(peak*1000).toFixed(2)+' mm')
})
test('different statures keep the seat, floor and raised working arm in world space',async()=>{
  for(const [job,size] of [['bench',.9],['computer',1.09],['lie',1.07],['floor',.94],['draw',1.1]]){
    const r=await measureEyes(job,size,150)
    assert.ok(r.steady<.02&&Math.max(r.peak,r.camera)<.06,JSON.stringify(r))
  }
})
