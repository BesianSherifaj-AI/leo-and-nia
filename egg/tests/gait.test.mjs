import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,snapPose,enqueue,halt} from '../web/engine.js'
import {stepFeet} from '../web/stride.js'
import {loadRig} from './rig.mjs'
import {createMotion} from '../web/motion.js'
import {createSoft} from '../web/soft.js'
import {Group,Vector3} from '../web/vendor/three.module.min.js'
import {stations} from '../web/places.js'
import {playingFingers,layouts,pianoReady,placement,worldPoint} from '../web/fingering.js'
import {fittedSurface,loadFitted,poseFitted} from './fitted-scene.mjs'
import {playHands} from '../web/motion/keys.js'
import {keyPosition} from '../web/deskkeys.js'
import {compile} from '../web/strokes.js'
import {surface} from '../web/board.js'
import {fitWritingTool} from '../web/motion/props.js'

const dt=1/60
function scene(name='Leo',at={x:0,z:2.2,yaw:0}){
  const s=createWorld(),p=s.people[name]
  if(typeof at==='function')at=at(s)
  for(const [who,other] of Object.entries(s.people))if(who!==name)other.away=true
  Object.assign(p,at);snapPose(s,name)
  return {s,p}
}
for(const name of ['Leo','Nia']){
  test(name+' heel and toe contacts, sagittal swing and shared breath',async t=>{
    const {s,p}=scene(name),b=await loadRig(name.toLowerCase()),motion=createMotion(b),soft=createSoft(b)
    const at=k=>new Vector3().setFromMatrixPosition(b.bones[k].matrixWorld)
    let slide=0,peak=0,low=180,high=-180,heel=false,toe=false,planted={},steps=0,prior,maxRate=0
    s.practiceRoom=true
    const info={name,s,dt,t:0,alive:true}
    for(let i=0;i<210;i++){
      p.z-=1.35*dt;stepFeet(s,name,dt)
      info.t+=dt;motion.update(p,info);soft.update(dt,p,info)
      b.root.updateMatrixWorld(true)
      if(i<42)continue
      const q=b.bones.calf_r.quaternion
      if(prior)maxRate=Math.max(maxRate,q.angleTo(prior)*180/Math.PI)
      prior=q.clone()
      const hip=at('thigh_r'),knee=at('calf_r'),foot=at('foot_r')
      const flex=Math.atan2(hip.z-knee.z,hip.y-knee.y)*180/Math.PI
      low=Math.min(low,flex);high=Math.max(high,flex)
      peak=Math.max(peak,hip.sub(knee).angleTo(knee.clone().sub(foot))*180/Math.PI)
      for(const [side,k] of [['left','_l'],['right','_r']]){
        const shoe=p.feet[side]
        if(!shoe.support){delete planted[side];continue}
        heel||=shoe.roll>.09;toe||=shoe.roll<-.16
        const v=new Vector3().fromArray(b.marks['sole'+k]).applyMatrix4(b.bones['foot'+k].matrixWorld)
        if(!planted[side])steps++
        const ref=planted[side]??=v
        slide=Math.max(slide,Math.hypot(ref.x-v.x,ref.z-v.z))
      }
    }
    assert.ok(heel&&toe&&steps>=5&&steps<=7)
    assert.ok(slide<.005&&peak>56&&peak<66)
    assert.ok(low< -6&&high>27)
    assert.ok(maxRate<6,'knee rotation '+maxRate+' degrees/frame')
    const volume=info.breathVolume
    assert.ok(Number.isFinite(volume))
    p.face={breath:false};motion.update(p,info);assert.equal(info.breathVolume,volume)
    t.diagnostic('1.35 m/s, slide '+(slide*1000).toFixed(3)+' mm, peak knee '+peak.toFixed(1)+'°, thigh '+low.toFixed(1)+' to '+high.toFixed(1)+'°')
  })
  for(const kind of ['computer','piano'])test(name+' finger pads reach actual '+kind+' keys and release',async t=>{
    const {s,p}=scene(name,kind==='piano'?pianoReady:stations[kind][0]),b=await loadRig(name.toLowerCase()),motion=createMotion(b)
    const desk=kind==='computer'
    enqueue(s,name,[desk?{op:'type',text:'asdf jkl;zxcv',seconds:3}:
      {op:'perform',notes:[[0,55,.24],[.81,66,.34],[1.15,60,.21],[1.46,67,.24]]}])
    const fingers=new Set()
    let worst=0,count=0
    for(let i=0;i<200;i++){
      tick(s,dt);motion.update(p,{dt,name,s});b.root.updateMatrixWorld(true)
      for(const [side,k] of [['left','_l'],['right','_r']]){
        for(const [digit,goal] of Object.entries(p.motor[side].pads||{})){
          if(goal.weight<.985)continue
          const tip=b.bones[digit+'_03'+k]
          // Bind-space estimate, not a mesh collision or an authored pad mark.
          const pad=new Vector3(0,tip.position.length()*.73,0).applyMatrix4(tip.matrixWorld)
          if(desk){
            const key=keyPosition(p.action.lastKey.key)
            assert.ok(Math.abs(key.z-goal.z)<1e-6&&goal.y<key.y)
          }else{
            const note=playingFingers(s,name).find(q=>q.hand===side&&q.down>.98&&['thumb','index','middle','ring','pinky'][q.finger-1]===digit)
            assert.ok(note&&note.key===note.midi-20&&Object.keys(layouts.piano.notes).length===88)
            assert.ok(pad.distanceTo(note.point)<.004, name+' '+note.midi+' '+pad.distanceTo(note.point))
          }
          worst=Math.max(worst,pad.distanceTo(goal));count++;fingers.add(side+digit)
        }
      }
    }
    assert.ok(count>=15&&fingers.size>=2&&worst<.004)
    assert.ok(!p.motor.left.pads&&!p.motor.right.pads)
    t.diagnostic(count+' near-full presses, peak estimated pad error '+(worst*1000).toFixed(2)+' mm')
  })
}
test('a chosen turn leads with the eyes, cleans up on interruption and respects an existing pose',()=>{
  const {s,p}=scene()
  enqueue(s,'Leo',[{op:'turn',amount:90}]);tick(s,.045)
  assert.ok(p.joints.eyeYaw>0&&!p.joints.headYaw&&p.yaw===0)
  halt(s,'Leo');assert.deepEqual(p.joints,{})
  p.joints.eyeYaw=-10
  enqueue(s,'Leo',[{op:'turn',amount:50}]);tick(s,1)
  assert.equal(p.joints.eyeYaw,-10)
})
test('floor recline is explicit, stays down across a save and gets up on request',()=>{
  const {s,p}=scene()
  enqueue(s,'Leo',[{op:'sitdown'},{op:'lie'}])
  tick(s,1);tick(s,1);tick(s,.5)
  assert.equal(p.recline,1);assert.ok(p.ground&&!p.asleep&&!p.action)
  const restored=JSON.parse(JSON.stringify(s)),q=restored.people.Leo
  tick(restored,1);assert.equal(q.recline,1)
  enqueue(restored,'Leo',[{op:'getup'}]);tick(restored,1);tick(restored,1)
  assert.ok(!q.ground&&!q.recline&&!q.crouch&&!q.action)
})
test('catch requires a choice and a reachable interception',()=>{
  for(const [x,chosen] of [[.16,true],[.16,false],[1.25,true]]){
    const {s,p}=scene()
    Object.assign(s.items.ball,{x,y:1.48,z:.42,vz:3.7,vy:1.05,vx:0})
    if(chosen)enqueue(s,'Leo',[{op:'catch',target:'ball',amount:1}])
    tick(s,1);tick(s,.1)
    assert.equal(p.held,chosen&&x<1?'ball':null)
  }
})
test('ordinary text-free typing cannot fabricate a key',()=>{
  const {s,p}=scene('Leo',stations.computer[0])
  enqueue(s,'Leo',[{op:'type',seconds:2}]);tick(s,.8)
  assert.deepEqual(p.motor.left.pads,{})
  assert.deepEqual(p.motor.right.pads,{})
})
test('opposite hand and foot anchor to each rung through a climb',()=>{
  const {s,p}=scene()
  p.action={op:'climb',up:true}
  let prior={},observed=0
  for(let i=0;i<48;i++){
    p.y+=1.6*dt;stepFeet(s,'Leo',dt)
    for(const side of ['left','right']){
      const f=p.feet[side],palm=side==='left'?p.hand:p.left
      if(!f.support){delete prior[side];continue}
      if(prior[side]){
        assert.ok(Math.abs(prior[side].foot-f.y)<1e-8)
        assert.ok(Math.abs(prior[side].palm-palm.y)<1e-8)
        observed++
      }
      prior[side]={foot:f.y,palm:palm.y}
    }
  }
  assert.ok(observed>30)
})
test('steering and braking follow actual vehicle motion only while seated',()=>{
  const {s,p}=scene(),vehicle={id:'seat',v:3,steer:.8}
  s.things.push(vehicle);p.ride=vehicle.id;p.crouch=.45;stepFeet(s,'Leo',0)
  stepFeet(s,'Leo',dt);vehicle.v=2.7;stepFeet(s,'Leo',dt)
  const bank=p.motor.cycle.bank,lean=p.motor.lean
  assert.ok(bank<0&&lean>.1)
  stepFeet(s,'Leo',0)
  assert.equal(p.motor.cycle.bank,bank)
  assert.equal(p.motor.lean,lean)
  delete p.ride;stepFeet(s,'Leo',dt)
  assert.equal(p.gait.corner,undefined)
})
test('band hands follow real fret, pluck and mallet roles, with no studio gestures',()=>{
  const {s,p}=scene()
  s.instruments={guitar:{by:'Leo'}}
  s.tune={id:1,at:0,by:'Leo',notes:[[.4,54,.25,.6,'guitar']]}
  for(let i=0;i<30;i++){s.time+=dt;playHands(s,'Leo',dt)}
  for(const q of playingFingers(s,'Leo')){
    const h=p.motor[q.hand],digit=['thumb','index','middle','ring','pinky'][q.finger-1]
    assert.equal(h.pads[digit].x,q.point.x)
  }
  s.tune={id:2,at:0,by:'Leo',notes:[[.8,72,.16,.6,'marimba']]}
  for(let i=0;i<19;i++){s.time+=dt;playHands(s,'Leo',dt)}
  assert.ok(p.motor.right.stick&&p.motor.right.fingers.middle>.6)
  s.tune.studio=true;playHands(s,'Leo',dt)
  assert.equal(p.motor.right.keyed,undefined)
})

test('a desk seat faces its keyboard, independent of the bench orientation',()=>{
  const {s,p}=scene('Nia',stations.computer[0])
  p.seatAnchor={x:p.x-.417,y:0,z:p.z,yaw:p.yaw,desk:true};p.crouch=.345;p.sitProgress=1
  stepFeet(s,'Nia',dt)
  for(const foot of Object.values(p.feet)){
    assert.ok(Math.abs(foot.yaw-p.yaw)<.1&&foot.x<p.x-.4)
    assert.ok(foot.support&&foot.y===0)
  }
  assert.ok(p.feet.left.z>p.feet.right.z)
})

for(const name of ['Leo','Nia'])test(name+' marker follows the ink, fingers close around the shaft',async()=>{
  const {s,p}=scene(name,{z:-3.39,x:-.45,yaw:0,held:'pen'})
  const rig=await loadRig(name.toLowerCase()),motion=createMotion(rig)
  enqueue(s,name,[{op:'draw',target:'board',points:[[.44,.67],[.49,.49],[.57,.63],[.75,.49]]}])
  let checks=0
  for(let i=0;i<150;i++){
    const count=s.lines.length
    tick(s,dt)
    motion.update(p,{dt,name,s});rig.root.updateMatrixWorld(true)
    if(count===s.lines.length)continue
    const pen=s.items.pen,[,,u,v]=s.lines.at(-1)
    assert.ok(Math.hypot(pen.x-4*(u-.5),pen.y-2.65+2*v,pen.z+4.1)<.001)
    assert.ok(Math.hypot(p.hand.x-pen.x,p.hand.y-pen.y,p.hand.z-pen.z)<1e-6)
    for(const digit of ['thumb','index','middle']){
      const tip=rig.bones[digit+'_03_r']
      const pad=new Vector3(0,tip.position.length()*.73,0).applyMatrix4(tip.matrixWorld)
      const nib=p.motor.right.nib
      const error=pad.distanceTo(nib.pads[digit])
      assert.ok(error<.005,digit+' grip error '+error)
      assert.ok(Math.abs(nib.tip.z+4.25)<.001&&nib.length===.12&&nib.radius===.008)
      const along=pad.sub(nib.tip).dot(nib.axis)
      assert.ok(along>.03&&along<(digit==='thumb'?.09:.065))
    }
    checks++
  }
  assert.ok(checks>=12&&!p.motor.right.writing)
})

test('a seated operator tracks actual app inputs and releases the mouse at rest',()=>{
  const {s,p}=scene('Nia',stations.computer[0])
  enqueue(s,'Nia',[{op:'sit',target:'computer'}])
  tick(s,.9)
  s.desk={by:'Nia',at:s.time,app:'games',doc:{}}
  s.monitor={mouse:{x:20,y:14}}
  tick(s,dt)
  assert.ok(!p.motor.instrument)
  s.monitor.mouse.x+=14
  tick(s,.36)
  assert.ok(p.motor.right.pads.index&&Math.abs(p.hand.z+1.392)<.001)
  s.monitor.key={until:s.time+.2,name:'j'}
  tick(s,.15)
  assert.equal(p.motor.right.pads.index.z,keyPosition('j').z)
  tick(s,.68)
  assert.ok(!p.motor.instrument&&!p.motor.right.keyed)
  s.desk.by='Leo';s.monitor.mouse.down=true
  tick(s,.1)
  assert.ok(!p.motor.instrument)
})

test('legacy perform reaches key 1 through 88 on the instrument map',()=>{
  const {s,p}=scene('Leo',pianoReady)
  const notes=Array.from({length:88},(_,i)=>[.42+i*.32,21+i,.1])
  enqueue(s,'Leo',[{op:'perform',notes}])
  tick(s,.02)
  for(const [at,midi] of notes){
    s.time=s.tune.at+at+.01
    playHands(s,'Leo',dt)
    const [q]=playingFingers(s,'Leo')
    assert.equal(q.key,midi-20)
    const h=p.motor[q.hand],pad=h.pads[['thumb','index','middle','ring','pinky'][q.finger-1]]
    assert.deepEqual(pad,{...q.point,weight:1})
  }
})

test('approaching a person keeps the last free waypoint around a table',()=>{
  const {s,p}=scene('Leo',{x:1.65,z:3.1,yaw:-Math.PI/2}),q=s.people.Nia
  Object.assign(q,{x:.163,z:3.037,away:false});snapPose(s,'Nia')
  enqueue(s,'Leo',[{op:'go',to:'Nia',near:1.05}])
  for(let i=0;i<240;i++){
    tick(s,dt)
    assert.ok(Math.abs(p.x-.9)>=.64||Math.abs(p.z-3.1)>=.64)
    if(!p.action)break
  }
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<=1.06)
  assert.equal(p.touch,'Arrived at Nia')
})

test('a conversation needs a real speaker, yields to a chosen gaze and never adds a gesture',()=>{
  const {s,p}=scene('Leo',{x:-.5,z:2.2,yaw:1.12})
  Object.assign(s.people.Nia,{x:.5,z:2.2,away:false})
  s.minds.Leo.doing={kind:'talk',mine:true,with:'Nia',voiceId:7}
  s.caption={id:7,who:'Leo',until:1.7}
  tick(s,.1)
  assert.equal(p.gait.tracking,undefined)
  p.speaking=true;tick(s,.32)
  assert.ok(p.gait.tracking.turn>0&&p.joints.headYaw>0&&p.joints.eyeYaw>0)
  assert.ok(!p.gesture)
  p.joints.headYaw=-13;tick(s,dt)
  assert.equal(p.gait.tracking,undefined)
  assert.equal(p.joints.headYaw,-13)
  assert.equal(p.joints.eyeYaw,undefined)
})

for(const name of ['Leo','Nia']){
  test(name+' plays a two-hand chord on the first beat and lifts the pedal',async t=>{
    const {s,p}=scene(name,pianoReady),b=await loadFitted(name),motion=createMotion(b)
    const notes=[48,55,60,64,67].map(m=>[0,m,.32,.6,'piano','1',{hand:m<60?'left':'right',pedal:.22}])
    s.tune={at:.45,id:12,by:name,players:[name],notes,length:1.5}
    const arm=b.meshes.find(m=>m.name==='Near_Arms'),at=placement(s,'piano'),c=Math.cos(at[3]),sn=Math.sin(at[3])
    const tips=new Map(),v=new Vector3()
    const across=v=>v.x*c-v.z*sn,depth=v=>v.x*sn+v.z*c
    let first,down=false,up=false,keyGap=0,pedalGap=0
    for(let i=0;i<66;i++){
      tick(s,dt);poseFitted(b,motion,p,{s,name,dt,t:s.time,alive:true})
      const elapsed=s.time-s.tune.at
      const taps=playingFingers(s,name).filter(q=>q.down===1)
      if(taps.length===5){
        first??=elapsed
        for(const q of taps){
          const digit=['thumb','index','middle','ring','pinky'][q.finger-1]
          const suffix=q.hand==='left'?'_l':'_r',bone=digit+'_03'+suffix
          if(!tips.has(bone)){
            const ids=fittedSurface(b,arm,bone,digit+'Tip'+suffix,.012)
            assert.ok(ids.length,bone)
            tips.set(bone,ids)
          }
          const [key]=layouts.piano.notes[q.midi],column=layouts.piano.step*(key.black?.56:.958)/2
          const front=.112,back=front+(key.black?.094:.15)
          let gap=Infinity
          for(const id of tips.get(bone)){
            arm.getVertexPosition(id,v).applyMatrix4(arm.matrixWorld)
            const z=depth(v)-depth({x:at[0],z:at[2]})
            const y=q.point.y-.063*(z-key.at[2])
            gap=Math.min(gap,Math.hypot(v.y-y,Math.max(0,Math.abs(across(v)-across(q.point))-column),
              Math.max(0,front-z,z-back)))
          }
          keyGap=Math.max(keyGap,gap)
        }
      }
      if(elapsed>=.32){
        const pressed=elapsed<.54,goal=worldPoint([.076,pressed?.069:.078,.113],placement(s,'piano'))
        const pad=new Vector3().fromArray(b.marks.ball_r).applyMatrix4(b.bones.ball_r.matrixWorld)
        pedalGap=Math.max(pedalGap,pad.distanceTo(goal))
        if(pressed)down=true
        else if(down)up=true
      }
    }
    b.dispose()
    assert.ok(first>=0&&first<.04&&down&&up)
    t.diagnostic('key surface '+(keyGap*1000).toFixed(2)+' mm, pedal '+(pedalGap*1000).toFixed(2)+' mm')
    assert.ok(pedalGap<=.001,'pedal pad error '+pedalGap)
    assert.ok(keyGap<=.005,'fitted fingertip to key surface '+keyGap)
  })

  for(const hand of ['left','right'])test(name+' reaches and picks up the tray pen with the '+hand+' hand',async()=>{
    const s=createWorld(),p=s.people[name],slot=hand==='right'?'held':'heldLeft',pen=s.items.pen
    const b=await loadRig(name.toLowerCase()),motion=createMotion(b),k=hand==='right'?'_r':'_l'
    const palm=b.marks['palm'+k]||b.rest['middle_01'+k].p.clone().multiplyScalar(.5).toArray()
    assert.equal(p[slot],null)
    enqueue(s,name,[{op:'approach',target:'pen'},{op:'take',target:'pen',hand}])
    let contact
    for(let i=0;i<1200&&(p.action||p.queue.length);i++){
      tick(s,dt);motion.update(p,{s,name,dt});b.root.updateMatrixWorld(true)
      if(p.action?.op==='take'&&p.action.contactAt!=null&&!p[slot]){
        contact=new Vector3().fromArray(palm).applyMatrix4(b.bones['hand'+k].matrixWorld).distanceTo(pen)
      }
    }
    const r=s.minds[name].result
    assert.equal(r?.op,'take',r?.result)
    assert.equal(r.ok,true,r.result)
    assert.equal(p[slot],'pen')
    assert.ok(contact<=.015,`palm stopped ${contact*100} cm from the pen before ownership changed`)
  })

  for(const hand of ['left','right'])test(name+' makes room before reaching for a floor pen with the '+hand+' hand',t=>{
    const {s,p}=scene(name,{x:1,z:2.04,yaw:0}),pen=s.items.pen,slot=hand==='right'?'held':'heldLeft'
    const point=hand==='right'?'hand':'left'
    Object.assign(pen,{x:1,y:.008,z:2})
    enqueue(s,name,[{op:'take',target:'pen',hand}])
    let gap,firstReach,firstStep,contact,travel=0,crouchMoving=0,reaches=0
    for(let i=0;i<240&&(p.action||p.queue.length);i++){
      const before=Math.hypot(p[point].x-pen.x,p[point].y-pen.y,p[point].z-pen.z),held=p[slot]
      const {x,z}=p,priorReach=p.action?.reachAt
      tick(s,dt)
      const step=Math.hypot(p.x-x,p.z-z)
      if(step>1e-6){firstStep??=s.time;travel+=step;crouchMoving=Math.max(crouchMoving,p.crouch)}
      if(p.action?.reachAt!=null&&priorReach==null){firstReach??=s.time;reaches++}
      if(p.action?.contactAt!=null)contact??=s.time
      if(!held&&p[slot]==='pen')gap=before
      if(!p[slot])assert.deepEqual([pen.x,pen.y,pen.z],[1,.008,2])
    }
    t.diagnostic(`${travel.toFixed(3)} m moved, first step ${firstStep?.toFixed(2)} s, first reach ${firstReach?.toFixed(2)} s, first contact check ${contact?.toFixed(2)} s, total ${s.time.toFixed(2)} s, ${reaches} reach(es), moving crouch ${crouchMoving.toFixed(2)} m`)
    const r=s.minds[name].result
    assert.equal(r?.op,'take',r?.result)
    assert.equal(r.ok,true,r.result)
    assert.equal(p[slot],'pen')
    assert.ok(gap<=.015,`gripped across ${gap*100} cm`)
    assert.ok(firstStep<firstReach,'the resident made room before the first reach')
    assert.equal(reaches,1)
    assert.ok(crouchMoving<.1,'the resident made room upright')
  })

  test(name+' picks up a floor pen when a resident blocks the straight step back',()=>{
    const {s,p}=scene(name,{x:1,z:2.04,yaw:0}),other=name==='Leo'?'Nia':'Leo',peer=s.people[other]
    Object.assign(peer,{x:1,z:2.625,away:false});snapPose(s,other)
    Object.assign(s.items.pen,{x:1,y:.008,z:2})
    enqueue(s,name,[{op:'take',target:'pen'}])
    for(let i=0;i<240&&(p.action||p.queue.length);i++)tick(s,dt)
    const r=s.minds[name].result
    assert.equal(r?.ok,true,r?.result)
    assert.equal(p.held,'pen')
    assert.deepEqual([peer.x,peer.z],[1,2.625])
    assert.ok(Math.abs(p.x-1)>.1,'the resident stepped to the side')
  })

  test(name+' pencil starts at the traced point and three pads surround its barrel',async()=>{
    const {s,p}=scene(name,{x:3.35,z:1.84,yaw:0,held:'pen'})
    const rig=await loadRig(name.toLowerCase()),motion=createMotion(rig),tool=new Group()
    enqueue(s,name,compile([{d:'M60 53 Q65 43 70 53 L74 46 Q80 57 87 48',tool:'pencil',width:2,color:'navy'}],{by:name,place:'table'}))
    let samples=0
    for(let i=0;i<80;i++){
      tick(s,dt)
      const line=s.lines.at(-1)?.[7],nib=p.motor.right.nib
      if(!line?.trace||!nib)continue
      const f=surface(line),[,,x,y]=line.trace
      const mark=new Vector3(f.x+(x-75)*f.w/150,f.y,f.z+(y-50)*f.w/150)
      motion.update(p,{s,name,dt});rig.root.updateMatrixWorld(true)
      fitWritingTool(tool,p)
      assert.ok(tool.position.distanceTo(mark)<.00001)
      assert.equal(nib.length,.17);assert.equal(nib.radius,.004)
      assert.ok(p.hand.y-f.y<.045)
      for(const digit of ['thumb','index','middle']){
        const tip=rig.bones[digit+'_03_r']
        const pad=new Vector3(0,tip.position.length()*.73,0).applyMatrix4(tip.matrixWorld)
        assert.ok(pad.distanceTo(nib.pads[digit])<.004)
      }
      samples++
    }
    assert.ok(samples>=12)
  })
}

test('Leo makes room for a floor pen with the table directly behind him',()=>{
  const {s,p}=scene('Leo',{x:3.45,z:1.9,yaw:Math.PI})
  Object.assign(s.items.pen,{x:3.45,y:.008,z:2})
  enqueue(s,'Leo',[{op:'take',target:'pen'}])
  for(let i=0;i<240&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.equal(s.minds.Leo.result?.ok,true,s.minds.Leo.result?.result)
  assert.equal(p.held,'pen')
  assert.ok(Math.abs(p.x-3.45)>.1,'the resident stepped to the side')
})

test('an entirely blocked floor pickup leaves the resident and pen where they started',()=>{
  const {s,p}=scene('Leo',{x:1,z:2.04,yaw:0})
  s.stageControls={people:{Leo:{keep:{x:1,z:2.04,radius:.09}}}}
  Object.assign(s.items.pen,{x:1,y:.008,z:2})
  enqueue(s,'Leo',[{op:'take',target:'pen'}])
  for(let i=0;i<240&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.deepEqual([p.x,p.z],[1,2.04])
  assert.deepEqual([s.items.pen.x,s.items.pen.y,s.items.pen.z],[1,.008,2])
  assert.equal(p.held,null)
  assert.equal(s.minds.Leo.result?.ok,false)
  assert.match(s.minds.Leo.result?.result,/no room/i)
})
