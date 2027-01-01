// Floating bodies and open tanks in SI units and litres. No saved state of its own: every
// function returns new plain data and is exact over dt in seconds, so no dtMax is needed.
//
// Existing owners stay in charge. fluid.js alone moves water through hoses, and a machine
// tank's litres live in d.litres[id]; pass that number in and write it back, never keep a
// second copy. mechanics.js applyLoads already pushes the kinds in `owners`, and vehicle.js
// sets a boat's height. Use buoyancy and drag only for bodies neither file moves. Their
// gravity is not ours either: add buoyancyN where a solver already pulls down, netN where none does.
// Tanks without hoses may live in s.worldSim={version:1,water:{tanks:{id:{litres,capacityLitres}}}}.
export const waterDensity=998,airDensity=1.225,gravityMps2=9.81
export const owners=Object.freeze({
  float:'mechanics.js applyLoads',keel:'mechanics.js applyLoads',wing:'mechanics.js applyLoads',
  parachute:'mechanics.js applyLoads',balloon:'mechanics.js applyLoads',boat:'vehicle.js'
})

const finite=(n,name)=>{
  if(!Number.isFinite(n))throw RangeError('Invalid '+name)
  return n
}
const within=(n,min,max,name)=>{
  if(finite(n,name)<min||n>max)throw RangeError('Invalid '+name)
  return n
}
const atLeast=(n,min,name)=>within(n,min,Infinity,name)
const positive=(n,name)=>{
  if(finite(n,name)<=0)throw RangeError('Invalid '+name)
  return n
}
function unowned(kind){
  if(Object.hasOwn(owners,kind??''))throw RangeError(kind+' is already moved by '+owners[kind])
}

// An upright body with the same cross-section at every height. depthM is how far its
// underside lies below the surface, negative above it. Forces in N, upward positive.
export function buoyancy({volumeM3,heightM,massKg,depthM,density,kind}){
  unowned(kind)
  atLeast(volumeM3,0,'volumeM3');positive(heightM,'heightM');atLeast(massKg,0,'massKg')
  finite(depthM,'depthM');atLeast(density,0,'density')
  const part=Math.max(0,Math.min(1,depthM/heightM))
  const buoyancyN=finite(density*volumeM3*gravityMps2*part,'buoyancyN')
  return {buoyancyN,netN:finite(buoyancyN-massKg*gravityMps2,'netN')}
}

function dragFactor({areaM2,density,cd,kind}){
  unowned(kind)
  return .5*atLeast(density,0,'density')*atLeast(cd,0,'cd')*atLeast(areaM2,0,'areaM2')
}
// Quadratic drag in N along the axis of speedMps, always against it.
export function drag(body){
  const v=finite(body.speedMps,'speedMps')
  return finite(-dragFactor(body)*v*Math.abs(v),'dragN')
}
// Drag alone over dt, solved exactly: the speed falls towards zero and never crosses it.
export function coast(body,dt){
  const v=finite(body.speedMps,'speedMps'),massKg=positive(body.massKg,'massKg')
  atLeast(dt,0,'dt')
  const rate=finite(dragFactor(body)*Math.abs(v)/massKg,'drag rate')
  const speedMps=v/(1+rate*dt)
  return {speedMps,impulseNs:finite(massKg*(speedMps-v),'impulseNs')}
}

// Saturation pressure over water, Magnus form of WMO-No. 8, valid from -45 to 60 C.
const saturationHPa=tempC=>6.112*Math.exp(17.62*tempC/(243.12+tempC))
// Aerodynamic term of Penman 1948 for open water, wind at 2 m. The water is taken to be as
// warm as the air. Sunshine and freezing are not modelled.
function evaporationMmH({tempC,humidity,windMps}){
  within(tempC,-45,60,'tempC');within(humidity,0,1,'humidity');atLeast(windMps,0,'windMps')
  return .26*(1+.54*windMps)*saturationHPa(tempC)*(1-humidity)/24
}

// Constant rates over dt. One millimetre on one square metre is one litre.
function fill({litres,capacityLitres},rainMmH,lossMmH,areaM2,dt){
  within(litres,0,atLeast(capacityLitres,0,'capacityLitres'),'litres')
  const litresPerMmH=atLeast(areaM2,0,'areaM2')*atLeast(dt,0,'dt')/3600
  const rainLitres=finite(atLeast(rainMmH,0,'rainMmH')*litresPerMmH,'rainLitres')
  const lossLitres=finite(lossMmH*litresPerMmH,'evaporatedLitres')
  const offered=finite(litres+rainLitres,'litres'),left=Math.max(0,offered-lossLitres)
  // A falling tank cannot overflow. A dry one evaporates only what it is given.
  const next=rainMmH<lossMmH?Math.min(litres,left):Math.min(capacityLitres,left)
  const evaporatedLitres=Math.min(lossLitres,offered)
  return {tank:{litres:next,capacityLitres},rainLitres,
    overflowLitres:Math.max(0,left-next),evaporatedLitres}
}
export function collect(openTank,rainMmH,areaM2,dt){
  const {tank,rainLitres,overflowLitres}=fill(openTank,rainMmH,0,areaM2,dt)
  return {tank,rainLitres,overflowLitres}
}
export function evaporate(openTank,air,areaM2,dt){
  const {tank,evaporatedLitres}=fill(openTank,0,evaporationMmH(air),areaM2,dt)
  return {tank,evaporatedLitres}
}
// Rain and evaporation together. view is what airAt returns plus areaM2 of open surface.
// rainLitres-overflowLitres-evaporatedLitres is the change of litres.
export function step(openTank,view,dt){
  return fill(openTank,view.rainMmH,evaporationMmH(view),view.areaM2,dt)
}
