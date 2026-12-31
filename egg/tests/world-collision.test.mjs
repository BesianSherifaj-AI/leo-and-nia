import test from 'node:test'
import assert from 'node:assert/strict'
import {context,createWorld,enqueue,move,restingSurface,snapPose,tick} from '../web/engine.js'
import {god} from '../web/god.js'
import {solveHands} from '../web/hands.js'
import {roomSolids,roomStations,surfaces} from '../web/places.js'
import {stepFeet} from '../web/stride.js'

const dt=1/60
function rig(x=0,z=0,yaw=0){
  const s=createWorld(),p=s.people.Leo
  for(const [name,resident] of Object.entries(s.people))if(name!=='Leo')resident.away=true
  Object.assign(p,{x,z,yaw});snapPose(s,'Leo')
  return {s,p}
}
function run(s,action,limit=420){
  const p=s.people.Leo
  enqueue(s,'Leo',[action])
  for(let i=0;i<limit&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.ok(!p.action&&!p.queue.length,'motion did not finish: '+action.op)
  return s.minds.Leo.result
}
function prop(s,id,x,y,z,extra={}){
  s.items[id]={...s.items[id],x,y,z,vx:0,vy:0,vz:0,hidden:false,...extra}
  return s.items[id]
}

for(const [name,x,z,yaw] of [['table',3.45,2.05,0],['bench',-3,-.74,0],['piano',-4.2,.27,-Math.PI/2],
  ['shell',0,-5.85,0],['door frame',.94,6.5,Math.PI],['the locked door',0,6.5,Math.PI]]){
  test('a walking body stops at '+name,()=>{
    const {s,p}=rig(x,z,yaw)
    if(name==='the locked door')s.locked=true
    const result=run(s,{op:'walk',amount:1.5})
    assert.equal(result.ok,false);assert.equal(result.blocker,name)
    assert.match(result.result,/Blocked by /)
    assert.ok(Math.hypot(p.x-x,p.z-z)<1.5)
  })
}

test('a palm cannot reach through the shell or locked door',()=>{
  for(const [x,z,yaw,goal,name] of [
    [0,-6.33,0,{x:.2,y:1.34,z:-7.1},'shell'],
    [0,6.52,Math.PI,{x:-.2,y:1.34,z:7.19},'the locked door']
  ]){
    const {s,p}=rig(x,z,yaw);s.locked=true
    p.goals={right:goal}
    for(let i=0;i<90;i++)solveHands(s,'Leo',dt)
    assert.equal(p.motor.right.blocked,name)
    assert.ok(Math.abs(p.hand.z)<Math.abs(goal.z)-.15)
  }
})

test('a loose ball passes through the open doorway and rebounds from the frame or closed door',()=>{
  for(const [x,locked,clear] of [[0,false,true],[1.11,false,false],[0,true,false]]){
    const {s}=rig();s.locked=locked;s.open=true
    const ball=prop(s,'ball',x,.12,6.29,{vz:2.2})
    for(let i=0;i<60;i++)tick(s,dt)
    if(clear)assert.ok(ball.z>7.1)
    else assert.ok(ball.z<6.7&&ball.vz<0)
  }
})

test('a leg aiming past the shell or through the table keeps its last clear position',()=>{
  for(const [x,z,name] of [[0,-6.42,'shell'],[3.45,1.85,'table']]){
    const {s,p}=rig(x,z)
    p.goals={rightFoot:{x:x+.13,y:.29,z:z-.64}}
    for(let i=0;i<50;i++)stepFeet(s,'Leo',dt)
    assert.equal(p.motor.right.legBlock,name)
    assert.ok(p.feet.right.z>p.goals.rightFoot.z+.2)
  }
})

test('a walking swing does not carry the shoe into the table',()=>{
  const {s,p}=rig(3.45,2.2)
  let contacts=0
  for(let i=0;i<90;i++){
    p.z=Math.max(1.81,p.z-.04);s.time+=dt;stepFeet(s,'Leo',dt)
    for(const side of ['left','right'])if(p.motor[side].legBlock==='table'){
      assert.ok(p.feet[side].z>surfaces.table.z+surfaces.table.rz+.12)
      contacts++
    }
  }
  assert.ok(contacts>0)
})

test('lean reports the fixture that limited the trunk and withdraws the blocked request',()=>{
  const {s,p}=rig(0,-6.42)
  const result=run(s,{op:'lean',amount:.7})
  assert.equal(result.ok,false);assert.equal(result.blocker,'shell')
  assert.equal(result.result,'Blocked by shell');assert.equal(p.posture,undefined)
})

test('walking contact moves both ball and cube with mass-dependent resistance and floor friction',()=>{
  const speeds=[]
  for(const [id,half] of [['ball',.12],['cube',.26]]){
    const {s}=rig(),b=prop(s,id,0,half,-(.23+half)),start=b.z
    assert.equal(move(s,'Leo',0,-.10),true)
    assert.ok(b.z<start-.05);speeds.push(Math.abs(b.vz))
    const pushed=b.z
    for(let i=0;i<380;i++)tick(s,dt)
    assert.ok(b.z<pushed);assert.ok(Math.abs(b.vz)<.002)
  }
  assert.ok(speeds[0]>speeds[1])
})

test('a heavy loose thing holds its position and reports its ID',()=>{
  const {s,p}=rig(),b=prop(s,'block',0,.15,-.39,{massKg:30})
  assert.equal(move(s,'Leo',0,-.17),false)
  assert.equal(p.z,0);assert.equal(b.z,-.39)
  assert.equal(p.touch,'Blocked by block')
})

test('a requested hand push reports motion only after contact and stops at excessive mass',()=>{
  for(const massKg of [.38,30]){
    const {s}=rig(),b=prop(s,'ball',0,.12,-.55,{massKg})
    const result=run(s,{op:'push',target:'ball'})
    if(massKg<1){assert.equal(result.ok,true);assert.match(result.result,/^Pushed ball [\d.]+ cm\.$/);assert.ok(b.z<-.56)}
    else{assert.equal(result.ok,false);assert.equal(result.blocker,'ball');assert.equal(b.z,-.55)}
  }
})

test('a body falling onto the piano lands on the lid',()=>{
  const {s,p}=rig(-5.62,.9)
  Object.assign(p,{y:1.8,air:true,vy:-1})
  for(let i=0;i<90;i++)tick(s,dt)
  assert.equal(p.y,1.273);assert.equal(p.vy,0)
})

test('walking reports what it actually displaced and will not push it through another item',()=>{
  const {s}=rig(),ball=prop(s,'ball',0,.12,-.37),block=prop(s,'block',0,.15,-.85,{massKg:30})
  const result=run(s,{op:'walk',amount:1})
  assert.equal(result.ok,false);assert.equal(result.blocker,'block')
  assert.ok(result.pushed.ball>0)
  assert.match(result.result,/Moved ball [\d.]+ cm by walking into it\./)
  assert.ok(block.z<ball.z-.269)
  const facts=context(s,'Leo','Leo')
  assert.equal(facts.practice.at(-1),result)
  assert.equal(facts.self.touch,result.result)
})

test('go cannot succeed at a coordinate inside the table',()=>{
  const {s,p}=rig(3.45,2.1),t=surfaces.table
  const result=run(s,{op:'go',to:{x:t.x,z:t.z},near:.02},900)
  assert.equal(result.ok,false);assert.equal(result.blocker,'table')
  assert.ok(Math.abs(p.z-t.z)>=t.rz+.26||Math.abs(p.x-t.x)>=t.rx+.26)
})

test('walking out of an old overlap only succeeds once the body is clear',()=>{
  const {s,p}=rig(),k=roomSolids(s).kitchen
  Object.assign(p,{x:k.x,z:k.z-.1});snapPose(s,'Leo')
  const short=run(s,{op:'walk',amount:.1})
  assert.equal(short.ok,false);assert.equal(short.blocker,'kitchen');assert.ok(p.z<k.z-.1)
  const clear=run(s,{op:'walk',amount:.6})
  assert.equal(clear.ok,true);assert.ok(p.z<k.z-k.rz-.24)
})

test('host placement refuses an occupied table without dropping the held object',()=>{
  const {s,p}=rig(),t=surfaces.table,host=god(s,{})
  prop(s,'block',t.x,t.top+.15,t.z)
  p.held='apple';snapPose(s,'Leo')
  assert.throws(()=>host.item('apple',{x:t.x,y:t.top,z:t.z,support:true}),/Blocked by block/)
  assert.equal(p.held,'apple')
})

test('resident placement reports a full support instead of releasing inside the obstruction',()=>{
  const t=surfaces.table,{s,p}=rig(t.x,t.z+t.rz+.30)
  prop(s,'block',t.x,t.top+.15,t.z,{half:[t.rx,.15,t.rz]})
  p.held='apple';snapPose(s,'Leo')
  const result=run(s,{op:'place',target:'table'})
  assert.equal(result.ok,false);assert.equal(result.blocker,'block');assert.equal(p.held,'apple')
})

test('a loose item lands on another item and maintains its measured support',()=>{
  const {s}=rig(),t=surfaces.table
  prop(s,'block',t.x,t.top+.15,t.z)
  const ball=prop(s,'ball',t.x,t.top+.70,t.z)
  for(let i=0;i<90;i++)tick(s,dt)
  const y=ball.y
  assert.ok(Math.abs(y-t.top-.30-.12)<1e-6)
  assert.equal(restingSurface(s,'ball'),'block')
  for(let i=0;i<90;i++)tick(s,dt)
  assert.equal(ball.y,y);assert.equal(ball.vy,0)
})

test('an incoming ball cannot shove a grounded block through the table',()=>{
  const {s}=rig(),t=surfaces.table,edge=t.z+t.rz+.15
  const block=prop(s,'block',t.x,.15,edge)
  const ball=prop(s,'ball',t.x,.12,edge+.41,{vz:-2})
  let separated=false
  for(let i=0;i<90;i++){
    tick(s,dt)
    assert.ok(block.z>=edge-1e-6,'the block penetrated the table')
    if(ball.vz>0)separated=true
  }
  assert.ok(separated)
})

test('drop reports confirmed support after the item settles',()=>{
  const {s,p}=rig();p.held='apple';snapPose(s,'Leo')
  const result=run(s,{op:'drop'})
  assert.equal(result.ok,true);assert.equal(result.support,'floor')
  assert.match(result.result,/Released apple from right hand\. Settled on floor\./)
  assert.ok(Math.abs(s.items.apple.y-.042)<1e-6)
})

test('sit and lie report loose things in the transfer space',()=>{
  const sit=rig(-3,-.835,Math.PI)
  prop(sit.s,'block',-3,.65,-1.33,{half:[1,.15,.18]})
  assert.equal(run(sit.s,{op:'sit',target:'bench'}).blocker,'block')
  assert.ok(!sit.p.seated)
  const desk=rig(),[chair]=roomStations(desk.s).computer
  Object.assign(desk.p,chair);snapPose(desk.s,'Leo')
  prop(desk.s,'block',chair.x,.15,chair.z)
  assert.equal(run(desk.s,{op:'sit',target:'computer'}).blocker,'block')
  assert.ok(!desk.p.seated)
  const lie=rig();Object.assign(lie.p,{ground:true,crouch:.62})
  prop(lie.s,'block',0,.15,-.66)
  assert.equal(run(lie.s,{op:'lie'}).blocker,'block')
  assert.ok(!lie.p.recline)
  const table=rig(3.45,1.86);Object.assign(table.p,{ground:true,crouch:.62})
  assert.equal(run(table.s,{op:'lie'}).blocker,'table')
  assert.ok(!table.p.recline)
})

test('standing from the bench steps beside a prop across the foot space',()=>{
  const {s,p}=rig(-3,-.835,Math.PI)
  assert.equal(run(s,{op:'sit',target:'bench'}).ok,true)
  const b=prop(s,'block',p.seatAnchor.x,.15,p.seatAnchor.z),at={x:b.x,z:b.z}
  assert.equal(run(s,{op:'stand'}).ok,true)
  assert.ok(!p.seated&&!p.sitProgress)
  assert.ok(Math.abs(p.x-at.x)>.3);assert.ok(Math.hypot(b.x-at.x,b.z-at.z)<1e-6)
})

test('standing from the bench reports a prop across the whole foot space',()=>{
  const {s,p}=rig(-3,-.835,Math.PI)
  assert.equal(run(s,{op:'sit',target:'bench'}).ok,true)
  prop(s,'block',p.seatAnchor.x,.15,p.seatAnchor.z,{half:[1.2,.15,.18]})
  assert.equal(run(s,{op:'stand'}).blocker,'block')
  assert.equal(p.seated,'bench')
})
