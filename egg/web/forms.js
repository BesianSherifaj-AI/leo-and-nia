import {cutsArena,land} from './places.js'
import {arenaSpace} from './arenaSite.js'
// Free shapes for building: any size, any angle, any place, each with its own true outline.
// A ball rolls down a ramp, a person walks through an arch and up a stair. Plain data in
// `s.forms`, metres, middle of the shape. Turn is to the right, tilt lifts the front, roll leans left.
import {denied} from './locks.js'
import {lookup as materialInfo} from './material-data.js'
import {compileSolid} from './solids.js'
const RAD=Math.PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const steps=h=>clamp(Math.round(h/.25),2,40)
// Every test works on the unit shape from -.5 to .5. The front looks north (-Z).
export const shapes={
  box:()=>true,
  ball:(u,v,t)=>u*u+v*v+t*t<=.25,
  tube:(u,v,t)=>u*u+t*t<=.25,
  cone:(u,v,t)=>Math.hypot(u,t)<=.5*(.5-v),
  pyramid:(u,v,t)=>Math.max(Math.abs(u),Math.abs(t))<=.5*(.5-v),
  dome:(u,v,t)=>u*u+t*t+(v+.5)*(v+.5)/4<=.25,
  ramp:(u,v,t)=>v<=-t,
  roof:(u,v)=>v+.5<=1-2*Math.abs(u),
  stairs:(u,v,t,f)=>v+.5<=Math.ceil((.5-t)*steps(f.h)-1e-6)/steps(f.h)+1e-9,
  arch:(u,v)=>!(Math.abs(u)<.34&&(v<.06||(u/.34)**2+((v-.06)/.3)**2<1)),
  ring:(u,v,t)=>((Math.hypot(u,v)-.4)/.1)**2+(t/.5)**2<=1
}
export const about={box:'plain block, wall, plate or beam',ball:'ball or egg',tube:'column, pipe or disc, stands upright',cone:'pointed round top',pyramid:'pointed square top',dome:'half ball',ramp:'slope, high at its front',roof:'gable roof, its ridge runs from front to back',stairs:'steps to walk up, high at the front',arch:'gate to walk through from front to back',ring:'upright ring, round gate or wheel'}
export const materials=['plain','wood','stone','brick','metal','glass','glow','cloth','grass','water']
export const colours={white:'#f4efe4',cream:'#ecdcb4',red:'#c8402f',orange:'#e8862e',yellow:'#f0c02e',green:'#4c9a4f',mint:'#9fd9b9',teal:'#1f8a86',blue:'#2f74c9',sky:'#8cc6ec',navy:'#2b3f73',purple:'#7e58b5',pink:'#e58fb0',brown:'#7c5335',tan:'#c99a62',gray:'#8b949a',black:'#2b2f36',silver:'#b9c1c7',gold:'#d9a93a'}
export const LIMIT=2400,SMALL=.04,BIG=24

// ---------- One shape ----------
const cache=new WeakMap(),bindings=new WeakMap()
const library=s=>s.work?.shelf||s.work?.solids
export function bindForms(s,forms=s.forms||[],strict=true){
  const shelf=library(s),batch=new Map()
  for(const f of forms)if(f.shape==='custom'){
    try{
      const solid=batch.get(f.ref)||compileSolid(shelf,f.ref)
      batch.set(f.ref,solid)
      if(bindings.get(f)!==solid){bindings.set(f,solid);cache.delete(f)}
    }catch(err){
      bindings.delete(f);cache.delete(f)
      if(strict)throw err
    }
  }
  return forms
}
export function copyFormBinding(from,to){
  if(bindings.has(from)&&from.ref===to.ref)bindings.set(to,bindings.get(from))
  return to
}
function vertex(f,R,p,i){
  const x=p[i]*f.w,y=p[i+1]*f.h,z=p[i+2]*f.d
  return [f.x+x*R[0]+y*R[1]+z*R[2],f.y+x*R[3]+y*R[4]+z*R[5],f.z+x*R[6]+y*R[7]+z*R[8]]
}
// Rotation matrix by rows, and the box that surely contains the shape.
export function frameOf(f){
  let m=cache.get(f);if(m&&m.k===f.turn+'/'+f.tilt+'/'+f.roll+'/'+f.w+'/'+f.h+'/'+f.d+'/'+f.x+'/'+f.y+'/'+f.z)return m
  const [a,b,c]=[-(f.turn||0)*RAD,(f.tilt||0)*RAD,(f.roll||0)*RAD],[A,B,C]=[a,b,c].map(Math.cos),[p,q,r]=[a,b,c].map(Math.sin)
  // turn about Y, then tilt about X, then roll about Z
  const R=[A*C+p*q*r,-A*r+p*q*C,p*B, B*r,B*C,-q, -p*C+A*q*r,p*r+A*q*C,A*B]
  const half=[0,1,2].map(i=>(Math.abs(R[i*3])*f.w+Math.abs(R[i*3+1])*f.h+Math.abs(R[i*3+2])*f.d)/2)
  m={k:f.turn+'/'+f.tilt+'/'+f.roll+'/'+f.w+'/'+f.h+'/'+f.d+'/'+f.x+'/'+f.y+'/'+f.z,R,lo:[f.x-half[0],f.y-half[1],f.z-half[2]],hi:[f.x+half[0],f.y+half[1],f.z+half[2]]}
  if(f.shape==='custom'&&bindings.has(f)&&(a||b||c)){
    const p=bindings.get(f).mesh().positions
    m.lo.fill(Infinity);m.hi.fill(-Infinity)
    for(let i=0;i<p.length;i+=3){
      const v=vertex(f,R,p,i)
      for(let j=0;j<3;j++){m.lo[j]=Math.min(m.lo[j],v[j]);m.hi[j]=Math.max(m.hi[j],v[j])}
    }
  }
  cache.set(f,m);return m
}
// Is this point inside? `pad` makes the shape thicker on every side.
const directions=[]
for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
  const l=Math.hypot(i,j,k)
  if(l)directions.push([i/l,j/l,k/l])
}
function local(f,R,x,y,z){
  return [(x*R[0]+y*R[3]+z*R[6])/f.w,(x*R[1]+y*R[4]+z*R[7])/f.h,(x*R[2]+y*R[5]+z*R[8])/f.d]
}
export function inside(f,x,y,z,pad=0){
  const {R,lo,hi}=frameOf(f)
  if(x<lo[0]-pad||x>hi[0]+pad||y<lo[1]-pad||y>hi[1]+pad||z<lo[2]-pad||z>hi[2]+pad)return false
  if(f.shape==='custom'){
    const shape=bindings.get(f)
    if(!shape)return false
    const [u,v,w]=local(f,R,x-f.x,y-f.y,z-f.z)
    if(shape.inside(u,v,w))return true
    return pad>0&&directions.some(([a,b,c])=>shape.inside(u+a*pad/f.w,v+b*pad/f.h,w+c*pad/f.d))
  }
  const a=x-f.x,b=y-f.y,c=z-f.z,u=(a*R[0]+b*R[3]+c*R[6])/(f.w+2*pad),v=(a*R[1]+b*R[4]+c*R[7])/(f.h+2*pad),t=(a*R[2]+b*R[5]+c*R[8])/(f.d+2*pad)
  return Math.abs(u)<=.5&&Math.abs(v)<=.5&&Math.abs(t)<=.5&&(shapes[f.shape]||shapes.box)(u,v,t,f)
}

// ---------- All shapes, found by place ----------
const SQUARE=2,tables=new WeakMap(),id=(i,j)=>i*4096+j
function table(s){
  let m=tables.get(s)
  if(!m||m.list!==s.forms||m.rev!==(s.formRev||0)||m.count!==s.forms.length||m.library!==library(s)){
    bindForms(s,s.forms,false)
    m={list:s.forms,rev:s.formRev||0,count:s.forms.length,library:library(s),map:new Map()}
    for(const f of s.forms){
      const {lo,hi}=frameOf(f)
      for(let i=Math.floor((lo[0]-.3)/SQUARE);i<=Math.floor((hi[0]+.3)/SQUARE);i++)for(let j=Math.floor((lo[2]-.3)/SQUARE);j<=Math.floor((hi[2]+.3)/SQUARE);j++){const k=id(i,j);if(!m.map.has(k))m.map.set(k,[]);m.map.get(k).push(f)}
    }
    tables.set(s,m)
  }
  return m
}
const none=[]
export const near=(s,x,z)=>s.forms?.length?table(s).map.get(id(Math.floor(x/SQUARE),Math.floor(z/SQUARE)))||none:none
export const formAt=(s,x,y,z,pad=0,skip)=>near(s,x,z).find(f=>f!==skip&&inside(f,x,y,z,pad))||null
// The highest surface here that lies at most `reach` above y. Something taller is a wall, not a floor.
export function topAt(s,x,z,y,reach=.55){
  let best=0
  for(const f of near(s,x,z)){
    const {lo,hi}=frameOf(f)
    if(x<lo[0]||x>hi[0]||z<lo[2]||z>hi[2]||lo[1]>y+reach||hi[1]<=best)continue
    if(f.shape==='custom'){
      const solid=bindings.get(f),up=Math.min(hi[1],y+reach),bottom=Math.max(best,lo[1])
      if(!solid||up<bottom||hi[1]>y+reach&&inside(f,x,up,z))continue
      const {R}=frameOf(f),p=local(f,R,x-f.x,up-f.y,z-f.z),delta=local(f,R,0,bottom-up,0)
      const t=solid.first(p,delta)
      if(t!==null)best=Math.max(best,up+t*(bottom-up))
      continue
    }
    let up=Math.min(hi[1]-1e-4,y+reach)
    if(hi[1]>y+reach&&inside(f,x,up,z))continue
    while(up>best&&!inside(f,x,up,z))up-=.05
    if(up<=best)continue
    let a=up,b=up+.05;for(let i=0;i<6;i++){const c=(a+b)/2;if(inside(f,x,c,z))a=c;else b=c}
    best=Math.max(best,Math.min(a,hi[1]))
  }
  return best
}
// How the ground leans here, for things that roll.
export function slope(s,x,z,y){
  if(!near(s,x,z).length)return null
  const e=.07,a=topAt(s,x+e,z,y,.1),b=topAt(s,x-e,z,y,.1),c=topAt(s,x,z+e,y,.1),d=topAt(s,x,z-e,y,.1),gx=(a-b)/(2*e),gz=(c-d)/(2*e)
  return Math.abs(gx)>1.6||Math.abs(gz)>1.6||!gx&&!gz?null:[gx,gz]
}

// ---------- Making and changing ----------
const num=(v,lo,hi,d)=>Number.isFinite(Number(v))&&v!==''&&v!==null?clamp(Number(v),lo,hi):d,fine=v=>Math.round(v*1000)/1000
export function checkForm(r){
  if(!r||r.shape!=='custom'&&!Object.hasOwn(shapes,r.shape))throw Error('There is no shape called '+String(r?.shape).slice(0,20)+'.')
  if(r.shape==='custom'){
    if(typeof r.ref!=='string'||!/^[\w-]{1,64}$/.test(r.ref))throw Error('A custom shape needs a saved reference.')
    for(const [k,lo,hi] of [['w',SMALL,BIG],['h',SMALL,BIG],['d',SMALL,BIG],['x',-land.edge,land.edge],['z',-land.edge,land.edge],['y',-10,40],['turn',-3600,3600],['tilt',-3600,3600],['roll',-3600,3600]]){
      if(r[k]!=null&&(!Number.isFinite(+r[k])||+r[k]<lo||+r[k]>hi))throw Error(k+' is '+r[k]+'. Use '+lo+' to '+hi+'.')
    }
  }
  const f={shape:r.shape,x:fine(num(r.x,-land.edge,land.edge,0)),y:fine(num(r.y,-10,40,0)),z:fine(num(r.z,-land.edge,land.edge,0)),w:fine(num(r.w,SMALL,BIG,.5)),h:fine(num(r.h,SMALL,BIG,.5)),d:fine(num(r.d,SMALL,BIG,.5)),
    turn:fine(num(r.turn,-3600,3600,0)%360),tilt:fine(num(r.tilt,-3600,3600,0)%360),roll:fine(num(r.roll,-3600,3600,0)%360),color:colours[r.color]?r.color:'white',mat:materials.includes(r.mat)?r.mat:materialInfo(r.mat)?.id||'plain'}
  for(const k of ['by','make','role','finish','line'])if(r[k]!==undefined&&r[k]!==null)f[k]=r[k]
  if(f.shape==='custom'){f.ref=r.ref;copyFormBinding(r,f)}
  return f
}
// Points spread over the skin of a shape, to see what it touches.
function skin(f,gap,n=4){
  const {R}=frameOf(f),out=[]
  if(f.shape==='custom'){
    const m=bindings.get(f)?.mesh()
    if(!m)return out
    const {positions:p,normals:v}=m,step=3*Math.max(1,Math.floor(p.length/4500))
    for(let i=0;i<p.length;i+=step){
      const q=vertex(f,R,p,i),a=v[i]/f.w,b=v[i+1]/f.h,c=v[i+2]/f.d,k=gap/Math.hypot(a,b,c)
      out.push(q.map((x,j)=>x+k*(a*R[j*3]+b*R[j*3+1]+c*R[j*3+2])))
    }
    return out
  }
  for(let i=0;i<=n;i++)for(let j=0;j<=n;j++)for(let k=0;k<=n;k++){
    if(i%n&&j%n&&k%n)continue
    const p=[(i/n-.5)*(f.w+gap*2),(j/n-.5)*(f.h+gap*2),(k/n-.5)*(f.d+gap*2)]
    out.push([f.x+p[0]*R[0]+p[1]*R[1]+p[2]*R[2],f.y+p[0]*R[3]+p[1]*R[4]+p[2]*R[5],f.z+p[0]*R[6]+p[1]*R[7]+p[2]*R[8]])
  }
  return out
}
// Whether a body stands where the shape would be.
export const covers=(f,p)=>[.25,.8,1.4].some(u=>inside(f,p.x,p.y+u,p.z,.17))
// A refusal in words, or nothing when it may stand there. `solid` tells whether something else is at a point.
export function whyNot(s,f,{solid,closed},free){
  if(s.forms.length>=LIMIT)return 'The land holds no more shapes. Take some away first.'
  if(f.shape==='custom')try{bindForms(s,[f])}catch(e){return e.message}
  const {lo,hi}=frameOf(f),lock=denied(s,f.by,{lo,hi});if(lock)return lock
  if(cutsArena(s,{lo,hi}))return arenaSpace(s,hi[0]-lo[0],hi[2]-lo[2])
  if(hi[1]<=.01)return 'It would be under the ground.'
  for(let x=lo[0];;x=Math.min(hi[0],x+.5)){for(let z=lo[2];;z=Math.min(hi[2],z+.5)){const w=closed(x,z);if(w&&!(f.role==='bridge'&&w==='the pond'&&lo[1]>=.08)&&(w!=='a tree'||lo[1]<3.5))return 'It would touch '+w+'.';if(z>=hi[2])break}if(x>=hi[0])break}
  const rests=n=>skin(f,.05,n).some(([x,y,z])=>solid(x,y,z)||formAt(s,x,y,z,.03,f))
  // Points a quarter of a metre apart also meet a thin wall under a wide roof.
  const close=Math.min(96,Math.ceil(Math.max(f.w,f.h,f.d)/.25))
  if(!free&&lo[1]>.08&&!rests(4)&&!(close>4&&f.shape!=='custom'&&rests(close))){
    // The other way round as well: a big shape may hold the corner of a small one, or touch it from outside.
    const mine=near(s,f.x,f.z).concat(near(s,lo[0],lo[2]),near(s,hi[0],hi[2]));if(!mine.some(o=>o!==f&&skin(o,.04).some(([x,y,z])=>inside(f,x,y,z,.03))))return 'It would float. It has to touch the ground or something that stands.'
  }
  for(const [n,p] of Object.entries(s.people))if(!p.away&&!p.ride&&covers(f,p))return n+' is standing there.'
  return ''
}
export function addForm(s,r,tools,free){
  s.forms??=[]
  const f=checkForm(r),why=whyNot(s,f,tools,free);if(why)return why
  // The same shape in the same place only changes its colour and material.
  const twin=near(s,f.x,f.z).find(o=>o.shape===f.shape&&o.ref===f.ref&&['x','y','z','w','h','d','turn','tilt','roll'].every(k=>Math.abs((o[k]||0)-(f[k]||0))<.005))
  if(twin){const reason=denied(s,f.by,null,twin.id);if(reason)return reason;Object.assign(twin,{color:f.color,mat:f.mat});if(f.finish)twin.finish=f.finish;s.forms[s.forms.indexOf(twin)]=copyFormBinding(twin,{...twin});s.formRev=(s.formRev||0)+1;return twin}
  f.id='f'+(s.formId=(s.formId||0)+1);s.forms.push(f);s.formRev=(s.formRev||0)+1
  return f
}
export function dropForm(s,id,who='You'){const i=(s.forms||[]).findIndex(f=>f.id===id);if(i<0||s.locks&&denied(s,who,frameOf(s.forms[i]),id))return null;s.formRev=(s.formRev||0)+1;return s.forms.splice(i,1)[0]}
export function formsIn(s,box){return (s.forms||[]).filter(f=>f.x>=box.x0&&f.x<=box.x1&&f.y>=box.y0&&f.y<=box.y1&&f.z>=box.z0&&f.z<=box.z1)}
// Distance from a person to the nearest side, so a long wall can be placed from its end.
export function distanceTo(f,p){const {lo,hi}=frameOf(f);return Math.hypot(Math.max(lo[0]-p.x,0,p.x-hi[0]),Math.max(lo[2]-p.z,0,p.z-hi[2]))}

// Which pieces of a design hang in the air. Everything that touches, corners count too, holds together,
// and something of it has to reach the ground. Returns the loose blocks and shapes.
export function hanging(cells,forms,ground=0){
  const U=.5,id=(x,y,z)=>x+','+y+','+z,at=new Map(cells.map(c=>[id(c[0],c[1],c[2]),c])),boxes=forms.map(f=>frameOf(f)),held=new Map(),fixed=new Set(),todo=[]
  const span=(b,i)=>[Math.floor((b.lo[i]-.05)/U),Math.floor((b.hi[i]+.05)/U)]
  const samples=new Map()
  function points(f){
    if(!samples.has(f))samples.set(f,skin(f,0))
    return samples.get(f)
  }
  function joins(a,b){
    if(a.shape!=='custom'&&b.shape!=='custom')return true
    return points(a).some(p=>inside(b,...p,.06))||points(b).some(p=>inside(a,...p,.06))
  }
  function onCell(f,c){
    for(let x=0;x<=2;x++)for(let y=0;y<=2;y++)for(let z=0;z<=2;z++)
      if(inside(f,(c[0]+x/2)*U,(c[1]+y/2)*U,(c[2]+z/2)*U,.05))return true
    return points(f).some(p=>p.every((v,i)=>v>=c[i]*U-.05&&v<=(c[i]+1)*U+.05))
  }
  const touching=boxes.map((b,i)=>{
    const [x0,x1]=span(b,0),[y0,y1]=span(b,1),[z0,z1]=span(b,2),out=[]
    if((x1-x0+1)*(y1-y0+1)*(z1-z0+1)>at.size){for(const c of cells)if(c[0]>=x0&&c[0]<=x1&&c[1]>=y0&&c[1]<=y1&&c[2]>=z0&&c[2]<=z1)out.push(c)}
    else for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(let z=z0;z<=z1;z++){const c=at.get(id(x,y,z));if(c)out.push(c)}
    return forms[i].shape==='custom'?out.filter(c=>onCell(forms[i],c)):out
  })
  touching.forEach((list,i)=>{for(const c of list){if(!held.has(c))held.set(c,[]);held.get(c).push(i)}})
  const hold=k=>{if(!fixed.has(k)){fixed.add(k);todo.push(k)}}
  for(const c of cells)if(c[1]<=ground)hold(c)
  boxes.forEach((b,i)=>{if(b.lo[1]<=ground*U+.08)hold(i)})
  while(todo.length){
    const k=todo.pop()
    if(typeof k==='number'){
      touching[k].forEach(hold);const a=boxes[k]
      boxes.forEach((b,i)=>{if(!fixed.has(i)&&[0,1,2].every(q=>a.lo[q]<=b.hi[q]+.06&&b.lo[q]<=a.hi[q]+.06)&&joins(forms[k],forms[i]))hold(i)})
    }else{
      for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++){const c=at.get(id(k[0]+x,k[1]+y,k[2]+z));if(c)hold(c)}
      for(const i of held.get(k)||[])hold(i)
    }
  }
  return {cells:cells.filter(c=>!fixed.has(c)),forms:forms.filter((f,i)=>!fixed.has(i))}
}
