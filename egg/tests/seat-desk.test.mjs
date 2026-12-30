import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {loadRig} from './rig.mjs'
import {createMotion} from '../web/motion.js'
import {supportedHeight} from '../web/motion/posture.js'
import {Vector3} from '../web/vendor/three.module.min.js'

const frames=[1/60,1/30,.05,.1,.015,.021,.034,.041]
function world(name,at){
  const s=createWorld(),p=s.people[name]
  s.people.You.away=true
  for(const [who,q] of Object.entries(s.people))if(who!==name&&who!=='You')q.away=true
  Object.assign(p,at)
  return {s,p}
}
function feetCheck(p){
  for(const side of ['left','right']){
    const f=p.feet[side],dx=f.x-p.x,dz=f.z-p.z
    const forward=dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)
    const lateral=dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw)
    assert.ok(forward>=.33&&forward<=.53,side+' forward '+forward)
    assert.ok(Math.abs(lateral)<.25,side+' lateral '+lateral)
    assert.ok(Math.abs(f.y-p.y)<.005,side+' height '+(f.y-p.y))
  }
}
function sit(name,at,dt,actions){
  const {s,p}=world(name,at)
  const target=name==='Nia'?'nia computer':'computer'
  enqueue(s,name,actions||[{op:'station',target},{op:'sit',target}])
  let elapsed=0,index=0
  while((p.queue.length||p.action)&&elapsed<60){const d=dt??frames[index++%frames.length];tick(s,d);elapsed+=d}
  for(let i=0;i<10;i++)tick(s,dt??1/60)
  return {s,p,elapsed}
}
const recorded=[{x:1.35,z:.15,yaw:-1.31},{x:-1.82,z:-3.34,yaw:0}]

test('the recorded walk of the play test',()=>{
  for(const at of recorded)for(const dt of frames){
    const {p}=sit('Nia',at,dt)
    assert.equal(p.seated,'computer');feetCheck(p)
    assert.equal(p.gait.seatFixes,undefined)
  }
})

test('Leo and Nia sit from 40 spread starting places',()=>{
  const sat={Leo:0,Nia:0}
  for(const name of ['Leo','Nia'])for(let i=0;i<40;i++){
    const at={x:1.35+Math.sin(i)*2.2,z:.15+Math.cos(i*1.7)*2,yaw:i}
    const {p}=sit(name,at,[1/60,1/30,.05,.1,.25][i%5])
    if(p.touch.startsWith('Blocked by'))continue
    assert.equal(p.seated,'computer',name+' start '+i+': '+p.touch)
    feetCheck(p);assert.equal(p.gait.seatFixes,undefined);sat[name]++
  }
  assert.ok(sat.Leo>=25&&sat.Nia>=25,JSON.stringify(sat))
})

test('the seated pelvis stays on the seat in the real rig',async t=>{
  let smallest=Infinity
  for(const [name,i] of [['Nia',0],['Nia',15],['Nia',21],['Nia',58],['Leo',20],['Leo',54]]){
    const at={x:1.35+Math.sin(i)*2.2,z:.15+Math.cos(i*1.7)*2,yaw:i}
    const {s,p}=sit(name,at,[1/60,1/30,.05,.1,.25][i%5])
    const rig=await loadRig(name.toLowerCase()),motion=createMotion(rig)
    motion.update(p,{dt:1/60,name,s,t:0,alive:true});rig.root.updateMatrixWorld(true)
    const height=new Vector3().setFromMatrixPosition(rig.bones.pelvis.matrixWorld).y
    smallest=Math.min(smallest,height)
    assert.ok(height>.48&&height<.65,name+' start '+i+' pelvis '+height)
  }
  t.diagnostic('smallest seated pelvis height '+smallest.toFixed(3)+' m')
})

test('the hips never dip while sitting down',async()=>{
  for(const [name,i] of [['Leo',20],['Leo',30],['Leo',54],['Leo',57],['Nia',50]])for(const dt of [1/60,.05]){
    const at={x:1.35+Math.sin(i)*2.2,z:.15+Math.cos(i*1.7)*2,yaw:i},{s,p}=world(name,at),rig=await loadRig(name.toLowerCase()),motion=createMotion(rig)
    enqueue(s,name,[{op:'station',target:name==='Nia'?'nia computer':'computer'},{op:'sit',target:name==='Nia'?'nia computer':'computer'}])
    for(let n=0;n<1800&&(p.queue.length||p.action||p.sitProgress<1);n++){
      tick(s,dt);motion.update(p,{dt,name,s,t:s.time,alive:true});rig.root.updateMatrixWorld(true)
      if(p.sitProgress>0){const height=new Vector3().setFromMatrixPosition(rig.bones.pelvis.matrixWorld).y;assert.ok(height-p.y>.5,`${name} ${i} pelvis ${height-p.y}`)}
    }
    assert.equal(p.seated,'computer',name+' '+i)
  }
})

test('standing up again keeps the hips up and ends on both feet',async()=>{
  for(const i of [20,54]){
    const {s,p}=world('Leo',{x:1.35+Math.sin(i)*2.2,z:.15+Math.cos(i*1.7)*2,yaw:i}),rig=await loadRig('leo'),motion=createMotion(rig)
    const step=dt=>{tick(s,dt);motion.update(p,{dt,name:'Leo',s,t:s.time,alive:true});rig.root.updateMatrixWorld(true)}
    enqueue(s,'Leo',[{op:'station',target:'computer'},{op:'sit',target:'computer'}])
    for(let n=0;n<1800&&(p.queue.length||p.action||p.sitProgress<1);n++)step(.05)
    assert.equal(p.seated,'computer')
    for(let n=0;n<10;n++)step(.05)
    enqueue(s,'Leo',[{op:'stand'}])
    for(let n=0;n<300&&(p.seated||p.sitProgress);n++){
      step(.05)
      if(p.sitProgress>0){const height=new Vector3().setFromMatrixPosition(rig.bones.pelvis.matrixWorld).y;assert.ok(height-p.y>.5,`standing ${i} pelvis ${height-p.y}`)}
    }
    assert.equal(p.seated,null);assert.equal(p.sitProgress,0)
    for(let n=0;n<90;n++)step(.05)
    for(const f of Object.values(p.feet))assert.ok(Math.hypot(f.x-p.x,f.z-p.z)<.25&&Math.abs(f.y)<.005)
  }
})

test('reload while seated keeps both feet under the desk',()=>{
  const {s}=sit('Nia',recorded[0])
  const restored=upgrade(JSON.parse(JSON.stringify(s))),p=restored.people.Nia
  for(let i=0;i<60;i++)tick(restored,1/60)
  feetCheck(p);assert.equal(p.gait.seatFixes,undefined)
})

test('the reach guard repairs an unreachable bench foot once per sit',()=>{
  const {s,p}=world('Leo',{x:0,z:2.2,yaw:0})
  enqueue(s,'Leo',[{op:'sit',target:'bench'}])
  for(let i=0;i<600&&p.seated!=='bench';i++)tick(s,.05)
  assert.equal(p.seated,'bench')
  assert.equal(p.gait.seatFixes,undefined)
  p.gait.seatFeet.left.x=p.x+Math.sin(p.yaw)
  p.gait.seatFeet.left.z=p.z-Math.cos(p.yaw)
  const warns=[],prior=console.warn
  console.warn=(...args)=>warns.push(args)
  try{tick(s,1/60)}finally{console.warn=prior}
  const hip={x:p.x+Math.cos(p.yaw)*-.103,y:p.y+.91-p.crouch-p.motor.drop,z:p.z+Math.sin(p.yaw)*-.103}
  const f=p.feet.left,vertical=hip.y-f.y-.104
  assert.ok(Math.hypot(hip.x-f.x,hip.z-f.z)<=Math.sqrt(Math.max(0,.802**2-vertical**2)))
  assert.ok(p.gait.seatFixes>=1);assert.equal(warns.length,1)
})

test('supported height follows the seat for a seated body',()=>{
  assert.equal(supportedHeight({seated:'computer'},{seat:1,floor:0,y:.565},.1,.1),.565)
  assert.equal(supportedHeight({seated:null},{seat:1,floor:0,y:.565},.1,.1),.1)
})
