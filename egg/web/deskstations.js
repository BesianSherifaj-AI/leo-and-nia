import {land,plot,pots,roomSolids,roomStations,solids,stations,surfaces} from './places.js'
import {depth,h,width} from './item-spec.js'
import {frameOf} from './forms.js'

export const pcNames=['leo','nia']
export const stationForPC=pc=>pc==='nia'?'nia computer':'computer'
export const pcForStation=target=>{
  const label=String(target).trim().toLowerCase().replace(/[’']/g,'')
  if(['computer','leo computer','leos computer','leo desk','leos desk'].includes(label))return 'leo'
  if(['nia computer','nias computer','nia desk','nias desk'].includes(label))return 'nia'
}
export const deskLabel=pc=>pc==='nia'?'Nia’s computer':'Leo’s computer'
export const deskSpot=(pc,s)=>roomStations(s)[stationForPC(pc)]?.[0]
export const deskSolid=(pc,s)=>roomSolids(s)[stationForPC(pc)]
export const deskDistance=(p,pc,s)=>{const at=deskSpot(pc,s);return at?Math.hypot(p.x-at.x,p.z-at.z):Infinity}
export const seatPC=p=>p.seatAnchor?.desk?p.seatAnchor.pc||'leo':p.deskPC||(p.seated==='computer'?'leo':null)
export const nearbyPC=(p,r=.35,s)=>p&&!p.away&&pcNames.find(pc=>deskDistance(p,pc,s)<=r)
export const deskPC=(s,n)=>s.people?.[n]&&(seatPC(s.people[n])||nearbyPC(s.people[n],.35,s))||(n==='Nia'&&!s.pcs?.nia?.layout?.blocked?'nia':'leo')
export function chairUser(s,pc,except){
  const at=deskSpot(pc,s)
  if(!at)return
  let standing
  for(const n in s.people){
    const p=s.people[n]
    if(p.away)continue
    if(seatPC(p)===pc)return n===except?undefined:n
    if(n!==except&&!standing&&Math.hypot(p.x-at.x,p.z-at.z)<.58)standing=n
  }
  return standing
}
export const eggDesk=(s,pc)=>pc==='nia'?s.pcs?.nia||{}:s
export function deskPoint(pc,x,y,z,s){
  const at=deskSolid(pc,s)||solids.computer,base=solids.computer
  return {x:x+(at.x-base.x),y,z:z+(at.z-base.z)}
}

export function chairPlace(u,pc='leo'){
  return {x:(pc==='nia'?-.55:.64)*u,z:.70+(pc==='nia'?.27:.5)*Math.sin(Math.PI*u**.8)-.03*u,turn:(pc==='nia'?.75:-.75)*u}
}

// Leave the case, swept chair and a person's standing space clear. Pick a
// location once per save so a later walk, dropped object or build cannot move it.
export function planNiaDesk(s){
  const fixed=solids['nia computer'],placed=new Map((s.things||[]).map(t=>[t.id,t]))
  const obstacles=[...Object.entries(solids).filter(([name])=>name!=='nia computer').map(([,q])=>q),...Object.values(surfaces),
    ...pots.map(([x,z])=>({x,z,rx:.32,rz:.32})),{x:0,z:-4.45,rx:2.15,rz:.25},{x:0,z:5.8,rx:1.25,rz:1},
    {x:plot.x,z:plot.z,rx:plot.half,rz:plot.half}]
  // Instrument stands extend beyond the furniture in the walking map.
  for(const [x,z,rx,rz] of [[-5.76,2.24,.23,.43],[-5.48,2.955,.28,.28],[-5,3.71,.52,.52],[-4.267,4.522,.46,.46],[-1.19,6.16,.54,.23]])
    obstacles.push({x,z,rx,rz})
  for(const [name,spots] of Object.entries(stations))if(name!=='nia computer')for(const {x,z} of spots)
    obstacles.push({x,z,rx:.25,rz:.25})
  const held=new Set(Object.values(s.people||{}).flatMap(p=>[p.held,p.heldLeft,p.belt,p.pocket]))
  for(const [id,b] of Object.entries(s.items||{}))if(!b.hidden&&!held.has(id)&&(b.y||0)-(h[id]||.15)<1.55){
    const r=(placed.get(id)?.big||0)*.5
    obstacles.push({x:b.x,z:b.z,rx:b.half?.[0]||r||width[id]||.15,rz:b.half?.[2]||r||depth[id]||.15})
  }
  for(const t of placed.values())if(t.big&&t.id&&!s.items?.[t.id]&&!t.hidden&&Math.hypot(t.x,t.z)<9){
    obstacles.push({x:t.x,z:t.z,rx:t.big*.5,rz:t.big*.5})
  }
  for(const p of Object.values(s.people||{}))if(!p.away&&seatPC(p)!=='nia')obstacles.push({x:p.x,z:p.z,rx:.27,rz:.27})
  for(const f of s.forms||[]){
    const {lo,hi}=frameOf(f)
    if(lo[1]<1.55&&hi[1]>0&&lo[0]<7&&hi[0]>-7&&lo[2]<7&&hi[2]>-7)
      obstacles.push({x:(lo[0]+hi[0])/2,z:(lo[2]+hi[2])/2,rx:(hi[0]-lo[0])/2,rz:(hi[2]-lo[2])/2})
  }
  const cells=s.grid?.cells
  if(cells)for(let x=-14;x<14;x++)for(let z=-14;z<14;z++)for(let y=0;y<4;y++){
    const block=cells[[x,y,z].join(',')]
    if(block&&block[0]!=='air')obstacles.push({x:(x+.5)*.5,z:(z+.5)*.5,rx:.25,rz:.25})
  }
  const clear=(x,z,rx,rz)=>Math.hypot(Math.abs(x)+rx,Math.abs(z)+rz)<land.inner&&
    obstacles.every(t=>Math.abs(t.x-x)>=t.rx+rx+.025||Math.abs(t.z-z)>=t.rz+rz+.025)
  const fits=(x,z)=>clear(x,z,fixed.rx,fixed.rz)&&clear(x+.9,z,.34,.28)&&
    [0,.25,.5,.75,1].every(u=>{const a=chairPlace(u,'nia');return clear(x+a.z,z-a.x,.32,.32)})
  if(fits(fixed.x,fixed.z))return {x:fixed.x,z:fixed.z}
  const candidates=[]
  for(let ix=-23;ix<=22;ix++)for(let iz=-24;iz<=23;iz++){
    const x=ix*.25,z=iz*.25
    if(Math.hypot(x,z)<6.5)candidates.push({x,z,d:(x-fixed.x)**2+(z-fixed.z)**2})
  }
  candidates.sort((a,b)=>a.d-b.d)
  const found=candidates.find(q=>fits(q.x,q.z))
  return found?{x:found.x,z:found.z}:{blocked:true}
}

// Keep the original Egg workspace at the root for old saves and existing viewers.
const fields=['desk','screen','monitor','deskWindows','displayLink'],active=new WeakMap()
export const activeDesk=s=>active.get(s)?.pc||'leo'
export const deskSession=s=>activeDesk(s)==='nia'?s.pcs.nia:s
export function withDesk(s,pc,fn){
  const scope=active.get(s),before=scope?.pc||'leo'
  if(pc===before||!pcNames.includes(pc))return fn()
  const nia=(s.pcs??={}).nia??={input:'egg'},leo=scope?.leo||{}
  const swap=(from,to)=>{
    for(const k of fields){
      if(Object.hasOwn(s,k))from[k]=s[k];else delete from[k]
      if(Object.hasOwn(to,k))s[k]=to[k];else delete s[k]
    }
  }
  swap(before==='leo'?leo:nia,pc==='leo'?leo:nia)
  active.set(s,{pc,leo})
  try{return fn()}finally{
    swap(pc==='leo'?leo:nia,before==='leo'?leo:nia)
    if(scope)active.set(s,scope);else active.delete(s)
  }
}
