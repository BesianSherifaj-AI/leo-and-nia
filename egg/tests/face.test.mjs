import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Bone,Group,Quaternion,Vector3} from '../web/vendor/three.module.min.js'
import {createFace} from '../web/face.js'
import {start,step as play,gazePoint} from '../web/express.js'

const rad=Math.PI/180, q=b=>b.getWorldQuaternion(new Quaternion()).normalize()
const position=b=>b.getWorldPosition(new Vector3())
const forward=(yaw=0,pitch=0)=>new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
const heading=v=>Math.atan2(v.x,-v.z), elevation=v=>Math.atan2(v.y,Math.hypot(v.x,v.z))
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)

// Exercise both shipped skeletons, including their non-axial bind poses, without
// loading textures or starting a renderer. Read only the GLB scene description.
const rigs={}
const models=process.argv.includes('--shared')?'../../../share/bodies/':'../web/models/'
for(const name of ['leo','nia']){
  const file=readFileSync(new URL(models+name+'.glb',import.meta.url))
  rigs[name]=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))
}
function rig(name='leo',far=false,detailed=false){
  const doc=rigs[name],root=new Group(),model=new Group(),bones={},weights={}
  const nodes=doc.nodes.map(n=>{
    const b=new Bone()
    if(n.translation)b.position.fromArray(n.translation)
    if(n.rotation)b.quaternion.fromArray(n.rotation)
    if(n.scale)b.scale.fromArray(n.scale)
    if(n.name)bones[n.name]=b
    return b
  })
  doc.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])))
  for(const i of doc.scenes[doc.scene||0].nodes)model.add(nodes[i])
  root.add(model);model.rotation.y=Math.PI
  const shapes=far?[]:doc.meshes.flatMap(m=>m.extras?.targetNames||[])
  if(detailed)shapes.push(...Object.keys(doc.meshes.find(m=>m.name==='Near_Head').extras.eggDeformations))
  const body={root,bones,shapes,shape(k,x){
    assert.ok(shapes.includes(k),k);assert.ok(x>=0&&x<=1,k)
    weights[k]=x
  }}
  const eyes=[bones.eye_l,bones.eye_r],head=bones.head
  const bind=new Map([head,...eyes].map(b=>[b,q(b).invert()]))
  const rotation=b=>q(b).multiply(bind.get(b))
  const ray=b=>forward().applyQuaternion(rotation(b))
  const face=createFace(body,{name}),p={x:0,y:0,z:0,yaw:0,pitch:0,joints:{},face:{}}
  let t=0
  function step(dt,alive=true,mouth=null){
    root.position.set(p.x,p.y,p.z);root.rotation.y=-p.yaw
    face.update(p,{t:t+=dt,dt,alive,mouth,name})
  }
  return {p,root,bones,head,eyes,ray,rotation,step,weights,shapes}
}

for(const hz of [30,60,120]){
  test(hz+' Hz · each eye acquires the chosen point before the head settles',()=>{
    let worst=0
    for(const name of ['leo','nia']){
      const {p,root,bones,eyes,head,ray,step}=rig(name)
      Object.assign(p,{x:1.3,y:.12,z:-1.15,yaw:.32,pitch:-.06})
      root.scale.setScalar(.97)
      p.face.blink=false
      p.joints={torsoYaw:12,torsoPitch:4}
      bones.spine_03.rotateY(-.17).rotateZ(.08)
      step(0)
      const start=heading(ray(head))
      const goal=position(eyes[0]).lerp(position(eyes[1]),.5).addScaledVector(forward(start+.56,.13),1.25)
      p.face.gaze={...goal}
      const state=structuredClone(p)
      for(let i=1;i<=hz;i++){
        step(1/hz)
        if(i===Math.round(hz/15)){
          assert.ok(heading(ray(head))>start)
          for(const eye of eyes)assert.ok(heading(ray(eye))>heading(ray(head))+.2)
        }
      }
      for(const eye of eyes){
        const error=ray(eye).angleTo(goal.clone().sub(position(eye)))/rad
        worst=Math.max(worst,error)
        assert.ok(error<1,`${name} missed by ${error}°`)
      }
      const before=[head,...eyes].map(ray)
      for(let i=0;i<3*hz;i++)step(1/hz)
      ;[head,...eyes].forEach((b,i)=>assert.ok(ray(b).distanceTo(before[i])<.00001))
      assert.deepEqual(p,state)
    }
    console.log(hz+' Hz, worst settled error '+worst.toFixed(5)+'°')
  })

  test(hz+' Hz · one minute of idle physiology, talking and held stillness',()=>{
    function minute(speaking,still=false,frozen=false){
      const {p,weights,eyes,ray,step}=rig('nia')
      p.speaking=speaking;p.face.blink=!still
      let count=0,closed=false,largest=0,close=0,open=0
      for(let i=0;i<60*hz;i++){
        step(1/hz,!frozen)
        const b=weights.eyeBlinkLeft
        if(!closed&&b>.96){closed=true;count++}
        if(b<.01)closed=false
        if(b>.01&&b<.96){if(closed)open++;else close++}
        for(const [k,v] of Object.entries(weights))if(v>0)assert.match(k,/^eyeBlink(Left|Right)$/)
        largest=Math.max(largest,ray(eyes[0]).angleTo(forward())/rad)
      }
      assert.ok(largest<((still||frozen) ? .001 : .21),String(largest))
      if(!still&&!frozen)assert.ok(largest>.05&&open>close)
      return count
    }
    const idle=minute(false),talk=minute(true)
    assert.ok(idle>8&&idle<28&&talk>idle)
    assert.equal(minute(false,true),0)
    assert.equal(minute(true,false,true),0)
    console.log(hz+' Hz, blinks/min quiet '+idle+', speaking '+talk)
  })

  test(hz+' Hz · pause during a blink and gaze shift holds the entire pose',()=>{
    const {p,head,eyes,step,ray,weights}=rig()
    step(0)
    p.face.gaze={x:1.4,y:1.68,z:-1.6}
    step(1/hz);step(1/hz)
    const before=[head,...eyes].map(ray),held={...weights}
    assert.ok(held.eyeBlinkLeft>0&&held.eyeBlinkLeft<1)
    for(let i=0;i<hz;i++){
      step(1/hz,false)
      assert.deepEqual(weights,held)
      ;[head,...eyes].forEach((b,j)=>assert.ok(ray(b).distanceTo(before[j])<1e-9))
    }
    step(1/hz,true)
    assert.ok(ray(head).distanceTo(before[0])>.001)
    p.face={gaze:{yaw:-.35,pitch:.15},blink:false,lids:.6}
    step(0,false)
    for(const b of eyes)near(heading(ray(b)),-.35)
    near(weights.eyeBlinkLeft,.6)
  })
}

test('engine and chosen head axes compose just once, even on a rotated spine',()=>{
  const {p,bones,ray,eyes,head,step}=rig()
  p.yaw=.37;p.pitch=-.19
  p.joints={torsoYaw:20,torsoPitch:12,headYaw:-23,headPitch:10,eyeYaw:9,eyePitch:6}
  p.face={head:{turn:17,nod:-4,tilt:5},blink:false}
  bones.spine_03.rotateY(-.29).rotateX(.17)
  step(0)
  near(heading(ray(head)),p.yaw+14*rad);near(elevation(ray(head)),p.pitch+18*rad)
  for(const b of eyes){
    near(heading(ray(b)),p.yaw+23*rad);near(elevation(ray(b)),p.pitch+24*rad)
  }
  p.face.gaze={yaw:.25,pitch:0}
  step(.1,false)
  for(const b of eyes)near(heading(ray(b)),.25)
  p.face.gaze=null
  for(let i=0;i<60;i++)step(1/60)
  for(const b of eyes)near(heading(ray(b)),p.yaw+23*rad)
})

test('neck and eyes stop at anatomical limits, and lids follow pitch',()=>{
  const {p,rotation,weights,ray,eyes,head,step}=rig()
  for(const sign of [1,-1]){
    p.joints={headYaw:sign*130,headPitch:sign*90,eyeYaw:sign*98,eyePitch:sign*80}
    step(0,false)
    near(heading(ray(head)),sign*75*rad);near(elevation(ray(head)),sign*50*rad)
    for(const b of eyes){
      const local=ray(b).applyQuaternion(rotation(head).invert())
      assert.ok(Math.abs(heading(local))<=28*rad+1e-6)
      assert.ok(Math.abs(elevation(local))<=25*rad+1e-6)
    }
    assert.ok((sign===1?weights.eyeWideLeft:weights.eyeBlinkLeft)>.1)
  }
})

test('large shifts recruit a blink, independent wink, lids and sleep override it',()=>{
  const {p,step,weights:w}=rig()
  step(0);p.face.gaze={yaw:.82,pitch:0}
  for(let i=0;i<5;i++)step(1/60)
  assert.ok(w.eyeBlinkLeft>.9&&w.eyeBlinkRight>.9)
  p.face.v={eyeBlinkLeft:1}
  for(let i=0;i<360;i++){
    step(1/60)
    near(w.eyeBlinkLeft,1);near(w.eyeBlinkRight,0)
  }
  p.face={lids:.42}
  for(let i=0;i<360;i++)step(1/60)
  near(w.eyeBlinkLeft,.42);near(w.eyeBlinkRight,.42)
  p.asleep=true;p.face={v:{eyeWideRight:1},lids:0,blink:false};step(1/60)
  near(w.eyeBlinkLeft,1);near(w.eyeBlinkRight,1);near(w.eyeWideRight,0)
})

test('an involuntary blink returns to a chosen half-lidded expression',()=>{
  const {p,step,weights:w}=rig()
  p.face={v:{eyeBlinkLeft:.45,eyeBlinkRight:.45}}
  step(0)
  p.face.gaze={yaw:.6,pitch:0}
  let peak=0
  for(let i=0;i<30;i++){
    step(1/60)
    peak=Math.max(peak,w.eyeBlinkLeft)
    assert.ok(w.eyeBlinkLeft>=.45)
  }
  assert.ok(peak>.98)
  near(w.eyeBlinkLeft,.45)
  near(w.eyeBlinkRight,.45)
})

test('a gradual engine gaze also recruits a blink, crossing ±π alone does not',()=>{
  const {p,step,weights}=rig()
  p.yaw=Math.PI-.01;step(0)
  p.yaw=-Math.PI+.01
  for(let i=0;i<12;i++){step(1/60);near(weights.eyeBlinkLeft,0)}
  let peak=0
  for(let i=1;i<=24;i++){
    p.joints.headYaw=i*1.25;p.joints.eyeYaw=i*.5
    step(1/60);peak=Math.max(peak,weights.eyeBlinkLeft)
  }
  assert.ok(peak>.96)
})

test('both rays meet at the chosen depth regardless of heading, scale and head roll',()=>{
  let worst=0
  for(const name of ['leo','nia'])for(const hz of [30,60,120]){
    const {p,eyes,ray,step,root}=rig(name)
    root.scale.setScalar(name==='leo'?1.08:.91)
    p.face={steady:true,head:{tilt:12},gaze:{yaw:.49,pitch:.18}}
    const aim=forward(.49,.18)
    step(0)
    for(const distance of [.15,.4,2,100,null]){
      const previous=ray(eyes[0]).angleTo(ray(eyes[1]))
      p.face.focus=distance
      step(1/hz)
      // A big depth change cannot cross the eyes in a single frame.
      if(distance===.15){
        const moving=ray(eyes[0]).angleTo(ray(eyes[1]))
        assert.ok(moving>previous&&moving<.12)
        const before=eyes.map(ray)
        step(.7,false)
        eyes.forEach((b,i)=>assert.ok(ray(b).distanceTo(before[i])<1e-9))
      }
      for(let i=1;i<hz;i++)step(1/hz)
      const centre=position(eyes[0]).lerp(position(eyes[1]),.5)
      for(const eye of eyes){
        const target=distance?centre.clone().addScaledVector(aim,distance).sub(position(eye)):aim
        const error=ray(eye).angleTo(target)/rad
        assert.ok(error<.001,name+' at '+distance+'m: '+error)
        worst=Math.max(worst,error)
      }
    }
  }
  console.log('30/60/120 Hz worst focus angle '+worst.toFixed(6)+'°')
})

test('chosen eye or mouth landmarks follow a partner and never switch by themselves',()=>{
  const {p,eyes,ray,step}=rig('nia')
  const other={x:.16,y:0,z:-1.1,yaw:Math.PI,pitch:0,joints:{}}
  const s={people:{Nia:p,Leo:other},cast:{Leo:{look:{size:.98}}}}
  const follow=feature=>start(s,'Nia',[{at:'start',seconds:0,moves:[{part:'steady',amount:1}],
    feature,look:[{x:other.x,y:1.6,z:other.z,of:'Leo'}]}])
  function settle(){
    for(let i=0;i<60;i++){play(s,1/60);step(1/60)}
    const goal=new Vector3().copy(gazePoint(p))
    for(const eye of eyes)assert.ok(ray(eye).angleTo(goal.clone().sub(position(eye)))/rad<.001)
    return elevation(ray(eyes[0]))
  }
  follow('eyes')
  const eyesUp=settle()
  follow('mouth')
  const mouthDown=settle(),gap=(eyesUp-mouthDown)/rad
  assert.ok(gap>3&&gap<8)
  other.x=-.3;other.crouch=.12;other.joints.headPitch=-10
  other.speaking=true
  assert.ok(settle()<mouthDown-.06)
  assert.equal(p.face.gaze.feature,'mouth')
  assert.ok(heading(ray(eyes[0]))<0)
  console.log('partner eye-to-mouth pitch change '+gap.toFixed(2)+'°')
})

test('small fixation jumps are binocular, bounded, pausable and independently suppressible',()=>{
  const {p,step,eyes,ray,weights}=rig()
  let events=0,above=false,previous=forward(),peak=0
  const hz=120
  for(let i=0;i<15*hz;i++){
    step(1/hz)
    const dir=ray(eyes[0]),speed=dir.angleTo(previous)/rad*hz
    peak=Math.max(peak,dir.angleTo(forward())/rad)
    assert.ok(dir.distanceTo(ray(eyes[1]))<1e-6)
    if(speed>1&&!above)events++
    above=speed>1
    previous=dir
  }
  assert.ok(events>=10&&events<=34)
  assert.ok(peak>.1&&peak<.20)
  step(1,false)
  assert.ok(previous.distanceTo(ray(eyes[0]))<1e-9)
  p.face.steady=true
  let blink=0
  for(let i=0;i<6*hz;i++){
    step(1/hz)
    assert.ok(ray(eyes[0]).distanceTo(forward())<1e-6)
    blink=Math.max(blink,weights.eyeBlinkLeft)
  }
  assert.ok(blink>.95)
  console.log('15 s fixation: '+events+' corrections, peak '+peak.toFixed(3)+'°')
})

test('lid lift, outer corner, gaze and chosen exhalation blend independently with speech',()=>{
  const {p,weights:w,step,shapes}=rig()
  const choice={lowerLidLeft:.68,eyeCornerRight:.81,cheekSquintRight:.2,mouthSmileLeft:.6}
  p.face={v:{...choice},steady:true}
  step(0,false)
  assert.ok(w.eyeSquintLeft>w.eyeSquintRight&&w.eyeSquintRight>0)
  if(shapes.includes('eyeSmileRight')){
    assert.ok(w.eyeSmileRight>w.eyeSmileLeft&&w.eyeSmileLeft>0)
    assert.ok(w.cheekSquintRight+w.eyeSmileRight>.2&&w.cheekSquintRight<.2)
    assert.ok(!w.eyeLookOutRight)
  }else{
    assert.ok(w.cheekSquintRight>.2&&!w.cheekSquintLeft)
    assert.ok(w.eyeLookOutRight>0&&!w.eyeLookOutLeft)
  }
  assert.ok(!w.jawOpen)
  p.face.pulse=.8
  step(0,false)
  assert.ok(w.jawOpen>.15&&w.cheekSquintLeft>0)
  step(0,false,{shapes:{viseme_PP:1}})
  near(w.jawOpen,0);near(w.mouthSmileLeft,.6)
  assert.deepEqual(p.face.v,choice)
  p.face={v:{},blink:false}
  p.joints={eyeYaw:16,eyePitch:-11}
  step(0,false)
  assert.ok(w.eyeLookInLeft>.2&&w.eyeLookOutRight>.2&&w.eyeLookDownRight>.2)
  near(w.eyeSquintLeft,0);near(w.cheekSquintRight,0);near(w.eyeLookUpLeft,0)
  p.face.lids=0;step(0,false)
  near(w.eyeLookDownRight,0);near(w.eyeBlinkLeft,0)
})

test('sided inner brows, corrugator, lid opening, nose and laugh adapt to the available rig',()=>{
  const {p,step,weights:w,shapes}=rig('nia')
  const choice={browInnerUpLeft:.9,browDownRight:.8,noseSneerRight:.7,
    eyeWideLeft:.8,mouthSmileLeft:.72,mouthSmileRight:.66}
  p.face={v:{...choice},laugh:.8,pulse:.63,blink:false}
  step(0,false)
  if(shapes.includes('browInnerUpLeft')){
    near(w.browInnerUpLeft,.9);near(w.browInnerUpRight,0)
    assert.ok(!w.browInnerUp&&w.browKnitRight>.3&&w.browDownRight<.8)
    assert.ok(w.noseWrinkleRight>.3&&w.noseSneerRight<.7)
    assert.ok(w.eyeStartleLeft>0&&w.eyeWideLeft<.8)
    assert.ok(w.mouthLaughLeft>0&&w.mouthSmileLeft<.72)
    p.face.v.browInnerUp=.35
    step(0,false)
    near(w.browInnerUpLeft,.9);near(w.browInnerUpRight,.35)
    assert.ok(!w.browInnerUp)
    delete p.face.v.browInnerUp
  }else{
    near(w.browInnerUp,.45);near(w.browDownRight,.8);near(w.noseSneerRight,.7)
    near(w.eyeWideLeft,.8);near(w.mouthSmileLeft,.72)
  }
  step(0,false,{shapes:{viseme_PP:1}})
  near(w.mouthSmileLeft,.72);near(w.mouthSmileRight,.66);near(w.jawOpen,0)
  assert.ok(!w.mouthLaughLeft&&!w.mouthLaughRight)
  assert.deepEqual(p.face.v,choice)
  p.face.v.mouthClose=1
  step(0,false)
  assert.ok(!w.mouthLaughLeft&&!w.mouthLaughRight)
})

test('heavy lids, chin and lip corners act on the chosen side and have old-rig equivalents',()=>{
  for(const name of ['leo','nia']){
    const {p,weights:w,step,shapes}=rig(name)
    p.face={v:{eyeHeavyLeft:.6,chinRaiseRight:.4,mouthCornerTightenLeft:.7,mouthFrownRight:.8}}
    step(0,false)
    if(shapes.includes('eyeHeavyLeft')){
      near(w.eyeHeavyLeft,.6);near(w.chinRaiseRight,.4);near(w.mouthCornerTightenLeft,.7)
      near(w.mouthFrownRight,.24);near(w.mouthSorrowRight,.608)
    }else{
      near(w.eyeBlinkLeft,.336);near(w.mouthShrugLower,.232);near(w.mouthDimpleLeft,.7)
      near(w.mouthFrownRight,.8)
    }
    assert.ok(!w.eyeHeavyRight&&!w.chinRaiseLeft&&!w.mouthCornerTightenRight&&!w.mouthSorrowLeft)
    p.face.v={}
    step(0,false)
    assert.ok(Object.values(w).every(x=>!x))
  }
})

test('chosen muscles survive direct audio timing, lip seal and release, including frozen captures',()=>{
  const {p,step,weights:w}=rig()
  const choice={mouthSmileLeft:.54,mouthSmileRight:.67,jawOpen:.5,tongueOut:.5,mouthLowerDownLeft:.6}
  p.face={v:{...choice},blink:false}
  step(0,false,{shapes:{viseme_aa:.42,jawOpen:.04}})
  near(w.viseme_aa,.42);near(w.mouthSmileRight,.67);near(w.mouthSmileLeft,.54)
  step(1/60,true,{shapes:{viseme_PP:1,viseme_aa:.5,jawOpen:.45}})
  near(w.viseme_PP,1);near(w.viseme_aa,0);near(w.jawOpen,0);near(w.tongueOut,0)
  near(w.mouthLowerDownLeft,0);near(w.mouthSmileLeft,.54);near(w.mouthSmileRight,.67)
  step(1/60)
  near(w.viseme_PP,0);near(w.jawOpen,.5);near(w.tongueOut,.5)
  assert.deepEqual(p.face.v,choice)
  p.face.v={};step(1/60,true,{shapes:{viseme_ou:.41,jawOpen:.07}})
  near(w.jawOpen,.07);near(w.viseme_ou,.41);near(w.mouthSmileRight,0)
  const far=rig('nia',true)
  far.p.face.v=choice;far.step(1/60,true,{shapes:{viseme_aa:.45}})
  assert.deepEqual(far.weights,{})
})

test('both detailed heads accept separate muscle controls and seal the lips for a bilabial',()=>{
  const parts={'left inner brow lift':'browInnerUpLeft','right brow knitted':'browKnitRight',
    'left lower lid lifted':'eyeSmileLeft','right heavy lid':'eyeHeavyRight',
    'left upper lid raised':'eyeStartleLeft','right nose crease':'noseWrinkleRight',
    'left laughing cheek':'mouthLaughLeft','right corner tightened':'mouthCornerTightenRight',
    'left corner drooped':'mouthSorrowLeft','right chin lift':'chinRaiseRight'}
  for(const name of ['leo','nia']){
    const {p,step,weights:w}=rig(name,false,true),s={people:{[name]:p}}
    const moves=Object.keys(parts).map(part=>({part,amount:.6}))
    start(s,name,[{at:'start',seconds:0,moves}])
    play(s,.4)
    step(0,false)
    for(const key of Object.values(parts))near(w[key],.6)
    assert.ok(!p.face.laugh)
    step(0,false,{shapes:{viseme_PP:1}})
    near(w.mouthLaughLeft,0);near(w.noseWrinkleRight,0)
    step(0,false)
    near(w.mouthLaughLeft,.6);near(w.noseWrinkleRight,.6)
  }
})

test('sucked cheeks use only shipped sided cheek and pucker shapes',()=>{
  for(const name of ['leo','nia']){
    const {p,step,weights}=rig(name),s={people:{[name]:p}}
    start(s,name,[{at:'start',seconds:0,moves:[
      {part:'left cheek sucked',amount:.8},{part:'lips pushed out',amount:.28}
    ]}])
    play(s,.4)
    step(0,false)
    near(weights.cheekSquintLeft,.8)
    near(weights.mouthPucker,.28,.001)
    near(weights.cheekSquintRight??0,0)
  }
})
