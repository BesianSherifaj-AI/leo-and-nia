import * as T from './vendor/three.module.min.js'
const ARM=3.4,BODY_ARM=.85,CLEAR=.055
const ray=new T.Raycaster(),start=new T.Vector3(),end=new T.Vector3(),reverse=new T.Vector3(),hits=[]
const center=new T.Vector2()
ray.layers.enable(1)
export const useStepCamera=(chosen,capture,on,player)=>chosen==='Walk'&&!capture&&on===true&&!!player&&!player.ride&&!player.away
export const stepPreference=windowName=>`egg-step-camera-${windowName}`
export const stepAim=(ray,cam)=>ray.setFromCamera(center,cam)
export const stepBodyVisible=(shown,headReady)=>shown&&headReady===true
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
export function stepObstacleCache(root,include,skip=()=>false){
  let objects,dirty=true
  const watched=new Set(),invalidate=()=>{dirty=true}
  const unwatch=o=>{o.removeEventListener('childadded',invalidate);o.removeEventListener('childremoved',invalidate)}
  return {
    invalidate,
    get(){
      if(!dirty)return objects
      for(const o of watched)unwatch(o)
      watched.clear()
      objects=stepSolids(root,include,o=>{
        if(skip(o))return true
        watched.add(o);o.addEventListener('childadded',invalidate);o.addEventListener('childremoved',invalidate)
        return false
      })
      for(const o of objects)o.updateWorldMatrix(true,false)
      dirty=false;return objects
    },
    dispose(){for(const o of watched)unwatch(o);watched.clear();objects=undefined;dirty=true}
  }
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
function terrain(from,dir,far,solid,step=.125){
  if(!solid||far<=0)return far
  const inside=t=>solid(from.x+dir.x*t,from.y+dir.y*t,from.z+dir.z*t)
  if(inside(0))return 0
  for(let a=0;a<far;){
    let b=Math.min(far,a+step)
    if(inside(b)){
      for(let i=0;i<4;i++){const m=(a+b)/2;if(inside(m))b=m;else a=m}
      return a
    }
    a=b
  }
  return far
}
const delta=new T.Vector3()
function visible(from,point,objects,solid){
  delta.subVectors(point,from);const distance=delta.length()
  if(!Number.isFinite(distance))return false
  if(distance<.02)return true
  delta.multiplyScalar(1/distance)
  const far=distance-.02
  return terrain(from,delta,far,solid,.025)>=far&&surface(objects,from,delta,far)>=far
}
export function stepReach(eye,point,objects,solid,cameraRay){
  if(cameraRay){
    const {direction:d,origin}=cameraRay
    if((point.x-eye.x)*d.x+(point.z-eye.z)*d.z<-.001)return false
    if(!visible(origin,point,objects,solid))return false
  }
  return visible(eye,point,objects,solid)
}

const pivot=new T.Vector3(),back=new T.Vector3(),shoulder=new T.Vector3(),side=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),at=new T.Vector3(),probe=new T.Vector3()
const basis=new T.Matrix4(),local=new T.Matrix4()
const swept=new T.Box3(),bounds=new T.Box3(),single=[]
const obstacleBounds=new WeakMap()
function obstacleBox(o){
  const version=o.instanceMatrix?.version,count=o.count
  let entry=obstacleBounds.get(o)
  if(!entry){entry={world:new T.Box3(),matrix:new T.Matrix4()};obstacleBounds.set(o,entry)}
  if(entry.geometry!==o.geometry||entry.version!==version||entry.count!==count){
    if(o.isInstancedMesh){o.computeBoundingBox();o.computeBoundingSphere()}
    else if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
    entry.box=o.isInstancedMesh?o.boundingBox:o.geometry.boundingBox
    Object.assign(entry,{geometry:o.geometry,version,count,moved:true})
  }
  if(entry.moved||!entry.matrix.equals(o.matrixWorld)){
    entry.matrix.copy(o.matrixWorld);entry.world.copy(entry.box).applyMatrix4(entry.matrix);entry.moved=false
  }
  return entry
}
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
    if(o.isInstancedMesh&&!o.count)continue
    const {box,world}=obstacleBox(o)
    if(!swept.intersectsBox(world))continue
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
  const bottom=feet?.y??Math.max(0,eye.y-1.6)
  pivot.set(feet?.x??eye.x,bottom+Math.max(.4,Math.min(1.34*bodyScale,eye.y-bottom-.24*bodyScale)),feet?.z??eye.z)
  back.set(0,0,1).applyQuaternion(cam.quaternion)
  shoulder.set(1,0,0).applyQuaternion(cam.quaternion).multiplyScalar(.49*bodyScale);shoulder.y+=.14*bodyScale
  const slope=Math.tan(T.MathUtils.degToRad(cam.fov/2)),halfY=cam.near*slope,halfX=halfY*cam.aspect
  const arm=back.y<0?Math.min(ARM,Math.max(0,(pivot.y+shoulder.y-.15)/-back.y)):ARM
  const reach=sideSign=>{
    side.set(shoulder.x*sideSign,shoulder.y,shoulder.z*sideSign)
    const offset=side.length()
    if(clearance(pivot,side.multiplyScalar(1/offset),offset,cam.quaternion,cam.near,halfX,halfY,objects,solid)<offset)return 0
    side.multiplyScalar(offset).add(pivot)
    return clearance(side,back,arm,cam.quaternion,cam.near,halfX,halfY,objects,solid)
  }
  const rightLimit=reach(1),leftLimit=rightLimit<arm?reach(-1):0
  const sign=leftLimit>rightLimit+.08?-1:1,limit=sign<0?leftLimit:rightLimit
  const length=Math.min(limit,(motion?.length??limit)+Math.max(0,dt)*2.8)
  if(motion)motion.length=length
  if(length<BODY_ARM*bodyScale){cam.position.copy(eye);return false}
  cam.position.set(pivot.x+shoulder.x*sign,pivot.y+shoulder.y,pivot.z+shoulder.z*sign).addScaledVector(back,length)
  return true
}
