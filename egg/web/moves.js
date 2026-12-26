// Worker-side movement scores. A score contains only what its author requested.
// Measured poses and limits live with the trial, never in the replayable instructions.
import {chestPoint,chestOffset} from './hands.js'
import {feelText} from './touch.js'
import {feelIt} from './senses.js'

const sides=['left','right'],digits=['Thumb','Index','Middle','Ring','Pinky']
export const jointLimits={headYaw:[-75,75],headPitch:[-50,50],eyeYaw:[-28,28],eyePitch:[-25,25],torsoYaw:[-48,48],torsoPitch:[-45,25]}
for(const side of sides)for(const [part,range] of Object.entries({
  Shoulder:[-60,175],ShoulderOut:[0,155],Elbow:[0,145],Wrist:[-80,80],Hand:[0,90],
  Hip:[-38,110],Knee:[0,135],Ankle:[-35,35],...Object.fromEntries(digits.map(k=>[k,[0,90]]))
}))jointLimits[side+part]=range
const postureLimits={weight:[-1,1],lean:[-.58,.78],relax:[0,1]}
const limits={...jointLimits,...postureLimits,crouch:[0,.8],turn:[-720,720],step:[-8,8],side:[-8,8],soft:[0,1]}
const maxTime=90,maxKeys=96,rad=Math.PI/180
const finite=Number.isFinite,has=(o,k)=>Object.hasOwn(o,k)
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
const round=x=>Math.round(x*1000)/1000
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(finite)
const object=o=>o&&typeof o==='object'&&!Array.isArray(o)
const copy=o=>structuredClone(o)
const parts=['right','left','rightElbow','leftElbow','rightFoot','leftFoot','rightKnee','leftKnee']
function check(ok,why){if(!ok)throw Error(why)}
function label(value){
  check(typeof value==='string'&&value.trim()&&value.trim().length<=48&&!/[\x00-\x1f]/.test(value),'Use a name of 1 to 48 characters')
  return value.trim()
}
function resident(s,n){
  check(has(s.people,n)&&s.people[n],'Unknown resident')
  return s.people[n]
}
export function initMoves(s){
  s.moves??=[];s.moveTrials??={};s.moveLessons??=[]
}
export function setPosture(s,n,value){
  const p=resident(s,n)
  if(value===null){delete p.posture;return}
  check(object(value)&&Object.keys(value).length,'Supply weight, lean or relax')
  for(const [k,v] of Object.entries(value)){
    const range=has(postureLimits,k)&&postureLimits[k]
    check(range&&finite(v)&&v>=range[0]&&v<=range[1],'Invalid posture '+k+(range?' ('+range.join(' to ')+')':''))
  }
  p.posture={...p.posture,...value}
}
function validKeys(keys){
  check(Array.isArray(keys)&&keys.length&&keys.length<=maxKeys,'Use 1 to '+maxKeys+' keyframes')
  let last=-1
  return keys.map(({t,values})=>{
    check(finite(t)&&t>=0&&t<=maxTime&&t>last,'Times must increase from 0 to '+maxTime)
    last=t
    check(object(values)&&Object.keys(values).some(k=>k!=='soft'),'An empty key cannot move anything')
    const out={}
    for(const [k,v] of Object.entries(values)){
      if(k==='left'||k==='right'){
        check(vector(v)&&v.every(x=>Math.abs(x)<=10),k+' needs three finite chest offsets in metres')
        out[k]=v.slice()
      }else if(k==='jump'){
        check(typeof v==='boolean'||v===0||v===1,'Use 1 to jump')
        out[k]=!!v
      }else{
        check(has(limits,k),'Unknown movement channel '+k)
        check(finite(v)&&Math.abs(v)<=10000,'Invalid number for '+k)
        if(k==='soft')check(v>=0&&v<=1,'Softness must be between 0 and 1')
        out[k]=v
      }
    }
    return {t,values:out}
  })
}
function authored(n,name,keys){return {name:label(name),by:n,keys:validKeys(keys)}}
function find(s,by,name){
  const m=s.moves.find(x=>x.name===name&&x.by===by)
  check(m,'No move called '+name+' by '+by)
  return m
}
function trial(s,n){
  const t=s.moveTrials[n]
  check(t?.draft,'No move tried yet')
  return t
}
function put(s,n,name,keys,replace=false){
  const value=authored(n,name,keys)
  const idx=s.moves.findIndex(x=>x.name===value.name&&x.by===n)
  check(idx<0||replace,'That name already exists. Choose another or explicitly replace it')
  if(idx>=0)s.moves[idx]=value
  else s.moves.push(value)
  return copy(value)
}
export function keep(s,n,name,replace=false){
  resident(s,n)
  return put(s,n,name,trial(s,n).draft.keys,replace===true)
}
export function teach(s,n,name,to){
  resident(s,n);resident(s,to)
  check(n!==to,'Choose another resident to teach')
  const score=find(s,n,label(name))
  const i=s.moveLessons.findIndex(v=>v.by===n&&v.name===score.name&&v.to===to)
  const lesson={...copy(score),to}
  if(i<0)s.moveLessons.push(lesson)
  else s.moveLessons[i]=lesson
  return copy(lesson)
}
export function learn(s,n,by,name,as=name){
  resident(s,n)
  const i=s.moveLessons.findIndex(v=>v.by===by&&v.name===name&&v.to===n)
  check(i>=0,'No matching lesson was offered to you')
  const saved=put(s,n,as,s.moveLessons[i].keys)
  s.moveLessons.splice(i,1)
  return saved
}
// Editing always makes a new trial. A stored movement changes only on an explicit replacement.
function revise(m,changes){
  check(Array.isArray(changes)&&changes.length&&changes.length<=maxKeys,'Choose keys to change')
  const keys=copy(m.keys)
  for(const patch of changes){
    check(object(patch)&&finite(patch.t),'Choose a time to change')
    const i=keys.findIndex(k=>k.t===patch.t)
    if(patch.remove){
      check(i>=0,'No key at '+patch.t)
      keys.splice(i,1);continue
    }
    check(object(patch.values),'Supply values to change')
    const values={...keys[i]?.values}
    for(const [k,v] of Object.entries(patch.values)){
      check(has(limits,k)||['left','right','jump'].includes(k),'Unknown movement channel '+k)
      if(v===null)delete values[k];else values[k]=v
    }
    const key={t:patch.at??patch.t,values}
    if(i<0)keys.push(key);else keys[i]=key
  }
  return validKeys(keys.sort((a,b)=>a.t-b.t))
}
function combine(s,n,list){
  check(Array.isArray(list)&&list.length&&list.length<=24,'A routine needs 1 to 24 parts')
  const keys=[],delta={step:0,side:0,turn:0},last={}
  let elapsed=0
  for(const ref of list){
    const part=typeof ref==='string'?find(s,n,ref):ref?.keys?authored(n,ref.name||'part',ref.keys):find(s,n,ref?.name)
    const start={...delta},a=start.turn*rad,cs=Math.cos(a),sn=Math.sin(a)
    const along=[],across=[]
    for(const k of part.keys){
      if(has(k.values,'step'))along.push({t:k.t,value:k.values.step,soft:k.values.soft??.8})
      if(has(k.values,'side'))across.push({t:k.t,value:k.values.side,soft:k.values.soft??.8})
    }
    // Each part uses the bearing reached by its predecessor. A new
    // displacement starts at the join, never halfway through a prior hold.
    for(const track of [along,across])if(!track.length||track[0].t>0)track.unshift({t:0,value:0})
    if(keys.length){
      const join=keys.at(-1).values
      for(const {values} of part.keys)for(const channel in values){
        if(channel==='soft'||channel==='jump')continue
        if(channel==='step'||channel==='side'){
          join.step??=start.step;join.side??=start.side
        }else if(has(last,channel))join[channel]??=last[channel]
        else if(has(jointLimits,channel)||channel==='crouch'||channel==='turn')join[channel]??=0
      }
    }
    for(const k of part.keys){
      const values={...k.values},t=elapsed+k.t
      if(has(values,'turn'))delta.turn=values.turn+=start.turn
      if(has(values,'step')||has(values,'side')){
        const z=at(along,k.t),x=at(across,k.t)
        delta.step=values.step=start.step+z*cs-x*sn
        delta.side=values.side=start.side+x*cs+z*sn
        if(!has(k.values,'side')&&Math.abs(sn)<1e-8)delete values.side
        if(!has(k.values,'step')&&Math.abs(sn)<1e-8)delete values.step
      }
      Object.assign(last,values)
      // Adjacent zero-time keys describe the same boundary. The incoming channels take precedence.
      if(keys.at(-1)?.t===t)Object.assign(keys.at(-1).values,values)
      else keys.push({t,values})
    }
    elapsed=keys.at(-1).t
  }
  return validKeys(keys)
}

const live=new WeakMap()
function partName(part){
  const k=part==='rightHand'?'right':part==='leftHand'?'left':part
  check(parts.includes(k),'Expected a left or right hand, elbow, knee or foot')
  return k
}
function pointValue(point){
  const v=Array.isArray(point)?point:[point?.x,point?.y,point?.z]
  check(vector(v)&&v.every(x=>Math.abs(x)<1e5),'Supply a finite world point in metres')
  const [x,y,z]=v,out={x,y,z,live:true,ease:point.ease??0}
  check(finite(out.ease)&&out.ease>=0&&out.ease<=10,'Invalid easing time')
  if(point.palm!=null){
    check(['up','down','in','out','forward','back'].includes(point.palm)||vector(point.palm)&&Math.hypot(...point.palm)>1e-6,'Invalid palm normal')
    out.palm=copy(point.palm)
  }
  if(point.fingers!=null){
    check(Array.isArray(point.fingers)&&point.fingers.length===5&&point.fingers.every(v=>finite(v)&&v>=0&&v<=1),'Expected five finger bends in 0 to 1')
    out.fingers=point.fingers.slice()
  }
  if(point.spread!=null){check(finite(point.spread)&&point.spread>=0&&point.spread<=1,'Invalid spread');out.spread=point.spread}
  return out
}
// Per-world controls are deliberately transient. A reloaded save cannot keep a host's drag held.
export function hold(s,n,part,point){
  const p=resident(s,n),key=partName(part),value=pointValue(point),goals=live.get(p)||{}
  goals[key]=value;live.set(p,goals);resolveGoals(p)
  return true
}
export function release(s,n,part){
  const p=resident(s,n),goals=live.get(p)
  if(part==null){const had=live.delete(p);resolveGoals(p);return had}
  const key=partName(part)
  if(!goals||!has(goals,key))return false
  delete goals[key];if(!Object.keys(goals).length)live.delete(p)
  resolveGoals(p)
  return true
}
export function createStage(s){
  return {hold:(n,part,point)=>hold(s,n,part,point),release:(n,part)=>release(s,n,part),
    inspect:(n,part)=>goalStatus(resident(s,n),partName(part))}
}
function goalStatus(p,k){
  const side=k.startsWith('left')?'left':'right',h=p.motor?.[side],part=k.slice(side.length)
  const actual=part==='Foot'?p.feet?.[side]:part==='Knee'?p.knees?.[side]:part==='Elbow'?p.elbows?.[side]:side==='right'?p.hand:p.left
  const target=p.goals?.[k],channel=part?part[0].toLowerCase()+part.slice(1)+'Error':'error'
  const error=target&&actual?Math.hypot(actual.x-target.x,actual.y-target.y,actual.z-target.z):h?.[channel]
  return {active:!!target,actual:actual?{x:actual.x,y:actual.y,z:actual.z}:null,error:target&&finite(error)?error:null,
    reason:target?(part==='Foot'||part==='Knee'?h?.legClipped:h?.clipped)||null:null}
}
export function resolveGoals(p){
  const stage=live.get(p),state=p.action?.op==='move'?p.action.state:null,sample=state?.hands
  if(!stage&&!sample&&!state?.fk){if(p.goals)delete p.goals;return}
  const goals={}
  // Treat joint-derived arm endpoints as physical targets too. Sending them
  // through the same sweep prevents an angle key from bypassing a table.
  if(state?.fk)for(const side of state.fk){
    if(sample?.[side]||stage?.[side]||!p.elbows?.[side])continue
    goals[side]={...(side==='right'?p.hand:p.left),ease:0,joint:true}
    goals[side+'Elbow']={...p.elbows[side],ease:0}
  }
  if(sample)for(const side in sample)goals[side]={...chestPoint(p,sample[side]),ease:0}
  if(!has(p,'goals'))Object.defineProperty(p,'goals',{configurable:true,writable:true})
  p.goals=stage?Object.assign(goals,stage):goals
}

// The original named dances remain readable in old saves. New moves never consult that list.
export function isScore(a){
  return a.op==='move'||a.op==='posture'||a.op==='dance'&&(a.keys||a.routine||a.moves?.some?.(m=>m?.keys))
}
export function moveAction(a){
  if(a.op==='posture')return {op:'posture',posture:copy(a.posture)}
  const cmd=a.cmd??(a.routine||a.moves?'routine':a.keys?'try':'play')
  check(['try','play','edit','routine','keep','teach','learn','review'].includes(cmd),'Unknown move command')
  const job={op:'move',cmd}
  if(a.name!=null)job.name=label(a.name)
  if(cmd==='try')job.keys=validKeys(a.keys)
  if(cmd==='edit'){
    check(Array.isArray(a.changes)&&a.changes.length<=maxKeys,'Supply the keys to edit')
    job.changes=copy(a.changes)
  }
  if(cmd==='routine'){
    const list=a.routine||a.moves
    check(Array.isArray(list)&&list.length&&list.length<=24,'A routine needs 1 to 24 parts')
    job.routine=list.map(x=>typeof x==='string'?label(x):x?.keys?{name:label(x.name||'part'),keys:validKeys(x.keys)}:label(x?.name))
  }
  if(cmd==='teach')job.to=label(a.to)
  if(cmd==='learn'){job.by=label(a.by);if(a.as)job.as=label(a.as)}
  if(cmd==='keep')job.replace=a.replace===true
  if(a.bpm!=null){
    check(finite(a.bpm)&&a.bpm>=20&&a.bpm<=300,'Tempo must be 20 to 300 beats per minute')
    job.bpm=a.bpm
  }
  if(a.sync===true)job.sync=true
  if(a.beatAt!=null){check(finite(a.beatAt)&&Math.abs(a.beatAt)<1e12,'Expected a beat time in world seconds');job.beatAt=a.beatAt}
  return job
}
// The music bus gives a live tune priority over the stage pulse. An
// unmeasured tune never borrows the tempo of the muted metronome.
import {songBeat} from './stagebeat.js'
function playingBeat(s){
  if(s.tune&&!s.tune.over)return songBeat(s)
  return s.stage?.active&&s.stage.beat?{at:0,bpm:s.stage.bpm??null}:null
}
export function moveInfo(s,n){
  const p=resident(s,n),t=s.moveTrials?.[n]
  return {mine:(s.moves||[]).filter(m=>m.by===n).map(m=>m.name),
    lessons:(s.moveLessons||[]).filter(l=>l.to===n).map(l=>({name:l.name,by:l.by})),
    posture:p.posture?{...p.posture}:null,last:t?.report?.text||'',draft:t?.draft?.name||null,
    beat:playingBeat(s)}
}
export function reviewMove(s,n){
  resident(s,n)
  const trial=copy(s.moveTrials?.[n]||null)
  if(trial&&s.minds[n]?.vision===false)trial.frames=[]
  return trial
}
export function readMove(s,n,name){
  resident(s,n)
  return copy(find(s,n,name))
}
function command(s,n,a){
  switch(a.cmd){
    case 'keep':return 'Saved '+keep(s,n,a.name,a.replace).name
    case 'teach':return 'Offered '+teach(s,n,a.name,a.to).name+' to '+a.to
    case 'learn':return 'Learned '+learn(s,n,a.by,a.name,a.as).name+' from '+a.by
    case 'review':return trial(s,n).report.text
  }
}
function scoreFor(s,n,a){
  if(a.cmd==='play')return a.name?copy(find(s,n,a.name)):copy(trial(s,n).draft)
  if(a.cmd==='edit'){
    const src=a.name?find(s,n,a.name):trial(s,n).draft
    return authored(n,src.name,revise(src,a.changes))
  }
  if(a.cmd==='routine')return authored(n,a.name||(a.routine.length===1&&a.routine[0].name)||'Routine',combine(s,n,a.routine))
  return authored(n,a.name||'Untitled',a.keys)
}
function issue(state,what,time=state.time){
  const report=state.report
  if(!report.limits.some(item=>item.what===what)&&report.limits.length<24)
    report.limits.push({t:round(time),what})
}
function start(s,n,p,a,dt){
  const draft=scoreFor(s,n,a),tune=a.sync?playingBeat(s):null
  const bpm=a.bpm??tune?.bpm,anchor=a.beatAt??tune?.at
  if(a.sync||a.beatAt!=null){
    check(finite(bpm)&&bpm>=20&&bpm<=300,'No measured tempo. Supply bpm')
    check(finite(anchor),'No playing beat to sync with. Supply beatAt or play without sync')
  }
  const unit=bpm?60/bpm:1,now=s.time-dt
  // A non-neutral key at zero needs a real wind-up. Reserve this time before
  // the first downbeat instead of teleporting a palm or skipping the key.
  let lead=0
  const before={joints:{...p.joints},crouch:p.crouch,posture:p.posture?{...p.posture}:null}
  const state={draft,unit,before,tracks:{},next:0,time:0,step:0,side:0,turn:0,frames:[],
    report:{name:draft.name,bpm:bpm||null,limits:[],balance:[],samples:[],maxMiss:0}}
  for(const {t,values} of draft.keys)for(const [k,value] of Object.entries(values)){
    if(k==='soft'||k==='jump')continue
    const hand=sides.includes(k)
    if(!state.tracks[k]){
      const initial=hand?chestOffset(p,k==='right'?p.hand:p.left):
        k==='crouch'?p.crouch:has(postureLimits,k)?p.posture?.[k]??p.motor?.pose?.[k]??0:p.joints?.[k]??0
      state.tracks[k]=[{t:0,value:initial,soft:1}]
    }
    const target=hand?value:clamp(value,...limits[k])
    if(!hand&&target!==value)issue(state,k+' limited to '+target,t)
    const track=state.tracks[k],frame={t,value:target,soft:values.soft??.8}
    if(t===0){
      const from=track[0].value
      const seconds=hand?Math.hypot(...target.map((x,i)=>x-from[i]))/1.55:
        Math.abs(target-from)/(k==='turn'?210:k==='step'||k==='side'?3.3:k==='crouch'?1.6:has(postureLimits,k)?2:speed(k))
      lead=Math.max(lead,seconds*1.9)
    }
    track.push(frame)
  }
  state.lead=Math.min(lead,5)
  const fk=sides.filter(side=>['Shoulder','ShoulderOut','Elbow'].some(k=>state.tracks[side+k]))
  if(fk.length)state.fk=fk
  for(const track of Object.values(state.tracks))if(track[1].t===0)track[0].t=-state.lead/unit
  const ready=now+state.lead
  const zero=state.zero=state.report.start=anchor==null?ready:anchor+Math.max(0,Math.ceil((ready-anchor)/unit-1e-8))*unit
  check(zero-now<=maxTime,'First beat too far away')
  const duration=draft.keys.at(-1).t*unit
  a.limit=zero-now+duration+6
  a.state=state
}
// Independent tracks keep sparse keys sparse. A soft arrival has zero velocity and acceleration at the endpoint.
function at(track,time){
  if(time<track[0].t)return track[0].value
  let i=1
  while(i<track.length&&time>=track[i].t)i++
  const b=track[i],a=track[i-1]
  if(!b)return a.value
  const t=clamp((time-a.t)/(b.t-a.t))
  const u=t+b.soft*(t*t*t*(10+t*(-15+6*t))-t)
  const mix=(x,y)=>x+(y-x)*u
  return Array.isArray(a.value)?a.value.map((v,i)=>mix(v,b.value[i])):mix(a.value,b.value)
}
function approach(x,y,amount){return x+clamp(y-x,-amount,amount)}
function speed(k){
  return /Finger|Index|Thumb|Middle|Pinky|Ring|Hand/.test(k)?420:/Eye|eye/.test(k)?380:/torso|head/.test(k)?160:245
}
function apply(s,n,p,a,dt,kit){
  const v=a.state,t=v.time,j=p.joints??={}
  const get=k=>v.tracks[k]?at(v.tracks[k],t):0
  if(v.tracks.turn){
    v.turn=approach(v.turn,get('turn'),210*dt)
    p.yaw=wrap(a.yaw+v.turn*rad)
  }
  if(v.tracks.step||v.tracks.side){
    const dx=get('side')-v.side,dz=get('step')-v.step,amount=Math.hypot(dx,dz)
    if(amount>.00001){
      const ratio=Math.min(1,dt*3.3/amount),cs=Math.cos(a.yaw),sn=Math.sin(a.yaw)
      if(kit.move(s,n,ratio*(dx*cs+dz*sn),ratio*(dx*sn-dz*cs))){v.side+=dx*ratio;v.step+=dz*ratio}
      else issue(v,p.touch||'Path blocked')
    }
  }
  for(const k in v.tracks){
    if(k==='turn'||k==='step'||k==='side')continue
    const value=get(k)
    if(sides.includes(k)){
      v.hands??={};v.hands[k]=value
    }else if(k==='crouch')p.crouch=approach(p.crouch,value,1.6*dt)
    else if(has(postureLimits,k))(p.posture??={})[k]=value
    else{
      const side=k.startsWith('left')?'left':k.startsWith('right')?'right':null
      if(side&&(side==='right'?p.held:p.heldLeft)&&!/Hip|Knee|Ankle/.test(k)){
        issue(v,side+' hand occupied');continue
      }
      j[k]=approach(j[k]||0,value,speed(k)*dt)
    }
  }
  // Jump is a single requested impulse, never a loop on a held key.
  const keys=v.draft.keys
  for(let i=v.next;i<keys.length&&keys[i].t<=t+1e-7;i++)if(keys[i].values.jump){
    if(p.air||p.vy||p.seated||p.ground||p.ride)issue(v,'Jump needs grounded feet')
    else p.vy=3.95
  }
  kit.rest(p)
}
function restore(p,v){
  p.joints=v.before.joints
  if(!p.fall)p.crouch=v.before.crouch
  if(v.before.posture)p.posture=v.before.posture
  else delete p.posture
  delete v.hands
}
function settle(p,v,dt,kit){
  let done=true
  delete v.hands
  for(const k in v.tracks){
    if(!has(jointLimits,k))continue
    const end=v.before.joints[k]||0
    p.joints[k]=approach(p.joints[k]||0,end,speed(k)*dt)
    if(Math.abs(p.joints[k]-end)>1e-6)done=false
  }
  p.crouch=approach(p.crouch,v.before.crouch,1.6*dt)
  if(v.before.posture)p.posture=v.before.posture
  else delete p.posture
  kit.rest(p)
  return done&&Math.abs(p.crouch-v.before.crouch)<.0001&&!p.air&&!p.vy
}
export function advanceMove(s,n,p,a,dt,kit,end){
  try{
    if(a.op==='posture'){
      setPosture(s,n,a.posture)
      return end(true,a.posture===null?'Personal stance restored':'Posture changed')
    }
    if(!a.state){
      const result=command(s,n,a)
      if(result)return end(true,result)
      if(p.seated||p.ground||p.ride||p.brace||p.sitProgress)return end(false,'Stand with support before trying a move')
      start(s,n,p,a,dt)
    }
    const v=a.state
    if(v.done){
      if(settle(p,v,dt,kit)){
        const report=completeMove(s,n,p,a)
        end(report.ok,report.text)
      }
      return
    }
    if(s.time<v.zero-v.lead-1e-7)return
    v.time=Math.min((s.time-v.zero)/v.unit,v.draft.keys.at(-1).t)
    if(Math.abs(v.time)<1e-7)v.time=0
    apply(s,n,p,a,dt,kit)
  }catch(e){
    if(a.state)completeMove(s,n,p,a,e.message)
    end(false,e.message)
  }
}

// Measurements are taken AFTER feet, contacts, IK and collision response.
// Do not store a simulation state, scene, messages or camera pixels in a replay.
function capture(p,t){
  const frame={t}
  for(const k of ['x','y','z','yaw','pitch','crouch','walk','air','vy','size','joints','posture',
    'hand','left','feet','knees','elbows','motor','ground','fall'])
    if(p[k]!=null)frame[k]=p[k]
  return copy(frame)
}
function measureKey(p,v,key){
  const {t,values}=key,actual={},report=v.report
  for(const [k,value] of Object.entries(values)){
    if(k==='soft')continue
    if(sides.includes(k)){
      const hand=k==='right'?p.hand:p.left,offset=chestOffset(p,hand)
      const error=Math.hypot(...offset.map((x,i)=>x-value[i]))
      actual[k]=offset.map(round)
      report.maxMiss=Math.max(error,report.maxMiss)
      if(error>.015){
        const why=live.get(p)?.[k]?'stage override':p.motor[k].clipped||'timing'
        issue(v,k+' palm missed by '+Math.round(error*1000)+' mm ('+why+')',t)
      }
    }else if(k==='jump')actual[k]=!!(p.air||p.vy>0)
    else{
      const x=k==='turn'||k==='step'||k==='side'?v[k]:k==='crouch'?p.crouch:
        has(postureLimits,k)?p.motor.pose?.[k]??0:p.joints?.[k]??0
      actual[k]=round(x)
      const range=limits[k],tol=k==='step'||k==='side'||k==='crouch'?.01:has(postureLimits,k)?.12:1
      if(Math.abs(x-clamp(value,...range))>tol)issue(v,k+' reached '+round(x)+' of '+value,t)
      const side=k.startsWith('left')?'left':k.startsWith('right')?'right':null
      if(side&&value){
        if(/Hip|Knee/.test(k)&&!p.knees?.[side]&&!p.air){
          actual[k]=null
          issue(v,k+' limited by foot support',t)
        }
        if(k.endsWith('Ankle')&&Math.abs((p.feet[side].roll||0)-x*rad)>.02){
          actual[k]=round((p.feet[side].roll||0)/rad)
          issue(v,k+' limited by ground contact',t)
        }
        if(/Shoulder|Elbow/.test(k)&&p.goals?.[side]){
          const h=p.motor[side]
          if(!p.goals[side].joint||h.error>.015||h.elbowError>.015){
            // The solver had to depart from the angle. Report the measured
            // endpoint instead of repeating an unachieved command as fact.
            actual[k]=null
            actual[side]=chestOffset(p,side==='right'?p.hand:p.left).map(round)
          }
          if(!p.goals[side].joint)issue(v,k+' guided by palm target',t)
          else if(h.error>.015||h.elbowError>.015)
            issue(v,side+' arm missed by '+Math.round(1000*Math.max(h.error,h.elbowError))+' mm ('+(h.clipped||'timing')+')',t)
        }
      }
    }
  }
  report.samples.push({t,actual})
}
// Store at most eight viewable poses, spread across the whole score. Each
// sample still gets its measured values, even on a long multi-part routine.
export function observeMove(s,n,p,a){
  const v=a.state,b=p.sense?.body,r=v.report
  if(s.time<v.zero-v.lead-1e-7)return
  if(b?.balance&&b.balance!==v.balance){
    v.balance=b.balance
    const event={t:round((s.time-v.zero)/v.unit),state:b.balance,margin:finite(b.margin)?round(b.margin):null,cause:b.cause||null,
      at:[round(p.x),round(p.y),round(p.z)]}
    if(r.balance.length<24||b.balance==='lost')r.balance.push(event)
  }
  if(finite(b?.margin))r.margin=Math.min(r.margin??Infinity,b.margin)
  if(v.done)return
  const keys=v.draft.keys
  while(v.next<keys.length&&keys[v.next].t<=v.time+1e-7){
    const key=keys[v.next]
    measureKey(p,v,key)
    if(s.minds[n]?.vision!==false&&(keys.length<=8||v.next===Math.round(v.frames.length*(keys.length-1)/7)))
      v.frames.push(capture(p,key.t))
    v.next++
  }
  if(v.next===keys.length)v.done=true
}
export function completeMove(s,n,p,a,interrupted){
  const v=a.state,r=v.report
  if(interrupted){
    issue(v,interrupted)
    for(const side in v.hands){
      const offset=chestOffset(p,side==='right'?p.hand:p.left)
      const miss=Math.hypot(...offset.map((x,i)=>x-v.hands[side][i]))
      if(miss>.015)issue(v,side+' palm '+Math.round(miss*1000)+' mm from the interrupted target')
      r.maxMiss=Math.max(r.maxMiss,miss)
    }
  }
  const label=t=>t+(r.bpm?' beat':'s')
  const balance=r.balance.filter(e=>e.state==='lost'||e.state==='correcting')
  const event=balance.find(e=>e.state==='lost')||balance[0]
  r.ok=!r.limits.length&&!interrupted
  r.finished=s.time
  r.feel=feelText(s,n)
  r.fatigue={...p.sense?.body?.fatigue}
  r.text=[r.name+'.',event?label(event.t)+' '+(event.state==='lost'?'lost balance':'corrected balance')+
    (event.cause?' after '+event.cause:'')+'.':'',
    ...r.limits.slice(0,4).map(i=>label(i.t)+' '+i.what+'.'),
    r.limits.length>4?'And '+(r.limits.length-4)+' more limits.':'',
    r.ok?'Reached '+r.samples.length+' keys.':'',r.feel].filter(Boolean).join(' ')
  feelIt(s,n,r.text.slice(0,240))
  if(s.minds[n]?.vision===false)v.frames=[]
  if(p.fall&&s.minds[n]?.vision!==false){
    if(v.frames.length===8)v.frames.pop()
    v.frames.push(capture(p,round(v.time)))
  }
  s.moveTrials[n]={draft:v.draft,report:r,frames:v.frames}
  restore(p,v)
  delete a.state
  return r
}

// A small private, front-on landmark review for the existing model image
// channel. Only measured contacts are filled. Rings show requested palms.
// Rendering a full 3D review uses the very same frames in tests/moves.html.
export function reviewImage(s,n){
  const trial=s.moveTrials?.[n],frames=trial?.frames
  if(s.minds[n]?.vision===false||!frames?.length||typeof document==='undefined')return
  const canvas=document.createElement('canvas'),cols=Math.min(4,frames.length)
  const w=176,h=242
  canvas.width=cols*w;canvas.height=h*Math.ceil(frames.length/cols)
  const c=canvas.getContext('2d')
  if(!c)return
  c.fillStyle='#f6f8fb';c.fillRect(0,0,canvas.width,canvas.height)
  c.font='bold 14px sans-serif';c.textAlign='center';c.lineCap='round'
  for(const [i,p] of frames.entries()){
    const origin=frames[0],x0=(i%cols+.5)*w,y0=(Math.floor(i/cols)+1)*h-19
    const sn=Math.sin(origin.yaw),cs=Math.cos(origin.yaw)
    const xy=q=>[x0-94*((q.x-p.x)*cs+(q.z-p.z)*sn),y0-94*(q.y-origin.y)]
    function mark(q,color,r=4,ring=false){
      c.strokeStyle=c.fillStyle=color;c.lineWidth=2
      c.beginPath();c.arc(...xy(q),r,0,Math.PI*2)
      if(ring)c.stroke();else c.fill()
    }
    function line(a,b,color){
      c.strokeStyle=color;c.lineWidth=3;c.beginPath();c.moveTo(...xy(a));c.lineTo(...xy(b));c.stroke()
    }
    c.save();c.beginPath();c.rect(x0-w/2,y0-h+19,w,h);c.clip()
    c.fillStyle='#d2dce4';c.fillRect(x0-w/2+6,y0,w-12,2)
    const trunk=chestPoint(p,[0,0,0])
    mark(trunk,'#37485b')
    const key=trial.draft.keys.find(k=>k.t===p.t)
    for(const side of sides){
      const color=side==='right'?'#b84516':'#09639c'
      const palm=side==='right'?p.hand:p.left,elbow=p.elbows?.[side],knee=p.knees?.[side],foot=p.feet[side]
      if(elbow){line(elbow,palm,color);mark(elbow,color,3)}
      if(knee){line(knee,foot,color);mark(knee,color,3)}
      mark(foot,color,4);mark(palm,color,6)
      const target=key?.values[side]
      if(target)mark(chestPoint(p,target),color,10,true)
    }
    c.fillStyle='#24374d';c.fillText(p.t+(trial.report.bpm?' beat':' s'),x0,y0-h+38)
    c.restore()
  }
  return canvas.toDataURL('image/png')
}
// Keep a full resident-authored draft private. Limit model context even for a
// long combined routine. The complete, inspectable record remains in the save.
// Finishing a performance and storing its keys are separate operations.
export function moveReceipt(s,n){
  const draft=s.moveTrials?.[n]?.draft
  if(!draft)return 'No move has been tried yet.'
  const keys=JSON.stringify(draft.keys)
  const saved=(s.moves||[]).filter(m=>m.by===n&&JSON.stringify(m.keys)===keys).map(m=>m.name)
  return saved.length?'Latest trial saved as '+saved.join(', ')+'.':'Latest trial "'+draft.name+'" is a draft only. Its keys are not saved.'
}
export function moveTurn(s,n,see=true){
  const info=moveInfo(s,n),trial=s.moveTrials?.[n],r=trial?.report
  const indices=r?.samples.length>8?[0,1,2,3,r.samples.length-4,r.samples.length-3,r.samples.length-2,r.samples.length-1]:null
  const sample=items=>indices?indices.map(i=>items[i]).filter(Boolean):items?.slice(0,8)
  return copy({...info,mine:info.mine.slice(-24),lessons:info.lessons.slice(-12),
    keys:sample(trial?.draft.keys),actual:sample(r?.samples),total:trial?.draft.keys.length||0,
    limits:r?.limits,completedAsRequested:r?.ok,libraryStatus:moveReceipt(s,n),
    balance:r?.balance.filter(x=>x.state!=='stable').slice(-4),image:see?reviewImage(s,n):undefined})
}
