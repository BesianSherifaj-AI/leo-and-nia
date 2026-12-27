import test from 'node:test'
import assert from 'node:assert/strict'
import {activity} from './lab/movement-live.mjs'
import {movementRig} from './lab/movement-rig.mjs'
import {snapPose} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {fitWritingTool} from '../web/motion/props.js'
import {Group,Vector3} from '../web/vendor/three.module.min.js'

const dt=1/60
for(const name of ['Nia','Leo'])test(name+' keeps a bent arm and tripod grip through board strokes',async t=>{
  const {s,p:artist,step}=activity('draw'),p=s.people[name]
  // Run the same queued strokes on both production binds.
  if(p!==artist){
    Object.assign(p,{x:artist.x,z:artist.z,yaw:artist.yaw,held:artist.held,queue:artist.queue,away:false})
    Object.assign(artist,{away:true,held:null,queue:[]})
    snapPose(s,name)
  }
  const b=await movementRig(name),motion=createMotion(b),tool=new Group()
  const world=(bone,mark)=>new Vector3().fromArray(mark?b.marks[mark+'_r']:[0,0,0])
    .applyMatrix4(b.bones[bone+'_r'].matrixWorld)
  const info={s,name,dt,alive:true}
  let last,low=180,high=0,peak=0,error=0,samples=0,sidesteps=0
  for(let i=0;i<3000&&(p.queue.length||p.action||p.lower);i++){
    const count=s.lines.length,x=p.x
    step(1)
    info.t=s.time
    motion.update(p,info);b.settle(p);b.root.updateMatrixWorld(true)
    const elbow=world('lowerarm'),wrist=world('hand')
    if(last)peak=Math.max(peak,wrist.distanceTo(last.wrist),elbow.distanceTo(last.elbow))
    last={wrist,elbow}
    const nib=p.motor.right.nib
    if(!nib?.board||Math.abs(nib.tip.z+4.25)>.00001)continue
    samples++
    if(Math.abs(x-p.x)>.001)sidesteps++
    const angle=world('upperarm').sub(elbow).angleTo(wrist.clone().sub(elbow))*180/Math.PI
    low=Math.min(low,angle);high=Math.max(high,angle)
    assert.ok(world('hand','palm').distanceTo(p.hand)<.001)
    assert.ok(wrist.clone().sub(elbow).angleTo(new Vector3().copy(nib.forward))<.93)
    fitWritingTool(tool,p)
    if(s.lines.length>count){
      const [,,u,v]=s.lines.at(-1)
      assert.ok(tool.position.distanceTo(new Vector3((u-.5)*4,2.65-v*2,-4.25))<.001)
    }
    const axis=new Vector3(0,1,0).applyQuaternion(tool.quaternion),around=[]
    for(const digit of ['thumb','index','middle']){
      const pad=world(digit+'_03',digit+'Tip')
      error=Math.max(error,pad.distanceTo(nib.pads[digit]))
      const radial=pad.sub(tool.position),along=radial.dot(axis)
      radial.addScaledVector(axis,-along)
      assert.ok(along>.035&&along<nib.length-.02)
      assert.ok(radial.length()>nib.radius+.005&&radial.length()<nib.radius+.011)
      around.push(radial.normalize())
    }
    // A common offset on one side of a floating pen cannot pass this check.
    for(let i=0;i<3;i++)assert.ok(around[i].dot(around[(i+1)%3])<.05)
  }
  t.diagnostic(samples+' contacts, elbow '+low.toFixed(1)+'–'+high.toFixed(1)+' degrees, grip error '+(error*1000).toFixed(2)+' mm, largest arm step '+(peak*1000).toFixed(1)+' mm')
  assert.equal(s.skills[name].draw.ok,19)
  assert.ok(samples>500&&sidesteps>200)
  assert.ok(low>=60&&high<=120)
  assert.ok(error<.001&&peak<.056)
})
