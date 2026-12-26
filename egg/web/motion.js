import {Vector3,Quaternion,Euler} from './vendor/three.module.min.js'
import {createArms} from './arms.js'

const V=()=>new Vector3(),Q=()=>new Quaternion(),rad=Math.PI/180
const Y=new Vector3(0,1,0),X=new Vector3(1,0,0)
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const tmp=V(),delta=Q(),euler=new Euler(0,0,0,'YXZ')
const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
function mark(value,fallback){
  return Array.isArray(value)?V().fromArray(value):finite(value)?V().copy(value):fallback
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
    prepare(p,toLocal,hipQ,origin){
      const f=p.feet?.[side],roll=f?.roll||0
      yawQ.setFromAxisAngle(Y,p.yaw-(f?.yaw??p.yaw))
      footQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,roll)).multiply(bind[foot.name])
      if(finite(f))toLocal(ankle,f)
      else ankle.set(.103*sign,0,-.012)
      ankle.sub(tmp.copy(sole).applyQuaternion(footQ))
      toeQ.copy(yawQ).multiply(delta.setFromAxisAngle(X,Math.max(0,roll))).multiply(bind[ball.name])
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      const x=socket.x-ankle.x,z=socket.z-ankle.z
      return ankle.y+Math.sqrt(Math.max(0,reach*reach-x*x-z*z))-(socket.y-origin.y)
    },
    pose(p,toLocal,hipQ,origin){
      socket.copy(offset).applyQuaternion(hipQ).add(origin)
      axis.subVectors(ankle,socket)
      const d=clamp(axis.length(),Math.abs(a-b)+.001,reach)
      axis.normalize()
      const hint=p.knees?.[side],out=p.ground?.54:clamp(p.crouch||0)*.29
      planeQ.identity().slerp(yawQ,.65).multiply(delta.setFromAxisAngle(Y,-sign*out))
      if(finite(hint))toLocal(pole,hint).sub(socket)
      else pole.set(sign*.045,0,-1).applyQuaternion(planeQ)
      pole.addScaledVector(axis,-pole.dot(axis))
      if(pole.lengthSq()<1e-6)pole.copy(previous).addScaledVector(axis,-previous.dot(axis))
      previous.copy(pole.normalize())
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
  const rootInv=root.getWorldQuaternion(Q()).invert()
  for(const [name,b] of Object.entries(bones))bind[name]=b.getWorldQuaternion(Q()).premultiply(rootInv)
  const pelvis=bones.pelvis,parent=pelvis.parent
  const parentInv=parent.getWorldQuaternion(Q()).premultiply(rootInv).invert()
  const legs=[makeLeg(body,-1,bind),makeLeg(body,1,bind)],arms=createArms(body)
  const origin=V(),hipQ=Q(),spineQ=Q(),prevQ=Q(),base=rest.pelvis.at
  const spine=['spine_01','spine_02','spine_03'].map(name=>bones[name])
  const local=Q()
  let scale=1,breath=body.who==='leo'?1.8:0,volume=0
  function toLocal(v,w){return v.copy(w).sub(root.position).applyQuaternion(local).multiplyScalar(1/scale)}
  function update(p,info={}){
    const dt=clamp(info.dt||0,0,.1),m=p.motor||{},j=p.joints||{}
    root.position.set(p.x,p.y,p.z)
    root.rotation.y=-p.yaw;scale=root.scale.x||1
    local.copy(root.quaternion).invert()
    // Small tidal expansion in the upper spine. Holding the breath freezes its current volume.
    if(info.alive!==false&&p.face?.breath!==false){
      breath+=dt*(1.42+.52*(m.drive||0)+.23*(m.left?.effort||0)+.23*(m.right?.effort||0))
      volume=Math.sin(breath)-.12*Math.sin(2*breath)
    }
    const seat=p.sitProgress||0,crouch=p.crouch||0,lean=m.lean||0,spin=m.turn||0
    // A distant working palm draws its shoulder forward. Keep both feet bound to their world contacts.
    let reach=0
    if(!p.brace&&!seat&&!p.ground){
      for(const side of ['left','right']){
        const sign=side==='right'?1:-1,hand=sign>0?p.hand:p.left
        if(!finite(hand)||!(sign>0?p.held||p.lower:p.heldLeft))continue
        toLocal(tmp,hand)
        const d=Math.hypot(tmp.x-sign*.19,tmp.y-1.39+crouch,tmp.z)
        const need=clamp((d-.62)/.30)*clamp((-tmp.z-.29)/.26)
        if(need>Math.abs(reach))reach=sign*need
      }
    }
    const shift=m.shift||0,drop=m.drop||0
    const back=p.ground||p.ride||p.action?.op==='getup'?0:clamp(crouch/.64)*(.194*(1-seat))
    const hipPitch=-.24*lean,hipRoll=-.82*shift
    hipQ.setFromEuler(euler.set(hipPitch,spin,hipRoll)).multiply(bind.pelvis)
    origin.copy(base);origin.x+=shift;origin.z+=back-.18*Math.abs(reach);origin.y-=crouch+drop
    // Lower the hip before solving either knee, so the longer stride can never pull the other foot loose.
    const left=legs[0].prepare(p,toLocal,hipQ,origin),right=legs[1].prepare(p,toLocal,hipQ,origin)
    origin.y=Math.min(origin.y,left,right)
    pelvis.position.copy(origin).sub(base).applyQuaternion(parentInv).add(rest.pelvis.p)
    pelvis.quaternion.multiplyQuaternions(parentInv,hipQ)
    for(const leg of legs)leg.pose(p,toLocal,hipQ,origin)
    const forward=(j.torsoPitch||0)*rad-lean-.24*Math.abs(reach),yaw=-(j.torsoYaw||0)*rad-spin+.32*reach
    const roll=shift*1.25-.10*reach-.16*(m.close||0)+((m.left?.load||0)-(m.right?.load||0))*.012
    prevQ.copy(hipQ)
    for(let i=0;i<3;i++){
      const b=spine[i],t=(i+1)/3
      spineQ.setFromEuler(euler.set(hipPitch+(forward-hipPitch)*t+.012*volume*t,
        spin+(yaw-spin)*t,hipRoll+(roll-hipRoll)*t)).multiply(bind[b.name])
      b.quaternion.copy(prevQ).invert().multiply(spineQ)
      b.position.copy(rest[b.name].p)
      prevQ.copy(spineQ)
    }
    spine[2].updateWorldMatrix(true,false)
    arms.update(p,info)
  }
  return {update}
}
