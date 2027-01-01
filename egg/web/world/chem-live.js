// The pot on the kitchen fire as real heat and water: time to boil follows the water and the
// flame, steam leaves, food softens by its own temperature and burns once the pot is dry.
// Built for the cook case of open.js. open.js calls heatPot, taskcontext.js keeps a pot set aside.
//
// Who owns what. s.pot.body is a heat.js body, the pan with the dry part of the food, and its
// tempC is the only temperature stored. The water and the food share it, so the chemistry cell
// is built from tempC and waterKg for one step and then thrown away. The body lives in s.pot
// and not in s.thermal: engine.js drops s.pot on every interruption, but would leave a body
// behind in s.thermal, and there an unknown id meets the outdoor air.
// The flame is a bath that never changes, so it needs no heatCapacityJK (contract of chem.js).
// Steam leaves the open pot through vent, and nobody else takes water from it.
// senses.js cook() stays the owner of taste and of the words raw, done and burnt: it is only
// given the seconds on the older scale that match what really happened in the pot.
import {surroundingHeat} from '../senses.js'
import {solids} from '../places.js'
import {CP_IRON,CP_WATER,create,read,step,vent} from './chem.js'
import {create as network,read as bodyOf,step as cool} from './heat.js'
import {DISH} from './thermal-things.js'

const seasoning=new Set(['salt','sugar','pepper']) // too little mass to count
// One second of the cook's work is ten seconds of fire. ESTIMATE, a game pace: a dish in the
// hand also cools about ten times faster than a real one (thermal-things.js).
export const PACE=10
// Net of losses to the air, about 1 kW into a boiling pot, a 2 kW hob at half efficiency. ESTIMATE
export const HOB=Object.freeze({tempC:550,conductanceWK:2.2})
export const DRY_CONTACT=.6 // ESTIMATE: without added water the food touches less of the hot pan
export const START_C=20,PAN_KG=.7,WATER_KG=.25,FOOD_KG=.15 // ESTIMATES, a cup and one vegetable
export const FOOD_WATER=.85,CP_SOLID=837 // the share and the dry term of Siebel's equation behind DISH
export const BURN_C=160 // ESTIMATE, food without water browns fast and then chars
// Cooking dose -ln(1-cookAlpha) against the older x = seconds / need of senses.js, whose words
// change at .35, .75 and 1.7. ESTIMATES, chosen so that the taught recipes stay just right.
const marks=[[0,0],[.5,.35],[2.25,.75],[7.5,1.7],[12,2.5]]
const BURNT_X=3 // only a dry, hot pot is burnt, never one with water in it
const STEP_S=.1

const portions=parts=>parts.filter(k=>!seasoning.has(k))
const wet=parts=>parts.includes('water')
function start(parts){
  const all=portions(parts),food=all.filter(k=>k!=='water').length
  return {waterKg:(all.length-food)*WATER_KG+food*FOOD_KG*FOOD_WATER,cookAlpha:0,heated:0,
    body:{id:'pot',heatCapacityJK:PAN_KG*CP_IRON+food*FOOD_KG*(1-FOOD_WATER)*CP_SOLID,tempC:START_C}}
}
// Iron stands for everything dry, by heat capacity. It never rusts here.
const cellOf=({body,waterKg,cookAlpha})=>({id:'pot',waterKg,cookAlpha,ironKg:body.heatCapacityJK/CP_IRON,tempC:body.tempC})

// chem.js keeps steam in the cell for one step, as under a lid, so a long time is cut up.
function heat(from,seconds,hob){
  const k=hob.conductanceWK,count=Math.max(1,Math.ceil(seconds/STEP_S-1e-9)),dt=seconds/count*PACE
  const sum={heatJ:0,steamKg:0,steamJ:0}
  let pot=from
  for(let i=0;i<count;i++){
    const r=step(create({cells:[cellOf(pot)]}),{tempC:{pot:hob.tempC},conductanceWK:{pot:k}},dt)
    const open=vent(r.state.cells[0]),now=read({cells:[open.cell]},{id:'pot'})
    pot={waterKg:now.waterKg,cookAlpha:now.cookAlpha,body:{...from.body,tempC:now.tempC}}
    sum.heatJ+=r.heatJ.pot;sum.steamKg+=open.steamKg;sum.steamJ+=open.enthalpyJ
  }
  return {next:pot,...sum}
}
function olderSeconds({waterKg,cookAlpha,body},parts){
  const need=20+8*Math.max(1,portions(parts).length),dose=-Math.log1p(-cookAlpha) // need as in senses.js
  if(!waterKg&&body.tempC>=BURN_C)return BURNT_X*need
  const i=marks.findIndex(m=>dose<m[0])
  if(i<0)return marks.at(-1)[1]*need
  const [a,x]=marks[i-1],[b,y]=marks[i]
  return (x+(y-x)*(dose-a)/(b-a))*need
}

// Brings the pot to this many seconds of work, never past pot.seconds. Only the time since the
// last call is paid, so calling twice changes nothing. A pot of an older or a damaged save, or one
// that now holds other parts, has no usable heat and catches up from cold. Returns what moved in this call, and the seconds
// that senses.js cook() should be asked with.
export function heatPot(pot,elapsed,hob=HOB){
  const until=Math.max(0,Math.min(elapsed,pot.seconds))
  const flame=wet(pot.parts)?hob:{...hob,conductanceWK:hob.conductanceWK*DRY_CONTACT}
  const filled=pot.parts.join()
  let from=pot,moved
  try{
    if(pot.filled!==filled||!(Number.isFinite(pot.heated)&&pot.heated>=0))throw RangeError('This pot has no heat yet')
    moved=heat(pot,Math.max(0,until-pot.heated),flame)
  }catch(e){
    if(!(e instanceof TypeError||e instanceof RangeError))throw e
    from=start(pot.parts);moved=heat(from,until,flame)
  }
  const {next,...books}=moved
  Object.assign(pot,next,{filled,heated:Math.max(from.heated,until)})
  return {...books,tempC:next.body.tempC,seconds:olderSeconds(pot,pot.parts)}
}

// The heat of a pot that is taken off the stove while its food waits, to be saved with that work.
// Undefined for a pot that was never heated.
export function potAside(s,pot){
  const {body,waterKg,cookAlpha,heated,filled}=pot
  return body&&{body:{...body},waterKg,cookAlpha,heated,filled,at:s.time}
}
// Back on the stove. It cooled meanwhile toward the air of the kitchen, by the rule of every loose
// thing in thermal-things.js, water and all. One body in steady air is exact over any time, so
// the wait needs no tick. As taskcontext.js says, nothing softens while it waits.
export function potReturned(s,pot,aside){
  if(!aside)return
  try{
    const {at,...kept}=aside,{body,waterKg}=kept
    const air={tempC:surroundingHeat({...s,pot:null},solids.kitchen),conductanceWK:DISH.massKg*DISH.specificHeatJkgK/DISH.coolingS}
    const whole=network({bodies:[{...body,heatCapacityJK:body.heatCapacityJK+waterKg*CP_WATER}]})
    const {tempC}=bodyOf(cool(whole,{ambient:air},Math.max(0,s.time-at)).state,body.id)
    Object.assign(pot,kept,{body:{...body,tempC}})
  }catch(e){if(!(e instanceof TypeError||e instanceof RangeError))throw e}
}
