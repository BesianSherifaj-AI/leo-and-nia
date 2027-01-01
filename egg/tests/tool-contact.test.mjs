import test from 'node:test'
import assert from 'node:assert/strict'
import {seat,seatScrew,headPosition} from '../web/world/fastening.js'
import {swing,drive} from '../web/world/tool-contact.js'

const wood={woodId:'oak',axis:[0,-1,0],point:[0,0,0],lengthM:.05}
const nail=()=>seat({...wood,nailId:'n',headRadiusM:.004,resistanceN:200})
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12)

test('interpolates an oblique sweep through the disc and derives axial speed',()=>{
  const n=nail(),a=swing(n,1,[-.006,.07,0],[.006,.03,0],.02,.5)
  close(a.depthM,.005)
  assert.equal(n.depthM,0)
  assert.equal(swing(a,1,[0,.08,0],[0,.02,0],.01,.5),a)
  const b=swing(a,2,[0,.06,0],[0,.049,0],.01,.5)
  assert.equal(b.depthM,a.depthM)
  close(swing(b,3,[0,.055,0],[0,.035,0],.01,.5).depthM,.01)
})
test('misses consume the sequence even just outside the head plane',()=>{
  for(const [from,to] of [
    [[0,.06,0],[0,.0501,0]], [[0,.0499,0],[0,.03,0]], [[0,.03,0],[0,.07,0]],
    [[0,.05,0],[0,.05,0]], [[-.01,.05,0],[.01,.05,0]],
    [[.01,.07,0],[.01,.03,0]], [[-.02,.06,0],[.02,.04,0]]
  ]){
    const a=swing(nail(),1,from,to,.02,.5)
    assert.equal(a.depthM,0)
    assert.equal(a.lastStrike,1)
    assert.equal(swing(a,1,[0,.06,0],[0,.04,0],.01,.5),a)
  }
})
test('works on translated rotated wood with contact at the endpoint',()=>{
  const n=seat({...nail(),point:[1,2,3],axis:[1,0,0]})
  close(swing(n,1,[.93,2,3],headPosition(n),.01,.5).depthM,.005)
})
test('signed radians drive pitch and reverse after reload',()=>{
  const s=seatScrew({...wood,screwId:'s',pitchM:.002,tip:'PH2'})
  const a=drive(s,1,headPosition(s),s.axis,s.tip,3*Math.PI)
  close(a.depthM,.003)
  const b=JSON.parse(JSON.stringify(a))
  close(drive(b,2,headPosition(b),b.axis,b.tip,-Math.PI).depthM,.002)
  assert.equal(drive(b,2,headPosition(b),b.axis,'PH1',Math.PI).depthM,b.depthM)
})
test('rejects bad motion samples',()=>{
  const n=nail(),p=headPosition(n)
  for(const dt of [0,-1,NaN,Infinity])assert.throws(()=>swing(n,1,p,p,dt,1),RangeError)
  assert.throws(()=>swing(n,1,p,[0,NaN,1],1,1),RangeError)
  assert.throws(()=>drive(n,1,p,n.axis,'PH2','3'),RangeError)
})
