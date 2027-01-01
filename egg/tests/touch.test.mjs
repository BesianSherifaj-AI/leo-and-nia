import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,snapPose} from '../web/engine.js'
import {stepTouch,balance,resolvePairs,feelText} from '../web/touch.js'
import {stepFeet} from '../web/stride.js'
import {put} from '../web/grid.js'
import {clasp} from '../web/motion/partner.js'

const dt=1/60
const hit=(s,x)=>stepTouch(s,dt,[{name:'Leo',part:'body',other:'cube',impulseNs:{x,y:0,z:0}}])
const state=s=>s.people.Leo.sense.body
const report=s=>feelText(s,'Leo')
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function pair(kind='handshake',reverse=false){
  const s=createWorld(),a=s.people.Leo,b=s.people.Nia
  if(reverse)s.people=Object.fromEntries(Object.entries(s.people).reverse())
  const half=kind==='hug'?.297:.424
  Object.assign(a,{x:-half,z:0,yaw:Math.PI/2})
  Object.assign(b,{x:half,z:0,yaw:-Math.PI/2})
  for(const n of ['Leo','Nia']){
    snapPose(s,n)
    enqueue(s,n,[{op:'greet',kind,to:n==='Leo'?'Nia':'Leo'}])
  }
  return {s,a,b}
}
test('quiet baseline, seat, actual load and known heat preserve previous senses',()=>{
  const s=createWorld(),p=s.people.Leo
  tick(s,dt);assert.equal(report(s),'')
  assert.equal(state(s).contacts.length,2)
  assert.ok(p.sense.food&&p.sense.felt)
  p.held='apple';stepTouch(s,dt)
  assert.equal(state(s).loadKg,.18)
  assert.equal(state(s).contacts.find(c=>c.other==='apple').heat,null)
  s.things.push({id:'t97',food:{hot:s.time+1}});p.held='t97'
  stepTouch(s,dt);assert.match(report(s),/hot/)
  s.time+=2;stepTouch(s,dt);assert.doesNotMatch(report(s),/hot/)
  p.held=null;p.seated='bench';p.seatContact={x:0,y:.5,z:0};stepTouch(s,dt)
  assert.ok(state(s).contacts.some(c=>c.part==='hips'&&c.other==='bench'))
})
test('a braced load is counted once, sustained work tires and release recovers',()=>{
  const s=createWorld(),p=s.people.Leo
  p.held='cube';p.brace='left'
  for(const f of [p.hand,p.left]){f.x=p.x+.7;f.y=1.5}
  for(let i=0;i<180;i++)stepTouch(s,.5)
  const b=state(s),peak=b.fatigue['left arm']
  assert.equal(b.loadKg,2.8);assert.ok(peak>.45);assert.match(report(s),/2.8 kg/)
  assert.match(report(s),/tiring/)
  p.held=null;delete p.brace
  for(const f of [p.hand,p.left])f.y=.85
  for(let i=0;i<100;i++)stepTouch(s,.5)
  assert.ok(b.fatigue['left arm']<peak*.1)
  assert.equal(report(s),'')
})
test('physical impulse produces a bounded correction or reports the lost support',()=>{
  for(const impulse of [9,52,200]){
    const s=createWorld(),p=s.people.Leo
    hit(s,impulse)
    assert.match(report(s),/cube/)
    const clone=structuredClone(s),goal=balance(s,'Leo',dt)
    assert.deepEqual(goal,balance(clone,'Leo',dt))
    assert.equal(state(s).balance,impulse>150?'lost':'correcting')
    if(impulse===52){
      assert.ok(goal.x>p.x)
      stepFeet(s,'Leo',dt,goal)
      assert.ok(p.gait.swing)
    }else{
      assert.equal(goal,null)
      if(impulse===9){
        stepFeet(s,'Leo',dt,goal)
        assert.ok(Math.abs(p.motor.shift)+Math.abs(p.motor.lean)>0)
        assert.equal(p.gait.swing,undefined)
      }
    }
    assert.equal(p.queue.length,0)
  }
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:2.24,z:1,yaw:0});snapPose(s,'Leo');hit(s,68)
  assert.equal(balance(s,'Leo',dt),null);assert.equal(state(s).balance,'lost')
})
test('an actual disappearing edge prompts balance, ordinary turn and air do not',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,z:15.25,y:.5,yaw:0})
  put(s,-1,0,30,['stone',0]);snapPose(s,'Leo')
  balance(s,'Leo',dt)
  assert.notEqual(state(s).balance,'stable')
  p.air=true;assert.equal(balance(s,'Leo',dt),null);assert.equal(state(s).balance,'stable')
  const u=createWorld()
  enqueue(u,'Leo',[{op:'turn',amount:145},{op:'jump'}])
  for(let i=0;i<150;i++){tick(u,dt);assert.equal(state(u).balance,'stable')}
})
for(const kind of ['handshake','high five','hug'])test(kind+' meets in either update order and clears on parting',()=>{
  for(const reverse of [false,true]){
    const {s,a,b}=pair(kind,reverse)
    let met=false
    for(let i=0;i<190;i++){
      tick(s,dt)
      const here=state(s).contacts.some(c=>c.other.startsWith('Nia'))
      const there=b.sense.body.contacts.some(c=>c.other.startsWith('Leo'))
      if(here&&there){
        met=true
        if(kind==='handshake'){
          const {man,woman}=clasp,staggered={x:b.hand.x-man.back-woman.back,y:b.hand.y+man.up-woman.up,z:b.hand.z+man.off+woman.off}
          assert.ok(distance(a.hand,staggered)<=.005001)
        }else if(kind==='high five')assert.ok(Math.abs(distance(a.hand,b.hand)-.032)<=.005001)
      }
      assert.ok(report(s).split(/\s+/).length<=40)
    }
    assert.ok(met)
    b.x+=2;stepTouch(s,dt);assert.doesNotMatch(report(s),/Nia/)
  }
})
test('unreturned, mismatched, busy and withdrawn greetings never pull a palm into contact',()=>{
  for(const why of ['refused','mismatch','busy','withdrawn']){
    const {s,a,b}=pair()
    a.action={op:'greet',to:'Nia',kind:'handshake',joined:0,t:.2}
    b.action={op:'greet',to:'Leo',kind:'handshake',joined:0,t:.2}
    if(why==='refused')b.action=null
    if(why==='mismatch')b.action.kind='hug'
    if(why==='busy')b.held='pen'
    if(why==='withdrawn')b.x+=2
    const start=structuredClone([a.hand,b.hand])
    resolvePairs(s,dt);stepTouch(s,dt)
    assert.deepEqual([a.hand,b.hand],start);assert.doesNotMatch(report(s),/Nia/)
  }
})
test('feedback stays short with concurrent pressure, fatigue and impact',()=>{
  const s=createWorld()
  stepTouch(s,dt,Array.from({length:15},(_,i)=>({name:'Leo',part:'right hand',other:'item '+i})))
  assert.ok(report(s).split(/\s+/).length<=40)
})
