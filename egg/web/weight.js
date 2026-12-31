import {kindOf,mass as itemMass} from './item-spec.js'
import {lookup} from './material-data.js'
import {isMachine,partSpec} from './circuits.js'
import {thingSize} from './things.js'
import {msg} from './lang.js'

export const gravity=9.81
export const materialDensity=Object.freeze({
  aluminum:2700, aluminium:2700, brass:8500, bronze:8800, clay:1900, cloth:350,
  concrete:2400, copper:8960, foam:35, glass:2500, iron:7870, paper:800,
  plastic:950, rubber:1100, steel:7850, stone:2600, water:1000, wood:650
})
export const materialRestitution=Object.freeze({
  aluminum:.18, aluminium:.18, brass:.12, bronze:.12, clay:.08, cloth:.12,
  concrete:.08, copper:.12, foam:.62, glass:.08, iron:.12, paper:.08,
  plastic:.34, rubber:.78, steel:.12, stone:.05, water:.08, wood:.22
})
export const furnitureMassKg=Object.freeze({
  bench:20, board:25, chest:16, computer:8, door:35, fabricator:75,
  garden:18, game:10, kitchen:42, lamp:5, piano:240, rug:4, table:24,
  telescope:12, tray:2, wall:450, wardrobe:65
})

const MAX_MASS_KG=1e9
const positive=x=>Number.isFinite(x)&&x>0?Math.min(x,MAX_MASS_KG):0
const rounded=x=>Math.round(x*100)/100
const lookSize=(s,n)=>positive(s.people?.[n]?.size||s.cast?.[n]?.look?.size)||1
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined
const volumeOf=d=>Array.isArray(d)&&d.length===3?d.reduce((a,b)=>a*positive(b),1):
  d&&typeof d==='object'?positive(d.x)*positive(d.y)*positive(d.z):0
const assemblyMasses=new WeakMap()

function shapeFraction(shape){
  if(shape==='ball'||shape==='sphere'||shape==='ellipsoid')return Math.PI/6
  if(shape==='cone')return Math.PI/12
  if(shape==='cylinder'||shape==='tube'||shape==='wheel')return Math.PI/4
  return 1
}

export function materialMassKg(material,volumeM3,s){
  const volume=positive(volumeM3)
  if(!material||!volume)return 0
  const density=own(materialDensity,String(material).toLowerCase())??lookup(material,s)?.density
  return density?Math.min(MAX_MASS_KG,density*volume):0
}

export const materialBounce=material=>own(materialRestitution,String(material||'').toLowerCase())??null

function explicitMass(item,s){
  if(!item||typeof item!=='object')return 0
  const explicit=positive(item.massKg)||positive(item.kg)||positive(item.mass)
  if(explicit)return explicit
  const material=item.material??item.mat
  if(!material)return 0
  const volume=positive(item.volumeM3)||positive(item.volume)||
    (volumeOf(item.size)||volumeOf(item.dimensions)||8*volumeOf(item.half))*shapeFraction(item.shape)
  return materialMassKg(material,volume,s)
}

export function massKg(id,item,s){
  const explicit=explicitMass(item,s)
  if(explicit)return explicit
  if(s&&kindOf(id)==='thing'){
    const t=s.things?.find(row=>row.id===id)
    const kg=t&&(explicitMass(t,s)||cachedAssemblyMass(t,s))
    if(kg)return kg
  }
  const known=positive(own(furnitureMassKg,id)??own(furnitureMassKg,kindOf(id))??itemMass[id])
  if(known)return known
  return .3
}

function assemblyMass(t,s){
  if(!t.parts?.length)return 0
  const built=Math.min(t.parts.length,t.done??t.parts.length)
  if(isMachine(t)){
    let kg=0
    for(let i=0;i<built;i++)try{kg+=partSpec(t.parts[i]).kg}catch{}
    return positive(kg)
  }
  const scale=thingSize(t)/10
  let kg=0
  for(let i=0;i<built;i++){
    const p=t.parts[i],volume=volumeOf(p?.size)*scale**3*shapeFraction(p?.shape)
    kg+=positive(p?.massKg)||materialMassKg(p?.material??t.material??'plastic',volume,s)
  }
  return positive(kg)
}

function cachedAssemblyMass(t,s){
  const old=assemblyMasses.get(t)
  if(old?.s===s&&old.rev===s.thingRev&&old.materialRev===s.materialRev&&old.done===t.done&&old.parts===t.parts)
    return old.kg
  const kg=assemblyMass(t,s)
  assemblyMasses.set(t,{s,rev:s.thingRev,materialRev:s.materialRev,done:t.done,parts:t.parts,kg})
  return kg
}

// A made object's pose and its material recipe live in separate records.
export const massFor=(s,id)=>massKg(id,s.items?.[id],s)

export function bodyMassKg(s,n){
  return Math.min(MAX_MASS_KG,70*lookSize(s,n)**3)
}

export function carryLimitKg(s,n){
  const base=n==='Leo'?38:n==='Nia'?27:38
  const scale=lookSize(s,n)
  return Math.min(MAX_MASS_KG,base*scale**3)
}

export const handLimitKg=(s,n)=>carryLimitKg(s,n)/2
const residentLoads=new WeakMap()
export function residentLoad(p,kg){
  if(kg>0)residentLoads.set(p,kg)
  else residentLoads.delete(p)
}

export const teamHandLimitKg=(s,names)=>[...new Set(Array.isArray(names)?names:[])].reduce((sum,n)=>
  sum+(s.people?.[n]?handLimitKg(s,n):0),0)

export function sharedLiftMembers(s,id){
  const row=s.items?.[id]?.carriers??s.sharedLifts?.[id]
  return Array.isArray(row)?row:row?.members||[]
}

export function carriedLoads(s,n,out={}){
  const p=s.people?.[n]
  const rightId=p?.held,leftId=p?.heldLeft,brace=!!rightId&&p.brace==='left'&&!leftId
  const share=brace?carryShareKg(s,n,rightId)/2:0
  const body=(residentLoads.get(p)||0)/2
  out.right=body+(brace?share:rightId?carryShareKg(s,n,rightId):0)
  out.left=body+(brace?share:leftId?carryShareKg(s,n,leftId):0)
  out.total=out.right+out.left
  return out
}

export function carryShareKg(s,n,id){
  const team=s.items?.[id]?.carriers,kg=massFor(s,id)
  if(!Array.isArray(team)||team.length!==2||!team.includes(n))return kg
  const [a,b]=team
  const p=s.people?.[a],q=s.people?.[b]
  if(a===b||!p||!q||p.held!==id&&p.heldLeft!==id||q.held!==id&&q.heldLeft!==id)return kg
  return kg*carryLimitKg(s,n)/(carryLimitKg(s,a)+carryLimitKg(s,b))
}

export function carryLoadKg(s,n){
  const p=s.people?.[n],id=p?.held,left=p?.heldLeft
  return (residentLoads.get(p)||0)+(id?carryShareKg(s,n,id):0)+(left?carryShareKg(s,n,left):0)+
    (p?.belt?massFor(s,p.belt):0)+(p?.pocket?massFor(s,p.pocket):0)
}
export const heavyLoad=(s,n,added=0)=>carryLoadKg(s,n)+added>handLimitKg(s,n)
export const heavyCarryOff=(s,n,added=0)=>s.settings?.powers?.carry===false&&heavyLoad(s,n,added)
const loadFacts=(s,id,kg)=>({item:s.things?.find(t=>t.id===id)?.name||id,mass:rounded(kg)})
export const heavyCarryReason=(s,id,kg)=>String(msg('Cannot carry {item}: the load is {mass} kg, and Heavy carrying is turned off in the host settings.',loadFacts(s,id,kg)))
export const heavySetDownReason=(s,id,kg)=>String(msg('Set down {item}: the load is {mass} kg, and Heavy carrying is turned off in the host settings.',loadFacts(s,id,kg)))
export const carryPace=(s,n)=>heavyLoad(s,n)?.65:1
export const teamCarryLimitKg=(s,names)=>[...new Set(Array.isArray(names)?names:[])].reduce((sum,n)=>
  sum+(s.people?.[n]?carryLimitKg(s,n):0),0)

export function teamLiftFacts(s,names,id){
  const load=massFor(s,id),limit=teamCarryLimitKg(s,names),gap=Math.max(0,load-limit)
  if(names.some(n=>heavyCarryOff(s,n,limit?load*carryLimitKg(s,n)/limit:0)))
    return {loadKg:load,limitKg:limit,missingKg:gap,canLift:false,disabled:true,text:heavyCarryReason(s,id,load)}
  return {loadKg:load,limitKg:limit,missingKg:gap,canLift:gap<1e-9,
    text:gap<1e-9?`Team load ${rounded(load)} kg is within the ${rounded(limit)} kg combined limit.`:
      `Team load ${rounded(load)} kg exceeds the ${rounded(limit)} kg combined limit by ${rounded(gap)} kg.`}
}

export function teamHandLiftFacts(s,names,id){
  const load=massFor(s,id),limit=teamHandLimitKg(s,names),gap=Math.max(0,load-limit)
  if(names.some(n=>heavyCarryOff(s,n,limit?load*handLimitKg(s,n)/limit:0)))
    return {loadKg:load,limitKg:limit,missingKg:gap,canLift:false,disabled:true,text:heavyCarryReason(s,id,load)}
  return {loadKg:load,limitKg:limit,missingKg:gap,canLift:gap<1e-9,
    text:gap<1e-9?`Team load ${rounded(load)} kg is within the ${rounded(limit)} kg combined one-hand limit.`:
      `Team load ${rounded(load)} kg exceeds the ${rounded(limit)} kg combined one-hand limit by ${rounded(gap)} kg.`}
}

export function liftFacts(s,n,id,{both=false}={}){
  const load=massFor(s,id),limit=both?carryLimitKg(s,n):handLimitKg(s,n)
  const gap=Math.max(0,load-limit)
  const p=s.people?.[n]
  const added=[p?.held,p?.heldLeft,p?.belt,p?.pocket].includes(id)?0:load
  if(heavyCarryOff(s,n,added))return {loadKg:load,limitKg:limit,missingKg:gap,canLift:false,disabled:true,text:heavyCarryReason(s,id,carryLoadKg(s,n)+added)}
  return {loadKg:load,limitKg:limit,missingKg:gap,canLift:gap<1e-9,
    text:gap<1e-9?`Load ${rounded(load)} kg is within the ${rounded(limit)} kg ${both?'two-hand':'one-hand'} limit.`:
      `Load ${rounded(load)} kg exceeds the ${rounded(limit)} kg ${both?'two-hand':'one-hand'} limit by ${rounded(gap)} kg.`}
}

export function fallEnergyJ(kg,heightM){
  return positive(kg)*gravity*positive(heightM)
}

export function impactEnergyJ(kg,speedMps){
  return .5*positive(kg)*positive(speedMps)**2
}

export function throwFlight(speedMps,heightM,verticalMps=2.9){
  const speed=positive(speedMps),height=positive(heightM),vertical=Number.isFinite(verticalMps)?verticalMps:0
  const seconds=(vertical+Math.sqrt(vertical**2+2*gravity*height))/gravity
  return {seconds,rangeM:speed*seconds}
}
