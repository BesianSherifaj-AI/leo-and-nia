// Bind the legacy portrait library to the Studio body's already-fitted rest space.
// No cached geometry or reference inverse matrix is changed.
import {Matrix4,Quaternion,Color,Vector3} from './vendor/three.module.min.js'

export function fitPortrait(skeleton,portrait,fit){
  const scale=fit.portraitScale
  const rest=new Matrix4().makeScale(scale,scale,scale).setPosition(...fit.portraitOffset)
  const bones=skeleton.bones
  const mapped=skeleton.boneInverses.map(m=>m.clone().multiply(rest))
  // The globes sit in the portrait, so their bind comes from the portrait too.
  // The body's own eye joints may lie several millimetres away from its lids.
  const head=skeleton.byName.head,resize=new Matrix4().makeScale(scale,scale,scale),carry=new Matrix4().copy(resize)
  for(const rig of new Set(portrait?.meshes?.map(m=>m.skeleton).filter(Boolean))){
    const own=rig.boneInverses,at=rig.bones.indexOf(head)
    if(at>=0)carry.copy(own[at]).invert().premultiply(mapped[bones.indexOf(head)])
    rig.boneInverses=rig.bones.map((b,i)=>b.name==='eye_l'||b.name==='eye_r'?own[i].clone().premultiply(resize):mapped[bones.indexOf(b)]||own[i])
  }
  for(const key of ['eye_l','eye_r']){
    const eye=skeleton.byName[key]
    if(!eye||!portrait?.meshes?.some(m=>m.skeleton))continue
    eye.position.applyMatrix4(carry)
    skeleton.rest[key].p.copy(eye.position)
    skeleton.root.worldToLocal(eye.getWorldPosition(skeleton.rest[key].at))
  }
  // The groom was authored in the same frame as the portrait.
  return {...skeleton,boneInverses:mapped}
}

export function thighRoll(bones,rest){
  const sides=['_l','_r'].map(k=>{
    const thigh=bones['thigh'+k],soft=bones['soft_thigh'+k]
    const axis=rest['calf'+k].p.clone().normalize()
    const start=rest[thigh.name].q.clone().invert(),bind=rest[soft.name].q
    const delta=new Quaternion()
    return ()=>{
      delta.multiplyQuaternions(start,thigh.quaternion)
      const along=axis.x*delta.x+axis.y*delta.y+axis.z*delta.z
      const angle=2*Math.atan2(along*Math.sign(delta.w),Math.abs(delta.w))
      // Release twist close to the socket. The knee still follows the full
      // thigh rotation and soft.js retains control of the translation.
      soft.quaternion.setFromAxisAngle(axis,-.56*angle).multiply(bind)
    }
  })
  return ()=>{sides[0]();sides[1]()}
}

export function sportsLayer(o){
  if(!o.geometry.hasAttribute('_shorts'))return
  const m=o.material,compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  if(m.userData.shorts)return
  const shorts=m.userData.shorts={value:new Color('#374153')}
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.shortsTone=shorts
    shader.vertexShader='attribute float _shorts; varying float isShorts;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nisShorts=_shorts;')
    shader.fragmentShader='uniform vec3 shortsTone; varying float isShorts;\n'+shader.fragmentShader
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4(mix(diffuse,shortsTone,isShorts),opacity);')
  }
  m.customProgramCacheKey=()=>key+'-studioCloth'
}

// Free hands hang relative to the fitted shoulder. A working palm, an
// explicit pole, a held object or a gesture always belongs to the IK solver.
export function restingArms(bones,rest,marks){
  const settle=['_l','_r'].map((k,index)=>{
    const clav=bones['clavicle'+k],a=bones['upperarm'+k],b=bones['lowerarm'+k],hand=bones['hand'+k]
    const side=index?'right':'left',sign=index?1:-1
    const inverse=clav.parent.getWorldQuaternion(new Quaternion()).invert()
    const axis=new Vector3(0,0,sign).applyQuaternion(inverse)
    const bindUp=new Vector3(0,1,0).applyQuaternion(inverse)
    const start=rest[clav.name].q
    const arm=start.clone().multiply(rest[a.name].q)
    const fore=arm.clone().multiply(rest[b.name].q)
    const palm=fore.clone().multiply(rest[hand.name].q)
    const to=new Vector3(),direction=new Vector3(),q=new Quaternion()
    const target=(rotation,local,x,z)=>{
      direction.copy(local).applyQuaternion(rotation).normalize()
      to.set(sign*x,-1,z).normalize().applyQuaternion(inverse)
      return rotation.premultiply(q.setFromUnitVectors(direction,to))
    }
    const narrow=rest[a.name].at.y<1.37
    // Allow for the lateral shift of the pelvis in the fitted stance.
    const clearance=narrow?(index?.019:-.009):0
    target(arm,rest[b.name].p,(narrow?.117:.118)+clearance,.064)
    target(fore,rest[hand.name].p,(narrow?.122:.137)+clearance,-.157)
    target(palm,rest['middle_01'+k].p,narrow&&index?.102:.025,-.342)
    // Roll about the aimed middle finger. Projecting first preserves the wrist angle.
    const pad=marks?.['palmNormal'+k]
    if(pad){
      const inside=new Vector3(-sign,0,narrow?(index?-.085:.12):.14).applyQuaternion(inverse).projectOnPlane(to).normalize()
      const now=new Vector3().fromArray(pad).applyQuaternion(palm).projectOnPlane(to).normalize()
      palm.premultiply(q.setFromUnitVectors(now,inside))
    }
    const inverseStart=start.clone().invert()
    const B=arm.clone().invert().multiply(fore)
    const H=fore.clone().invert().multiply(palm)
    return p=>{
      if(!p||(p.crouch>0&&!p.sitProgress)||p.action?.op==='crouch'||p.motor?.[side]?.busy||p.elbows?.[side]||p.gesture?.[side]||p.goals?.[side]||
          p.held||p.heldLeft||p.brace||p.ride||p.ground||p.motor?.instrument)return
      if(p.joints?.[side+'Wrist'])return
      const drive=p.motor?.drive||0
      const quiet=(p.motor?.pose?.stance||0)*(1-Math.min(1,drive))
      if(quiet>.001){
        clav.position.lerp(rest[clav.name].p,quiet)
        clav.quaternion.slerp(start,quiet)
        // Counter the rib cage roll. The loose arm hangs toward gravity.
        direction.set(0,1,0).applyQuaternion(clav.parent.getWorldQuaternion(q).invert())
        q.setFromUnitVectors(bindUp,direction)
        q.multiply(arm).premultiply(inverseStart)
        a.quaternion.slerp(q,quiet)
        b.quaternion.slerp(B,quiet)
        hand.quaternion.slerp(H,quiet)
      }
      // Keep the free swing outside the thigh and the relaxed seated hand
      // above it. Rotate about the ball of the shoulder, never the wrist.
      const lift=(p.sitProgress||0)*.138+drive*.114
      if(lift>.001){
        q.copy(clav.quaternion).invert()
        direction.copy(axis).applyQuaternion(q)
        a.quaternion.premultiply(q.setFromAxisAngle(direction,lift))
      }
    }
  })
  return p=>{settle[0](p);settle[1](p)}
}
