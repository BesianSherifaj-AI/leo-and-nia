import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,obstacleAt,snapPose,tick} from '../web/engine.js'
import {god} from '../web/god.js'
import {B} from '../web/grid.js'
import {relative,seatZ,spec,startRoads,vehicleTool} from '../web/vehicle.js'

test('a solid placed at the kerb during exit leaves the rider seated and allows a clear retry',()=>{
  const s=createWorld(),host=god(s,{}),p=s.people.Leo
  s.open=true;s.people.You.away=true;startRoads(s)
  assert.ok(vehicleTool(s,'You',{kind:'electric',x:0,z:34,yaw:Math.PI}).ok)
  const t=s.things.at(-1),m=spec(t),at=relative(t,-(m.width/2+.67),seatZ(m)+.17)
  Object.assign(p,{x:-2.4,z:34});snapPose(s,'Leo')
  function settle(){
    for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(s,1/30)
    assert.ok(!p.action&&!p.queue.length,p.touch)
  }
  enqueue(s,'Leo',[{op:'ride',id:t.id}]);settle()
  assert.equal(t.rider,'Leo')
  const originalBelt=t.belts[-1]
  assert.equal(originalBelt,true)
  assert.ok(!obstacleAt(s,'Leo',at.x,at.z,0))
  enqueue(s,'Leo',[{op:'off'}])
  for(let i=0;i<90&&p.action?.begin==null;i++)tick(s,1/30)
  assert.ok(p.action?.begin!=null)
  tick(s,.7)
  assert.equal(p.action?.op,'off')
  assert.equal(t.belts[-1],false)
  const x=Math.floor(at.x/B),z=Math.floor(at.z/B)
  for(const y of [0,1])host.block('place',[x,y,z],'stone')
  assert.ok(obstacleAt(s,'Leo',at.x,at.z,0))
  settle()
  assert.equal(p.touch,'The exit is blocked.')
  assert.equal(t.rider,'Leo');assert.equal(p.ride,t.id)
  assert.equal(t.belts[-1],originalBelt);assert.equal(t.doors[-1],0);assert.equal(t.boarding,null)
  for(const y of [1,0])host.block('dig',[x,y,z])
  assert.ok(!obstacleAt(s,'Leo',at.x,at.z,0))
  enqueue(s,'Leo',[{op:'off'}]);settle()
  assert.equal(p.touch,'Stepped out of '+t.name)
  assert.ok(!p.ride&&!t.rider&&!t.belts[-1])
})

test('a loose apple or ball on the ground at the kerb does not lock the rider in',()=>{
  for(const id of ['apple','ball']){
    const s=createWorld(),p=s.people.Leo
    s.open=true;s.people.You.away=true;startRoads(s)
    assert.ok(vehicleTool(s,'You',{kind:'electric',x:0,z:34,yaw:Math.PI}).ok)
    const t=s.things.at(-1),m=spec(t),at=relative(t,-(m.width/2+.67),seatZ(m)+.17)
    Object.assign(p,{x:-2.4,z:34});snapPose(s,'Leo')
    const settle=()=>{for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(s,1/30)}
    enqueue(s,'Leo',[{op:'ride',id:t.id}]);settle()
    assert.equal(t.rider,'Leo')
    Object.assign(s.items[id],{x:at.x+.05,z:at.z,y:.1,vx:0,vy:0,vz:0})
    enqueue(s,'Leo',[{op:'off'}]);settle()
    assert.equal(p.touch,'Stepped out of '+t.name,id)
    assert.ok(!p.ride&&!t.rider,id)
  }
})
