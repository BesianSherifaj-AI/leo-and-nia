import {trunkPose,spineAngle,supportedHeight} from './motion/posture.js'
import {Vector3,Quaternion,Euler} from './vendor/three.module.min.js'
import {createBeaters,createSpoon} from './motion/props.js'
import {createArms} from './arms.js'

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
  upper.normalize();lower.normalize()
  const sole=mark(marks?.['sole'+k],V().set(0,-at(foot).y,0).applyQuaternion(Q().copy(bind[foot.name]).invert()))
  const offset=V().subVectors(at(hip),at(bones.pelvis)).applyQuaternion(Q().copy(bind.pelvis).invert())
  const socket=V(),ankle=V(),axis=V(),pole=V(),bend=V(),previous=V().set(0,0,-1)
  const thighQ=Q(),shinQ=Q(),footQ=Q(),yawQ=Q(),planeQ=Q(),toeQ=Q()
  function aim(q,dir,base,target){
    q.multiplyQuaternions(planeQ,base)
    tmp.copy(dir).applyQuaternion(planeQ)
    q.premultiply(delta.setFromUnitVectors(tmp,target.normalize()))
  }
  return {
    socket,bend,
    prepare(p,toLocal,hipQ,origin){
      const f=p.feet?.[side],roll=f?.roll||0
      yawQ.setFromAxisAngle(Y,p.yaw-(f?.yaw??p.yaw))
      footQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,roll)).multiply(bind[foot.name])
      if(finite(f))toLocal(ankle,f)
      else ankle.set(.103*sign,0,-.012)
      ankle.sub(tmp.copy(sole).applyQuaternion(footQ))
      toeQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,Math.max(f?.slope||0,roll))).multiply(bind[ball.name])
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      const x=socket.x-ankle.x,z=socket.z-ankle.z
      return ankle.y+Math.sqrt(Math.max(0,reach*reach-x*x-z*z))-(socket.y-origin.y)
    },
    pose(p,toLocal,hipQ,origin,dt){
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      axis.subVectors(ankle,socket)
      const d=clamp(axis.length(),Math.abs(a-b)+.001,reach)
      axis.normalize()
      const hint=p.knees?.[side],floor=p.ground||p.action?.op==='getup'
      // Only turn the knees out as they fold. A change of contact state must not twist a straight leg.
      const out=clamp((p.crouch||0)/.62)*(floor?.54:p.action?.op==='push'?.025:.18)
      // Measure the knee's shortest arc from the turning hips. The route
      // heading can already be across the half-turn while the hips follow.
      if(p.motor?.approach)planeQ.setFromAxisAngle(Y,-p.motor.approach.yaw)
      else planeQ.identity()
      planeQ.slerp(yawQ,.65).multiply(delta.setFromAxisAngle(Y,-sign*out))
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
      if(dt&&floor){
        // Parallel transport across the changing swing plane before limiting
        // rotation about the long axis. This keeps the ankle exactly fixed.
        tmp.copy(previous).addScaledVector(axis,-previous.dot(axis))
        if(tmp.lengthSq()>.05){
          tmp.normalize()
          const angle=Math.atan2(bend.crossVectors(tmp,pole).dot(axis),tmp.dot(pole))
          pole.copy(tmp).applyAxisAngle(axis,clamp(angle*(1-Math.exp(-14*dt)),-6*dt,6*dt))
        }
      }
      previous.copy(pole)
      const along=(a*a-b*b+d*d)/(2*d),depth=Math.sqrt(Math.max(0,a*a-along*along))
      bend.copy(socket).addScaledVector(axis,along).addScaledVector(pole,depth)
      aim(thighQ,upper,bind[hip.name],pole.subVectors(bend,socket))
      aim(shinQ,lower,bind[knee.name],pole.subVectors(ankle,bend))
      hip.quaternion.copy(hipQ).invert().multiply(thighQ)
      knee.quaternion.copy(thighQ).invert().multiply(shinQ)
      foot.quaternion.copy(shinQ).invert().multiply(footQ)
      ball.quaternion.copy(footQ).invert().multiply(toeQ)
    }
  }
}

export function createMotion(body){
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
  const origin=V(),hipQ=Q(),spineQ=Q(),prevQ=Q(),base=rest.pelvis.at
  const spine=['spine_01','spine_02','spine_03'].map(name=>bones[name])
  const beaters=createBeaters(body),spoon=createSpoon(body)
  const local=Q(),posture={},angle={}
  const firm=body.who==='leo'
  let scale=1,breath=firm?1.8:0,volume=0,depth=.5,rate=.5
  function toLocal(v,w){return v.copy(w).sub(root.position).applyQuaternion(local).multiplyScalar(1/scale)}
  function update(p,info={}){
    const dt=clamp(info.dt||0,0,.1),m=p.motor||{}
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
    origin.copy(bodyPose)
    hipQ.setFromEuler(euler.set(hipPitch,spin,hipRoll)).multiply(bind.pelvis)
    // Lower the hip before solving either knee, so the longer stride can never pull the other foot loose.
    const left=legs[0].prepare(p,toLocal,hipQ,origin),right=legs[1].prepare(p,toLocal,hipQ,origin)
    origin.y=supportedHeight(p,bodyPose,left,right)
    pelvis.position.copy(origin).sub(base).applyQuaternion(parentInv).add(rest.pelvis.p)
    pelvis.quaternion.multiplyQuaternions(parentInv,hipQ)
    for(const leg of legs)leg.pose(p,toLocal,hipQ,origin,dt)
    prevQ.copy(hipQ)
    for(let i=0;i<3;i++){
      const b=spine[i]
      spineAngle(bodyPose,i,angle)
      spineQ.setFromEuler(euler.set(angle.x,angle.y,angle.z)).multiply(bind[b.name])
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
    spine[2].updateWorldMatrix(true,false)
    arms.update(p,info)
    beaters(p);spoon(p)
  }
  return {update}
}
