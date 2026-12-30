import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {createWorld,tick,restingSurface} from '../web/engine.js'
import {god} from '../web/god.js'
import {surfaces,roomTops,roomSolids} from '../web/places.js'
import {furnitureHit,carrySpot} from '../web/item-placement.js'

function rig(){
  const s=createWorld();for(const p of Object.values(s.people))p.away=true
  return {s,host:god(s,{})}
}
function rayHit(t){
  const mesh=new T.Mesh(new T.BoxGeometry(t.rx*2,.04,t.rz*2),new T.MeshBasicMaterial())
  mesh.position.set(t.x,t.top-.02,t.z);mesh.updateMatrixWorld(true)
  const ray=new T.Raycaster(new T.Vector3(t.x,t.top+2,t.z),new T.Vector3(0,-1,0))
  const hit=ray.intersectObject(mesh)[0]
  return {point:hit.point,normal:hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(mesh.matrixWorld))}
}
function settle(s){for(let i=0;i<120;i++)tick(s,.05)}

test('tabletop click carries the apple to the visible top and it settles there',()=>{
  const {s,host}=rig(),top=surfaces.table,{point,normal}=rayHit(top)
  const support=furnitureHit(s,point,normal),ground={x:3,y:0,z:2}
  const at=carrySpot({kind:'scenery',point:ground,support},ground)
  assert.equal(at.y,top.top);assert.equal(at.x,top.x);assert.equal(at.z,top.z)
  host.item('apple',at);settle(s)
  assert.equal(restingSurface(s,'apple'),'table')
  assert.ok(Math.abs(s.items.apple.y-(top.top+.042))<.005)
})
test('ground placement remains unchanged after settling',()=>{
  const {s,host}=rig(),ground={x:0,y:0,z:0},at=carrySpot({kind:'ground',point:ground},ground)
  assert.deepEqual(at,ground);host.item('apple',at);settle(s)
  assert.equal(restingSurface(s,'apple'),'floor');assert.ok(Math.abs(s.items.apple.y-.042)<.005)
})
test('only upward faces on supported furniture are accepted',()=>{
  const {s}=rig(),solids=roomSolids(s),tops=roomTops(s)
  for(const t of [surfaces.table,surfaces.bench,tops.piano,solids.computer,solids['nia computer'],solids.kitchen]){
    const {point,normal}=rayHit(t);assert.ok(furnitureHit(s,point,normal))
    assert.equal(furnitureHit(s,point,{x:1,y:0,z:0}),null)
  }
  assert.equal(furnitureHit(s,{x:0,y:2,z:0},{y:1}),null)
  assert.equal(furnitureHit(s,{x:surfaces.table.x,y:1.2,z:surfaces.table.z},{y:1}),null)
})
test('a small gadget can be moved onto the table',()=>{
  const {s,host}=rig(),t=host.thing('spawn','party machine',{x:10,z:10})
  const top=surfaces.table,point={x:top.x,y:top.top,z:top.z}
  host.thing('move',t.id,carrySpot({support:furnitureHit(s,point,{y:1})},null));settle(s)
  assert.ok(s.items[t.id].y>top.top)
})


test('a built shelf supports a carried apple at the block top',()=>{
  const {s,host}=rig(),cell=[-40,1,10]
  host.block('place',[cell[0],0,cell[2]],'wood');host.block('place',cell,'shelf')
  const at={x:(cell[0]+.5)*.5,y:(cell[1]+1)*.5,z:(cell[2]+.5)*.5}
  host.item('apple',at);settle(s)
  assert.ok(Math.abs(s.items.apple.y-(at.y+.042))<.005)
})

