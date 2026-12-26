import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {Vector3,Quaternion} from '../web/vendor/three.module.min.js'
import {createArms} from '../web/arms.js'
import {createMotion} from '../web/motion.js'
import {createWorld,tick,enqueue,snapPose} from '../web/engine.js'
import {loadRig} from './rig.mjs'

// Optional first argument points at an alternate directory of production GLBs.
const from=process.argv[2]?pathToFileURL(process.argv[2]+'/'):undefined
const dt=1/60,v=(...a)=>new Vector3(...a),keys=['_l','_r']
const at=bone=>v().setFromMatrixPosition(bone.matrixWorld)
function measure({bones,rest,root,marks},p){
  root.updateMatrixWorld(true)
  let max=0
  for(const k of keys){
    const hand=bones['hand'+k],target=k==='_l'?p.left:p.hand
    const palm=at(hand).lerp(at(bones['middle_01'+k]),.5)
    max=Math.max(max,palm.distanceTo(target))
    if(marks['palm'+k])max=Math.max(max,v(...marks['palm'+k]).applyMatrix4(hand.matrixWorld).distanceTo(target))
    for(const name of ['upperarm','lowerarm','hand']){
      const b=bones[name+k],length=rest[b.name].p.length()*root.scale.x
      assert.ok(Math.abs(at(b).distanceTo(at(b.parent))-length)<1e-6,b.name+' changed length')
    }
  }
  return max
}

for(const who of ['leo','nia']){
  test(who+' · lowered shoulders, soft elbows and gravity at rest, even before the first tick',async t=>{
    const b=await loadRig(who,from),motion=createMotion(b),s=createWorld(),name=who==='leo'?'Leo':'Nia'
    const p=s.people[name],bends=[]
    Object.assign(p,{x:0,z:2.2,yaw:0});snapPose(s,name)
    function pose(){
      motion.update(p,{dt:0,alive:false,s,name})
      b.root.updateMatrixWorld(true)
      return keys.map(k=>{
        const a=at(b.bones['upperarm'+k]),e=at(b.bones['lowerarm'+k]),w=at(b.bones['hand'+k])
        const upper=e.clone().sub(a),lower=w.clone().sub(e)
        assert.ok(a.y-e.y>.25&&e.y-w.y>.19,'arm must hang down from the shoulder')
        assert.ok(Math.abs(w.x-a.x)<.10,'wrist should stay near the thigh')
        return {height:a.y,bend:upper.angleTo(lower)*180/Math.PI}
      })
    }
    for(const {height,bend} of pose()){
      assert.ok(height<1.38&&height>1.33)
      assert.ok(bend>8&&bend<34,'elbow flexion '+bend)
      bends.push(bend.toFixed(1))
    }
    assert.ok(measure(b,p)<.015)
    t.diagnostic('resting elbow flexion in degrees, left and right '+bends.join(', '))
    const rest=relax=>{
      p.posture={weight:0,lean:0,relax};snapPose(s,name)
      return pose()[0]
    }
    const upright=rest(0),loose=rest(1)
    assert.ok(upright.height-loose.height>.012)
    assert.ok(upright.bend>loose.bend)
    delete p.hand;delete p.left
    pose()
  })

  test(who+' · a palm without an orientation follows the forearm across the chest',async t=>{
    const b=await loadRig(who,from),motion=createMotion(b),s=createWorld(true),p=s.people.Leo
    enqueue(s,'Leo',[{op:'move',name:'across',keys:[
      {t:0,values:{torsoYaw:-18,right:[-.18,.08,.28]}},
      {t:.5,values:{torsoYaw:12,right:[.32,.2,.38]}}
    ]}])
    let worst=0,turn=0,previous,crossed=false
    for(let i=0;i<105;i++){
      tick(s,dt);motion.update(p,{dt,alive:true,s,name:'Leo'})
      assert.ok(measure(b,p)<.015)
      const arm=b.bones.lowerarm_r,hand=b.bones.hand_r,w=at(hand)
      const angle=w.clone().sub(at(arm)).angleTo(at(b.bones.middle_01_r).sub(w))
      const q=hand.getWorldQuaternion(new Quaternion())
      if(previous)turn=Math.max(turn,q.angleTo(previous))
      previous=q;worst=Math.max(worst,angle)
      if(p.hand.x<-.16)crossed=true
    }
    assert.ok(crossed&&worst<.75&&turn<.48,'bend '+worst+' turn '+turn)
    t.diagnostic('max wrist bend '+(worst*180/Math.PI).toFixed(1)+' degrees')
  })

  test(who+' · real worker gait, two reaches, gesture, release and crouch',async t=>{
    const b=await loadRig(who,from),motion=createMotion(b),s=createWorld(true),p=s.people.Leo
    let max=0,frames=0,left=0,right=0
    function run(n){
      for(let i=0;i<n;i++){
        tick(s,dt);motion.update(p,{dt,alive:true,s,name:'Leo'})
        max=Math.max(max,measure(b,p));frames++
        left=Math.max(left,p.left.y);right=Math.max(right,p.hand.y)
      }
    }
    enqueue(s,'Leo',[{op:'walk',amount:2}]);run(170)
    assert.ok(p.z< -1.95)
    for(const target of ['left','right']){
      enqueue(s,'Leo',[{op:'raise',target,amount:1.97}]);run(130)
    }
    assert.ok(left>1.95&&right>1.95)
    p.gesture={right:{at:[.31,.14,.38],palm:'up',fingers:[.7,.05,.38,.6,.9],spread:.37}}
    run(60);assert.ok(p.motor.right.normal.y>.9)
    p.gesture=null;run(45)
    enqueue(s,'Leo',[{op:'crouch',amount:.55},{op:'crouch',amount:0}]);run(110)
    t.diagnostic(frames+' frames, worst palm error '+(max*1000).toFixed(4)+' mm')
    assert.ok(max<.015)
  })

  test(who+' · resized arms, world-space grip and continuous palm roll',async()=>{
    const b=await loadRig(who,from),arms=createArms(b),{bones,root,rest}=b
    const p={held:'pen',yaw:1.34,motor:{right:{normal:v()},left:{normal:v()}}}
    root.position.set(.37,.26,-1.14);root.rotation.y=-p.yaw
    for(const scale of [.84,1.17]){
      root.scale.setScalar(scale);root.updateMatrixWorld(true)
      p.hand=root.localToWorld(v(.31,1.17,-.35));p.left=root.localToWorld(v(-.31,.9,-.12))
      const prior={}
      for(let i=0;i<=240;i++){
        const angle=i*Math.PI/120
        p.motor.right.normal.set(-Math.cos(angle),Math.sin(angle),0).applyQuaternion(root.quaternion)
        p.motor.left.normal.set(1,0,0).applyQuaternion(root.quaternion)
        bones.spine_03.quaternion.copy(rest.spine_03.q);bones.spine_03.rotateY(.13*Math.sin(angle))
        bones.spine_03.updateWorldMatrix(true,false)
        arms.update(p,{dt});assert.ok(measure(b,p)<1e-6)
        for(const id of ['upperarm_r','lowerarm_r','hand_r','lowerarm_twist_r','upperarm_twist_r']){
          if(!bones[id])continue
          const q=bones[id].getWorldQuaternion(new Quaternion())
          if(i)assert.ok(prior[id].angleTo(q)<.42,id+' discontinuity on frame '+i)
          prior[id]=q
        }
      }
    }
  })

  test(who+' · palms remain on the cube during lift and carry',async t=>{
    const b=await loadRig(who,from),motion=createMotion(b),s=createWorld(),p=s.people.Leo
    Object.assign(p,{x:0,z:0,yaw:0})
    Object.assign(s.items.cube,{x:0,y:.26,z:-.54})
    snapPose(s,'Leo')
    enqueue(s,'Leo',[{op:'take',target:'cube'},{op:'walk',amount:1.5}])
    let worst=0
    for(let i=0;i<210;i++){
      tick(s,dt);motion.update(p,{dt,alive:true,s,name:'Leo'})
      worst=Math.max(worst,measure(b,p))
      if(p.held==='cube'){
        for(const k of keys){
          const c=at(b.bones['hand'+k]).lerp(at(b.bones['middle_01'+k]),.5)
          const face=v().copy(s.items.cube);face.x+=k==='_r' ? .26 : -.26
          assert.ok(c.distanceTo(face)<.015)
        }
      }
    }
    assert.equal(p.held,'cube');assert.ok(p.z< -1.45&&worst<.015)
    t.diagnostic('210 frames, worst palm error '+(worst*1000).toFixed(4)+' mm')
  })

  test(who+' · independent curls, opposition, legacy joints and spread',async()=>{
    const b=await loadRig(who,from),arms=createArms(b),{bones}=b
    const curl={thumb:0,index:0,middle:0,ring:0,pinky:0}
    const p={hand:v(.3,1.14,-.36),left:v(-.3,.9,-.12),motor:{right:{curl,spread:0}}}
    const angle=(key,i=1)=>bones[key+'_0'+i+'_r'].quaternion.clone()
    arms.update(p)
    const start=Object.fromEntries(Object.keys(curl).map(k=>[k,angle(k)]))
    for(const key of Object.keys(curl)){
      const pip=angle(key,2),tip=angle(key,3)
      curl[key]=1;arms.update(p)
      for(const k of Object.keys(curl))assert.equal(start[k].angleTo(angle(k))>.15,k===key)
      assert.ok(pip.angleTo(angle(key,2))>.15&&tip.angleTo(angle(key,3))>.15)
      assert.ok(measure(b,p)<1e-6)
      curl[key]=0;arms.update(p)
    }
    p.motor.right.spread=1;arms.update(p)
    assert.ok(start.pinky.angleTo(angle('pinky'))>.25)
    delete p.motor;p.joints={rightHand:0,rightIndex:90};arms.update(p)
    assert.ok(start.index.angleTo(angle('index'))>1&&start.middle.angleTo(angle('middle'))<.02)
    assert.ok(measure(b,p)<1e-6)
  })
}
