import {surroundingHeat} from '../senses.js'
import {itemWidth,itemHeight,itemDepth} from '../item-spec.js'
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

// Loose imports carry their real mass and stock material. They share the existing
// thermal save format and local air rule. Do not infer a material from paint.
const looseScans=new WeakMap()
export function registerLooseHeat(s){
  const things=s.things
  if(!things?.length)return
  const previous=looseScans.get(s)
  if(previous?.things===things&&previous.count===things.length&&previous.rev===s.thingRev&&
      s.time>=previous.at&&s.time<previous.at+1)return
  looseScans.set(s,{things,count:things.length,rev:s.thingRev,at:s.time})
  if(s.thermal!=null&&!Array.isArray(s.thermal.bodies))return
  const existing=new Set((s.thermal?.bodies||[]).map(b=>b?.id))
  for(const t of things){
    if(existing.size>=BODY_LIMIT)return
    if(t.food||t.big||!t.material||!/^t\d+$/.test(t.id)||existing.has(t.id))continue
    const body=s.items?.[t.id],kg=body?.kg??t.kg
    if(!body||body.hidden||body.lost||!Number.isFinite(kg)||kg<=0)continue
    if(![body.x,body.y,body.z].every(Number.isFinite))continue
    if(heatThing(s,t.id,{material:t.material,massKg:kg,tempC:placeAir(s)(t.id)}))existing.add(t.id)
  }
}

// Runtime face contacts use the same axis-aligned half extents as loose-item physics.
// Never save them: the next step reads both bodies' current positions and owners.
export function contactLinks(s,thermal){
  if(!s.items||!s.things?.length||thermal.bodies.length<2||!thermal.ambient?.conductanceWK)return []
  const unavailable=new Set()
  for(const p of Object.values(s.people||{}))for(const id of [p.held,p.heldLeft,p.belt,p.pocket])unavailable.add(id)
  for(const a of s.wildlife?.list||[])unavailable.add(a.carrying)
  for(const l of thermal.links){unavailable.add(l.a);unavailable.add(l.b)}
  for(const source of thermal.sources)unavailable.add(source.id)
  const candidates=new Map()
  for(const {id,heatCapacityJK} of thermal.bodies){
    const b=s.items[id]
    if(!/^t\d+$/.test(id)||unavailable.has(id)||!b||b.hidden||b.lost||b.edgeTilt)continue
    candidates.set(id,{id,b,heatCapacityJK})
    if(candidates.size===2*BODY_LIMIT)break
  }
  if(candidates.size<2)return []
  const items=[]
  for(const t of s.things){
    const q=candidates.get(t.id)
    if(!q||t.big||(!t.material&&!t.food))continue
    const {id,b}=q,half=[itemWidth(id,b),itemHeight(id,b),itemDepth(id,b)]
    if(!half.every(v=>Number.isFinite(v)&&v>0)||![b.x,b.y,b.z].every(Number.isFinite))continue
    items.push({...q,half})
  }
  const links=[]
  for(let i=0;i<items.length;i++)for(let j=0;j<i;j++){
    const a=items[i],b=items[j]
    const overlap=['x','y','z'].map((axis,k)=>a.half[k]+b.half[k]-Math.abs(a.b[axis]-b.b[axis]))
    // A face must touch within one millimetre, with positive area on both other axes.
    if(!overlap.some((v,k)=>Math.abs(v)<=.001&&overlap[(k+1)%3]>.001&&overlap[(k+2)%3]>.001))continue
    links.push({a:a.id,b:b.id,conductanceWK:Math.min(8,.5*a.heatCapacityJK,.5*b.heatCapacityJK)})
    if(links.length===2*BODY_LIMIT)return links
  }
  return links
}
