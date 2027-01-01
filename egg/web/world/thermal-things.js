import {surroundingHeat} from '../senses.js'
import {create} from './heat.js'
import {materialSI} from './materials-si.js'

// Heat bodies for loose things, so a hand feels their real temperature. A body has the id of its thing.
// Dish numbers. Mass: the 300 g that senses.js already names for food. Specific heat: Siebel's
// equation for food above freezing, 837 + 3349 x water share, with an estimated 85 % water.
// Serving temperature and time constant are game estimates: in the 21.5 °C room a dish leaves the
// "hot" band after about 150 s, when the older food.hot timer also ends.
export const DISH=Object.freeze({massKg:.3,specificHeatJkgK:3680,tempC:65,coolingS:175})
export const BODY_LIMIT=16
// The solver has one air conductance for all bodies, so C / AIR_WK is each body's time constant.
const AIR_WK=DISH.massKg*DISH.specificHeatJkgK/DISH.coolingS

const checked=make=>{
  try{return make()}
  catch(e){if(e instanceof TypeError||e instanceof RangeError)return null;throw e}
}
function without(state,gone){
  state.bodies=state.bodies.filter(b=>!gone.has(b.id))
  state.links=state.links.filter(l=>!gone.has(l.a)&&!gone.has(l.b))
  state.sources=state.sources.filter(q=>!gone.has(q.id))
}

// False means no body: damaged state, bad numbers, or a network that somebody else keeps insulated.
export function heatThing(s,id,{tempC,massKg,material}){
  const next=checked(()=>{
    const state=create(s.thermal??{})
    if(!state.bodies.length)state.ambient={tempC,conductanceWK:AIR_WK}
    else if(!(state.ambient?.conductanceWK>0))return null
    without(state,new Set([id]))
    const specificHeat=material?materialSI(material).specificHeatJkgK:DISH.specificHeatJkgK
    state.bodies.push({id,heatCapacityJK:massKg*specificHeat,tempC})
    // Only dishes give way at the cap, the oldest first.
    const food=new Set((s.things||[]).filter(t=>t.food).map(t=>t.id)),dishes=state.bodies.filter(b=>food.has(b.id))
    without(state,new Set(dishes.slice(0,Math.max(0,dishes.length-BODY_LIMIT)).map(b=>b.id)))
    return create(state)
  })
  if(next)s.thermal=next
  return !!next
}
export const heatDish=(s,id)=>heatThing(s,id,DISH)

// The air around a thing, by the same rule as the residents' own warmth: where its holder
// stands, otherwise where it lies. Undefined for a body that is no thing in the world.
export const placeAir=s=>id=>{
  const t=s.things?.find(t=>t.id===id);if(!t)return
  const holder=Object.values(s.people).find(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(id))
  return surroundingHeat(s,holder||(t.big?t:s.items?.[id]||t))
}

// Things vanish in many ways (eaten, deleted, trimmed, reset), so look once per tick what is left.
export function sweepHeat(s){
  const bodies=s.thermal?.bodies
  if(!Array.isArray(bodies)||!bodies.length)return
  const gone=new Set(bodies.map(b=>b?.id).filter(id=>/^t\d+$/.test(id)&&!s.things?.some(t=>t.id===id)))
  if(!gone.size)return
  const next=checked(()=>create(s.thermal))
  if(!next)return
  without(next,gone)
  if(next.bodies.length)s.thermal=next
  else delete s.thermal
}
