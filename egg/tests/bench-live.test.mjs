import {runHumanCase} from "./lab/human-actions.mjs"
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {compile} from '../web/agent.js'
import test from 'node:test'
import assert from 'node:assert/strict'
function setup(n,side){
 const s=createWorld(),p=s.people[n],hand=side==='heldLeft'?p.left:p.hand
 for(const [id,benchKind] of Object.entries({t91:'wood',t92:'nail',t93:'hammer',t94:'screw',t95:'driver'})){
   s.items[id]={x:hand.x+.12*Math.sign(-p.x),y:1.04,z:hand.z,vx:0,vy:0,vz:0,kg:.5,half:[.03,.03,.03],benchKind,fixed:100}
 }
 return s
}
function use(s,n,side,what,at,reverse=false){
 const p=s.people[n];p[side]=what
 const ops=compile(s,n,{do:'use',what,at,reverse}).ops
 assert.equal(ops.at(-1)?.op,'bench-use')
 enqueue(s,n,ops)
 for(let i=0;i<110&&(p.action||p.queue.length);i++)tick(s,1/60)
 return p.touch
}
for(const [n,side] of [['Leo','held'],['Nia','heldLeft']]){
 test(n+' seats and strikes a nail, retaining depth through reload',()=>{
   const s=setup(n,side)
   assert.match(use(s,n,side,'t92','t91'),/Seated/)
   assert.equal(s.people[n][side],null)
   assert.match(use(s,n,side,'t93','t92'),/Nail depth/)
   const depth=s.fasteners.t92.depthM
   assert.ok(depth>0)
   const copy=upgrade(JSON.parse(JSON.stringify(s)))
   assert.equal(copy.fasteners.t92.depthM,depth)
   assert.equal(copy.fasteners.t92.lastStrike,1)
 })
 test(n+' seats, drives and removes a screw',()=>{
   const s=setup(n,side)
   assert.match(use(s,n,side,'t94','t91'),/Seated/)
   assert.match(use(s,n,side,'t95','t94'),/Screw depth/)
   assert.equal(s.fasteners.t94.depthM,.001)
   use(s,n,side,'t95','t94',true)
   assert.ok(!s.fasteners.t94)
 })
}
test('actual pickup action feeds seat and hammer actions without injecting held state',()=>{
 const s=setup('Leo','held'),p=s.people.Leo
 for(const [tool,target] of [['t92','t91'],['t93','t92']]){
   const item=s.items[tool]
   item.x=p.x+.43;item.z=p.z+.1
   enqueue(s,'Leo',[{op:'take',target:tool}])
   tick(s,1);tick(s,1)
   assert.equal(p.held,tool,p.touch)
   const ops=compile(s,'Leo',{do:'use',what:tool,at:target}).ops
   enqueue(s,'Leo',ops)
   tick(s,1)
 }
 assert.ok(s.fasteners?.t92?.depthM>0,p.touch)
})
test('no remote placement or use after dropping the tool',()=>{
 const s=setup('Leo','held')
 s.items.t91.x+=5
 use(s,'Leo','held','t92','t91')
 assert.equal(s.fasteners,undefined)
 s.items.t91.x-=5
 enqueue(s,'Leo',compile(s,'Leo',{do:'use',what:'t92',at:'t91'}).ops)
 tick(s,.2);s.people.Leo.held=null;tick(s,.5)
 assert.equal(s.fasteners,undefined)
})
test('attached item cannot be picked up separately or overwritten by a second fastener',()=>{
 const s=setup('Leo','held')
 use(s,'Leo','held','t92','t91')
 enqueue(s,'Leo',[{op:'take',target:'t92'}]);tick(s,.5)
 assert.equal(s.people.Leo.held,null)
 use(s,'Leo','held','t94','t91')
 assert.deepEqual(Object.keys(s.fasteners),['t92'])
})
test('available driver can reverse using the existing use vocabulary',()=>{
 const s=setup('Leo','held')
 use(s,'Leo','held','t94','t91')
 use(s,'Leo','held','t95','t94')
 enqueue(s,'Leo',compile(s,'Leo',{do:'use',what:'reverse t95',at:'t94'}).ops)
 tick(s,1)
 assert.ok(!s.fasteners.t94)
})

for(const name of ['Leo','Nia'])for(const speed of [1,3,10]){
  test(name+' completes the bench-use motor fixture at speed '+speed,()=>{
    const {seen,s,p}=runHumanCase('bench-use',{name,speed})
    assert.ok(seen.has('bench-use'))
    assert.equal(s.fasteners?.t92?.woodId,'t91')
    assert.equal(p.held,null)
  })
}
