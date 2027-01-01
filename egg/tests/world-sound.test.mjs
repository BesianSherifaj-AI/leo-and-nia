import test from 'node:test'
import assert from 'node:assert/strict'
import {radioListen} from '../web/radio.js'
import {wallsBetween} from '../web/world/phonenet.js'
import {INVENTED,PHYSICS,dopplerHz,levelAt,soundSpeedMps} from '../web/world/sound-level.js'

const at=(x,y=0,z=0)=>({x,y,z})
const from=(dbAt1m,x,y=0,z=0)=>({x,y,z,dbAt1m})
const open={grid:{cells:{}}}
const near=(got,want,slack=1e-9)=>assert.ok(Math.abs(got-want)<=slack,got+' is not '+want)
const level=(db,d)=>levelAt(open,at(0),[from(db,d)]).dbSpl

test('the invented numbers are named as invented and the physical ones carry their textbook values',()=>{
  assert.deepEqual({...INVENTED},{wallLossDb:25,hearingThresholdDb:20,silenceDb:-100,reachM:1000})
  assert.deepEqual({...PHYSICS},{referencePa:20e-6,atmospherePa:101325,speedAt0CMps:331.3,speedPerCMps:.606,coldestC:-90,hottestC:60})
  assert.ok(Object.isFrozen(INVENTED)&&Object.isFrozen(PHYSICS))
})

test('spherical spreading: 90 dB at 1 m is 84 dB at 2 m, 70 dB at 10 m and 50 dB at 100 m',()=>{
  near(level(90,1),90)
  near(level(90,2),83.9794,1e-4)
  near(level(90,10),70)
  near(level(90,100),50)
  for(const d of [1,3,17,250])near(level(90,d)-level(90,2*d),20*Math.log10(2))
})

test('there is no gain inside one metre, and height counts like the other directions',()=>{
  for(const d of [0,.001,.5,.999])assert.equal(level(90,d),90)
  const q=levelAt(open,at(1,2,3),[from(80,4,6,15)])
  assert.equal(q.perSource[0].distanceM,13)
  near(q.dbSpl,level(80,13))
  assert.deepEqual(levelAt(open,{x:0,z:0},[{x:5,z:0,dbAt1m:60}]),levelAt(open,at(0),[from(60,5)]))
})

test('sources add as energies: two equal ones plus 3 dB, ten equal ones plus 10 dB, 60 and 70 dB make 70.4',()=>{
  const sum=(...list)=>levelAt(open,at(0),list.map(db=>from(db,1))).dbSpl
  near(sum(60,60),63.0103,1e-4)
  near(sum(...Array(10).fill(60)),70)
  near(sum(60,70),70.4139,1e-4)
  near(sum(70,60),sum(60,70))
  // Two inaudible sources of 18 dB can be heard together.
  assert.equal(levelAt(open,at(0),[from(18,1)]).audible,false)
  assert.equal(levelAt(open,at(0),[from(18,1),from(18,1)]).audible,true)
})

test('each source is reported in its own place, before the sum',()=>{
  const s={grid:{cells:{'8,0,0':['stone',0,0]}}}
  const q=levelAt(s,at(.25,.25,.25),[from(90,10.25,.25,.25),from(40,.25,.25,10.25)])
  assert.deepEqual(q.perSource.map(p=>[p.distanceM,p.walls]),[[10,1],[10,0]])
  near(q.perSource[0].dbSpl,90-20-INVENTED.wallLossDb)
  near(q.perSource[1].dbSpl,20)
  near(q.dbSpl,10*Math.log10(10**4.5+10**2))
})

test('the threshold itself is still heard',()=>{
  const t=INVENTED.hearingThresholdDb
  assert.equal(levelAt(open,at(0),[from(t,1)]).audible,true)
  assert.equal(levelAt(open,at(0),[from(t-.001,1)]).audible,false)
  // 60 dB at a metre, about a talking voice, reaches 20 dB at 100 m in this open and otherwise silent air.
  assert.equal(levelAt(open,at(0),[from(60,100)]).audible,true)
  assert.equal(levelAt(open,at(0),[from(60,101)]).audible,false)
})

// Ends stand in the middle of a block cell.
const a=at(.25,.25,.25),b=at(10.25,.25,.25)
const row=(...xs)=>Object.fromEntries(xs.map(x=>[x+',0,0',['stone',0,0]]))
const layouts=[
  ['open air',{},b,0],
  ['one thin wall',row(8),b,1],
  ['one thick wall counts once',row(7,8,9,10),b,1],
  ['three walls with gaps',row(5,9,15),b,3],
  ['a closed door',{'8,0,0':['door',0,0]},b,1],
  ['an open door',{'8,0,0':['door',0,1]},b,0],
  ['a floor slab',{'0,6,0':['stone',0,0]},at(.25,6.25,.25),1],
  ['a wall beside the path',{'8,0,4':['stone',0,0]},b,0]
]
for(const [name,cells,q,walls] of layouts)test('walls are those of the radio: '+name,()=>{
  const s={grid:{cells}},got=levelAt(s,a,[{...q,dbAt1m:100}])
  const radio=radioListen(s,a,1,500,[{at:q,channel:1,rangeM:500,q:{text:'x'}}])
  assert.equal(radio.walls,walls)
  assert.equal(wallsBetween(s.grid,q,a),walls)
  assert.equal(got.perSource[0].walls,walls)
  near(got.dbSpl,100-20*Math.log10(got.perSource[0].distanceM)-INVENTED.wallLossDb*walls)
  near(levelAt(s,q,[{...a,dbAt1m:100}]).dbSpl,got.dbSpl)
})

test('level never rises with distance or walls',()=>{
  let last=Infinity
  for(const d of [0,.5,1,1.5,2,7,40,300,1000]){const q=level(100,d);assert.ok(q<=last);last=q}
  last=Infinity
  for(let n=0;n<=6;n++){
    const q=levelAt({grid:{cells:row(...Array.from({length:n},(_,i)=>2+3*i))}},a,[{...b,dbAt1m:100}])
    assert.equal(q.perSource[0].walls,n)
    assert.ok(q.dbSpl<last);last=q.dbSpl
  }
})

test('silence and hopeless levels end at a finite floor',()=>{
  assert.deepEqual(levelAt(open,at(0),[]),{dbSpl:INVENTED.silenceDb,perSource:[],audible:false})
  const q=levelAt(open,at(0),[from(-1e308,3),from(-5000,1)])
  assert.equal(q.dbSpl,-100)
  assert.deepEqual(q.perSource.map(p=>p.dbSpl),[-100,-100])
  const buried=levelAt({grid:{cells:row(...Array.from({length:12},(_,i)=>2+3*i))}},a,[{...at(40.25,.25,.25),dbAt1m:100}])
  assert.deepEqual(buried,{dbSpl:-100,perSource:[{dbSpl:-100,distanceM:40,walls:12}],audible:false})
})

test('a source louder than a full swing of the air pressure is refused',()=>{
  const loudest=20*Math.log10(101325/Math.SQRT2/20e-6)
  near(loudest,191.08,.01)
  near(level(loudest-1e-9,1),loudest,1e-6)
  assert.throws(()=>level(loudest+.01,1),RangeError)
})

test('non-finite, malformed and far-off input is refused',()=>{
  for(const bad of [NaN,Infinity,-Infinity,'1',null,undefined]){
    for(const axis of ['x','y','z']){
      if(bad==null&&axis==='y')continue // A missing height is ground level, as in radio.js.
      assert.throws(()=>levelAt(open,{...at(0),[axis]:bad},[from(60,1)]),RangeError,'listener '+axis+' '+bad)
      assert.throws(()=>levelAt(open,{...at(0),[axis]:bad},[]),RangeError,'listener alone '+axis+' '+bad)
      assert.throws(()=>levelAt(open,at(0),[{...from(60,1),[axis]:bad}]),RangeError,'source '+axis+' '+bad)
    }
    assert.throws(()=>levelAt(open,at(0),[from(bad,1)]),RangeError,'dbAt1m '+bad)
  }
  assert.throws(()=>levelAt(open,undefined,[]),RangeError)
  assert.throws(()=>levelAt(open,at(0),[undefined]),RangeError)
  assert.throws(()=>levelAt(open,at(0),[from(60,1000.1)]),RangeError)
  assert.throws(()=>levelAt(open,at(-1.7e308),[from(60,1.7e308)]),RangeError)
})

test('speed of sound: 331.3 m/s at 0 °C and 343.4 at 20 °C, within 2.1 % of the square-root law',()=>{
  near(soundSpeedMps(0),331.3)
  near(soundSpeedMps(20),343.42)
  near(soundSpeedMps(-10),325.24)
  for(let t=-90;t<=60;t+=5){
    const exact=331.3*Math.sqrt(1+t/273.15)
    assert.ok(Math.abs(soundSpeedMps(t)/exact-1)<.021,t+' °C')
  }
  for(const bad of [-90.1,60.1,-274,NaN,Infinity,'20',null,undefined])assert.throws(()=>soundSpeedMps(bad),RangeError)
})

const still=at(0),east=at(1),c=343.42
test('Doppler: a 700 Hz siren at 30 m/s is heard at 767 Hz coming and 643.8 Hz going',()=>{
  near(dopplerHz(700,at(30),still,east,20),767.0027,1e-3)
  near(dopplerHz(700,at(-30),still,east,20),643.7630,1e-3)
  near(dopplerHz(700,still,still,east,20),700)
  near(dopplerHz(700,at(30),still,east),dopplerHz(700,at(30),still,east,20))
})

test('Doppler: half the speed of sound doubles for the source and gives half more for the listener',()=>{
  near(dopplerHz(100,at(c/2),still,east,20),200)
  near(dopplerHz(100,at(-c/2),still,east,20),200/3)
  near(dopplerHz(100,still,at(-c/2),east,20),150)
  near(dopplerHz(100,still,at(c/2),east,20),50)
  // Moving together changes nothing, nor does moving across.
  near(dopplerHz(440,at(25),at(25),east,20),440)
  near(dopplerHz(440,at(0,9,40),at(0,-3,12),east,20),440)
  // Only the direction counts, not its length.
  near(dopplerHz(440,at(20,0,5),at(3),at(8,0,6),20),dopplerHz(440,at(20,0,5),at(3),at(.8,0,.6),20))
  // Cold air is slower, so the same speed shifts more.
  assert.ok(dopplerHz(440,at(30),still,east,-20)>dopplerHz(440,at(30),still,east,30))
})

test('Doppler refuses Mach 1 and more on either side, in any direction, and stays finite below it',()=>{
  near(dopplerHz(100,at(.99*c),still,east,20),10000,1e-6)
  for(const v of [c,c+1,2*c,1e300])for(const way of [at(v),at(-v),at(0,v),at(0,0,v)]){
    assert.throws(()=>dopplerHz(100,way,still,east,20),RangeError)
    assert.throws(()=>dopplerHz(100,still,way,east,20),RangeError)
  }
  // 340 m/s is below Mach 1 at 20 °C and above it at 0 °C.
  assert.ok(Number.isFinite(dopplerHz(100,at(340),still,east,20)))
  assert.throws(()=>dopplerHz(100,at(340),still,east,0),RangeError)
})

test('Doppler refuses malformed input',()=>{
  for(const bad of [NaN,Infinity,'1',null,undefined,0,-5])assert.throws(()=>dopplerHz(bad,still,still,east,20),RangeError)
  for(const bad of [NaN,Infinity,'1']){
    assert.throws(()=>dopplerHz(100,at(bad),still,east,20),RangeError)
    assert.throws(()=>dopplerHz(100,still,at(0,bad),east,20),RangeError)
    assert.throws(()=>dopplerHz(100,still,still,at(0,0,bad),20),RangeError)
    assert.throws(()=>dopplerHz(100,still,still,east,bad),RangeError)
  }
  assert.throws(()=>dopplerHz(100,still,still,still,20),RangeError)
  assert.throws(()=>dopplerHz(1.7e308,at(300),still,east,20),RangeError)
  assert.throws(()=>dopplerHz(100),RangeError)
})

test('no clock, no randomness, no state and no change to the input',t=>{
  const freeze=q=>{Object.values(q).forEach(v=>v&&typeof v==='object'&&freeze(v));return Object.freeze(q)}
  const s=freeze({grid:{cells:row(8)}}),list=freeze([{...b,dbAt1m:70},from(50,3,1,2)]),ear=freeze({...a})
  const forbidden=()=>{throw Error('not allowed here')}
  t.mock.method(Math,'random',forbidden);t.mock.method(Date,'now',forbidden);t.mock.method(performance,'now',forbidden)
  const first=levelAt(s,ear,list)
  levelAt(open,at(9),[from(120,2)]);dopplerHz(100,at(5),still,east,3)
  assert.deepEqual(levelAt(s,ear,list),first)
})
