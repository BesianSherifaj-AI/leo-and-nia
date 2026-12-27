import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,housing} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {veil} from '../web/mind.js'
import {serializeSnapshot,worldSnapshot} from '../web/snapshot.js'

test('worker base snapshot uses its live projection and stays within 60 KB at the resident limit',()=>{
  const s=createWorld(),home=housing(s)
  for(let i=3;i<=8;i++)addResident(s,'R'+i,{},home)
  s.place.name='Hidden town'
  for(const [name,p] of Object.entries(s.people)){
    p.queue=Array.from({length:64},(_,i)=>({op:'draw',target:'board',i}))
    p.action={op:'draw',target:'board',points:Array.from({length:192},(_,i)=>[i/191,i/191]),script:'x'.repeat(4096),at:1}
  }
  for(let i=0;i<256;i++)s.items['audit-item-'+i]={x:i/10,y:0,z:-i/10,...(i%5===0?{hidden:true}:{})}
  s.things=Array.from({length:96},(_,i)=>({id:'audit-thing-'+i,yaw:i/10,on:i%2===0,done:i%3===0}))
  s.grid.darts=Array.from({length:256},(_,i)=>({id:i+1,kind:'ball',color:'#224466',x:i/20,y:1,z:-i/20,at:i,
    ...(i%4===0?{burst:12}:{}),...(i%3===0?{rest:true}:{})}))
  const snap=worldSnapshot(s,{printer:{queue:[]},gearFor:t=>({yaw:t.yaw,on:t.on,done:t.done})})
  const text=serializeSnapshot(snap),wire='A'+veil(s,text),bytes=new TextEncoder().encode(wire).byteLength
  assert.equal(snap.people.Leo.queue,undefined)
  assert.deepEqual(snap.people.Leo.action,{op:'draw',target:'board',at:1})
  assert.ok(!wire.includes('Hidden town'))
  assert.ok(bytes<=60*1024,'worker base snapshot is '+bytes+' bytes')
  console.log('worker base snapshot bytes',bytes)
})
