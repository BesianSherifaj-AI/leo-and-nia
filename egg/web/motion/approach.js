// Navigation can turn a corner in a tick at the curb, a block or the
// telescope. Average the actual approach over a short window, keeping
// the route, heading and interaction targets owned by the action.
const histories=new WeakMap()
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const channels=['shift','drop','lean','turn','crouch'],xyz=['x','y','z']
function sample(p){
  const {x,z,yaw,motor:m}=p
  return {x,z,yaw,left:p.left,hand:p.hand,shift:m.shift||0,drop:m.drop||0,
    lean:m.lean||0,turn:m.turn||0,crouch:p.crouch||0}
}
export function startApproach(p,g,dt){
  const a=p.action,task=a?.op
  if(!(task==='scope'||task==='blocks'||task==='ride')||!dt||!p.feet?.left||!p.feet.right||
      !p.hand||!p.left||p.ride||p.air||p.fall||p.held||p.heldLeft||
      p.goals&&Object.keys(p.goals).length||p.gesture?.left?.at||p.gesture?.right?.at){
    histories.delete(p)
    if(p.motor.approach)delete p.motor.approach
    return
  }
  let h=histories.get(p)
  if(!h||h.action!==a){
    h={action:a,poses:[{...sample(p),x:g.x,z:g.z,yaw:g.yaw}],weight:1,bend:0}
    histories.set(p,h)
  }
  const settling=task==='scope'?a.on!=null:task==='blocks'?a.i>=a.list?.length:a.begin!=null&&a.t-a.begin>.20
  if(settling)h.weight=Math.max(0,h.weight-dt/(task==='scope'?.57:.21))
  h.bend=Math.min(1,h.bend+dt/.15)
}

function hand(p,h,side,dt,w){
  const busy=p.motor[side]?.busy,slot=side==='left'?'left':'hand'
  h[side]=Math.min(.2,Math.max(0,(h[side]||0)+(busy?dt:-dt)))
  if(p.elbows?.[side]||p.goals?.[side]||p.gesture?.[side]?.at)return
  const follow=1-smooth(h[side]/.2),from=h.poses.at(-2)?.[slot]
  const b=p[slot],out={...b}
  if(follow){
    for(const a of h.poses)for(const k of xyz)out[k]+=w*follow*(a[slot][k]-b[k])
    if(from&&!busy&&h[side]>0)for(const k of xyz)out[k]+=.5*(1-follow)*(from[k]-b[k])
    p[slot]=out
  }else if(side==='right'&&h.action.op==='blocks'&&h.action.at!=null&&h.action.piece&&from){
    // Ease the reach out of its hold. Catch up by actual placement.
    const lag=.5*(1-h.action.piece.u)
    for(const k of xyz)out[k]+=lag*(from[k]-b[k])
    p.hand=out
  }
}

export function finishApproach(p,dt){
  const h=histories.get(p)
  if(!h||!dt)return
  // The last return to rest has no next reach to carry its velocity.
  if(h.action.op==='blocks'&&h.action.i>=h.action.list?.length&&!p.elbows?.right){
    const previous=h.returning
    h.returning=p.hand
    if(previous){
      p.hand={...p.hand}
      for(const k of xyz)p.hand[k]+=.5*(previous[k]-p.hand[k])
    }
  }
  if(!h.weight){delete p.motor.approach;return}
  const frames=Math.max(1,Math.min(12,Math.round(.13/dt)))
  const pose=sample(p),samples=h.poses
  samples.push(pose)
  while(samples.length>frames)samples.shift()
  while(samples.length<frames)samples.unshift(samples[0])
  const weight=smooth(h.weight),w=weight/frames
  const arc=p.motor.approach={x:0,z:0,yaw:0,bend:smooth(h.bend)*weight}
  for(const k of channels)arc[k]=pose[k]
  for(const a of samples){
    arc.x+=w*(a.x-p.x);arc.z+=w*(a.z-p.z);arc.yaw+=w*wrap(a.yaw-p.yaw)
    for(const k of channels)arc[k]+=w*(a[k]-pose[k])
  }
  // Keep the worker's current contacts. A delayed shoe can still carry
  // weight after its leg has already begun the next swing.
  for(const side of ['left','right'])hand(p,h,side,dt,w)
}
