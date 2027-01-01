import {airTemperature} from '../clock.js'
import {contactLinks} from './thermal-things.js'
import {create,dtMax,step} from './heat.js'

// Reject saved networks that would demand unbounded solver work in one tick.
function withinBudget(state,dt){
  const {links,bodies,ambient,sources}=state
  if(!links.length||links.length===1&&!ambient?.conductanceWK&&!sources.length)return true
  const rates=new Map(bodies.map(b=>[b.id,ambient?.conductanceWK??0]))
  for(const {a,b,conductanceWK:k} of links){
    rates.set(a,rates.get(a)+k)
    rates.set(b,rates.get(b)+k)
  }
  return bodies.every(b=>dt*(rates.get(b.id)/b.heatCapacityJK)<=1024*.1)
}

// Opt-in for existing worlds. No ambient link means insulated. airAt(id) may name the air
// around free bodies and physical contacts. Explicit circuits retain their common outdoor bath.
export function advanceThermal(s,dt,airAt){
  let thermal=s.thermal
  if(!thermal?.bodies?.length||dt===0)return
  if(!Number.isFinite(dt)||dt<0)throw RangeError('Invalid thermal duration')
  const count=Math.ceil(dt/dtMax)
  if(!Number.isSafeInteger(count))throw RangeError('Thermal duration exceeds substep range')
  // Work on copies. A bad save or numerical overflow skips this subsystem only.
  let savedLinks,savedSources,contacts
  try{
    thermal=create(thermal)
    savedLinks=thermal.links
    savedSources=thermal.sources
    contacts=contactLinks(s,thermal)
    if(contacts.length)thermal.links=[...savedLinks,...contacts]
  }catch(error){
    if(error instanceof TypeError||error instanceof RangeError)return false
    throw error
  }
  const ambient=thermal.ambient
  const view=ambient?.conductanceWK>0?
    {ambient:{tempC:airTemperature(s),conductanceWK:ambient.conductanceWK}}:null
  const h=dt/count
  try{
    const apart=new Map()
    if(view&&airAt){
      const joined=new Set([...thermal.links.flatMap(l=>[l.a,l.b]),...thermal.sources.map(q=>q.id)])
      const touching=new Set(contacts.flatMap(l=>[l.a,l.b]))
      for(const b of thermal.bodies){
        if(joined.has(b.id)&&!touching.has(b.id))continue
        const tempC=airAt(b.id)
        if(!Number.isFinite(tempC))continue
        if(tempC< -273.15)return false
        if(joined.has(b.id)){
          // k*(Tlocal-T) = k*(Tout-T) + k*(Tlocal-Tout). This temporary
          // constant power shifts the bath without changing the pair solver.
          const powerW=ambient.conductanceWK*(tempC-view.ambient.tempC)
          if(powerW){
            if(thermal.sources===savedSources)thermal.sources=[...savedSources]
            thermal.sources.push({id:b.id,powerW})
          }
          continue
        }
        // One body in steady air is exact over the whole duration.
        apart.set(b.id,step({bodies:[b]},{ambient:{tempC,conductanceWK:ambient.conductanceWK}},dt).state.bodies[0])
      }
    }
    const order=thermal.bodies
    if(apart.size)thermal.bodies=order.filter(b=>!apart.has(b.id))
    if(!withinBudget(thermal,dt))return false
    for(let i=0;thermal.bodies.length&&i<count;i++)thermal=step(thermal,view,h).state
    if(apart.size){
      const shared=new Map(thermal.bodies.map(b=>[b.id,b]))
      thermal.bodies=order.map(b=>apart.get(b.id)||shared.get(b.id))
    }
  }catch(error){
    if(error instanceof RangeError)return false
    throw error
  }
  thermal.links=savedLinks
  thermal.sources=savedSources
  s.thermal=thermal
}
