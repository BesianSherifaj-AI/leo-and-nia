// Standing things use the same metre box as area locks. Building forms stay in place.js.
import {bounds,denied,objectWidth,position,target} from './locks.js'
import {land,plot,pots,solids,surfaces} from './places.js'
import {width,depth,h} from './item-spec.js'
import {B,isSolid,key,reserved} from './grid.js'

const radius=({lo,hi})=>Math.hypot(Math.max(-lo[0],hi[0]),Math.max(-lo[2],hi[2]))
const outside=({lo,hi})=>Math.hypot(Math.max(0,lo[0],-hi[0]),Math.max(0,lo[2],-hi[2]))>=land.shell
const furniture=Object.entries({...solids,...surfaces})
// A bounded 25 cm lattice, in order of horizontal distance from the requested point.
const reach=12
let offsets
function nearby(){
  if(offsets)return offsets
  offsets=[]
  for(let i=-4*reach;i<=4*reach;i++)for(let j=-4*reach;j<=4*reach;j++){
    const d=i*i+j*j
    if(d&&d<=16*reach*reach)offsets.push([i/4,j/4,d])
  }
  return offsets.sort((a,b)=>a[2]-b[2])
}

function obstacles(s,id,rows,reverse,box){
  const list=[],changed=new Set(rows.map(r=>r.id)),made=new Set()
  function add(label,x,y,z,rx,ry,rz){
    list.push([label,{lo:[x-rx,y-ry,z-rz],hi:[x+rx,y+ry,z+rz]}])
  }
  for(const [name,p] of Object.entries(s.people||{}))if(!p.away)
    add(name+' is standing there.',p.x,(p.y||0)+.85,p.z,.2,.85,.2)
  if(!s.practiceRoom){
    for(const [name,p] of furniture)add('Leave the '+name+' clear.',p.x,p.top/2,p.z,p.rx,p.top/2,p.rz)
    for(const [x,z,top] of pots)add('Leave the plant clear.',x,top/2,z,.31,top/2,.31)
    add('Leave the board clear.',0,1.5,-4.1,2.15,1.5,.1)
    if(s.plot)add('Leave the construction rug clear.',plot.x,1.2,plot.z,plot.half,1.2,plot.half)
  }
  // Check the final batch, including copies and undo, without moving any source first.
  for(const t of s.things||[]){
    made.add(t.id)
    if(!changed.has(t.id)&&!position(s,t).hidden)list.push(['Leave '+t.id+' clear.',bounds(s,t)])
  }
  for(const [name,p] of Object.entries(s.items||{}))if(!made.has(name)&&!p.hidden)
    add('Leave '+name+' clear.',p.x,p.y||0,p.z,width[name]??.12,h[name]??.12,depth[name]??.12)
  for(const f of s.forms||[])if(!changed.has(f.id)){
    const b=bounds(s,f)
    if(b.lo[0]<box.hi[0]+reach&&b.hi[0]>box.lo[0]-reach&&b.lo[2]<box.hi[2]+reach&&b.hi[2]>box.lo[2]-reach)
      list.push(['Leave '+f.id+' clear.',b])
  }
  for(const row of rows){
    const after=reverse?row.from:row.to
    if(row.id!==id&&after)list.push(['Leave '+row.id+' clear.',bounds({items:{[row.id]:after.item||after.obj}},after.obj)])
  }
  return list
}

export function thingPlacement(s,who,{obj:t,item,form},box,rows,reverse){
  const p=item||t,old=target(s,t.id),span=objectWidth(t)
  const standing=t.big||span>1.6
  const fits=span<=1.6||old&&radius(bounds(s,old))<=land.inner
  let list
  function check(b,suggesting=false){
    const {lo,hi}=b
    const lock=denied(s,who,b,t.id)
    if(lock)return lock
    // Preserve loose-item settling and outdoor edits. Suggested spots are checked in full.
    if(!suggesting&&!form&&(!standing||outside(b))){
      for(const [n,q] of Object.entries(s.people||{}))if(!q.away&&q.x>lo[0]-.2&&q.x<hi[0]+.2&&q.z>lo[2]-.2&&q.z<hi[2]+.2&&(q.y||0)<hi[1]&&(q.y||0)+1.7>lo[1])return n+' is standing there.'
      return ''
    }
    if(!outside(b)){
      if(form)return 'Leave the Egg clear. Buildings stand outside.'
      if(!fits)return 'Only things up to 1.6 m across or already inside can stand in the Egg.'
      // Straight walls and elliptical roof, as in conservatory.shellPoint.
      if(Math.hypot(radius(b)/(s.practiceRoom?5.27:land.inner),Math.max(0,hi[1]-2.3)/5.45)>1)return 'Leave the Egg shell clear.'
    }else if(radius(b)>land.edge)return 'Stay within the land.'
    list??=obstacles(s,t.id,rows,reverse,box)
    for(const [why,q] of list)if(lo[0]<q.hi[0]&&hi[0]>q.lo[0]&&lo[2]<q.hi[2]&&hi[2]>q.lo[2]&&lo[1]<q.hi[1]&&hi[1]>q.lo[1])return why
    if(s.grid?.cells){
      for(let i=Math.floor(lo[0]/B);i<hi[0]/B;i++)for(let k=Math.floor(lo[2]/B);k<hi[2]/B;k++)
        for(let j=Math.floor(lo[1]/B);j<hi[1]/B;j++)if(isSolid(s.grid.cells[key(i,j,k)]))return 'Leave the blocks clear.'
    }
    return ''
  }
  const why=check(box)
  if(!why)return ''
  for(const [dx,dz] of nearby()){
    const x=+(p.x+dx).toFixed(3),z=+(p.z+dz).toFixed(3)
    if(Math.hypot(x,z)>land.edge)continue
    const shift=([a,h,c])=>[a+x-p.x,h,c+z-p.z]
    const b={lo:shift(box.lo),hi:shift(box.hi)}
    if(outside(b)&&s.grid&&s.world&&reserved(s,Math.floor(x/B),Math.floor(z/B)))continue
    if(check(b,true))continue
    return why+' Nearest free spot checked: x '+x+', y '+(p.y||0)+', z '+z+'.'
  }
  return why+' No free spot found within '+reach+' m.'
}
