// An automatic camera operator for the stream. It looks for whoever is worth
// watching, holds a shot long enough to enjoy it and never touches the simulation.
import {solids,surfaces,pots,boardSpots,lots,gallerySlots,plot,pitch,trees} from './places.js'
import {B} from './grid.js'
import {formAt} from './forms.js'
import {cellPoint} from './build.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rnd=(a,b)=>a+Math.random()*(b-a)
const RIM=5.95,WALL=8.1
const within=p=>Math.hypot(p.x,p.z)<7.2&&!(p.y>5)
const wides=[
  {pos:[.2,3.15,5.7],target:[0,1.05,-2.2],fov:56},{pos:[5.1,3.0,-2.9],target:[-1.9,.8,1.5],fov:56},
  {pos:[-4.6,3.05,-3.5],target:[1.5,.75,1.9],fov:56},{pos:[3.0,3.3,4.9],target:[-1.5,.8,-.6],fov:54}
]
// Hand-placed views for fixed stations.
const placed={
  build:[{pos:[.1,2.3,4.9],target:[-2.95,.9,3.0],fov:44},{pos:[-.75,1.75,.95],target:[-3.1,.95,3.1],fov:46},{pos:[-5.3,2.5,1.1],target:[-3.0,.8,3.2],fov:50}],
  music:[{pos:[-2.9,1.75,2.9],target:[-4.95,1.02,.7],fov:40},{pos:[-3.3,1.55,-1.0],target:[-5.0,1.1,.85],fov:40}],
  garden:[{pos:[2.6,1.7,1.2],target:[4.5,.85,3.05],fov:46},{pos:[5.6,1.75,1.5],target:[4.0,.8,3.2],fov:46}],
  hoops:[{pos:[1.0,1.9,.4],target:[4.0,1.75,-2.5],fov:48},{pos:[4.7,2.9,.6],target:[3.8,1.5,-2.6],fov:52}],
  game:[{pos:[.9,2.05,.65],target:[.9,.95,3.1],fov:44},{pos:[.9,2.75,1.75],target:[.9,.72,3.12],fov:46}],
  stargaze:[{pos:[3.2,1.7,.9],target:[5.2,1.15,-.8],fov:40}],weather:[{pos:[3.2,1.7,.9],target:[5.2,1.25,-.8],fov:44}],
  lights:[{pos:[-2.6,1.8,-.9],target:[-4.8,1.25,-2.7],fov:44}],
  nap:[{pos:[-1.5,1.5,.7],target:[-3.0,.85,-1.5],fov:38}],write:[{pos:[-1.4,1.55,.5],target:[-3.0,.95,-1.5],fov:36}]
}
const interest={draw:5,build:5,music:5,dance:5,game:4.5,hoops:4.5,garden:3.5,talk:4.5,highfive:4,stargaze:2.5,gallery:3,write:2.5,snack:2.5,nap:1.6,lights:3,weather:3,emote:3,stretch:1.5,wander:1,site:5,invent:5,football:5,task:4.5,outside:2.4,rest:1.2,watch:1.4}

// While somebody looks through the telescope, the viewers get to look through it as well.
export function lensOf(s,view,subject){
  if(view==='Scope')return s.scope?'Scope':'Orbit'
  const q=s.scope;return view==='Live'&&q&&q.by===subject&&s.minds?.[subject]?.doing?.kind==='stargaze'&&s.time-q.at<6?'Scope':view
}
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
const furniture=[...Object.values(solids),...Object.values(surfaces)].map(t=>box(t.x,t.z,t.rx,t.rz,t.top))
furniture.push(box(-5.62,.9,.18,.84,1.273),box(-6,-1.15,.15,.48,1.48),...pots.map(([x,z,h])=>box(x,z,.28,.28,h)))
// boardAt in outside.js builds both frames in the same local coordinates.
const panels=[box(0,-4.435,2.16,.185,2.82,.48),box(0,-4.195,1.68,.05,2.8,2.75)]
const garden=boardSpots.find(t=>t.id==='garden')
function localBoard([x,y,z]){
  const c=Math.cos(garden.yaw),u=Math.sin(garden.yaw)
  x-=garden.x;z-=garden.z
  return [x*c+z*u,y,z*c-x*u-4.1]
}
const outdoorPanels=[...panels,box(0,-3.97,2,.24,.72),box(0,-4.2,2.45,.63,3.31,3)]
export function hidden(s,pos,target){
  if(panels.some(q=>crosses(pos,target,q))||furniture.some(q=>crosses(pos,target,q)))return true
  if(s.plot&&crosses(pos,target,box(plot.x,plot.z,plot.half,plot.half,plot.size*plot.cells))){
    const h=plot.size/2
    for(let i=0;i<s.plot.done;i++){
      const p=cellPoint(s.plot.cells[i])
      if(crosses(pos,target,box(p.x,p.z,h,h,p.y+h,p.y-h)))return true
    }
  }
  return false
}
// Trees, blocks and the Egg itself between a camera on the open land and its subject.
export function barred(s,pos,target){
  const d=pos.map((v,i)=>target[i]-v),l=Math.hypot(...d)||1,cells=s.blocks||s.grid?.cells||{}
  const a=localBoard(pos),b=localBoard(target)
  if(outdoorPanels.some(q=>crosses(a,b,q)))return true
  if(s.forms?.length){
    const n=Math.ceil(l/.08)
    for(let j=0;j<=n;j++)if(formAt(s,pos[0]+d[0]*j/n,pos[1]+d[1]*j/n,pos[2]+d[2]*j/n,.045))return true
  }
  // Finished rug buildings are rotated and scaled up on their lots.
  const unit=plot.size*plot.far,half=(plot.cells-1)/2
  for(const w of s.world||[]){
    const t=lots[w.lot]
    if(!t||Math.hypot(pos[0]-t.x,pos[2]-t.z)>l+5.5)continue
    const c=Math.cos(t.yaw+Math.PI),u=Math.sin(t.yaw+Math.PI)
    const local=([x,y,z])=>[(x-t.x)*c-(z-t.z)*u,y+.02,(x-t.x)*u+(z-t.z)*c]
    const from=local(pos),to=local(target)
    for(const [x,y,z] of w.cells)if(crosses(from,to,box((x-half)*unit,(z-half)*unit,unit/2,unit/2,(y+1)*unit,y*unit)))return true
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
    return off<(y>t.h*.42?t.h*.5:.3)
  })
}
// Match scene.js's upperPoint rotation, including a bent or seated torso.
function landmarks(s,name){
  const p=s.people[name],scale=s.cast?.[name]?.look?.size||p.size||1,crouch=p.crouch||0
  const yaw=(p.yaw||0)+(p.joints?.torsoYaw||0)*Math.PI/180,bend=(p.joints?.torsoPitch||0)*Math.PI/180
  const hip=.925-crouch-(p.ground?.18*clamp(crouch/.62,0,1):0)
  return [[0,.675,.08],[-.196,.462,0],[.196,.462,0]].map(([x,y,z])=>{
    const back=y*Math.sin(bend)+z*Math.cos(bend)
    return [p.x+scale*(x*Math.cos(yaw)-back*Math.sin(yaw)),(p.y||0)+scale*(hip+y*Math.cos(bend)-z*Math.sin(bend)),p.z+scale*(x*Math.sin(yaw)+back*Math.cos(yaw))]
  })
}
function clear(s,pos,points,room){
  const hit=room?hidden:barred
  return points.every(p=>!hit(s,pos,p))
}
// A three-quarter view of one or two people. Indoors it stays inside the room.
function around(s,follow,close){
  const people=follow.map(n=>s.people[n]),points=follow.flatMap(n=>landmarks(s,n))
  const mid={x:0,z:0};for(const p of people){mid.x+=p.x/people.length;mid.z+=p.z/people.length}
  const spread=people.length>1?Math.hypot(people[0].x-people[1].x,people[0].z-people[1].z):0,room=people.every(within)
  const face=people.length>1?Math.atan2(people[1].x-people[0].x,people[0].z-people[1].z)+Math.PI/2:people[0].yaw||0
  const want=room?clamp((close?2.15:3.1)+spread*.75,2,4.6):clamp((close?2.8:4.6)+spread*.8+(people[0].ride?2:0),2.6,13)
  const base=people.reduce((n,p)=>n+(p.y||0)/people.length,0),low=base+(people.some(p=>p.seated||p.ground)?.8:1.14)
  let best=null
  const target=[mid.x,low,mid.z]
  for(const turn of [.6,-.6,.95,-.95,.3,-.3,1.5,-1.5,2.4,-2.4])for(const flip of people.length>1?[0,Math.PI]:[0]){
    const a=face+turn+flip;let x=mid.x+Math.sin(a)*want,z=mid.z-Math.cos(a)*want
    const r=Math.hypot(x,z)||1;if(room&&r>RIM){x*=RIM/r;z*=RIM/r}
    if(!room&&r<WALL){x*=WALL/r;z*=WALL/r}
    const reach=Math.hypot(x-mid.x,z-mid.z),pos=[x,base+(room?rnd(1.45,1.95):rnd(1.5,1.9)+want*.16),z]
    let score=-Math.abs(turn)*.55-Math.abs(reach-want)*1.4+Math.random()*.5
    if(reach<1.5)score-=4
    if(best&&score<=best.score)continue
    if(clear(s,pos,[target,...points],room))best={score,pos}
  }
  if(best)return {pos:best.pos,target,fov:close?34:42,room,follow}
  // A partition may separate the two residents. Try the main subject alone,
  // then a higher, closer angle on their side of the obstacle.
  if(follow.length>1)return around(s,[follow[0]],false)
  for(let i=0;i<12;i++){
    const a=face+i*Math.PI/6,pos=[mid.x+1.4*Math.sin(a),base+3.45,mid.z-1.4*Math.cos(a)]
    const r=Math.hypot(pos[0],pos[2])
    if((room?r<=6.2:r>=7.9)&&clear(s,pos,points,room))return {pos,target,fov:48,room,follow}
  }
  return {...wides[0],wide:true}
}

// How much people get in the way of a planned picture.
function blocked(s,pos,target,subject){
  let cost=0
  const dx=target[0]-pos[0],dz=target[2]-pos[2],l=Math.hypot(dx,dz)||1
  for(const [n,p] of Object.entries(s.people)){
    if(p.away)continue
    const along=((p.x-pos[0])*dx+(p.z-pos[2])*dz)/l,off=Math.abs((p.x-pos[0])*dz-(p.z-pos[2])*dx)/l
    if(along<-.3||along>l+1)continue
    if(along<1.45&&off<.95)cost+=n===subject?2:3
    else if(n!==subject&&along<l-.7&&off<.42)cost+=1
  }
  return cost
}
export function createDirector(){
  let shot=null,since=0,length=0,seen=null,lastSubject='',lastWide=-99,lastValley=0,lastKey='',clock=0,urgent=null
  const cut=(next,seconds,key)=>{shot={drift:rnd(-1,1)>0?1:-1,kind:'Live',...next};since=clock;length=seconds;lastKey=key}
  function reveal(lot,ring){
    const t=lots[lot],d=Math.hypot(t.x,t.z),u={x:t.x/d,z:t.z/d},side={x:-u.z,z:u.x},s=Math.random()<.5?1:-1
    // Nearby work is seen from the hills with the Egg behind it.
    const out=ring<2?d+14.5:d-15,wide=ring<2?6.5:7
    return {pos:[u.x*out+side.x*wide*s,ring<2?6.9:8.7,u.z*out+side.z*wide*s],target:[t.x-u.x*(ring<2?2.5:-2),3.1,t.z-u.z*(ring<2?2.5:-2)],fov:40,kind:'Valley',orbit:t}
  }
  function choose(s){
    const names=Object.keys(s.minds||{}),kind=n=>s.minds[n].doing?.kind
    if(urgent){const u=urgent;urgent=null;return cut(u.shot,u.seconds,u.key)}
    if(!names.length)return cut({...wides[0],wide:true},9,'wide')
    const indoors=names.filter(n=>within(s.people[n])).length
    if(clock-lastWide>50&&indoors){lastWide=clock;return cut({...wides[Math.floor(Math.random()*wides.length)],wide:true},9,'wide')}
    // A match is best seen from the side line, with the camera on the ball.
    const players=names.filter(n=>kind(n)==='football'&&!within(s.people[n])),b=s.items?.football
    if(players.length>1&&b&&Math.random()<.5){lastSubject=players[0];return cut({pos:[pitch.x+rnd(-2,2),rnd(3.4,5),pitch.z+pitch.rz+rnd(4,6)],target:[b.x*.7,.5,b.z],fov:44,ball:true},rnd(9,14),'football')}
    if(clock-lastValley>150&&(s.world?.length>1||indoors<names.length)){lastValley=clock;const a=Math.random()*Math.PI*2;return cut({pos:[Math.sin(a)*34,13,Math.cos(a)*34],target:[0,1.5,0],fov:50,kind:'Valley',orbit:{x:0,z:0}},11,'valley')}
    // Both together when they share something.
    const awake=names.filter(n=>!s.people[n].away),list=(awake.length?awake:names).map(n=>{
      const k=kind(n),speaking=s.caption?.who===n&&s.time<s.caption.until
      return {n,w:(interest[k]||1)*(n===lastSubject?.55:1)*(s.minds[n].doing?.ask?1.5:1)*(speaking?1.9:1)*rnd(.75,1.3)}
    }).sort((a,b)=>b.w-a.w)
    const {n}=list[0],k=kind(n),p=s.people[n];lastSubject=n
    // Whoever does the same thing right beside them belongs in the picture.
    const mate=names.filter(m=>m!==n&&(kind(m)===k||k==='talk')&&within(s.people[m])===within(p)).map(m=>({m,d:Math.hypot(s.people[m].x-p.x,s.people[m].z-p.z)})).filter(q=>q.d<4.5).sort((a,b)=>a.d-b.d)[0]?.m
    if(k==='draw'&&p.z<-2.9&&Math.abs(p.x)<2.6){
      const q=Math.random()
      if(q<.45)return cut({pos:[clamp(p.x*.4+(p.x>0?-1.35:1.35),-2,2),1.75,-1.75],target:[p.x*.45,1.42,-4.5],fov:42,subject:n},11,k)
      if(q<.7)return cut({pos:[0,1.55,-1.05],target:[0,1.42,-4.6],fov:44,subject:n},10,k)
      // An empty board fills the whole picture from this close.
      if(q<.85&&(s.sheets?.wall||s.lines)?.length>40)return cut({eyes:n},7,'eyes')
    }
    const set=placed[k],near=set&&Math.hypot(p.x-set[0].target[0],p.z-set[0].target[2])<2.6
    if(near){
      const best=set.map(v=>({v,c:blocked(s,v.pos,v.target,n)+Math.random()*.9})).sort((a,b)=>a.c-b.c)[0]
      if(best.c<2)return cut({...best.v,subject:n},rnd(8,13),k)
    }
    if(mate&&['talk','dance','highfive','game','task','football','outside','rest'].includes(k))return cut(around(s,[n,mate],false),rnd(8,12),k)
    // Building outside needs room for what is growing.
    if((k==='site'||k==='invent')&&!within(p))return cut({...around(s,[n],false),fov:50},rnd(8,13),k)
    if(Math.random()<.07&&!p.asleep&&k!=='draw')return cut({eyes:n},6,'eyes')
    cut(around(s,[n],Math.random()<.45),rnd(7,12),k||'free')
  }
  function watch(s){
    const newest=s.events?.at(-1)?.id||0
    if(seen===null){seen=newest;return}
    for(const e of s.events||[])if(e.id>seen){
      if(e.kind==='world'&&Number.isInteger(e.lot))urgent={shot:reveal(e.lot,e.lot<9?0:e.lot<23?1:2),seconds:9,key:'reveal'}
      if(e.kind==='gallery'&&!urgent&&s.gallery?.length){
        const t=gallerySlots[s.gallery.at(-1).slot]||gallerySlots[0],r=Math.hypot(t.x,t.z)
        urgent={shot:{pos:[t.x*(r-3.1)/r,1.72,t.z*(r-3.1)/r],target:[t.x,t.y-.05,t.z],fov:44},seconds:6,key:'gallery'}
      }
    }
    seen=newest
  }
  // Returns the view name for scene.render and moves the camera a little.
  function update(s,dt,setShot,V){
    clock+=dt
    if(!s.people)return 'Orbit'
    watch(s)
    const held=clock-since
    if(!shot||held>length||urgent&&held>2.2)choose(s)
    const n=lastSubject&&s.minds?.[lastSubject]?.doing?.kind
    // Leave a stale station view soon after the resident has walked away.
    if(shot&&!shot.eyes&&!shot.wide&&!urgent&&held>4&&placed[lastKey]&&n!==lastKey)choose(s)
    if(shot.eyes)return shot.eyes
    // Someone walked in front of the lens. Look for a better angle after a moment.
    if(shot.kind==='Live'&&!shot.wide){
      shot.hidden=blocked(s,shot.pos,shot.target,shot.subject||lastSubject)>=2?(shot.hidden||0)+dt:0
      if(shot.hidden>1.1&&held>2)length=0
    }
    const t=clock-since,pos=[...shot.pos],target=[...shot.target]
    if(shot.ball&&s.items?.football){
      const b=s.items.football,ease=1-Math.exp(-dt*2.2);shot.aim??=[target[0],target[2]];shot.aim[0]+=(b.x*.8-shot.aim[0])*ease;shot.aim[1]+=(b.z-shot.aim[1])*ease;target[0]=shot.aim[0];target[2]=shot.aim[1]
    }
    if(shot.follow){
      const list=shot.follow.map(k=>s.people[k]).filter(Boolean);if(!list.length){length=0;list.push({x:shot.target[0],z:shot.target[2]})}
      const mid=[0,0];for(const p of list){mid[0]+=p.x/list.length;mid[1]+=p.z/list.length}
      shot.aim??=[target[0],target[2]]
      const ease=1-Math.exp(-dt*2.6);shot.aim[0]+=(mid[0]-shot.aim[0])*ease;shot.aim[1]+=(mid[1]-shot.aim[1])*ease
      target[0]=shot.aim[0];target[2]=shot.aim[1]
      // Reframe when the subject has left the picture's comfortable range.
      const far=Math.hypot(shot.aim[0]-pos[0],shot.aim[1]-pos[2])
      if(shot.room===false){
        // Outside the camera glides along with whoever walks or drives.
        const start=Math.hypot(shot.target[0]-shot.pos[0],shot.target[2]-shot.pos[2]);if(far>start+1.2||far<start*.55){const k=1-Math.exp(-dt*1.4),want=start/(far||1);shot.pos[0]+=(shot.aim[0]+(pos[0]-shot.aim[0])*want-shot.pos[0])*k;shot.pos[2]+=(shot.aim[1]+(pos[2]-shot.aim[1])*want-shot.pos[2])*k;pos[0]=shot.pos[0];pos[2]=shot.pos[2]}
        if(list.some(within)!==list.every(within)||list.every(within))length=Math.min(length,Math.max(2.5,t))
      }else if((far>5.4||far<1.25||!list.every(within))&&t>2.5){length=0}
    }
    const centre=shot.orbit||{x:target[0],z:target[2]},a=shot.drift*t*(shot.kind==='Valley'?.022:.0125)
    const dx=pos[0]-centre.x,dz=pos[2]-centre.z,push=1-Math.min(.09,t*.0065)
    pos[0]=centre.x+(dx*Math.cos(a)-dz*Math.sin(a))*push;pos[2]=centre.z+(dx*Math.sin(a)+dz*Math.cos(a))*push
    if(shot.kind==='Live'){
      const r=Math.hypot(pos[0],pos[2])||1,out=shot.room===false||shot.ball
      if(!out&&r>6.2){pos[0]*=6.2/r;pos[2]*=6.2/r}
      if(out&&r<7.9&&pos[1]<8){pos[0]*=7.9/r;pos[2]*=7.9/r}
    }
    // Test the final lens position after the glide, orbit and rim clamp. A
    // station can be safe at the cut and blocked a frame later.
    const names=shot.follow||(shot.subject?[shot.subject]:[])
    let replacement
    if(names.length){
      const present=names.filter(n=>s.people[n]&&!s.people[n].away),room=shot.room!==false
      if(present.length!==names.length||present.some(n=>within(s.people[n])!==room)||!clear(s,pos,present.flatMap(n=>landmarks(s,n)),room)){
        const sameSide=present.filter(n=>within(s.people[n])===within(s.people[present[0]]))
        replacement=sameSide.length?around(s,sameSide,false):{...wides[0],wide:true}
      }
    }else if(lastKey==='gallery'&&hidden(s,pos,target)){
      // The innermost frames are behind the board. Look from beside it.
      const side=[Math.sign(target[0])*4.35,2.15,-4.05]
      replacement=hidden(s,side,target)?{...wides[0],wide:true}:{pos:side,target,fov:44}
    }else if(shot.ball&&barred(s,pos,target)&&s.people[lastSubject]){
      replacement=around(s,[lastSubject],false)
    }
    if(replacement)cut(replacement,8,lastKey)
    setShot({pos:new V(...(replacement?.pos||pos)),target:new V(...(replacement?.target||target)),fov:shot.fov,kind:shot.kind})
    return 'Live'
  }
  return {update,next(){length=0},get subject(){return lastSubject},get label(){return shot?.eyes?shot.eyes+'’s eyes':shot?.kind==='Valley'?'The valley':''}}
}
