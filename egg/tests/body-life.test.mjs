// The body's own life: what physiology does without any decision.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {createFace} from '../web/face.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {movementRig} from './lab/movement-rig.mjs'

const dt=1/60
export async function stage(name,setup){
  const s=createWorld(),p=s.people[name],body=await movementRig(name)
  for(const [n,q] of Object.entries(s.people))if(n!==name)Object.assign(q,{away:true})
  for(const m of Object.values(s.minds))m.mood??={energy:70,fun:70,social:70,create:70}
  setup?.(s,p);snapPose(s,name)
  body.model.userData.fit={studio:true};body.shapes=[]
  const motion=createMotion(body,{defer:true}),face=createFace(body,{name}),info={dt,t:0,alive:true,name,s}
  const at=bone=>new Vector3().setFromMatrixPosition(body.bones[bone].matrixWorld)
  const frame=()=>{
    tick(s,dt);info.t=s.time
    motion.update(p,info);face.update(p,info);body.settle(p);motion.finish(p,info)
    body.root.updateMatrixWorld(true)
  }
  return {s,p,body,at,frame}
}

for(const name of ['Leo','Nia'])test(name+' walks between places without the trunk being thrown about',async()=>{
  for(const ops of [['kitchen','door'],['lamp','chest'],['piano','table'],['board','computer']]){
    const {s,p,at,frame}=await stage(name)
    enqueue(s,name,ops.map(target=>({op:'approach',target})))
    let last,was,worst=0,when=0
    for(let i=0;i<1200&&(p.action||p.queue.length);i++){
      frame()
      const q=at('pelvis'),v=last&&q.clone().sub(last)
      // The change of the step of one picture to the next, in metres.
      if(was&&v.distanceTo(was)>worst){worst=v.distanceTo(was);when=s.time}
      last=q;was=v
    }
    assert.ok(!p.action&&!p.queue.length,ops+' arrived')
    assert.ok(worst<.14,ops+' threw the pelvis '+(worst*1000).toFixed()+' mm in one picture at '+when.toFixed(2)+' s')
  }
})

// Longest time a measured value stays within `slack`, in seconds.
function longest(rows,slack){
  let hold=0,from=0
  for(let i=1;i<rows.length;i++){
    if(Math.abs(rows[i]-rows[from])>slack)from=i
    hold=Math.max(hold,i-from)
  }
  return hold*dt
}
for(const name of ['Leo','Nia'])for(const kind of ['stand','rest','seat'])test(name+' never freezes while awake: '+kind,async()=>{
  const {s,p,at,body,frame}=await stage(name)
  if(kind==='seat')enqueue(s,name,[{op:'approach',target:'bench'},{op:'sit',target:'bench'}])
  if(kind==='rest')s.minds[name].doing={kind:'rest',mine:true}
  for(let i=0;i<600;i++)frame()
  const parts=kind==='seat'?['head','upperarm_l','upperarm_r']:['head','pelvis','upperarm_l','upperarm_r','hand_l','hand_r'],rows={},feet=[]
  let jump=0,last
  for(let i=0;i<1500;i++){
    frame()
    for(const k of parts){const q=at(k);for(const a of 'xyz')(rows[k+a]??=[]).push(q[a])}
    const q=at('head');if(last)jump=Math.max(jump,q.distanceTo(last));last=q
    feet.push(at('foot_l').x,at('foot_l').z)
  }
  for(const k of parts){
    const still=Math.max(...[...kind==='seat'||k==='pelvis'?'xz':'xyz'].map(a=>longest(rows[k+a],.0004)))
    assert.ok(still<12,k+' stood still for '+still.toFixed(1)+' s')
  }
  assert.ok(jump<.006,'the head moves softly, '+jump)
  for(const a of [0,1]){
    const v=feet.filter((_,i)=>i%2===a),span=Math.max(...v)-Math.min(...v)
    assert.ok(span<.02,'the shoe stays where it stands, '+span)
  }
})

test('a held breath, a steady face and sleep keep the added life out',async()=>{
  const {createAlive}=await import('../web/motion/alive.js')
  const run=(p,info={})=>{const a=createAlive('leo');let q;for(let i=0;i<600;i++)q={...a(p,{alive:true,...info},dt,.5)};return Math.max(...Object.values(q).map(Math.abs))}
  assert.ok(run({})>.002)
  assert.ok(run({asleep:true})<1e-3&&run({face:{steady:true}})<1e-3&&run({action:{op:'scope'}})<1e-3&&run({motor:{steady:true}})<1e-3)
  assert.equal(run({face:{breath:false}}),0);assert.equal(run({},{alive:false}),0)
})

test('an idle resident turns to whoever speaks or walks by, lets go softly and never overrides a chosen pose',()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  s.people.You.away=true
  Object.assign(p,{x:-.5,z:2.2,yaw:0});Object.assign(q,{x:1.4,z:1.4})
  snapPose(s,'Leo');snapPose(s,'Nia')
  for(let i=0;i<30;i++)tick(s,dt)
  assert.ok(!p.joints?.headYaw)
  s.caption={id:3,who:'Nia',until:s.time+2};q.speaking=true
  let last=0,step=0,peak=0
  const go=n=>{for(let i=0;i<n;i++){tick(s,dt);const h=p.joints?.headYaw||0;step=Math.max(step,Math.abs(h-last));peak=Math.max(peak,h);last=h}}
  go(90);assert.ok(peak>20,'head turned '+peak)
  assert.ok(!p.action&&!p.gesture&&!p.queue.length)
  s.caption=null;q.speaking=false;go(20)
  assert.ok(last>1,'the head is still on its way back');go(160);assert.ok(!p.joints?.headYaw)
  assert.ok(step<4,'no jump, '+step)
  for(let i=0;i<60;i++){q.z-=.02;tick(s,dt)}
  assert.ok(p.joints?.headYaw>5,'looks after a passer-by')
  go(240);assert.ok(!p.joints?.headYaw,'and lets be')
  p.joints={headYaw:-12};s.caption={id:4,who:'Nia',until:s.time+2};q.speaking=true;tick(s,dt)
  assert.equal(p.joints.headYaw,-12)
})

test('an emote raises the arms at the speed of an arm',()=>{
  for(const [id,most] of [['stretch',2.6],['think',2.6],['bow',2],['facepalm',3]]){
    const s=createWorld(),p=s.people.Leo;for(const n of ['Nia','You'])s.people[n].away=true
    snapPose(s,'Leo');for(let i=0;i<30;i++)tick(s,dt)
    enqueue(s,'Leo',[{op:'emote',target:id}])
    let last={...p.hand},peak=0
    for(let i=0;i<260;i++){tick(s,dt);if(i>1)peak=Math.max(peak,Math.hypot(p.hand.x-last.x,p.hand.y-last.y,p.hand.z-last.z)/dt);last={...p.hand}}
    assert.ok(peak>.3&&peak<most,id+' '+peak.toFixed(2)+' m/s')
  }
})
