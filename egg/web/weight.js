import {kindOf,mass as itemMass} from './item-spec.js'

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

export function materialMassKg(material,volumeM3){
  const density=materialDensity[String(material||'').toLowerCase()]
  const volume=positive(volumeM3)
  return density&&volume?Math.min(MAX_MASS_KG,density*volume):0
}

export const materialBounce=material=>materialRestitution[String(material||'').toLowerCase()]??null

export function massKg(id,item){
  if(item&&typeof item==='object'){
    const explicit=positive(item.massKg??item.kg??item.mass)
    if(explicit)return explicit
    const material=item.material??item.mat
    const dimensions=item.size??item.dimensions
    const sizeVolume=Array.isArray(dimensions)&&dimensions.length===3?dimensions.reduce((a,b)=>a*positive(b),1):
      dimensions&&typeof dimensions==='object'?positive(dimensions.x)*positive(dimensions.y)*positive(dimensions.z):0
    const volume=positive(item.volumeM3??item.volume)||sizeVolume
    const byMaterial=materialMassKg(material,volume)
    if(byMaterial)return byMaterial
  }
  const known=positive(furnitureMassKg[id]??furnitureMassKg[kindOf(id)]??itemMass[id])
  if(known)return known
  return .3
}

export function bodyMassKg(s,n){
  return Math.min(MAX_MASS_KG,70*lookSize(s,n)**3)
}

export function carryLimitKg(s,n){
  const base=n==='Leo'?38:n==='Nia'?27:38
  const scale=lookSize(s,n)
  return Math.min(MAX_MASS_KG,base*scale**3)
}

export const handLimitKg=(s,n)=>carryLimitKg(s,n)/2

export const teamHandLimitKg=(s,names)=>[...new Set(Array.isArray(names)?names:[])].reduce((sum,n)=>
  sum+(s.people?.[n]?handLimitKg(s,n):0),0)

function item(s,id){
  const placed=s.items?.[id],thing=s.things?.find(t=>t.id===id)
  return thing&&placed?{...thing,...placed}:placed||thing||null
}

export function sharedLiftMembers(s,id){
  const row=s.sharedLifts?.[id]
  return Array.isArray(row)?row:row?.members||[]
}

export function carriedLoads(s,n){
  const p=s.people?.[n]
  if(!p)return {right:0,left:0,total:0}
  const rightId=p.held,leftId=p.heldLeft||(p.brace?p.held:null)
  const share=id=>sharedLiftMembers(s,id).includes(n)?Math.max(1,sharedLiftMembers(s,id).length):1
  const right=rightId?massKg(rightId,item(s,rightId))/(p.brace?2:share(rightId)):0
  const left=leftId?massKg(leftId,item(s,leftId))/(p.brace?2:share(leftId)):0
  return {right,left,total:right+left}
}

export const carryLoadKg=(s,n)=>carriedLoads(s,n).total
export const carryPace=(s,n)=>carryLoadKg(s,n)>carryLimitKg(s,n)/2?.65:1
export const teamCarryLimitKg=(s,names)=>[...new Set(Array.isArray(names)?names:[])].reduce((sum,n)=>
  sum+(s.people?.[n]?carryLimitKg(s,n):0),0)

export function teamLiftFacts(s,names,id){
  const load=massKg(id,item(s,id)),limit=teamCarryLimitKg(s,names),gap=Math.max(0,load-limit)
  return {loadKg:load,limitKg:limit,missingKg:gap,canLift:gap<1e-9,
    text:gap<1e-9?`Team load ${rounded(load)} kg is within the ${rounded(limit)} kg combined limit.`:
      `Team load ${rounded(load)} kg exceeds the ${rounded(limit)} kg combined limit by ${rounded(gap)} kg.`}
}

export function teamHandLiftFacts(s,names,id){
  const load=massKg(id,item(s,id)),limit=teamHandLimitKg(s,names),gap=Math.max(0,load-limit)
  return {loadKg:load,limitKg:limit,missingKg:gap,canLift:gap<1e-9,
    text:gap<1e-9?`Team load ${rounded(load)} kg is within the ${rounded(limit)} kg combined one-hand limit.`:
      `Team load ${rounded(load)} kg exceeds the ${rounded(limit)} kg combined one-hand limit by ${rounded(gap)} kg.`}
}

export function liftFacts(s,n,id,{both=false}={}){
  const load=massKg(id,item(s,id)),limit=both?carryLimitKg(s,n):handLimitKg(s,n)
  const gap=Math.max(0,load-limit)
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
  const speed=positive(speedMps),height=positive(heightM),vertical=positive(verticalMps)
  const seconds=(vertical+Math.sqrt(vertical**2+2*gravity*height))/gravity
  return {seconds,rangeM:speed*seconds}
}
