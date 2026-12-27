import {kindOf,h,width,depth} from '../item-spec.js'
import {carryLimitKg,carryShareKg,gravity,teamLiftFacts} from '../weight.js'

const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
const ease=x=>x*x*(3-2*x)
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const speed=b=>Math.hypot(b.vx||0,b.vy||0,b.vz||0)
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const attempts=new WeakMap()

function axis(dx,dz){
  return Math.abs(dx)>Math.abs(dz)?[Math.sign(dx)||1,0]:[0,Math.sign(dz)||1]
}
function points(b,nx,nz,id){
  const r=nx?width[id]:depth[id],grip=(nx?depth[id]:width[id])*.67
  const x=b.x+nx*r,z=b.z+nz*r
  return [{x:x+nz*grip,y:b.y,z:z-nx*grip},{x:x-nz*grip,y:b.y,z:z+nx*grip}]
}
const measured=x=>Number(x.toFixed(2))
export const canTryEdge=id=>['cube','block'].includes(kindOf(id))

// The far bottom edge is fixed. Both the centre of mass and the near
// grip move on circles about it. Release returns the load under gravity.
function rock(id,b,e,angle){
  const r=e.nx?width[id]:depth[id],half=h[id],c=Math.cos(angle),s=Math.sin(angle)
  const dx=r*(c-1)-half*s,dy=half*(c-1)+r*s
  b.x+=e.nx*(dx-e.dx);b.z+=e.nz*(dx-e.dx);b.y+=dy-e.dy
  e.dx=dx;e.dy=dy;e.angle=angle
  if(!angle)delete b.edgeTilt
  else b.edgeTilt=e
}
export function tiltedHalf(s,id,b,dt){
  const e=b.edgeTilt,r=e.nx?width[id]:depth[id],half=h[id]
  if(e.at!==s.time){
    const a=gravity*(r*Math.cos(e.angle)-half*Math.sin(e.angle))/(4/3*(r*r+half*half))
    rock(id,b,e,Math.max(0,e.angle-e.omega*dt-.5*a*dt*dt))
    e.omega+=a*dt
  }
  return half+e.dy
}

// Balance the attempted pull against the opposite grounded edge of a box.
// An item whose weight exceeds the whole grip stays out of the held slots.
export function edgeLoad(s,n,p,a,b,assessment){
  const id=a.target,cap=assessment.limitKg,required=assessment.loadKg/2
  if(!canTryEdge(id)||!b||b.hidden||speed(b)>.12||Math.abs(b.y-h[id]-(b.edgeTilt?.dy||0)-p.y)>.018)return null
  if(b.edgeTilt&&b.edgeTilt.by!==n)return null
  const edge=a.edgeAttempt??={at:s.time,axis:axis(p.x-b.x,p.z-b.z)}
  const [nx,nz]=edge.axis,[right,left]=points(b,nx,nz,id)
  if(b.edgeTilt){
    const angle=b.edgeTilt.angle,r=nx?width[id]:depth[id]
    for(const point of [right,left]){
      point.x+=nx*r*(Math.cos(angle)-1);point.z+=nz*r*(Math.cos(angle)-1)
      point.y+=r*Math.sin(angle)
    }
  }
  const both=!!a.both,working=a.hand==='left'?'left':'hand'
  const mid={x:(right.x+left.x)/2,y:right.y,z:(right.z+left.z)/2}
  const miss=both?Math.max(gap(p.hand,right),gap(p.left,left)):gap(p[working],mid)
  if(both){
    p.hand=right
    p.left=left
  }else p[working]=mid
  if(miss>.03){
    delete a.liftLoad
    delete edge.grippedAt
    return s.time-edge.at<1?false:assessment.text+' Side grip missed by '+measured(miss*100)+' cm.'
  }
  edge.grippedAt??=s.time
  const elapsed=s.time-edge.grippedAt,use=cap*ease(clamp(elapsed/.16))
  a.liftLoad={id,right:both?use/2:working==='hand'?use:0,left:both?use/2:working==='left'?use:0}
  if(cap>required&&elapsed>.16){
    const e=b.edgeTilt||{by:n,nx,nz,dx:0,dy:0,omega:0}
    const r=nx?width[id]:depth[id],inertia=assessment.loadKg*4/3*(r*r+h[id]**2)
    const accel=2*r*(cap-required)*gravity/inertia
    const t=Math.min(elapsed-.16,.20)
    // Accelerate for the first half of the pull and brake for the second.
    const angle=Math.min(.075,accel*.01)*(t<.10?50*t*t:1-50*(.20-t)**2)
    e.at=s.time
    rock(id,b,e,angle)
    edge.lift=2*r*Math.sin(angle)
    if(elapsed<.4)return false
  }
  if(elapsed<.32)return false
  const force=measured(use*gravity),needed=measured(required*gravity)
  const result=' Side load '+force+' N, '+needed+' N to reach the tipping threshold. '
  return assessment.text+result+(edge.lift?'Near edge lifted '+measured(edge.lift*100)+' cm. Far edge stayed on its support.':id+' stayed on its support.')
}

const matches=(p,n)=>p?.action?.op==='take'&&p.action.target==='cube'&&p.action.partner===n

export function shareOverlappingTake(s,n,p,a,b,load){
  if(!a.both||!b||p.held||p.heldLeft||p.air||p.fall||Math.hypot(p.x-b.x,p.z-b.z)>.82)return false
  let partner
  for(const name in s.people){
    const q=s.people[name],act=q.action
    if(name===n||q.away||q.held||q.heldLeft||q.air||q.fall||act?.op!=='take'||act.target!=='cube'||!act.both||act.partner||load<=carryLimitKg(s,name))continue
    if(Math.hypot(q.x-b.x,q.z-b.z)>.82||(p.x-b.x)*(q.x-b.x)+(p.z-b.z)*(q.z-b.z)>-.18)continue
    if(partner)return false
    partner=name
  }
  if(!partner)return false
  const other=s.people[partner].action
  a.partner=partner
  other.partner=n
  for(const step of [a,other]){
    delete step.edgeLoad
    delete step.edgeAttempt
    delete step.liftLoad
    delete step.path
  }
  return true
}

export function takeSharedCube(s,n,p,a,b,dt,k,end){
  if(a.teamRejection)return end(false,a.teamRejection)
  if(a.teamTakenAt!=null){
    if(p.held!=='cube'||!p.sharedCube)return end(false,p.touch||'Shared grip lost.')
    const t=clamp((s.time-a.teamTakenAt)/.95)
    p.crouch=.78*(1-ease(t))
    k.rest(p)
    if(t===1)end(true,'Supported '+measured(carryShareKg(s,n,'cube'))+' kg of cube with '+a.partner+'.')
    return
  }
  const q=s.people[a.partner]
  if(!q||q.away)return end(false,a.partner+' is outside the room.')
  if(p.held||p.heldLeft||p.air)return end(false,'Two free hands and level footing are required.')
  if(!b||k.owner(s,'cube')||speed(b)>.12||Math.abs(b.y-p.y-h.cube)>.018)
    return end(false,'The cube must be loose and supported at foot level.')
  if(!matches(q,n)){
    if(a.teamMatchedAt!=null)return end(false,'Shared lift with '+a.partner+' ended after '+measured(s.time-a.teamMatchedAt)+' s.')
    if(a.t>=8)end(false,'No matching lift from '+a.partner+' after '+measured(a.t)+' s.')
    return
  }
  a.teamMatchedAt??=s.time
  const names=[n,a.partner].sort(),facts=teamLiftFacts(s,names,'cube')
  if(!facts.canLift){
    q.action.teamRejection=facts.text
    return end(false,facts.text)
  }
  let attempt=attempts.get(s)
  if(!attempt||attempt.a!==s.people[names[0]].action||attempt.b!==s.people[names[1]].action){
    const first=s.people[names[0]],other=s.people[names[1]]
    const [nx,nz]=axis(first.x-other.x,first.z-other.z)
    attempt={names,nx,nz,a:first.action,b:other.action,x:b.x,y:b.y,z:b.z}
    attempts.set(s,attempt)
  }
  if(gap(attempt,b)>.014)return end(false,'Cube moved '+measured(gap(attempt,b)*100)+' cm during the approach.')
  const sign=names[0]===n?1:-1,nx=attempt.nx*sign,nz=attempt.nz*sign
  const face={x:b.x+.56*nx,z:b.z+.56*nz}
  if(a.teamReachAt==null){
    const there=k.steer(s,n,p,a,face,.004,dt)
    if(there===false)return end(false,'Clear approach stopped '+measured(Math.hypot(p.x-face.x,p.z-face.z)*100)+' cm from the grip stance.')
    if(!there)return
    const yaw=Math.atan2(-nx,nz),turn=wrap(yaw-p.yaw)
    p.yaw=wrap(p.yaw+clamp(turn,-4*dt,4*dt))
    k.rest(p)
    if(Math.abs(turn)>.01)return
    a.teamReachAt=s.time
    a.teamBend=p.crouch
    a.teamRight={...p.hand}
    a.teamLeft={...p.left}
  }
  const u=ease(clamp((s.time-a.teamReachAt)/.78)),[right,left]=points(b,nx,nz,'cube')
  p.crouch=a.teamBend+(.78-a.teamBend)*u
  delete p.elbows
  p.hand=k.mix(a.teamRight,right,u)
  p.left=k.mix(a.teamLeft,left,u)
  if(u===1)a.teamReady={right,left}
  if(s.time-a.teamReachAt>2.5){
    const miss=Math.max(gap(p.hand,right),gap(p.left,left),
      q.action.teamMiss||0,a.teamMiss||0)
    end(false,'Shared grip missed by '+measured(miss*100)+' cm after '+measured(s.time-a.teamReachAt)+' s.')
  }
}

export function poseSharedCube(p){
  const g=p.sharedCube
  if(!g||p.held!=='cube')return false
  const t=clamp(1-p.crouch/.78),centre={x:p.x+g.dx,y:p.y+g.low+(1.04-g.low)*t,z:p.z+g.dz}
  const [right,left]=points(centre,g.nx,g.nz,'cube')
  p.hand=right
  p.left=left
  delete p.elbows
  return true
}

export function releaseSharedCube(s,p,reason='Shared cube released.'){
  const b=s.items?.cube
  if(!p.sharedCube||!b?.carriers)return null
  for(const n of b.carriers){
    const q=s.people[n]
    if(!q?.sharedCube)continue
    if(q.held==='cube'){
      q.held=null
      delete q.brace
    }
    delete q.sharedCube
    q.touch=reason
  }
  delete b.carriers
  return b
}

// Resolve once, after both arm solvers, so iterating residents in reverse
// cannot grant the second hand contact or overwrite the first person's load.
export function stepCarry(s,dt){
  const b=s.items?.cube,attempt=attempts.get(s)
  if(!b)return
  if(attempt){
    const {names,nx,nz,a}=attempt
    const [p,q]=names.map(n=>s.people[n])
    if(p?.action!==a||q?.action!==attempt.b||p.fall||q.fall||p.away||q.away){
      attempts.delete(s)
      return
    }
    if(!a.teamReady||!q.action.teamReady)return
    const miss=(r,action)=>Math.max(gap(r.hand,action.teamReady.right),gap(r.left,action.teamReady.left))
    a.teamMiss=miss(p,a)
    q.action.teamMiss=miss(q,q.action)
    if(Math.max(a.teamMiss,q.action.teamMiss)>.03)return
    b.carriers=names
    for(const [r,sign] of [[p,1],[q,-1]]){
      r.held='cube'
      r.brace='left'
      r.action.teamTakenAt=s.time
      r.sharedCube={nx:nx*sign,nz:nz*sign,dx:b.x-r.x,dz:b.z-r.z,low:b.y-r.y}
    }
    attempts.delete(s)
    return
  }
  if(!b.carriers)return
  const [p,q]=b.carriers.map(n=>s.people[n])
  if(!p?.sharedCube||!q?.sharedCube||p.away||q.away||p.fall||q.fall||p.held!=='cube'||q.held!=='cube'){
    if(!(p?.sharedCube&&releaseSharedCube(s,p)||q?.sharedCube&&releaseSharedCube(s,q)))delete b.carriers
    return
  }
  const center=r=>({x:(r.hand.x+r.left.x)/2-r.sharedCube.nx*width.cube,
    y:(r.hand.y+r.left.y)/2,z:(r.hand.z+r.left.z)/2-r.sharedCube.nz*depth.cube})
  const u=center(p),v=center(q),error=gap(u,v)
  if(error>.14){
    releaseSharedCube(s,p,'Shared grip separated by '+measured(error*100)+' cm.')
    return
  }
  const x=(u.x+v.x)/2,y=Math.max((p.y+q.y)/2+h.cube,(u.y+v.y)/2),z=(u.z+v.z)/2
  if(dt>0)Object.assign(b,{vx:(x-b.x)/dt,vy:(y-b.y)/dt,vz:(z-b.z)/dt})
  Object.assign(b,{x,y,z})
}
