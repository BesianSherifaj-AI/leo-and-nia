// Worker-only observations. Pressure and fatigue are estimates from loads, never inferred emotions.
import {mass} from './item-spec.js'
import {freshBody} from './senses.js'
import {noRoom} from './grid.js'
import {inside,solids,surfaces} from './places.js'
import {groundAt,footLevel} from './stride.js'

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sides=['right','left']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const state=p=>(p.sense??=freshBody()).body??={contacts:[],loadKg:0,fatigue:{},balance:'stable'}
const weight=(s,n)=>70*(s.people[n].size||s.cast?.[n]?.look?.size||1)**3
const slot=side=>side==='right'?'held':'heldLeft'
const palm=side=>side==='right'?'hand':'left'
const idle=p=>p.away||p.air||p.ride||p.seated||p.sitProgress||p.ground||p.vy||p.asleep
const fatigue=b=>Math.max(b.fatigue['left thigh']||0,b.fatigue['right thigh']||0)

function available(s,n,p,x,z){
  if(Math.abs(groundAt(s,p,x,z)-p.y)>.19)return false
  if(!inside({x,z})&&noRoom(s,x,z,p.y))return false
  if(!s.practiceRoom){
    for(const t of [surfaces.table,surfaces.bench,...Object.values(solids)])if(t&&Math.abs(t.x-x)<t.rx+.065&&Math.abs(t.z-z)<t.rz+.1&&p.y<t.top-.01)return false
    for(const k in s.people)if(k!==n&&!s.people[k].away&&Math.hypot(x-s.people[k].x,z-s.people[k].z)<.29)return false
  }
  return true
}

// An external contact transfers horizontal momentum in world axes. A
// vertical landing is measured separately, from the engine's fall speed.
export function applyImpulse(s,n,i){
  const p=s.people[n]
  if(!p?.gait||p.away||p.fall||!Number.isFinite(i?.x)||!Number.isFinite(i?.z))return false
  const v=p.gait.balance??={x:0,z:0},kg=weight(s,n)+state(p).loadKg
  v.x+=i.x/kg;v.z+=i.z/kg
  return true
}

export function requestRise(p){
  if(p?.fall?.phase!=='down')return false
  p.fall.phase='rising';p.fall.time=0
  return true
}
function advanceFall(p,b,dt){
  const f=p.fall
  p.ground=true
  if(f.phase==='falling'){
    f.time+=dt
    // Constant acceleration into knee flexion followed by a braced landing.
    f.speed+=9.81*dt
    f.progress=clamp(f.progress+dt*f.speed/.77)
    p.crouch=f.bend+(.62-f.bend)*f.progress
    if(f.progress>=1){
      f.phase='down';f.time=0
      p.motor.landing=f.speed
    }
  }else if(f.phase==='rising'){
    const t=clamp((f.time+=dt)/(1.04+.54*f.tired))
    f.progress=1-t*t*(3-2*t);p.crouch=.62*f.progress
    if(t>=1){delete p.fall;p.ground=false;b.cause=null}
  }else p.crouch=.62
  b.balance=!p.fall?'stable':f.phase==='falling'?'lost':f.phase
  return null
}
function lose(p,b,dx,dz,cause){
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw),d=Math.max(.001,Math.hypot(dx,dz))
  const g=p.gait
  p.fall={phase:'falling',cause,progress:0,time:0,bend:p.crouch,speed:0,tired:fatigue(b),
    lean:p.motor.lean||0,advance:p.motor.advance||0,drop:p.motor.drop||0,
    side:(dx*cs+dz*sn)/d,forward:(dx*sn-dz*cs)/d,
    feet:{left:{...p.feet.left},right:{...p.feet.right}}}
  p.ground=true
  b.balance='lost';b.cause=cause
  g.balance.x=g.balance.z=0;g.holdStep=false
  return null
}

// Signed distance from the predicted centre to the boundary of the sole
// hull. Sweep one shoe along the line between ankles, in body coordinates.
function margin(p,x,z){
  let a=p.feet.left,c=p.feet.right
  if(!a.support&&!c.support)return null
  if(!a.support)a=c
  if(!c.support)c=a
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  const dx=c.x-a.x,dz=c.z-a.z,d=Math.hypot(dx,dz)
  const r=(x-a.x)*cs+(z-a.z)*sn,f=(x-a.x)*sn-(z-a.z)*cs-.055
  const u=dx*cs+dz*sn,v=dx*sn-dz*cs
  const edge=Math.min(.052+Math.abs(u)*.5-Math.abs(r-u*.5),.12+Math.abs(v)*.5-Math.abs(f-v*.5))
  if(d<.001)return edge
  return Math.min(edge,(.052*Math.abs(v)+.12*Math.abs(u)-Math.abs(v*r-u*f))/d)
}

// Hof's extrapolated centre of mass, x + v sqrt(l/g). Planned locomotion
// already commits a landing, so only an unplanned disturbance adds a step.
export function balance(s,n,dt){
  const p=s.people[n],g=p.gait
  if(!g||!p.feet)return null
  const b=state(p),v=g.balance??={x:0,z:0}
  if(p.fall)return advanceFall(p,b,dt)
  const dist=Math.hypot(g.x-p.x,g.z-p.z)
  if(idle(p)||dist>.48){
    v.x=v.z=0;g.holdStep=false;b.balance='stable';b.cause=null;return null
  }
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  const m=p.motor,mag=Math.hypot(v.x,v.z),tired=fatigue(b)
  const lead=Math.sqrt(Math.max(.2,.91-p.crouch)/9.81),decay=Math.exp(-dt*(6-2*tired))
  const push=mag*lead
  const stance=!g.travelling&&dist<.002&&!g.swing&&!p.knees
  let edge
  if(stance&&(p.y>.03||!inside(p))){
    for(const side of sides){
      const f=p.feet[side]
      if(f.support&&footLevel(s,p,f)<f.y+(f.pivot||0)*Math.sin(f.roll||0)-.075){
        edge=side;break
      }
    }
  }
  const intent=m.reach>.04||Math.abs(p.posture?.lean||0)>.2||Math.abs(p.joints?.torsoPitch||0)>32
  const reach=stance&&intent&&b.margin!=null&&b.margin<-.025
  const dx=(b.com?.x??g.x)-g.x+(v.x+(reach?b.velocity.x:0))*lead
  const dz=(b.com?.z??g.z)-g.z+(v.z+(reach?b.velocity.z:0))*lead
  v.x*=decay;v.z*=decay
  g.holdStep=!!g.holdStep&&(intent||mag>.055||!!g.swing?.catch||g.edgeStep&&stance)
  if(g.swing?.catch&&intent&&b.com){
    // A foot already in flight can still be overtaken by the moving trunk.
    // Include the intended landing in the base before judging the loss.
    const a=g.swing,com=b.com,vel=b.velocity
    const tx=com.x+vel.x*lead,tz=com.z+vel.z*lead
    const span=margin({yaw:p.yaw,feet:{left:{...a.base,support:1},right:{...a.dest,support:1}}},tx,tz)
    if(span<-.095+.036*tired)return lose(p,b,tx-p.x,tz-p.z,'overreach')
  }
  if(mag<.035&&!edge&&!reach&&!g.swing?.catch){
    b.balance='stable';b.cause=null;return null
  }
  const cause=edge?'foot lost support':reach?'overreach':g.swing?.catch&&b.cause||'push'
  b.balance='correcting';b.cause=cause
  if(push>.54-.135*tired||reach&&-b.margin>.27-.065*tired)return lose(p,b,dx,dz,cause)
  if(g.swing||!edge&&!reach&&push<.13-.024*tired)return null
  const side=edge||((dx*cs+dz*sn)<0?'left':'right')
  const r=Math.min(1,(.36-.09*tired)/Math.max(.001,Math.hypot(dx,dz)))
  const lateral=side==='left'?-.067:.067
  let x=p.x+dx*r+lateral*cs,z=p.z+dz*r+lateral*sn
  if(edge&&!available(s,n,p,x,z)){
    // A narrow tread may only fit the unloaded foot in tandem with the other.
    const base=p.feet[side==='left'?'right':'left']
    for(const f of [-.29,.29]){
      const a=base.x+lateral*.66*cs+f*sn,c=base.z+lateral*.66*sn-f*cs
      if(available(s,n,p,a,c)){x=a;z=c;break}
    }
  }
  if(!available(s,n,p,x,z)||reach&&g.holdStep&&Math.hypot(p.feet[side].x-x,p.feet[side].z-z)<.05)
    return lose(p,b,dx,dz,cause)
  g.holdStep=true;g.edgeStep=!!edge
  return {side,x,z}
}

function joined(p,q,a,n){
  const other=q?.action
  return a?.op==='greet'&&a.joined!=null&&other?.op==='greet'&&other.joined!=null&&other.to===n&&other.kind===a.kind&&!p.away&&!q.away
}
function meet(p,side,target,normal,dt){
  const key=palm(side),h=p.motor?.[side],pose=p.action.gripPose??={},from=pose[key]||p[key]
  const t=Math.min(1,dt*1.65/Math.max(.00001,distance(from,target)))
  pose[key]=p[key]={x:from.x+t*(target.x-from.x),y:from.y+t*(target.y-from.y),z:from.z+t*(target.z-from.z)}
  if(h)h.normal=normal
}
// Process both participants together. Joining, declining and ending remain with the action owner.
export function resolvePairs(s,dt){
  for(const n in s.people){
    const p=s.people[n],a=p.action,k=a?.to,q=s.people[k]
    if(!(n<k)||!joined(p,q,a,n)||p.held||q.held)continue
    const d=Math.hypot(q.x-p.x,q.z-p.z)
    if(d<.1||d>1.12||Math.abs(p.y-q.y)>.26)continue
    const x=(q.x-p.x)/d,z=(q.z-p.z)/d
    if(a.kind==='hug'){
      if(d>.675||p.heldLeft||q.heldLeft)continue
      const t=clamp(Math.min(a.t-a.joined,q.action.t-q.action.joined)/.38),u=t*t*(3-2*t)
      for(const person of [p,q]){
        person.motor.lean+=.17*u
        person.motor.shift+=.077*u
        person.motor.close=u
        const other=person===p?q:p,sgn=person===p?1:-1
        for(const side of sides){
          const r=side==='left'?-.191:.187,up=side==='left'?1.37:1.115
          // Open outside the shoulders, wrap in only after clearing the
          // flank. End on the rear quadrant of the partner's torso.
          const around=clamp((u-.51)/.49),wrap=around*around*(3-2*around)
          const reach=d-.09+.172*wrap,dx=sgn*x,dz=sgn*z
          const lateral=Math.sign(r)*(.29-.118*wrap)
          meet(person,side,{x:person.x+dx*reach-dz*lateral,y:other.y+up,z:person.z+dz*reach+dx*lateral},
            {x:.8*dz*Math.sign(r)-.6*dx,y:0,z:-.8*dx*Math.sign(r)-.6*dz},dt)
          person.elbows??={}
          person.elbows[side]={x:person.x+dx*.31-dz*r*2.2,y:person.y+up-.04,z:person.z+dz*.31+dx*r*2.2}
        }
      }
    }else if(a.kind==='handshake'||a.kind==='high five'||a.kind==='hold hands'){
      const vertical=a.kind==='high five',nx=vertical?x:z,nz=vertical?z:-x
      const cx=(p.x+q.x)*.5,cz=(p.z+q.z)*.5
      const t=Math.min(a.t-a.joined,q.action.t-q.action.joined)
      const stroke=a.kind==='handshake'?.036*Math.sin(13*t)*Math.sin(Math.PI*clamp(t/1.84))**2:0
      const cy=a.kind==='handshake'?Math.min(p.y,q.y)+1.05+stroke:(p.hand.y+q.hand.y)*.5
      meet(p,'right',{x:cx-.016*nx,y:cy,z:cz-.016*nz},{x:nx,y:0,z:nz},dt)
      meet(q,'right',{x:cx+.016*nx,y:cy,z:cz+.016*nz},{x:-nx,y:0,z:-nz},dt)
      if(!vertical)for(const person of [p,q]){
        const curl=person.motor.right.curl
        const closing=clamp(1-distance(p.hand,q.hand)*5)
        for(const digit in curl)curl[digit]+=(.57-curl[digit])*closing
      }
    }
  }
}
function add(b,part,other,forceN=null,heat=null){
  b.contacts.push({part,other,forceN:forceN==null?null:Math.round(forceN*10)/10,heat})
}
function strain(b,key,effort,dt){
  const old=b.fatigue[key]||0
  b.fatigue[key]=clamp(old+dt*(effort*effort*(1-old)/24-(1-effort)*old/14))
}
// Lumped segment masses: trunk and head 54%, legs 36%, arms 10%.
// Hands and loads contribute at their actual solved locations, never at
// unreachable goals. Coordinates are in metres in the worker's world.
function measure(p,b,kg,dt){
  const m=p.motor||{},j=p.joints||{},cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  const pitch=(m.lean||0)-(j.torsoPitch||0)*Math.PI/180*(1-(m.fall||0))
  const shift=m.shift||0,back=(p.ride||p.ground?0:.194*clamp(p.crouch/.64)*(1-(p.sitProgress||0)))-(m.advance||0)
  const hipX=p.x+shift*cs-back*sn,hipY=p.y+.91-p.crouch-(m.drop||0),hipZ=p.z+shift*sn+back*cs
  const forward=.30*Math.sin(pitch),side=.26*Math.sin(m.fallRoll||0)
  let x=.54*(hipX+forward*sn+side*cs),y=.54*(hipY+.30*Math.cos(pitch)),z=.54*(hipZ-forward*cs+side*sn)
  for(const s of sides){
    const hand=p[palm(s)],foot=p.feet?.[s]||p,k=p.knees?.[s]
    const load=p[slot(s)]||(s==='left'&&p.brace?p.held:null)
    const fraction=load?(mass[load]||0)/kg/(p.brace?2:1):0
    const knee=.11*clamp(p.crouch/.6)
    x+=.18*((hipX+foot.x)*.5+(k?(k.x-(hipX+foot.x)*.5)*.5:knee*sn))
    z+=.18*((hipZ+foot.z)*.5+(k?(k.z-(hipZ+foot.z)*.5)*.5:-knee*cs))
    y+=.18*(.58*hipY+.42*(foot.y+.104))
    x+=.03*(hipX+.49*Math.sin(pitch)*sn)+(.02+fraction)*hand.x
    z+=.03*(hipZ-.49*Math.sin(pitch)*cs)+(.02+fraction)*hand.z
    y+=.03*(hipY+.49*Math.cos(pitch))+(.02+fraction)*hand.y
  }
  const ratio=kg/(kg+b.loadKg),prev=b.com
  const com=b.com={x:x*ratio,y:y*ratio,z:z*ratio},v=b.velocity??={x:0,y:0,z:0}
  const jump=!prev||!dt||distance(com,prev)>.48,alpha=1-Math.exp(-dt*16)
  for(const key of ['x','y','z'])v[key]=jump?0:v[key]+((com[key]-prev[key])/dt-v[key])*alpha
  const tau=Math.sqrt(Math.max(.2,hipY-p.y)/9.81)
  const vx=p.gait?.balance?.x||0,vz=p.gait?.balance?.z||0
  b.margin=p.feet&&!p.air&&!p.ride&&!p.ground&&!p.seatContact?margin(p,com.x+(v.x+vx)*tau,com.z+(v.z+vz)*tau):null
  if(!p.feet)return .5
  const l=p.feet.left,r=p.feet.right,dx=r.x-l.x,dz=r.z-l.z
  return clamp(((com.x-l.x)*dx+(com.z-l.z)*dz)/Math.max(.001,dx*dx+dz*dz),.04,.96)
}
function pairContacts(s,n,p,b){
  for(const k in s.people){
    const q=s.people[k]
    if(n===k||q.away||Math.hypot(p.x-q.x,p.z-q.z)>1.8)continue
    for(const side of sides){
      if(p[slot(side)]||p.brace)continue
      const f=p[palm(side)],r=Math.hypot(f.x-q.x,f.z-q.z)
      // Observe measured surface contact even for two independently controlled free hands.
      if(Math.abs(r-.19)<.023&&f.y-q.y+q.crouch>.9&&f.y-q.y+q.crouch<1.42){
        add(b,side+' hand',k+'’s side')
      }
      for(const other of sides)if(!q[slot(other)]&&!q.brace&&distance(f,q[palm(other)])<=.037){
        add(b,side+' hand',k+'’s '+other+' hand')
      }
    }
    const a=p.action
    if(a?.to!==k||!joined(p,q,a,n)||p.held||q.held)continue
    const met=a.kind==='hug'?sides.every(side=>b.contacts.some(c=>c.part===side+' hand'&&c.other===k+'’s side')):
      distance(p.hand,q.hand)<=(a.kind==='fist bump'?.085:.037)
    if(met)a.contact=true
  }
}
export function stepTouch(s,dt,events=[]){
  for(const n in s.people){
    const p=s.people[n],b=state(p)
    b.contacts.length=0;b.loadKg=0
    if(p.away)continue
    const count=(p.feet?.left.support||0)+(p.feet?.right.support||0)
    for(const side of sides){
      const id=p[slot(side)]||(side==='left'&&p.brace==='left'?p.held:null)
      const h=p.motor?.[side],f=p[palm(side)],load=id?(mass[id]||0)/(p.brace==='left'?2:1):0
      b.loadKg+=load
      if(id){
        const food=s.things?.find(t=>t.id===id)?.food
        add(b,side+' hand',id,load*9.81,food?.hot>s.time?'hot':null)
      }
      const lever=Math.hypot(f.x-p.x,f.z-p.z)
      const effort=clamp((load*9.81*lever/22)+.26*clamp((f.y-p.y+p.crouch-.85)/.7))
      if(h)h.effort=effort
      strain(b,side+' arm',effort,dt)
    }
    const kg=weight(s,n),right=measure(p,b,kg,dt)
    const seated=!!(p.seatContact||p.ground&&p.crouch>=.615)
    const force=(kg+b.loadKg)*(9.81+Math.min(30,(p.motor?.landing||0)/.12))
    if(seated)add(b,'hips',p.ground?'ground':p.seated,force*(count?.76:1))
    for(const side of sides){
      const foot=p.feet?.[side],share=count===2?(side==='right'?right:1-right):count>0?foot.support/count:0
      if(share&&!p.air&&!p.ride){
        const surface=foot.y>.25&&!s.practiceRoom&&inside(foot)?
          Math.abs(foot.x+3)<.96&&Math.abs(foot.z+1.5)<.38?'bench':
          Math.abs(foot.x-surfaces.table.x)<1.01&&Math.abs(foot.z-surfaces.table.z)<.58?'table':'cube':
          inside(foot)?'floor':'ground'
        add(b,side+' foot',surface,force*share*(seated?.24:1))
      }
      const m=p.motor||{}
      const effort=seated||p.air||p.ride?0:clamp(share*(p.crouch*2.65+(m.drive||0)*.69+
        Math.max(0,m.drop||0)*2.5+(m.landing||0)*.2+b.loadKg*.034)+(b.balance==='correcting'?.27:0))
      strain(b,side+' thigh',effort,dt)
      if(m[side]){m[side].legEffort=effort;m[side].legFatigue=b.fatigue[side+' thigh']}
    }
    pairContacts(s,n,p,b)
  }
  for(const e of events){
    const p=s.people[e.name]
    if(!p||p.away)continue
    const b=state(p),i=e.impulseNs
    add(b,e.part,e.other,i?Math.hypot(i.x,i.y,i.z)/Math.max(dt,.001):null)
    if(i&&p.gait){
      applyImpulse(s,e.name,i)
      b.impact={part:e.part,other:e.other,forceN:b.contacts.at(-1).forceN,at:s.time}
    }
  }
}

export function feelText(s,n){
  const b=s.people[n]?.sense?.body
  if(!b)return s.people[n]?.motor?.limit||''
  const parts=[]
  if(s.people[n].motor?.limit)parts.push(s.people[n].motor.limit)
  const cause=b.cause==='push'?'a push':b.cause==='overreach'?'reaching too far':'losing my footing'
  if(b.balance==='lost')parts.push('Falling after '+cause+'.')
  else if(b.balance==='down')parts.push('I fell. My hips are on the ground.')
  else if(b.balance==='rising')parts.push('Pushing up from the ground.')
  else if(b.balance==='correcting')parts.push('Shifting weight after '+cause+'.')
  if(b.impact&&s.time>b.impact.at&&s.time-b.impact.at<1.5)
    parts.push(b.impact.other+' hit my '+b.impact.part+(b.impact.forceN>120?' hard.':'.'))
  for(const c of b.contacts){
    if(c.part.endsWith(' foot')&&c.forceN<1100||c.part==='hips')continue
    const force=c.forceN==null?'':c.forceN>120?' hard':c.forceN>12?' firmly':' lightly'
    parts.push('My '+c.part+' touches '+(c.heat?c.heat+' ':'')+c.other+force+'.')
  }
  if(b.loadKg>=.5)parts.push('Carrying '+Number(b.loadKg.toFixed(2))+' kg.')
  for(const key in b.fatigue)if(b.fatigue[key]>.45)parts.push('My '+key+' is tiring.')
  let out=''
  for(const part of parts)if((out+' '+part).trim().split(/\s+/).length<=40)out+=(out?' ':'')+part
  return out
}
