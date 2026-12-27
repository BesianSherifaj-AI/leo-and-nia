import {Vector3,Quaternion,Euler} from './vendor/three.module.min.js'
import {createBeaters,createSpoon} from './motion/props.js'
import {createArms} from './arms.js'

const V=()=>new Vector3(),Q=()=>new Quaternion(),rad=Math.PI/180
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
      planeQ.identity().slerp(yawQ,.65).multiply(delta.setFromAxisAngle(Y,-sign*out))
      pole.set(sign*.045,0,-1).applyQuaternion(planeQ)
      pole.addScaledVector(axis,-pole.dot(axis))
      if(finite(hint)){
        toLocal(tmp,hint).sub(socket)
        tmp.addScaledVector(axis,-tmp.dot(axis))
        // A new floor contact publishes folded-knee hints even while the leg is almost straight.
        // Keep the planted orientation through that singularity, then follow the bend as it loads.
        const t=floor||p.sitProgress?clamp((p.crouch||0)/.19):1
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
          pole.copy(tmp).applyAxisAngle(axis,clamp(angle,-6*dt,6*dt))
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
  const local=Q()
  const firm=body.who==='leo'
  let scale=1,breath=firm?1.8:0,volume=0
  function toLocal(v,w){return v.copy(w).sub(root.position).applyQuaternion(local).multiplyScalar(1/scale)}
  function update(p,info={}){
    const dt=clamp(info.dt||0,0,.1),m=p.motor||{},j=p.joints||{}
    root.position.set(p.x,p.y,p.z)
    root.rotation.y=-p.yaw;scale=root.scale.x||1
    local.copy(root.quaternion).invert()
    // Small tidal expansion in the upper spine. Holding the breath freezes its current volume.
    if(dt&&info.alive!==false&&p.face?.breath!==false){
      breath+=dt*(1.42+.52*(m.drive||0)+.23*(m.left?.effort||0)+.23*(m.right?.effort||0))
      volume=Math.sin(breath)-.12*Math.sin(2*breath)
    }
    info.breathVolume=volume
    const cycle=m.cycle
    const seat=p.sitProgress||m.stool||0,crouch=p.crouch||0,lean=m.lean||0
    // Hinge at the hips over a low keyboard. The hands already fade out
    // for the worker's next action and the feet keep their world contacts.
    const typing=!seat&&!crouch&&!p.ground&&(m.instrument==='keyboard'||m.instrument==='desk'&&p.action?.standing)
    const desk=typing?Math.max(m.left?.keyed||0,m.right?.keyed||0):0
    const hinge=desk*Math.max(0,(firm?.43:.34)-lean-(cycle?.reach||0))
    const fall=clamp(m.fall||0),tip=m.fallRoll||0,pose=m.pose
    // The worker already blends out the standing weight bias while moving or doing precise work.
    const weight=pose?.weight||0,loose=(pose?.relax||0)*(pose?.stance||0)
    const spin=(m.turn||0)-.055*weight
    // A distant working palm draws its shoulder forward. Keep both feet bound to their world contacts.
    let reach=0,overhead=0
    if(!p.brace&&!seat&&!p.ground){
      for(const side of ['left','right']){
        const sign=side==='right'?1:-1,hand=sign>0?p.hand:p.left
        // The shoulder must already be forward when the fingers close.
        // Starting this solve only at ownership transfer jerks both knees.
        const taking=p.action?.op==='take'&&!p.action.both&&(p.action.hand||'right')===side
        if(!finite(hand)||!taking&&!(sign>0?p.held||p.lower:p.heldLeft))continue
        toLocal(tmp,hand)
        const d=Math.hypot(tmp.x-sign*.19,tmp.y-1.39+crouch,tmp.z)
        const need=clamp((d-.62)/.30)*clamp((-tmp.z-.29)/.26)
        if(need>Math.abs(reach)){
          reach=sign*need
          overhead=need*clamp((tmp.y-1.68)/.26)
        }
      }
    }
    // Carry the taller rib cage over the loaded foot. Use the worker's
    // weight and stance so a stride, a reach or a deliberate lean wins.
    const balance=firm&&body.model?.userData.fit?loose*weight:0
    const shift=(m.shift||0)+.018*balance,drop=(m.drop||0)+.008*Math.abs(balance)
    const back=p.ground||p.ride||p.action?.op==='getup'?0:clamp(crouch/.64)*(.194*(1-seat))
    // The supporting hip is high, the free knee folds and the shoulders counter-rotate.
    // Under a push the pelvis follows the falling trunk, then levels against the ground.
    const hipPitch=-(.24+.23*fall+.65*(p.recline||0))*lean-.045*loose-.68*hinge
    const hipRoll=-.82*shift*(1-fall)+.14*weight-.30*tip+(cycle?.bank||0)
    hipQ.setFromEuler(euler.set(hipPitch,spin,hipRoll)).multiply(bind.pelvis)
    origin.copy(base);origin.x+=shift;origin.y-=crouch+drop
    // The ground flag changes before the hips move. Follow the actual
    // descent in both directions so the height correction never snaps.
    const floor=p.ground||p.action?.op==='getup'?clamp(crouch/.62):0
    origin.y-=(base.y-.91)*Math.max(seat,floor)
    origin.z+=back-.18*Math.abs(reach)-.019*overhead-(m.advance||0)+.0015*volume*loose+.17*hinge
    // Lower the hip before solving either knee, so the longer stride can never pull the other foot loose.
    const left=legs[0].prepare(p,toLocal,hipQ,origin),right=legs[1].prepare(p,toLocal,hipQ,origin)
    // Blend the two reach bounds through double support. A hard switch
    // between almost extended legs creates a visible snap in the shin.
    const envelope=(x,y)=>Math.min(x,y)-Math.max(0,.024-Math.abs(x-y))**2/.096
    origin.y=m.drive>.2&&!seat&&!floor&&!p.air&&!p.ride&&!p.crouch?
      envelope(envelope(origin.y,left),right):Math.min(origin.y,left,right)
    pelvis.position.copy(origin).sub(base).applyQuaternion(parentInv).add(rest.pelvis.p)
    pelvis.quaternion.multiplyQuaternions(parentInv,hipQ)
    for(const leg of legs)leg.pose(p,toLocal,hipQ,origin,dt)
    const forward=(j.torsoPitch||0)*rad*(1-fall)-lean-.24*Math.abs(reach)+(cycle?.nod||0)-(cycle?.reach||0)-hinge
    const yaw=-(j.torsoYaw||0)*rad*(1-fall)-spin+.32*reach+(cycle?.twist||0)
    const roll=shift*1.25*(1-fall)-.16*weight+.043*balance-tip-.10*reach-.16*(m.close||0)+((m.left?.load||0)-(m.right?.load||0))*.012
    prevQ.copy(hipQ)
    for(let i=0;i<3;i++){
      const b=spine[i],t=(i+1)/3
      // Distribute the curve around the lower back and rib cage, leaving the neck free for gaze.
      const arch=i===0?1:i===1?.54:0
      const pitch=hipPitch+(forward-hipPitch)*t+loose*((firm?.082:.102)*arch-.046*t)
      const bank=hipRoll+(roll-hipRoll)*t+.078*weight*arch
      spineQ.setFromEuler(euler.set(pitch+.012*volume*t,
        spin+(yaw-spin)*t,bank)).multiply(bind[b.name])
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
