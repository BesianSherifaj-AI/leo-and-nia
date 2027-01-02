import {createAlive} from './motion/alive.js'
import {resumeTargets,shiftShoe} from './motion/targets.js'
import {trunkPose,spineAngle,supportedHeight,separateRoll} from './motion/posture.js'
import {Vector3,Quaternion,Euler} from './vendor/three.module.min.js'
import {createBeaters,createSpoon} from './motion/props.js'
import {createArms} from './arms.js'
import {adultJoints,createJointPass,linkDistance} from './joints.js'

const V=()=>new Vector3(),Q=()=>new Quaternion()
const Y=new Vector3(0,1,0),X=new Vector3(1,0,0)
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const tmp=V(),delta=Q(),euler=new Euler(0,0,0,'YXZ')
const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
function mark(value,fallback){
  return Array.isArray(value)?V().fromArray(value):finite(value)?V().copy(value):fallback
}

// The same skeleton can wear different trousers. Sample the front and back of the
// hip at bind time so a folded leg can settle against the floor without clipping it.
function floorSupport(body){
  const mesh=body.meshes?.find(o=>/^Near_Pants/.test(o.name)||o.name==='Near_Shirt'&&o.geometry.attributes._shorts)
  if(!mesh)return null
  const points=mesh.geometry.attributes.position,hip=body.rest.pelvis.at
  const bind=body.root.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
  const samples=[],depth=[]
  for(let i=0;i<points.count;i++){
    if(mesh.geometry.attributes._shorts?.getX(i)<.5)continue
    tmp.fromBufferAttribute(points,i).applyMatrix4(bind).sub(hip)
    if(Math.abs(tmp.x)>=.21||tmp.y<-.16||tmp.y>=.02)continue
    const row=Math.floor((tmp.y+.16)/.03),col=Math.floor((tmp.x+.21)/.07)
    const k=(row*6+col)*2+(tmp.z>0?1:0)
    if(Math.abs(tmp.z)>(depth[k]||0)){samples[k]=i;depth[k]=Math.abs(tmp.z)}
  }
  const indices=samples.filter(Number.isInteger)
  return ()=>{
    body.bones.pelvis.updateWorldMatrix(true,true)
    mesh.parent.updateWorldMatrix(true,false)
    mesh.updateMatrixWorld(true) // also refresh the inverse bind on a newly placed or resized resident
    let y=body.root.position.y
    for(const i of indices)y=Math.min(y,mesh.getVertexPosition(i,tmp).applyMatrix4(mesh.matrixWorld).y)
    return (body.root.position.y-y)/body.root.scale.x
  }
}

// All solves below are in the root's unscaled frame. Bone rolls come from the file, never a presumed local axis.
function makeLeg(body,sign,bind){
  const side=sign>0?'right':'left',k=sign>0?'_r':'_l'
  const {bones,rest,marks}=body
  const hip=bones['thigh'+k],knee=bones['calf'+k],foot=bones['foot'+k],ball=bones['ball'+k]
  const at=b=>rest[b.name].at
  const upper=V().subVectors(at(knee),at(hip)),lower=V().subVectors(at(foot),at(knee))
  const a=upper.length(),b=lower.length(),reach=a+b-.003
  const near=linkDistance(a,b,adultJoints.knee.x[1])
  upper.normalize();lower.normalize()
  const sole=mark(marks?.['sole'+k],V().set(0,-at(foot).y,0).applyQuaternion(Q().copy(bind[foot.name]).invert()))
  const offset=V().subVectors(at(hip),at(bones.pelvis)).applyQuaternion(Q().copy(bind.pelvis).invert())
  const socket=V(),ankle=V(),axis=V(),pole=V(),bend=V(),previous=V().set(0,0,-1)
  const end=V(),previousAxis=V(),contact=V(),nominal=Q()
  const thighQ=Q(),shinQ=Q(),footQ=Q(),yawQ=Q(),planeQ=Q(),toeQ=Q()
  const ankleAngles=new Euler(0,0,0,'YXZ'),relative=Q(),ankleRange=adultJoints.ankle
  const invFoot=bind[foot.name].clone().invert(),invShin=bind[knee.name].clone().invert()
  const deg=Math.PI/180
  const heel=mark(marks?.['heel'+k],sole),fore=rest[ball.name].p
  const pad=mark(marks?.['ball'+k],V()),height=V()
  let floorY,clearance
  const stop=V()
  function placeAnkle(){
    relative.copy(bind[knee.name]).multiply(delta.copy(shinQ).invert()).multiply(nominal).multiply(invFoot)
    ankleAngles.setFromQuaternion(relative,'YXZ')
    const {x,y,z}=ankleAngles
    ankleAngles.set(clamp(x,ankleRange.x[0]*deg,ankleRange.x[1]*deg),
      clamp(y,ankleRange.y[0]*deg,ankleRange.y[1]*deg),clamp(z,ankleRange.z[0]*deg,ankleRange.z[1]*deg))
    if(x===ankleAngles.x&&y===ankleAngles.y&&z===ankleAngles.z)return false
    footQ.copy(shinQ).multiply(invShin).multiply(relative.setFromEuler(ankleAngles)).multiply(bind[foot.name])
    tmp.copy(sole).applyQuaternion(footQ).negate().add(contact)
    // When the shin reaches dorsiflexion, roll onto the ball of this
    // shoe before solving the other leg. Raising the pelvis instead
    // would drop the whole body as soon as support switches.
    if(floorY!==-Infinity){
      const low=Math.min(height.copy(heel).applyQuaternion(footQ).y,
        height.copy(fore).applyQuaternion(footQ).y+height.copy(pad).applyQuaternion(toeQ).y)
      tmp.y=Math.max(tmp.y,floorY-low)
    }
    if(ankle.distanceToSquared(tmp)<1e-8)return false
    ankle.copy(tmp)
    return true
  }
  function aim(q,dir,base,target){
    q.multiplyQuaternions(planeQ,base)
    tmp.copy(dir).applyQuaternion(planeQ)
    q.premultiply(delta.setFromUnitVectors(tmp,target.normalize()))
  }
  return {
    socket,bend,side,
    get clearance(){return clearance},stop,
    prepare(p,toLocal,hipQ,origin){
      const f=p.feet?.[side],roll=f?.roll||0
      yawQ.setFromAxisAngle(Y,p.yaw-(f?.yaw??p.yaw))
      footQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,roll)).multiply(bind[foot.name])
      if(finite(f))toLocal(ankle,f)
      else ankle.set(.103*sign,0,-.012)
      const transfer=separateRoll(p)
      floorY=!transfer||!f||f.slope||p.ride||p.air?-Infinity:ankle.y+(f.pivot||0)*Math.sin(roll)/(body.root.scale.x||1)
      clearance=0
      contact.copy(ankle);nominal.copy(footQ)
      ankle.sub(tmp.copy(sole).applyQuaternion(footQ))
      toeQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,Math.max(f?.slope||0,roll))).multiply(bind[ball.name])
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      const x=socket.x-ankle.x,z=socket.z-ankle.z
      return ankle.y+Math.sqrt(Math.max(0,reach*reach-x*x-z*z))-(socket.y-origin.y)
    },
    pose(p,toLocal,hipQ,origin,dt,iteration=0){
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      axis.subVectors(ankle,socket)
      const length=axis.length(),d=clamp(length,near,reach)
      if(length>1e-8)axis.multiplyScalar(1/length)
      else axis.set(0,-1,0)
      end.copy(socket).addScaledVector(axis,d)
      const hint=p.knees?.[side],floor=p.ground||p.action?.op==='getup'&&p.action.riseFloor!==false
      // Only turn the knees out as they fold. A change of contact state must not twist a straight leg.
      const out=clamp((p.crouch||0)/.62)*(floor?.54:p.action?.op==='push'?.025:.18)
      // Measure the knee's shortest arc from the turning hips. The route
      // heading can already be across the half-turn while the hips follow.
      const heading=-(p.motor?.approach?.yaw||0)
      const angle=p.yaw-(p.feet?.[side]?.yaw??p.yaw)-heading
      const travel=p.action?.op==='blocks'?.42:.72
      // Turn over a loaded, deeply bent knee from the hips. A wide
      // swing of the knee about the planted ankle strains the pivot.
      // A backwards heading has no preferred swivel. Fade through the
      // centre instead of flipping the knee at the angle wrap.
      const offsetAngle=Math.atan2(Math.sin(angle),Math.max(.07,Math.cos(angle)))
      const swivel=clamp(offsetAngle*(p.action?.op==='blocks'?.30:.65),-travel,travel)
      planeQ.setFromAxisAngle(Y,heading+swivel-sign*out)
      pole.set(sign*.045,0,-1).applyQuaternion(planeQ)
      pole.addScaledVector(axis,-pole.dot(axis))
      if(finite(hint)){
        toLocal(tmp,hint).sub(socket)
        tmp.addScaledVector(axis,-tmp.dot(axis))
        // A new floor contact publishes folded-knee hints even while the leg is almost straight.
        // Keep the planted orientation through that singularity, then follow the bend as it loads.
        const t=floor||p.sitProgress?clamp((p.crouch||0)/.19):p.motor?.stool?clamp(p.motor.stool/.46):1
        if(tmp.lengthSq()>1e-6)pole.normalize().lerp(tmp.normalize(),t*t*(3-2*t))
      }
      // On the floor, the ankle can rise above the hip. The horizontal
      // forward pole then flips sign. Keep knee flexion toward the ceiling.
      if(floor&&axis.z<-.18){
        const up=tmp.set(sign*(.34-.24*(p.recline||0)),1,0)
        up.addScaledVector(axis,-up.dot(axis)).normalize()
        pole.normalize().lerp(up,clamp((-axis.z-.18)/.45)*clamp((p.crouch||0)/.45))
      }
      if(pole.lengthSq()<1e-6)pole.copy(previous).addScaledVector(axis,-previous.dot(axis))
      pole.normalize()
      if(dt&&floor&&previousAxis.lengthSq()>.5){
        // Parallel transport across the changing swing plane before limiting
        // rotation about the long axis. This keeps the ankle exactly fixed.
        tmp.copy(previous).applyQuaternion(delta.setFromUnitVectors(previousAxis,axis))
        tmp.addScaledVector(axis,-tmp.dot(axis))
        if(tmp.lengthSq()>.05){
          tmp.normalize()
          const angle=Math.atan2(bend.crossVectors(tmp,pole).dot(axis),tmp.dot(pole))
          pole.copy(tmp).applyAxisAngle(axis,clamp(angle*(1-Math.exp(-14*dt)),-6*dt,6*dt))
        }
      }
      const along=(a*a-b*b+d*d)/(2*d),depth=Math.sqrt(Math.max(0,a*a-along*along))
      bend.copy(socket).addScaledVector(axis,along).addScaledVector(pole,depth)
      aim(thighQ,upper,bind[hip.name],end.subVectors(bend,socket))
      end.copy(socket).addScaledVector(axis,d).sub(bend)
      aim(shinQ,lower,bind[knee.name],end)
      // The ankle centre moves around a planted shoe as the shin flexes.
      // Re-solve from that centre instead of rotating a solved foot loose.
      if(iteration<3&&placeAnkle())return this.pose(p,toLocal,hipQ,origin,dt,iteration+1)
      if(floorY!==-Infinity){
        const low=Math.min(height.copy(heel).applyQuaternion(footQ).y,
          height.copy(fore).applyQuaternion(footQ).y+height.copy(pad).applyQuaternion(toeQ).y)
        clearance=Math.max(0,floorY-low+height.copy(sole).applyQuaternion(footQ).y-contact.y)
      }
      stop.copy(axis).multiplyScalar(d-length)
      previous.copy(pole)
      previousAxis.copy(axis)
      hip.quaternion.copy(hipQ).invert().multiply(thighQ)
      knee.quaternion.copy(thighQ).invert().multiply(shinQ)
      foot.quaternion.copy(shinQ).invert().multiply(footQ)
      ball.quaternion.copy(footQ).invert().multiply(toeQ)
    }
  }
}

// An atomic footprint survives snapshot blending. Roll only around this
// footprint, even when the two packets straddle an entire swing.
function stance(f){
  if(f?.support!==1||!f.plant)return f
  const [x,y,z,yaw,slope]=f.plant,pivot=f.pivot||0,roll=f.roll||0
  const d=pivot*(Math.cos(slope)-Math.cos(roll))
  const a=x+Math.sin(yaw)*d,b=y+pivot*(Math.sin(slope)-Math.sin(roll)),c=z-Math.cos(yaw)*d
  if(Math.abs(a-f.x)+Math.abs(b-f.y)+Math.abs(c-f.z)+Math.abs(yaw-f.yaw)<1e-7)return f
  return {...f,x:a,y:b,z:c,yaw,slope}
}
export function createMotion(body,{defer=false}={}){
  const {root,bones,rest}=body,bind={}
  root.updateWorldMatrix(true,true)
  const rootInv=root.getWorldQuaternion(Q()).invert(),bindScale=V()
  // Only these chains are solved in absolute space. Read the propagated
  // matrices once instead of visiting the parents of every face and hand joint.
  for(const name of ['pelvis','spine_01','spine_02','spine_03','thigh_l','thigh_r',
    'calf_l','calf_r','foot_l','foot_r','ball_l','ball_r']){
    const q=bind[name]=Q()
    bones[name].matrixWorld.decompose(tmp,q,bindScale)
    q.premultiply(rootInv)
  }
  const pelvis=bones.pelvis,parent=pelvis.parent
  const parentInv=parent.getWorldQuaternion(Q()).premultiply(rootInv).invert()
  const legs=[makeLeg(body,-1,bind),makeLeg(body,1,bind)],arms=createArms(body,legs),support=floorSupport(body)
  const limit=createJointPass(body)
  const predictDigit=(bone,hold)=>limit.predictDigit(bone,elapsed,session,hold)
  let previousTime,session,elapsed,framePose,input
  function finish(p,info){
    limit(elapsed,info.s?.session,framePose||p,'distal')
    if(framePose!==input){input.hand=framePose.hand;input.left=framePose.left}
    arms.contacts?.(p,predictDigit)
    limit(elapsed,info.s?.session,framePose||p,'digits')
    beaters(p);spoon(p)
    // A Studio test changes only the displayed digits, after normal grip and contact solving.
    if(p.jointPreview)arms.preview(p.jointPreview)
  }
  const origin=V(),hipQ=Q(),spineQ=Q(),prevQ=Q(),base=rest.pelvis.at
  const hipFrame=Q(),oldHip=Q(),direction=V()
  let shared=0
  function shareHipPitch(posture,dt){
    // The pelvis tilts between the two femurs. An extended trailing leg
    // calls for anterior tilt before the planted shoe runs out of reach.
    hipFrame.copy(bind.pelvis).multiply(delta.copy(hipQ).invert())
    let low=-.38,high=.38
    for(const leg of legs){
      direction.subVectors(leg.bend,leg.socket).applyQuaternion(hipFrame)
      const flex=Math.atan2(-direction.z,-direction.y)
      low=Math.max(low,flex-adultJoints.hip.x[1]*Math.PI/180)
      high=Math.min(high,flex-adultJoints.hip.x[0]*Math.PI/180)
    }
    const pitch=low<=0&&high>=0?0:clamp(low>high?(low+high)/2:low>0?low:high,-.38,.38)
    // The trunk rides on this tilt. A leg that is straight for one frame
    // must not nod the head.
    shared=dt?shared+(pitch-shared)*(1-Math.exp(-dt*22)):pitch
    if(Math.abs(shared)<1e-5){shared=0;return}
    oldHip.copy(hipQ)
    posture.hipPitch+=shared
    hipQ.setFromEuler(euler.set(posture.hipPitch,posture.spin,posture.hipRoll)).multiply(bind.pelvis)
    delta.copy(hipQ).invert().multiply(oldHip)
    bones.thigh_l.quaternion.premultiply(delta)
    bones.thigh_r.quaternion.premultiply(delta)
    pelvis.quaternion.multiplyQuaternions(parentInv,hipQ)
  }
  const spine=['spine_01','spine_02','spine_03'].map(name=>bones[name])
  const beaters=createBeaters(body),spoon=createSpoon(body)
  const local=Q(),posture={},angle={}
  const firm=body.who==='leo'
  const alive=createAlive(body.who||'')
  let scale=1,breath=firm?1.8:0,volume=0,depth=.5,rate=.5
  function toLocal(v,w){return v.copy(w).sub(root.position).applyQuaternion(local).multiplyScalar(1/scale)}
  function update(p,info={}){
    resumeTargets(p)
    input=p
    const now=info.s?.time,world=info.s?.session
    const delta=world===session?now-previousTime:NaN
    previousTime=now;session=world
    elapsed=Number.isFinite(delta)&&(delta>0||defer&&delta===0)?delta:Math.max(0,info.dt||0)
    const dt=Math.min(elapsed,.25),m=p.motor||{}
    if(info.alive===false&&info.dt===0)elapsed=null
    if(p.poseOrigin&&p.poseCut!==p.poseOrigin[0]){
      // A short teleport may stay within the normal interpolation radius.
      // The root, like a footprint, has one discrete destination.
      const [,x,y,z,yaw]=p.poseOrigin
      p={...p,x,y,z,yaw}
    }
    if(p.feet){
      const left=stance(p.feet.left),right=stance(p.feet.right)
      if(left!==p.feet.left||right!==p.feet.right)p={...p,feet:{left,right}}
    }
    framePose=p
    root.position.set(p.x,p.y,p.z)
    root.rotation.y=-p.yaw;scale=root.scale.x||1
    local.copy(root.quaternion).invert()
    // Small tidal expansion in the upper spine. Half is the measured resting pace.
    if(dt&&info.alive!==false){
      const ease=1-Math.exp(-dt*4)
      const targetDepth=Number.isFinite(p.face?.breathDepth)?clamp(p.face.breathDepth):.5
      const targetRate=Number.isFinite(p.face?.breathRate)?clamp(p.face.breathRate):.5
      depth+=(targetDepth-depth)*ease
      rate+=(targetRate-rate)*ease
      if(p.face?.breath!==false){
        breath+=dt*(1.42+.52*(m.drive||0)+.23*(m.left?.effort||0)+.23*(m.right?.effort||0))*(.65+.7*rate)
        volume=(Math.sin(breath)-.12*Math.sin(2*breath))*(.65+.7*depth)
      }
    }
    info.breathVolume=volume
    const bodyPose=trunkPose(p,firm,!!body.model?.userData.fit,base,scale,volume,posture)
    const {hipPitch,spin,hipRoll,fall}=bodyPose
    const life=info.life=alive(p,info,dt,volume)
    origin.copy(bodyPose)
    origin.x+=life.x;origin.z+=life.z
    hipQ.setFromEuler(euler.set(hipPitch,spin,hipRoll)).multiply(bind.pelvis)
    // Lower the hip before solving either knee, so the longer stride can never pull the other foot loose.
    const left=legs[0].prepare(p,toLocal,hipQ,origin),right=legs[1].prepare(p,toLocal,hipQ,origin)
    origin.y=supportedHeight(p,bodyPose,left,right)
    pelvis.position.copy(origin).sub(base).applyQuaternion(parentInv).add(rest.pelvis.p)
    pelvis.quaternion.multiplyQuaternions(parentInv,hipQ)
    for(const leg of legs)leg.pose(p,toLocal,hipQ,origin,dt)
    shareHipPitch(bodyPose,p.fall||p.ground||p.action?.op==='draw'||p.lower||p.action?.op==='getup'?0:dt)
    prevQ.copy(hipQ)
    for(let i=0;i<3;i++){
      const b=spine[i]
      spineAngle(bodyPose,i,angle)
      const give=(i+1)/3
      spineQ.setFromEuler(euler.set(angle.x+give*life.lean+(i===2?life.chest:0),angle.y+give*life.twist,angle.z+give*life.roll)).multiply(bind[b.name])
      b.quaternion.copy(prevQ).invert().multiply(spineQ)
      b.position.copy(rest[b.name].p)
      prevQ.copy(spineQ)
    }
    if(support&&origin.y<.13&&(p.ground||fall||p.action?.op==='getup')){
      // Stop at cloth contact or full leg extension. Keep the feet bound on the second solve.
      const lift=Math.min(support(),.045,left-origin.y,right-origin.y)
      if(lift>0){
        origin.y+=lift
        pelvis.position.copy(origin).sub(base).applyQuaternion(parentInv).add(rest.pelvis.p)
        for(const leg of legs)leg.pose(p,toLocal,hipQ,origin,dt)
      }
    }
    for(const leg of legs){
      const f=p.feet?.[leg.side]
      if(!f||leg.clearance<.00001&&(f.support===1||leg.stop.lengthSq()<1e-10))continue
      const lift=leg.clearance*scale
      // Re-plan the ankle goal from the constrained rocker and reach,
      // leaving both horizontal axes pinned for a loaded sole.
      tmp.set(0,0,0)
      if(f.support!==1)tmp.copy(leg.stop).multiplyScalar(scale).applyQuaternion(root.quaternion)
      shiftShoe(p,leg.side,tmp.x,tmp.y+lift,tmp.z,lift)
    }
    limit(elapsed,world,p,'base')
    if(input!==p)input.feet=p.feet
    spine[2].updateWorldMatrix(true,false)
    arms.update(p,{dt,predictDigit})
    if(!defer){
      if(body.update)body.settle?.(p)
      finish(p,info)
    }
  }
  return {update,finish}
}
