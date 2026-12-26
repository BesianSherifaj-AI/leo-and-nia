// The eye of whoever uses the telescope is at its eyepiece, whatever the tube points at.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,snapPose} from '../web/engine.js'
import {pivot,eyepieceAt,eyesOf,stance} from '../web/eyepiece.js'
import {stations} from '../web/places.js'
const rad=Math.PI/180
function look(az,alt,who='Leo'){
  const s=createWorld(),p=s.people[who];for(const n in s.people)if(n!==who)s.people[n].away=true
  Object.assign(p,stations.telescope[0]);snapPose(s,who)
  enqueue(s,who,[{op:'scope',az,alt,fov:8}])
  for(let i=0;i<1400&&(p.action||p.queue.length);i++){tick(s,1/60);if(p.action?.on!==undefined&&p.action.t-p.action.on>2.6)break}
  return {s,p}
}
test('the eye meets the eyepiece in every direction and height',()=>{
  const wrong=[]
  for(const az of [0,45,90,135,180,225,270,315])for(const alt of [2,20,40,60,75]){
    const {s,p}=look(az,alt),q=s.scope
    assert.equal(p.action?.op,'scope',az+'/'+alt+' '+p.touch)
    const cup=eyepieceAt(q.alt,.105),eye=eyesOf(p.motor.lean,p.crouch,p.pitch)
    const flat=Math.hypot(p.x-pivot.x,p.z-pivot.z),across=Math.hypot(flat-eye.ahead-cup.back,p.y+eye.y-cup.y)
    const side=Math.abs(Math.sin(Math.atan2(pivot.x-p.x,p.z-pivot.z)-q.az*rad))*flat
    if(across>.03||side>.03)wrong.push([az,alt,'eye '+across.toFixed(3),'side '+side.toFixed(3),'at '+flat.toFixed(2)+' of '+stance(q.alt).distance.toFixed(2)].join(' '))
  }
  assert.deepEqual(wrong,[])
})
test('both hands are at the focus knobs, and the body stands up again afterwards',()=>{
  const {s,p}=look(100,35)
  for(const [h,side] of [[p.hand,1],[p.left,-1]]){
    const x=h.x-pivot.x,z=h.z-pivot.z,a=s.scope.az*rad
    assert.ok(Math.abs(x*Math.cos(a)+z*Math.sin(a)-side*.112)<.03,'beside the tube');assert.ok(Math.abs(h.y-(pivot.y-.241*Math.sin(s.scope.alt*rad)))<.03)
  }
  for(let i=0;i<200&&p.action;i++)tick(s,1/60)
  assert.equal(p.action,null);assert.ok(p.crouch<.01)
})
