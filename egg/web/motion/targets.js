// The planner retains its destination while the current motor sample
// follows the attainable path. A second display of one snapshot must
// start from its command, never compound the previous frame's offset.
const commands=new WeakMap()
function offset(point,x,y,z){
  const sample={...point,x:point.x+x,y:point.y+y,z:point.z+z}
  commands.set(sample,commands.get(point)||point)
  return sample
}
export function resumeTargets(p){
  if(commands.has(p.hand))p.hand=commands.get(p.hand)
  if(commands.has(p.left))p.left=commands.get(p.left)
  const feet=p.feet
  if(!feet)return
  if(commands.has(feet.left))feet.left=commands.get(feet.left)
  if(commands.has(feet.right))feet.right=commands.get(feet.right)
}
export function shiftPalm(p,key,delta){
  p[key]=offset(p[key],delta.x,delta.y,delta.z)
}
export function shiftShoe(p,side,x,y,z,lift=0){
  const foot=p.feet[side]
  // Retain the original terrain anchor for stepFeet and the next stride.
  if(p.gait){p.gait.flat??={};p.gait.flat[side]??=commands.get(foot)||foot}
  const next=p.feet[side]=offset(foot,x,y,z)
  if(lift)next.lift=(foot.lift||0)+lift
}
