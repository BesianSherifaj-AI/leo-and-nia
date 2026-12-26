// Geometry shared by the live camera, its viewfinder and the edit checks.
import {solids,surfaces,pots,boardSpots,lots,plot,trees} from './places.js'
import {B} from './grid.js'
import {formAt} from './forms.js'
import {cellPoint} from './build.js'
import {gazeAngles} from './express.js'

export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export const within=p=>Math.hypot(p.x,p.z)<7.2&&!(p.y>5)
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
export const point=p=>p&&[p.x,p.y,p.z]
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
export const fov=mm=>Math.atan(10.125/mm)*360/Math.PI
export const side=(a,b,v)=>(b.x-a.x)*(v[2]-a.z)-(b.z-a.z)*(v[0]-a.x)
// Clip the whole sight line against a box, including the last few centimetres.
// Keep some room beside the lens so a nearby panel can't fill half the frame.
function crosses(a,b,box){
  let lo=0,hi=1,near=true
  for(let i=0;i<3;i++){
    const x=a[i],d=b[i]-x,l=box[i],r=box[i+3]
    if(x<l-.15||x>r+.15)near=false
    if(!d){if(x<l||x>r)hi=-1;continue}
    const u=(l-x)/d,v=(r-x)/d
    lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))
  }
  return near||lo<=hi
}
const box=(x,z,rx,rz,top,bottom=0)=>[x-rx-.035,bottom-.035,z-rz-.035,x+rx+.035,top+.035,z+rz+.035]
const furniture=[...Object.entries(solids),...Object.entries(surfaces)].map(([station,t])=>Object.assign(box(t.x,t.z,t.rx,t.rz,t.top),{station}))
furniture.push(box(-5.62,.9,.18,.84,1.273),Object.assign(box(-6.105,-1.15,.036,.48,1.34,.86),{station:'computer'}),...pots.map(([x,z,h])=>box(x,z,.28,.28,h)))
// boardAt in outside.js builds both frames in the same local coordinates.
const panels=[box(0,-4.435,2.16,.185,2.82,.48),box(0,-4.195,1.68,.05,2.8,2.75)]
const garden=boardSpots.find(t=>t.id==='garden')
function localBoard([x,y,z]){
  const c=Math.cos(garden.yaw),u=Math.sin(garden.yaw)
  x-=garden.x;z-=garden.z
  return [x*c+z*u,y,z*c-x*u-4.1]
}
const outdoorPanels=[...panels,box(0,-3.97,2,.24,.72),box(0,-4.2,2.45,.63,3.31,3)]
// All rug buildings use the same ten cell lattice. Cache bounds only,
// never occupancy. A new course is visible to the very next frame.
const small=[],large=[]
function cellBox(cell,far){
  const [x,y,z]=cell,n=plot.cells,id=x+n*(y+n*z),store=far?large:small
  if(store[id])return store[id]
  const size=plot.size*(far?plot.far:1),r=size/2,half=(n-1)/2
  if(far)return store[id]=box((x-half)*size,(z-half)*size,r,r,(y+1)*size,y*size)
  const p=cellPoint(cell)
  return store[id]=box(p.x,p.z,r,r,p.y+r,p.y-r)
}
export function hidden(s,pos,target,station){
  if(panels.some(q=>crosses(pos,target,q))||furniture.some(q=>crosses(pos,station&&q.station===station?pos:target,q)))return true
  if(s.plot?.cells&&crosses(pos,target,box(plot.x,plot.z,plot.half,plot.half,plot.size*plot.cells))){
    for(let i=0;i<s.plot.done&&i<s.plot.cells.length;i++)if(crosses(pos,target,cellBox(s.plot.cells[i],false)))return true
  }
  return false
}
// Trees, blocks and the Egg itself between a camera on the open land and its subject.
export function barred(s,pos,target,station){
  const d=pos.map((v,i)=>target[i]-v),l=Math.hypot(...d)||1,cells=s.blocks||s.grid?.cells||{}
  const a=localBoard(pos),b=localBoard(target)
  if(outdoorPanels.some(q=>crosses(a,b,q)))return true
  if(s.forms?.length){
    const n=Math.ceil(l/.08)
    for(let j=0;j<=n;j++)if(formAt(s,pos[0]+d[0]*j/n,pos[1]+d[1]*j/n,pos[2]+d[2]*j/n,.045))return true
  }
  // Finished rug buildings are rotated and scaled up on their lots.
  for(const w of s.world||[]){
    if(station!=null&&w.lot===station)continue
    const t=lots[w.lot]
    if(!t||Math.hypot(pos[0]-t.x,pos[2]-t.z)>l+5.5)continue
    const c=Math.cos(t.yaw+Math.PI),u=Math.sin(t.yaw+Math.PI)
    const local=([x,y,z])=>[(x-t.x)*c-(z-t.z)*u,y+.02,(x-t.x)*u+(z-t.z)*c]
    const from=local(pos),to=local(target)
    for(const cell of w.cells||[])if(crosses(from,to,cellBox(cell,true)))return true
  }
  // Visit every crossed half-metre cell. A fixed step skips corners of thin walls.
  const cell=pos.map(x=>Math.floor(x/B)),step=d.map(Math.sign)
  const next=cell.map((v,i)=>step[i]?((v+(step[i]>0?1:0))*B-pos[i])/d[i]:Infinity)
  for(let t=0;t<=1;){
    if(cells[cell.join(',')])return true
    const i=next[0]<next[1]?(next[0]<next[2]?0:2):(next[1]<next[2]?1:2)
    t=next[i];cell[i]+=step[i];next[i]+=B/Math.abs(d[i])
  }
  const felled=s.felled||s.grid?.felled||[],flat=d[0]*d[0]+d[2]*d[2]||1
  const foot=clamp(-(pos[0]*d[0]+pos[2]*d[2])/flat,0,1)
  if(Math.hypot(pos[0]+d[0]*foot,pos[2]+d[2]*foot)<7.1&&pos[1]+d[1]*foot<7.8)return true
  return trees.some((t,i)=>{
    if(Math.abs(t.x-pos[0])>l+2||Math.abs(t.z-pos[2])>l+2||felled.includes(i))return false
    const u=clamp(((t.x-pos[0])*d[0]+(t.z-pos[2])*d[2])/flat,0,.93),off=Math.hypot(pos[0]+d[0]*u-t.x,pos[2]+d[2]*u-t.z),y=pos[1]+d[1]*u
    return y<t.h+.4&&off<(y>t.h*.42?t.h*.5:.3)
  })
}

// Tilt about the hip before applying body scale. Keep the back of the head
// as a separate witness so a sliver of visible nose cannot pass the test.
export function body(s,n){
  const p=s.people[n],size=s.cast?.[n]?.look?.size||p.size||1,c=p.crouch||0
  const yaw=(p.yaw||0)+(p.joints?.torsoYaw||0)*Math.PI/180,b=(p.joints?.torsoPitch||0)*Math.PI/180
  const hip=.925-c-(p.ground?.18*clamp(c/.62,0,1):0),u=Math.sin(yaw),v=Math.cos(yaw)
  function upper(x,y,z=0){
    const back=y*Math.sin(b)+z*Math.cos(b)
    return [p.x+size*(x*v-back*u),(p.y||0)+size*(hip+y*Math.cos(b)-z*Math.sin(b)),p.z+size*(x*u+back*v)]
  }
  const eye=upper(0,.675,-.075),aim=gazeAngles(p,{x:eye[0],y:eye[1],z:eye[2]})
  return {n,p,size,eye,yaw:aim.headYaw,look:aim.yaw,hand:point(p.hand),left:point(p.left),
    points:[eye,upper(0,.675,.08),upper(-.196,.462),upper(.196,.462)]}
}

// Close to a head a missed centre ray is not enough clearance for the lens.
function personInWay(people,a,b,except){
  const dx=b[0]-a[0],dz=b[2]-a[2],flat=dx*dx+dz*dz||1
  for(const n in people){
    const p=people[n]
    if(n===except||p.away||p.hidden)continue
    const t=clamp(((p.x-a[0])*dx+(p.z-a[2])*dz)/flat,0,1)
    if(except&&(t===1||p.x===people[except]?.x&&p.z===people[except]?.z))continue
    const y=a[1]+(b[1]-a[1])*t-(p.y||0),h=(1.6-(p.crouch||0))*(p.size||1)
    if(y<0||y>h+.21)continue
    const r=(y>h-.18?.225:.285)+(t<.25?.1:0)
    if((p.x-a[0]-dx*t)**2+(p.z-a[2]-dz*t)**2<r*r)return true
  }
  return false
}

export function safe(s,v,previous){
  const a=v.pos,hit=v.room?hidden:barred,r=Math.hypot(a[0],a[2])
  if(a[1]<.12||(v.room?r>6.28||a[1]>=4:r<7.83&&a[1]<8))return false
  if(v.axis){
    const [l,r,sign]=v.axis
    const x=s.people[l],y=s.people[r]
    if(x&&y&&Math.hypot(x.x-y.x,x.z-y.z)>.05&&sign*side(x,y,a)<.02)return false
  }
  if(previous&&(hit(s,previous,a)||personInWay(s.people,previous,a,v.pov?v.name:null)))return false
  if(hit(s,a,v.target,v.station))return false
  if((v.detail||!v.cast.length)&&personInWay(s.people,a,v.target,v.pov?v.name:null))return false
  for(const b of v.cast){
    if(b.p.away||within(b.p)!==v.room||distance(a,b.eye)<1.2)return false
    if(personInWay(s.people,a,b.eye,b.n))return false
    for(const point of b.points)if(hit(s,a,point))return false
  }
  return true
}

// Fractional screen boxes use the renderer’s actual projection, including
// manual views, the stage and portrait camera. Ignore points behind the lens.
export function protectedAreas(s,project){
  const out=[]
  for(const n in s.people){
    const p=s.people[n]
    if(p.away||p.hidden)continue
    const b=body(s,n)
    for(const at of [b.eye,b.hand,b.left]){
      if(!at)continue
      const pt=project(...at)
      if(!pt)continue
      const r=at===b.eye?.19*b.size:.115,edge=project(at[0],at[1]+r,at[2])
      const dy=Math.max(.02,Math.abs((edge?.y??pt.y)-pt.y)),dx=dy*(globalThis.innerHeight/globalThis.innerWidth||.5625)
      if(pt.x+dx>0&&pt.x-dx<1&&pt.y+dy>0&&pt.y-dy<1)out.push([pt.x-dx,pt.y-dy,pt.x+dx,pt.y+dy])
    }
  }
  return out
}
