import {atEndOfClockTick,clockSeconds,clockStamp} from './clock.js'
import {createMotionWatch,measureEvent} from './motionwatch.js'

const active=new WeakMap(),running=new WeakMap(),days=86400,epsilon=1e-6
const offsets=[-.4,0,.3,.9],sides=['left','right'],readyCurl=[.5,.5,.5,.5,.5]
const readyLead=.38,clapLead=.30
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const justPassed=30,maxDelay=1800,maxAnswer=180,maxImage=750000
const kinds=['claps','raises a hand','throws','lets go','sits','starts to walk']
const clean=(v,n)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,n):''
const mod=(x,b)=>(x%b+b)%b
const hhmmss=/^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/
const second=at=>{const m=typeof at==='string'&&hhmmss.exec(at);return m?+m[1]*3600 + +m[2]*60 + +m[3]:null}
const clockAt=(s,at)=>clockStamp(s,0,Math.max(0,at-s.time))
const timeOf=row=>row.timing??(row.in!==undefined||row.when!==undefined||Object.hasOwn(row,'target')||
  !['look','point','throw','use'].includes(row.do)?row:null)
const keys=(row,allowed)=>Object.keys(row).every(k=>allowed.includes(k))
const validDelay=x=>Number.isFinite(x)&&x>=0&&x<=maxDelay

export function timedStep(row){
  const timing=timeOf(row)
  if(!timing||!['at','in','when'].some(k=>Object.hasOwn(timing,k)))return null
  const step={...row};delete step.timing;delete step.in;delete step.when
  if(timing===row)delete step.at
  if(Object.hasOwn(step,'target')&&['look','point','throw','use'].includes(step.do)){step.at=step.target;delete step.target}
  return {timing,step}
}

function parseCondition(s,when){
  if(typeof when!=='string')return null
  for(const n of Object.keys(s.people).sort((a,b)=>b.length-a.length)){
    if(!when.toLowerCase().startsWith(n.toLowerCase()+' '))continue
    const tail=when.slice(n.length+1),said=/^says (["']?)([\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*)\1$/iu.exec(tail)
    if(said)return {n,word:said[2].toLowerCase()}
    if(kinds.includes(tail.toLowerCase()))return {n,event:tail.toLowerCase()}
  }
  return null
}

const fingers=v=>Array.isArray(v)&&v.length===5&&v.every(x=>Number.isFinite(x)&&x>=0&&x<=1)
function planFor(mine,count){
  if(!Array.isArray(mine)||mine.length!==count)return null
  const out=[]
  for(const q of mine){
    if(!q||typeof q!=='object'||Array.isArray(q)||!keys(q,['left','right','step','words'])||
      sides.some(side=>side in q&&!fingers(q[side]))||'words' in q&&typeof q.words!=='string'||
      'step' in q&&(!q.step||typeof q.step.do!=='string'||timedStep(q.step)))return null
    out.push(structuredClone(q))
  }
  return out
}

export function createTogether(s,{ask,perform,failed,prepare,publish,say,capture,report,available=()=>true,now=()=>performance.now()/1000}={}){
  // Only explicit orders survive a restart. Keep live body identity and
  // callbacks out of the save, along with invitations and free choices.
  const bodies=new WeakMap()
  let pending=(s.timedOrders||[]).filter(q=>q.priority&&s.people[q.n])
  for(const q of pending)bodies.set(q,s.people[q.n])
  function saveOrders(){
    const orders=pending.filter(q=>q.priority&&!q.valid)
    if(orders.length)s.timedOrders=orders
    else delete s.timedOrders
  }
  function retain(test){
    const count=pending.length
    pending=pending.filter(test)
    if(count!==pending.length)saveOrders()
  }
  let serial=0,rounds=new Map(),results=new Map(),observed=new Map()
  const estimates=new Map(),spoken=new Map(),hands=new Map()
  const present=n=>!!(s.minds[n]&&s.people[n]&&!s.people[n].away&&!s.people[n].asleep)
  const wants=n=>present(n)&&available(n)
  const stable=(n,p)=>wants(n)&&s.people[n]===p
  const bound=n=>[...rounds.values()].some(r=>r.people.has(n))
  const note=(n,text)=>{if(s.minds[n])report?.(n,text)}
  function close(r,reason){
    if(!rounds.delete(r.id))return
    r.plans.clear()
    if(reason)for(const n of r.people.keys()){clearHands(n);note(n,reason)}
  }
  function clearHands(n){
    const h=hands.get(n),p=h?.body
    if(!p)return
    for(const side of sides)if(p.gesture?.[side]===h[side])p.gesture[side]=h.previous[side]??null
    hands.delete(n)
  }
  function reset(n,keepOrders=false){
    if(n===undefined){
      retain(q=>keepOrders&&q.priority&&!q.valid);rounds.clear();results.clear();observed.clear();estimates.clear();spoken.clear()
      if(!pending.length)running.delete(s)
      for(const person of hands.keys())clearHands(person)
      return
    }
    for(const r of rounds.values())if(r.people.has(n))close(r,n+' left the agreement.')
    retain(q=>q.n!==n&&q.condition?.n!==n)
    results.delete(n);observed.delete(n);estimates.delete(n);spoken.delete(n);clearHands(n)
  }
  function schedule(n,row,timing,{valid,priority=false,channel='Room',id}={}){
    if(!(priority?present(n):wants(n)))return 'You are unavailable for timed work.'
    if(pending.length>=48||pending.filter(q=>q.n===n).length>=8)return '8 timed actions per resident and 48 in the room are the limits.'
    const modes=['at','in','when'].filter(k=>Object.hasOwn(timing,k))
    if(modes.length!==1)return 'Choose exactly one timing field, at, in or when.'
    const [mode]=modes,body=s.people[n],q={n,row,valid,priority,channel,expires:s.time+maxDelay,...(id?{id}:{})}
    if(mode==='in'){
      if(!validDelay(timing.in))return 'Relative timing needs 0 to 1800 seconds.'
      q.due=s.time+timing.in
    }else if(mode==='at'){
      q.clock=second(timing.at)
      if(q.clock===null)return 'Absolute time needs HH:MM:SS.'
      q.previous=mod(clockSeconds(s),days)
      const ahead=mod(q.clock-Math.floor(q.previous),days)
      // Egg clock seconds in one second of the world.
      const pace=s.sky.sync||s.practiceRoom?1:(s.sky.rate??1)*60
      // A clock time that went by while the answer was made is now, not tomorrow.
      if(ahead===0||pace&&(days-ahead)/pace<=justPassed)q.due=s.time
      else if(pace&&ahead/pace>maxDelay)return timing.at+' is more than '+maxDelay+' seconds away. It is '+clockStamp(s)+' now.'
      else if(!s.sky.sync&&!s.practiceRoom&&!s.sky.rate)return 'The Egg clock is stopped, '+ahead+' clock seconds before '+timing.at+'.'
    }else{
      q.condition=parseCondition(s,timing.when)
      if(!q.condition||!s.people[q.condition.n]||s.people[q.condition.n].away)return 'Choose a present person and a measured event.'
      if(!q.condition.word&&!observed.has(q.condition.n))observed.set(q.condition.n,measureEvent(s,q.condition.n).now)
    }
    bodies.set(q,body)
    pending.push(q)
    saveOrders()
    running.set(s,controller)
    return null
  }
  function shift(r,due){
    if(due<=r.due+epsilon)return
    r.due=due
    if(r.frame){
      r.frame=0;r.watch=createMotionWatch(s)
      for(const n of r.people.keys())r.frames.set(n,[])
    }
    for(const n of r.people.keys())note(n,r.what+' moved to '+clockAt(s,due)+'.')
  }
  function accept(id,n,mine,seconds){
    const r=rounds.get(id)
    if(!r||!stable(n,r.people.get(n))||r.plans.has(n))return false
    if(Number.isFinite(seconds)&&seconds>=0)estimates.set(n,Math.min(maxAnswer,seconds))
    if(mine===null){close(r,n+' declined '+r.what+'.');return true}
    if(mine===undefined){close(r,'No usable agreement from '+n+'.');return false}
    const plan=planFor(mine,r.beats.length)
    if(!plan){close(r,n+' did not provide '+r.beats.length+' valid beats.');return false}
    r.plans.set(n,plan)
    if(r.plans.size===r.people.size&&s.time>=r.original-epsilon){
      const slow=Math.max(.4,...[...r.people.keys()].map(k=>estimates.get(k)||0))
      shift(r,Math.max(r.due,s.time+slow*1.3))
    }
    if(r.plans.size===r.people.size){
      r.leads=r.beats.map((_,b)=>contactLeads(r,b))
      const lead=Math.max(readyLead,...r.leads.map((rows,i)=>Math.max(0,...rows.map(cue=>cue.lead))-r.beats[i]))
      shift(r,s.time+lead+(lead>readyLead?1/60:0))
      if(!r.frame&&r.due+r.beats.at(-1)<s.time+.4)shift(r,s.time+.4)
    }
    return true
  }
  function propose(n,row,seconds){
    if(!row||typeof row!=='object')return 'An invitation needs a partner and beats.'
    const peers=Array.isArray(row.with)?row.with:[row.with],group=[n,...peers]
    if(peers.length<1||group.length>6||new Set(group).size!==group.length||group.some(k=>typeof k!=='string'))return 'Invite one to five different people.'
    const unavailable=group.find(k=>!wants(k)||bound(k))
    if(unavailable)return unavailable+' is unavailable.'
    const what=clean(row.what,90),beats=row.beats
    if(!what||!validDelay(row.in)||!Array.isArray(beats)||!beats.length||beats.length>12||
      beats[0]!==0||beats.some((b,i)=>!Number.isFinite(b)||b<0||b>60||i&&b-beats[i-1]<.05-epsilon))return 'Use a shared activity, seconds in 0 to 1800, and up to 12 increasing beat times starting at zero.'
    const plan=planFor(row.mine,beats.length)
    if(!plan)return 'Enter one valid row per beat, including empty beats.'
    if(Number.isFinite(seconds)&&seconds>=0)estimates.set(n,Math.min(maxAnswer,seconds))
    const due=s.time+Math.max(.4,row.in),r={id:++serial,what,secret:!!row.secret,beats:beats.slice(),due,original:due,
      invited:s.time,real:now(),people:new Map(group.map(k=>[k,s.people[k]])),plans:new Map([[n,plan]]),
      watch:createMotionWatch(s),frames:new Map(group.map(k=>[k,[]])),objects:new Set(),index:0,frame:0}
    for(const body of r.people.values())for(const id of [body.held,body.heldLeft])if(id)r.objects.add(id)
    rounds.set(r.id,r)
    running.set(s,controller)
    for(const k of group)note(k,n+' invited '+peers.join(', ')+' to '+what+' at '+clockAt(s,due)+'.')
    for(const peer of peers){
      const invitation={from:n,with:group,what,beats:r.beats.slice(),clock:clockAt(s,due),secret:r.secret}
      ask?.(peer,invitation,(choice,seconds)=>accept(r.id,peer,choice,seconds),()=>rounds.get(r.id)===r&&!r.plans.has(peer))
    }
    return null
  }
  function fail(q,why){note(q.n,'Timed action ended. '+why);if(q.id)failed?.(q.n,q.id,why)}
  function run(q,start){
    const issue=perform?.(q.n,q.row,start,q.channel,q.id)
    if(issue)fail(q,issue)
  }
  function contactLeads(r,b){
    const leads=[]
    for(const [n,p] of r.people){
      const step=r.plans.get(n)[b].step
      if(step?.do==='clap'){leads.push({names:[n],lead:clapLead});continue}
      if(step?.do!=='greet'||step.how!=='high five')continue
      const to=typeof step.who==='string'&&[...r.people.keys()].find(k=>k.toLowerCase()===step.who.toLowerCase())
      if(!to||n>=to)continue
      const reply=r.plans.get(to)[b].step,q=r.people.get(to)
      if(reply?.do!=='greet'||reply.how!=='high five'||(typeof reply.who!=='string'||reply.who.toLowerCase()!==n.toLowerCase()))continue
      const dx=q.x-p.x,dz=q.z-p.z,gap=Math.hypot(dx,dz)
      const target=Math.atan2(dx,-dz)
      // The reciprocal greeting turns before its upswing. Allow time to do
      // both, using the actual heading and distance when plans agree.
      const turn=Math.max(Math.abs(wrap(target-p.yaw)),Math.abs(wrap(target+Math.PI-q.yaw)))
      const lead=.60+Math.max(0,turn-.07)/5+Math.max(0,gap-.98)*.65
      leads.push({names:[n,to],lead})
    }
    return leads
  }
  function prepareBeat(r,b){
    const due=r.due+r.beats[b],phase=r.warm??={raised:false,started:new Set()}
    if(!phase.raised&&s.time+epsilon>=due-readyLead){
      for(const n of r.people.keys())pose(n,r.plans.get(n)[b],true)
      phase.raised=true
    }
    if(!prepare)return
    for(const {names,lead} of r.leads[b]){
      if(phase.started.has(names[0])||s.time+epsilon<due-lead)continue
      // Both sides must be free before either starts a reciprocal reach.
      const plans=names.map(n=>prepare(n,r.plans.get(n)[b].step))
      if(plans.some(plan=>!plan||plan.error))continue
      for(const [i,n] of names.entries()){
        const issue=plans[i].run?.()
        if(issue)note(n,issue)
        phase.started.add(n)
      }
    }
  }
  function pose(n,beat,ready=false){
    if(!sides.some(side=>beat[side]))return
    const p=s.people[n],g=p.gesture??={ease:.18,left:null,right:null}
    const h=hands.get(n)||{body:p,previous:{left:g.left,right:g.right}}
    for(const side of sides)if(beat[side]){
      if(g[side]!==h[side])h.previous[side]=g[side]
      const sign=side==='right'?1:-1
      // Chest-local metres, routed through the normal collision-aware hand solver.
      if(g[side]!==h[side]||!h[side])g[side]=h[side]={at:[sign*.26,.03,.36],palm:'forward',spread:.16,beat:true}
      g[side].fingers=ready?readyCurl:beat[side]
    }
    hands.set(n,h)
  }
  function beat(r,b){
    const rows=[]
    for(const [n,body] of r.people){
      const q=r.plans.get(n)[b],busy=sides.find(side=>q[side]&&body[side==='right'?'held':'heldLeft'])
      if(busy){close(r,n+' needs the '+busy+' hand free. 1 hand is occupied.');return}
      const prepared=q.step&&!r.warm?.started.has(n)&&prepare?.(n,q.step)
      if(prepared?.error){close(r,n+' could not start beat '+(b+1)+'. '+prepared.error);return}
      rows.push({n,q,prepared})
      for(const id of [body.held,body.heldLeft])if(id&&r.objects.size<16)r.objects.add(id)
    }
    for(const {n,q,prepared} of rows){
      pose(n,q)
      const issue=prepared?.run?.()
      if(issue)note(n,issue)
      if(clean(q.words,260))say?.(n,clean(q.words,260))
    }
  }
  function snap(r,offset){
    const names=[...r.people.keys()],focus=r.due+r.beats.at(-1),at=s.time,time=clockStamp(s,1)
    r.watch.sample(names,names,[...r.objects],true)
    for(const n of names){
      const row={time,offset:Math.round((at-focus)*10)/10,expected:offset,image:null}
      r.frames.get(n).push(row)
      if(!capture)continue
      try{
        const save=image=>{if(typeof image==='string'&&image.startsWith('data:image/jpeg;base64,')&&image.length<=maxImage)row.image=image}
        const value=capture(n)
        if(value?.then)row.pending=Promise.resolve(value).then(save,()=>{}).finally(()=>{delete row.pending})
        else save(value)
      }catch{}
    }
  }
  function finish(r){
    const current=rounds.get(r.id)===r
    if(!current)return
    for(const n of r.people.keys()){
      const rows=r.watch.rows(n).slice(),frames=r.frames.get(n).map(({time,offset,image})=>({time,offset,image}))
      results.set(n,{what:r.what,frames,rows,at:s.time})
      clearHands(n);note(n,r.what+' ended. '+frames.filter(f=>f.image).length+' eye pictures, '+rows.length+' visible movement rows.')
      publish?.(n,review(n))
    }
    close(r)
  }
  function before(dt){
    if(!rounds.size&&!pending.length)return
    retain(q=>{
      if(!(q.priority?present(q.n):wants(q.n))||s.people[q.n]!==bodies.get(q)||q.valid&&!q.valid()){fail(q,'You are unavailable.');return false}
      if(s.time>=q.expires&&q.due===undefined){fail(q,'Waited '+maxDelay+' seconds for the time or event.');return false}
      if(q.condition){
        if(!s.people[q.condition.n]||s.people[q.condition.n].away){fail(q,q.condition.n+' left.');return false}
        return true
      }
      let due=q.due<=s.time+epsilon
      if(q.due===undefined&&q.clock!==undefined){
        const clock=mod(clockSeconds(s,s.practiceRoom||s.sky.sync?0:dt),days),advance=mod(clock-q.previous,days)
        due=mod(q.clock-q.previous,days)<=advance+epsilon
        q.previous=clock
      }
      if(due)run(q)
      return !due
    })
    for(const r of rounds.values()){
      const lost=[...r.people].find(([n,p])=>!stable(n,p))
      if(lost){for(const name of r.people.keys())clearHands(name);close(r,lost[0]+' is unavailable for '+r.what+'.');continue}
      if(r.finishing){if(s.time>=r.finishDeadline)finish(r);continue}
      if(r.plans.size<r.people.size){
        const waited=now()-r.real,missing=[...r.people.keys()].filter(n=>!r.plans.has(n))
        if(waited>=maxAnswer){close(r,'No agreement from '+missing.join(', ')+' after '+maxAnswer+' seconds.');continue}
        if(s.time>=r.due-epsilon){
          const measured=Math.max(.4,waited,...missing.map(n=>estimates.get(n)||0))
          shift(r,s.time+measured*1.3+.4)
        }
        continue
      }
      if(r.index>=r.beats.length)continue
      prepareBeat(r,r.index)
      if(s.time+epsilon>=r.due+r.beats[r.index]){
        beat(r,r.index)
        r.index++;r.warm=null
      }
    }
  }
  function after(start){
    if(!rounds.size&&!pending.length){spoken.clear();observed.clear();running.delete(s);return}
    const actors=new Set(pending.filter(q=>q.condition&&!q.condition.word).map(q=>q.condition.n))
    const edges=new Map()
    for(const n of observed.keys())if(!actors.has(n))observed.delete(n)
    for(const n of actors){const saw=measureEvent(s,n,observed.get(n));observed.set(n,saw.now);edges.set(n,saw.events)}
    if(pending.length)retain(q=>{
      const c=q.condition,due=c&&(c.word?spoken.get(c.n)?.has(c.word):edges.get(c.n)?.includes(c.event))
      if(due)run(q,start)
      return !due
    })
    spoken.clear()
    for(const r of rounds.values()){
      if(r.finishing||r.frame>=offsets.length||r.frame>0&&r.plans.size<r.people.size)continue
      const focus=r.due+r.beats.at(-1),offset=offsets[r.frame]
      if(s.time+epsilon<focus+offset)continue
      snap(r,offset);r.frame++
      if(r.frame===offsets.length){
        r.finishing=true;r.finishDeadline=s.time+3
        for(const n of r.people.keys())clearHands(n)
        const shots=[...r.frames.values()].flatMap(rows=>rows.map(f=>f.pending).filter(Boolean))
        if(shots.length)Promise.all(shots).then(()=>finish(r))
        else finish(r)
      }
    }
  }
  function word(n,text){
    if(!needsWords(n))return
    const set=spoken.get(n)||new Set()
    for(const v of text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)||[])if(set.size<80)set.add(v)
    spoken.set(n,set)
  }
  const needsWords=n=>pending.some(q=>q.condition?.n===n&&q.condition.word)
  function review(n){
    const r=results.get(n)
    if(r&&s.time-r.at<=60)return {what:r.what,frames:r.frames.map(f=>({...f})),rows:r.rows.slice()}
    if(r)results.delete(n)
    return null
  }
  function status(n){
    for(const r of rounds.values())if(r.people.has(n))return {what:r.what,clock:clockAt(s,r.due),ready:r.plans.size,people:r.people.size}
    return null
  }
  const holds=id=>pending.some(q=>q.id===id)
  const controller={holds,before,after,word,needsWords,propose,accept,schedule,review,status,reset}
  active.set(s,controller)
  if(pending.length)running.set(s,controller)
  return controller
}

export function beforeTogether(s,dt){
  const t=running.get(s)
  if(t)atEndOfClockTick(s,dt,()=>t.before(dt))
}
export function afterTogether(s,act){
  const t=running.get(s)
  if(t)t.after(n=>{const p=s.people[n];if(p?.queue.length&&!p.action&&!p.lower)act(s,n,p,0)})
}
export const togetherWord=(s,n,word)=>running.get(s)?.word(n,word)
export const watchesWords=(s,n)=>running.get(s)?.needsWords(n)
// Whether a step that was set for later is still to come.
export const stillScheduled=(s,id)=>!!active.get(s)?.holds(id)
export function scheduleStep(s,n,row,options){
  const spec=timedStep(row)
  if(!spec)return undefined
  const t=active.get(s)
  return t?t.schedule(n,spec.step,spec.timing,options):'The timing service is unavailable.'
}
