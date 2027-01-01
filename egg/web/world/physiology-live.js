// The resident body of physiology.js in the running world. Called once per engine step, after
// bodyStep and stepPowers. It changes two needs that exist already, and only by what work and
// temperature add to them:
// - sense.food: bodyStep takes .006 a second, .011 for somebody busy. What the work and the cold
//   of this second cost beyond that is taken here, so a second is never charged twice and quiet
//   life keeps its rate.
// - mood.energy: cold, heat and hard effort take back up to half of what stepPowers gave. Running,
//   flying and heavy loads have their own price in powers.js, which stays the only one meanwhile.
//   Somebody who recovers always keeps recovering.
// What the host does with a body on the Stage costs the resident nothing: a second with any host
// control in it, Keep included, leaves energy alone, and movement by the host's hand is no work.
// Only the cold of the place still counts there, in food.
// sense.warm stays with bodyStep, and the temperature of a place with surroundingHeat. New state
// is water and sleep pressure alone, in s.worldSim.physiology: {version:1,people,at}. Both are
// read by the resident's own body sentence (physiology-words.js). No action is chosen or ended here.
import {surroundingHeat,roofed} from '../senses.js'
import {mendClock} from '../clock.js'
import {zone} from '../nav.js'
import {noteSlowed,recoveryRate} from '../powers.js'
import {heavyLoad} from '../weight.js'
import {byId} from '../garmentList.js'
import {liveAir} from './air.js'
import {activityMet,comfort,step,waterInL} from './physiology.js'
import {off} from './physiology-words.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),part=(v,[a,b])=>clamp((v-a)/(b-a),0,1)
// What bodyStep takes already, in food points a second. A test holds both against it.
const IDLE_FOOD=.006,BUSY_FOOD=.011
// Full drive of a stride is 1.65 m/s (stride.js). A run is about twice as fast.
const DRIVE_MPS=1.65,RUN_MPS=3.3
// Indoor air is still. The weather's wind blows ten metres up: at body height, between houses and
// trees, less than half of it is left, and under a roof less again. Game estimates.
const INDOOR_HUMIDITY=.5,OPEN_WIND=.4,ROOF_WIND=.15
// Game estimates: how hard these steps are, 0 to 1, between handling things and heavy work.
const HARD={climb:1,push:.7,jump:.7,kick:.7,dribble:.7,dance:.5,guard:.5,shoot:.4,throw:.4}
// Game estimates: cold beyond this many W/m2 makes a body shiver, which covers half of the rest
// with up to 1.5 met. Cold and heat tire from the first limit on and fully at the second, in W/m2
// missing or left over. With effort they take back at most half of the recovery.
const SHIVER_SHARE=.5,SHIVER_MAX=1.5,COLD=[25,175],HEAT=[15,75],ENERGY_SHARE=.5
const STANDING=1.2,MET_WM2=58.15,MAX_STEP=2,MAX_PEOPLE=16
// Insulation in clo by layer, rounded from the lists of ISO 9920 (from memory). Underwear and
// shoes are counted for everybody; with a shirt and trousers that makes the usual .6.
const CLO=.6,BASE_CLO=.15

function clothing(s,n){
  const ids=s.cast?.[n]?.look?.wear?.ids
  if(!Array.isArray(ids)||!ids.length)return CLO
  let clo=BASE_CLO
  for(const id of ids){
    const g=byId.get(id),slot=g?.kinds[0]
    clo+=slot==='top'?g.fabric==='knit'||g.cut==='hood'?.3:.2:slot==='bottom'?g.cut==='shorts'?.1:.25:
      slot==='full'?.3:slot==='outer'?.35:0
  }
  return clo
}
const busyBody=p=>!!p.action&&!['idle','rest'].includes(p.action.op)
function effortOf(s,n,p){
  const match=s.arena?.match,i=match?.players?.indexOf(n)??-1,fight=match?.fighters?.[i]?.effort
  return Math.max(Number.isFinite(fight)?clamp(fight,0,1):0,Object.hasOwn(HARD,p.action?.op)?HARD[p.action.op]:0)
}
// What was eaten and drunk since the last look, read from the results the body already keeps.
function drunk(m,since,now){
  let litres=0
  for(let i=(m.practice?.length||0)-1;i>=0&&m.practice[i].at>since;i--){
    const r=m.practice[i];if(!r.ok||r.at>now)continue
    if(r.op==='drink')litres+=waterInL.glass
    else if(r.op==='eat')litres+=Object.hasOwn(waterInL,r.food)?waterInL[r.food]:waterInL.dish
  }
  return Math.min(litres,10)
}

// Why physiology stands still in this world, or ''. Not saved: a world loaded anew tries again.
export const physiologyOff=s=>off.get(s)||''

// The Stage puts a resident's own action back before this step runs, so the mark on a host action
// is gone by then. The Stage itself says whom it holds and moves; kept until the second is settled.
const held=new WeakMap()
function watchStage(s,stage){
  if(!stage?.active?.())return
  const now=stage.public().people
  for(const n in now)if(now[n].override||now[n].pull){
    const q=now[n],seen=held.get(s)||held.set(s,{}).get(s)
    seen[n]={moved:!!(seen[n]?.moved||q.frozen||q.mirror||q.pull||q.move)}
  }
}

function advance(s,hosts){
  const sim=s.worldSim
  if(sim!=null&&(typeof sim!=='object'||Array.isArray(sim)))throw RangeError('Invalid worldSim')
  const saved=sim?.physiology
  // A newer version is left as it is.
  if(sim?.version>1||saved?.version>1)return
  if(saved!=null&&(saved.version!==1||saved.at!==undefined&&!Number.isFinite(saved.at)))throw RangeError('Invalid physiology state')
  // The clock of results has two decimals, and so has this one.
  const now=Math.round(s.time*100)/100,since=saved?.at
  const keep=state=>{(s.worldSim??={version:1}).physiology={version:1,people:state?.people??{},at:now}}
  // The first look, or a clock that was set back: only remember when.
  if(!(since<=now))return keep(saved)
  const dt=Math.min(MAX_STEP,now-since)
  if(!dt)return
  mendClock(s)
  const air=liveAir(s),people=[],facts=[]
  for(const [n,m] of Object.entries(s.minds||{})){
    const p=s.people?.[n],b=p?.sense
    if(!b||p.away||!m.mood||people.length>=MAX_PEOPLE)continue
    const host=hosts?.[n],moved=!!host?.moved,busy=busyBody(p),effort=moved?0:effortOf(s,n,p),indoors=zone(p)==='in'
    const carried=p.ride||p.air||p.flying,running=!!p.action?.run&&p.motor?.drive>.9
    const met=activityMet({asleep:!!p.asleep,reclining:!!p.recline,seated:!!(p.seated||p.ground||p.ride),busy,effort,
      speedMps:carried||moved?0:running?RUN_MPS:clamp(p.motor?.drive||0,0,1)*DRIVE_MPS,loadKg:moved?0:b.body?.loadKg||0})
    const place={airC:surroundingHeat(s,p),windMps:indoors?0:air.windMps*(roofed(s,p)?ROOF_WIND:OPEN_WIND),
      humidity:indoors?INDOOR_HUMIDITY:air.humidity,wet:b.wet,clo:clothing(s,n)}
    // Whoever sits or sleeps makes themselves comfortable, so rest alone never counts as cold.
    const felt=comfort({...place,met:Math.max(met,STANDING)}).balanceWm2
    const shiver=clamp((-felt-COLD[0])*SHIVER_SHARE/MET_WM2,0,SHIVER_MAX)
    const rate=s.sky.sync?1:clamp((s.sky.rate??1)*60,0,86400)
    people.push({name:n,asleep:!!p.asleep,met:Math.min(12,met+shiver),...place,food:b.food,energy:m.mood.energy,
      hour:s.sky.hour,clockRate:rate,drunkL:drunk(m,since,now)})
    const paid=!!host||running||p.flying||heavyLoad(s,n)
    // The heat of one's own work is part of that work. Only a hot place tires by itself.
    const hot=!paid&&felt>HEAT[0]?comfort({...place,met:STANDING}).balanceWm2:0
    const strain=paid?0:part(-felt,COLD)+part(hot,HEAT)+effort
    facts.push({n,b,mood:m.mood,charged:(busy?BUSY_FOOD:IDLE_FOOD)*dt,
      tired:s.settings?.freeEnergy?0:ENERGY_SHARE*Math.min(1,strain)*recoveryRate(s,n)*dt})
  }
  const {state,changes}=step(saved,{people},dt)
  if(facts.some(f=>!Number.isFinite(f.tired)))throw RangeError('Invalid recovery')
  // Nothing is written before everything has been worked out.
  changes.forEach((c,i)=>{
    const {n,b,mood,charged,tired}=facts[i],more=Math.max(0,-c.foodDelta-charged)
    if(more>1e-9)b.food=clamp(b.food-more,0,100)
    if(tired)mood.energy=clamp(mood.energy-tired,0,100)
    noteSlowed(s,n,tired/dt)
  })
  keep(state)
}

// bodyStep runs about once a second and then sets s.bodyAt to 0. Following it gives both the same
// second and the same action, without a second counter.
// stage is the one tick() was given, if any.
export function stepPhysiology(s,dt,stage){
  if(!(dt>0)||s.practiceRoom||off.has(s))return
  try{
    watchStage(s,stage)
    if(s.bodyAt!==0)return
    const hosts=held.get(s);held.delete(s)
    advance(s,hosts)
  }catch(e){off.set(s,String(e?.message||e))}
}
