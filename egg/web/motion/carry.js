import {kindOf,itemHeight,itemWidth,itemDepth} from '../item-spec.js'
import {carryLimitKg,carryShareKg,gravity,teamLiftFacts,teamHandLiftFacts} from '../weight.js'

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
  const r=nx?itemWidth(id,b):itemDepth(id,b),grip=(nx?itemDepth(id,b):itemWidth(id,b))*.67
  const x=b.x+nx*r,z=b.z+nz*r
  return [{x:x+nz*grip,y:b.y,z:z-nx*grip},{x:x-nz*grip,y:b.y,z:z+nx*grip}]
}
const measured=x=>Number(x.toFixed(2))
export const canTryEdge=id=>['cube','block'].includes(kindOf(id))

// The far bottom edge is fixed. Both the centre of mass and the near
// grip move on circles about it. Release returns the load under gravity.
function rock(id,b,e,angle){
  const r=e.nx?itemWidth(id,b):itemDepth(id,b),half=itemHeight(id,b),c=Math.cos(angle),s=Math.sin(angle)
  const dx=r*(c-1)-half*s,dy=half*(c-1)+r*s
  b.x+=e.nx*(dx-e.dx);b.z+=e.nz*(dx-e.dx);b.y+=dy-e.dy
  e.dx=dx;e.dy=dy;e.angle=angle
  if(!angle)delete b.edgeTilt
  else b.edgeTilt=e
}
export function tiltedHalf(s,id,b,dt){
  const e=b.edgeTilt,r=e.nx?itemWidth(id,b):itemDepth(id,b),half=itemHeight(id,b)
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
  if(!canTryEdge(id)||!b||b.hidden||speed(b)>.12||Math.abs(b.y-itemHeight(id,b)-(b.edgeTilt?.dy||0)-p.y)>.018)return null
  if(b.edgeTilt&&b.edgeTilt.by!==n)return null
  const edge=a.edgeAttempt??={at:s.time,axis:axis(p.x-b.x,p.z-b.z)}
  const [nx,nz]=edge.axis,[right,left]=points(b,nx,nz,id)
  if(b.edgeTilt){
    const angle=b.edgeTilt.angle,r=nx?itemWidth(id,b):itemDepth(id,b)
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
    const r=nx?itemWidth(id,b):itemDepth(id,b),inertia=assessment.loadKg*4/3*(r*r+itemHeight(id,b)**2)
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

const matches=(p,n,a)=>p?.action?.op==='take'&&p.action.target===a.target&&!!p.action.both===!!a.both&&p.action.partner===n

export function shareOverlappingTake(s,n,p,a,b,load){
  if(!b||p.sharedGrip||p.brace||(a.both?p.held||p.heldLeft:p[a.hand==='left'?'heldLeft':'held'])||p.air||p.fall||Math.hypot(p.x-b.x,p.z-b.z)>.82)return false
  let partner
  for(const name in s.people){
    const q=s.people[name],act=q.action||(!q.lower&&q.queue?.[0])
    if(name===n||q.away||q.brace||q.sharedGrip||q.air||q.fall||act?.op!=='take'||act.target!==a.target||!!act.both!==!!a.both||act.partner||a.both&&load<=carryLimitKg(s,name))continue
    if(act.both?q.held||q.heldLeft:q[act.hand==='left'?'heldLeft':'held'])continue
    if(Math.hypot(q.x-b.x,q.z-b.z)>.82||(p.x-b.x)*(q.x-b.x)+(p.z-b.z)*(q.z-b.z)>=0)continue
    if(partner)return false
    partner=name
  }
  if(!partner)return false
  const q=s.people[partner],other=q.action||q.queue[0]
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

export function takeSharedGrip(s,n,p,a,b,dt,k,end){
  const id=a.target,half=itemHeight(id,b)??.12,both=!!a.both
  if(a.teamRejection)return end(false,a.teamRejection)
  if(a.teamTakenAt!=null){
    if(p.sharedGrip?.id!==id)return end(false,p.touch||'Shared grip lost.')
    const t=clamp((s.time-a.teamTakenAt)/.95)
    p.crouch=a.teamLow*(1-ease(t))
    k.rest(p)
    if(t===1)end(true,'Supported '+measured(carryShareKg(s,n,id))+' kg of '+id+' with '+a.partner+'.')
    return
  }
  const q=s.people[a.partner]
  if(!q||q.away)return end(false,a.partner+' is outside the room.')
  if(p.air||p.sharedGrip||p.brace||(both?p.held||p.heldLeft:p[a.hand==='left'?'heldLeft':'held']))
    return end(false,(both?'Two free hands':'A free '+a.hand+' hand')+' and level footing are required.')
  if(!b||k.owner(s,id)||speed(b)>.12||b.hidden||b.y-p.y<half-.018||b.y-p.y>1.36)
    return end(false,id+' must be loose, supported and within grip height.')
  if(!matches(q,n,a)){
    if(a.teamMatchedAt!=null)return end(false,'Shared lift with '+a.partner+' ended after '+measured(s.time-a.teamMatchedAt)+' s.')
    if(a.t>=8)end(false,'No matching lift from '+a.partner+' after '+measured(a.t)+' s.')
    return
  }
  a.teamMatchedAt??=s.time
  const names=[n,a.partner].sort(),facts=(both?teamLiftFacts:teamHandLiftFacts)(s,names,id)
  if(!facts.canLift){
    q.action.teamRejection=facts.text
    return end(false,facts.text)
  }
  let active=attempts.get(s)
  if(!active)attempts.set(s,active=new Map())
  let attempt=active.get(id)
  if(!attempt||attempt.a!==s.people[names[0]].action||attempt.b!==s.people[names[1]].action){
    const first=s.people[names[0]],other=s.people[names[1]]
    const [nx,nz]=axis(first.x-other.x,first.z-other.z)
    attempt={id,names,nx,nz,a:first.action,b:other.action,x:b.x,y:b.y,z:b.z}
    active.set(id,attempt)
  }
  if(gap(attempt,b)>.014)return end(false,id+' moved '+measured(gap(attempt,b)*100)+' cm during the approach.')
  const sign=names[0]===n?1:-1,nx=attempt.nx*sign,nz=attempt.nz*sign
  const r=(nx?itemWidth(id,b):itemDepth(id,b))??.12
  const spread=both?Math.min(.18,((nx?itemDepth(id,b):itemWidth(id,b))??.12)*.67):0
  const stance=r+(both?.30:.34),side=both?0:a.hand==='left'?-.13:.13
  const face={x:b.x+stance*nx-side*nz,z:b.z+stance*nz+side*nx}
  if(a.teamReachAt==null){
    // Back away from a close load while facing it. Turning around twice
    // before reaching makes two close bodies walk through each other.
    const d=Math.hypot(face.x-p.x,face.z-p.z)
    let there
    if(!both&&d<.32){
      const step=Math.min(1,dt*.9/Math.max(.001,d))
      p.yaw=wrap(p.yaw+clamp(wrap(Math.atan2(-nx,nz)-p.yaw),-4*dt,4*dt))
      if(d<=.005)there=true
      else if(!k.move(s,n,(face.x-p.x)*step,(face.z-p.z)*step))there=false
    }else there=k.steer(s,n,p,a,face,.004,dt)
    if(there===false)return end(false,'Clear approach stopped '+measured(Math.hypot(p.x-face.x,p.z-face.z)*100)+' cm from the grip stance.')
    if(!there)return
    const yaw=Math.atan2(-nx,nz),turn=wrap(yaw-p.yaw)
    p.yaw=wrap(p.yaw+clamp(turn,-4*dt,4*dt))
    k.rest(p)
    if(Math.abs(turn)>.01)return
    a.teamReachAt=s.time
    a.teamLow=clamp(1.04-b.y+p.y,0,.80)
    a.teamBend=p.crouch
    a.teamRight={...p.hand}
    a.teamLeft={...p.left}
  }
  const u=ease(clamp((s.time-a.teamReachAt)/.78))
  const right={x:b.x+nx*r+nz*spread,y:b.y,z:b.z+nz*r-nx*spread}
  const left={x:b.x+nx*r-nz*spread,y:b.y,z:b.z+nz*r+nx*spread}
  p.crouch=a.teamBend+(a.teamLow-a.teamBend)*u
  delete p.elbows
  if(both||a.hand!=='left')p.hand=k.mix(a.teamRight,right,u)
  if(both||a.hand==='left')p.left=k.mix(a.teamLeft,left,u)
  if(u===1)a.teamReady={right,left,r,spread,nx,nz}
  if(s.time-a.teamReachAt>2.5){
    const miss=Math.max(gripMiss(p,a),q.action.teamMiss||0,a.teamMiss||0)
    end(false,'Shared grip missed by '+measured(miss*100)+' cm after '+measured(s.time-a.teamReachAt)+' s.')
  }
}

// Upgrade the two earlier save layouts without moving an object or granting
// a grip to a resident who was only queuing a take.
export function restoreSharedGrips(s){
  for(const id in s.sharedLifts){
    const row=s.sharedLifts[id],names=Array.isArray(row)?row:row?.members,b=s.items?.[id]
    if(!b||names?.length!==2||!names.every(n=>s.people[n]?.held===id||s.people[n]?.heldLeft===id)){
      delete s.sharedLifts[id]
      continue
    }
    b.carriers=names
    for(const n of names){
      const p=s.people[n]
      if(p.sharedGrip)continue
      const [nx,nz]=axis(p.x-b.x,p.z-b.z)
      p.sharedGrip={id,nx,nz,slot:p.held===id?'held':'heldLeft',both:!!p.brace,
        low:b.y-p.y,bend:p.crouch,r:(nx?itemWidth(id,b):itemDepth(id,b))??.12,spread:0,dx:b.x-p.x,dz:b.z-p.z}
    }
  }
}

export function poseSharedGrip(p){
  const g=p.sharedGrip
  if(!g||p[g.slot||'held']!==g.id)return false
  const t=clamp(1-p.crouch/(g.bend||.78)),y=p.y+g.low+(1.04-g.low)*t
  const x=p.x+g.dx+g.nx*g.r,z=p.z+g.dz+g.nz*g.r
  if(g.both||g.slot==='held')p.hand={x:x+g.nz*g.spread,y,z:z-g.nx*g.spread}
  if(g.both||g.slot==='heldLeft')p.left={x:x-g.nz*g.spread,y,z:z+g.nx*g.spread}
  delete p.elbows
  return true
}

export function releaseSharedGrip(s,p,reason='Shared grip released.'){
  const id=p.sharedGrip?.id,b=s.items?.[id]
  if(!id)return null
  for(const n of b?.carriers||s.sharedLifts?.[id]||Object.keys(s.people)){
    const q=s.people[n]
    if(q?.sharedGrip?.id!==id)continue
    if(q.held===id){q.held=null;delete q.brace}
    if(q.heldLeft===id)q.heldLeft=null
    delete q.sharedGrip
    q.touch=reason
  }
  if(b)delete b.carriers
  if(s.sharedLifts)delete s.sharedLifts[id]
  return b
}

function gripMiss(p,a){
  const g=a.teamReady
  return Math.max(a.both||a.hand!=='left'?gap(p.hand,g.right):0,a.both||a.hand==='left'?gap(p.left,g.left):0)
}
const firstCenter={},secondCenter={}
function center(p,out){
  const g=p.sharedGrip,r=g.slot==='heldLeft'?p.left:p.hand,l=g.both?p.left:r
  out.x=(r.x+l.x)/2-g.nx*g.r;out.y=(r.y+l.y)/2;out.z=(r.z+l.z)/2-g.nz*g.r
  return out
}

// Grant contact only after both arm solvers have actually reached the faces.
export function stepCarry(s,dt){
  const active=attempts.get(s)
  if(active)for(const [id,attempt] of active){
    const {names,a}=attempt,b=s.items[id],p=s.people[names[0]],q=s.people[names[1]]
    if(!b||p?.action!==a||q?.action!==attempt.b||p.fall||q.fall||p.away||q.away)active.delete(id)
    else if(a.teamReady&&q.action.teamReady){
      a.teamMiss=gripMiss(p,a)
      q.action.teamMiss=gripMiss(q,q.action)
      if(Math.max(a.teamMiss,q.action.teamMiss)<=.03){
        b.carriers=names
        s.sharedLifts??={}
        s.sharedLifts[id]=names
        for(const r of [p,q]){
          const act=r.action,{nx,nz,r:radius,spread}=act.teamReady,slot=act.hand==='left'?'heldLeft':'held'
          r[slot]=id
          if(act.both)r.brace='left'
          act.teamTakenAt=s.time
          r.sharedGrip={id,slot,both:!!act.both,nx,nz,r:radius,spread,dx:b.x-r.x,dz:b.z-r.z,low:b.y-r.y,bend:act.teamLow}
        }
        active.delete(id)
      }
    }
  }
  for(const n in s.people){
    const p=s.people[n],g=p.sharedGrip
    if(!g)continue
    const id=g.id,b=s.items[id],names=b?.carriers
    if(names?.[1]===n&&s.people[names[0]]?.sharedGrip?.id===id)continue
    const q=s.people[names?.[1]]
    if(names?.[0]!==n||q?.sharedGrip?.id!==id||p.away||q.away||p.fall||q.fall||p[g.slot||'held']!==id||q[q.sharedGrip.slot||'held']!==id){
      releaseSharedGrip(s,p)
      continue
    }
    const u=center(p,firstCenter),v=center(q,secondCenter),error=gap(u,v)
    if(error>.14){
      releaseSharedGrip(s,p,'Shared grip separated by '+measured(error*100)+' cm.')
      continue
    }
    const x=(u.x+v.x)/2,y=Math.max((p.y+q.y)/2+(itemHeight(id,b)??.12),(u.y+v.y)/2),z=(u.z+v.z)/2
    if(dt>0){b.vx=(x-b.x)/dt;b.vy=(y-b.y)/dt;b.vz=(z-b.z)/dt}
    b.x=x;b.y=y;b.z=z
  }
}
