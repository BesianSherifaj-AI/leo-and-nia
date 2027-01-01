// Growth of a planted garden bed: the scarcest of light, water and warmth sets the rate
// (Liebig's law of the minimum). Pure: plain numbers in, changes out, nothing is written.
//
// NOT beside the present rule. activities.js lifeStep owns bed.grown and bed.water in
// s.garden, crops.js turns grown into stages. Applying these deltas while lifeStep still
// moves the same bed would grow and dry it twice: a hook must replace that rule, not join it.
// The side state, meant for s.worldSim.growth, holds stress only, never a copy of a bed.
//
// The caller gives each planted bed as {slot,seed,grown,water,lux,tempC,rainMmH}: lux from
// lux.js, tempC and rainMmH from air.js or the air of the room. water is the share of the
// soil water that plants can use. seed is not read yet, all plants share one profile.

// Seconds. The intended pace is one call every 5 s. Longer steps are split.
export const dtMax=5
const DT_LIMIT=86400,MAX_BEDS=64

// From activities.js, so that a well kept bed ripens as it does today: seconds from bare to
// ripe when wet, and seconds from full soil to dry soil.
const RIPEN_S=200,DRY_S=260
// Water use of a garden on a mild day, 4 mm a day: FAO-56 table 2 gives 2 to 7 at 20 C.
// It ties rain to the quick drying above, so both run on the same shortened garden time.
const WATER_USE_MMH=4/24
// Game estimate: seconds in which stress closes most of the way to its cause.
const STRESS_S=120

export const defaultProfile=Object.freeze({
  // Game estimates, fitted to the planter inside the Egg, where lux.js gives about 3000 lux
  // at a clear noon. Real vegetables want roughly ten times that (from memory).
  lightStartLux:200,lightFullLux:2500,
  // Share of usable water that can go before growth slows. FAO-56 table 22: carrot, potato
  // and pumpkin .35, tomato .40, onion .30, strawberry .20, sunflower .45, maize .55.
  depletion:.35,
  // Celsius. Rounded between cool and warm season crops, from memory, no source opened.
  tempMin:5,tempFull:15,tempHigh:30,tempMax:40
})

const within=(n,min,max,name)=>{
  if(!Number.isFinite(n)||n<min||n>max)throw RangeError('Invalid '+name)
  return n
}
const clamp=n=>Math.max(0,Math.min(1,n))
function checkProfile(profile){
  const p={...defaultProfile,...profile}
  within(p.lightStartLux,0,Infinity,'lightStartLux');within(p.depletion,0,.99,'depletion')
  for(const key of ['lightFullLux','tempMin','tempFull','tempHigh','tempMax'])within(p[key],-Infinity,Infinity,key)
  if(!(p.lightFullLux>p.lightStartLux&&p.tempMin<p.tempFull&&p.tempFull<=p.tempHigh&&p.tempHigh<p.tempMax))
    throw RangeError('Invalid growth profile')
  return p
}
function checkInputs({lux,water,tempC,rainMmH}){
  within(lux,0,Infinity,'lux');within(water,0,1,'water')
  within(tempC,-273.15,Infinity,'tempC');within(rainMmH,0,Infinity,'rainMmH')
}
const lightFactor=(lux,p)=>clamp((lux-p.lightStartLux)/(p.lightFullLux-p.lightStartLux))
const tempFactor=(tempC,p)=>clamp(Math.min((tempC-p.tempMin)/(p.tempFull-p.tempMin),(p.tempMax-tempC)/(p.tempMax-p.tempHigh)))
// Rain that covers the use feeds the roots at once. Soil follows the stress factor Ks of
// FAO-56, equation 84.
const rainFactor=rainMmH=>clamp(rainMmH/WATER_USE_MMH)
const soilFactor=(water,p)=>clamp(water/(1-p.depletion))

export function growthFactors({lux,water,tempC,rainMmH=0,profile}){
  checkInputs({lux,water,tempC,rainMmH})
  const p=checkProfile(profile)
  const light=lightFactor(lux,p),temp=tempFactor(tempC,p)
  const moisture=Math.max(soilFactor(water,p),rainFactor(rainMmH))
  return {light,moisture,temp,rate:Math.min(light,moisture,temp)}
}

// Mean of min(x,cap) while x runs evenly from a to b.
function meanBelow(a,b,cap){
  const low=Math.min(a,b),high=Math.max(a,b)
  if(high<=cap)return (a+b)/2
  return low>=cap?cap:cap-(cap-low)**2/(2*(high-low))
}
// Water and growth of one bed over dt, exact for constant light, warmth and rain.
function advance(bed,dt){
  const p=defaultProfile,slope=(bed.rainMmH/WATER_USE_MMH-1)/DRY_S
  const offered=bed.water+slope*dt,water=clamp(offered)
  const moving=offered===water?dt:Math.min(dt,(water-bed.water)/slope)
  const wet=rainFactor(bed.rainMmH),temp=tempFactor(bed.tempC,p)
  // Seconds of full growth under a given limit, first while the soil changes, then at rest.
  const share=1-p.depletion
  const fed=cap=>{
    if(cap<=wet)return cap*dt
    const below=limit=>meanBelow(bed.water/share,water/share,limit)*moving+Math.min(water/share,limit)*(dt-moving)
    return below(cap)-below(wet)+wet*dt
  }
  const cap=Math.min(lightFactor(bed.lux,p),temp)
  return {water,grown:Math.min(1,bed.grown+Math.max(0,fed(cap))/RIPEN_S),
    want:clamp(1-Math.min(temp,fed(1)/dt))}
}

const known=state=>state.version===1
function checkState(state){
  if(!state.beds||typeof state.beds!=='object')throw RangeError('Invalid growth state')
  const beds={}
  for(const [slot,bed] of Object.entries(state.beds))beds[checkSlot(Number(slot))]={stress:within(bed?.stress,0,1,'stress')}
  return {version:1,beds}
}
function checkSlot(slot){
  if(!Number.isSafeInteger(slot)||slot<0)throw RangeError('Invalid slot')
  return slot
}
// A fresh state, or a checked copy of a saved one.
export const create=(config={})=>checkState({beds:config.beds??{}})

// A state of a newer version comes back untouched, without deltas. Beds that are not in the
// view have been cleared, their stress goes with them. The soil of a ripe bed goes on drying,
// where lifeStep stops it: otherwise the water left would depend on the length of the step.
export function step(state,view,dt){
  state??=create()
  if(!known(state))return {state,deltas:[]}
  const old=checkState(state).beds,next=create(),deltas=[]
  within(dt,0,DT_LIMIT,'dt')
  if(view.beds.length>MAX_BEDS)throw RangeError('Too many beds')
  const count=Math.max(1,Math.ceil(dt/dtMax)),h=dt/count
  for(const {slot,grown,water,lux,tempC,rainMmH=0} of view.beds){
    if(Object.hasOwn(next.beds,checkSlot(slot)))throw RangeError('Bed given twice')
    checkInputs({lux,water,tempC,rainMmH});within(grown,0,1,'grown')
    const bed={grown,water,lux,tempC,rainMmH}
    let stress=old[slot]?.stress??0
    if(h)for(let i=0;i<count;i++){
      const r=advance(bed,h)
      bed.grown=r.grown;bed.water=r.water
      stress=clamp(stress+(r.want-stress)*-Math.expm1(-h/STRESS_S))
    }
    next.beds[slot]={stress}
    deltas.push({slot,grownDelta:bed.grown-grown,waterDelta:bed.water-water,stress})
  }
  return {state:next,deltas}
}

export function read(state,slot){
  if(!state||!known(state)||!Object.hasOwn(state.beds,slot))return undefined
  return {stress:state.beds[slot].stress}
}
