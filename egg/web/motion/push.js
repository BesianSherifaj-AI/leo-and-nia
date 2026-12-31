// The support step and the hand stroke belong to the same requested push.
// An obstruction cancels it before an impulse can be applied.
import {itemWidth,itemDepth,itemHeight} from '../item-spec.js'
import {msg} from '../lang.js'

const unit=t=>Math.max(0,Math.min(1,t)),ease=x=>x*x*(3-2*x)
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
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
    // It may still glide after the palms let go. The report names the whole way.
    if(b)r.distance=Math.max(r.distance,Math.hypot(b.x-r.x,b.z-r.z))
    if(u===1)end(true,String(msg('Pushed {item} {cm} cm.',{item:id,cm:(r.distance*100).toFixed(1)})))
    return
  }
  const fail=obstacle=>{
    a.blocker=obstacle
    return end(false,String(msg('Blocked by {obstacle}',{obstacle})))
  }
  if(!b||b.hidden)return end(false,'No object to push')
  const release=()=>{
    const distance=Math.hypot(b.x-a.drive.x,b.z-a.drive.z)
    if(distance<.003)return false
    a.recovery={t:a.t,bend:p.crouch,right:p.hand,left:p.left,distance,x:a.drive.x,z:a.drive.z}
    return true
  }
  if(a.drive){
    if(!release()&&a.t-a.drive.t>.2)return fail(k.driveProp(s,id,b,a.drive.nx,a.drive.nz,true)||id)
    return
  }
  if(p.held||k.owner(s,id))return end(false,'Need a free right hand and a loose object')
  const d=Math.hypot(b.x-p.x,b.z-p.z)
  if(d>1)return end(false,id+' is '+((d-1)*100).toFixed(1)+' cm beyond push range.')
  const solved={right:p.hand,left:p.left}
  const yaw=Math.atan2(b.x-p.x,p.z-b.z),turn=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw))
  p.yaw+=Math.max(-dt*3.6,Math.min(dt*3.6,turn))
  k.rest(p)
  if(Math.abs(turn)>.002)return
  const sn=Math.sin(yaw),cs=Math.cos(yaw),w=itemWidth(id,b)??.12,l=itemDepth(id,b)??.12
  // Slide to a stable distance from the near face before flexing the knees.
  const large=Math.min(w,l)>.19,front=Math.min(w/Math.max(.001,Math.abs(sn)),l/Math.max(.001,Math.abs(cs)))
  if(!a.load){
    const space=large?.40+front-d:0
    if(Math.abs(space)>.004){
      const step=Math.sign(space)*Math.min(.72*dt,Math.abs(space))
      if(!k.move(s,n,-sn*step,cs*step))
        return end(false,'Blocked '+(Math.abs(space)*100).toFixed(1)+' cm from the push stance. '+p.touch)
      return
    }
    if(large&&(p.gait?.swing||Math.abs(p.feet.left.z-p.feet.right.z)*Math.abs(cs)+Math.abs(p.feet.left.x-p.feet.right.x)*Math.abs(sn)<.13)&&a.t<1.3)return
    a.pair=large&&!p.heldLeft
    a.load={t:a.t,right:p.hand,left:p.left,x:b.x,z:b.z}
  }
  const start=a.load,t=unit((a.t-start.t)/.83),u=ease(t)
  const height=b.y+(large?.57*(itemHeight(id,b)||0):0)
  const moved=Math.hypot(start.x-b.x,start.z-b.z),extended=Math.hypot(d-front,p.y+.85-height)-.94
  if(!a.stroke&&moved>.08)return end(false,id+' moved '+(moved*100).toFixed(1)+' cm during the approach.')
  if(!a.stroke&&extended>0)return end(false,id+' is '+(extended*100).toFixed(1)+' cm beyond push reach.')
  a.pressure=ease(unit((t-.46)/.54))
  p.crouch=a.bend+(Math.max(0,Math.min(.72,(large?.872:1.005)-height+p.y))-a.bend)*u
  k.rest(p)
  let miss=0
  for(const side of a.pair?['right','left']:['right']){
    const sign=side==='right'?1:-1,r=a.pair?.192*sign:0
    const x=b.x+cs*r,z=b.z+sn*r
    // Each palm independently finds the box face, including at oblique angles.
    const aX=(w+Math.sign(sn)*(x-b.x))/Math.max(.001,Math.abs(sn))
    const aZ=(l-Math.sign(cs)*(z-b.z))/Math.max(.001,Math.abs(cs))
    const reach=Math.min(aX,aZ)+.017+.074*(1-a.pressure)
    const target={x:x-sn*reach,y:height,z:z+cs*reach}
    miss=Math.max(miss,gap(solved[side],target))
    const hand=k.mix(start[side],target,u)
    hand.y+=.192*Math.sin(Math.PI*u)
    hand.x+=sign*cs*.055*Math.sin(Math.PI*u);hand.z+=sign*sn*.055*Math.sin(Math.PI*u)
    p[side==='right'?'hand':'left']=hand
  }
  if(t<1)return
  a.contactAt??=a.t
  if(a.t<=a.contactAt)return
  // Advance an object only from the last solved palm contact.
  if(miss>.008){
    if(a.stroke||a.t-a.contactAt>.45){
      const hit=p.motor?.right?.blocked||(a.pair&&p.motor?.left?.blocked)
      return hit?fail(hit):end(false,'Palm missed the push face by '+(miss*100).toFixed(1)+' cm.')
    }
    return
  }
  const from={x:b.x,z:b.z},vx=b.vx,vz=b.vz
  const obstruction=k.driveProp(s,id,b,sn,-cs)
  if(obstruction)return fail(obstruction)
  if(large){
    // Build force through both planted hands. Re-sample the moving face
    // rather than towing the prop or bypassing its collision response.
    a.stroke??={t:a.t,...from}
    const drive=unit((a.t-a.stroke.t)/.21)
    if(d-front>.70||k.owner(s,id)){b.vx=vx;b.vz=vz;return end(false,'Lost contact during the push.')}
    if(drive<1){
      b.vx*=drive;b.vz*=drive
      // Physics advances the box after the body pass on this tick.
      for(const hand of a.pair?[p.hand,p.left]:[p.hand]){
        hand.x+=b.vx*dt;hand.z+=b.vz*dt
      }
      return
    }
  }
  a.drive={...(a.stroke||from),t:a.t,nx:sn,nz:-cs}
  release()
}
