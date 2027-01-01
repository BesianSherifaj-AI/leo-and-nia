// Somebody walks to the kerb while a rider is already on the way out of the seat.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {relative,seatZ,spec,startRoads,vehicleTool} from '../web/vehicle.js'

function riding(){
  const s=createWorld()
  s.open=true;s.people.You.away=true;startRoads(s)
  assert.ok(vehicleTool(s,'You',{kind:'electric',x:0,z:34,yaw:Math.PI}).ok)
  const t=s.things.at(-1),p=s.people.Leo,q=s.people.Nia,m=spec(t)
  Object.assign(p,{x:-2.4,z:34});snapPose(s,'Leo')
  Object.assign(q,{x:4.2,z:34});snapPose(s,'Nia')
  enqueue(s,'Leo',[{op:'ride',id:t.id}])
  for(let i=0;i<600&&!(t.rider==='Leo'&&!p.action);i++)tick(s,1/30)
  assert.equal(t.rider,'Leo',p.touch)
  return {s,t,p,q,kerb:relative(t,-(m.width/2+.67),seatZ(m)+.17)}
}
function leaving(r){
  enqueue(r.s,'Leo',[{op:'off'}])
  for(let i=0;i<90&&r.p.action?.begin==null;i++)tick(r.s,1/30)
  assert.equal(r.p.action?.op,'off')
  assert.notEqual(r.p.action.begin,undefined)
}

test('a person who walks to the door while the rider gets out keeps the walking distance',()=>{
  const r=riding(),{s,t,p,q,kerb}=r
  leaving(r)
  enqueue(s,'Nia',[{op:'go',to:{x:kerb.x,z:kerb.z}}])
  let near=Infinity
  for(let i=0;i<450;i++){
    tick(s,1/30)
    near=Math.min(near,Math.hypot(p.x-q.x,p.z-q.z))
  }
  assert.ok(!p.ride&&!t.rider,p.touch)
  assert.equal(p.touch,'Stepped out of '+t.name)
  assert.ok(near>.57,'the bodies came within '+near.toFixed(2)+' m')
})

test('a rider who stays seated after a stopped exit does not keep the kerb taken',()=>{
  const r=riding(),{s,t,p,q,kerb}=r
  leaving(r)
  tick(s,1/30);halt(s,'Leo');tick(s,1/30)
  assert.equal(t.rider,'Leo')
  enqueue(s,'Nia',[{op:'go',to:{x:kerb.x,z:kerb.z}}])
  for(let i=0;i<450&&(q.action||q.queue.length);i++)tick(s,1/30)
  assert.ok(Math.hypot(q.x-kerb.x,q.z-kerb.z)<.3,q.touch)
})
