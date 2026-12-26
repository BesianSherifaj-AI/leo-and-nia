import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Bone,Group,Quaternion,Vector3} from '../web/vendor/three.module.min.js'
import {createFace} from '../web/face.js'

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
function rig(name='leo',far=false){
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
  return {p,root,bones,head,eyes,ray,rotation,step,weights}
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
