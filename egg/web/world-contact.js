import {land,roomSolids,roomTops,surfaces} from './places.js'
import {pianoStool,placement,worldPoint} from './fingering.js'
import {itemWidth,itemDepth,itemHeight} from './item-spec.js'
import {solidObstacle,index} from './grid.js'
import {near as formsNear} from './forms.js'

export const boardSolid={x:0,z:-4.435,rx:2.16,rz:.185,top:2.82}
export const doorSolid={x:0,z:6.88,rx:1.066,rz:.06,top:3.13}
export const doorPosts=[-1.11,1.11].map(x=>({...doorSolid,x,rx:.033}))
const rooms=new WeakMap(),stools=new WeakMap()
export function stoolSolid(s){
  const at=placement(s,'piano'),entry=stools.get(s)
  if(entry&&(entry.at===at||entry.at[0]===at[0]&&entry.at[2]===at[2]&&entry.at[3]===at[3]))return entry.box
  const p=worldPoint([0,0,pianoStool.depth],at)
  const c=Math.abs(Math.cos(at[3])),sn=Math.abs(Math.sin(at[3])),w=pianoStool.width/2,d=pianoStool.halfDepth
  const box={x:p.x,z:p.z,rx:c*w+sn*d,rz:sn*w+c*d,top:.46}
  stools.set(s,{at,box})
  return box
}
export function furnitureSolids(s){
  const layout=roomSolids(s)
  if(!rooms.has(layout))rooms.set(layout,[...Object.entries(surfaces),...Object.entries(layout),...Object.entries(roomTops(s)),['board',boardSolid]])
  return rooms.get(layout)
}
export function fixtureVolumeHit(s,x,y,z,w,h,d){
  if(y-h<-.001)return 'floor'
  if(s.practiceRoom)return Math.hypot(x,z)+Math.max(w,d)>5.27?'shell':''
  const hit=b=>y-h<b.top-1e-6&&y+h>0&&Math.abs(x-b.x)<b.rx+w-1e-6&&Math.abs(z-b.z)<b.rz+d-1e-6
  for(const [id,b] of furnitureSolids(s))if(hit(b))return id
  if(hit(stoolSolid(s)))return 'piano stool'
  if(s.locked&&hit(doorSolid))return 'the locked door'
  if(doorPosts.some(hit))return 'door frame'
  const r=Math.hypot(x,z),pad=Math.max(w,d)
  if(r+pad>land.inner&&r-pad<land.shell&&!(z>0&&Math.abs(x)+w<land.rail))return 'shell'
  return ''
}

export function blockVolumeHit(s,x,y,z,w,h,d){
  if(!(s.grid&&index(s).map.size)&&!s.world?.length&&!s.forms?.length)return ''
  const sample=v=>solidObstacle(s,x+w,v,z)||solidObstacle(s,x-w,v,z)||solidObstacle(s,x,v,z+d)||solidObstacle(s,x,v,z-d)||solidObstacle(s,x,v,z)
  return sample(y)||sample(y+h-.004)||!formsNear(s,x,z).length&&sample(Math.max(.001,y-h+.004))||''
}
export function itemOverlap(s,id,t,padding=0){
  const item=s.items[id],w=itemWidth(id,item)??.12,h=itemHeight(id,item)??.12,d=itemDepth(id,item)??.12
  for(const other in s.items){
    if(other===id)continue
    const b=s.items[other]
    if(b.hidden||Math.abs(t.x-b.x)>=w+(itemWidth(other,b)??.12)+padding-1e-7||
      Math.abs(t.z-b.z)>=d+(itemDepth(other,b)??.12)+padding-1e-7||
      Math.abs(t.y-b.y)>=h+(itemHeight(other,b)??.12)-1e-7)continue
    return other
  }
  return ''
}

// Only solve the shell near its wall; the doorway is a gap between the posts.
export function shellContact(s,a,b,r){
  const reach=Math.hypot(b.x-a.x,b.z-a.z),start=Math.hypot(a.x,a.z)
  const inner=s.practiceRoom?5.27:land.inner
  if(start+reach+r<inner||!s.practiceRoom&&start-reach-r>land.shell)return ''
  const steps=Math.max(1,Math.ceil(reach/.12))
  for(let i=0;i<=steps;i++){
    const f=i/steps,x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f,range=Math.hypot(x,z)
    if(range+r<inner||!s.practiceRoom&&range-r>land.shell)continue
    if(!s.practiceRoom&&z>0&&Math.abs(x)+r<land.rail)continue
    return 'shell'
  }
  return ''
}
