// Getting up from the bench when somebody walks past. In the first live hours Nia crossed
// in front of the bench at the instant Leo rose for an order. One blocked moment ended his
// whole way to the computer with “Standing space blocked”, and nobody was told who it was.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'

function seated(){
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  s.people.You.away=true
  Object.assign(q,{x:3,z:3})
  enqueue(s,'Leo',[{op:'sit',target:'bench'}])
  for(let i=0;i<600&&p.seated!=='bench';i++)tick(s,.05)
  assert.equal(p.seated,'bench')
  return {s,p,q,spot:{...p.seatAnchor}}
}
const run=(s,seconds,each)=>{for(let i=0;i<seconds*20;i++){tick(s,.05);each?.()}}

test('somebody walking past the bench delays getting up and does not end it',()=>{
  const {s,p,q,spot}=seated()
  // Cross just in front of the standing spot and clear of the seated body.
  const z=spot.z+.22
  Object.assign(q,{x:spot.x-1.5,z,yaw:Math.PI/2})
  snapPose(s,'Nia')
  enqueue(s,'Nia',[{op:'go',to:{x:spot.x+1.6,z}}])
  let waited=0,crossed=false
  const gap=()=>Math.hypot(q.x-spot.x,q.z-spot.z)
  for(let i=0;i<60&&gap()>=.4;i++)tick(s,.05)
  assert.ok(gap()<.4,'she reached the standing space while Leo was seated')
  enqueue(s,'Leo',[{op:'stand'}])
  run(s,8,()=>{
    assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.58)
    if(Math.hypot(q.x-spot.x,q.z-spot.z)<.3)crossed=true
    if(p.action?.op==='stand'&&p.action.held>0)waited++
  })
  assert.ok(crossed,'she really walked through the standing place')
  assert.ok(waited>0,'he waited while she was in the way')
  assert.equal(p.seated,null);assert.equal(p.sitProgress,0)
  assert.equal(p.touch,'Standing on both feet')
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)<.02,'he stands where he meant to')
  assert.ok(Math.hypot(q.x-(spot.x+1.6),q.z-z)<.2,'and she arrived where she was going')
})

test('a place that stays taken ends the attempt, names who stands there and leaves him seated',()=>{
  const {s,p,q,spot}=seated()
  Object.assign(q,{x:spot.x,z:spot.z+.05})
  enqueue(s,'Leo',[{op:'stand'},{op:'go',to:'table'}])
  run(s,1)
  assert.equal(p.action?.op,'stand','still trying after a second')
  run(s,6)
  assert.equal(p.action,null);assert.deepEqual(p.queue,[],'the way that depended on it is dropped')
  assert.equal(p.touch,'Blocked by Nia, who stands where the feet must go')
  assert.equal(p.seated,'bench');assert.equal(p.sitProgress,1)
  // She is told that somebody could not get up, and what she does about it is hers.
  assert.match(q.sense.felt.at(-1).text,/^Leo wanted to get past you and could not/)
  // Once she has gone, the same step works.
  Object.assign(q,{x:3,z:3})
  enqueue(s,'Leo',[{op:'stand'}]);run(s,3)
  assert.equal(p.seated,null);assert.equal(p.touch,'Standing on both feet')
})

test('blocked standing feet can use a nearby clear space',()=>{
  const {s,p,spot}=seated()
  Object.assign(s.items.cube,{x:spot.x,y:.2,z:spot.z})
  enqueue(s,'Leo',[{op:'stand'}])
  run(s,1.5)
  assert.equal(p.touch,'Standing on both feet')
  assert.equal(p.seated,null)
  assert.ok(Math.hypot(p.x-spot.x,p.z-spot.z)>.51)
})

test('a thing in the way with no clear nearby space is named',()=>{
  const {s,p,q,spot}=seated()
  Object.assign(s.items.cube,{x:spot.x,y:.2,z:spot.z})
  Object.assign(q,{x:spot.x-.58,y:0,z:spot.z+.15})
  Object.assign(s.people.You,{away:false,x:spot.x+.58,y:0,z:spot.z+.15})
  enqueue(s,'Leo',[{op:'stand'}])
  run(s,.3)
  assert.equal(p.action,null)
  assert.equal(p.touch,'Standing space blocked by cube')
  assert.equal(p.seated,'bench')
})
