import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,enqueue,tick,move,halt} from '../web/engine.js'
import {newCloth,setWeave,stepCloth} from '../web/cloth-panel.js'

function setup(){
  const s=createWorld(),p=s.people.You
  Object.assign(p,{x:3.32,z:-3.4,yaw:0,pitch:.12})
  return {s,p,c:s.clothPanel}
}
function grip(s){
  halt(s,'You');enqueue(s,'You',[{op:'fire'}]);tick(s,.8)
}
function pull(s,frames){
  for(let i=0;i<frames;i++){assert.ok(move(s,'You',0,.035));tick(s,1/60)}
}

test('new session uses woven profile and tears through real shared physics',()=>{
  const {s,c}=setup()
  assert.deepEqual(c.weave,[1.08,1.08,1.2])
  grip(s);assert.ok(c.grip)
  pull(s,22)
  assert.ok(c.broken.length>0)
  assert.equal(new Set(c.broken).size,c.broken.length)
  assert.ok(c.pos.every(Number.isFinite))
})

test('profile and damaged physical state survive JSON save and upgrade',()=>{
  const {s,c}=setup();grip(s);pull(s,22)
  const restored=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(restored.clothPanel,c)
  pull(restored,3)
  assert.ok(restored.clothPanel.broken.length>=c.broken.length)
  assert.deepEqual(restored.clothPanel.weave,[1.08,1.08,1.2])
})

test('invalid API input throws and invalid saved profile is discarded without losing damage',()=>{
  const c=newCloth();assert.throws(()=>setWeave(c,[1,NaN,1]),RangeError)
  c.broken=[17];c.weave=[1,99,1]
  const s=createWorld();s.clothPanel=c
  upgrade(s)
  assert.equal('weave' in s.clothPanel,false)
  assert.deepEqual(s.clothPanel.broken,[17])
})

test('legacy saves without a profile retain the original solver and old damage',()=>{
  const a=setup(),b=setup()
  delete a.c.weave;setWeave(b.c,[1,1,1])
  grip(a.s);grip(b.s)
  for(let i=0;i<20;i++){pull(a.s,1);pull(b.s,1)}
  assert.deepEqual(a.c.pos,b.c.pos)
  assert.deepEqual(a.c.prev,b.c.prev)
  assert.deepEqual(a.c.broken,b.c.broken)
  const saved=JSON.parse(JSON.stringify(a.s));upgrade(saved)
  assert.equal('weave' in saved.clothPanel,false)
  assert.deepEqual(saved.clothPanel.broken,a.c.broken)
})
