// Worker-only observations. Pressure and fatigue are estimates from loads, never inferred emotions.
import {mass} from './item-spec.js'
import {freshBody} from './senses.js'
import {noRoom} from './grid.js'
import {inside,solids,surfaces} from './places.js'
import {groundAt} from './stride.js'

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),sides=['right','left']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const state=p=>(p.sense??=freshBody()).body??={contacts:[],loadKg:0,fatigue:{},balance:'stable'}
const weight=p=>70*(p.size||1)**3
const slot=side=>side==='right'?'held':'heldLeft'
const palm=side=>side==='right'?'hand':'left'
const idle=p=>p.away||p.air||p.ride||p.sitProgress||p.ground||p.vy||p.asleep

function available(s,n,p,x,z){
  if(Math.abs(groundAt(s,p,x,z)-p.y)>.19)return false
  if(!inside({x,z})&&noRoom(s,x,z,p.y))return false
  if(!s.practiceRoom){
    for(const t of [surfaces.table,surfaces.bench,...Object.values(solids)])if(t&&Math.abs(t.x-x)<t.rx+.065&&Math.abs(t.z-z)<t.rz+.1&&p.y<t.top-.01)return false
    for(const k in s.people)if(k!==n&&!s.people[k].away&&Math.hypot(x-s.people[k].x,z-s.people[k].z)<.29)return false
  }
  return true
}

// Extrapolate the unexpected velocity only. Intentional travel already has a planned landing.
export function balance(s,n,dt){
  const p=s.people[n],g=p.gait
  if(!g||!p.feet)return null
  const b=state(p),v=g.balance??={x:0,z:0}
  if(idle(p)||Math.hypot(g.x-p.x,g.z-p.z)>.48){v.x=v.z=0;b.balance='stable';return null}
  const left=p.feet.left,right=p.feet.right,cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
  let edge=false
  if(!g.swing&&!inside(p)&&!p.knees){
    for(const f of [left,right])if(f.support&&groundAt(s,p,f.x,f.z)<f.y-.12){
      v.x+=(p.x-f.x)*2;v.z+=(p.z-f.z)*2;edge=true;break
    }
  }
  const mag=Math.hypot(v.x,v.z),decay=Math.exp(-dt*6)
  v.x*=decay;v.z*=decay
  if(mag<.035&&!edge){b.balance='stable';return null}
  const lead=Math.sqrt(Math.max(.2,.91-p.crouch)/9.81)
  const x=p.x+v.x*lead,z=p.z+v.z*lead
  const side=(x-p.x)*cs+(z-p.z)*sn<0?'left':'right'
  const foot=p.feet[side],d=Math.hypot(foot.x-x,foot.z-z)
  b.balance='correcting'
  if(!edge&&(mag*lead<.13||d<.075))return null
  if(g.swing)return null
  const r=Math.min(.35,mag*lead)/Math.max(.001,mag)
  const tx=p.x+v.x*r+(side==='left'?-.067:.067)*cs,tz=p.z+v.z*r+(side==='left'?-.067:.067)*sn
  if(mag*lead>.56||!available(s,n,p,tx,tz)){b.balance='lost';return null}
  return {side,x:tx,z:tz}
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
          const reach=d-.055,dx=sgn*x,dz=sgn*z
          meet(person,side,{x:person.x+dx*reach-dz*r,y:other.y+up,z:person.z+dz*reach+dx*r},
            {x:.8*dz*Math.sign(r)-.6*dx,y:0,z:-.8*dx*Math.sign(r)-.6*dz},dt)
          person.elbows??={}
          person.elbows[side]={x:person.x+dx*.31-dz*r*2.2,y:person.y+up-.04,z:person.z+dz*.31+dx*r*2.2}
        }
      }
    }else if(a.kind==='handshake'||a.kind==='high five'||a.kind==='hold hands'){
      const vertical=a.kind==='high five',nx=vertical?x:z,nz=vertical?z:-x
      const cx=(p.x+q.x)*.5,cz=(p.z+q.z)*.5,cy=(p.hand.y+q.hand.y)*.5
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
      const effort=clamp((load*9.81*lever/23)+.26*clamp((f.y-p.y+p.crouch-.85)/.7))
      if(h)h.effort=effort
      strain(b,side+' arm',effort,dt)
    }
    const seated=!!(p.seatContact||p.ground),force=(weight(p)+b.loadKg)*(9.81+Math.min(30,(p.motor?.landing||0)/.12))
    if(seated)add(b,'hips',p.ground?'ground':p.seated,force*(count?.76:1))
    for(const side of sides){
      const foot=p.feet?.[side],share=count>0?foot.support/count:0
      if(share&&!p.air&&!p.ride){
        const surface=p.y>.03&&!s.practiceRoom&&Math.abs(foot.x+3)<.96&&Math.abs(foot.z+1.5)<.38?'bench':inside(p)?'floor':'ground'
        add(b,side+' foot',surface,force*share*(seated?.24:1))
      }
      strain(b,side+' thigh',seated||p.air?0:clamp(share*(p.crouch*2.5+(p.motor?.drive||0)*.44)),dt)
    }
    pairContacts(s,n,p,b)
  }
  for(const e of events){
    const p=s.people[e.name]
    if(!p||p.away)continue
    const b=state(p),i=e.impulseNs
    add(b,e.part,e.other,i?Math.hypot(i.x,i.y,i.z)/Math.max(dt,.001):null)
    if(i&&p.gait){
      const v=p.gait.balance??={x:0,z:0}
      v.x+=i.x/weight(p);v.z+=i.z/weight(p)
      b.impact={part:e.part,other:e.other,forceN:b.contacts.at(-1).forceN,at:s.time}
    }
  }
}

export function feelText(s,n){
  const b=s.people[n]?.sense?.body
  if(!b)return ''
  const parts=[]
  if(b.balance==='lost')parts.push('Off balance. No clear foothold.')
  else if(b.balance==='correcting')parts.push('Shifting weight to balance.')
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
