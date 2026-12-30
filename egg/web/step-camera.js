import * as T from './vendor/three.module.min.js'
import {REACH} from './grid.js'

const ARM=3.4,EYE_ARM=.6,CLEAR=.055
const ray=new T.Raycaster(),start=new T.Vector3(),end=new T.Vector3(),reverse=new T.Vector3(),hits=[]
const center=new T.Vector2()
ray.layers.enable(1)
export const useStepCamera=(chosen,capture,on,player)=>chosen==='Walk'&&!capture&&on===true&&!!player&&!player.ride&&!player.away
export const stepPreference=windowName=>`egg-step-camera-${windowName}`
export const stepAim=(ray,cam)=>ray.setFromCamera(center,cam)
export function stepSolids(root,include,skip=()=>false){
  const objects=[]
  function visit(o){
    if(skip(o))return
    if(o.isMesh&&include(o))objects.push(o)
    for(const child of o.children)visit(child)
  }
  visit(root)
  return objects
}
function surface(objects,from,dir,far){
  if(far<=0)return 0
  ray.far=far;ray.set(from,dir);ray.intersectObjects(objects,false,hits)
  let distance=hits[0]?.distance??far;hits.length=0
  // A single-sided wall can face away from either end of the segment.
  end.copy(from).addScaledVector(dir,far);ray.set(end,reverse.copy(dir).negate());ray.intersectObjects(objects,false,hits)
  if(hits.length)distance=Math.min(distance,far-hits.at(-1).distance)
  hits.length=0
  return distance
}
function terrain(from,dir,far,solid){
  if(solid)for(let t=0;t<far;t+=.025)if(solid(from.x+dir.x*t,from.y+dir.y*t,from.z+dir.z*t))return t
  return far
}
export function stepReach(eye,point,objects,solid){
  const delta=new T.Vector3().subVectors(point,eye),distance=delta.length()
  if(!Number.isFinite(distance)||distance>REACH)return false
  if(distance<.02)return true
  delta.multiplyScalar(1/distance)
  const far=distance-.02
  return terrain(eye,delta,far,solid)>=far&&surface(objects,eye,delta,far)>=far
}

const pivot=new T.Vector3(),back=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),at=new T.Vector3(),probe=new T.Vector3()
const pitch=new T.Euler(0,0,0,'YXZ'),armRotation=new T.Quaternion(),look=new T.Quaternion(),basis=new T.Matrix4(),local=new T.Matrix4()
const swept=new T.Box3(),bounds=new T.Box3(),single=[]
function clearance(from,dir,length,rotation,near,halfX,halfY,objects,solid){
  if(length<=0)return 0
  right.set(1,0,0).applyQuaternion(rotation);up.set(0,1,0).applyQuaternion(rotation)
  // Sweep from the pivot itself through the camera, including its near plane.
  start.copy(from);at.copy(from).addScaledVector(dir,length+near)
  swept.setFromPoints([start,at]).expandByScalar(Math.hypot(halfX,halfY)+near)
  const nearShift=probe.set(0,0,-near).applyQuaternion(rotation)
  const slideX=right.dot(dir)*length,slideY=up.dot(dir)*length,slideZ=dir.dot(reverse.set(0,0,1).applyQuaternion(rotation))*length
  const minX=Math.min(0,slideX),maxX=Math.max(0,slideX),minY=Math.min(0,slideY),maxY=Math.max(0,slideY)
  let limit=length
  for(const x of [-halfX,0,halfX])for(const y of [-halfY,0,halfY]){
    at.copy(start).add(nearShift).addScaledVector(right,x).addScaledVector(up,y)
    limit=Math.min(limit,terrain(at,dir,limit,solid))
  }
  // Transverse bounds let a thin obstacle between the nine samples contribute
  // its own sample without raycasting every mesh at every corner.
  basis.compose(start,rotation,at.set(1,1,1)).invert()
  for(const o of objects){
    if(o.isInstancedMesh){if(!o.count)continue;o.computeBoundingBox()}
    else if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
    const box=o.isInstancedMesh?o.boundingBox:o.geometry.boundingBox
    if(!box||!swept.intersectsBox(bounds.copy(box).applyMatrix4(o.matrixWorld)))continue
    bounds.copy(box).applyMatrix4(local.multiplyMatrices(basis,o.matrixWorld))
    if(bounds.min.x>maxX+halfX||bounds.max.x<minX-halfX||bounds.min.y>maxY+halfY||bounds.max.y<minY-halfY)continue
    single[0]=o
    const fraction=slideZ?T.MathUtils.clamp(((bounds.min.z+bounds.max.z)/2+near)/slideZ,0,1):0
    const x=T.MathUtils.clamp((bounds.min.x+bounds.max.x)/2-slideX*fraction,-halfX,halfX),y=T.MathUtils.clamp((bounds.min.y+bounds.max.y)/2-slideY*fraction,-halfY,halfY)
    for(const dx of [-halfX,0,halfX,x])for(const dy of [-halfY,0,halfY,y]){
      if(dx+maxX<bounds.min.x-1e-6||dx+minX>bounds.max.x+1e-6||dy+maxY<bounds.min.y-1e-6||dy+minY>bounds.max.y+1e-6)continue
      at.copy(start).add(nearShift).addScaledVector(right,dx).addScaledVector(up,dy)
      limit=Math.min(limit,surface(single,at,dir,limit))
    }
    if(!limit)break
  }
  single.length=0
  return limit<length?Math.max(0,limit-CLEAR-near):length
}

// Keep inward motion bounded by collision clearance and ease re-extension.
export function stepCamera(cam,eye,objects,{feet,bodyScale=1,motion,dt=0,solid}={}){
  const bottom=feet?.y??Math.max(0,eye.y-1.6),top=eye.y+.3*bodyScale
  pivot.set(feet?.x??eye.x,bottom+Math.max(.4,Math.min(1.34*bodyScale,eye.y-bottom-.24*bodyScale)),feet?.z??eye.z)
  look.copy(cam.quaternion);pitch.setFromQuaternion(look,'YXZ')
  pitch.x=Math.min(pitch.x,Math.asin(T.MathUtils.clamp((pivot.y-.15)/ARM,0,1)))
  armRotation.setFromEuler(pitch);back.set(0,0,1).applyQuaternion(armRotation)
  const fov=cam.fov,wide=Math.max(70,fov),slope=Math.tan(T.MathUtils.degToRad(wide/2)),halfY=cam.near*slope,halfX=halfY*cam.aspect
  const limit=clearance(pivot,back,ARM,armRotation,cam.near,halfX,halfY,objects,solid)
  const length=Math.min(limit,(motion?.length??limit)+Math.max(0,dt)*2.8)
  if(motion)motion.length=length
  const height=Math.max(pivot.y-bottom,top-pivot.y),radius=.36*bodyScale
  const frame=Math.max(EYE_ARM+.1,radius+height*Math.abs(back.y)+Math.max(radius/(slope*cam.aspect),height*Math.abs(Math.cos(pitch.x))/slope)+.08)
  const mix=T.MathUtils.smoothstep(length,EYE_ARM,frame)
  if(!mix){cam.position.copy(eye);return false}
  cam.quaternion.slerp(armRotation,mix);cam.fov=T.MathUtils.lerp(fov,wide,mix)
  cam.position.copy(pivot).addScaledVector(back,length).lerp(eye,1-mix)
  if(mix<1){
    back.subVectors(cam.position,eye);const travel=back.length()
    if(travel)cam.position.copy(eye).addScaledVector(back.multiplyScalar(1/travel),clearance(eye,back,travel,cam.quaternion,cam.near,halfX,halfY,objects,solid))
  }
  return mix===1
}
