// A resident's body beyond what the game already keeps: water, sleep pressure, and how warm the
// air feels to somebody of this clothing, wetness and work. Pure: plain numbers in, changes and
// readings out. Nothing here decides, orders or words an action.
//
// Other owners, read only: senses.js has food, wet, warm; powers.js energy and focus; touch.js
// limb fatigue; complexion.js the sweat one sees; thermal-things.js every warm object. So there is
// no temperature in this state: comfort is worked out anew from the air each time.
// State, for s.worldSim.physiology: {version:1,people:{[name]:{waterDeficitL,sleepPressure}}}.
//
// NOT beside the present food rule. bodyStep already drains sense.food: foodDelta must replace
// that drain, never join it.

// Seconds, the intended pace. Every change below is exact for constant inputs, so a longer step
// gives the same result as many short ones and needs no splitting.
export const dtMax=1
const DT_LIMIT=86400,MAX_PEOPLE=16

// 1 met in W/m2 and 1 clo in m2K/W by definition. Skin area of the standard person of ISO 7730
// (from memory). Body mass of an unscaled resident, as in weight.js.
const MET_WM2=58.15,CLO_M2KW=.155,SKIN_M2=1.8,BODY_KG=70
// Activity in met, ASHRAE 55: asleep .7, reclining .8, seated 1, standing 1.2, heavy machine work 4.
// Walking .9, 1.2 and 1.8 m/s is 2, 2.6 and 3.8 met, which is exactly 2 v + .2; running above that
// speed is an extrapolation. BUSY is fitted to bodyStep, which drains food .011/.006 times as fast.
const ASLEEP=.7,RECLINING=.8,SEATED=1,STANDING=1.2,BUSY=2.2,HEAVY=4,MET_MAX=12
// Food points per met and second: bodyStep's .006 a second for somebody who stands idle.
const FOOD_PER_MET_S=.006/STANDING
// Trousers and shirt, ASHRAE 55 (from memory). The residents' real clothes are not read yet.
const CLO=.6
// Game estimate: share of their insulation that soaked clothes lose.
const WET_CLO_LOSS=.5
// Lewis relation between evaporation and convection, K/kPa. Latent heat of water at skin
// temperature, J/kg. Both from memory.
const LEWIS=16.5,LATENT_JKG=2.426e6
// Litres. Urine of a resting day and the most a body sweats in an hour: estimates. With skin and
// breath a resting day comes to about 2.6 L; a sedentary man measured 2.2 to 3.2 L (NBK231133).
const URINE_L_DAY=1.4,SWEAT_MAX_LH=1
// Share of body mass: thirst is felt from 1 to 2 percent (PMC4212586). Where it is complete, and
// where the count stops, are game estimates. Nobody dies of it here.
const THIRST_FROM=.01,THIRST_FULL=.05,DEFICIT_MAX_L=.1*BODY_KG
// Two process model of sleep: rise and decay times in hours and circadian amplitude after Daan,
// Beersma and Borbely 1984, as given in PMC4780325. Most alert at 17 h: from memory.
const WAKE_H=18.18,SLEEP_H=4.2,CIRCADIAN=.12,ALERT_HOUR=17
// Game estimates: extra rise per met above standing, the start for somebody without a history,
// and the limits of the words.
const WORK_RISE=.05,START_PRESSURE=.3,SLEEPY=.6,VERY_SLEEPY=.75

// Litres in what the residents can already take: 180 g apple and 240 g orange of senses.js, about
// 86 percent water (from memory, the orange without peel); the 300 g dish of thermal-things.js,
// 85 percent; a glass at the fountain.
export const waterInL=Object.freeze({apple:.155,orange:.155,dish:.255,glass:.25})

const within=(n,min,max,name)=>{
  if(!Number.isFinite(n)||n<min||n>max)throw RangeError('Invalid '+name)
  return n
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))

// Activity from the plain facts of a body. effort is 0 to 1. A load costs its share of body mass.
export function activityMet({asleep=false,reclining=false,seated=false,busy=false,speedMps=0,loadKg=0,effort=0}){
  within(speedMps,0,Infinity,'speedMps');within(loadKg,0,Infinity,'loadKg');within(effort,0,1,'effort')
  if(asleep)return ASLEEP
  // Work in a chair is desk work.
  if(reclining||seated)return busy?STANDING:reclining?RECLINING:SEATED
  const work=busy?BUSY+(HEAVY-BUSY)*effort:STANDING
  return Math.min(MET_MAX,Math.max(work,speedMps?2*speedMps+.2:0)*(1+loadKg/BODY_KG))
}

// Saturated vapour pressure in Pa, as in ISO 7730.
const vapourPa=tempC=>1000*Math.exp(16.6536-4030.183/(tempC+235))

// Predicted mean vote of ISO 7730 with the equations of pythermalcomfort (MIT), for air and
// surroundings of one temperature. airC already holds sun, roof and fire (senses.js
// surroundingHeat). Added here: wet clothes insulate less and dry at the cost of body heat.
// The standard covers -2 to 2, still air and 10 to 30 C; beyond that the vote is a game reading.
// The outer words begin where the standard says cold and hot.
// balanceWm2 is the heat left over (+) or missing (-) for comfort, without the limit of the vote.
export function comfort({airC,windMps,humidity,met,wet,clo=CLO}){
  within(airC,-90,100,'airC');within(windMps,0,100,'windMps');within(humidity,0,1.01,'humidity')
  within(met,ASLEEP,MET_MAX,'met');within(wet,0,1,'wet');within(clo,0,4,'clo')
  const m=met*MET_WM2,pa=Math.min(1,humidity)*vapourPa(airC),icl=CLO_M2KW*clo*(1-WET_CLO_LOSS*wet)
  const area=icl<=.078?1+1.29*icl:1.05+.645*icl,airK=airC+273
  const convection=t=>Math.max(2.38*Math.abs(t-airC)**.25,12.1*Math.sqrt(windMps))
  const dry=t=>area*(3.96e-8*((t+273)**4-airK**4)+convection(t)*(t-airC))
  // The surface of the clothes is where as much heat arrives through them as leaves for the air.
  const skinC=35.7-.028*m
  let low=Math.min(skinC,airC),high=Math.max(skinC,airC)
  for(let i=0;i<50;i++){
    const t=(low+high)/2
    if(skinC-icl*dry(t)>t)low=t
    else high=t
  }
  const surfaceC=(low+high)/2
  const seep=Math.max(0,3.05e-3*(5733-6.99*m-pa)),breath=Math.max(0,1.7e-5*m*(5867-pa))
  // Water on the clothes counts as being at air temperature, the least it can evaporate.
  const drying=wet*LEWIS*convection(surfaceC)*(vapourPa(airC)-pa)/1000
  const spare=m-seep-breath-.0014*m*(34-airC)-dry(surfaceC)-drying
  const balanceWm2=spare-.42*Math.max(0,m-MET_WM2)
  const pmv=clamp((.303*Math.exp(-.036*m)+.028)*balanceWm2,-3,3)
  const litres=w=>w*SKIN_M2*3600/LATENT_JKG
  return {pmv,balanceWm2,
    felt:pmv<-2.5?'shivering':pmv<-1?'chilly':pmv<=1?'comfortable':pmv<=2.5?'warm':'overheating',
    sweatLh:clamp(litres(spare),0,SWEAT_MAX_LH),seepLh:litres(seep+breath)}
}

const thirstOf=waterDeficitL=>clamp((waterDeficitL/BODY_KG-THIRST_FROM)/(THIRST_FULL-THIRST_FROM),0,1)

const sleepinessOf=(sleepPressure,hour)=>clamp(sleepPressure-CIRCADIAN*Math.cos(2*Math.PI*(hour-ALERT_HOUR)/24),0,1)
const sleepFelt=sleepiness=>sleepiness<SLEEPY?'awake':sleepiness<VERY_SLEEPY?'sleepy':'very sleepy'

function checkName(name){
  if(typeof name!=='string'||!name||name==='__proto__')throw RangeError('Invalid name')
  return name
}
function checkState(state){
  if(state.version!==1||!state.people||typeof state.people!=='object')throw RangeError('Invalid physiology state')
  const people={}
  for(const [name,q] of Object.entries(state.people))people[checkName(name)]={
    waterDeficitL:within(q?.waterDeficitL,0,DEFICIT_MAX_L,'waterDeficitL'),
    sleepPressure:within(q?.sleepPressure,0,1,'sleepPressure')}
  return {version:1,people}
}
// A fresh state, or a checked copy of a saved one.
export const create=(config={})=>checkState({version:config.version??1,people:config.people===undefined?{}:config.people})

// view.people: [{name,asleep,met,airC,windMps,humidity,wet,clo,food,energy,hour,clockRate,drunkL}].
// food and energy are the existing 0 to 100 values, hour the world clock at the end of the step,
// clockRate its seconds per simulated second (1 on the real clock, 0 when it stands). Water and
// food run with the simulation, as eating does; sleep runs with the world's days and nights.
// drunkL is what was drunk since the last call. Whoever is missing, being away, stays as they were.
// A state of a newer version comes back untouched, without changes.
export function step(state,view,dt){
  state??=create()
  if(state.version!==1)return {state,changes:[]}
  const next=checkState(state),changes=[],seen=new Set()
  within(dt,0,DT_LIMIT,'dt')
  if(view.people.length>MAX_PEOPLE)throw RangeError('Too many people')
  for(const p of view.people){
    const {name,asleep,met,food,energy=100,hour,clockRate=1,drunkL=0}=p
    if(seen.has(checkName(name)))throw RangeError('Person given twice')
    seen.add(name)
    if(typeof asleep!=='boolean')throw RangeError('Invalid asleep')
    within(food,0,100,'food');within(energy,0,100,'energy');within(hour,0,24,'hour')
    within(clockRate,0,86400,'clockRate');within(drunkL,0,10,'drunkL')
    const {pmv,balanceWm2,felt,sweatLh,seepLh}=comfort(p)
    const q=Object.hasOwn(next.people,name)?next.people[name]:{waterDeficitL:0,sleepPressure:START_PRESSURE}
    const waterDeficitL=Math.min(DEFICIT_MAX_L,Math.max(0,q.waterDeficitL-drunkL)+(sweatLh+seepLh+URINE_L_DAY/24)*dt/3600)
    const hours=dt*clockRate/3600
    const sleepPressure=clamp(asleep?q.sleepPressure*Math.exp(-hours/SLEEP_H):
      q.sleepPressure-(1-q.sleepPressure)*Math.expm1(-hours/WAKE_H*(1+WORK_RISE*Math.max(0,met-STANDING))),0,1)
    const sleepiness=sleepinessOf(sleepPressure,hour)
    next.people[name]={waterDeficitL,sleepPressure}
    changes.push({name,
      foodDelta:0-Math.min(food,FOOD_PER_MET_S*met*dt),burnedKJ:met*MET_WM2*SKIN_M2*dt/1000,
      waterDeltaL:waterDeficitL-q.waterDeficitL,thirst:thirstOf(waterDeficitL),sweatLh,
      pmv,balanceWm2,felt,
      sleepiness,sleepFelt:sleepFelt(sleepiness),
      fatigue:1-(1-sleepiness)*energy/100})
  }
  return {state:next,changes}
}

export function read(state,name,hour){
  if(state?.version!==1||!state.people||!Object.hasOwn(state.people,name))return undefined
  const {waterDeficitL,sleepPressure}=state.people[name]||{}
  if(!Number.isFinite(waterDeficitL)||waterDeficitL<0||waterDeficitL>DEFICIT_MAX_L||
    !Number.isFinite(sleepPressure)||sleepPressure<0||sleepPressure>1)return undefined
  return {waterDeficitL,sleepPressure,thirst:thirstOf(waterDeficitL),
    ...(Number.isFinite(hour)&&hour>=0&&hour<=24?{sleepFelt:sleepFelt(sleepinessOf(sleepPressure,hour))}:{})}
}
