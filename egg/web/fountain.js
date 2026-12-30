// A fountain must be chosen explicitly and be in reach of the activity.
export const isFountain=t=>t?.name==='Water Fountain'&&t.big&&t.does?.includes('water')
const nearGarden=t=>Math.hypot(t.x-4.3,t.z-3.4)<=6
export function fountainProblem(p,t,garden=false){
  if(!isFountain(t))return 'The fountain is gone'
  if(!t.on)return 'The fountain is off'
  if(Math.hypot(t.x-p.x,t.z-p.z)>=16)return 'The fountain is too far away'
  if(garden&&!nearGarden(t))return 'The fountain is too far from the garden'
  return ''
}
export function fountainActions(s,p,t){
  if(fountainProblem(p,t))return []
  const drink=['drink from fountain '+t.id]
  return nearGarden(t)?drink.concat(s.garden.flatMap((bed,i)=>bed?['water bed '+(i+1)+' from fountain '+t.id]:[])):drink
}
