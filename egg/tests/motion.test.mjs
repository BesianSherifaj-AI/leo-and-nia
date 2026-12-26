import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {Vector3 as V} from '../web/vendor/three.module.min.js'
import {loadRig} from './rig.mjs'
import {createMotion} from '../web/motion.js'
import {createWorld,enqueue,tick,snapPose} from '../web/engine.js'
import {between} from '../web/remote.js'
import {stepFeet} from '../web/stride.js'
import {put} from '../web/grid.js'

const from=process.argv[2]?pathToFileURL(process.argv[2].replace(/[\\/]?$/,'/')):undefined
const frame=1/60
const peaks={}
after(()=>console.log('Maximum errors in mm',Object.fromEntries(Object.entries(peaks).map(([k,v])=>[k,+(1000*v).toFixed(4)]))))
const local=(bone,mark)=>new V().fromArray(mark).applyMatrix4(bone.matrixWorld)
const at=b=>new V().setFromMatrixPosition(b.matrixWorld)
function probe(body){
  const solve=createMotion(body),bones=body.bones,rest=body.rest
  const feet={},palms={},planted={}
  for(const k of ['_l','_r']){
    const foot=bones['foot'+k],p=rest[foot.name].at.clone()
    p.y=0
    feet[k]=body.marks['sole'+k]||foot.worldToLocal(p).toArray()
    palms[k]=body.marks['palm'+k]||rest['middle_01'+k].p.clone().multiplyScalar(.5).toArray()
  }
  const errors={sole:0,palm:0,slide:0,sink:0,stretch:0}
  function update(p,t,dt=frame,alive=true){
    solve.update(p,{t,dt,alive})
    body.root.updateMatrixWorld(true)
    for(const [side,k,point] of [['left','_l','left'],['right','_r','hand']]){
      const f=p.feet[side],foot=local(bones['foot'+k],feet[k]),hand=local(bones['hand'+k],palms[k])
      errors.palm=Math.max(errors.palm,hand.distanceTo(p[point]))
      errors.sole=Math.max(errors.sole,foot.distanceTo(f))
      if(f.support===1){
        const base=planted[k]??=foot
        errors.slide=Math.max(errors.slide,Math.hypot(foot.x-base.x,foot.z-base.z))
        for(const name of ['heel','sole','ball','toe']){
          const mark=body.marks[name+k]
          if(mark){
            const v=local(bones[(name==='heel'||name==='sole'?'foot':'ball')+k],mark)
            errors.sink=Math.max(errors.sink,-v.y)
          }
        }
      }else delete planted[k]
      for(const name of ['calf','foot','lowerarm','hand']){
        const bone=bones[name+k],actual=at(bone).distanceTo(at(bone.parent))/body.root.scale.x
        errors.stretch=Math.max(errors.stretch,Math.abs(actual-rest[bone.name].p.length()))
      }
    }
    assert.ok(Object.values(errors).every(Number.isFinite))
  }
  return {update,errors}
}
function scene(name,chair=false){
  const s=createWorld(),p=s.people[name]
  for(const n in s.people)if(n!==name)Object.assign(s.people[n],{away:true,x:4,z:4})
  Object.assign(p,chair?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  snapPose(s,name)
  return {p,s}
}
function check(e,label){
  for(const [key,value] of Object.entries(e))peaks[key]=Math.max(peaks[key]||0,value)
  const text=label+' '+JSON.stringify(e)
  assert.ok(e.sole<.010,text)
  assert.ok(e.palm<=.015,text)
  assert.ok(e.slide<.010,text)
  assert.ok(e.stretch<.00001,text)
  assert.ok(e.sink<=.001,text)
}
for(const name of ['Leo','Nia']){
  const rig=()=>loadRig(name.toLowerCase(),from)
  for(const [key,actions,seconds] of [
    ['walk',[{op:'walk',amount:2},{op:'sidestep',amount:.6},{op:'walk',amount:-1}],3.4],
    ['turn',[{op:'turn',amount:180},{op:'turn',amount:90}],2.4],
    ['run',[{op:'go',run:true,to:{x:0,z:-2},near:.1}],2.2],
    ['crouch and jump',[{op:'crouch',amount:.45},{op:'stand'},{op:'jump'}],2.6],
    ['bench',[{op:'sit',target:'bench'},{op:'nap',amount:5},{op:'stand'}],7.5],
    ['floor',[{op:'sitdown'},{op:'getup'}],1.8],
    ['reach',[{op:'raise',target:'left',amount:1.96}],2.2],
    ['carry',[{op:'take',target:'cube'},{op:'walk',amount:1.5},{op:'drop'}],4]
  ])test(name+' '+key+' follows both palms, anchored soles and bind lengths',async()=>{
    const {s,p}=scene(name,key==='bench'),b=await rig(),r=probe(b)
    if(key==='carry')Object.assign(s.items.cube,{x:0,y:.26,z:p.z-.54})
    enqueue(s,name,actions)
    let lift=false,air=false,held=false,sat=false,slept=false,backwards=0,fly=false
    for(let i=0;i<seconds*60;i++){
      tick(s,frame);r.update(p,s.time)
      if(p.sitProgress>.88&&p.action?.op==='stand'&&p.motor.lean>.15)lift=true
      sat||=!!p.seatContact;slept||=p.asleep;air||=p.air;held||=p.held==='cube'
      fly||=!p.feet.left.support&&!p.feet.right.support
      if(key==='walk'||key==='run')for(const k of ['_r','_l']){
        const hip=at(b.bones['thigh'+k]),ankle=at(b.bones['foot'+k]),knee=at(b.bones['calf'+k])
        const mid=knee.sub(hip.lerp(ankle,.5))
        if(mid.x*Math.sin(p.yaw)-mid.z*Math.cos(p.yaw)<-.001)backwards++
      }
    }
    if(key==='bench')assert.ok(sat&&slept&&lift&&!p.seated)
    if(key==='run')assert.ok(fly&&p.z<0)
    if(key==='carry')assert.ok(held&&!p.held)
    if(key==='crouch and jump')assert.ok(air&&!p.air)
    assert.equal(backwards,0)
    check(r.errors,key)
  })
  test(name+' viewer blending and a scaled root retain world points',async()=>{
    const {s,p}=scene(name)
    const snap=()=>{
      const {gait,seatAnchor,sense,touch,...visible}=p
      return {time:s.time,people:{[name]:structuredClone(visible)}}
    }
    const samples=[snap()]
    enqueue(s,name,[{op:'walk',amount:2},{op:'turn',amount:200}])
    for(let i=0;i<86;i++){
      tick(s,i===24?.09:i%2?.045:.03)
      samples.push(snap())
    }
    for(const hz of [30,60,90,120,144]){
      const r=probe(await rig())
      let i=1
      for(let t=0;t<samples.at(-1).time;t+=1/hz){
        while(t>samples[i].time)i++
        const a=samples[i-1],next=samples[i],shown=between(a,next,(t-a.time)/(next.time-a.time))
        r.update(shown.people[name],shown.time,1/hz)
      }
      check(r.errors,'blend '+hz+' Hz')
    }
    for(const size of [.86,1.15]){
      const copy=structuredClone(p)
      for(const v of [copy.hand,copy.left,...Object.values(copy.feet)])
        for(const k of ['x','y','z'])v[k]=p[k]+(v[k]-p[k])*size
      // Construct the live solver once. Resizing a resident leaves the original bind pose intact.
      const b2=await rig(),sized=probe(b2)
      b2.root.scale.setScalar(size);sized.update(copy,1)
      check(sized.errors,'size '+size)
    }
  })
  test(name+' held breath and inactive frames remain fixed',async()=>{
    const {p}=scene(name),b=await rig(),r=probe(b)
    const pose=()=>b.bones.spine_03.matrixWorld.toArray()
    r.update(p,0);const first=pose()
    for(let i=0;i<40;i++)r.update(p,i*frame)
    const inhale=pose()
    assert.notDeepEqual(inhale,first)
    p.face={breath:false};r.update(p,2);assert.deepEqual(pose(),inhale)
    p.face.breath=true;r.update(p,3,frame,false);assert.deepEqual(pose(),inhale)
    r.update(p,5,0);assert.deepEqual(pose(),inhale)
  })
  test(name+' reaches across the board and lowers the pen without losing contact',async()=>{
    const s=createWorld(),p=s.people[name],b=await rig(),r=probe(b)
    const strokes=[[[.35,.49],[.4,.58],[.32,.41],[.61,.3],[.48,.57]],[[.15,.9],[.2,.51],[.32,.3]],[[.72,.87],[.815,.65],[.83,.4]]]
    enqueue(s,name,[{op:'look',target:'tray'},{op:'approach',target:'pen'},{op:'take',target:'pen'},
      {op:'approach',target:'board'},...strokes.map(points=>({op:'draw',target:'board',points}))])
    for(let i=0;i<1800;i++){
      tick(s,frame);r.update(p,s.time)
      if(!p.action&&!p.lower&&!p.queue.length)break
    }
    assert.equal(s.skills[name].draw?.ok,3)
    check(r.errors,'board')
  })
}
test('outdoor step clears the riser and lands at tread height in both directions',()=>{
  const {s,p}=scene('Leo')
  Object.assign(p,{x:.25,z:14.1,yaw:0})
  put(s,0,0,25,['stone',0]);put(s,0,0,26,['stone',0])
  snapPose(s,'Leo')
  let planted=false,lifted=false
  for(let i=0;i<150;i++){
    p.z-=frame;p.y=p.z<13.5&&p.z>12.5?.5:0
    stepFeet(s,'Leo',frame)
    for(const f of Object.values(p.feet)){
      if(f.support&&f.y>=.5)planted=true
      if(!f.support&&f.y>.53)lifted=true
    }
  }
  assert.ok(planted&&lifted&&p.feet.left.y<.1&&p.feet.right.y<.1)
})
test('legacy saves, a teleport and a moving seat rebase world contacts',async()=>{
  const {s,p}=scene('Leo'),r=probe(await loadRig('leo',from))
  delete p.motor;delete p.feet;delete p.gait
  tick(s,frame)
  assert.ok(p.motor.right&&p.feet.right.support===1)
  Object.assign(p,{x:3,z:2.7,yaw:Math.PI/2});snapPose(s,'Leo')
  r.update(p,1)
  assert.ok(Math.abs(p.hand.x-p.x)<.5)
  p.ride='test';p.crouch=.45
  for(let i=0;i<12;i++){
    p.x+=.12;stepFeet(s,'Leo',0)
    p.hand={x:p.x+.42,y:.85,z:p.z+.18};p.left={x:p.x+.42,y:.85,z:p.z-.18}
    r.update(p,2+i*frame)
    assert.equal(p.feet.right.support,0);assert.ok(p.feet.right.x>p.x+.36)
  }
  check(r.errors,'seat and teleport')
})
