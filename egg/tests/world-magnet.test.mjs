import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {materialSI} from '../web/world/materials-si.js'
import {compassDeg,dipoleFieldT,dipoleForceN,fluxTesla,maxFluxTesla,maxForceN,solenoidT} from '../web/world/magnet.js'

const v=(x,y,z)=>({x,y,z})
const mu0=4e-7*Math.PI
const size=a=>Math.hypot(a.x,a.y,a.z)
const minus=a=>v(-a.x,-a.y,-a.z)
const near=(got,want,relative=1e-9)=>assert.ok(Math.abs(got-want)<=relative*Math.abs(want),got+' vs '+want)
const same=(a,b,tolerance)=>{for(const k of ['x','y','z'])assert.ok(Math.abs(a[k]-b[k])<=tolerance,k+': '+a[k]+' vs '+b[k])}
const magnet=(position,momentAm2)=>({position,momentAm2})

test('a long solenoid has mu0 n I inside, in the sense of its current',()=>{
  near(solenoidT(1000,1,1),1.2566370614e-3)
  for(const [n,i] of [[1,1],[500,.2],[2000,3],[12000,10]])near(solenoidT(n,i),mu0*n*i)
  assert.equal(solenoidT(800,-2),-solenoidT(800,2))
  assert.equal(solenoidT(800,0),0)
  assert.equal(solenoidT(0,2),0)
})

test('a steel core multiplies the coil field until the stated limit',()=>{
  const {muR}=materialSI('steel')
  near(solenoidT(1000,.1,muR),muR*solenoidT(1000,.1))
  assert.equal(materialSI('copper').muR,1)
  assert.equal(solenoidT(1e5,100,muR),maxFluxTesla)
  assert.equal(solenoidT(1e5,-100,muR),-maxFluxTesla)
})

test('a dipole has the textbook field on its axis and beside it',()=>{
  // mu0 2m/(4 pi r^3): 1 A m2 gives 200 microtesla at 10 cm on the axis, 100 the other way beside it.
  const m=v(0,0,1)
  same(dipoleFieldT(m,v(0,0,.1)),v(0,0,2e-4),1e-15)
  same(dipoleFieldT(m,v(0,0,-.1)),v(0,0,2e-4),1e-15)
  same(dipoleFieldT(m,v(.1,0,0)),v(0,0,-1e-4),1e-15)
  near(size(dipoleFieldT(m,v(0,0,.1)))/size(dipoleFieldT(m,v(0,0,.2))),8)
  // At 45 degrees: 3/2 along x, and 3/2 - 1 along the moment.
  const d=.1/Math.SQRT2
  same(dipoleFieldT(m,v(d,0,d)),v(1.5e-4,0,.5e-4),1e-15)
  same(dipoleFieldT(v(0,0,0),v(0,0,.1)),v(0,0,0),0)
})

test('dipole fields add and have no divergence and no curl away from the magnet',()=>{
  const a=v(.3,-.2,.5),b=v(-.1,.7,.2),p=v(.11,.07,-.09)
  const fa=dipoleFieldT(a,p),fb=dipoleFieldT(b,p)
  same(dipoleFieldT(v(a.x+b.x,a.y+b.y,a.z+b.z),p),v(fa.x+fb.x,fa.y+fb.y,fa.z+fb.z),1e-15)
  const h=1e-5,slope=(part,along)=>{
    const up={...p,[along]:p[along]+h},down={...p,[along]:p[along]-h}
    return (dipoleFieldT(a,up)[part]-dipoleFieldT(a,down)[part])/(2*h)
  }
  const scale=size(fa)/size(p)
  assert.ok(Math.abs(slope('x','x')+slope('y','y')+slope('z','z'))<1e-6*scale)
  for(const [i,j] of [['x','y'],['y','z'],['z','x']])assert.ok(Math.abs(slope(i,j)-slope(j,i))<1e-6*scale)
})

test('force between magnets: textbook size, fourth power, and the right sense',()=>{
  // On one axis 3 mu0 m1 m2/(2 pi r^4). The force is on the second magnet, offset runs from first to second.
  const up=v(0,0,1),down=v(0,0,-1),r=v(0,0,.1)
  same(dipoleForceN(up,up,r),v(0,0,-.006),1e-14)
  same(dipoleForceN(up,down,r),v(0,0,.006),1e-14)
  near(size(dipoleForceN(up,up,r))/size(dipoleForceN(up,up,v(0,0,.2))),16)
  // Side by side, parallel magnets have equal poles next to each other: they push apart with half that.
  same(dipoleForceN(up,up,v(.1,0,0)),v(.003,0,0),1e-14)
  same(dipoleForceN(up,down,v(.1,0,0)),v(-.003,0,0),1e-14)
  same(dipoleForceN(up,v(0,0,0),r),v(0,0,0),0)
})

test('the force is the slope of the magnetic energy, and swapping gives the opposite',()=>{
  const a=v(.3,-.2,.5),b=v(-.1,.7,.2),p=v(.11,.07,-.09),h=1e-5
  const energy=q=>{const f=dipoleFieldT(a,q);return f.x*b.x+f.y*b.y+f.z*b.z}
  const force=dipoleForceN(a,b,p),slope=v(0,0,0)
  for(const k of ['x','y','z'])slope[k]=(energy({...p,[k]:p[k]+h})-energy({...p,[k]:p[k]-h}))/(2*h)
  same(force,slope,1e-6*size(force))
  same(dipoleForceN(b,a,minus(p)),minus(force),1e-15)
})

test('field and force stay finite and bounded at any distance except zero',()=>{
  const m=v(1,2,-3)
  for(const d of [5e-324,1e-200,1e-9,1e-3,.05,1,1e9,1e200])for(const strength of [1e-300,1,1e300]){
    const k=v(m.x*strength,m.y*strength,m.z*strength),p=v(d,0,0)
    const field=dipoleFieldT(k,p),force=dipoleForceN(k,k,p)
    for(const n of [...Object.values(field),...Object.values(force)])assert.ok(Number.isFinite(n),d+' '+strength)
    assert.ok(size(field)<=maxFluxTesla*(1+1e-12))
    assert.ok(size(force)<=maxForceN*(1+1e-12))
  }
  near(size(dipoleFieldT(m,v(1e-6,0,0))),maxFluxTesla)
  near(size(dipoleForceN(m,m,v(1e-6,0,0))),maxForceN)
  // The limit shortens the arrow and does not turn it.
  const close=dipoleFieldT(m,v(1e-6,0,0)),far=dipoleFieldT(m,v(1,0,0))
  for(const k of ['x','y','z'])near(close[k]/size(close),far[k]/size(far))
})

test('a compass shows north without magnets and far from one',()=>{
  assert.equal(compassDeg(v(3,1,-7),[]),0)
  same(fluxTesla(v(3,1,-7),[]),v(0,0,-50e-6),0)
  const bearing=compassDeg(v(20,0,0),[magnet(v(0,0,0),v(1,0,0))])
  assert.ok(Math.min(bearing,360-bearing)<.01,String(bearing))
})

test('a compass points along the horizontal field, clockwise from north',()=>{
  // Tangent law: 0.25 A m2 end on at 10 cm is 50 microtesla, as strong as the earth field.
  const here=v(0,1,0),west=v(-.1,1,0)
  near(compassDeg(here,[magnet(west,v(.25,0,0))]),45)
  near(compassDeg(here,[magnet(west,v(-.25,0,0))]),315)
  const strong=compassDeg(here,[magnet(west,v(25,0,0))])
  assert.ok(strong>89&&strong<90,String(strong))
  // Against the earth field and stronger: the needle turns right round.
  near(compassDeg(here,[magnet(v(0,1,-.1),v(0,0,.5))]),180)
  // A field that is only vertical does not turn it.
  assert.equal(compassDeg(here,[magnet(v(0,.9,0),v(0,1,0))]),0)
  // Two opposite magnets cancel.
  const bearing=compassDeg(here,[magnet(west,v(.25,0,0)),magnet(v(.1,1,0),v(-.25,0,0))])
  assert.ok(Math.min(bearing,360-bearing)<1e-9)
})

test('a compass has no bearing where the horizontal field is cancelled',()=>{
  // 0.25 A m2 toward the south, end on: exactly against the earth field.
  assert.equal(compassDeg(v(0,0,0),[magnet(v(0,0,-.1),v(0,0,.25))]),null)
})

test('the total field is bounded however many magnets crowd in',()=>{
  const crowd=Array.from({length:50},()=>magnet(v(0,0,.001),v(0,5,0)))
  near(size(fluxTesla(v(0,0,0),crowd)),maxFluxTesla)
})

test('zero offset and values that are not finite or possible are refused',()=>{
  const m=v(0,0,1),p=v(0,0,.1)
  assert.throws(()=>dipoleFieldT(m,v(0,0,0)),RangeError)
  assert.throws(()=>dipoleForceN(m,m,v(0,0,0)),RangeError)
  assert.throws(()=>compassDeg(p,[magnet(p,m)]),RangeError)
  for(const bad of [NaN,Infinity,-Infinity,'1',null,undefined]){
    assert.throws(()=>solenoidT(bad,1,1),RangeError)
    assert.throws(()=>solenoidT(1,bad,1),RangeError)
    if(bad!==undefined)assert.throws(()=>solenoidT(1,1,bad),RangeError)
    for(const k of ['x','y','z']){
      const wrong={...p,[k]:bad}
      assert.throws(()=>dipoleFieldT(wrong,p),RangeError)
      assert.throws(()=>dipoleFieldT(m,wrong),RangeError)
      assert.throws(()=>dipoleForceN(wrong,m,p),RangeError)
      assert.throws(()=>dipoleForceN(m,wrong,p),RangeError)
      assert.throws(()=>dipoleForceN(m,m,wrong),RangeError)
      assert.throws(()=>compassDeg(wrong,[]),RangeError)
      assert.throws(()=>compassDeg(v(0,0,0),[magnet(wrong,m)]),RangeError)
      assert.throws(()=>compassDeg(v(0,0,0),[magnet(p,wrong)]),RangeError)
    }
  }
  assert.throws(()=>solenoidT(-1,1,1),RangeError)
  assert.throws(()=>solenoidT(1,1,0),RangeError)
  assert.throws(()=>dipoleFieldT(null,p),RangeError)
  assert.throws(()=>dipoleFieldT(m,v(1.7e308,1.7e308,0)),RangeError)
  assert.throws(()=>compassDeg(p,null),RangeError)
  assert.throws(()=>compassDeg(p,[null]),RangeError)
})

test('the same frozen input gives the same answer, and the file is pure',async()=>{
  const sources=Object.freeze([Object.freeze(magnet(Object.freeze(v(.1,0,.2)),Object.freeze(v(1,2,3))))])
  const here=Object.freeze(v(0,0,0))
  assert.equal(compassDeg(here,sources),compassDeg(here,sources))
  assert.deepEqual(fluxTesla(here,sources),fluxTesla(here,sources))
  const code=(await readFile(new URL('../web/world/magnet.js',import.meta.url),'utf8')).replace(/\/\/.*$/gm,'')
  assert.doesNotMatch(code,/\bimport\b|Date|performance|Math\.random|document|window/)
})
