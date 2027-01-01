import test from 'node:test'
import assert from 'node:assert/strict'
import {luxAt} from '../web/world/lux.js'

const sky=(hour,weather='clear',sun)=>({hour,weather,...(sun&&{sun})})
const state=(hour=0,weather='clear',sun)=>({sky:sky(hour,weather,sun),grid:{cells:{}},world:[],forms:[]})
const noon=weather=>state(12,weather,{az:180,alt:60})
const field={x:30,y:1,z:30}
const lamp=(x,y,z,lumens=800,lit=1)=>({x,y,z,lumens,lit})
const near=(a,b,share=1e-9)=>assert.ok(Math.abs(a-b)<=Math.abs(b)*share,a+' is not '+b)
// Filled box of half-metre cells, given in cell numbers.
function fill(s,[x0,y0,z0],[x1,y1,z1],cell=['stone',0,0,0]){
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++)s.grid.cells[[x,y,z].join()]=[...cell]
  return s
}

test('doubling the distance quarters a lamp, and lamps add up',()=>{
  const s=state(),one=luxAt(s,field,[lamp(31,1,30)]).lamps,two=luxAt(s,field,[lamp(32,1,30)]).lamps
  near(one,800/(4*Math.PI))
  near(two,one/4)
  near(luxAt(s,field,[lamp(31,1,30),lamp(32,1,30)]).lamps,one+two)
  near(luxAt(s,field,[lamp(31,1,30,1600)]).lamps,2*one)
  assert.ok(Number.isFinite(luxAt(s,field,[lamp(30,1,30)]).lamps),'a lamp at the point itself stays finite')
})

test('lit is a switch: the lumens of a dimmed device are already dimmed',()=>{
  const s=state(),at=lit=>luxAt(s,field,[lamp(31,1,30,800,lit)]).lamps
  assert.equal(at(0),0)
  assert.equal(at(false),0)
  assert.equal(at(.5),at(1))
  assert.equal(at(true),at(1))
})

test('a wall removes the direct light of a lamp, a thin pane and the ground too',()=>{
  const s=state(),far=[lamp(33,1,30)]
  assert.ok(luxAt(s,field,far).lamps>0)
  assert.equal(luxAt(fill(state(),[63,0,57],[63,5,63]),field,far).lamps,0)
  assert.equal(luxAt(fill(state(),[63,0,57],[63,5,63],['pane',1,0,0]),field,far).lamps,0)
  assert.equal(luxAt(s,field,[lamp(30,-1,30)]).lamps,0)
  assert.ok(luxAt(fill(state(),[63,0,57],[63,0,63]),field,far).lamps>0,'a low wall does not')
})

test('a lamp block shines out of its own cell but not through the next one',()=>{
  const from=[lamp(32.25,1.25,30.25)],at={x:30.25,y:1.25,z:30.25}
  const block=()=>fill(state(),[64,2,60],[64,2,60],['lamp',0,1,0])
  near(luxAt(block(),at,from).lamps,800/(4*Math.PI*4))
  assert.equal(luxAt(fill(block(),[63,2,60],[63,2,60]),at,from).lamps,0)
})

test('night outside is below 1 lux',()=>{
  for(const s of [state(0),state(23),state(0,'clear',{az:0,alt:-30})])for(const weather of ['clear','rain','snow','storm']){
    s.sky.weather=weather
    const q=luxAt(s,field,[])
    assert.ok(q.lux>0&&q.lux<1,JSON.stringify(q))
    assert.equal(q.sun,0)
  }
})

test('clear noon is 50,000 to 120,000 lux, with and without a place',()=>{
  for(const s of [state(12),...[30,45,60,90].map(alt=>state(12,'clear',{az:180,alt}))]){
    const q=luxAt(s,field,[])
    assert.ok(q.lux>=50000&&q.lux<=120000,JSON.stringify(q))
    assert.ok(q.sun>q.sky)
  }
})

test('the measured sun wins over the hour',()=>{
  assert.ok(luxAt(state(12,'clear',{az:0,alt:-30}),field,[]).lux<1)
  assert.ok(luxAt(state(0,'clear',{az:180,alt:60}),field,[]).lux>50000)
})

test('rain is darker than clear at every sun height, and has no direct sun',()=>{
  for(let alt=-90;alt<=90;alt++){
    const at=w=>luxAt(state(12,w,{az:180,alt}),field,[])
    assert.ok(at('rain').lux<at('clear').lux,'height '+alt)
    assert.ok(at('storm').lux<at('rain').lux,'height '+alt)
    assert.equal(at('rain').sun,0)
  }
  assert.equal(luxAt(noon('aurora'),field,[]).lux,luxAt(noon('clear'),field,[]).lux)
})

test('light rises with the sun without a jump at the horizon',()=>{
  for(const weather of ['clear','rain','snow']){
    let last=0
    for(let alt=-90;alt<=90;alt+=.25){
      const q=luxAt(state(12,weather,{az:180,alt}),field,[]).lux
      assert.ok(q>=last-1e-9,weather+' '+alt)
      if(alt>-18&&alt<=1)assert.ok(q<last*3,weather+' jumps at '+alt)
      last=q
    }
  }
})

test('a wall towards the sun gives shade, a closed room gives darkness',()=>{
  const open=luxAt(noon(),field,[])
  // North is -z, so a sun in the south stands on the +z side.
  const shade=luxAt(fill(noon(),[56,0,62],[64,12,62]),field,[])
  assert.equal(shade.sun,0)
  assert.ok(shade.sky>0&&shade.sky<open.sky)
  const behind=luxAt(fill(noon(),[56,0,57],[64,12,57]),field,[])
  assert.equal(behind.sun,open.sun)
  const room=fill(fill(noon(),[56,0,56],[64,6,64]),[57,0,57],[63,5,63])
  for(const k of Object.keys(room.grid.cells)){
    const [x,y,z]=k.split(',').map(Number)
    if(x>56&&x<64&&z>56&&z<64&&y<6)delete room.grid.cells[k]
  }
  const dark=luxAt(room,field,[lamp(30,2,30)])
  assert.equal(dark.sun+dark.sky,0)
  near(dark.lux,800/(4*Math.PI))
})

test('inside the Egg there is some daylight, no direct sun, and lamps stay on their side of the shell',()=>{
  const inside={x:0,y:1,z:0},out=luxAt(noon(),field,[]),q=luxAt(noon(),inside,[])
  assert.equal(q.sun,0)
  assert.ok(q.sky>0&&q.sky<out.sky)
  assert.ok(luxAt(state(),inside,[lamp(3,2,0)]).lamps>0)
  assert.equal(luxAt(state(),inside,[lamp(10,1,0)]).lamps,0)
  assert.equal(luxAt(state(),{x:10,y:1,z:0},[lamp(3,2,0)]).lamps,0)
  assert.equal(luxAt(state(),{x:10,y:1,z:0},[lamp(-10,1,0)]).lamps,0,'not through the house either')
  assert.ok(luxAt(state(),{x:10,y:9,z:0},[lamp(-10,9,0)]).lamps>0,'but over its roof')
})

test('never negative, finite, adds up, repeatable and read-only',()=>{
  for(const weather of ['clear','rain','snow','fireflies','aurora','storm'])for(let hour=0;hour<24;hour+=.5)
    for(const p of [field,{x:0,y:1,z:0},{x:0,y:1,z:9},{x:30,y:-1,z:30}]){
      const s=fill(state(hour,weather),[63,0,57],[63,5,63]),lamps=[lamp(31,1,30),lamp(33,1,30),lamp(2,1,2)]
      const saved=JSON.stringify([s,p,lamps]),q=luxAt(s,p,lamps)
      assert.deepEqual(Object.keys(q).sort(),['lamps','lux','sky','sun'])
      for(const n of Object.values(q))assert.ok(Number.isFinite(n)&&n>=0,JSON.stringify(q))
      assert.equal(q.lux,q.sun+q.sky+q.lamps)
      assert.deepEqual(luxAt(s,p,lamps),q)
      assert.equal(JSON.stringify([s,p,lamps]),saved)
    }
  assert.equal(luxAt(noon(),{x:30,y:-1,z:30},[lamp(30,1,30)]).lux,0,'nothing under the ground')
})

test('input that is not finite or not possible is refused',()=>{
  const no=(...a)=>assert.throws(()=>luxAt(...a),RangeError)
  for(const bad of [NaN,Infinity,-Infinity,undefined,null,'1']){
    for(const k of ['x','y','z'])no(state(),{...field,[k]:bad},[])
    for(const k of ['x','y','z','lumens'])no(state(),field,[{...lamp(31,1,30),[k]:bad}])
    no({...state(),sky:{hour:bad,weather:'clear'}},field,[])
    no(state(12,'clear',{az:180,alt:bad}),field,[])
    no(state(12,'clear',{az:bad,alt:60}),field,[])
  }
  for(const lit of [NaN,Infinity,-1,undefined,'on'])no(state(),field,[{...lamp(31,1,30),lit}])
  no(state(),field,[lamp(31,1,30,-5)])
  no(state(12,'clear',{az:180,alt:91}),field,[])
  assert.ok(luxAt(noon(),field).lux>0,'no lamps is a fair question')
})

test('far away lamps and points end in bounded time',()=>{
  assert.equal(luxAt(state(),field,[lamp(1e300,1,30)]).lamps,0)
  const q=luxAt(noon(),{x:1e12,y:1e12,z:-1e12},[])
  assert.ok(q.lux>50000)
})
