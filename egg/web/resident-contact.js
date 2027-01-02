import {msg} from './lang.js'
import {applyImpulse} from './touch.js'
import {beginPress,stepPress,releasePress} from './arm-press.js'
import {jointTarget,driveAngle} from './joints.js'
import {neighbours,segmentDistance2} from './limits.js'
import {groundAt} from './stride.js'
import {bodyMassKg,carryLimitKg,carryLoadKg,gravity,residentLoad,heavyCarryOff,fallEnergyJ} from './weight.js'

export const contactOps=['contact-stance','resident-push','resident-guide','resident-lift','resident-down']
const partners=['Leo','Nia'],modes=['neutral','brace','yield','withdraw']
const pressParts=['left hand','right hand','left forearm','right forearm']
const pushParts=['torso','left arm','right arm','left shoulder','right shoulder']
const axes={head:['headYaw','headPitch'],'left arm':['leftShoulder','leftElbow'],'right arm':['rightShoulder','rightElbow'],
  'left hand':['leftWrist','leftHand'],'right hand':['rightWrist','rightHand']}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const cm=d=>(100*d).toFixed(1),dec=v=>v.toFixed(2),line=(key,values)=>String(msg(key,values))
const stances=new WeakMap(),recent=new WeakMap(),carries=new WeakMap(),rides=new WeakMap(),drops=new WeakMap(),orderChecks=new WeakMap(),invitations=new WeakMap()
// Keep the last obstacle through the next decision on the same job, even if
// the model takes longer than the usual 18 seconds of contact history.
const current=(s,n,row)=>s.time-row.at<18||row.task&&row.task===s.minds[n]?.doing?.row
const neutral={mode:'neutral',tension:.25},stance=p=>stances.get(p)||neutral
const pair=(s,n,who)=>partners.includes(n)&&partners.includes(who)&&n!==who&&s.people[who]&&s.minds[who]
const palm=(p,side)=>side==='left'?p.left:p.hand
const free=(p,side)=>side==='left'?!p.heldLeft&&!p.brace:!p.held&&!p.offer
const availableArm=(p,side)=>free(p,side)&&!p.armsHeld?.[side]?.wait&&!p.armsHeld?.[side]?.drop&&!p.goals?.[side]
const occupied=(n,side)=>line('{name}’s {hand} is occupied',{name:n,hand:line(side+' hand')})
// The hand this resident's own motor picked. Until the palms meet, the other one may take over when it fills up.
// The invitation stays the same one, so this neither asks again nor grants anything.
function pickHand(p,a,near){
  if(a.side)return
  a.side=free(p,near)?near:near==='left'?'right':'left'
  a.ownChoice=true
}
function changeHand(p,a,k){
  if(!a.ownChoice||a.inContact||a.met||a.push||a.press?.time||a.press?.reason||free(p,a.side)||!free(p,a.side==='left'?'right':'left'))return
  for(const key of ['side','ownChoice','press','pads','surface','approachPad','reachAt','miss'])delete a[key]
  k.rest(p)
}
const standing=p=>!p.away&&!p.asleep&&!p.air&&!p.ride&&!p.fall&&!p.ground&&!p.recline&&!p.seated&&!p.sitProgress&&!p.flying
const idle=a=>a?.op==='rest'||a?.op==='hold'
const still=p=>(!p.queue.length||p.queue.length===1&&idle(p.queue[0]))&&(!p.action||idle(p.action)||p.action.op==='contact-stance')
export {still as stillForContact}
const powered=(s,n,p)=>carryLimitKg(s,n)*clamp((s.minds[n]?.mood?.energy??82)/100)*
  (1-.30*Math.max(p.sense?.body?.fatigue?.['left arm']||0,p.sense?.body?.fatigue?.['right arm']||0))
const room=(q,p)=>gap(q,p)<1.04&&Math.abs(q.y-p.y)<.22

export const contactPeers=(s,n)=>partners.filter(who=>pair(s,n,who)&&!s.people[who].away)
// A body that carries, presses or is pressed keeps its trunk quiet for the
// touch, and so does one that is catching its balance.
export function steadied(s,n,p){
  if(p.sense?.body?.balance==='correcting'||carryMate(p))return true
  for(const who in s.people){
    const a=s.people[who].action
    if(a?.op?.startsWith('resident-')&&(who===n||a.to===n))return true
  }
  return false
}
export function contactHint(s,n){
  const ask=s?.minds[n]?.asks?.find(q=>q.contact&&liveContactAsk(s,n,q)&&invitations.get(q).op==='resident-push')
  if(ask)return line('Answer the request now or choose a contact stance toward {name}. Brace means yes to this one push. Yield means yes and keeps allowing {name}’s touch until you choose neutral or withdraw. Withdraw means no. No need to push back.',{name:ask.from})
  const last=recent.get(s?.people[n])?.press
  if(last?.key&&current(s,n,last))return ''
  return line('Yield permits touch while still. Brace holds against pressure after assent. Tension sets resistance. Neutral cancels permission. Withdraw stops contact. Push a raised hand or forearm down or away with a free hand. Guide angles: yaw/pitch (head), shoulder/elbow (arm), wrist/finger curl (hand). Lift, then walk and set down.')
}
export const setContactOrderCheck=(s,check)=>orderChecks.set(s,check)
export const borne=p=>rides.get(p)
export const carryMate=p=>carries.get(p)?.q||rides.get(p)?.p
export const carryActive=p=>carries.has(p)
export const residentHands=p=>carries.get(p)?.pads||p.action?.pads
export const carryAllows=a=>a.op==='resident-down'||a.op==='contact-stance'||['walk','sidestep','turn','look','gaze','rest','hold'].includes(a.op)||a.op==='go'&&!a.run&&(!a.how||a.how==='walk')

export function contactAction(s,n,a){
  if(!pair(s,n,a.to))throw Error(line('Contact needs the other resident.'))
  const step={op:a.op,to:a.to}
  if(a.op==='resident-push')step.target=a.to // The practice log and repeat checks use target.
  const range=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
  if(a.op==='contact-stance'&&modes.includes(a.mode)&&range(a.tension,0,1))
    return {...step,mode:a.mode,tension:a.tension,...(a.replyTo?{replyTo:a.replyTo}:{})}
  if(a.op==='resident-push'&&pressParts.includes(a.part)&&['away','down'].includes(a.direction)&&range(a.strength,0,1)&&
    (a.side==null||['left','right'].includes(a.side)))
    return {...step,part:a.part,direction:a.direction,strength:a.strength,side:a.side}
  if(a.op==='resident-push'&&pushParts.includes(a.part)&&['away','left','right'].includes(a.direction)&&range(a.strength,0,1))
    return {...step,part:a.part,direction:a.direction,strength:a.strength}
  if(a.op==='resident-guide'&&Object.hasOwn(axes,a.part)&&range(a.angle,-180,180)&&range(a.secondary,-180,180))
    return {...step,part:a.part,angle:a.angle,secondary:a.secondary}
  if(a.op==='resident-lift'||a.op==='resident-down')return step
  throw Error(line('Invalid resident contact step.'))
}

function note(s,p,key,text,extra){
  let rows=recent.get(p)
  if(!rows)recent.set(p,rows={})
  rows[key]={at:s.time,text,...extra}
}

// Why a press did not happen. Only a refusal is the other one's decision: a withdrawal, a no, or a
// cancelled stance. Silence is no answer, and a break is physical (moved apart, lost footing).
const physical=['moved apart','lost footing','interrupted']

// Keep the original intent, before the motor chooses a hand. A refusal belongs to
// that invitation and stance. A reach failure instead depends on where the arm is.
function repeatedPush(s,n,p,q,a){
  a.pushKey=[a.to,a.part,a.direction,a.strength,a.side].join('|')
  const last=recent.get(p)?.press
  if(last?.key!==a.pushKey||!current(s,n,last))return
  if(last.kind==='silent'||last.kind==='break'){
    // No answer and a physical break are not a refusal: one more attempt, which asks again from the start.
    if(last.retry)return last.reason
    a.retry=true
    return
  }
  if(last.range==null)return last.stance===stance(q)?last.reason:undefined
  if(stance(q).mode==='withdraw')return
  // Measure to the requested arm, allowing a centimetre for idle motion.
  if(last.retry||gap(p,palm(q,last.side))>=last.range-.01)return last.reason
  a.retry=true
}

function pushFailure(s,n,p,q,a,why,measurement='',silent=false){
  const reach=a.press?.reason==='out of reach',side=a.press?.side
  const kind=reach?'reach':physical.includes(a.press?.reason)?'break':silent?'silent':'refusal'
  const next=kind==='refusal'?'{actor} should stop, accept the refusal and report it.':
    a.retry?'The retry failed. {actor} should stop and report it.':
    kind==='silent'?'{name} gave no answer, and no answer is not consent. {actor} may ask once more or report it.':
    kind==='break'?'The press was interrupted, not refused. {actor} may try once more with consent when both stand still.':
    '{actor} should step closer to {name}’s {part} and try once with consent.'
  const reason=why+' '+line(next,{actor:n,name:a.to,part:line(a.part)})
  // A blocked repeat reuses the reason, never an old force measurement.
  const text=measurement?reason+' '+measurement:reason
  note(s,p,'press',text,{key:a.pushKey,reason,kind,task:s.minds[n]?.doing?.row,stance:stance(q),
    side,range:reach?gap(p,palm(q,side)):undefined,retry:a.retry})
  return text
}
function sensed(s,p,q,n,who,part,hand,force,key){
  const values={part:line(part),force:force.toFixed(1)}
  note(s,q,key,line('{name} contacted your {part}, {force} N.',{...values,name:n}))
  note(s,p,key,line('Your {hand} contacted {name}: {part}, {force} N.',{...values,hand:line(hand),name:who}))
}

export function contactFacts(s,n){
  const p=s.people[n],peers=contactPeers(s,n)
  if(!p||!peers.length)return []
  const rows=[]
  for(const who of [n,...peers]){
    const q=s.people[who],st=stance(q),b=q.sense?.body
    const values={name:who,tension:dec(st.tension),mode:line(st.mode),balance:line(b?.balance||'unmeasured')}
    rows.push(Number.isFinite(b?.margin)?line('{name}: muscle tension {tension} ({mode}), balance {balance}, margin {margin} cm.',
      {...values,margin:cm(b.margin)}):line('{name}: muscle tension {tension} ({mode}), balance {balance}.',values))
  }
  const ride=rides.get(p),carry=carries.get(p)
  if(ride||carry)rows.push(ride?line('Carried by {name}.',{name:ride.name}):line('Carrying {name}, {mass} kg.',{name:carry.who,mass:carry.kg.toFixed(1)}))
  for(const ask of s.minds[n]?.asks||[])if(ask.contact&&liveContactAsk(s,n,ask))
    rows.push(line('{name} requests contact: {contact}.',{name:ask.from,contact:actionName(invitations.get(ask))}))
  for(const row of Object.values(recent.get(p)||{}))if(current(s,n,row))rows.push(row.text)
  return rows
}

// The locomotion sweep calls this only on a rejected body sample. Use the
// inward speed and the current masses, not the length of the whole path.
export function walkingContact(s,n,who,from,dx,dz,dt){
  if(!pair(s,n,who)||!dt)return
  const p=s.people[n],q=s.people[who],r=gap(from,q)
  const speed=((q.x-from.x)*dx+(q.z-from.z)*dz)/Math.max(.01,r)/dt
  if(speed<=.025)return
  const last=recent.get(p)?.bump
  if(last&&s.time-last.at<.30)return
  const m=bodyMassKg(s,n),k=bodyMassKg(s,who),force=(m*k/(m+k))*Math.min(4,speed)/.12
  const y=Math.min(p.y+1.22-p.crouch,q.y+1.40-q.crouch)
  const part=(body,h)=>y-body.y+body.crouch<h?'hips':'torso'
  sensed(s,p,q,n,who,part(q,.97),part(p,.97),force,'bump')
}

function actionName(a){
  if(a.op==='resident-push')return line(pressParts.includes(a.part)?
    'press your {part} {direction} (strength {strength})':'push your {part} ({direction}, strength {strength})',
    {part:line(a.part),direction:line(a.direction),strength:dec(a.strength)})
  if(a.op==='resident-guide')return line('guide your {part} to {angle}°, {secondary}°',{part:line(a.part),angle:a.angle,secondary:a.secondary})
  return line('lift and carry you')
}

export function liveContactAsk(s,n,q){
  const a=invitations.get(q)
  return !!a&&a.to===n&&s.people[n]&&!s.people[n].away&&s.people[q.from]?.action===a&&!a.reply&&!a.granted
}
export function answerContact(s,n,q,yes){
  if(!liveContactAsk(s,n,q))return
  const a=invitations.get(q)
  a.reply=yes?'yes':'no'
  a.assent=stance(s.people[n])
}

function permission(s,n,q,a){
  const st=stance(q)
  if(st.mode==='withdraw'&&st.who===n)return line('{name} withdrew.',{name:a.to})
  if(st.mode==='brace'&&st.who===n&&a.op!=='resident-push')return line('{name} is bracing.',{name:a.to})
  if(a.reply==='no')return line('{name} declined contact.',{name:a.to})
  const check=orderChecks.get(s),assent=a.reply==='yes'&&a.assent===st
  if(check?.(a.to,st.who===n&&(st.mode==='yield'||st.mode==='brace'&&assent)?st.order:undefined))
    return a.granted||a.t-(a.askedAt??a.t)>20?line('{name} did not yield.',{name:a.to}):null
  if(st.mode==='yield'&&st.who===n||assent)return true
  if(a.reply==='yes'||a.granted)return line('{name} changed stance and has not yielded.',{name:a.to})
  return a.t-a.askedAt>20?line('{name} did not yield.',{name:a.to}):null
}

function invite(s,n,a){
  if(a.askedAt!=null)return
  a.askedAt=a.t
  const text=line('May I {contact}?',{contact:actionName(a)})
  const m=s.minds[a.to]
  const request={from:n,at:s.time,text,contact:true}
  invitations.set(request,a)
  ;(m.asks??=[]).push(request)
}

const unit=(p,q)=>{
  const d=Math.max(.001,gap(p,q))
  return {x:(q.x-p.x)/d,z:(q.z-p.z)/d}
}
const pad=(c,u,side=0)=>({x:c.x-u.x*c.radius-u.z*side,y:c.y,z:c.z-u.z*c.radius+u.x*side,ease:.18})
function pads(s,p,q,a,carrying=false){
  const part=a.part||'torso',side=part.split(' ')[0]
  const id=a.to+' '+(part.endsWith('hand')?side+' arm':part.endsWith('shoulder')?side+' upper arm':part)
  const bone=neighbours(s,p).find(b=>b.id===id)
  if(!bone)return null
  const u=unit(p,q),t=part.endsWith('hand')?1:part.endsWith('shoulder')?0:part==='torso'?.84:.47
  const c={x:bone.a.x+(bone.b.x-bone.a.x)*t,y:bone.a.y+(bone.b.y-bone.a.y)*t,z:bone.a.z+(bone.b.z-bone.a.z)*t,
    radius:bone.r+.042}
  if(carrying){
    c.radius=Math.sqrt(Math.max(0,bone.r**2-.095**2))+.046
    c.y-=.12
    return {left:pad(c,u,-.095),right:pad(c,u,.095)}
  }
  const goal=pad(c,u)
  const aside=v=>(v.x-p.x)*(-u.z)+(v.z-p.z)*u.x,near=aside(goal)>=0?'right':'left'
  // An arm that carries something in front of the body stands in the way on its side. Two leave no better side.
  const carried=part==='torso'?[q.heldLeft&&q.left,q.held&&q.hand].filter(v=>v&&(v.x-p.x)*u.x+(v.z-p.z)*u.z>0&&gap(p,v)<gap(p,q)):[]
  const clear=carried.length===1?aside(carried[0])>0?'left':'right':near
  pickHand(p,a,free(p,clear)?clear:near)
  a.surface=part.endsWith('hand')?{a:bone.b,b:bone.b,r:bone.r}:bone
  return {[a.side]:goal}
}
const gripError=(p,goals)=>Math.max(...Object.keys(goals).map(side=>distance(palm(p,side),goals[side])))
function palmGap(p,a){
  const {a:from,b:to,r}=a.surface,h=palm(p,a.side)
  return Math.max(0,Math.sqrt(segmentDistance2(h,h,from,to))-r-.042)
}

export function advanceContact(s,n,p,a,dt,k,end){
  const q=s.people[a.to]
  if(!pair(s,n,a.to)||q.away&&!a.press)return end(false,line('The other resident is away.'))
  if(a.op==='resident-push'&&!a.pushKey){
    const why=repeatedPush(s,n,p,q,a)
    if(why)return end(false,why)
  }
  if(a.op==='contact-stance'){
    if(a.replyTo&&!liveContactAsk(s,n,a.replyTo))return end(false,line('The contact request expired.'))
    let work=s.minds[n]?.doing
    while(work?.under)work=work.under
    stances.set(p,{mode:a.mode,tension:a.tension,who:a.to,order:work?.must?work.row:undefined})
    // A new stance answers the live request. A pre-existing brace gives no assent.
    if(a.mode!=='neutral')for(const ask of s.minds[n].asks||[])
      if(ask.contact&&ask.from===a.to)answerContact(s,n,ask,a.mode!=='withdraw')
    return end(true,line('Muscle tension {tension}, stance {mode} with {name}.',{mode:line(a.mode),tension:dec(a.tension),name:a.to}))
  }
  if(a.op==='resident-down'){
    const c=carries.get(p)
    if(!c||c.q!==q)return end(false,line('You are not carrying {name}.',{name:a.to}))
    c.down=a
    return
  }
  if(carries.get(p)?.consent===a)return
  changeHand(p,a,k)
  if(a.press){
    const c=a.press,v=q.gait?.balance
    c.tick=s.time
    if(c.bodyNs&&q.gait?.swing?.catch&&v&&!q.fall&&still(q)&&permission(s,n,q,a)===true&&Math.hypot(v.x,v.z)>.12&&
      !k.move(s,a.to,v.x*dt*.75,v.z*dt*.75,dt))releasePress(a,'blocked')
    return
  }
  if(a.push){
    const v=q.gait?.balance
    if(v&&!q.fall&&still(q)&&a.t-a.push.at<.36&&Math.hypot(v.x,v.z)>.12)k.move(s,a.to,v.x*dt*.75,v.z*dt*.75,dt)
    return
  }
  if(!standing(p)||!standing(q)||rides.has(p)||carries.has(p)||rides.has(q)||carries.has(q))
    return end(false,line('Both residents need to be standing and free to move.'))
  if(a.op==='resident-lift'&&(!free(p,'left')||!free(p,'right')))return end(false,line('Both hands must be free to lift.'))
  if(a.op!=='resident-lift'&&(a.side?!free(p,a.side):!free(p,'left')&&!free(p,'right')))
    return end(false,a.side?line('Free the {hand} first.',{hand:line(a.side+' hand')}):line('Free one hand first.'))
  if(a.t>45)return end(false,line('Contact timed out.'))
  const permissionNow=permission(s,n,q,a)
  if(permissionNow!==true){
    delete a.pads;a.inContact=false
    // Nobody answered and nothing was granted: that is silence, not a refusal.
    const silent=a.reply==null&&!a.granted&&!(stance(q).mode==='withdraw'&&stance(q).who===n)
    if(permissionNow)return end(false,a.op==='resident-push'?pushFailure(s,n,p,q,a,permissionNow,'',silent):permissionNow)
    invite(s,n,a)
    return
  }
  if(a.op==='resident-push'&&!a.granted&&recent.get(p)?.press?.key)delete recent.get(p).press
  a.granted=true
  if(!room(p,q)&&a.reachAt==null){
    if(k.steer(s,n,p,a,q,.65,dt)===false)return end(false,line('Could not reach {name}.',{name:a.to}))
    return
  }
  if(!room(p,q)||!still(q))return end(false,line('{name} moved or is busy.',{name:a.to}))
  if(a.op==='resident-guide'&&a.part!=='head'&&(!free(q,a.part.split(' ')[0])||q.armsHeld?.[a.part.split(' ')[0]]))
    return end(false,line('{name} is using that arm or hand.',{name:a.to}))
  if(a.op==='resident-lift'){
    a.kg??=bodyMassKg(s,a.to)+carryLoadKg(s,a.to)
    const limit=powered(s,n,p)*3.5
    if(heavyCarryOff(s,n,a.kg))return end(false,line('Heavy carrying is turned off.'))
    if(limit<a.kg)return end(false,line('Lift needs {mass} kg of support. Your current limit is {limit} kg.',
      {mass:a.kg.toFixed(1),limit:limit.toFixed(1)}))
  }
  const pressed=a.op==='resident-push'&&pressParts.includes(a.part)&&a.part.split(' ')[0]
  const u=unit(p,q)
  let yaw=Math.atan2(u.x,-u.z)
  if(pressed){
    const goal=palm(q,pressed)
    if(!availableArm(q,pressed))return end(false,line('{name} is using that arm or hand.',{name:a.to}))
    if(!q.elbows?.[pressed]||goal.y<q.y+1-q.crouch)return end(false,line('{name} needs to raise that arm first.',{name:a.to}))
    const near=distance(p.left,goal)<distance(p.hand,goal)?'left':'right'
    pickHand(p,a,near)
    if(a.approachPad||gap(p,goal)>.7){
      // Come alongside an outstretched arm instead of stretching the
      // bones or moving the other resident into range.
      const offset=a.side==='left'?-.21:.21
      a.approachPad??={x:goal.x+Math.cos(q.yaw)*offset+Math.sin(q.yaw)*.45,y:q.y,
        z:goal.z+Math.sin(q.yaw)*offset-Math.cos(q.yaw)*.45}
      const arrived=k.steer(s,n,p,a,a.approachPad,.025,dt)
      if(!arrived)return arrived===false?end(false,line('Could not reach {name}.',{name:a.to})):undefined
      delete a.approachPad
    }
    // A spread arm can be well outside the line between the two chests.
    // Turn only if the chosen shoulder cannot reach from here.
    const r=a.side==='left'?-.21:.21
    const ahead=(goal.x-p.x)*u.x+(goal.z-p.z)*u.z
    const across=(goal.x-p.x)*u.z-(goal.z-p.z)*u.x+r
    if(gap(p,goal)>.21&&(ahead<.26||Math.hypot(ahead,across)>.57)){
      yaw=Math.atan2(goal.x-p.x,p.z-goal.z)-Math.asin(r/gap(p,goal))
    }
  }
  const turn=wrap(yaw-p.yaw)
  p.yaw=wrap(p.yaw+clamp(turn,-dt*4,dt*4))
  if(p.held||p.heldLeft)k.rest(p) // The other hand turns with the body, and so does the thing in it.
  if(Math.abs(turn)>.12)return
  if(a.op==='resident-guide'&&a.t-a.reachAt>3)return end(false,line('The guided joint did not settle.'))
  a.reachAt??=a.t
  if(pressed){
    a.press=beginPress(s,n,p,q,a,pressed)
    a.press.tick=s.time
    return
  }
  if(a.op==='resident-guide'&&a.inContact){
    const keys=axes[a.part],j=q.joints
    a.targets??=[a.angle,a.secondary].map((v,i)=>jointTarget(j,keys[i],v))
    a.rates??={}
    for(let i=0;i<keys.length;i++){
      const key=keys[i],v=j[key]||0,target=jointTarget(j,key,a.targets[i])
      j[key]=driveAngle(a.rates,key,v,target,dt)
    }
    k.rest(q)
  }
  a.pads=pads(s,p,q,a,a.op==='resident-lift')
  const low=a.pads?.[a.side]?.y
  if(Number.isFinite(low)&&a.part!=='head'){
    const bend=clamp(p.y+1.22-low,0,.48)
    a.contactBend=true
    p.crouch+=clamp(bend-p.crouch,-dt*.9,dt*.9)
    k.rest(p)
  }
}

const support=q=>(q.feet?.left.support||0)+(q.feet?.right.support||0)
function excess(s,who,q,force){
  const st=stance(q)
  return Math.max(0,force-bodyMassKg(s,who)*((st.mode==='brace'?1.26:1)+2.7*st.tension)*(.53+.24*support(q)))
}

// Both residents have now acted, including a withdrawal queued on this
// very tick. Touch events are observations only. Apply momentum once.
export function solvePress(s,n,p,dt,k,events){
  const a=p.action,c=a.press,q=s.people[a.to],st=stance(q)
  // Release at once in every case, and say which it was: only a changed permission is a withdrawal.
  if(q.fall)releasePress(a,'fall')
  else if(permission(s,n,q,a)!==true)releasePress(a,'withdrawn')
  else if(!standing(p)||!standing(q))releasePress(a,'lost footing')
  else if(!still(q)||!room(p,q))releasePress(a,'moved apart')
  else if(c.tick!==s.time)releasePress(a,'interrupted')
  if(q.away||p.fall||q.fall){c.done=true;return}
  if(!free(p,a.side)){releasePress(a,occupied(n,a.side));c.done=true;return}
  if(!availableArm(q,c.side))releasePress(a,occupied(a.to,c.side))
  const drive=powered(s,n,p)*9*a.strength
  if(!drive)releasePress(a,'no effort')
  if(c.time>=1)releasePress(a,'complete')
  const recruitment=st.mode==='brace'?.32+.68*st.tension:.05+.95*st.tension
  const hold=recruitment*powered(s,a.to,q)/carryLimitKg(s,a.to)
  stepPress(s,n,p,q,a,dt,k,drive,hold)
  if(!a.inContact)return
  const {force,forceN}=c
  events.push({name:n,part:a.side+' hand',other:a.to+' '+a.part,forceN},
    {name:a.to,part:a.part,other:n+' '+a.side+' hand',forceN})
  const horizontal=Math.hypot(force.x,force.z)
  const impulse=excess(s,a.to,q,horizontal*(1-c.absorbed))*dt
  if(impulse>0&&applyImpulse(s,a.to,{x:force.x*impulse/horizontal,z:force.z*impulse/horizontal}))c.bodyNs+=impulse
}

function observeStep(q,push){
  const swing=q.gait?.swing
  if(push.swing&&push.swing!==swing&&q.feet[push.swing.side]?.support>=.75){
    const {start,side}=push.swing,f=q.feet[side]
    push.stepped=true
    push.back||=(f.x-start.x)*Math.sin(q.yaw)-(f.z-start.z)*Math.cos(q.yaw)<-.025
  }
  push.swing=swing?.catch?swing:null
}

function observePress(s,n,p,q,a,finish){
  const c=a.press
  observeStep(q,c)
  c.minSupport=Math.min(c.minSupport,support(q))
  if(!c.done||c.swing&&!q.fall)return
  const r=a.pressResult={part:a.part,hand:a.side,forceN:c.time?c.impulseNs/c.time:0,peakN:c.peakN,
    displacementMm:1000*c.travel,peakMm:c.peakMm,bodyMm:1000*gap(c.root,q),impulseNs:c.impulseNs,bodyNs:c.bodyNs,
    seconds:c.time,reason:c.reason,contact:c.reason==='complete'?'kept':c.time?'lost':'missed',
    yielded:c.travel>.025||c.stepped||q.fall?a.to:'neither',feet:support(q),minSupport:c.minSupport,outcome:q.fall?'fall':c.stepped?'step':'stable'}
  const values={actor:n,name:a.to,part:a.part,direction:a.direction,force:r.forceN.toFixed(1),mm:r.displacementMm.toFixed(1),body:r.bodyMm.toFixed(1),
    contact:r.contact,why:r.reason,who:r.yielded==='neither'?'Neither':r.yielded,feet:dec(r.feet),outcome:r.outcome}
  let text
  if(r.reason==='withdrawn'||r.reason==='out of reach'||physical.includes(r.reason)){
    text=pushFailure(s,n,p,q,a,line('Contact {contact} ({why}).',values),
      line('{actor} tried to press {name}’s {part} {direction}. {force} N, arm {mm} mm, body {body} mm. {who} yielded. Feet {feet}/2, {outcome}.',values))
  }else{
    text=line('{actor} pressed {name}’s {part} {direction}. {force} N, arm {mm} mm, body {body} mm. Contact {contact} ({why}). {who} yielded. Feet {feet}/2, {outcome}.',values)
    note(s,p,'press',text)
  }
  note(s,q,'receivedPress',text)
  finish(s,n,r.contact==='kept',text)
}

function release(c){
  carries.delete(c.p);rides.delete(c.q);residentLoad(c.p,0)
}
export function stopContact(s,n){
  for(const who of contactPeers(s,n)){
    const a=s.people[who].action
    if(a?.press&&a.to===n)releasePress(a,'withdrawn')
  }
  releaseResident(s.people[n])
}
export function releaseResident(p){
  const c=carries.get(p)||rides.get(p)
  if(!c)return
  release(c)
  if(c.rise>.004&&!c.q.away){
    c.q.air=true
    drops.set(c.q,{...c,from:c.q.y})
  }
}

export function advanceCarrier(s,n,p,dt,k,end){
  const c=carries.get(p)
  if(!c)return
  const {q,who}=c,a=p.action
  const willing=permission(s,n,q,c.consent)===true
  if(!standing(p)||!willing||!still(q)||q.away||s.people[who]!==q||!free(p,'left')||!free(p,'right')||
    heavyCarryOff(s,n)||powered(s,n,p)*3.5<c.kg||p.sense?.body?.balance==='lost'){
    releaseResident(p)
    if(a)end(false,line('Lost support for {name}.',{name:who}))
    return
  }
  const targetX=p.x+c.gap*Math.sin(p.yaw),targetZ=p.z-c.gap*Math.cos(p.yaw)
  const dx=targetX-q.x,dz=targetZ-q.z,d=Math.hypot(dx,dz)
  const samples=Math.min(8,Math.ceil(d/.08))
  for(let i=1;d>.002&&i<=samples;i++)if(k.blocked(s,who,q.x+dx*i/samples,q.z+dz*i/samples,q.y,false,true)){
    p.yaw=c.heading;k.rest(p)
    if(a)end(false,line('No clear space to carry {name}.',{name:who}))
    return
  }
  c.heading=p.yaw;q.x=targetX;q.z=targetZ;q.yaw=wrap(p.yaw+c.yaw)
  const ground=groundAt(s,q,q.x,q.z),down=!!c.down&&c.down===a
  const goal=down?ground:p.y+.20
  q.y+=clamp(goal-q.y,-.42*dt,.42*dt);q.vy=0
  c.rise=Math.max(0,q.y-ground);q.air=c.rise>.004
  k.rest(q) // Whoever is carried takes along what the hands hold.
  c.pads=pads(s,p,q,c.consent,true)
  if(down&&Math.abs(q.y-ground)<.001){
    q.y=ground;q.air=false
    c.landed=true
  }
}

export function observeContact(s,n,p,dt,finish){
  const dropped=drops.get(p)
  if(dropped&&!p.air){
    drops.delete(p)
    const height=Math.max(0,dropped.from-p.y),speed=p.motor?.landing||0,joules=Math.round(fallEnergyJ(dropped.kg,height))
    const values={height:cm(height),speed:dec(speed),energy:joules}
    const result=line('{name} dropped {height} cm and landed at {speed} m/s ({energy} J).',{...values,name:n})
    note(s,dropped.p,'carry',result)
    note(s,p,'carry',line('You dropped {height} cm and landed at {speed} m/s ({energy} J).',values))
  }
  const a=p.action,c=carries.get(p)
  if(c){
    if(c.landed&&a?.op==='resident-down'&&(c.q.feet?.left.support||c.q.feet?.right.support)){
      release(c)
      note(s,c.q,'carry',line('{name} lowered you onto support.',{name:n}))
      finish(s,n,true,line('Set {name} down at x {x}, z {z}. Feet at support.',{name:c.who,x:dec(c.q.x),z:dec(c.q.z)}))
      return
    }
    const error=c.pads?gripError(p,c.pads):Infinity
    c.slip=error>.067?(c.slip||0)+dt:0
    if(c.slip>.20){
      releaseResident(p)
      if(a)finish(s,n,false,line('Lost both-hand support for {name}.',{name:c.who}))
      return
    }
    if(a?.op==='resident-lift'&&c.rise>=.195&&error<=.038){
      const values={name:c.who,height:cm(c.rise),mass:c.kg.toFixed(1)}
      note(s,c.q,'carry',line('{name} lifted you {height} cm.',{...values,name:n}))
      finish(s,n,true,line('Lifted {name} {height} cm with both hands ({mass} kg).',values))
    }
    return
  }
  if(!a||!contactOps.includes(a.op)||a.reachAt==null)return
  const q=s.people[a.to]
  if(a.press)return observePress(s,n,p,q,a,finish)
  if(a.push){
    const push=a.push
    observeStep(q,push)
    const moved=gap(push,q)
    if(q.fall||a.t-push.at>=.75){
      const values={name:a.to,cm:cm(moved),force:push.force.toFixed(1)}
      note(s,q,'push-result',q.fall?line('You lost balance and moved {cm} cm.',values):push.back?line('You stepped back and moved {cm} cm.',values):
        push.stepped?line('You took a recovery step and moved {cm} cm.',values):line('You moved {cm} cm.',values))
      return finish(s,n,true,q.fall?line('{name} lost balance and moved {cm} cm ({force} N).',values):
        push.back?line('{name} stepped back and moved {cm} cm ({force} N).',values):
        push.stepped?line('{name} took a recovery step and moved {cm} cm ({force} N).',values):
        moved>.005?line('{name} moved {cm} cm ({force} N).',values):line('{name} held firm: {cm} cm ({force} N).',values))
    }
    return
  }
  if(!a.pads)return
  const error=a.surface?palmGap(p,a):gripError(p,a.pads),met=error<=(a.surface?.018:.032)
  a.inContact=met
  if(!met){
    a.miss=(a.miss||0)+dt
    if(a.miss>1.15)finish(s,n,false,line('Contact missed {name} by {gap} cm.',{name:a.to,gap:cm(error)}))
    return
  }
  a.miss=0
  if(a.op==='resident-push'){
    const force=powered(s,n,p)*9*a.strength
    if(force<=0)return finish(s,n,false,line('No force was applied.'))
    const impulse=excess(s,a.to,q,force)*.32,u=unit(p,q)
    const side=a.direction==='left'?-1:a.direction==='right'?1:0,away=side?.48:1
    applyImpulse(s,a.to,{x:(u.x*away-u.z*side*.877)*impulse,z:(u.z*away+u.x*side*.877)*impulse})
    sensed(s,p,q,n,a.to,a.part,a.side+' hand',force,'push')
    delete a.pads
    a.push={at:a.t,x:q.x,z:q.z,force}
  }else if(a.op==='resident-guide'){
    const keys=axes[a.part],angles=keys.map(key=>q.joints[key]||0)
    if(!a.met){
      a.met=true
      note(s,q,'guide',line('{name} put a hand on your {part}.',{name:n,part:line(a.part)}))
    }
    if(a.targets&&angles.every((v,i)=>Math.abs(v-jointTarget(q.joints,keys[i],a.targets[i]))<.65)){
      const at={name:a.to,part:line(a.part),angle:angles[0].toFixed(1),secondary:angles[1].toFixed(1)}
      note(s,q,'guide',line('{name} guided your {part} to {angle}°, {secondary}°.',{...at,name:n}))
      const limited=Math.abs(a.angle-angles[0])>.7||Math.abs(a.secondary-angles[1])>.7
      finish(s,n,!limited,limited?line('Joint limit: {name} {part} reached {angle}°, {secondary}°.',at):
        line('Guided {name} {part} to {angle}°, {secondary}°.',at))
    }
  }else if(a.op==='resident-lift'){
    const c={p,q,name:n,who:a.to,gap:gap(p,q),heading:p.yaw,yaw:wrap(q.yaw-p.yaw),kg:a.kg,consent:a,rise:0}
    carries.set(p,c);rides.set(q,c);residentLoad(p,c.kg)
  }
}
