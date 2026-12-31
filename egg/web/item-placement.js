import {roomSolids,roomTops,surfaces} from './places.js'
import {itemHeight,itemWidth,itemDepth} from './item-spec.js'
import {blockVolumeHit,fixtureVolumeHit,itemOverlap} from './world-contact.js'
import {msg} from './lang.js'

const names=['piano','computer','nia computer','kitchen','game']
export const onFootprint=(box,x,z)=>Math.abs(x-box.x)<=box.rx&&Math.abs(z-box.z)<=box.rz
const layouts=new WeakMap()
function furniture(s){
  const solids=roomSolids(s)
  if(!layouts.has(solids)){
    const tops=roomTops(s)
    layouts.set(solids,[...Object.entries(surfaces),...names.flatMap(name=>[[name,tops[name]],[name,solids[name]]]).filter(([,top])=>top)])
  }
  return layouts.get(solids)
}
export function furnitureTop(s,point,tolerance,name){
  let best=null
  for(const [fixture,box] of furniture(s)){
    if((name&&fixture!==name)||s?.practiceRoom&&!surfaces[fixture]||!onFootprint(box,point.x,point.z))continue
    const gap=Math.abs(point.y-box.top)
    if(gap<tolerance){best={fixture,box};tolerance=gap}
  }
  return best
}
// Only flat physical furniture tops are eligible for a hand placement.
export function furnitureHit(s,point,normal,name){
  if(!point||!normal||normal.y<.999||s?.practiceRoom)return null
  const match=furnitureTop(s,point,.014,name)
  return match?{x:point.x,y:match.box.top,z:point.z}:null
}
export function supportUnder(s,hit,normal,roots){
  let root=hit.object
  while(root&&!roots.has(root))root=root.parent
  return root?furnitureHit(s,hit.point,normal,roots.get(root)):null
}
export const carrySpot=(hit,at)=>hit?.support?{...hit.support,support:true}:at
export function handPlacement(s,id,b,p,supported,drop=.3,release){
  const match=supported&&furnitureTop(s,p,.014)
  const h=itemHeight(id,b)??.12,y=match?match.box.top+h:(p.y||0)+drop
  const w=itemWidth(id,b)??.12,d=itemDepth(id,b)??.12
  const hit=fixtureVolumeHit(s,p.x,y,p.z,w,h,d)||blockVolumeHit(s,p.x,y,p.z,w,h,d)||itemOverlap(s,id,{x:p.x,y,z:p.z})
  if(hit)throw Error(String(msg('Blocked by {obstacle}',{obstacle:hit})))
  release?.()
  Object.assign(b,{x:p.x,y,z:p.z,vx:0,vy:0,vz:0,hidden:false})
  b.handPlaced={x:p.x,z:p.z}
  delete b.lost
}
const deskMoves=new WeakMap(),desk='nia computer'
export function deskChange(s){
  const before=deskMoves.get(s),now=roomSolids(s)
  if(before?.solids===now)return null
  const current={solids:now,tops:roomTops(s)}
  deskMoves.set(s,current)
  return before?.solids[desk]?{before,current}:null
}
export function followFurniture(id,b,change){
  let mark=b.handPlaced
  if(mark&&(Math.hypot(b.x-mark.x,b.z-mark.z)>.01||Math.hypot(b.vx||0,b.vz||0)>.04)){delete b.handPlaced;mark=null}
  if(!change||Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.04)return
  const {before,current}=change,foot=b.y-(itemHeight(id,b)??.12)
  for(const [old,next] of [[before.tops[desk],current.tops[desk]],[before.solids[desk],current.solids[desk]]]){
    if(!old||!onFootprint(old,b.x,b.z)||Math.abs(foot-old.top)>=.014)continue
    if(next){b.x+=next.x-old.x;b.z+=next.z-old.z;b.y+=next.top-old.top}
    if(mark){mark.x=b.x;mark.z=b.z}
    break
  }
}
