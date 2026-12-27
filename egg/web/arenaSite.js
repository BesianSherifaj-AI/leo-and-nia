// A site is chosen once, before any snapshot. Never edit the things that made it unavailable.
import {arenaSite,arenaClear,land,landmarks,boardSpots,makers,pond,pitch,lots,trees,stageRing,treeHidden,onArena,bigExtent} from './places.js'
import {frameOf} from './forms.js'
import {compilePlan} from './planSketch.js'
import {firstRoads} from './roads.js'

const edge=land.edge-arenaClear
const original=(x,z)=>x===arenaSite.x&&z===arenaSite.z
// Use the worker wire precision for saved poses too, including editor rotations.
const rounded=v=>Math.round(v*1e4)/1e4
export function siteAt(x,z,yaw){
  x=rounded(x);z=rounded(z)
  return {x,z,yaw:rounded(yaw??(original(x,z)?0:Math.atan2(-x,-z)))}
}
const sq=x=>x*x
// Disks, oriented road segments and complete footprints, including upper floors.
export function arenaFootprints(s){
  const shapes=[],columns=new Set()
  function box(x,z,w=0,d=w,r=0,walk=true){
    if(Number.isFinite(x+z+w+d+r))shapes.push({x,z,w,d,r,walk})
  }
  function block(i,j){
    const key=i+1024*j
    if(!columns.has(key)){columns.add(key);box(i*.5+.25,j*.5+.25,.25)}
  }
  function form(f){
    const {lo,hi}=frameOf(f)
    box((lo[0]+hi[0])/2,(lo[2]+hi[2])/2,(hi[0]-lo[0])/2,(hi[2]-lo[2])/2)
  }
  for(const p of Object.values(landmarks))box(p.x,p.z,0,0,0,false)
  box(pond.x,pond.z,0,0,pond.r)
  box(pitch.x,pitch.z,pitch.rx+.6,pitch.rz,0,false)
  box(makers.x+makers.half+.6,makers.z,.1,.65)
  box(stageRing.x,stageRing.z,0,0,stageRing.radius,false)
  box(landmarks.campfire.x,landmarks.campfire.z,0,0,1.5)
  box(landmarks.quarry.x,landmarks.quarry.z,0,0,2.6)
  for(const b of boardSpots)box(b.x,b.z,0,0,2.6)
  for(const p of s.world||[]){
    const l=lots[p.lot]
    if(l)box(l.x,l.z,0,0,5.4)
  }
  for(const t of s.things||[])if(t.big)box(t.x,t.z,bigExtent(t))
  for(const p of s.grid?.makes||[])if(!p.undone)box((2*p.x+p.w)/4,(2*p.z+p.d)/4,p.w/4,p.d/4)
  for(const f of s.forms||[])form(f)
  for(const f of s.preview?.forms||[])form(f)
  for(const p of s.plans||[]){
    try{for(const f of compilePlan(p.source,p).forms)form(f)}
    catch{box(p.x,p.z)} // Keep the origin of drawings written in an older language.
  }
  for(const job of s.prints||[]){
    for(const step of job.list||[]){
      if(step.f)form(step.f)
      if(step.c)block(step.c[0],step.c[2])
    }
  }
  for(const k in s.grid?.cells){
    const [i,,j]=k.split(',').map(Number)
    block(i,j)
  }
  for(const p of [s.flag,...[s.signs,s.gardens,s.roomModels,s.garden].flatMap(list=>Object.values(list||{}))]){
    if(p)box(p.x,p.z,(p.w||0)/2,(p.d||0)/2,p.r||0)
  }
  for(const road of s.roads||firstRoads){
    const {points,kind,width=3.1}=road
    for(let i=0;i<points.length;i++){
      const [x,z]=points[i],[u,v]=points[i+1]||points[i]
      if(points.length===1){
        box(x,z,0,0,kind==='parking'?3.1:kind==='sign'?.65:kind==='lamp'?.35:width/2)
      }else if(i+1<points.length){
        const dx=u-x,dz=v-z,len=dx*dx+dz*dz||1
        shapes.push({x,z,dx,dz,len,r:width/2,walk:false})
      }
    }
  }
  return shapes
}

function overlaps(q,x,z,pad){
  const u=x-q.x,v=z-q.z,r=q.r+pad
  if(q.len){
    const t=Math.max(0,Math.min(1,(u*q.dx+v*q.dz)/q.len))
    return sq(u-t*q.dx)+sq(v-t*q.dz)<=r*r
  }
  if(Math.abs(u)>q.w+r||Math.abs(v)>q.d+r)return false
  return sq(Math.max(0,Math.abs(u)-q.w))+sq(Math.max(0,Math.abs(v)-q.d))<=r*r
}

// Mark the door's connected ground once. Use four neighbours so a diagonal crack is never a path.
// Inside the clear apron every direction leads around to the open entrance.
function access(s,shapes){
  const N=501,C=250,scale=4,id=(i,j)=>i+N*j
  const cells=new Uint8Array(N*N),queue=new Int32Array(N*N)
  function mark(q,pad=.34){
    const w=q.w+q.r+pad,d=q.d+q.r+pad
    const x0=Math.max(0,Math.ceil(C+(q.x-w)*scale)),x1=Math.min(N-1,Math.floor(C+(q.x+w)*scale))
    const z0=Math.max(0,Math.ceil(C+(q.z-d)*scale)),z1=Math.min(N-1,Math.floor(C+(q.z+d)*scale))
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)
      if(overlaps(q,(i-C)/scale,(j-C)/scale,pad))cells[id(i,j)]=1
  }
  for(const q of shapes)if(q.walk)mark(q)
  trees.forEach((t,i)=>{if(!s.grid?.felled?.includes(i))mark({...t,w:.45,d:.45,r:0},0)})
  let head=0,tail=0
  function visit(k){
    if(cells[k]!==0)return
    const x=(k%N-C)/scale,z=(Math.floor(k/N)-C)/scale,r=x*x+z*z
    if(r>sq(land.edge-.1)||r<sq(land.shell+.1)&&!(z>=6.75&&Math.abs(x)<.8))return
    if(z>6.75&&z<=11&&Math.abs(x)>1.4&&Math.abs(x)<2.1)return
    cells[k]=2;queue[tail++]=k
  }
  visit(id(C,C+28))
  while(head<tail){
    const k=queue[head++]
    visit(k-1);visit(k+1);visit(k-N);visit(k+N)
  }
  // The existing walking planner always uses the landing just past the rails.
  if(cells[id(C,C+48)]!==2)return null
  return (x,z)=>{
    // A free disk connects to its perimeter. Probe either side of a possible trunk.
    const i=C+Math.round(scale*x),j=C+Math.round(scale*z)
    for(const u of [-4,0,4])for(const v of [-4,0,4])if(cells[id(i+u,j+v)]===2)return true
    return false
  }
}

export function siteSurvey(s){
  const shapes=arenaFootprints(s)
  let reach
  function clear(x,z,pad=arenaClear){
    const r=x*x+z*z
    // The original apron meets the curved shell. Its mat and all stands clear it.
    if(!Number.isFinite(r)||r>sq(land.edge-pad)||!original(x,z)&&r<sq(land.shell+pad))return false
    for(const q of shapes)if(overlaps(q,x,z,pad))return false
    return true
  }
  function fits(x,z){
    if(!clear(x,z))return false
    if(reach===undefined)reach=access(s,shapes)
    return !!reach&&reach(x,z)
  }
  function find(){
    if(fits(arenaSite.x,arenaSite.z))return siteAt(arenaSite.x,arenaSite.z)
    if(reach===null)return null
    const start=Math.atan2(arenaSite.x,arenaSite.z)
    for(let r=19;r<=edge;r+=.5){
      const count=Math.ceil(4*Math.PI*r)
      for(let i=0;i<count;i++){
        const a=start+i*Math.PI*2/count
        const x=Math.round(r*Math.sin(a)*100)/100,z=Math.round(r*Math.cos(a)*100)/100
        if(fits(x,z))return siteAt(x,z)
        if(reach===null)return null
      }
    }
    // Refine only tiles that could contain a narrow clearing between the rings.
    function refine(x,z,h){
      if(!clear(x,z,arenaClear-h*Math.SQRT2))return null
      if(fits(rounded(x),rounded(z)))return siteAt(x,z)
      if(h<=.025||reach&&!reach(x,z))return null
      for(const i of [-h/2,h/2])for(const j of [-h/2,h/2]){
        const site=refine(x+i,z+j,h/2)
        if(site)return site
      }
      return null
    }
    for(let x=-50;x<=50;x+=2)for(let z=-50;z<=50;z+=2){
      const site=refine(x,z,1)
      if(site)return site
    }
    return null
  }
  return {fits,find}
}
export function resolveArena(s){
  if(s.arenaSite===undefined){
    s.arenaSite=s.practiceRoom?null:siteSurvey(s).find()
    if(!s.arenaSite&&s.arena?.match)delete s.arena.match
  }
  return s.arenaSite
}

// Give the builder real free coordinates, even if someone has filled the usual field.
export function arenaSpace(s,w=.5,d=w){
  const {x,z}=s.arenaSite,pad=Math.hypot(w,d)/2+.25,shapes=arenaFootprints(s)
  const why='Keep the whole footprint over 11.3 m from the arena at '+x.toFixed(1)+', '+z.toFixed(1)+'.'
  for(let i=0;i<3500;i++){
    const r=Math.sqrt(i)*1.1,a=i*2.4
    const u=Math.round((makers.x+r*Math.sin(a))*2)/2,v=Math.round((makers.z+r*Math.cos(a))*2)/2
    if(onArena(s,u,v,w/2,d/2)||Math.hypot(u,v)>land.edge-pad-1||Math.hypot(u,v)<land.shell+pad+1)continue
    if(shapes.some(q=>overlaps(q,u,v,pad))||trees.some((t,j)=>!treeHidden(s,j)&&Math.hypot(t.x-u,t.z-v)<pad+.7))continue
    return why+' Try clear ground centred at '+u+', '+v+' m.'
  }
  return why+' No clear alternative of that size was found.'
}
