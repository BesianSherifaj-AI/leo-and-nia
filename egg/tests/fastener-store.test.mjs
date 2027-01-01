import test from 'node:test'
import assert from 'node:assert/strict'
import {seat,seatScrew,headPosition,strike,turn} from '../web/world/fastening.js'
import {restoreFasteners} from '../web/world/fastener-store.js'

const common={woodId:'oak',point:[0,0,0],axis:[0,-1,0],lengthM:.05}
const nail=seat({...common,nailId:'n',headRadiusM:.004,resistanceN:200})
const screw=seatScrew({...common,screwId:'s',pitchM:.002,tip:'flat'})
const world=()=>({items:{oak:{},n:{},s:{}},fasteners:{n:nail,s:screw}})

test('legacy saves remain untouched and invalid containers are cleared',()=>{
  const legacy={items:{}}
  restoreFasteners(legacy)
  assert.equal(Object.hasOwn(legacy,'fasteners'),false)
  for(const fasteners of [null,'bad',[],42]){
    const s={...world(),fasteners}
    restoreFasteners(s)
    assert.deepEqual(s.fasteners,{})
  }
})
test('both fasteners keep depth and reject duplicate contacts after reload',()=>{
  const s=world()
  const hit={seq:3,point:headPosition(nail),velocityMps:[0,-2,0],massKg:.5}
  const drive={seq:5,point:headPosition(screw),axis:screw.axis,tip:'flat',turns:2}
  s.fasteners.n=strike(nail,hit)
  s.fasteners.s=turn(screw,drive)
  const copy=JSON.parse(JSON.stringify(s))
  restoreFasteners(copy)
  assert.deepEqual(copy,s)
  assert.equal(strike(copy.fasteners.n,hit),copy.fasteners.n)
  assert.equal(turn(copy.fasteners.s,drive),copy.fasteners.s)
})
test('orphaned records are removed without affecting surviving attachments',()=>{
  for(const key of ['n','s','oak']){
    const s=world()
    delete s.items[key]
    restoreFasteners(s)
    assert.deepEqual(Object.keys(s.fasteners),key==='oak'?[]:[key==='n'?'s':'n'])
  }
})
test('invalid seat, depth, ID and sequence cannot remove a neighboring valid screw',()=>{
  for(const change of [{axis:[0,0,0]},{point:[0,0,Infinity]},{resistanceN:0},{depthM:-1},
    {depthM:.06},{depthM:NaN},{depthM:null},{lastStrike:-1},{lastStrike:1.2},
    {lastStrike:2**53},{nailId:'s'},{woodId:'n'},{screwId:'n'}]){
    const s=world()
    s.fasteners.n={...nail,...change}
    restoreFasteners(s)
    assert.deepEqual(s.fasteners,{s:screw})
  }
})
test('malformed screws and unsafe item or wood keys are discarded',()=>{
  for(const change of [{pitchM:0},{tip:''},{lastTurn:-1},{lastTurn:null}]){
    const s=world()
    s.fasteners.s={...screw,...change}
    restoreFasteners(s)
    assert.deepEqual(s.fasteners,{n:nail})
  }
  for(const id of ['__proto__','constructor','prototype','toString']){
    const items={...world().items,[id]:{}}
    const s={items,fasteners:{[id]:{...nail,nailId:id},s:{...screw,woodId:id}}}
    restoreFasteners(s)
    assert.deepEqual(s.fasteners,{})
  }
})
test('normalizes the axis and strips unrelated fields without mutating the old row',()=>{
  const s=world(),saved={...nail,axis:[0,-3,0],junk:true}
  s.fasteners.n=saved
  restoreFasteners(s)
  assert.deepEqual(s.fasteners.n,nail)
  assert.deepEqual(saved.axis,[0,-3,0])
})
