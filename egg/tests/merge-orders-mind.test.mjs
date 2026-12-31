import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'

const n='Nia',ownerText='Turn 20 degrees',viewerText='Wave'
const flush=()=>new Promise(setImmediate)

function room(){
  const s=createWorld(),m=s.minds[n],calls=[]
  s.time=10;s.paused=true
  Object.assign(s.settings,{auto:false,manner:'order',voice:false})
  const life=createLife(s,{ready:()=>!s.paused,engaged:()=>false,changed(){},
    model:()=>({ready:true,room:16384,sees:false}),
    brain(kind,c){calls.push({kind,c});return new Promise(()=>{})}})
  const viewer=(mode='order')=>{
    life.hear(n,'Room',viewerText,n,null,{mode,user:'You',text:viewerText})
    m.orders.find(q=>q.sourceKind==='stream').due=s.time-1
  }
  const owner=()=>{life.hear(n,n,ownerText,n);m.orders.find(q=>q.sourceKind==='owner').due=s.time}
  const next=()=>{
    const before=structuredClone({orders:m.orders,pending:m.pending})
    const text=life.nextMindOrder(n)
    assert.deepEqual({orders:m.orders,pending:m.pending},before)
    return text
  }
  return {s,m,life,calls,viewer,owner,next,unpause(){s.paused=false}}
}

test('Next and the scheduler choose the owner hearing ahead of an earlier-due viewer Order',async()=>{
  const r=room()
  r.viewer();r.owner();r.unpause()
  assert.equal(r.m.orders[0].sourceKind,'stream')
  assert.ok(r.m.orders[0].due<r.m.orders[1].due)
  assert.equal(r.next(),ownerText)
  r.life.step(.05);await flush()
  assert.deepEqual(r.calls.filter(q=>q.c.name===n&&q.kind==='hear').map(q=>[q.c.source,q.c.text]),[['host',ownerText]])
  assert.equal(r.m.orders[0].state,'waiting')
})

test('A due viewer follow-up leaves the hearing slot for the owner',async()=>{
  const r=room()
  r.viewer()
  const viewer=r.m.orders[0]
  viewer.state='asked'
  const pending={kind:'hear',item:viewer.id,must:true,due:viewer.due,source:'viewer',sourceKind:'stream',data:{text:viewerText}}
  r.m.pending.push(pending)
  r.owner();r.unpause()
  assert.equal(r.next(),ownerText)
  r.life.step(.05);await flush()
  assert.deepEqual(r.calls.filter(q=>q.c.name===n&&q.kind==='hear').map(q=>[q.c.source,q.c.text]),[['host',ownerText]])
  assert.ok(r.m.pending.includes(pending))
})

for(const mode of ['order','ask'])test('A viewer '+mode+' can be heard beside a hand-paused owner task',async()=>{
  const r=room()
  r.viewer(mode)
  r.m.tasks.push({id:'owner',text:ownerText,sourceKind:'owner',sourceName:'You',from:'You',must:true,status:'paused',manual:true})
  r.unpause()
  assert.equal(r.next(),viewerText)
  r.life.step(.05);await flush()
  assert.deepEqual(r.calls.filter(q=>q.c.name===n&&q.kind==='hear').map(q=>[q.c.source,q.c.text]),[['viewer',viewerText]])
  assert.equal(r.m.tasks[0].status,'paused')
})

test('A paused worker keeps its due owner hearing queued until readiness returns',async()=>{
  const r=room()
  r.owner()
  // The worker supplies ready() as false while paused. The private Mind preview still
  // names what is queued (it only reads); the scheduler starts nothing until readiness returns.
  assert.equal(r.next(),ownerText)
  r.life.step(.05);await flush()
  assert.equal(r.m.orders[0].due,r.s.time)
  assert.equal(r.m.orders[0].state,'waiting')
  assert.equal(r.calls.length,0)
  r.unpause()
  assert.equal(r.next(),ownerText)
  r.life.step(.05);await flush()
  assert.deepEqual(r.calls.filter(q=>q.c.name===n&&q.kind==='hear').map(q=>[q.c.source,q.c.text]),[['host',ownerText]])
})
