// Power for the block world, ten steps a second. Wires carry it, torches turn it around,
// repeaters delay it, and lamps, doors, pistons, motors, fans and launchers use it.
import {B,TOP,kinds,dirs,index,cell,put,touch,key,spot,middle,isSolid,sound,solidAt,floorAt} from './grid.js'
import {recordHearing} from './mind-details.js'
import {react} from './blockkit.js'
import {section} from './blockcatalog.js'
import {lots} from './places.js'

// The part that runs programs is put in from outside, see chips.js.
export const hooks={chip:null}
const STEP=.1,PUSH=12,GROUP=120
const back=d=>[2,3,0,1,5,4][d]
const flat=[0,1,2,3]
const at=(k,d,n=1)=>{const [x,y,z]=spot(k),[a,b,c]=dirs[d];return key(x+a*n,y+b*n,z+c*n)}
const here=(s,k)=>cell(s,...spot(k))
const conducts=c=>c&&kinds[c[0]].solid&&!kinds[c[0]].part&&kinds[c[0]].clear===undefined

// Which cells give power right now, how strong, and to which side.
function feeds(c,d){
  if(kinds[c[0]]?.chip)return c[7]?.[d]||0
  switch(c[0]){
    case 'dial':return c[2]
    case 'compare':case 'counter':case 'toggle':return d===c[1]&&(c[0]==='counter'?!!c[6]:!!c[2])
    case 'chip':return c[7]?.[d]||0
    case 'lever':case 'button':case 'plate':case 'sensor':case 'daylight':case 'clock':case 'battery':return !!c[2]
    case 'torch':return !!c[2]&&d!==5
    case 'repeater':case 'and':return !!c[2]&&d===c[1]
    case 'observer':return !!c[2]&&d===back(c[1])
  }
  return false
}
// Most sources are fully on or off. Dials and chips give a number.
const amount=v=>v===true?15:Math.max(0,Math.min(15,Number(v)||0))
// Strong power reaches through a plain block, for example a lever on the other side of a wall.
function field(s,m){
  const wires=new Map(),strong=new Set(),weak=new Set(),queue=[]
  for(const k of m.parts){
    const c=here(s,k)
    if(!c||kinds[c[0]].part==='use')continue
    for(let d=0;d<6;d++){
      const give=amount(feeds(c,d));if(!give)continue
      const t=at(k,d),q=here(s,t)
      if(q?.[0]==='wire'){if((wires.get(t)||0)<give){wires.set(t,give);queue.push(t)}}
      else if(conducts(q)&&(['repeater','and','observer'].includes(c[0])||c[0]==='torch'&&d===4||['lever','button','plate'].includes(c[0])&&d===5||c[0]==='lever'||c[0]==='button'))strong.add(t)
    }
  }
  for(const k of strong)for(let d=0;d<6;d++){const t=at(k,d);if(here(s,t)?.[0]==='wire'&&(wires.get(t)||0)<15){wires.set(t,15);queue.push(t)}}
  for(let i=0;i<queue.length;i++){
    const k=queue[i],level=wires.get(k)
    if(level<=1)continue
    for(const n of wireNeighbours(s,k))if((wires.get(n)||0)<level-1){wires.set(n,level-1);queue.push(n)}
  }
  for(const k of wires.keys()){const under=at(k,5);if(conducts(here(s,under)))weak.add(under);for(const d of flat){const t=at(k,d);if(conducts(here(s,t)))weak.add(t)}}
  return {wires,strong,weak}
}
function wireNeighbours(s,k){
  const out=[],roof=isSolid(here(s,at(k,4)))
  for(const d of flat){
    const t=at(k,d),c=here(s,t)
    if(c?.[0]==='wire'){out.push(t);continue}
    // Up a step when nothing covers this wire, and down a step when nothing covers that one.
    if(isSolid(c)){if(!roof){const u=at(t,4);if(here(s,u)?.[0]==='wire')out.push(u)}}
    else{const l=at(t,5);if(here(s,l)?.[0]==='wire')out.push(l)}
  }
  return out
}
// Is this cell powered from one side, or from any side?
function gets(s,f,k,d){
  const t=at(k,d),c=here(s,t)
  if(!c)return 0
  if(c[0]==='wire')return f.wires.get(t)||0
  const give=amount(feeds(c,back(d)));if(give)return give
  return f.strong.has(t)||f.weak.has(t)?15:0
}
const any=(s,f,k,skip=-1)=>{for(let d=0;d<6;d++)if(d!==skip&&gets(s,f,k,d))return true;return false}
const most=(s,f,k,skip=-1)=>{let v=0;for(let d=0;d<6;d++)if(d!==skip)v=Math.max(v,gets(s,f,k,d));return v}

// Machines that nothing could ever switch on, because no source is connected to them.
const needs=new Set(['lamp','motor','fan','belt','piston','sticky','launcher','rocket'])
export function cutOff(s,m){
  const out=[]
  for(let y=0;y<TOP;y++)for(let z=0;z<m.d;z++)for(let x=0;x<m.w;x++){
    const first=key(m.x+x,y,m.z+z),c=here(s,first);if(!c||!needs.has(c[0]))continue
    const seen=new Set([first]);let found=false
    for(const k of seen){
      if(found||seen.size>3000)break
      const from=here(s,k),wire=from?.[0]==='wire',plain=k!==first&&conducts(from)
      const next=[0,1,2,3,4,5].map(d=>at(k,d));if(wire)next.push(...wireNeighbours(s,k))
      for(const t of next){
        const q=here(s,t);if(!q)continue
        if(kinds[q[0]].part==='source'||q[0]==='torch'||q[0]==='observer'){found=true;break}
        if(q[0]==='wire'||kinds[q[0]].part==='gate'||conducts(q)&&!plain)seen.add(t)
      }
    }
    if(!found&&seen.size<=3000)out.push([c[0],x,y,z])
  }
  return out
}
function movable(s,c){return c&&!kinds[c[0]].chip&&!['head','door','battery'].includes(c[0])&&!((c[0]==='piston'||c[0]==='sticky')&&c[2])}
// Blocks in front of a piston move together, and people on the way are carried along.
function shove(s,from,d,n=1){
  const line=[]
  for(let i=0;;i++){
    const k=at(from,d,i),c=here(s,k)
    if(!c||!kinds[c[0]].solid&&c[0]!=='wire')break
    if(!movable(s,c)||line.length>=PUSH||line.reduce((kg,[,q])=>kg+(kinds[q[0]].weight||1),kinds[c[0]].weight||1)>120)return false
    line.push([k,c])
  }
  const last=spot(at(from,d,line.length))
  if(last[1]<0||last[1]>=TOP)return false
  for(let i=line.length-1;i>=0;i--){const [k,c]=line[i];put(s,...spot(k),null);put(s,...spot(at(k,d)),c)}
  const [dx,dy,dz]=dirs[d]
  for(let i=0;i<=line.length;i++){
    const q=middle(...spot(at(from,d,i)))
    for(const p of [...Object.values(s.people),...Object.values(s.items)]){
      const h=p.yaw===undefined?.12:1.6
      if(p.away||Math.abs(p.x-q.x)>.45||Math.abs(p.z-q.z)>.45||p.y>q.y+.3||p.y+h<q.y-.25)continue
      p.x+=dx*B;p.z+=dz*B;if(dy>0){p.y+=B;if(p.vy!==undefined)p.vy=Math.max(p.vy,3.2)}
    }
  }
  return true
}
// Everything connected in front of a motor turns with it.
export function rotor(s,k,d){
  const [a,b,c]=dirs[d],o=spot(k),level=o[0]*a+o[1]*b+o[2]*c,first=at(k,d),seen=new Set([first]),out=[]
  if(!here(s,first))return []
  for(const t of seen){
    if(!here(s,t))continue
    out.push(t)
    if(out.length>GROUP)return null
    for(let i=0;i<6;i++){const u=at(t,i),q=spot(u);if(q[0]*a+q[1]*b+q[2]*c>level&&!seen.has(u)&&here(s,u)&&here(s,u)[0]!=='motor')seen.add(u)}
  }
  return out
}
function spinStart(s,k,c){
  const cells=rotor(s,k,c[1])
  if(!cells)return void(c[2]=0)
  s.grid.spin[k]={dir:c[1],cells,angle:s.grid.spin[k]?.angle||0,on:1,speed:Math.max(1,Math.min(20,c[3]||5))}
  for(const t of cells){const q=here(s,t);if(q){q[4]=1;touch(s,t)}}
}
function spinStop(s,k){
  const r=s.grid.spin[k];if(r)r.on=0
}
function spin(s,dt){
  for(const [k,r] of Object.entries(s.grid.spin)){
    const free=()=>{for(const t of r.cells){const q=here(s,t);if(q){delete q[4];q.length=Math.min(q.length,4);touch(s,t)}}delete s.grid.spin[k]}
    if(here(s,k)?.[0]!=='motor'){free();continue}
    r.angle+=r.speed*dt*.9
    if(!r.on){
      // It comes to rest exactly where it started, so the blocks fit the grid again.
      const turn=2*Math.PI,left=turn-(r.angle%turn)
      if(left<r.speed*dt*2||left>turn-.02)free()
    }
  }
}
function tree(s,x,y,z){
  put(s,x,y,z,null)
  const h=4+(Math.abs(x*7+z*13)%3)
  for(let i=0;i<h;i++)if(!cell(s,x,y+i,z))put(s,x,y+i,z,['wood',0,0,0])
  for(let a=-2;a<=2;a++)for(let b=-1;b<=2;b++)for(let c=-2;c<=2;c++)if(Math.abs(a)+Math.abs(c)+Math.max(0,b)*1.2<3.3&&!cell(s,x+a,y+h-1+b,z+c)&&(a||c||b>0))put(s,x+a,y+h-1+b,z+c,['leaves',0,0,0])
}
const standing=(s,q,r,low,high)=>[...Object.values(s.people),...Object.values(s.items)].some(p=>!p.away&&!p.hidden&&Math.abs(p.x-q.x)<r&&Math.abs(p.z-q.z)<r&&p.y>q.y-low&&p.y<q.y+high)

function contact(s,k,c,d){
  if(c[8]&&s.time>=c[8]){
    c[8]=0
    if(!['gate','trapdoor'].includes(d.form))c[2]=0
    touch(s,k)
  }
  if(!d.bouncy&&!d.sound&&!d.rules.some(r=>r.when==='stepped on'||r.bounce))return
  const [x,y,z]=spot(k),feet=[]
  for(const p of Object.values(s.people)){
    const u=p.x/B-x,v=p.z/B-z
    if(p.away||u<0||u>=1||v<0||v>=1)continue
    const h=section(d,c[1],u,v,1,true)
    if(h&&Math.abs(p.y-(y+h)*B)<.06)feet.push(p)
  }
  if(feet.length&&!c[9]){
    react(s,c,'stepped on',(...a)=>sound(s,k,...a),feet)
    if(d.bouncy)for(const p of feet)if(!p.vy)p.vy=2+d.bouncy*5
    touch(s,k)
  }
  c[9]=feet.length?1:0
  return feet
}
export function powerStep(s,dt){
  const m=index(s),g=s.grid
  if(Object.keys(g.spin).length)spin(s,dt)
  flights(s,dt)
  if(!m.map.size)return
  m.clock=(m.clock||0)+dt
  if(m.clock<STEP)return
  m.clock=Math.min(m.clock-STEP,STEP)
  const step=m.step=(m.step||0)+1
  // Sand looks for new support.
  for(const k of [...m.falling]){
    const c=here(s,k),[x,y,z]=spot(k);m.falling.delete(k)
    if(c&&kinds[c[0]].falls&&y>0&&!cell(s,x,y-1,z)){put(s,x,y,z,null);put(s,x,y-1,z,c);m.falling.add(key(x,y-1,z))}
  }
  if(step%20===0)for(const k of [...m.growing]){const c=here(s,k);if(c&&s.time-c[3]>(g.growth||150))tree(s,...spot(k))}
  const seen=m.seen;m.seen=new Set()
  if(!m.parts.size){m.dirty=false;return}
  // Sources that watch the world.
  for(const k of m.parts){
    const c=here(s,k),kind=c?.[0],def=kinds[kind]
    if(def?.version)contact(s,k,c,def)
    let on
    if(kind==='button')on=c[2]&&s.time<(c[5]||0)?1:0
    else if(kind==='plate')on=standing(s,middle(...spot(k)),.36,.4,.35)?1:0
    else if(kind==='sensor'){const q=middle(...spot(k));on=Object.values(s.people).some(p=>!p.away&&Math.hypot(p.x-q.x,p.z-q.z,p.y+.9-q.y)<3)?1:0}
    else if(kind==='daylight')on=(s.sky.light??s.sky.hour)>6.5&&(s.sky.light??s.sky.hour)<19?1:0
    else if(kind==='clock')on=Math.floor(step/Math.max(1,Math.min(100,c[3]||5)))%2
    else if(kind==='observer'){
      if(seen.has(at(k,c[1])))c[5]=step+2
      on=step<(c[5]||0)?1:0
    }else if(kind==='belt'||kind==='fan'||kind==='spring'){effects(s,k,c);continue}
    else if(kind==='chip'||def?.chip){hooks.chip?.(s,k,c,step,m);continue}
    else continue
    if(on!==c[2]){c[2]=on;touch(s,k)}
  }
  const due=m.due??=new Map()
  if(!m.dirty&&!due.size)return
  m.dirty=false
  const f=field(s,m)
  m.wires=f.wires
  for(const k of [...m.parts]){
    const c=here(s,k)
    if(!c)continue
    const [kind,d]=c
    const set=on=>{if(on!==c[2]){c[2]=on;touch(s,k);return true}}
    const later=(want,delay)=>{
      const plan=due.get(k)
      if(plan){if(step>=plan.at){due.delete(k);set(plan.on);if(plan.on!==want)due.set(k,{on:want,at:step+delay})}}
      else if(want!==c[2])due.set(k,{on:want,at:step+delay})
    }
    const def=kinds[kind]
    if(def?.version&&def.rules.some(r=>r.when==='powered')){
      const on=any(s,f,k)
      if(on&&!c[10]){react(s,c,'powered',(...a)=>sound(s,k,...a),contact(s,k,c,def)||[]);touch(s,k)}
      c[10]=on
    }
    if(['gate','trapdoor'].includes(def?.form)){
      const on=any(s,f,k)?1:0
      if(on!==(c[5]||0)){c[5]=on;set(on)}
    }
    switch(def?.chip?'chip':kind){
      case 'wire':{const level=f.wires.get(k)||0;if(level!==c[2]){c[2]=level;m.changed.add(k)}break}
      case 'torch':{const u=at(k,5),q=here(s,u);later(conducts(q)&&(f.strong.has(u)||f.weak.has(u)||any(s,f,u,4))||q&&feeds(q,4)?0:1,1);break}
      case 'repeater':later(gets(s,f,k,back(d))?1:0,Math.max(1,Math.min(4,c[3]||1)));break
      case 'and':{const [l,r]=d%2?[0,2]:[1,3];later(gets(s,f,k,l)&&gets(s,f,k,r)?1:0,1);break}
      case 'compare':later(gets(s,f,k,back(d))>=Math.max(1,Math.min(15,c[3]||1))?1:0,1);break
      case 'counter':{const on=any(s,f,k,d)?1:0;if(on&&!c[7]){c[5]=(c[5]||0)+1;m.changed.add(k);m.dirty=true}c[7]=on;c[2]=Math.min(9999,c[5]||0);const full=c[3]>0&&(c[5]||0)>=c[3]?1:0;if(full!==(c[6]||0)){c[6]=full;touch(s,k)}break}
      case 'toggle':{const on=any(s,f,k,d)?1:0,was=c[5]||0;c[5]=on;if(on&&!was)set(c[2]?0:1);break}
      case 'display':{const v=most(s,f,k);if(v!==c[2])set(v);break}
      case 'chip':{const now=[0,1,2,3,4,5].map(e=>gets(s,f,k,e)),q=s.grid.code?.[k];if(q&&JSON.stringify(q.in)!==JSON.stringify(now)){q.in=now;q.fresh=true}break}
      case 'lamp':set(any(s,f,k)?1:0);break
      case 'fan':case 'belt':set(any(s,f,k)?1:0);break
      case 'door':{const on=any(s,f,k)||here(s,at(k,5))?.[0]==='door'&&any(s,f,at(k,5))||here(s,at(k,4))?.[0]==='door'&&any(s,f,at(k,4))?1:0;if(on!==(c[5]||0)){c[5]=on;set(on)}break}
      case 'motor':{const on=any(s,f,k,d)?1:0;if(on!==c[2]){set(on);if(on)spinStart(s,k,c);else spinStop(s,k)}break}
      case 'note':{const on=any(s,f,k)?1:0;if(on&&!c[2])sound(s,k,'note',c[3]||12);set(on);break}
      case 'launcher':{const on=any(s,f,k,d)?1:0;if(on&&!c[2])launch(s,k,d);set(on);break}
      case 'rocket':if(any(s,f,k)){put(s,...spot(k),null);firework(s,middle(...spot(k)))}break
      case 'piston':case 'sticky':{
        const on=any(s,f,k,d)?1:0,front=at(k,d)
        if(on&&!c[2]){if(shove(s,front,d)){set(1);put(s,...spot(front),['head',d,kind==='sticky'?1:0,0]);sound(s,k,'thump',1)}}
        else if(!on&&c[2]){
          set(0);if(here(s,front)?.[0]==='head')put(s,...spot(front),null)
          const pull=at(k,d,2),q=here(s,pull)
          if(kind==='sticky'&&q&&movable(s,q)&&kinds[q[0]].solid){put(s,...spot(pull),null);put(s,...spot(front),q)}
          sound(s,k,'thump',0)
        }
        break
      }
    }
  }
  if(due.size)m.dirty=true
}
// Fans, belts and springs act on people and loose things.
function effects(s,k,c){
  const q=middle(...spot(k)),[dx,dy,dz]=dirs[c[1]]
  if(c[0]==='spring'){
    for(const p of Object.values(s.people))if(!p.away&&!p.vy&&Math.abs(p.x-q.x)<.4&&Math.abs(p.z-q.z)<.4&&Math.abs(p.y-q.y-B/2)<.06){p.vy=7.2;sound(s,k,'boing',1)}
    for(const [id,b] of Object.entries(s.items))if(!b.hidden&&Math.abs(b.x-q.x)<.4&&Math.abs(b.z-q.z)<.4&&b.y-q.y<.6&&b.y>q.y&&(b.vy||0)<1){b.vy=6.5;sound(s,k,'boing',1)}
    return
  }
  if(!c[2])return
  const reach=c[0]==='fan'?6:0
  const push=(p,h,force)=>{
    if(c[0]==='belt'){if(Math.abs(p.x-q.x)<.4&&Math.abs(p.z-q.z)<.4&&Math.abs(p.y-h-q.y-B/2)<.12)return [dx*.9,0,dz*.9];return null}
    const ox=p.x-q.x,oy=p.y+(h?0:.9)-q.y,oz=p.z-q.z,along=ox*dx+oy*dy+oz*dz
    if(along<0||along>reach*B*2)return null
    const side=Math.hypot(ox-dx*along,oy-dy*along,oz-dz*along)
    return side<.7?[dx*force,dy*force*1.3,dz*force]:null
  }
  for(const [id,b] of Object.entries(s.items)){if(b.hidden)continue;const v=push(b,.13,5);if(v){b.vx=v[0]||b.vx||0;b.vz=v[2]||b.vz||0;if(v[1])b.vy=Math.max(b.vy||0,v[1])}}
  for(const p of Object.values(s.people)){
    if(p.away||p.seated||p.sitProgress)continue
    const v=push(p,0,2.2);if(!v)continue
    const nx=p.x+v[0]*STEP,nz=p.z+v[2]*STEP
    if(!solidAt(s,nx,p.y+.6,nz)&&!solidAt(s,nx,p.y+1.3,nz)){p.x=nx;p.z=nz}
    if(v[1]>0)p.vy=Math.max(p.vy||0,2.4)
  }
}
// ---------- Things that fly ----------
export function launch(s,k,d){
  const q=middle(...spot(k)),[dx,dy,dz]=dirs[d]
  dart(s,{x:q.x+dx*.4,y:q.y+dy*.4,z:q.z+dz*.4},{x:dx*11,y:dy*11+(dy?0:2),z:dz*11},'foam','#ff8a3c',null)
  sound(s,k,'pop',1)
}
export function dart(s,p,v,kind,color,by){
  s.grid.darts.push({id:(s.grid.shotId=(s.grid.shotId||0)+1),kind,color,by,x:p.x,y:p.y,z:p.z,vx:v.x,vy:v.y,vz:v.z,at:s.time})
  if(s.grid.darts.length>90)s.grid.darts.shift()
}
export function firework(s,p){
  dart(s,{x:p.x,y:p.y,z:p.z},{x:(p.x*13%1-.5)*1.2,y:15,z:(p.z*17%1-.5)*1.2},'rocket',['#ff5d7a','#ffd25a','#6fd3ff','#a78bff','#7de08a'][(s.grid.shotId||0)%5],null)
}
function flights(s,dt){
  const g=s.grid
  if(!g.darts.length)return
  for(const d of g.darts){
    if(d.rest)continue
    const age=s.time-d.at,drag=d.kind==='bubble'?2.2:d.kind==='confetti'?1.8:.1
    d.vy-=(d.kind==='bubble'?-.5:d.kind==='rocket'?4:9.81*(d.kind==='confetti'?.25:.55))*dt
    for(const v of ['vx','vy','vz'])d[v]*=Math.exp(-drag*dt)
    d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt
    if(d.kind==='rocket'){if(age>1.5&&!d.burst){d.burst=true;d.rest=s.time;sound(s,'0,0,0','burst',d.color);Object.assign(g.shots.at(-1),{x:d.x,y:d.y,z:d.z})}continue}
    if(d.kind==='foam'){
      for(const [n,p] of Object.entries(s.people))if(n!==d.by&&!p.away&&Math.hypot(p.x-d.x,p.z-d.z)<.26&&d.y>p.y&&d.y<p.y+1.75){
        d.hit=n;d.rest=s.time;d.vx=d.vz=0;p.touch='A foam ball'+(d.by?' from '+d.by:'')+' hit me'
        const m=s.minds[n]
        if(m){recordHearing(m,{at:Math.round(s.time*100)/100,what:'a soft foam ball hit you'+(d.by?', shot by '+d.by:''),from:{x:0,y:0,z:0}});m.bumped?.(d)}
        const who=s.minds[d.by];if(who)who.aim={hit:n,at:s.time}
        break
      }
      for(const t of g.targets||[])if(!d.rest&&Math.hypot(t.x-d.x,t.y-d.y,t.z-d.z)<.45){d.rest=s.time;d.hit='target';t.hits=(t.hits||0)+1;const who=s.minds[d.by];if(who)who.aim={hit:'target',at:s.time}}
    }
    if(!d.rest&&(d.y<.05||solidAt(s,d.x,d.y,d.z))){d.rest=s.time;d.y=Math.max(d.y,.05)}
  }
  g.darts=g.darts.filter(d=>s.time-d.at<(d.kind==='bubble'?7:d.kind==='rocket'?3.2:9)&&!(d.rest&&s.time-d.rest>(d.kind==='rocket'?1.6:4)))
}
