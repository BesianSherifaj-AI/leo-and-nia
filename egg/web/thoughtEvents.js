// A private, short-lived record of *observations*. No chat, action queues, peer
// minds, future waypoints or camera images enter the record or the world save.
import {sightLine} from './senses.js'
import {zone} from './nav.js'
import {h,kindOf} from './item-spec.js'
import {liesOn} from './places.js'
import {availableControls} from './workshop.js'

const clean=v=>String(v??'').replace(/\s+/g,' ').trim().slice(0,96)
const flat=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
const qty=v=>v.toFixed(1)
const person=n=>n==='You'?'Your host':n
const nameOf=(s,id)=>kindOf(id)==='thing'?clean(s.things.find(t=>t.id===id)?.name||id):id==='ball'?'basketball':kindOf(id)
const sideOf=(a,b,yaw)=>{
  const theta=angle(Math.atan2(b.x-a.x,a.z-b.z)-yaw)
  return Math.abs(theta)<.55?'forward':Math.abs(theta)>2.6?'back':theta>0?'right':'left'
}
function position(p,v,q){
  const d=flat(p,q),side=sideOf(p,q,v.yaw)
  return qty(d)+' m '+(side==='forward'?'ahead':'to your '+side)
}
const still=Object.freeze({motion:false,important:false,revision:0})
const hands=['held','heldLeft']
const relative=new Set(['walk','turn','jump','body','throw','kick'])
const grip=new Set(['take','give','throw','put on','put in chest','take from chest','drop','eat','greet','use','ride'])
const count=96,span=30
// Two bodies side by side touch, part and touch again with every breath. Within this time it is one contact.
const lasting=120
const same=(t,label)=>t.label===label||t.id===label||t.label+' '+t.id===label
const choice=(a,n,p)=>flat(a,p)+(a.owner===n?-100:a.owner?100:0)
function nearest(items,target,n,p){
  let best
  for(const a of items)if(same(a,target)&&(!best||choice(a,n,p)<choice(best,n,p)))best=a
  return best
}

function checkPose(p,before){
  if(!before)return 'The previous observation is no longer current.'
  if(!before.moving&&(flat(before,p)>.35||Math.abs(angle(p.yaw-before.yaw))>.5))return 'Your starting position or heading changed.'
  return ''
}
// A step naming a moving person still means that person. A step like "drop",
// however, must never apply to a different object that arrived in the meantime.
function changed(s,n,before,m,reply,{targetsOnly=false,repositioned=targetsOnly,usedHands=targetsOnly}={}){
  const p=s.people[n]
  if(!p||p.away||p.asleep||!before||before.actor!==p)return 'The previous observation is no longer current.'
  const rev=s.work?.drafts?s.work.drafts[n]?.rev??0:s.work?.rev
  if(reply?.workshop&&Number.isInteger(rev)&&reply.workshop.rev!==rev)return 'The workbench changed.'
  for(const focus of [reply?.focus,...(reply?.edits||[]).map(e=>e?.focus)].filter(Boolean)){
    const id=focus.slice(focus.indexOf(':')+1)
    if(focus.startsWith('person:')&&before.visible.has(id)&&(!m.people.has(id)||before.people.get(id)!==s.people[id]))return 'That person is no longer in view.'
    if(focus.startsWith('thing:')&&before.items.some(t=>t.id===id&&m.items.get(id)?.source!==t.source))return 'The focus target is no longer available.'
  }
  const steps=reply?.steps?.slice(0,1)||[reply?.move||reply]
  for(const step of steps){
    const op=step?.do
    if(!op)continue
    // The body walks to a control by itself, so it only has to exist and be in nobody else's hands.
    if(op==='control'&&!availableControls(s,n).some(c=>c.thing===step.thing&&c.part===step.part)){
      const t=s.things?.find(t=>t.id===step.thing)
      if(!t?.parts?.some(q=>q.id===step.part)||s.items?.[t.id]?.hidden)return 'The selected control is gone.'
      if(Object.entries(s.people).some(([k,q])=>k!==n&&[q.held,q.heldLeft].includes(t.id)))return 'Someone else holds that machine now.'
    }
    if(!usedHands&&grip.has(op)&&hands.some(k=>before[k]!==p[k]))return 'The contents of your hands changed.'
    if(!repositioned&&relative.has(op)){
      const reason=checkPose(p,before)
      if(reason)return reason
    }
    for(const key of ['who','to','at','around','what','target','together','with']){
      const id=step[key]
      if(typeof id!=='string'||!id)continue
      if(before.people.has(id)){
        if(!s.people[id]||s.people[id].away||s.people[id]!==before.people.get(id))return id+' is no longer available.'
        continue
      }
      const target=id.toLowerCase()
      const old=nearest(before.items,target,n,before)
      if(!old)continue
      const curr=nearest(m.items.values(),target,n,p)
      if(usedHands&&curr?.source===old.source&&curr.owner===n)continue
      if(!curr||curr.source!==old.source||curr.owner!==old.owner)return clean(id)+' is no longer in the same visible or held state.'
      if(!curr.owner&&op!=='look'&&(flat(old,curr)>.32||Math.abs(old.y-curr.y)>.25))return clean(id)+' moved since you saw it.'
    }
  }
  return ''
}

function fresh(s,n){
  return {actor:s.people[n],mind:s.minds[n],session:s.session,seq:0,urgent:0,at:-Infinity,active:-Infinity,
    last:-Infinity,rows:[],paths:new Map(),people:new Map(),items:new Map(),touched:new Map(),partners:new Map(),seen:new WeakSet(),arms:{}}
}
function record(m,at,text,kind,rank=2,urgent=false){
  const row={seq:++m.seq,at,text,kind,rank}
  if(urgent){m.urgent=m.seq;m.latest=row}
  if(m.rows.length===count)m.rows.shift()
  m.rows.push(row)
  return row
}
const line=(t,r)=>qty(Math.max(0,t-r.at))+'s ago — '+r.text
function describe(m,start,t){
  const rows=m.rows.filter(r=>r.seq>start&&t-r.at<=span&&
    !(r.kind==='sight'&&m.mind.vision===false)&&!(r.kind==='sound'&&m.mind.hearing===false))
  // Keep rare changes even when a noisy room would fill a chronological tail.
  rows.sort((a,b)=>b.rank-a.rank||b.seq-a.seq)
  // Photographs can miss a lowered arm between two identical lifts. Keep
  // their observed order explicit without assigning beats, aims or errors.
  const lifts=rows.filter(r=>r.lift).sort((a,b)=>a.seq-b.seq)
  const series=lifts.length>=2&&lifts.length<=6?'Your arm raises in time order: '+lifts.map(
    (r,i)=>(i+1)+' '+r.lift+' ('+qty(Math.max(0,t-r.at))+'s ago)').join(', ')+'.':''
  const out=rows.slice(0,series?7:8).sort((a,b)=>a.at-b.at||a.seq-b.seq).map(r=>line(t,r))
  if(series)out.unshift(series)
  return out
}
function touch(s,n,m,p){
  const b=p.sense?.body,t=s.time,onset=m.last!==-Infinity,recent=at=>at!==undefined&&t-at<lasting,before=new Map(m.partners)
  const belongs=(other,name)=>typeof other==='string'&&(other.startsWith(name+'’s ')||other.startsWith(name+"'s "))
  // The first touch interrupts a thought. The rest of the same meeting is only told.
  function hit(k,part,other){
    const key=part+'|'+other
    if(onset&&!recent(m.touched.get(key)))record(m,t,'Contact: your '+part+' and '+other+'.','body',5,!recent(before.get(k)))
    m.touched.set(key,t);m.partners.set(k,t)
  }
  // Hand-to-side contacts are recorded on the touching hand only. The other
  // participant can feel that same contact without seeing the approaching hand.
  for(const k in s.people)if(k!==n){
    for(const c of b?.contacts||[])if(c.other===k||belongs(c.other,k))hit(k,c.part,person(k)+c.other.slice(k.length).replace("'s ","’s "))
    if(s.people[k].away||flat(s.people[k],p)>2)continue
    for(const c of s.people[k].sense?.body?.contacts||[])if(belongs(c.other,n))hit(k,c.other.slice(n.length+3),person(k)+'’s '+c.part)
  }
  for(const seen of [m.touched,m.partners])for(const [key,at] of seen)if(!recent(at))seen.delete(key)
  const i=b?.impact
  if(i&&i!==m.impact&&onset&&i.at>=m.last-.01&&i.at<=s.time+.01)
    record(m,i.at,clean(i.other)+' hit your '+i.part+(Number.isFinite(i.forceN)?' (~'+Math.round(i.forceN)+' N)':'')+'.','body',5,true)
  m.impact=i
  if(onset&&m.balance!=='lost'&&b?.balance==='lost')record(m,s.time,'You lost your balance.','body',5,true)
  m.balance=b?.balance
}
function signals(s,m,p,n){
  for(const list of [p.sense?.felt,m.mind.heard])for(const r of list||[]){
    if(!r||typeof r!=='object'||m.seen.has(r))continue
    m.seen.add(r)
    if(m.last===-Infinity||r.at<m.last-.015||r.at>s.time+.015||!Number.isFinite(r.at))continue
    if(r.what&&m.mind.hearing!==false)record(m,r.at,'Heard '+clean(r.what),'sound',3)
    else if(r.text)record(m,r.at,'Felt '+clean(r.text),'body',3)
  }
  for(const clip of [s.caption,s.caption?.other]){
    if(!clip||clip.who!==n||m.seen.has(clip))continue
    m.seen.add(clip)
    if(m.last!==-Infinity&&clip.at>=m.last&&clip.at<=s.time)record(m,clip.at,'You started speaking.','body',3)
  }
  const last=m.mind.result
  if(last&&m.last!==-Infinity&&m.results!==m.mind.results&&last.ok===false)
    record(m,s.time,'Your '+clean(last.op)+' action failed.','body',4)
  m.results=m.mind.results
}

function movement(m,t,key,q,prev,p,v,kind){
  const self=kind==='body'
  if(!prev||prev.source!==q.source||q.owner){m.paths.delete(key);return}
  let path=m.paths.get(key)
  if(!path||t-path.last>1)path={from:prev,last:t,yaw:self?prev.yaw:v.yaw,eye:{x:p.x,z:p.z},peak:prev.y}
  m.paths.set(key,path)
  const a=path.from,d=flat(a,q),dy=path.peak-q.y,delta=flat(prev,q)
  if(delta>.018||Math.abs(prev.y-q.y)>.02){m.active=t;path.last=t}
  if(q.y>path.peak)path.peak=q.y
  const fall=dy>=(q.item ? .23 : .5)
  if(fall&&!path.falling){
    path.falling=true
    path.drop=record(m,t,'',kind,4,!!q.item||!self&&!prev.air)
  }
  if(fall&&path.drop&&(q.y<prev.y-.005||q.on!==prev.on||!path.drop.text)){
    path.drop.text=q.name+' fell '+qty(dy)+' m'+(q.on?' to '+q.on:'')+'.'
    path.drop.at=t
  }
  if(q.y-prev.y>.035&&path.falling){path.falling=false;path.peak=q.y;path.drop=null}
  if(delta<.005)return
  if(path.row&&(q.x-prev.x)*(prev.x-a.x)+(q.z-prev.z)*(prev.z-a.z)<0){
    path.from=prev;path.row=null;path.eye={x:p.x,z:p.z};path.yaw=self?prev.yaw:v.yaw
  }
  const travel=path.from===prev?delta:d
  if(travel<.15)return
  const side=sideOf(path.from,q,path.yaw)
  if(!path.row)path.row=record(m,t,'',kind,2)
  path.row.at=t
  // A crossing is easier to locate with both endpoints. Use this description
  // only for a stable view, otherwise give the observed destination instead.
  const from=sideOf(path.eye,path.from,path.yaw),to=sideOf(p,q,v.yaw)
  const cross=q.item&&flat(p,path.eye)<.1&&Math.abs(angle(path.yaw-v.yaw))<.08&&
    (from==='left'&&to==='right'||from==='right'&&to==='left')
  const where=cross?'from your '+from+' to your '+to:position(p,v,q)
  path.row.text=q.name+' moved '+qty(travel)+' m '+side+(self?'':', '+where)+(q.on?' on '+q.on:'')+'.'
}

function body(s,m,p,v){
  const t=s.time,old=m.self,q={name:'You',source:p,x:p.x,y:p.y,z:p.z,yaw:p.yaw,air:p.air}
  movement(m,t,'self',q,old,p,v,'body')
  if(m.eye&&(Math.abs(angle(v.yaw-m.eye.yaw))>.035||Math.abs(v.pitch-m.eye.pitch)>.035||v.open!==m.eye.open))m.active=t
  m.self=q;m.eye={yaw:v.yaw,pitch:v.pitch,open:v.open}
  for(const side of ['right','left']){
    const degrees=p.joints?.[side+'Shoulder']||0,hand=p[side==='right'?'hand':'left']
    const high=degrees>=48||hand?.y-p.y+(p.crouch||0)>1.46
    if(high&&!m.arms[side]){
      m.active=t
      record(m,t,'Your '+side+' arm raised'+(degrees>=48?' (shoulder '+Math.round(degrees)+'°)':'')+'.','body',3).lift=side
    }else if(!high&&m.arms[side]){
      m.active=t
      record(m,t,'Your '+side+' arm lowered.','body',1)
    }
    m.arms[side]=high
  }
}
function observe(s,n,m,p){
  const t=s.time,v=sightLine(s,n),people=new Map(),items=new Map(),held=new Map()
  body(s,m,p,v)
  for(const k in s.people){
    const b=s.people[k]
    if(b.away)continue
    for(const hand of [...hands,'pocket','belt'])if(b[hand])held.set(b[hand],{who:k,hand})
    if(k===n||!v.open)continue
    const q={name:person(k),x:b.x,y:b.y,z:b.z,air:b.air,source:b},size=s.cast?.[k]?.look?.size||1
    if(!v.sees({...q,y:b.y+(1.18-(b.crouch||0))*size},k)&&!v.sees({...q,y:b.y+(1.6-(b.crouch||0))*size},k))continue
    people.set(k,q)
    const prior=m.people.get(k)
    for(const hand of ['hand','left']){
      const a=b[hand],before=prior?.[hand]
      if(a&&v.sees(a,k)){
        q[hand]={x:a.x,y:a.y,z:a.z}
        if(before&&(flat(before,a)>.035||Math.abs(before.y-a.y)>.035))m.active=t
      }
    }
    if(!prior&&m.open){m.active=t;record(m,t,q.name+' came into view, '+position(p,v,q)+'.','sight',3)}
    if(prior&&zone(prior)!=='in'&&zone(q)==='in')record(m,t,q.name+' entered the Egg.','sight',4)
    movement(m,t,'p:'+k,q,prior,p,v,'sight')
  }
  for(const k of m.people.keys())if(!people.has(k)){
    m.paths.delete('p:'+k)
    if(v.open){m.active=t;record(m,t,person(k)+' left view.','sight',1)}
  }
  for(const id in s.items){
    const a=s.items[id],hold=held.get(id),owner=hold?.who,self=owner===n
    if(a.hidden||hold&&!hands.includes(hold.hand)||!self&&(!v.open||owner&&!people.has(owner)||!v.sees(a)))continue
    const label=nameOf(s,id),name=label==='basketball'?'The basketball':label
    const q={x:a.x,y:a.y,z:a.z,item:true,id,source:a,name,label:label.toLowerCase(),owner,hand:hold?.hand}
    if(!owner&&!s.practiceRoom&&Math.hypot(a.vx||0,a.vy||0,a.vz||0)<.08)
      q.on=Math.abs(a.y-h[id])<.01?(zone(a)==='in'?'the floor':'the ground'):liesOn(a)
    items.set(id,q)
    const prior=m.items.get(id)
    if(owner&&(!prior||prior.owner!==owner||prior.hand!==q.hand)&&(m.open||self&&m.selfReady)){
      const action=prior&&!prior.owner?' picked up ':' now holds '
      record(m,t,(self?'You':person(owner))+action+'the '+label+' ('+(q.hand==='held'?'right':'left')+' hand).',self?'body':'sight',4)
      m.active=t
    }
    if(prior?.owner&&!owner){
      record(m,t,(prior.owner===n?'You':person(prior.owner))+' released the '+label+'.',prior.owner===n?'body':'sight',3)
      m.active=t
    }
    movement(m,t,'i:'+id,q,prior,p,v,'sight')
  }
  for(const [id,prev] of m.items)if(!items.has(id)){
    m.paths.delete('i:'+id)
    if(prev.owner===n)record(m,t,'You no longer hold the '+prev.label+'.','body',3)
  }
  m.open=v.open;m.selfReady=true;m.people=people;m.items=items;m.at=t
}

export function createEvents(s){
  const states=new Map(),stamps=new WeakMap()
  function sample(n,force=false){
    const p=s.people[n],mind=s.minds[n],t=s.time
    if(!p||!mind||p.away||p.asleep){states.delete(n);return still}
    let m=states.get(n)
    if(!m||m.actor!==p||m.mind!==mind||m.session!==s.session||m.last>t){
      m=fresh(s,n);states.set(n,m)
    }
    const prev=m.urgent
    touch(s,n,m,p);signals(s,m,p,n)
    if(force||t-m.at>=.125||mind.vision===false&&m.open)observe(s,n,m,p)
    m.last=t
    return {motion:t-m.active<=.65,important:m.urgent>prev,revision:m.seq}
  }
  function mark(n){
    const {revision}=sample(n,true),m=states.get(n),stamp={at:s.time,revision}
    if(m){
      const p=m.actor
      const people=new Map()
      for(const k in s.people)if(k!==n&&!s.people[k].away)people.set(k,s.people[k])
      stamps.set(stamp,{m,actor:p,x:p.x,z:p.z,yaw:p.yaw,moving:!!p.action,held:p.held,heldLeft:p.heldLeft,
        people,visible:new Set(m.people.keys()),items:[...m.items.values()]})
      m.paths.clear()
    }
    return stamp
  }
  function since(n,stamp){
    sample(n,true)
    const m=states.get(n),old=stamps.get(stamp),valid=!!m&&(!stamp||old?.m===m)
    const start=stamp?.revision||0
    if(!valid)return {lines:[],important:false,critical:'',stale:()=>stamp?'The previous observation is no longer current.':''}
    const important=m.urgent>start&&(!!stamp||s.time-m.latest.at<=span)
    const critical=important&&!(m.latest.kind==='sight'&&m.mind.vision===false)?line(s.time,m.latest):''
    return {lines:describe(m,start,s.time),important,critical,stale:(reply,options)=>stamp?changed(s,n,old,m,reply,options):''}
  }
  function noteHost(n){
    sample(n)
    const m=states.get(n)
    if(m)record(m,s.time,'Your host addressed you.','host',5,true)
  }
  // Only the starting pose is durable. Scene references and images stay local.
  function pose(stamp){
    const old=stamps.get(stamp)
    if(!old)return
    const {x,z,yaw,moving}=old
    return {x,z,yaw,moving}
  }
  return {sample,mark,since,noteHost,pose,checkPose:(n,before)=>checkPose(s.people[n],before),forget:n=>states.delete(n),reset:()=>states.clear()}
}
