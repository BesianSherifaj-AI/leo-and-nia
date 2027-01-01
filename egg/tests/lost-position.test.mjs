// JSON turns a number that is not a number into null. Whoever was saved without a place gets one on load.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue} from '../web/engine.js'

const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))
const placed=p=>[p.x,p.y,p.z,p.yaw,p.hand.x,p.hand.y,p.hand.z,p.left.x,p.left.y,p.left.z].every(Number.isFinite)

test('a resident saved without a place stands on a safe one and can walk again',()=>{
  const s=createWorld(),p=s.people.Leo
  p.held='apple' in s.items?'apple':Object.keys(s.items).find(id=>id!=='cube')
  const held=p.held
  for(let i=0;i<20;i++)tick(s,.05)
  enqueue(s,'Leo',[{op:'walk',amount:1}]);tick(s,.05)
  p.x=p.z=NaN;p.y=Infinity
  for(let i=0;i<5;i++)tick(s,.05)
  const again=reload(s),leo=again.people.Leo
  assert.ok(placed(leo),JSON.stringify([leo.x,leo.y,leo.z,leo.yaw]))
  assert.equal(leo.held,held,'what he holds stays his')
  assert.ok(Math.hypot(leo.x-again.people.Nia.x,leo.z-again.people.Nia.z)>=.62)
  for(let i=0;i<20;i++)tick(again,.05)
  const from=leo.x+leo.z
  enqueue(again,'Leo',[{op:'walk',amount:1}])
  for(let i=0;i<80;i++)tick(again,.05)
  assert.ok(placed(leo));assert.notEqual(leo.x+leo.z,from)
  const b=again.items[held];assert.ok([b.x,b.y,b.z].every(Number.isFinite))
})

test('a sound place, a seat and a turned body are left as they were saved',()=>{
  const s=createWorld()
  for(let i=0;i<20;i++)tick(s,.05)
  const was=structuredClone(s.people),again=reload(s)
  for(const n of ['Leo','Nia','You'])assert.deepEqual([again.people[n].x,again.people[n].y,again.people[n].z,again.people[n].yaw],[was[n].x,was[n].y,was[n].z,was[n].yaw])
  s.people.Nia.yaw=NaN
  const nia=reload(s).people.Nia
  assert.deepEqual([nia.x,nia.z],[was.Nia.x,was.Nia.z],'only the direction was lost')
  assert.ok(Number.isFinite(nia.yaw))
})
