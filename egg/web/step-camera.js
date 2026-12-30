import * as T from './vendor/three.module.min.js'
const ray=new T.Raycaster(),dir=new T.Vector3(),origin=new T.Vector3()
export const useStepCamera=(chosen,capture,on)=>chosen==='Walk'&&!capture&&on===true
// Trace from the eyes towards the desired camera, leaving room for its near plane.
export function stepCamera(cam,eye,objects){
  dir.set(0,0,1).applyQuaternion(cam.quaternion);dir.y=0;dir.normalize().multiplyScalar(3.4)
  dir.y=.25
  const length=dir.length();dir.normalize();ray.set(eye,dir);ray.far=length
  const hit=ray.intersectObjects(objects,false)[0]
  origin.copy(eye).addScaledVector(dir,length);ray.set(origin,dir.clone().negate())
  const back=ray.intersectObjects(objects,false).at(-1)
  const distance=Math.min(hit?.distance??length,back?length-back.distance:length)
  cam.position.copy(eye).addScaledVector(dir,distance<length?Math.max(0,distance-.15):length)
}
