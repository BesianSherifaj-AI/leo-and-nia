import {hugContact} from './motion/partner.js'
// Worker-only observations. Pressure and fatigue are estimates from loads, never inferred emotions.
import {freshBody} from './senses.js'
import {dishHeat} from './world/heat-words.js'
import {noRoom,onLadder} from './grid.js'
import {inside,roomFurniture,surfaces} from './places.js'
import {groundAt,footLevel} from './stride.js'
import {gravity,massFor,bodyMassKg,carryLimitKg,carryLoadKg,carriedLoads,fallEnergyJ} from './weight.js'

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sides=['right','left']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const state=p=>(p.sense??=freshBody()).body??={contacts:[],loadKg:0,fatigue:{},balance:'stable'}
const slot=side=>side==='right'?'held':'heldLeft'
const palm=side=>side==='right'?'hand':'left'
const idle=p=>p.away||p.air||p.ride||p.seated||p.sitProgress||p.ground||p.vy||p.asleep
const fatigue=b=>Math.max(b.fatigue['left thigh']||0,b.fatigue['right thigh']||0)

function available(s,n,p,x,z){
  if(Math.abs(groundAt(s,p,x,z)-p.y)>.19)return false
  if(!inside({x,z})&&noRoom(s,x,z,p.y))return false
  if(!s.practiceRoom){
    for(const t of roomFurniture(s))if(t&&Math.abs(t.x-x)<t.rx+.065&&Math.abs(t.z-z)<t.rz+.1&&p.y<t.top-.01)return false
    for(const k in s.people)if(k!==n&&!s.people[k].away&&Math.hypot(x-s.people[k].x,z-s.people[k].z)<.29)return false
  }
  return true
}

// An external contact transfers horizontal momentum in world axes. A
// vertical landing is measured separately, from the engine's fall speed.
export function applyImpulse(s,n,i){
  const p=s.people[n]
  if(!p?.gait||p.away||p.fall||!Number.isFinite(i?.x)||!Number.isFinite(i?.z))return false
  const v=p.gait.balance??={x:0,z:0},kg=bodyMassKg(s,n)+carryLoadKg(s,n)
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
    // Integrate the same vertical distance used in the energy reading.
    // Older saved falls may already have travelled part of it.
    const height=Math.max(0,.62-f.bend)
    const distance=height*f.progress
    const next=Math.min(height,distance+f.speed*dt+gravity*dt*dt/2)
    f.time+=dt
    f.speed=Math.sqrt(Math.max(0,f.speed*f.speed+2*gravity*(next-distance)))
    f.progress=height>0?next/height:1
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
function lose(s,n,p,b,dx,dz,cause){
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw),d=Math.max(.001,Math.hypot(dx,dz))
  const g=p.gait
  p.fall={phase:'falling',cause,progress:0,time:0,bend:Math.min(.62,p.crouch),speed:0,tired:fatigue(b),
    energyJ:fallEnergyJ(bodyMassKg(s,n)+carryLoadKg(s,n),Math.max(0,.62-p.crouch)),
    lean:p.motor.lean||0,advance:p.motor.advance||0,drop:p.motor.drop||0,
    side:(dx*cs+dz*sn)/d,forward:(dx*sn-dz*cs)/d,
    feet:{left:{...p.feet.left},right:{...p.feet.right}}}
  p.ground=true
  b.balance='lost';b.cause=cause
  b.fallMargin=b.margin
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
  const rise=p.gait?.boardTilt
  const aToe=rise&&a.pivot>.10&&(a.roll||0)-(a.slope||0)<-.075
  const cToe=rise&&c.pivot>.10&&(c.roll||0)-(c.slope||0)<-.075
  const aLead=aToe?a.pivot*Math.cos(a.roll):.055,cLead=cToe?c.pivot*Math.cos(c.roll):.055
  const dx=c.x-a.x+(cLead-aLead)*sn,dz=c.z-a.z-(cLead-aLead)*cs,d=Math.hypot(dx,dz)
  const r=(x-a.x)*cs+(z-a.z)*sn,f=(x-a.x)*sn-(z-a.z)*cs-aLead
  const u=dx*cs+dz*sn,v=dx*sn-dz*cs,span=aToe&&cToe?.036:.12
  const edge=Math.min(.052+Math.abs(u)*.5-Math.abs(r-u*.5),span+Math.abs(v)*.5-Math.abs(f-v*.5))
  if(d<.001)return edge
  return Math.min(edge,(.052*Math.abs(v)+span*Math.abs(u)-Math.abs(v*r-u*f))/d)

}

// Hof's extrapolated centre of mass, x + v sqrt(l/g). Planned locomotion
// already commits a landing, so only an unplanned disturbance adds a step.
export function balance(s,n,dt){
  const p=s.people[n],g=p.gait
  if(!g||!p.feet)return null
  const b=state(p),v=g.balance??={x:0,z:0}
  if(p.fall)return advanceFall(p,b,dt)
  // The seat absorbs translation, but a horizontal impulse still rocks
  // the upper body. Integrate a critically damped return about the hips.
  const mtr=p.motor
  if(p.seatContact&&p.seated&&(v.x||v.z||mtr.seatSway)){
    const sway=mtr.seatSway??={x:0,z:0,vx:0,vz:0}
    const rate=11,decay=Math.exp(-dt*rate)
    const vx=sway.vx+v.x,vz=sway.vz+v.z
    const x=vx+rate*sway.x,z=vz+rate*sway.z
    sway.x=(sway.x+dt*x)*decay;sway.z=(sway.z+dt*z)*decay
    sway.vx=(vx-dt*rate*x)*decay;sway.vz=(vz-dt*rate*z)*decay
    if(Math.hypot(sway.x,sway.z,sway.vx,sway.vz)<.0001)delete mtr.seatSway
  }else if(mtr?.seatSway)delete mtr.seatSway
  const dist=Math.hypot(g.x-p.x,g.z-p.z)
  if(idle(p)||dist>.48||p.action?.op==='climb'&&p.action.up&&onLadder(s,p)){
    v.x=v.z=0;g.holdStep=false;b.balance='stable';b.cause=null;return null
  }
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  const m=p.motor,mag=Math.hypot(v.x,v.z),tired=fatigue(b)
  const lead=Math.sqrt(Math.max(.2,.91-p.crouch)/gravity),decay=Math.exp(-dt*(6-2*tired))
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
    if(span<-.095+.036*tired)return lose(s,n,p,b,tx-p.x,tz-p.z,'overreach')
  }
  if(mag<.035&&!edge&&!reach&&!g.swing?.catch){
    b.balance='stable';b.cause=null;return null
  }
  const cause=edge?'foot lost support':reach?'overreach':g.swing?.catch&&b.cause||'push'
  b.balance='correcting';b.cause=cause
  if(push>.54-.135*tired||reach&&-b.margin>.27-.065*tired)return lose(s,n,p,b,dx,dz,cause)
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
    return lose(s,n,p,b,dx,dz,cause)
  g.holdStep=true;g.edgeStep=!!edge
  return {side,x,z}
}

function joined(p,q,a,n){
  const other=q?.action
  return a?.op==='greet'&&a.joined!=null&&other?.op==='greet'&&other.joined!=null&&other.to===n&&other.kind===a.kind&&!p.away&&!q.away
}
export {resolvePartners as resolvePairs} from './motion/partner.js'
function add(b,part,other,forceN=null,heat=null){
  b.contacts.push({part,other,forceN:forceN==null?null:Math.round(forceN*10)/10,heat})
}
function strain(b,key,effort,dt){
  const old=b.fatigue[key]||0
  b.strain[key]=effort
  b.fatigue[key]=clamp(old+dt*(effort*effort*(1-old)/24-(1-effort)*old/14))
}
// Lumped segment masses: trunk and head 54%, legs 36%, arms 10%.
// Hands and loads contribute at their actual solved locations, never at
// unreachable goals. Coordinates are in metres in the worker's world.
function measure(p,b,kg,loads,dt){
  const m=p.motor||{},j=p.joints||{},cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  const pitch=(m.lean||0)-(j.torsoPitch||0)*Math.PI/180*(1-(m.fall||0))
  const shift=m.shift||0,back=(p.ride||p.ground?0:.194*clamp(p.crouch/.64)*(1-(p.sitProgress||0)))-(m.advance||0)
  const hipX=p.x+shift*cs-back*sn,hipY=p.y+.91-p.crouch-(m.drop||0),hipZ=p.z+shift*sn+back*cs
  const forward=.30*Math.sin(pitch),side=.26*Math.sin(m.fallRoll||0)
  let x=.54*(hipX+forward*sn+side*cs),y=.54*(hipY+.30*Math.cos(pitch)),z=.54*(hipZ-forward*cs+side*sn)
  const stowed=(b.loadKg-loads.total)/kg
  x+=stowed*hipX;y+=stowed*hipY;z+=stowed*hipZ
  for(const side of sides){
    const hand=p[palm(side)],foot=p.feet?.[side]||p,k=p.knees?.[side]
    const fraction=loads[side]/kg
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
  const tau=Math.sqrt(Math.max(.2,hipY-p.y)/gravity)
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
      if(q.action?.kind==='hug'&&q.motor?.close?hugContact(q,f):Math.abs(r-.19)<.023&&f.y-q.y+q.crouch>.9&&f.y-q.y+q.crouch<1.42){
        add(b,side+' hand',k+(q.action?.kind==='hug'&&q.motor?.close?'’s upper back':'’s side'))
      }
      for(const other of sides)if(!q[slot(other)]&&!q.brace&&distance(f,q[palm(other)])<=.037){
        add(b,side+' hand',k+'’s '+other+' hand')
      }
    }
    const a=p.action
    if(a?.to!==k||!joined(p,q,a,n)||a.kind!=='shoulder touch'&&(p.held||q.held))continue
    if(a.kind!=='fist bump'&&!a.gripPose)continue
    if(a.kind==='shoulder touch'){
      if(a.shoulderContact)add(b,(a.shoulderSide||'right')+' hand',k+'’s '+(a.shoulderSide==='left'?'right':'left')+' shoulder')
      continue
    }
    if(a.kind==='handshake'){
      if(a.gripContact&&q.action.gripContact){add(b,'right hand',k+'’s right hand');a.contact=true}
      continue
    }
    const met=a.kind==='hug'?sides.every(side=>b.contacts.some(c=>c.part===side+' hand'&&c.other===k+'’s upper back')):
      distance(p.hand,q.hand)<=(a.kind==='fist bump'?.085:.037)
    if(met)a.contact=true
  }
}
export function stepTouch(s,dt,events=[]){
  const loads={}
  for(const n in s.people){
    const p=s.people[n],b=state(p)
    carriedLoads(s,n,loads)
    b.contacts.length=0
    b.loadKg=loads.total+(p.belt?massFor(s,p.belt):0)+(p.pocket?massFor(s,p.pocket):0)
    b.limitKg=carryLimitKg(s,n);b.oneHandLimitKg=b.limitKg/2
    b.overLimitKg=Math.max(0,b.loadKg-b.limitKg)
    b.strain??={}
    if(p.away)continue
    const count=(p.feet?.left.support||0)+(p.feet?.right.support||0)
    const attempt=p.action?.liftLoad
    for(const side of sides){
      const id=p[slot(side)]||(side==='left'&&p.brace==='left'?p.held:null)
      const h=p.motor?.[side],f=p[palm(side)],load=loads[side]+(attempt?.[side]||0)
      if(id||attempt?.[side]){
        const food=s.things?.find(t=>t.id===id)?.food
        add(b,side+' hand',id||attempt.id,load*gravity,food?dishHeat(s,id,food):null)
      }
      const lever=Math.hypot(f.x-p.x,f.z-p.z)
      const effort=clamp((load*9.81*lever/22)+.26*clamp((f.y-p.y+p.crouch-.85)/.7))
      if(h){h.effort=effort;h.load=load}
      strain(b,side+' arm',effort,dt)
    }
    const kg=b.bodyKg=bodyMassKg(s,n),right=measure(p,b,kg,loads,dt)
    const seated=!!(p.seatContact||p.ground&&p.crouch>=.615)
    const force=(kg+b.loadKg)*(gravity+Math.min(30,(p.motor?.landing||0)/.12))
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
    add(b,e.part,e.other,i?Math.hypot(i.x,i.y,i.z)/Math.max(dt,.001):e.forceN)
    if(i&&p.gait){
      applyImpulse(s,e.name,i)
      b.impact={part:e.part,other:e.other,forceN:b.contacts.at(-1).forceN,at:s.time}
    }
  }
}

export function feelText(s,n){
  const p=s.people[n],b=p?.sense?.body
  if(!b)return p?.motor?.limit||''
  const parts=[]
  if(s.people[n].motor?.limit)parts.push(s.people[n].motor.limit)
  const cause=b.cause==='push'?'a push':b.cause==='overreach'?'reaching too far':'losing my footing'
  if(b.balance==='lost')parts.push('Falling after '+cause+'.')
  else if(b.balance==='down')parts.push('I fell. My hips are on the ground.')
  else if(b.balance==='rising')parts.push('Pushing up from the ground.')
  else if(b.balance==='correcting')parts.push('Shifting weight after '+cause+'.')
  if(['lost','down','rising'].includes(b.balance)&&Number.isFinite(s.people[n].fall?.energyJ))
    parts.push('Fall energy '+Math.round(s.people[n].fall.energyJ)+' J.')
  const balanceMargin=b.balance==='correcting'?b.margin:b.fallMargin
  if(['correcting','lost','down','rising'].includes(b.balance)&&Number.isFinite(balanceMargin))
    parts.push('Balance margin '+(balanceMargin*100).toFixed(1)+' cm.')
  if(b.loadKg>=.5){
    const limit=Number.isFinite(b.limitKg)?b.limitKg:carryLimitKg(s,n)
    const excess=Number.isFinite(b.overLimitKg)?b.overLimitKg:Math.max(0,b.loadKg-limit)
    const pressure=b.contacts.filter(c=>c.part.endsWith(' hand')&&c.forceN).reduce((a,c)=>a+c.forceN,0)
    parts.push('Carrying '+Number(b.loadKg.toFixed(2))+' kg'+(pressure?' ('+Number(pressure.toFixed(1))+' N)':'')+
      '; two-hand limit '+Number(limit.toFixed(2))+' kg'+(excess?' exceeded by '+Number(excess.toFixed(2))+' kg.':'.'))
    const partner=p.sharedGrip&&s.items?.[p.sharedGrip.id]?.carriers?.find(k=>k!==n)
    if(partner)parts.push('Shared with '+partner+'.')
    if(b.balance==='stable'&&Number.isFinite(b.margin))parts.push('Balance margin '+(b.margin*100).toFixed(1)+' cm.')
  }
  for(const key in b.fatigue)if(b.fatigue[key]>.45)
    parts.push('My '+key+' is tiring (fatigue '+Math.round(b.fatigue[key]*100)+'%).')
  if(b.loadKg>=.5||b.balance!=='stable'){
    let key='';for(const k in b.strain)if(!key||b.strain[k]>b.strain[key])key=k
    if(key&&b.strain[key]>=.15)parts.push(key+' strain '+Math.round(b.strain[key]*100)+'%.')
  }
  if(b.impact&&s.time>b.impact.at&&s.time-b.impact.at<1.5)
    parts.push(b.impact.other+' hit my '+b.impact.part+(b.impact.forceN>120?' hard.':'.'))
  for(const c of b.contacts){
    if(c.part.endsWith(' foot')&&c.forceN<1100||c.part==='hips')continue
    const force=c.forceN==null?'':c.forceN>120?' hard':c.forceN>12?' firmly':' lightly'
    const measure=c.forceN==null?'':' ('+c.forceN.toFixed(1)+' N)'
    parts.push('My '+c.part+' touches '+(c.heat?c.heat+' ':'')+c.other+force+measure+'.')
  }
  let out=''
  for(const part of parts)if((out+' '+part).trim().split(/\s+/).length<=40)out+=(out?' ':'')+part
  return out
}
