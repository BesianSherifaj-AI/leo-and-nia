import {step} from './water.js'

// Call once per open machine tank, immediately after flow(c), before reading tank mass.
// The caller supplies the opening area, shelter, and air at the tank for dt seconds.
export function advanceTankWeather(c,id,opening,air,dt){
  if(opening?.open!==true||!Object.hasOwn(opening,'open')||typeof opening.indoor!=='boolean')return
  if(c.byId.get(id)?.kind!=='tank')return

  const saved=c.d.litres,q=c.signals[id]
  if(!saved||!Object.hasOwn(saved,id)||!q||!Object.hasOwn(q,'litres')||q.litres!==saved[id])return
  const capacityLitres=c.specs.get(id).ratings.litres
  const view={...air,areaM2:opening.areaM2,rainMmH:opening.indoor?0:air?.rainMmH}
  let result
  try{
    result=step({litres:saved[id],capacityLitres},view,dt)
  }catch(error){
    // Weather outside the water model's range leaves the committed hose result in place.
    if(error instanceof RangeError)return
    throw error
  }

  const {tank,rainLitres,overflowLitres,evaporatedLitres}=result
  saved[id]=q.litres=tank.litres
  return {rainLitres,overflowLitres,evaporatedLitres}
}
