import {test} from 'node:test'
import assert from 'node:assert/strict'
import {seat,headPosition,strike} from '../web/world/fastening.js'

const setup={nailId:'n',woodId:'oak',point:[0,0,0],axis:[0,-2,0],
  lengthM:.05,headRadiusM:.004,resistanceN:200}
const swing=(n,seq=1)=>({seq,point:headPosition(n),velocityMps:[0,-2,0],massKg:.5})

test('seat fixes tip to wood and normalizes inward axis without mutating inputs',()=>{
  const n=seat(setup)
  assert.deepEqual(headPosition(n),[0,.05,0])
  assert.deepEqual(n.axis,[0,-1,0])
  assert.deepEqual(setup.axis,[0,-2,0])
  assert.equal(n.depthM,0)
})
test('one joule at 200 N drives 5 mm once and moves the contact plane',()=>{
  const n=seat(setup),hit=swing(n)
  const a=strike(n,hit)
  assert.equal(n.depthM,0)
  assert.equal(a.depthM,.005)
  assert.equal(strike(a,hit),a)
  assert.equal(strike(a,{...hit,seq:2}).depthM,.005)
  const b=strike(a,swing(a,2))
  assert.equal(b.depthM,.01)
  assert.equal(strike(b,hit),b)
})
test('miss, grazing hit, perpendicular and outward blows do not drive nail',()=>{
  const n=seat(setup)
  for(const change of [{point:[.007,.05,0]},{velocityMps:[3,-1,0]},
    {velocityMps:[2,0,0]},{velocityMps:[0,2,0]},{velocityMps:[0,0,0]}]){
    const m=strike(n,{...swing(n),...change})
    assert.equal(m.depthM,0)
    assert.equal(strike(m,swing(n)).depthM,0)
  }
})
test('rotated fastener clamps flush, never overshoots through wood',()=>{
  const n=seat({...setup,axis:[1,0,0],point:[2,3,4]})
  const m=strike(n,{...swing(n),velocityMps:[10,0,0]})
  assert.equal(m.depthM,n.lengthM)
  assert.deepEqual(headPosition(m),n.point)
})
test('reload keeps attachment, depth, sequence and future behavior',()=>{
  const n=seat(setup),a=strike(n,swing(n)),b=JSON.parse(JSON.stringify(a))
  assert.deepEqual(b,a)
  assert.equal(b.woodId,'oak')
  assert.equal(strike(b,swing(b)),b)
  assert.deepEqual(strike(b,swing(b,2)),strike(a,swing(a,2)))
})
test('zero axis, invalid dimensions, mass and non-finite inputs rejected',()=>{
  for(const change of [{axis:[0,0,0]},{lengthM:-1},{resistanceN:0},{point:[NaN,0,0]}])
    assert.throws(()=>seat({...setup,...change}),RangeError)
  const n=seat(setup)
  for(const change of [{massKg:0},{seq:1.1},{velocityMps:[0,Infinity,0]}])
    assert.throws(()=>strike(n,{...swing(n),...change}),RangeError)
})

import {seatScrew,turn} from '../web/world/fastening.js'
const screw=()=>seatScrew({...setup,screwId:'s',pitchM:.002,tip:'PH2'})
const driver=(s,seq=1,turns=2.5)=>({seq,point:headPosition(s),axis:[0,-3,0],tip:'PH2',turns})

test('signed turns advance by pitch, reverse after reload and clamp at both ends',()=>{
  const s=screw(),a=turn(s,driver(s))
  assert.equal(s.depthM,0)
  assert.equal(a.depthM,.005)
  const saved=JSON.parse(JSON.stringify(a))
  assert.equal(turn(saved,driver(saved)),saved)
  const b=turn(saved,driver(saved,2,-1))
  assert.equal(b.depthM,.003)
  const c=turn(b,driver(b,3,100))
  assert.equal(c.depthM,s.lengthM)
  assert.equal(turn(c,driver(c,4,-100)).depthM,0)
})
test('wrong tip, tilted, reversed, off-center or stale driver contact does nothing',()=>{
  const s=screw()
  for(const change of [{tip:'PH1'},{axis:[1,-1,0]},{axis:[0,1,0]},{point:[.002,.05,0]}]){
    const m=turn(s,{...driver(s),...change})
    assert.equal(m.depthM,0)
    assert.equal(turn(m,driver(m)),m)
  }
  const a=turn(s,driver(s))
  assert.equal(turn(a,driver(s,2)).depthM,a.depthM)
})
test('invalid turns, pitch and mismatched tool operations are rejected',()=>{
  const s=screw()
  assert.throws(()=>seatScrew({...s,pitchM:0}),RangeError)
  assert.throws(()=>turn(s,driver(s,1,NaN)),RangeError)
  assert.throws(()=>turn(seat(setup),driver(s)),RangeError)
  assert.throws(()=>strike(s,swing(s)),RangeError)
})
