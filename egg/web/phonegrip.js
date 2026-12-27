import {Euler,Quaternion,Vector3} from './vendor/three.module.min.js'

// Contact coordinates are measured from the handset centre in metres.
// The four distal pads turn around the far rail. The thumb opposes them.
const pads={thumb:[.042,.033,.009],index:[-.044,.012,-.004],middle:[-.044,-.012,-.002],
  ring:[-.043,-.036,-.004],pinky:[-.040,-.055,-.008]}
const q=new Quaternion(),angle=new Euler()
export function alignPhone(rotation,p,sign){
  rotation.set(-.49,-p.yaw-.22*sign,0,'YXZ')
}
export function seatPhone(root,sign){
  root.translateX(-.059*sign);root.translateY(.024);root.translateZ(.022)
}
export function phoneGrip(p,sign,handDir,normal,target){
  alignPhone(angle,p,sign)
  q.setFromEuler(angle)
  handDir.set(-sign,.32,-.13).normalize().applyQuaternion(q)
  normal.set(-.16*sign,-.09,1).normalize().applyQuaternion(q)
  const goals={}
  for(const [name,[x,y,z]] of Object.entries(pads)){
    const at=new Vector3((x-.059)*sign,y+.024,z+.022).applyQuaternion(q).add(target)
    // Spread curvature across both joints while curling around the rail.
    // Prefer a missed contact over a collapsed knuckle on a longer hand.
    if(name!=='thumb'){at.flex=1.08;at.reachFloor=.76}
    at.weight=1;goals[name]=at
  }
  return goals
}
