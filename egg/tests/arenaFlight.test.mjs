import test from 'node:test'
import assert from 'node:assert/strict'
import {arenaSite} from '../web/places.js'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {flightCommand,flightTick,clearFlight} from '../web/arenaFlight.js'

const {x,z}=arenaSite
function setup(game){
  const match={players:['A','B'],game,phase:'play',score:[0,0],points:[0,0]}
  return {arenaSite,arena:{match},people:{A:{x:x-2,z},B:{x:x+2,z:z+(game==='duel'?0:1.5)}}}
}
const play=(s,i,cmd,...args)=>flightCommand(s,s.arena.match,i,cmd,args.map(String))
function advance(s,steps=320){
  const m=s.arena.match
  for(let k=0;k<steps&&m.ball;k++){
    stepPhysics(s,1/60)
    flightTick(s,m,1/60)
  }
  return m
}
for(const rapier of [false,true])test(rapier?'Rapier flight and cleanup':'lab flight and cleanup',async()=>{
  for(const [game,speed,e,score] of [['basketball',7.55,55,2],['football',10,12,1],['archery',12,10,3],['duel',10,5,1],['tennis',6,10,1]]){
    const s=setup(game),ph=rapier&&await initPhysics(s)
    assert.equal(play(s,1,'shoot',speed,e,0).ok,false)
    assert.equal(play(s,0,'shoot',speed,e,0).ok,true)
    assert.equal(play(s,0,'shoot',speed,e,0).ok,false)
    const m=advance(s)
    assert.deepEqual(m.score,[score,0],game+' '+m.flightInfo)
    assert.equal(m.flightTurn,1)
    assert.equal(m.ball,undefined)
    if(ph){assert.equal(ph.get('arena:ball'),undefined);ph.dispose()}
  }
})
test('save in flight, miss and cancel',async()=>{
  const s=setup('archery'),ph=await initPhysics(s)
  assert.equal(play(s,0,'shoot',Infinity,0,0).ok,false)
  assert.ok(play(s,0,'shoot',12,10,35).ok)
  advance(s,8)
  const copy=JSON.parse(JSON.stringify(s)),again=await initPhysics(copy)
  clearFlight(s)
  assert.equal(ph.get('arena:ball'),undefined)
  const m=advance(copy)
  assert.deepEqual(m.score,[0,0])
  assert.equal(m.flightTurn,1)
  assert.equal(play(copy,1,'pass').ok,true)
  assert.ok(play(copy,0,'shoot',12,10,0).ok)
  copy.people.B.z=z
  assert.deepEqual(advance(copy).score,[0,0])
  ph.dispose();again.dispose()
})
test('tennis swing is voluntary, single use and requires reach',async()=>{
  for(const reach of [true,false]){
    const s=setup('tennis')
    if(reach)s.people.B.z=z
    const ph=await initPhysics(s)
    assert.ok(play(s,1,'return',5,20,0).ok)
    assert.ok(play(s,0,'shoot',6,10,0).ok)
    const m=advance(s,40)
    if(!reach)assert.equal(m.ball?.bounced,true,m.flightInfo)
    advance(s)
    assert.equal(m.swing,undefined)
    assert.deepEqual(m.score,reach?[0,1]:[1,0],m.flightInfo)
    assert.equal(m.flightTurn,1)
    ph.dispose()
  }
})
test('rolling goal from the right, then a stopped clock',async()=>{
  const s=setup('football')
  s.people.A.z=z+1;s.people.B.z=z
  const ph=await initPhysics(s)
  assert.ok(play(s,0,'pass').ok)
  assert.ok(play(s,1,'shoot',10,0,0).ok)
  const m=advance(s)
  assert.deepEqual(m.score,[0,1],m.flightInfo)
  assert.ok(play(s,0,'shoot',10,12,0).ok)
  m.phase='timeout'
  advance(s)
  assert.equal(m.ball,undefined)
  assert.equal(ph.get('arena:ball'),undefined)
  assert.deepEqual(m.score,[0,1])
  ph.dispose()
})
