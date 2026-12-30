// The starter fountain is a water source only while switched on.
export const isFountain=t=>t?.name==='Water Fountain'&&t.big&&t.does?.includes('water')
export const gardenFountain=(s,id)=>{
  const list=(s.things||[]).filter(t=>isFountain(t)&&Math.hypot(t.x-4.3,t.z-3.4)<=6)
  return id?list.find(t=>t.id===id):list.find(t=>t.on)
}
export const fountainActions=t=>['drink from fountain '+t.id,...[1,2,3,4].map(i=>'water bed '+i+' from fountain '+t.id)]
