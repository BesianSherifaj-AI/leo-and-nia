import {zone} from './nav.js'
import {heavyLoad} from './weight.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const energyCosts={jump:1,highJump:3,flyTakeoff:3,teleport:8,run:.7,fly:2.2,carry:.4}
const focusCosts={thought:8,search:3,read:1}
const defaults={run:true,jump:true,highJump:true,fly:true,teleport:true,carry:true,thought:true,search:true,read:true}
const fieldFor=kind=>Object.hasOwn(focusCosts,kind)?'focus':'energy'
const moodOf=(s,n)=>s.minds?.[n]?.mood
const effectList=m=>m?.power?.foods||[]
const liveEffects=(s,n)=>effectList(s.minds?.[n]).filter(e=>Number.isFinite(e.until)&&e.until>s.time)
const foodRate=(s,n,field)=>1+liveEffects(s,n).reduce((sum,e)=>sum+(e[field]||0),0)
const posture=(s,n)=>{
  const p=s.people?.[n]
  return p?.asleep?4:p?.recline?2.5:p?.seated?1.5:1
}
export function recoveryRate(s,n,field='energy'){
  const p=s.people?.[n],rate=field==='focus'?.1:.25
  if(field==='focus')return rate*foodRate(s,n,'focus')*(p?.asleep?3:zone(p)==='out'?1.3:1)
  return rate*posture(s,n)*foodRate(s,n,'energy')
}
// What cold, heat and effort took back of the recovery in the last second. physiology-live.js notes
// it once a second. Not saved: it is measured again within a second.
const slowed=new WeakMap(),SLOWED_FOR=2.5
export const noteSlowed=(s,n,rate)=>void slowed.set(moodOf(s,n),{rate,at:s.time})
// The recovery that really arrives.
function realRate(s,n){
  const q=slowed.get(moodOf(s,n)),age=s.time-q?.at
  return recoveryRate(s,n)-(age>=0&&age<=SLOWED_FOR?q.rate:0)
}
export function upgradePowers(s){
  s.settings??={}
  s.settings.freeEnergy=!!s.settings.freeEnergy
  const saved=s.settings.powers&&typeof s.settings.powers==='object'?s.settings.powers:{},powers={...defaults}
  for(const key of Object.keys(defaults))if(typeof saved[key]==='boolean')powers[key]=saved[key]
  s.settings.powers=powers
  for(const [n,m] of Object.entries(s.minds||{})){
    m.mood??={}
    m.mood.energy=clamp(Number.isFinite(m.mood.energy)?m.mood.energy:82,0,100)
    m.mood.focus=clamp(Number.isFinite(m.mood.focus)?m.mood.focus:80,0,100)
    if(!m.power||typeof m.power!=='object'||Array.isArray(m.power))m.power={}
    m.power.foods=(Array.isArray(m.power.foods)?m.power.foods:[]).filter(e=>e&&typeof e.key==='string'&&Number.isFinite(e.until)&&Number.isFinite(e.energy??0)&&Number.isFinite(e.focus??0)&&e.until>s.time).slice(-3)
      .map(e=>({key:e.key.slice(0,60),label:String(e.label||e.key).slice(0,40),energy:clamp(e.energy||0,0,.4),focus:clamp(e.focus||0,0,.4),until:e.until}))
    m.power.activity??=''
    m.power.activityAt??=s.time||0
  }
  return s
}
// Deep thinking: one charge of body energy for a whole session. The host sets the numbers.
export function deepSettings(s){
  const g=s.settings||{},num=(v,d,a,b)=>Number.isFinite(v)?clamp(v,a,b):d
  return {cost:num(g.deepCost,70,0,100),cooldown:num(g.deepCooldown,600,0,7200),seconds:num(g.deepSeconds,300,30,600),on:g.powers?.thought!==false}
}
function disabled(s,kind){return s.settings?.powers?.[kind]===false}
function amountFor(kind,options){
  if(kind==='deep')return deepSettings({settings:options.settings}).cost
  if(kind==='thought')return 8+(options.picture&&options.picture!=='none'?2:0)
  if(kind==='teleport')return 8+.15*Math.max(0,Number(options.distance)||0)
  return focusCosts[kind]??energyCosts[kind]??0
}
function ready(s,n,kind){
  const key=kind==='flyTakeoff'?'fly':kind
  if(disabled(s,key))return {ok:false,disabled:true,kind,reason:key+' is turned off in host settings.'}
  if(!s.people?.[n])return {ok:false,disabled:true,kind,reason:'Resident is unavailable.'}
  if(!moodOf(s,n))return {ok:true,kind,unmetered:true}
  return null
}
export function spend(s,n,kind,options={}){
  const stopped=ready(s,n,kind)
  if(stopped)return stopped.unmetered?{...stopped,field:fieldFor(kind),cost:0,requested:amountFor(kind,options)}:stopped
  const field=fieldFor(kind),cost=amountFor(kind,kind==='deep'?{settings:s.settings}:options),mood=moodOf(s,n)
  if(field==='energy'&&s.settings?.freeEnergy)return {ok:true,cost:0,field,requested:cost}
  const have=clamp(Number(mood[field])||0,0,100),missing=Math.max(0,cost-have)
  if(missing>1e-9)return {ok:false,kind,field,cost,have,missing,seconds:missing/Math.max(.001,field==='energy'?realRate(s,n):recoveryRate(s,n,field))}
  mood[field]=clamp(have-cost,0,100)
  return {ok:true,kind,field,cost}
}
export function drain(s,n,kind,dt){
  const stopped=ready(s,n,kind)
  if(stopped)return {...stopped,spent:0,ratio:stopped.unmetered?1:0}
  const field=fieldFor(kind),rate=energyCosts[kind]||focusCosts[kind]||0,want=rate*Math.max(0,dt),mood=moodOf(s,n)
  if(field==='energy'&&s.settings?.freeEnergy)return {ok:true,kind,field,spent:0,ratio:1}
  const have=clamp(Number(mood[field])||0,0,100),spent=Math.min(have,want)
  mood[field]=clamp(have-spent,0,100)
  return {ok:spent+1e-9>=want,kind,field,spent,ratio:want?spent/want:1,missing:want-spent}
}
export function refund(s,n,amount,kind='thought'){
  const mood=moodOf(s,n)
  if(!mood)return 0
  const row=amount&&typeof amount==='object'?amount:null
  const field=row?.field||fieldFor(row?.kind||kind),value=Number(row?.amount??row?.cost??amount)
  if(!Number.isFinite(value)||value<=0)return 0
  const add=Math.min(value,100-(mood[field]||0));mood[field]=clamp((mood[field]||0)+add,0,100)
  return add
}
export function restoreFocus(s,n,source='activity',amount=1){
  const mood=moodOf(s,n)
  if(!mood||!['activity','outside','talk','animal','music','food','sleep'].includes(source))return 0
  const value=clamp(Number(amount)||0,0,10),add=Math.min(value,100-(mood.focus||0))
  mood.focus=clamp((mood.focus||0)+add,0,100)
  return add
}
const foodRows={
  apple:{key:'apple',label:'apple',energy:.30,seconds:600},banana:{key:'banana',label:'banana',energy:.40,seconds:360},
  bread:{key:'bread',label:'bread',energy:.20,seconds:900},orange:{key:'orange',label:'orange',energy:.20,seconds:600},
  strawberry:{key:'strawberry',label:'strawberry',energy:.25,seconds:600},water:{key:'water',label:'water',energy:.10,seconds:300},
  carrot:{key:'carrot',label:'carrot',energy:.15,seconds:480},potato:{key:'potato',label:'potato',energy:.18,seconds:600},
  tomato:{key:'tomato',label:'tomato',energy:.13,seconds:480},pumpkin:{key:'pumpkin',label:'pumpkin',energy:.16,seconds:600},
  corn:{key:'corn',label:'corn',energy:.16,seconds:480},onion:{key:'onion',label:'onion',energy:.12,seconds:420},
  egg:{key:'egg',label:'egg',energy:.22,seconds:600},grain:{key:'grain',label:'grain',energy:.12,seconds:480},seed:{key:'seed',label:'seed',energy:.12,seconds:480},crumb:{key:'crumb',label:'crumb',energy:.08,seconds:360},
  basil:{key:'basil',label:'basil',focus:.10,seconds:420},lavender:{key:'lavender',label:'lavender',focus:.10,seconds:420},
  sunflower:{key:'sunflower',label:'sunflower',energy:.12,seconds:480},tulip:{key:'tulip',label:'tulip',focus:.08,seconds:360},
  tea:{key:'tea',label:'tea',focus:.40,seconds:600},coffee:{key:'coffee',label:'coffee',focus:.40,seconds:600},
  soup:{key:'soup',label:'soup',energy:.25,seconds:720}
}
const seasonings=new Set(['salt','sugar','pepper'])
export function applyFood(s,n,food,dish=null){
  const m=s.minds?.[n],parts=Array.isArray(dish?.parts)?dish.parts.map(x=>String(x).toLowerCase()):[],id=String(food||'').toLowerCase()
  if(!m)return null
  if(['cookie','chocolate'].includes(id)||parts.some(x=>['cookie','chocolate'].includes(x))){
    const mood=m.mood,add=Math.min(12,100-(mood.energy||0));mood.energy=clamp((mood.energy||0)+add,0,100)
    restoreFocus(s,n,'food',1)
    return {label:id||'food',instant:add}
  }
  let row=foodRows[id]
  if(dish&&parts.length){
    const ingredients=parts.filter(x=>!seasonings.has(x))
    const special=parts.find(x=>foodRows[x]&&(x==='tea'||x==='coffee'||x==='bread'||x==='banana'))
    if(special)row=foodRows[special]
    else if(parts.includes('water')&&ingredients.length>1)row=foodRows.soup
    else row=ingredients.map(x=>foodRows[x]).filter(Boolean).sort((a,b)=>(b.energy||0)+(b.focus||0)-(a.energy||0)-(a.focus||0))[0]
  }
  row??={key:'meal:'+([...(parts.length?parts:[id])].sort().join('+')||'food'),label:'meal',energy:.12,seconds:480}
  restoreFocus(s,n,'food',row.focus?2:1)
  const mPower=m.power??={},effects=mPower.foods??=[],existing=effects.find(e=>e.key===row.key)
  const effect={key:row.key,label:row.label,energy:row.energy||0,focus:row.focus||0,until:s.time+row.seconds}
  if(existing)Object.assign(existing,effect)
  else{
    if(effects.length>=3)effects.sort((a,b)=>a.until-b.until).shift()
    effects.push(effect)
  }
  m.power=mPower;mPower.foods=effects
  return {label:row.label,energy:row.energy||0,focus:row.focus||0,until:effect.until,hot:!!(dish?.hot>s.time)}
}
export function stepPowers(s,dt){
  if(!Number.isFinite(dt)||dt<=0)return
  for(const [n,m] of Object.entries(s.minds||{})){
    const p=s.people?.[n],mood=m.mood
    if(!p||!mood)continue
    if(p.teleportEffect?.until<=s.time)delete p.teleportEffect
    m.power??={foods:[],activity:'',activityAt:s.time}
    const effects=m.power.foods??=[]
    if(effects.length) m.power.foods=effects.filter(e=>e.until>s.time).slice(-3)
    const energyRate=recoveryRate(s,n,'energy')
    mood.energy=clamp((mood.energy||0)+energyRate*dt,0,100)
    const activity=p.asleep?'sleep':m.doing?.kind||p.action?.op||p.queue?.[0]?.op||(p.seated?'sit':'idle')
    if(activity!==m.power.activity){m.power.activity=activity;m.power.activityAt=s.time;restoreFocus(s,n,'activity',1)}
    const activityAt=Number.isFinite(m.power.activityAt)?m.power.activityAt:s.time
    const minutes=Math.max(0,(s.time-activityAt-720)/60)
    if(minutes>0)mood.focus=clamp((mood.focus||0)-dt*(.5/60)*(1+Math.log1p(minutes/60)),0,100)
    const socialActivity=['music','perform','animal'].includes(activity)?1.5:1
    const focus=(p.asleep?3:zone(p)==='out'?1.3:1)*socialActivity*foodRate(s,n,'focus')*.1
    mood.focus=clamp((mood.focus||0)+focus*dt,0,100)
    if(heavyLoad(s,n))drain(s,n,'carry',dt)
  }
}
const clock=seconds=>{
  const value=Math.max(0,Math.ceil(seconds)),minutes=Math.floor(value/60)
  return minutes+':'+String(value%60).padStart(2,'0')
}
const activeText=(s,n,field)=>liveEffects(s,n).filter(e=>e[field]>0).map(e=>e.label+' '+clock(e.until-s.time)+' left').join(', ')
export function powerFacts(s,n){
  const m=moodOf(s,n)
  if(!m)return ''
  const energy='Energy '+Math.round(m.energy||0)+' (+'+realRate(s,n).toFixed(2)+'/s'+(activeText(s,n,'energy')?', '+activeText(s,n,'energy'):'')+')'
  const focus='Focus '+Math.round(m.focus||0)+(activeText(s,n,'focus')?' ('+activeText(s,n,'focus')+')':'')
  return energy+' · '+focus
}
export function refusal(result){
  if(!result||result.ok)return ''
  if(result.disabled)return result.reason||result.kind+' is turned off in host settings.'
  return result.field+' needs '+result.cost.toFixed(2)+' points; '+result.have.toFixed(2)+' available, '+result.missing.toFixed(2)+' short. Recovery takes about '+clock(result.seconds)+'.'
}
