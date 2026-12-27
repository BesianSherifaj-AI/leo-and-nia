import test from 'node:test'
import assert from 'node:assert/strict'
import {isLocked,lockThing,lockArea,setRights} from '../web/locks.js'
import {canEdit,moveThing,copyThing,removeThing,restoreThing,bin,undo,redo,editThings} from '../web/place.js'
const state=()=>({people:{Leo:{away:true},Nia:{away:true}},forms:[{id:'f1',shape:'box',x:15,y:1,z:15,w:3,h:2,d:1,by:'Leo'}],things:[{id:'t1',by:'Nia',x:1,y:.1,z:1}],items:{t1:{x:1,y:.1,z:1}}})
test('fixed, owner, host and rights',()=>{
  const s=state()
  for(const id of ['Egg','table','piano','pond','Leo','You','Nia']){assert.ok(isLocked(s,id));assert.ok(!canEdit(s,'You',id).ok)}
  assert.ok(!lockThing(s,'Nia','f1').ok)
  assert.ok(lockThing(s,'Leo','f1').ok&&isLocked(s,'f1'))
  assert.ok(canEdit(s,'Leo','f1').ok&&!canEdit(s,'Nia','f1').ok)
  assert.ok(lockThing(s,'You','f1').ok&&!lockThing(s,'Leo','f1',false).ok)
  assert.ok(!removeThing(s,'You','f1').ok)
  assert.ok(lockThing(s,'You','f1',false).ok)
  assert.ok(!setRights(s,'Nia','Leo',false).ok&&setRights(s,'You','Leo',false).ok&&!canEdit(s,'Leo','t1').ok)
})
test('atomic batch checks rotated bounds, source and destination, including history',()=>{
  const s=state()
  assert.ok(lockArea(s,'You','garden',{x:14,z:16},{x:18,z:20}).ok)
  assert.ok(!editThings(s,'Leo',[{id:'t1',at:{x:4}},{id:'f1',at:{yaw:Math.PI/2}}]).ok)
  assert.equal(s.items.t1.x,1)
  assert.ok(moveThing(s,'Leo','f1',{x:25}).ok)
  assert.ok(lockArea(s,'You','fence',{x:14,z:14},{x:16,z:15}).ok)
  assert.ok(!undo(s,'Leo').ok)
  assert.ok(lockArea(s,'You','fence').ok&&undo(s,'Leo').ok&&redo(s,'Leo').ok)
  assert.ok(moveThing(s,'Nia','f1',{size:2}).ok&&!undo(s,'Leo').ok)
})
test('copy, removal, bin expiry, inventory and unlimited per-session undo',()=>{
  const s=state(),n='Nia'
  s.people.Leo.held='t1'
  assert.ok(!removeThing(s,n,'t1').ok);delete s.people.Leo.held
  const {id}=copyThing(s,n,'t1',{x:5})
  assert.equal(s.items[id].x,5)
  assert.ok(removeThing(s,n,id).ok&&!s.items[id])
  assert.ok(!restoreThing(s,'Leo',id).ok&&restoreThing(s,'You',id).ok)
  assert.ok(undo(s,'You').ok&&redo(s,'You').ok)
  for(let i=0;i<100;i++)assert.ok(moveThing(s,n,id,{x:i*.1}).ok)
  for(let i=0;i<100;i++)assert.ok(undo(s,n).ok)
  assert.equal(s.items[id].x,5)
  assert.ok(removeThing(s,n,id).ok)
  const until=s.bin[0].until
  assert.equal(bin(s,until-1).length,1);assert.equal(bin(s,until).length,0)
  assert.ok(!restoreThing(s,'You',id).ok&&!undo(s,n).ok)
  assert.ok(!moveThing(s,n,'t1',{x:NaN}).ok)
})
test('settling under gravity is not an intervening edit',async()=>{
  const {createWorld,tick}=await import('../web/engine.js')
  const {spawnThing,gadgets}=await import('../web/kits.js')
  const s=createWorld(),t=spawnThing(s,gadgets['foam blaster'],{x:-18,y:0,z:4})
  assert.ok(moveThing(s,'Leo',t.id,{x:-17}).ok)
  for(let i=0;i<20;i++)tick(s,.05)
  assert.ok(undo(s,'Leo').ok);assert.equal(s.items[t.id].x,-18)
  assert.ok(redo(s,'Leo').ok);s.items[t.id].x=-16
  assert.ok(!undo(s,'Leo').ok)
})
test('machine copies and restored firmware are independent',()=>{
  const s=state()
  s.work={devices:{t1:{firmware:{logic:'stored'},controls:{lever:1},body:{speed:1}}}}
  Object.assign(s.things[0],{v:2,speedMps:0,links:[]})
  const {id}=copyThing(s,'Nia','t1',{x:4})
  assert.equal(s.work.devices[id].firmware.logic,'stored')
  assert.deepEqual(s.work.devices[id].controls,{})
  s.work.devices[id].firmware.logic='new'
  assert.equal(s.work.devices.t1.firmware.logic,'stored')
  assert.ok(removeThing(s,'Nia',id).ok&&!s.work.devices[id])
  assert.ok(restoreThing(s,'Nia',id).ok)
  assert.equal(s.work.devices[id].firmware.logic,'new')
})
