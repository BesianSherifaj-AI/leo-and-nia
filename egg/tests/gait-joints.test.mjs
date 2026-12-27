import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createStage,createWorld,enqueue,halt,snapPose,tick,upgrade} from '../web/engine.js'
import {between} from '../web/remote.js'
import {footAnchor,groundAt,stepFeet} from '../web/stride.js'
import {createMotion} from '../web/motion.js'
import {Vector3} from '../web/vendor/three.module.min.js'
import {put} from '../web/grid.js'
import {observer,summary} from './lab/human-bench.mjs'
import {runHumanCase} from './lab/human-actions.mjs'
import {movementRig} from './lab/movement-rig.mjs'

const dt=1/60,sides=['left','right']
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function scene(name,at,practice=true){
  const s=createWorld(),p=s.people[name]
  s.practiceRoom=practice
  for(const [n,q] of Object.entries(s.people))if(n!==name)q.away=true
  Object.assign(p,at);snapPose(s,name)
  return {s,p}
}
function observeContacts(previous,p,visit){
  for(const side of sides){
    const foot=p.feet[side]
    if(!foot.support){
      assert.equal(foot.contact,undefined);assert.equal(foot.plant,undefined)
      delete previous[side]
      continue
    }
    assert.match(foot.contact,/^f[1-9][0-9]*$/)
    const anchor=footAnchor(foot)
    assert.equal(foot.plant.length,5)
    const [x,y,z,yaw,slope]=foot.plant
    assert.ok(gap(anchor,{x,y,z})<1e-6)
    assert.ok(Math.abs(yaw-anchor.yaw)<1e-6&&Math.abs(slope-anchor.slope)<1e-6)
    if(previous[side]?.id===foot.contact){
      assert.ok(gap(previous[side].anchor,anchor)<1e-6)
      assert.equal(previous[side].plant,foot.plant)
    }else previous[side]={id:foot.contact,anchor,plant:foot.plant}
    visit?.(side,foot,anchor)
  }
}

for(const name of ['Leo','Nia'])for(const speed of [1,3,10])test(name+' footprints survive snapshot sampling at world speed '+speed,async t=>{
  const {s,p}=scene(name,{x:0,z:2,y:0,yaw:0}),body=await movementRig(name)
  const motion=createMotion(body),point=new Vector3(),bearing=new Vector3(),info={name,s,dt:0,t:0,alive:true}
  const contacts={},displayed={},ids=new Set()
  let slide=0,supported=0,worst=''
  enqueue(s,name,[{op:'walk',amount:3},{op:'turn',amount:177},{op:'sidestep',amount:.8},{op:'walk',amount:-1.2}])
  const snap=()=>({time:s.time,people:{[name]:structuredClone(p)}})
  let previous=snap()
  for(let frame=0;frame<Math.ceil(250/speed);frame++){
    // Observer receives one packet every 2 rendered pictures. The engine
    // still advances through every 60 Hz simulation boundary in between.
    for(let i=0;i<2*speed;i++){
      tick(s,dt);observeContacts(contacts,p,(_,f)=>ids.add(f.contact))
    }
    const next=snap()
    for(const u of [.5,1]){
      const sample=between(previous,next,u),q=sample.people[name]
      info.dt=dt*speed;info.t=sample.time
      motion.update(q,info);body.root.updateMatrixWorld(true)
      for(const [side,k] of [['left','_l'],['right','_r']]){
        const foot=q.feet[side]
        if(foot.support<.99||!foot.contact||!foot.plant){delete displayed[side];continue}
        const [, , ,yaw,slope]=foot.plant,roll=foot.roll||0,pivot=foot.pivot||0
        const along=pivot*(Math.cos(slope)-Math.cos(roll))
        const height=pivot*(Math.sin(slope)-Math.sin(roll))
        const actual=point.fromArray(body.marks['sole'+k]).applyMatrix4(body.bones['foot'+k].matrixWorld)
        const installed={x:actual.x-along*Math.sin(yaw),y:actual.y-height,z:actual.z+along*Math.cos(yaw)}
        // A rolling heel can rise with a stationary contact. Check the
        // loaded surface vertically, retaining both footprint coordinates.
        if(!slope)for(const part of ['heel','ball','toe']){
          const link=part==='heel'?'foot':'ball'
          const y=bearing.fromArray(body.marks[part+k]).applyMatrix4(body.bones[link+k].matrixWorld).y
          installed.y=part==='heel'?Math.min(actual.y,y):Math.min(installed.y,y)
        }
        const old=displayed[side]
        if(old?.id===foot.contact){
          const drift=gap(old.point,installed)
          if(drift>slide){slide=drift;worst=side+' '+(q.action?.op||'idle')+' @ '+sample.time.toFixed(3)+' s'}
          supported++
        }else displayed[side]={id:foot.contact,point:installed}
      }
    }
    previous=next
  }
  assert.ok(ids.size>10&&supported>=10)
  assert.ok(slide<.03,'foot drift '+(slide*100).toFixed(2)+' cm, '+worst)
  t.diagnostic(ids.size+' contacts, '+supported+' stance comparisons, '+(slide*1000).toFixed(2)+' mm maximum drift')
})

test('walking under load lands on the actual slab surface and keeps the original contacts',()=>{
  const {s,p}=scene('Leo',{x:10.25,z:15.8,y:0,yaw:0},false)
  for(let x=19;x<22;x++)for(let z=27;z<30;z++)put(s,x,0,z,['slab',0])
  assert.equal(groundAt(s,p,10.25,14.5),.25)
  assert.equal(groundAt(s,p,10.25,15.25),0)
  p.held='cube';p.brace='left'
  s.items.cube.mass=20
  enqueue(s,'Leo',[{op:'walk',amount:2.25}])
  const contacts={}
  let ground=false,step=false,peak=0
  for(let i=0;i<210;i++){
    tick(s,dt)
    observeContacts(contacts,p,(_side,_foot,anchor)=>{
      ground||=Math.abs(anchor.y)<.001
      step||=Math.abs(anchor.y-.25)<.001
      assert.ok(Math.abs(anchor.y)<.001||Math.abs(anchor.y-.25)<.001)
    })
    peak=Math.max(peak,p.y)
    assert.ok(!p.fall)
  }
  assert.ok(ground&&step&&Math.abs(peak-.25)<.005)
  assert.ok(Math.abs(p.z-13.55)<.03)
})

test('heel and toe pivots stay on the actual ramp plane',()=>{
  const {s,p}=scene('Leo',{x:10.25,y:.32,z:14.43,yaw:0},false)
  put(s,20,0,28,['awning',0])
  p.y=groundAt(s,p,p.x,p.z)
  snapPose(s,'Leo')
  let count=0
  for(let i=0;i<120;i++){
    p.z-=.0008
    p.y=groundAt(s,p,p.x,p.z)
    stepFeet(s,'Leo',dt)
    for(const foot of Object.values(p.feet)){
      if(!foot.support||!foot.slope||!foot.pivot)continue
      const offset=foot.pivot*Math.cos(foot.roll)
      const x=foot.x+Math.sin(foot.yaw)*offset,z=foot.z-Math.cos(foot.yaw)*offset
      const y=foot.y+foot.pivot*Math.sin(foot.roll)
      assert.ok(Math.abs(y-groundAt(s,p,x,z))<1e-6)
      count++
    }
  }
  assert.ok(count>=20)
})

test('cancelling a gait lets both soles settle within half a second',t=>{
  let latest=0
  for(const name of ['Leo','Nia'])for(const op of ['walk','turn','sidestep'])for(const at of [.20,.44,.67,1.18,1.46]){
    const {s,p}=scene(name,{x:0,y:0,z:2,yaw:0})
    enqueue(s,name,[{op,amount:op==='turn'?178:3}])
    tick(s,Math.min(at,1))
    if(at>1)tick(s,at-1)
    halt(s,name)
    let remaining=0
    for(let i=1;i<=43;i++){
      tick(s,dt)
      if(p.gait.swing||!p.feet.left.support||!p.feet.right.support)remaining=i*dt
    }
    assert.ok(remaining<=.5,name+' '+op+' at '+at+' settled after '+remaining+' s')
    latest=Math.max(latest,remaining)
  }
  t.diagnostic('30 stops, latest '+latest.toFixed(3)+' s')
})

test('a relocation carries the swing shape to the new ground before replanting',()=>{
  const {s,p}=scene('Nia',{x:0,y:0,z:2,yaw:0})
  enqueue(s,'Nia',[{op:'walk',amount:3}]);tick(s,.38)
  const moving=p.gait.swing.side,loaded=p.gait.swing.other
  const old=footAnchor(p.feet[moving]),oldPlant=p.feet[loaded].contact,x=old.x-p.x,z=old.z-p.z
  assert.equal(p.feet[moving].support,0)
  halt(s,'Nia')
  Object.assign(p,{x:4,z:-3,yaw:Math.PI});snapPose(s,'Nia')
  assert.equal(p.feet[loaded].support,1)
  assert.equal(p.feet[moving].support,0)
  assert.notEqual(p.feet[loaded].contact,oldPlant)
  const rebased=footAnchor(p.feet[moving])
  assert.ok(Math.hypot(rebased.x-4+x,rebased.z+3+z)<.001)
  tick(s,.5)
  assert.ok(p.feet.left.support&&p.feet.right.support&&!p.gait.swing)
})

test('standing from a deep standing crouch keeps both initial contacts',()=>{
  const {s,p}=scene('Leo',{x:0,y:0,z:0,yaw:0})
  p.crouch=.62;tick(s,dt)
  const ids=sides.map(side=>p.feet[side].contact)
  enqueue(s,'Leo',[{op:'getup'}])
  for(let i=0;i<50;i++){
    tick(s,dt)
    assert.deepEqual(sides.map(side=>p.feet[side].contact),ids)
    assert.ok(!p.ground)
  }
  assert.ok(p.crouch<.001&&!p.action)
})

for(const key of ['follow','climb','approach','scope','car-drive','blocks','dance/spin'])for(const name of ['Leo','Nia'])test(name+' '+key+' keeps loaded footprints within 3 cm',async t=>{
  const out=summary()
  let supported=0
  const onFrame=await observer(key,name,out,{onPose:({p})=>{
    if(p.feet.left.support||p.feet.right.support)supported++
  }})
  runHumanCase(key,{name,onFrame})
  const {anchorCm=0,stanceCm=0}=out.max
  assert.ok(supported>0&&anchorCm<3&&stanceCm<3,key+' sole error '+anchorCm+' cm, drift '+stanceCm+' cm')
  t.diagnostic('sole error '+anchorCm.toFixed(2)+' cm, drift '+stanceCm.toFixed(2)+' cm')
})

test('climbing reaches the first rungs before either body leaves the ground',()=>{
  for(const name of ['Leo','Nia']){
    let before,prepared=0,climbed=false,peak=0
    runHumanCase('climb',{name,onFrame:({p,dt})=>{
      const palms=[p.left,p.hand]
      if(p.action?.rungPrep){
        prepared+=dt
        assert.equal(p.y,0)
        if(before)for(const [i,hand] of palms.entries())peak=Math.max(peak,gap(before[i],hand))
      }
      climbed||=p.y>.25
      before=palms.map(p=>({...p}))
    }})
    assert.ok(prepared>.30&&peak<.075&&climbed)
  }
})

test('leg goals keep the opposite footprint, fold within reach and remain measurable across old saves',()=>{
  const {s,p}=scene('Leo',{x:0,y:0,z:0,yaw:0})
  const stage=createStage(s),initial=p.feet.left.contact
  stage.hold('Leo','rightFoot',[.1,1.7,.8])
  for(let i=0;i<80;i++){
    tick(s,dt)
    assert.equal(p.feet.left.contact,initial)
    assert.ok(gap(p.feet.right,p.knees.right)<.51)
  }
  const status=stage.inspect('Leo','rightFoot')
  assert.ok(status.error>.3)
  assert.ok(Math.abs(status.error-gap(status.actual,{x:.1,y:1.7,z:.8}))<1e-8)
  stage.release('Leo');halt(s,'Leo');tick(s,.5)
  const legacy=structuredClone(s),l=legacy.people.Leo
  delete l.gait.contactSeq
  for(const f of Object.values(l.feet)){delete f.contact;delete f.plant}
  upgrade(legacy)
  observeContacts({},l)
  tick(legacy,dt)
  observeContacts({},l)
  const restored=l.feet.left.contact
  Object.assign(l,{x:4,z:-3,yaw:Math.PI});snapPose(legacy,'Leo');tick(legacy,dt)
  assert.notEqual(l.feet.left.contact,restored)
  assert.ok(Math.abs(footAnchor(l.feet.left).x-4)<.2)
})
