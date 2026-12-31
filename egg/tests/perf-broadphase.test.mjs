// The quick rejects in front of the exact tests may never change an answer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {capsuleHit,segmentDistance2,obstacles} from '../web/limits.js'
import {kindOf,h,width,depth,mass,itemHeight,itemWidth,itemDepth} from '../web/item-spec.js'
import {createWorld} from '../web/engine.js'

let seed=4711
const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
const point=size=>({x:(random()-.5)*size,y:random()*1.8,z:(random()-.5)*size})

test('capsuleHit names the same capsule as the exact distance alone',()=>{
  let hits=0
  for(let i=0;i<20000;i++){
    const list=Array.from({length:4},(_,id)=>{
      const a=point(1.6),b=point(1.6)
      return {a,b,r:.03+random()*.11,id:'c'+id,low:Math.min(a.y,b.y),high:Math.max(a.y,b.y)}
    })
    const a=point(1.6),b=point(1.6),r=.04+random()*.09
    const exact=list.find(q=>segmentDistance2(a,b,q.a,q.b)<(r+q.r)**2)?.id??null
    if(exact)hits++
    assert.equal(capsuleHit(a,b,r,list),exact)
  }
  assert.ok(hits>1000&&hits<19000,'both answers occur: '+hits)
})

test('no table size reaches the distance at which obstacles skips an item',()=>{
  // limits.js skips an item without its own size when it is more than 1.3 m away.
  for(const table of [width,depth])for(const id in table)assert.ok(table[id]<.3,id)
  const s=createWorld(true),p=s.people.Leo
  for(const id in s.items)delete s.items[id]
  s.items.apple={x:p.x+1.29,y:p.y+1,z:p.z};s.items.orange={x:p.x+1.31,y:p.y+1,z:p.z}
  const ids=obstacles(s,p).map(row=>row[0])
  assert.ok(ids.includes('apple')&&!ids.includes('orange'))
})

test('remembered item kinds and sizes stay right beyond the size of the memory',()=>{
  for(let round=0;round<2;round++)for(let i=0;i<6000;i++){
    assert.equal(kindOf('t'+i),'thing')
    assert.equal(itemHeight('t'+i),.12)
  }
  assert.equal(kindOf('pen3'),'pen')
  assert.equal(itemDepth('pen3'),.008)
  assert.equal(depth.pen3,.008)
  assert.equal(itemWidth('egg:1:2'),width['egg:1:2'])
  assert.equal(h.phone7,.006)
  assert.equal(mass.t8,.3)
  assert.equal(mass.nothing,undefined)
  assert.equal(itemHeight(undefined),undefined)
  assert.equal(itemWidth('t1',{half:[.4,.2,.3]}),.4)
  assert.ok('t5' in h&&'cube' in h&&!('nothing' in h))
})
