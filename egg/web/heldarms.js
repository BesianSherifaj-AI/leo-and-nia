import {jointLimits} from './joints.js'
import {feelIt} from './senses.js'
import {handHeight} from './bodynow.js'

const sides=['right','left']
const suffixes=['Shoulder','ShoulderOut','Elbow','Wrist','Hand','Thumb','Index','Middle','Ring','Pinky']
const handJoints=suffixes.slice(4)

// Return the arm side named by an arm or hand joint.
export function armKey(key){return sides.find(side=>suffixes.some(end=>key===side+end))||null}

// Map a joint name to the pose group that controls it.
export function jointGroup(key){
  const side=armKey(key)
  if(side)return /(?:Hand|Thumb|Index|Middle|Ring|Pinky)$/.test(key)?side+'Hand':side
  if(/^(head|eye)/.test(key))return 'head'
  if(/^torso/.test(key))return 'lean'
  if(/(?:Hip|Knee|Ankle)$/.test(key))return 'legs'
  return ''
}

function taskRow(mind,a){
  const id=a.row??a.data?.row
  return id==null?undefined:mind.tasks?.find(row=>row.id===id)
}
function taskSource(mind){
  for(let a=mind?.doing;a;a=a.under){
    const source=taskRow(mind,a)?.sourceKind||a.sourceKind
    if(source)return source
  }
}

// Is the resident carrying out the host's word right now? Only that makes or ends a hold.
export function byHost(s,n){
  const mind=s.minds?.[n]
  if(mind?.aside)return false
  const a=mind?.doing
  if(!a)return false
  const source=taskSource(mind)
  if(source)return source==='owner'
  if(a.host||a.must||a.data?.must)return true
  return taskRow(mind,a)?.from==='You'
}

// Is this the resident's own choice, and neither the host's word nor what a viewer or the other one asked for?
function ownChoice(s,n,a){
  const mind=s.minds?.[n]
  if(a.host||byHost(s,n))return false
  for(let d=mind?.doing;d;d=d.under)for(const q of [d,taskRow(mind,d)]){
    const from=q?.from||q?.data?.from
    if(['owner','stream'].includes(q?.sourceKind)||q?.sourceKind==='resident'&&q.sourceName!==n||from&&from!==n)return false
  }
  return true
}

// Is this what a viewer or the other resident asked for? Such a step may borrow an arm and never ends a pose of the host.
function forOthers(s,n){
  const mind=s.minds?.[n]
  if(mind?.aside)return true
  if(byHost(s,n))return false
  for(let d=mind?.doing;d;d=d.under)for(const q of [d,taskRow(mind,d)]){
    const from=q?.from||q?.data?.from
    if(q?.sourceKind==='stream'||q?.sourceKind==='resident'&&q.sourceName!==n||from&&from!==n&&from!=='You')return true
  }
  return false
}

// Identify actions that occupy or briefly use a resident's arm.
export function armUse(p,side){
  const a=p.action
  if(!a)return ''
  const op=a.op
  if(op==='body')return 'own'
  if(op==='point'||op==='control')return a.side===side?op==='point'?'own':'brief':''
  if(op==='pose')return String(a.joint||'').startsWith(side)?'work':''
  if([
    'go','follow','circle','walk','sidestep','turn','jump','crouch','look','face','gaze',
    'tilt','sit','stand','sitdown','getup','approach','search','hold','station','lean','contact-stance',
    'posture','animal','kick','dribble'
  ].includes(op))return ''
  if(op==='arena')return 'work'
  if(['raise','wave','salute'].includes(op))return (a.target==='left'?'left':'right')===side?'brief':''
  if(['emote','move','muscle'].includes(op))return 'brief'
  if(op==='greet')return 'brief'
  if(['press','fire','lights','highfive','examine','handover','phone'].includes(op)){
    return op!=='phone'&&side==='left'?'':'brief'
  }
  if(['take','drop'].includes(op))return a.both||(a.hand||'right')===side?'work':''
  if(['catch','give','accept','stow','retrieve','throw'].includes(op))return side==='right'?'work':''
  if(['toss','eat','place'].includes(op))return (p.held?'right':p.heldLeft?'left':'right')===side?'work':''
  return 'work'
}

const handItem=(p,side)=>side==='right'?p.held:p.heldLeft
function orderOf(s,n){
  const mind=s.minds?.[n]
  for(let a=mind?.doing;a;a=a.under){
    const id=a.row??a.data?.row
    const row=id==null?null:mind.tasks?.find(r=>r.id===id&&r.from==='You'&&r.status==='active')
    if(row)return {id,text:row.instruction||row.text,given:row.given}
    if(a.host&&a.data?.text)return {text:a.data.text}
  }
  return {}
}
// ---------- Did the order say to keep the pose until told? ----------
const armWord=/\b(?:arms?|hands?|pose|position)\b/
const ofArms='(?:(?:both|all|two|of|your|the|this|that|these|those|left|right) )*(?:arms?|hands?|pose|position)'
const lead='^(?:(?:please|now|then|just|also|so|always|leo|nia|you|must|should|both of you|make sure(?: to)?) )*'
const untilTold=/\b(?:until|till?|unless) (?:(?:i|we)\b(?! (?:said|told))|told\b|further notice\b|(?:you are|you're|you have been|you get) told\b|you hear\b)/
const ownEnd=/\b(?:until|till?) you\b(?! (?:hear|are told|have been told|get told)\b)|\bas long as you\b|\b(?:if|when|whenever) you (?:want|like|wish|can)\b/
const shortTime=/\bfor (?:just |only |about )?(?:an?|one|two|three|four|five|ten|twenty|thirty|some|\d+) (?:(?:few|short|little|couple of) )?(?:moments?|seconds?|secs?|minutes?|bit|while|hours?|time)\b/
const placed='(?:as (?:they are|it is)|where (?:they are|it is)|there|like (?:that|this)|that way|raised|up|out|forward|still|high|in place|in the air|above|over|stretched)\\b'
const keepArms=new RegExp(lead+'(?:keep|keeping|hold|holding|leave|maintain) '+ofArms+' '+placed)
const keepPose=new RegExp(lead+'(?:hold|keep|maintain) (?:(?:your|the|this|that) )?(?:pose|position)$')
const keepThem=new RegExp(lead+'(?:keep|keeping|hold|holding|leave) (?:it|them|that)(?: both)?(?: '+placed+'|$)')
const stayLike=new RegExp(lead+'(?:stay|remain|freeze) (?:(?:just|exactly) )?(?:like (?:that|this)|(?:that|this) way|in (?:that|this|the) (?:pose|position))\\b')
const stayPut=new RegExp(lead+'(?:stay|remain|freeze|wait|hold|don\'t move)(?: there| still| it| them)?$')
const notDown=new RegExp(lead+'(?:don\'t|never) (?:(?:ever|you|dare|let) )*(?:lower|drop|put|take|move|relax|rest|release|bring) ('+ofArms+'|it|them)\\b')
const taking=new RegExp('^(?:take|grab|pick|bring|carry|fetch|get|give|hold)\\b(?! (?:'+ofArms+'|it|them|that|still)\\b)')
const asking=/^(?:(?:can|could|will|would|do|does|did|are|is|should|shall|may) (?:you|i|we|your|the)|why|how|what|who|where)\b/
// “Can you keep them up?” asks for it. “Can you tell me …” and “would you … if I asked” stay questions.
const polite=/^((?:(?:please|now|then|just|also|so|hey|ok|okay|leo|nia) )*)(?:(?:can|could|will|would) you|(?:would|do) you mind)(?! (?:mind|(?:please )?(?:tell|say|explain|describe|show|see|feel|remember|think|know|believe|guess|imagine))\b)(?! .*\bif (?:i|we)\b) (?:(?:please|just|kindly|maybe|perhaps) )*(?=\w)/
const allowed=/\byou (?:can|may|could) (?:\w+ )?(?:lower|drop|put|take|move|relax|rest|change)\b/
const onMyWord=/\b(?:when|once|after|if|as soon as) i\b/

// A plain “raise your arms”, a short time, “until you are tired” and a question ask for no keeping.
function asksToKeep(text,side){
  const words=String(text||'').toLowerCase().replace(/[’‘`]/g,"'").replace(/["“][^"”]*["”]/g,' ')
    .replace(/\b(?:do not|dont)\b/g,"don't").replace(/…/g,'.')
    .replace(/[, ]+(?:ok|okay|alright|right|please|understood|(?:can|could|will|would) you(?: please)?)\s*\?+/g,'.')
    .replace(/\b(?:left|right)(?: (?:arm|hand))? and (?:(?:your|the) )?(?:left|right)\b/g,'both')
    .replace(/\b(?:arms and hands|hands and arms)\b/g,'arms').replace(/\bwhile (?=keeping|holding)/g,', ')
  // What “it” and “them” mean (the order posed the arms, so those at first), the arm named last, and whether the clause just before posed the arms.
  let about='arms',last='',posed=false,found=[]
  for(const [sentence] of words.matchAll(/[^.!?\n]+[.!?\n]*/g)){
    const spoken=sentence.replace(/[.!?\n]+$/,'').split(/[,;:]|\b(?:and|then|but)\b/).map(q=>q.replace(/\s+/g,' ').trim()).filter(Boolean)
    const clauses=spoken.map(q=>q.replace(polite,'$1').replace(/^not (?=\w)/,"don't "))
    const question=sentence.includes('?')&&!spoken.some(q=>polite.test(q))||clauses.some(q=>asking.test(q))
    let first=false
    for(const clause of clauses){
      const told=untilTold.exec(clause),head=(told?clause.slice(0,told.index):clause).trim()
      if(!question&&!head){
        if(posed)found.push(last)
        else first=clause===clauses[0]
        continue
      }
      if(!question&&/^(?:until|till?) you\b/.test(clause)&&ownEnd.test(clause)){found.pop();continue}
      const arms=armWord.test(head),which=/\bboth\b/.test(head)?'':/\bleft\b/.test(head)?'left':/\bright\b/.test(head)?'right':''
      const down=notDown.exec(head),no=/\b(?:not|don't|never|stop|wait|before|without|lower|drop|relax|rest)\b/.test(head)
      if(!question){
        if(allowed.test(head)){
          // “You can lower them when I say” keeps them until then. Without that it leaves the choice open.
          if(!onMyWord.test(head))found=[]
          else if(about==='arms')found.push('')
          continue
        }
        const keeps=down?armWord.test(down[1])||about==='arms'
          :!shortTime.test(clause)&&(keepArms.test(head)||keepPose.test(head)||stayLike.test(head)||
            about==='arms'&&keepThem.test(head)||arms&&!no&&(!!told||first))
        if((keeps||told&&posed&&stayPut.test(head))&&!ownEnd.test(clause))
          found.push(arms?which:/\bit\b/.test(head)?last:'')
      }
      if(taking.test(head))about='thing'
      else if(arms){about='arms';last=which}
      posed=about==='arms'&&(arms&&!no||keepThem.test(head))
    }
  }
  return found.some(which=>!which||which===side)
}

export function keptOrder(p,id){
  return sides.map(side=>p.armsHeld?.[side]).find(h=>h&&!h.drop&&h.order?.text&&(id==null||h.order.id===id))?.order.text
}

// Report whether an existing hold cannot move safely.
export function blocked(p,side){
  const h=p.armsHeld?.[side],item=handItem(p,side)
  return !!(
    p.fall||p.asleep||p.recline||p.ride||p.brace||p.sharedGrip||
    side==='right'&&(p.offer||p.lower)||/^phone\d+$/.test(item||'')||
    item!=null&&item!==h?.item
  )
}

// Check whether an arm is free to return to its held pose.
export function resting(p,side){
  const h=p.armsHeld?.[side]
  return !!h&&armUse(p,side)===''&&!blocked(p,side)&&h.wait==null
}

// Return whether a queued action needs a held arm to lower before it starts.
export function lowering(p,side){
  const next=p.queue[0]
  return !p.action&&!!next&&resting(p,side)&&['work','brief'].includes(armUse({...p,action:next},side))
}

// How far a sinking arm has come on its last 40 degrees, 0 to 1.
export function landing(p,side){
  const h=p.armsHeld?.[side]
  if(!h||!h.drop&&!lowering(p,side))return 0
  return Math.max(0,1-Math.max(...['Shoulder','ShoulderOut','Elbow'].map(end=>Math.abs(h.now[side+end]||0)))/40)
}

// Apply held joint angles before calculating the resident's palms.
export function wearArms(p){
  for(const side of sides)if(resting(p,side)){
    p.joints??={}
    Object.assign(p.joints,p.armsHeld[side].now)
  }
}

const clear=(p,side)=>{
  for(const key of Object.keys(p.joints||{}))if(armKey(key)===side)delete p.joints[key]
}

// Release arms that a new action must use, or suspend borrowed arms briefly.
export function beginArms(s,n,p,action){
  if(action.op==='contact-stance')return
  for(const side of sides){
    const h=p.armsHeld?.[side]
    if(!h)continue
    const use=armUse(p,side)
    if(!use||action.op==='body')continue
    // Walking and sitting leave a raised arm alone. A step that needs this arm ends the pose, unless he asked to keep it
    // or the step is for a viewer or the other resident.
    if(!h.persist&&!forOthers(s,n))dropArm(p,side)
    if(use==='own')continue
    clear(p,side)
    if(h.drop||!p.armsHeld[side])delete p.armsHeld[side]
    else if(use==='work'&&byHost(s,n)){
      delete p.armsHeld[side]
      feelIt(s,n,'My '+side+' arm came down, I need it for '+action.op)
    }else{
      h.now={}
      h.wait=true
      delete h.free
    }
  }
  if(p.armsHeld&&!Object.keys(p.armsHeld).length)delete p.armsHeld
}

// Advance held arms and return the sides whose joints changed this tick.
export function stepArms(s,n,p,dt){
  const wrote=[]
  for(const side of sides){
    const h=p.armsHeld?.[side]
    if(!h)continue
    const id=h.order?.id
    const row=id==null?null:s.minds?.[n]?.tasks?.find(r=>r.id===id&&r.from==='You')
    // The receipt can finish while the pose still belongs to that order.
    const ended=id!=null&&(!row||['stopped','failed'].includes(row.status)||(row.instruction||row.text)!==h.order.text)
    if(ended){
      dropArm(p,side)
      if(!p.armsHeld[side])continue
    }
    const use=armUse(p,side)
    if(h.wait){
      if(!use&&!blocked(p,side)){
        h.free=(h.free||0)+dt
        const duration=s.minds?.[n]?.doing&&!byHost(s,n)?10:.5
        if(h.free>=duration){delete h.wait;delete h.free;h.now={}}
      }else h.free=0
      continue
    }
    if(blocked(p,side)||use==='work'||use==='brief'){
      clear(p,side)
      h.now={}
      h.wait=true
      continue
    }
    if(use==='own'){
      h.now=Object.fromEntries(Object.keys(h.goal).filter(key=>Number.isFinite(p.joints?.[key])).map(key=>[key,p.joints[key]]))
      continue
    }
    // A consenting hold is the spring's rest pose. Don't also drive the
    // same arm back to its goal until the opposing palm has let go.
    const peer=s.people[n==='Leo'?'Nia':'Leo']?.action
    if(!h.drop&&peer?.to===n&&peer.inContact&&peer.press?.side===side)continue
    let done=true
    const low=lowering(p,side)
    for(const key of suffixes.map(end=>side+end)){
      const goal=h.drop||low?0:(h.goal[key]||0),now=h.now[key]||0,d=goal-now
      const rate=Math.min(150,8*Math.abs(d)+10)
      const value=Math.abs(d)<=.05?goal:now+Math.sign(d)*Math.min(Math.abs(d),rate*dt)
      if(Math.abs(goal-value)>.05)done=false
      if(Math.abs(value)<.05)delete h.now[key]
      else h.now[key]=value
    }
    if(h.drop&&done){
      clear(p,side)
      delete p.armsHeld[side]
      continue
    }
    p.joints??={}
    for(const [key,value] of Object.entries(h.now))p.joints[key]=value
    wrote.push(side)
  }
  if(p.armsHeld&&!Object.keys(p.armsHeld).length)delete p.armsHeld
  return wrote
}

// Save arm poses as holds. Whoever calls this has checked that it is the host's word.
export function holdArms(s,p,which,joints,names,order){
  p.armsHeld??={}
  for(const side of which){
    const old=p.armsHeld[side],goal={}
    for(const key of Object.keys(joints||{})){
      const structural=key.endsWith('Shoulder')||key.endsWith('ShoulderOut')||key.endsWith('Elbow')
      if(armKey(key)===side&&Number.isFinite(joints[key])&&(structural||joints[key]!==0))goal[key]=joints[key]
    }
    const same=old&&JSON.stringify(old.goal)===JSON.stringify(goal)
    if(old?.drop)delete p.armsHeld[side]
    const now=Object.fromEntries(
      Object.keys(goal).filter(key=>Number.isFinite(p.joints?.[key])).map(key=>[key,p.joints[key]])
    )
    p.armsHeld[side]={
      goal,now,name:names?.[side]||'held',at:s.time,item:handItem(p,side),
      ...(same?{at:old.at}:{}),order,persist:asksToKeep(order?.text,side)
    }
  }
}

// End the holds of these arms. Whoever calls this has checked that it is the host's word.
export function letArms(p,which){
  if(!p.armsHeld)return
  for(const side of which)delete p.armsHeld[side]
  if(!Object.keys(p.armsHeld).length)delete p.armsHeld
}

function dropArm(p,side){
  const h=p.armsHeld?.[side]
  if(h){
    if(h.wait)delete p.armsHeld[side]
    else{h.drop=true;delete h.free}
  }
}

// Begin a smooth drop of all held arms.
export function dropArms(p){
  for(const side of sides)dropArm(p,side)
  if(p.armsHeld&&!Object.keys(p.armsHeld).length)delete p.armsHeld
}

// Return joints currently protected by held arms.
export function heldJoints(p,side){
  const out={}
  for(const s of side?[side]:sides){
    const h=p.armsHeld?.[s]
    if(h&&!h.drop&&!h.wait)Object.assign(out,h.goal)
  }
  return out
}

export function heldHand(p,side){
  const h=p.armsHeld?.[side]
  return h&&!h.drop&&!h.wait&&handJoints.some(key=>h.goal?.[side+key]!=null)?h:null
}

// Settle arm hold and finger changes on the last frame of a body action.
export function settleArms(s,n,p,a){
  const source=taskSource(s.minds?.[n]),names={}
  for(const side of sides){
    const last=[...a.frames].reverse().find(frame=>frame.named?.[side]!=null)
    if(last)names[side]=last.named[side]
  }
  if(!byHost(s,n)&&!(a.host&&!source&&!forOthers(s,n))){
    // They may lower or change their arms themselves, unless the host asked to keep them there. A wave changes nothing.
    if(ownChoice(s,n,a))letArms(p,sides.filter(side=>{
      const h=p.armsHeld?.[side]
      return h&&!h.persist&&names[side]&&names[side]!=='wave'&&names[side]!==h.name
    }))
    return
  }
  if(a.relax===true){
    // The arms come down. Only an arm that waves, or that the same answer names again just as it is held, stays:
    // the real model adds relax to "crouch down a little" while it repeats that both arms are up.
    letArms(p,sides.filter(side=>names[side]!=='wave'&&(!names[side]||names[side]!==p.armsHeld?.[side]?.name)))
    return
  }
  for(const [side,name] of Object.entries(names)){
    // A wave is a movement and no position: the arm goes back to where it was held before.
    if(name==='wave')continue
    if(name==='rest')letArms(p,[side])
    else if(a.hold)holdArms(s,p,[side],a.goal,names,orderOf(s,n))
  }
  if(!Object.keys(names).length&&a.hold){
    const last=a.frames.at(-1)
    for(const side of sides)if(last.keep?.includes(side+'Hand')===false&&p.armsHeld?.[side]){
      for(const key of Object.keys(p.armsHeld[side].goal)){
        const structural=['Shoulder','ShoulderOut','Elbow','Wrist'].some(end=>key===side+end)
        if(key.startsWith(side)&&!structural)delete p.armsHeld[side].goal[key]
      }
      for(const [key,value] of Object.entries(last.joints)){
        const structural=['Shoulder','ShoulderOut','Elbow','Wrist'].some(end=>key===side+end)
        if(key.startsWith(side)&&!structural)p.armsHeld[side].goal[key]=value
      }
    }
  }
}

const poseWords={
  up:'up',forward:'stretched forward',side:'stretched out to the side',bent:'bent',
  'on hip':'on the hip','to face':'at the face','to head':'at the head',
  'behind back':'behind the back','point ahead':'pointing ahead',wave:'raised'
}
const askedWords={forward:'forward',side:'out to the side'}

// Where a held arm is while it is not in its pose, and why. Empty when the arm is where it was asked to be.
export function offPose(s,n,p,side){
  const h=p.armsHeld[side],low=lowering(p,side)
  if(!low&&['Shoulder','ShoulderOut','Elbow'].every(end=>Math.abs((p.joints?.[side+end]||0)-(h.goal[side+end]||0))<=12))return null
  const now=handHeight(p.joints,side),goal=handHeight(h.goal,side).up,other=n==='Leo'?'Nia':'Leo',peer=s.people[other]?.action,a=p.action
  const why=low?'going down':peer?.to===n&&peer.inContact&&peer.press?.side===side?'pressed by '+other:
    armUse(p,side)==='own'&&!(a.op==='body'&&a.i===a.frames?.length-1)?'moving':
      goal-now.up>.15?'rising':now.up-goal>.15?'sinking':'moving'
  return {at:now.text,why}
}

// Describe a resident's current held arms in plain language: where they are, and what was asked when that differs.
export function armsText(s,n){
  const p=s.people[n]
  const hs=sides.filter(side=>p?.armsHeld?.[side]&&!p.armsHeld[side].drop)
  if(!hs.length)return ''
  const off=Object.fromEntries(hs.map(side=>[side,p.armsHeld[side].wait?null:offPose(s,n,p,side)]))
  const some=hs.some(side=>off[side]),{right,left}=p.armsHeld
  const age=side=>Math.max(0,Math.floor(s.time-(p.armsHeld[side].at||s.time)))
  const asked=h=>poseWords[h.name]?'asked '+(askedWords[h.name]||poseWords[h.name]):'asked to keep its pose'
  const pair=hs.length===2&&right.name===left.name&&!hs.some(side=>p.armsHeld[side].wait)
  if(pair&&!some){
    const note=right.persist&&left.persist?' Your host asked you to keep them there.':''
    return 'Your arms are '+(poseWords[right.name]||'held')+' and stay so, for '+age('right')+' s now.'+note
  }
  if(pair&&off.right?.at===off.left?.at&&off.right?.why===off.left?.why)
    return 'Your arms: '+asked(right).replace('its pose','their pose')+', now '+off.right.at+', '+off.right.why+'.'
  return hs.map(side=>{
    const h=p.armsHeld[side]
    if(h.wait)return 'Your '+side+' arm is busy and goes back up afterwards.'
    if(off[side])return 'Your '+side+' arm: '+asked(h)+', now '+off[side].at+', '+off[side].why+'.'
    // Beside an arm that is on its way, the short form keeps the line small.
    const more=some?'.':', for '+age(side)+' s now.'+(h.persist?' Your host asked you to keep it there.':'')
    return 'Your '+side+' arm is '+(poseWords[h.name]||'held')+' and stays so'+more
  }).join(' ')
}

// Validate and clamp held arm data restored from a save.
export function restoreArms(p){
  if(!p.armsHeld||typeof p.armsHeld!=='object'||Array.isArray(p.armsHeld)){delete p.armsHeld;return}
  for(const side of sides){
    const h=p.armsHeld[side]
    if(!h||typeof h!=='object'){delete p.armsHeld[side];continue}
    if(!h.goal||typeof h.goal!=='object'||!Object.keys(h.goal).some(key=>armKey(key)===side&&Number.isFinite(h.goal[key]))){delete p.armsHeld[side];continue}
    const clampJoints=values=>Object.fromEntries(
      Object.entries(values).filter(([key,value])=>armKey(key)===side&&Number.isFinite(value)&&jointLimits[key])
        .map(([key,value])=>[key,Math.max(jointLimits[key][0],Math.min(jointLimits[key][1],value))])
    )
    h.goal=clampJoints(h.goal)
    h.now=clampJoints(h.now||{})
  }
  if(!Object.keys(p.armsHeld).length)delete p.armsHeld
}
