// Explicit, simulated rearrangement of two existing materials. No new item IDs
// are created and this is never counted as a physical grip or release.
export function build(s,name,id,slot){
  const reject=message=>({ok:false,message})
  if(s.practiceRoom||!s.creative)return reject('Creative placement is off')
  if(!['orange','block'].includes(id)||!Number.isInteger(slot)||slot<1||slot>6)
    return reject('Select the orange or block and a table cell from 1 to 6')
  const who=s.people[name],b=s.items[id]
  if(!who||!b||Math.hypot(who.x-3.45,who.z-1.05)>2)return reject('Approach the table first')
  if(Math.hypot(b.x-3.45,b.z-1.05)>2)return reject('Bring the material near the table first')
  if(Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.1)return reject('Wait until the material rests')
  for(const p of Object.values(s.people)){
    if([p.held,p.heldLeft,p.belt,p.pocket].includes(id))return reject('Material is held or stored')
    if(p.action?.target===id&&['push','take'].includes(p.action.op))return reject('Material is in use')
  }
  const x=[2.87,3.45,4.03][(slot-1)%3],z=slot<=3?.82:1.28
  const r=id==='block'?.15:.12
  const radii={orange:.12,block:.15,pen:.15,apple:.11,ball:.16,cube:.26,eraser:.115,spray:.073}
  for(const [key,obj] of Object.entries(s.items)){
    if(key===id)continue
    const rr=radii[key]??.26
    if(Math.abs(obj.x-x)<r+rr+.01&&Math.abs(obj.z-z)<r+rr+.01&&Math.abs(obj.y-(.78+r))<r+rr+.01)
      return reject('Occupied table cell')
    if(Math.abs(obj.x-b.x)<r+rr&&Math.abs(obj.z-b.z)<r+rr&&obj.y>b.y+r)
      return reject('Another object is resting on this material')
  }
  Object.assign(b,{x,y:.78+r,z,vx:0,vy:0,vz:0})
  return {ok:true,message:'Simulated placement of '+id+' in table cell '+slot}
}
