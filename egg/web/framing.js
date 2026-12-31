import {eyePoint} from './motion/eyes.js'
import {stirPot} from './motion/stir.js'
// Geometry shared by the live camera, its viewfinder and the edit checks.
import {solids,surfaces,pots,boardSpots,lots,plot,trees,treeMask} from './places.js'
import {B} from './grid.js'
import {formAt} from './forms.js'
import {cellPoint} from './build.js'
import {gazeAngles} from './express.js'
import {deskSolid} from './deskstations.js'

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
  const margin=box.clearance??.15
  for(let i=0;i<3;i++){
    const x=a[i],d=b[i]-x,l=box[i],r=box[i+3]
    if(x<l-margin||x>r+margin)near=false
    if(!d){if(x<l||x>r)hi=-1;continue}
    const u=(l-x)/d,v=(r-x)/d
    lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))
  }
  return near||lo<=hi
}
const box=(x,z,rx,rz,top,bottom=0)=>[x-rx-.035,bottom-.035,z-rz-.035,x+rx+.035,top+.035,z+rz+.035]
const furniture=[...Object.entries(solids),...Object.entries(surfaces)].filter(([name])=>name!=='nia computer').map(([station,t])=>Object.assign(box(t.x,t.z,t.rx,t.rz,station==='piano'?.74:t.top),{station}))
// Somebody at a desk is filmed past their own screens from the chair side. From the other side
// the backs of those screens are a wall: `back` is where that side begins.
const screens=(station,x,z,main)=>[box(main,z,.036,.48,1.34,.86),
  // The upright second screen stands beside the main one (computer.glb, "portrait").
  box(x-.13,z+.538,.07,.155,1.4,.84)].map(q=>Object.assign(q,{station,back:q[3]}))
// The lamp on a desk: its head hangs at eye level beside the lens, so it counts for shots of
// somebody at that desk too. The case below carries the arm of the lamp.
const deskLamp=(x,z)=>[box(x-.03,z-.595,.2,.24,1.46,.78),box(x+.065,z-.45,.08,.12,1.6,1.3)]
furniture.push(Object.assign(box(-5.61,.9,.19,.81,1.29),{station:'piano'}),...screens('computer',solids.computer.x,solids.computer.z,-6.105),...pots.flatMap(([x,z,h])=>[
  box(x,z,.34,.34,.68),box(x,z,.4,.46,.8+h,.97)
]),box(-5.05,-2.75,.22,.22,1.91,1.52),box(-4.96,-1.15,.065,.25,1.06,.47),
  box(-5,3.71,.52,.52,.95),Object.assign(box(-4.267,4.522,.46,.46,.83),{station:'drums'}),
  box(-1.19,6.16,.54,.23,.98),box(-5.76,2.24,.23,.43,1.17),
  box(4.95,-3.05,.43,.35,2.96,2.13),
  ...deskLamp(solids.computer.x,solids.computer.z))
// The lens stays inside the glazing. Include the folds beside the posts.
for(let i=0;i<24;i++){
  const a=i*Math.PI/12
  furniture.push(box(6.96*Math.sin(a),6.96*Math.cos(a),.065,.065,3.8))
}
for(const i of [1.5,5.5,8.5,-1.5,-5.5,-8.5]){
  const a=i*Math.PI/12,k=-Math.sign(i)*.354
  furniture.push(box(6.74*Math.sin(a)+k*Math.cos(a),6.74*Math.cos(a)-k*Math.sin(a),.34,.34,2.3))
}
// boardAt in outside.js builds both frames in the same local coordinates.
const panels=[box(0,-4.435,2.16,.185,2.82,.48),box(0,-4.195,1.68,.05,2.8,2.75)]
panels[0].clearance=.04
const scenery=[...panels,...furniture]
const deskBoxes=new WeakMap()
function niaScenery(s,includePanels=false){
  const at=s.pcs?.nia&&deskSolid('nia',s)
  if(!at)return includePanels?scenery:furniture
  if(!deskBoxes.has(at)){
    // The same desk as Leo's, with the same lamp: the case and the lamp are in the way for everybody.
    const extras=[Object.assign(box(at.x,at.z,at.rx,at.rz,at.top),{station:'nia computer'}),
      ...screens('nia computer',at.x,at.z,at.x-.1546),...deskLamp(at.x,at.z)]
    deskBoxes.set(at,{furniture:[...furniture,...extras],scenery:[...scenery,...extras]})
  }
  return deskBoxes.get(at)[includePanels?'scenery':'furniture']
}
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
function blockedCells(cells,pos,d){
  // Visit every crossed half-metre cell. A fixed step skips corners of thin walls.
  const cell=pos.map(x=>Math.floor(x/B)),step=d.map(Math.sign)
  const next=cell.map((v,i)=>step[i]?((v+(step[i]>0?1:0))*B-pos[i])/d[i]:Infinity)
  for(let t=0;t<=1;){
    if(cells[cell.join(',')])return true
    const i=next[0]<next[1]?(next[0]<next[2]?0:2):(next[1]<next[2]?1:2)
    t=next[i];cell[i]+=step[i];next[i]+=B/Math.abs(d[i])
  }
  return false
}
export function hidden(s,pos,target,station){
  const cells=s.blocks||s.grid?.cells
  if(cells&&blockedCells(cells,pos,target.map((x,i)=>x-pos[i])))return true
  if(panels.some(q=>crosses(pos,target,q))||niaScenery(s).some(q=>crosses(pos,station&&q.station===station?pos:target,q)))return true
  if(s.plot?.cells&&crosses(pos,target,box(plot.x,plot.z,plot.half,plot.half,plot.size*plot.cells))){
    for(let i=0;i<s.plot.done&&i<s.plot.cells.length;i++)if(crosses(pos,target,cellBox(s.plot.cells[i],false)))return true
  }
  return false
}
// Typical lenses only see the trees in one neighbourhood. The cache
// holds indices so a newly felled tree disappears immediately.
const groves=new Map()
function grove(pos,length){
  if(length>8)return trees.keys()
  const x=Math.floor(pos[0]/8),z=Math.floor(pos[2]/8),key=x+z*1024
  if(!groves.has(key)){
    const local=[]
    trees.forEach((t,i)=>{
      if(Math.abs(t.x-x*8-4)<15&&Math.abs(t.z-z*8-4)<15)local.push(i)
    })
    groves.set(key,local)
  }
  return groves.get(key)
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
  if(blockedCells(cells,pos,d))return true
  const felled=treeMask(s),flat=d[0]*d[0]+d[2]*d[2]||1
  const foot=clamp(-(pos[0]*d[0]+pos[2]*d[2])/flat,0,1)
  if(Math.hypot(pos[0]+d[0]*foot,pos[2]+d[2]*foot)<7.1&&pos[1]+d[1]*foot<7.8)return true
  for(const i of grove(pos,l)){
    const t=trees[i]
    if(Math.abs(t.x-pos[0])>l+2||Math.abs(t.z-pos[2])>l+2||felled.includes(i))continue
    const u=clamp(((t.x-pos[0])*d[0]+(t.z-pos[2])*d[2])/flat,0,.93),off=Math.hypot(pos[0]+d[0]*u-t.x,pos[2]+d[2]*u-t.z),y=pos[1]+d[1]*u
    if(y<t.h+.4&&off<(y>t.h*.42?t.h*.5:.3))return true
  }
  return false
}

// Keep the face witnesses in head space. A resident can sit, bend or lie
// well outside a vertical column over the middle of the feet.
export function body(s,n){
  const p=s.people[n],size=s.cast?.[n]?.look?.size||p.size||1
  const at=eyePoint(s,n),eye=point(at),aim=gazeAngles(p,at)
  const u=Math.sin(aim.headYaw),v=Math.cos(aim.headYaw)
  const co=Math.cos(aim.headPitch),si=Math.sin(aim.headPitch)
  function upper(x,y,z=0){
    const back=y*si+z*co
    return [at.x+size*(x*v-back*u),at.y+size*(y*co-z*si),at.z+size*(x*u+back*v)]
  }
  const tilt=(p.face?.head?.tilt||0)*Math.PI/180
  const eyeX=.032*Math.cos(tilt),eyeY=.032*Math.sin(tilt)
  return {n,p,size,eye,yaw:aim.headYaw,pitch:aim.headPitch,look:aim.yaw,hand:point(p.hand),left:point(p.left),
    eyes:[upper(-eyeX,-eyeY),upper(eyeX,eyeY)],
    points:[eye,upper(0,0,.155),upper(-.196,-.267,.14),upper(.196,-.267,.14),
      upper(.105,.015,.075),upper(-.105,.015,.075),upper(0,.14,.075),upper(0,-.125,.075),
      upper(-.212,-.29,.14),upper(.212,-.29,.14)]}
}

// A narrow upright can mask just one eye. Even the subject's own
// workstation is opaque here, including the rim of a monitor.
export function eyesClear(s,b,pos){
  const hit=within(b.p)?hidden:barred
  return !hit(s,pos,b.eyes[0])&&!hit(s,pos,b.eyes[1])
}

// Close to a head a missed centre ray is not enough clearance for the lens.
function personInWay(people,a,b,except,partners){
  const dx=b[0]-a[0],dz=b[2]-a[2],flat=dx*dx+dz*dz||1
  for(const n in people){
    const p=people[n]
    if(n===except||p.away||p.hidden||partners?.some(q=>q.n===n))continue
    const t=clamp(((p.x-a[0])*dx+(p.z-a[2])*dz)/flat,0,1)
    if(except&&(t===1||p.x===people[except]?.x&&p.z===people[except]?.z))continue
    const y=a[1]+(b[1]-a[1])*t-(p.y||0),h=(1.6-(p.crouch||0))*(p.size||1)
    if(y<0||y>h+.21)continue
    const r=(y>h-.18?.225:.285)+(t<.25?.1:0)
    if((p.x-a[0]-dx*t)**2+(p.z-a[2]-dz*t)**2<r*r)return true
  }
  return false
}

// Use the shooting lens, not a top down radius. A leaf at the lens and a
// distant head can spoil the same frame for quite different reasons.
function viewfinder(v){
  const {pos:a,target:t}=v,x=t[0]-a[0],y=t[1]-a[1],z=t[2]-a[2]
  const d=Math.hypot(x,y,z),l=Math.hypot(x,z)||1,c=-z/l,u=x/l
  const h=10.125/v.mm,w=h*(v.aspect||16/9)
  function project(p){
    const i=p[0]-a[0],j=p[1]-a[1],k=p[2]-a[2],depth=(x*i+y*j+z*k)/d
    return [(i*c+k*u)/depth,(j*d-y*depth)/(l*depth),depth]
  }
  function ray(i,j,depth){
    const dx=w*i,dy=h*j
    return [a[0]+depth*(x/d+c*dx-u*y/d*dy),a[1]+depth*(y+l*dy)/d,a[2]+depth*(z/d+u*dx+c*y/d*dy)]
  }
  return {d,w,h,project,ray}
}
const features=[[-5.05,1.68,-2.75,.22],[4.95,2.55,-3.05,.42],[5.6,1.44,-.75,.21],
  ...pots.map(([x,z,h])=>[x,.56+h*.77,z,.46])]
function separate(s,v,f){
  const b=v.cast.find(b=>b.n===v.name)||v.cast[0]
  if(!b||v.overhead)return true
  const [x,y,z]=f.project(b.eye)
  const gap=.27*b.size/z
  for(const n in s.people){
    const p=s.people[n]
    if(p.away||p.hidden||n===b.n||p.x===b.p.x&&p.z===b.p.z)continue
    const [i,j,d]=f.project(body(s,n).eye)
    // During an embrace the projected heads intentionally sit side by side.
    const paired=v.mode==='paired'&&v.cast.some(q=>q.n===n)
    if(d>0&&Math.hypot(i-x,j-y)<(paired?0:Math.max(gap,.25/d)))return false
    if(v.cast.length===1&&v.type!=='reverse'&&d>.1&&Math.abs(i)<f.w+.035/d&&
      j+.13/d>f.h&&j-.64/d<f.h)return false
    if(v.cast.length===1&&v.type!=='reverse'&&d<z*.85){
      if(d>.1&&Math.abs(i)<f.w+.14/d&&Math.abs(j)<f.h+.18/d)return false
      const chest=(p.y||0)+1.16-(p.crouch||0)
      const [u,t,r]=f.project([p.x,chest,p.z])
      if(r>.05&&Math.abs(u)<f.w+.23/r&&Math.abs(t)<f.h+.36/r)return false
    }
  }
  if(v.room&&v.cast.length===1&&v.k&&v.k!=='watch')for(const p of features){
    const [i,j,d]=f.project(p)
    if(d>z&&Math.hypot(i-x,j-y)<.13*b.size/z+p[3]/d)return false
  }
  return true
}

// Foreground occupies at most two of twenty four cells. The outline checks
// below are independent of this allowance. Only soft peripheral edges qualify.
function clearFrame(s,v,f,hit){
  const a=v.pos,d=f.d,far=d*(v.type==='gallery'?.67:v.detail?.89:.8)
  let boxes
  if(v.room){
    const pad=far*Math.hypot(f.w,f.h)+.06
    boxes=[]
    for(const q of niaScenery(s,true)){
      // Their own desk belongs in the picture, the back of their own screens does not.
      if(v.station&&q.station===v.station&&!(a[0]<q.back)||v.type==='paper'&&q.station==='tray')continue
      if(q[0]>Math.max(a[0],v.target[0])+pad||q[3]<Math.min(a[0],v.target[0])-pad||
         q[2]>Math.max(a[2],v.target[2])+pad||q[5]<Math.min(a[2],v.target[2])-pad||
         q[1]>Math.max(a[1],v.target[1])+pad||q[4]<Math.min(a[1],v.target[1])-pad)continue
      boxes.push(q)
    }
    if(!boxes.length&&!s.plot?.done)return true
  }
  let count=0
  for(let j=-3;j<=3;j+=2)for(let i=-5;i<=5;i+=2){
    const end=f.ray(i/6,j/4,far)
    let occupied=false
    if(!v.room||s.plot?.done)occupied=hit(s,a,end,v.station)
    else for(const q of boxes)if(crosses(a,end,q)){occupied=true;break}
    if(occupied&&(v.interview?++count>5:!v.soft||v.detail||d>4.8||++count>2))return false
  }
  return true
}
function cropped(s,v,f){
  if(!v.detail||v.pov||v.hand&&v.aspect<1&&v.offset||v.type==='above'&&v.k==='music'||v.type==='shoulder'||v.type==='paper'||v.type==='gallery'||v.type==='valley')return false
  for(const n in s.people){
    const p=s.people[n]
    if(p.away||p.hidden)continue
    const b=body(s,n),head=f.project(b.eye)
    if(head[2]>0&&Math.abs(head[0])<f.w&&Math.abs(head[1])+.12/head[2]<f.h)continue
    if(v.hand&&['guitar','build','workshop','garden','drums','draw'].includes(v.k)&&head[2]>0&&Math.abs(head[0])<f.w+.09/head[2]&&Math.abs(head[1])<f.h+.11/head[2])return true
    // The stirring hand passes in front of the cook's chest throughout
    // the circle. A torso behind the spoon belongs in this detail.
    if((v.counter||v.hand)&&v.k==='cook'&&n===v.name&&head[2]>.02&&Math.abs(head[1])>f.h+.14/head[2])continue
    for(const drop of [.3,.54,.76]){
      const [x,y,d]=f.project([p.x,b.eye[1]-drop*b.size,p.z])
      if(d>.02&&Math.abs(x)<f.w+.09/d&&Math.abs(y)<f.h+.07/d)return true
    }
  }
  return false
}

export function background(v){
  if(!v.room||v.detail||v.cast.length!==1)return 0
  const a=v.pos,e=v.cast[0].eye
  const back=mix(a,e,1+10/distance(a,e))
  return panels.some(q=>crosses(e,back,q))?1:0
}


export function safe(s,v,previous,tracking=false){
  const a=v.pos,hit=v.room?hidden:barred,r=Math.hypot(a[0],a[2])
  if(v.interview&&a[1]-v.target[1]>Math.hypot(a[0]-v.target[0],a[2]-v.target[2])*.21255)return false
  // Only the low kitchen marks fit in the clear bay between the stove
  // and the glass at radius 7. Keep the full wall margin everywhere else.
  if(v.room&&r>6.28){
    if(r>6.79||!v.interview||a[1]>1.7||Math.hypot(a[0]-stirPot.x,a[2]-stirPot.z)>1.4)return false
    if(v.station!=='kitchen'&&!v.axis?.some(n=>s.people[n]?.action?.op==='cook'))return false
  }
  if(a[1]<.12||(v.room?a[1]>=4:r<7.83&&a[1]<8))return false
  if(v.axis){
    const [l,r,sign]=v.axis
    const x=s.people[l],y=s.people[r]
    if(x&&y&&Math.hypot(x.x-y.x,x.z-y.z)>.05&&sign*side(x,y,a)<.02)return false
  }
  if(previous&&(hit(s,previous,a)||personInWay(s.people,previous,a,v.pov||v.stride?v.name:null)))return false
  if(hit(s,a,v.target,v.station))return false
  if((v.detail||!v.cast.length)&&personInWay(s.people,a,v.target,v.pov||v.stride?v.name:null))return false
  const f=viewfinder(v)
  if(v.foreground&&!v.foreground.some(p=>{
    const [x,y,d]=f.project(p)
    return d>.1&&Math.abs(x)<f.w&&Math.abs(y)<f.h&&!hit(s,a,p)
  }))return false
  if(v.props?.some(p=>{
    const [x,y,d]=f.project(p)
    return d<=0||Math.abs(x)>f.w||Math.abs(y)>f.h||hit(s,a,p)||personInWay(s.people,a,p)
  }))return false
  // A passer-by in the background or a lamp just behind a moving
  // shoulder should not force a cut. The eye and body rays below still apply.
  if((!tracking&&!separate(s,v,f))||cropped(s,v,f))return false
  for(const b of v.cast){
    if(b.p.away||within(b.p)!==v.room||distance(a,b.eye)<(v.interview&&(v.compact||v.mm<=41)?.9:v.type==='medium'&&v.mm<=33?.89:1.2))return false
    const [ex,ey,depth]=f.project(b.eye)
    if(v.type&&(depth<=0||Math.abs(ex)+.091*b.size/depth>f.w||Math.abs(ey)+.11*b.size/depth>f.h))return false
    if(v.interview){
      const [,top,d]=f.project(b.points[6])
      if(top+.012/d>f.h)return false
    }
    if(personInWay(s.people,a,b.eye,b.n,v.mode==='paired'?v.cast:null))return false
    if(!eyesClear(s,b,a))return false
    for(const point of b.points)if(hit(s,a,point,v.interview?v.station:null))return false
    for(const p of [b.hand,b.left])if(p){
      const [x,y,d]=f.project(p)
      if(d>0&&Math.abs(x)<f.w+.06/d&&Math.abs(y)<f.h+.06/d&&hit(s,a,p,v.k==='music'?'piano':v.k==='print'?'fabricator':v.station))return false
    }
  }
  if(v.type==='gallery'){
    const [x,y,z]=v.target,r=Math.hypot(x,z)
    for(const i of [-.51,.51])for(const j of [-.28,.35]){
      if(hit(s,a,[x+i*z/r,y+j,z-i*x/r]))return false
    }
  }
  if(v.hand||v.type==='screen'){
    for(const i of [-.76,.76])for(const j of [-.66,.66]){
      if(hit(s,a,f.ray(i,j,f.d*.91),v.station))return false
    }
  }
  return clearFrame(s,v,f,hit)
}

// Fractional screen boxes use the renderer’s actual projection, including
// manual views, the stage and portrait camera. Ignore points behind the lens.
export function protectedAreas(s,project,aspect=globalThis.innerWidth/globalThis.innerHeight||16/9){
  const out=[]
  for(const n in s.people){
    const p=s.people[n]
    if(p.away||p.hidden)continue
    const b=body(s,n)
    // A vertical offset disappears when looking straight down. Project
    // the crown, jaw, temples and rear of the head in its own orientation.
    const bounds=[Infinity,Infinity,-Infinity,-Infinity]
    for(const index of [0,1,4,5,6,7]){
      const q=project(...b.points[index])
      if(!q)continue
      bounds[0]=Math.min(bounds[0],q.x);bounds[1]=Math.min(bounds[1],q.y)
      bounds[2]=Math.max(bounds[2],q.x);bounds[3]=Math.max(bounds[3],q.y)
    }
    const pad=Math.max(.019,(bounds[3]-bounds[1])*.21,(bounds[2]-bounds[0])*aspect*.21)
    const add=(x,y,r,t)=>{
      if(r>0&&x<1&&t>0&&y<1)out.push([x,y,r,t])
    }
    add(bounds[0]-pad/aspect,bounds[1]-pad,bounds[2]+pad/aspect,bounds[3]+pad*.72)
    for(const at of [b.hand,b.left]){
      if(!at)continue
      const motor=at===b.hand?p.motor?.right:p.motor?.left
      if(motor&&!motor.busy&&!p.action&&!p.held&&!p.heldLeft&&!p.gesture?.left&&!p.gesture?.right&&
          at[1]<(p.y||0)+.93*b.size&&!p.seated&&!p.ground)continue
      const pt=project(...at)
      if(!pt)continue
      let dy=.024
      for(let i=0;i<3;i++){
        const edge=at.slice()
        edge[i]+=.12*b.size
        const q=project(...edge)
        if(q)dy=Math.max(dy,Math.hypot((q.x-pt.x)*aspect,q.y-pt.y))
      }
      let x0=pt.x,x1=pt.x,y0=pt.y,y1=pt.y
      // Reserve the entire stir, even when the spoon is at the far edge.
      // The shaft moves 78 percent of the bowl's 46 mm turning radius.
      if(at===b.hand&&p.action?.op==='cook'&&p.action.spoon){
        for(const x of [-.036,.036])for(const z of [-.036,.036]){
          const edge=project(stirPot.x-.074+x,stirPot.y+.256,stirPot.z-.071+z)
          if(!edge)continue
          x0=Math.min(x0,edge.x);x1=Math.max(x1,edge.x)
          y0=Math.min(y0,edge.y);y1=Math.max(y1,edge.y)
        }
      }
      add(x0-dy/aspect,y0-dy,x1+dy/aspect,y1+dy)
    }
  }
  return out
}

// The palm centres and the working end of the tool are distinct witnesses.
// Widen a moving insert before either hand leaves the viewfinder. Keep the
// original working distance and only pull back at the widest lens.
export function fitWork(s,v){
  if(!v.detail||!v.name||!['keys','hands','above','paper','shoulder','screen'].includes(v.type))return
  const p=s.people[v.name]
  // Bare preview snapshots can lack solved palms. Keep their authored lens.
  if(!p?.hand||!p.left||!p.motor?.right||!p.motor?.left)return
  const f=viewfinder(v),hands=[p.hand,p.left]
  let coverage=1
  for(const h of [p.motor?.left,p.motor?.right])if(h?.stick||h?.nib?.tip)hands.push(h.stick||h.nib.tip)
  for(const hand of hands){
    const [x,y,d]=f.project(point(hand))
    if(d<.04)continue
    coverage=Math.max(coverage,(Math.abs(x)+.078/d)/f.w,(Math.abs(y)+.085/d)/f.h)
  }
  const mm=v.mm/coverage
  if(mm<24){
    const pull=Math.min(3,24/mm)
    v.pos=mix(v.target,v.pos,pull)
  }
  v.mm=Math.max(24,mm)
  v.fov=fov(v.mm)
}

// The name above a head is part of the picture. Panels of the stream keep off it like off a face.
// `tags` are the visible name sprites: {at:[x,y,z] centre, height in metres, ratio width/height}.
export function tagAreas(tags,project,aspect=globalThis.innerWidth/globalThis.innerHeight||16/9){
  const out=[]
  for(const tag of tags||[]){
    const [x,y,z]=tag.at,centre=project(x,y,z),top=project(x,y+tag.height/2,z)
    if(!centre||!top)continue
    const h=Math.abs(centre.y-top.y),w=h*tag.ratio/aspect
    if(!(h>0)||centre.x+w<=0||centre.x-w>=1||centre.y+h<=0||centre.y-h>=1)continue
    out.push([centre.x-w,centre.y-h,centre.x+w,centre.y+h])
  }
  return out
}
