import test from 'node:test'
import assert from 'node:assert/strict'
import {followCat,poseCat} from '../web/world/fourlegs.js'
const cat={kind:'cat',x:1,z:2,y:0,yaw:0,mode:'sun',phase:.6}
function pose(q,a){
  const parts={}
  poseCat(q,a,q.time,(name,color,x,y,z,w,h,d,pitch,turn)=>{
    const c=Math.abs(Math.cos(pitch)),s=Math.abs(Math.sin(pitch))
    const low=y-({leg:.17*h*c+.075*d*s,tail:.18*h*c+.14*d*s,beak:.115*h*c+.1*d*s}[name]??Math.hypot(c*h,s*d))
    assert.ok([x,y,z,w,h,d,turn,pitch,low].every(Number.isFinite))
    assert.ok(low>=-1e-8,name+' below floor by '+(-low))
    const C=Math.cos(q.yaw),S=Math.sin(q.yaw)
    ;(parts[name]??=[]).push({x:q.x+C*x+S*z,y,z:q.z+C*z-S*x,low})
  })
  return parts
}

test('grounded diagonal pairs stay planted through half-second updates, turns and stopping',()=>{
  const a={...cat},frames=210
  let q,prev,lifted=0
  for(let i=0;i<=frames;i++){
    if(i%30===1&&i<150){
      a.yaw=i<90?0:.7
      a.x+=Math.sin(a.yaw)*.675;a.z+=Math.cos(a.yaw)*.675
    }
    q=followCat(q,Object.freeze({...a}),i/60)
    const r=pose(q,a),feet=r.head.slice(2,6)
    assert.deepEqual(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v.length])),
      {body:1,head:7,leg:8,eye:2,tail:5,beak:3})
    assert.ok(feet.filter(p=>p.low<1e-6).length>=2)
    for(const [j,p] of feet.entries()){
      if(p.low>.015)lifted++
      if(prev&&p.low<1e-6&&prev[j].low<1e-6)
        assert.ok(Math.hypot(p.x-prev[j].x,p.z-prev[j].z)<=.0015)
    }
    prev=feet
  }
  assert.ok(lifted>100)
  assert.ok(Math.hypot(q.x-a.x,q.z-a.z)<1e-6)
  assert.ok(prev.every(p=>p.low<1e-6))
})

test('sleep folds the body, sniff lowers the nose and climbing follows height',()=>{
  let a={...cat},q=followCat(null,a,0)
  const stood=pose(q,a)
  for(const mode of ['sleep','sniff','play','climb','sun']){
    a={...a,mode,y:mode==='climb'?1.25:0}
    let r
    for(let i=0;i<60;i++){q=followCat(q,a,q.time+1/60);r=pose(q,a)}
    if(mode==='sleep')assert.ok(r.body[0].y<stood.body[0].y*.5)
    if(mode==='sniff')assert.ok(r.beak[0].y<stood.beak[0].y-.1)
    assert.ok(Math.abs(q.y-a.y)<1e-6)
  }
})

test('bare records, dogs and chickens stay with the existing drawing path',()=>{
  for(const a of [{...cat,mode:undefined},{...cat,kind:'dog'},{...cat,kind:'hen'}]){
    assert.equal(followCat(null,a,0),null)
    poseCat(null,a,0,()=>assert.fail('unexpected part'))
  }
})
test('repeatable pose, rewind and teleport reset, nonfinite input refused',()=>{
  const a=Object.freeze({...cat})
  const q=followCat(null,a,4)
  assert.deepEqual(pose(q,a),pose(followCat(null,a,4),a))
  assert.deepEqual(followCat(q,a,1),followCat(null,a,1))
  const moved={...a,x:42}
  assert.deepEqual(followCat(q,moved,4.1),followCat(null,moved,4.1))
  assert.throws(()=>followCat(q,{...a,x:NaN},4.2),RangeError)
})

test('independent frames leave previous paw anchors and the engine record untouched',()=>{
  const before=followCat(null,cat,0),next=Object.freeze({...cat,z:2.5})
  before.paws.forEach(Object.freeze)
  Object.freeze(before)
  const a=followCat(before,next,1/60)
  assert.deepEqual(a,followCat(before,next,1/60))
  assert.ok(a.z>before.z)
  assert.deepEqual(before,followCat(null,cat,0))
})
