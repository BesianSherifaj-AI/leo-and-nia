import {airTemperature} from '../clock.js'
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

// Opt-in for existing worlds. No ambient link means insulated.
export function advanceThermal(s,dt){
  let thermal=s.thermal
  if(!thermal?.bodies?.length||dt===0)return
  if(!Number.isFinite(dt)||dt<0)throw RangeError('Invalid thermal duration')
  const count=Math.ceil(dt/dtMax)
  if(!Number.isSafeInteger(count))throw RangeError('Thermal duration exceeds substep range')
  // Work on copies. A bad save or numerical overflow skips this subsystem only.
  try{
    thermal=create(thermal)
    if(!withinBudget(thermal,dt))return false
  }catch(error){
    if(error instanceof TypeError||error instanceof RangeError)return false
    throw error
  }
  const ambient=thermal.ambient
  const view=ambient?.conductanceWK>0?
    {ambient:{tempC:airTemperature(s),conductanceWK:ambient.conductanceWK}}:null
  const h=dt/count
  try{
    for(let i=0;i<count;i++)thermal=step(thermal,view,h).state
  }catch(error){
    if(error instanceof RangeError)return false
    throw error
  }
  s.thermal=thermal
}
