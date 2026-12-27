// Rest-space chain measured from body-{leo,nia} and the fitted portrait
// pivots. The vectors are in the Egg root frame, so file bone rolls cancel.
// The simulation worker does not need to instantiate a renderer or a rig.
import {trunkPose,spineAngle,supportedHeight} from './posture.js'
import {gazeAngles} from '../express.js'

const leo={
  base:{x:.024,y:.9378,z:-.002},hip:.092,ankle:.09,reach:[.846449,.850928],
  spine:[[-.00336,.082376,.01764],[-.003,.07355,.00325],[-.00564,.138274,.00611],[-.001,.302309,-.036102]],
  neck:[0,.107769,-.036961],eyes:[0,.042177,-.089677]
}
const nia={
  base:{x:.024,y:.87528,z:-.002},hip:.089,ankle:.084,reach:[.788738,.793911],
  spine:[[-.00336,.068242,.01764],[-.003,.06093,.00325],[-.00564,.114548,.00611],[-.001,.288143,-.027911]],
  neck:[0,.124905,-.03539],eyes:[0,.03085,-.08510]
}
const rad=Math.PI/180
const women=new Set(['bun','long','bob','curly'])
function rotation(x,y,z){
  const a=Math.sin(x/2),b=Math.sin(y/2),c=Math.sin(z/2)
  const A=Math.cos(x/2),B=Math.cos(y/2),C=Math.cos(z/2)
  return {x:a*B*C+A*b*c,y:A*b*C-a*B*c,z:A*B*c-a*b*C,w:A*B*C+a*b*c}
}
function neckTurn(a,b){
  const dot=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w
  const arc=Math.acos(Math.min(1,Math.abs(dot)))
  if(arc<.00001)return a
  const u=Math.sin(.64*arc)/Math.sin(arc),v=Math.sign(dot||1)*Math.sin(.36*arc)/Math.sin(arc)
  return {x:u*a.x+v*b.x,y:u*a.y+v*b.y,z:u*a.z+v*b.z,w:u*a.w+v*b.w}
}
function offset(at,q,[x,y,z]){
  const a=2*(q.y*z-q.z*y),b=2*(q.z*x-q.x*z),c=2*(q.x*y-q.y*x)
  at.x+=x+q.w*a+q.y*c-q.z*b
  at.y+=y+q.w*b+q.z*a-q.x*c
  at.z+=z+q.w*c+q.x*b-q.y*a
  return at
}
function support(p,rig,at,q,sign,scale,sn,cs){
  const foot=p.feet?.[sign<0?'left':'right']
  if(!foot||!Number.isFinite(foot.y))return Infinity
  const hip=offset({x:at.x,y:0,z:at.z},q,[rig.hip*sign,.004*sign,.005])
  const dx=foot.x-p.x,dz=foot.z-p.z
  // A relocated snapshot can still carry the previous planted feet
  // until the next motor tick. They cannot constrain this pelvis.
  if(dx*dx+dz*dz>1.21*scale*scale)return Infinity
  const roll=foot.roll||0,turn=(p.yaw||0)-(foot.yaw??p.yaw)
  const r=rig.ankle*Math.sin(roll)
  const x=(cs*dx+sn*dz)/scale+r*Math.sin(turn)-hip.x
  const z=(cs*dz-sn*dx)/scale+r*Math.cos(turn)-hip.z
  const length=rig.reach[sign<0?0:1]
  return (foot.y-(p.y||0))/scale+rig.ankle*Math.cos(roll)-hip.y+Math.sqrt(Math.max(0,length*length-x*x-z*z))
}

// Use the viewer's exact, animated midpoint when it is available. The
// worker and shot planner reproduce the same chain from plain snapshots.
export function eyePoint(s,n,measured){
  if(measured)return measured
  const p=s.people[n],look=s.cast?.[n]?.look||{},scale=look.size||p.size||1
  const small=look.body?look.body==='woman':n==='Nia'||n!=='Leo'&&women.has(look.style)
  const rig=small?nia:leo,yaw=p.yaw||0,sn=Math.sin(yaw),cs=Math.cos(yaw)
  const rise=(1-scale)*(p.sitProgress||0)*((p.seatContact?.y??.5)-(p.y||0))
  const pose=rise?{...p,crouch:(p.crouch||0)-rise/scale}:p
  const t=trunkPose(pose,!small,true,rig.base,scale,0,{})
  let q=rotation(t.hipPitch,t.spin,t.hipRoll)
  const y=supportedHeight(pose,t,support(p,rig,t,q,-1,scale,sn,cs),support(p,rig,t,q,1,scale,sn,cs))
  const at=offset({x:t.x,y,z:t.z},q,rig.spine[0]),a={}
  for(let i=0;i<3;i++){
    spineAngle(t,i,a)
    q=rotation(a.x,a.y,a.z)
    offset(at,q,rig.spine[i+1])
  }
  const aim=gazeAngles(pose)
  const head=rotation(aim.headPitch,yaw-aim.headYaw,-(p.face?.head?.tilt||0)*rad)
  offset(at,neckTurn(q,head),rig.neck)
  offset(at,head,rig.eyes)
  return {x:p.x+scale*(cs*at.x-sn*at.z),y:(p.y||0)+scale*at.y,z:p.z+scale*(cs*at.z+sn*at.x)}
}
