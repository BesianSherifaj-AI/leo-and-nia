// A row of nearby cells shares one stance. Do not stand up at each seam.
// The construction action still owns placement, pace and all permission checks.
const limit=(v,a,b)=>Math.min(b,Math.max(a,v))
export function buildingPose(p,a,dt,k,cell){
  if(!cell&&!a.buildPose)return true
  const active=!!cell,hand=a.buildPose||p.hand
  const up=active?limit(cell.y-p.y+.1,.36,1.79):.82
  const bend=active?limit(.95-up,0,.52):0
  p.crouch+=limit(bend-p.crouch,-dt*1.12,dt*1.12)
  k.rest(p)
  const reach=active?limit(Math.hypot(p.x-cell.x,p.z-cell.z),.3,.49):0
  const goal=active?k.local(p,.15,up+p.crouch,reach):p.hand
  const d=Math.hypot(goal.x-hand.x,goal.y-hand.y,goal.z-hand.z)
  p.hand=k.mix(hand,goal,Math.min(1,dt*1.8/Math.max(.000001,d)))
  const settled=d<=dt*1.8+.002&&Math.abs(p.crouch-bend)<.001
  a.buildPose=active||!settled?p.hand:null
  return settled
}
