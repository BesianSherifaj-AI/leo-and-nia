import {roomSolids,roomTops,surfaces} from './places.js'

// Only surfaces that the loose-prop solver actually supports are placement targets.
export function furnitureHit(s,point,normal){
  if(!point||!normal||normal.y<.98||s?.practiceRoom)return null
  const solids=roomSolids(s),tops=roomTops(s)
  const choices=[surfaces.table,surfaces.bench,...['piano','computer','nia computer','kitchen','game'].flatMap(k=>[tops[k],solids[k]])]
  const top=choices.find(t=>t&&Math.abs(point.x-t.x)<=t.rx&&Math.abs(point.z-t.z)<=t.rz&&Math.abs(point.y-t.top)<.025)
  return top?{x:point.x,y:top.top,z:point.z}:null
}
export const carrySpot=(hit,at)=>hit?.support?{...hit.support,support:true}:at
