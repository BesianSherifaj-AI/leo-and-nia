// Adjacent cells share a stance. Turn the feet only when the next
// reach would carry the working arm outside its comfortable sector.
const limit=(v,a,b)=>Math.min(b,Math.max(a,v))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
export function faceBlock(p,cell,dt,k){
  const error=wrap(Math.atan2(cell.x-p.x,p.z-cell.z)-p.yaw)
  const turn=Math.max(0,Math.abs(error)-.55)
  p.yaw=wrap(p.yaw+Math.sign(error)*dt*2.5*Math.min(1,turn/.27))
  k.rest(p)
  return turn<.035
}
export function buildingPose(p,a,dt,k,cell){
  if(!cell&&!a.buildPose)return true
  const active=!!cell,hand=a.buildPose||p.hand
  const up=active?limit(cell.y-p.y+.1,.36,1.79):.82
  const bend=active?limit(.95-up,0,.52):0
  const gap=bend-p.crouch,lowering=a.bendVelocity||0
  const bendSpeed=Math.sign(gap)*Math.min(1.12,Math.sqrt(12*Math.abs(gap)))
  a.bendVelocity=lowering+limit(bendSpeed-lowering,-6*dt,6*dt)
  p.crouch=limit(p.crouch+a.bendVelocity*dt,0,.52)
  k.rest(p)
  const reach=active?limit(Math.hypot(p.x-cell.x,p.z-cell.z),.3,.49):0
  const goal=active?k.local(p,.15,up+p.crouch,reach):p.hand
  // Approach the next working palm with enough time to brake before
  // placing. Keep its incoming velocity when the target moves.
  const v=a.buildVelocity??={x:0,y:0,z:0}
  const x=goal.x-hand.x,y=goal.y-hand.y,z=goal.z-hand.z
  const d=Math.hypot(x,y,z),wanted=Math.min(1.8,Math.sqrt(24*d))/Math.max(.00001,d)
  const ax=x*wanted-v.x,ay=y*wanted-v.y,az=z*wanted-v.z
  const fraction=Math.min(1,12*dt/Math.max(.00001,Math.hypot(ax,ay,az)))
  v.x+=ax*fraction;v.y+=ay*fraction;v.z+=az*fraction
  const speed=Math.hypot(v.x,v.y,v.z)
  p.hand=d<.001&&speed<.02?goal:{x:hand.x+v.x*dt,y:hand.y+v.y*dt,z:hand.z+v.z*dt}
  const settled=d<.004&&speed<.15&&Math.abs(p.crouch-bend)<.006&&Math.abs(a.bendVelocity)<.14
  a.buildPose=active||!settled?p.hand:null
  return settled
}
