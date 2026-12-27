// The support step and the hand stroke belong to the same requested push.
// An obstruction cancels it before an impulse can be applied.
import {width,depth,h} from '../item-spec.js'

const unit=t=>Math.max(0,Math.min(1,t)),ease=x=>x*x*(3-2*x)
export function pushItem(s,n,p,a,b,dt,k,end){
  const id=a.target
  if(a.recovery){
    const r=a.recovery,u=ease(unit((a.t-r.t)/.79))
    p.crouch=r.bend+(a.bend-r.bend)*u
    k.rest(p)
    a.pressure=1-u
    p.hand=k.mix(r.right,p.hand,u)
    if(a.pair){
      p.left=k.mix(r.left,p.left,u)
      const arc=.085*Math.sin(Math.PI*u)
      for(const hand of [p.left,p.hand]){
        const out=hand===p.left?-arc:arc
        hand.x+=Math.cos(p.yaw)*out;hand.z+=Math.sin(p.yaw)*out;hand.y+=arc
      }
    }
    if(u===1)end(true,'Pushed '+id)
    return
  }
  const d=b?Math.hypot(b.x-p.x,b.z-p.z):Infinity
  if(d>1||p.held||k.owner(s,id))return end(false,'Cannot push from here')
  const yaw=Math.atan2(b.x-p.x,p.z-b.z),turn=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw))
  p.yaw+=Math.max(-dt*3.6,Math.min(dt*3.6,turn))
  k.rest(p)
  if(Math.abs(turn)>.002)return
  const sn=Math.sin(yaw),cs=Math.cos(yaw),w=width[id]??.12,l=depth[id]??.12
  // Slide to a stable distance from the near face before flexing the knees.
  const large=Math.min(w,l)>.19,front=Math.min(w/Math.max(.001,Math.abs(sn)),l/Math.max(.001,Math.abs(cs)))
  if(!a.load){
    const space=large?.49+front-d:0
    if(space>.002){
      const step=Math.min(.72*dt,space)
      if(!k.move(s,n,-sn*step,cs*step))return end(false,'No room to brace my feet. '+p.touch)
      return
    }
    if(large&&(p.gait?.swing||Math.abs(p.feet.left.z-p.feet.right.z)*Math.abs(cs)+Math.abs(p.feet.left.x-p.feet.right.x)*Math.abs(sn)<.13)&&a.t<1.3)return
    a.pair=large&&!p.heldLeft
    a.load={t:a.t,right:p.hand,left:p.left,x:b.x,z:b.z}
  }
  const start=a.load,t=unit((a.t-start.t)/.83),u=ease(t)
  const height=b.y+(large?.57*(h[id]||0):0)
  if(!a.stroke&&(Math.hypot(start.x-b.x,start.z-b.z)>.08||Math.hypot(d-front,p.y+.85-height)>.94))
    return end(false,'Push out of reach')
  a.pressure=ease(unit((t-.46)/.54))
  p.crouch=a.bend+(Math.max(0,Math.min(.72,(large?.872:1.005)-height+p.y))-a.bend)*u
  k.rest(p)
  for(const side of a.pair?['right','left']:['right']){
    const sign=side==='right'?1:-1,r=a.pair?.192*sign:0
    const x=b.x+cs*r,z=b.z+sn*r
    // Each palm independently finds the box face, including at oblique angles.
    const aX=(w+Math.sign(sn)*(x-b.x))/Math.max(.001,Math.abs(sn))
    const aZ=(l-Math.sign(cs)*(z-b.z))/Math.max(.001,Math.abs(cs))
    const reach=Math.min(aX,aZ)+.017+.074*(1-a.pressure)
    const target={x:x-sn*reach,y:height,z:z+cs*reach}
    const hand=k.mix(start[side],target,u)
    hand.y+=.192*Math.sin(Math.PI*u)
    hand.x+=sign*cs*.055*Math.sin(Math.PI*u);hand.z+=sign*sn*.055*Math.sin(Math.PI*u)
    p[side==='right'?'hand':'left']=hand
  }
  if(t<1)return
  if(large){
    // Build force through both planted hands. Re-sample the moving face
    // rather than towing the prop or bypassing its collision response.
    a.stroke??=a.t
    const drive=unit((a.t-a.stroke)/.21)
    if(d-front>.70||k.owner(s,id))return end(false,'Lost contact during the push.')
    if(drive<1){
      b.vx=sn*drive*1.15;b.vz=-cs*drive*1.15
      // Physics advances the box after the body pass on this tick.
      for(const hand of a.pair?[p.hand,p.left]:[p.hand]){
        hand.x+=b.vx*dt;hand.z+=b.vz*dt
      }
      return
    }
  }
  a.recovery={t:a.t,bend:p.crouch,right:p.hand,left:p.left}
  b.vx=sn*2;b.vz=-cs*2
}
