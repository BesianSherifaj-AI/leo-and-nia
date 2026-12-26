// Positions and velocities live in the resident's frame (right, up, forward).
// Keeping the path here lets a turn or a moving seat carry the arm along.
import {solids,tops,surfaces} from './places.js'
import {B,cell,index,isSolid} from './grid.js'
import {mass,width,depth,h,kindOf} from './item-spec.js'

const histories=new WeakMap(),rad=Math.PI/180
const supported=new Set(['apple','orange','ball','football','block'])
const fingers=['thumb','index','middle','ring','pinky'],relaxed=[.26,.19,.25,.31,.37]
const v=(x=0,y=0,z=0)=>({x,y,z}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const add=(a,b,k=1)=>v(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z)
const length=a=>Math.sqrt(dot(a,a)),unit=a=>scale(a,1/(length(a)||1))
const scale=(a,k)=>v(a.x*k,a.y*k,a.z*k),sub=(a,b)=>add(a,b,-1)
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),blend=(a,b,t)=>add(a,sub(b,a),t)
const xyz=['x','y','z']
const directions={up:v(0,1),down:v(0,-1),forward:v(0,0,1),back:v(0,0,-1)}
const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
function valid(g){
  return tuple(g.at,3)&&g.at.every(x=>Math.abs(x)<100)
    &&(g.palm==null||g.palm==='in'||g.palm==='out'||Object.hasOwn(directions,g.palm)||tuple(g.palm,3)&&length(v(...g.palm))>1e-6)
    &&(g.fingers==null||tuple(g.fingers,5)&&g.fingers.every(x=>x>=0&&x<=1))
    &&(g.spread==null||Number.isFinite(g.spread)&&g.spread>=0&&g.spread<=1)
}
function frame(p){
  const m=p.motor,j=p.joints||{},yaw=(j.torsoYaw||0)*rad+(m.turn||0),pitch=(j.torsoPitch||0)*rad-(m.lean||0)
  const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(pitch),t=Math.sin(pitch)
  const rotate=a=>v(c*a.x+s*(u*a.z-t*a.y),u*a.y+t*a.z,-s*a.x+c*(u*a.z-t*a.y))
  const chest=add(v(m.shift||0,.925-(m.drop||0)),rotate(v(0,.38)))
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw),base=v(p.x,p.y-p.crouch,p.z)
  const turn=a=>v(cs*a.x+sn*a.z,a.y,sn*a.x-cs*a.z)
  return {rotate,chest,turn,world:a=>add(base,turn(a)),local:a=>turn(sub(a,base)),
    torso:a=>{const r=sub(a,chest),f=s*r.x+c*r.z;return v(c*r.x-s*r.z,u*r.y-t*f,t*r.y+u*f)}}
}
// Action controllers already move the working palm. Leave the other one free.
const twoHands=new Set(['swap','perform','dance','emote','shoot','plant','weather','stargaze','write',
  'guard','forms','label','store','fetch','cook','type','scope','make','climb'])
const oneHand=new Set(['give','accept','push','stow','retrieve','throw','place','draw','erase','spray','wipe',
  'highfive','mark','lights','eat','water','harvest','blocks','unform','examine','press','fire','handover'])
function working(p,side){
  const right=side==='right',a=p.action
  if(right?p.held||p.lower||p.offer:p.heldLeft||p.brace==='left')return true
  if(!a)return false
  if(a.op==='take'||a.op==='drop')return a.both||a.release?.item==='cube'||(a.hand||'right')===side
  if(['raise','wave','salute'].includes(a.op))return (a.target==='left'?'left':'right')===side
  if(a.op==='point'||a.op==='control')return a.side===side
  if(a.op==='greet')return !!a.met&&(right||a.kind==='hug')
  return twoHands.has(a.op)||right&&oneHand.has(a.op)
}
function direction(g,j,side,sign){
  const a=g?.palm
  if(Array.isArray(a))return unit(v(...a))
  if(directions[a])return directions[a]
  if(a==='out')return v(sign)
  const twist=g?0:(j[side+'Wrist']||0)*rad
  return v(-sign*Math.cos(twist),-Math.sin(twist))
}
// At a half turn there is no unique shortest arc. Pick an orthogonal pole
// once from the starting normal so it never passes through a zero vector.
function arc(a,b,t){
  if(t===1)return b
  const d=clamp(dot(a,b),-1,1)
  if(d>.9999)return unit(blend(a,b,t))
  const pole=d<-.99999?(Math.abs(a.y)<.9?v(0,1):v(1)):b
  const tangent=unit(add(pole,a,-dot(a,pole))),angle=Math.acos(d)*t
  return add(scale(a,Math.cos(angle)),tangent,Math.sin(angle))
}
function grip(id){
  if(id==='cube')return [.08,.01,.015,.02,.025]
  if(kindOf(id)==='pen')return [.85,.62,.65,.78,.8]
  const r=Math.min(depth[id],width[id],h[id]),c=clamp(1.04-r*4.8,.23,.92)
  return [.58+.36*c,c*.9,c,c,c*.94]
}
function resting(p,sign,floor){
  const m=p.motor,seat=p.sitProgress||0,drive=m.drive||0
  const swing=-sign*clamp((m.turn||0)*1.85,-.22,.22)
  const free=v(sign*(.31-.03*drive)+(m.shift||0),.9+.92*swing*swing+.28*swing+.03*drive-(m.drop||0),
    .12+swing-.04*drive+.17*(m.lean||0))
  if(p.action?.op==='jump'){
    // Free arms follow the requested push-off. Hand work and deliberate poses have already taken priority.
    const lift=p.air||p.vy?clamp((p.vy+3.4)/5.3,0,1):0
    free.z+=.30*lift-.16*clamp(p.crouch/.105,0,1)
    free.y+=.33*lift
    free.x+=sign*.09*lift
  }
  if(floor)return blend(free,v(sign*.367,.721,.036),floor)
  return seat?blend(free,v(sign*.128,1.005,.247),seat):free
}

const furniture=[...Object.entries(surfaces),...Object.entries(solids),...Object.entries(tops),
  ['board',{x:0,z:-4.435,rx:2.16,rz:.185,top:2.82}]]
const radius=.042
function obstacles(s,p){
  const boxes=[]
  if(!s.practiceRoom)for(const [id,b] of furniture){
    if(Math.abs(b.x-p.x)>b.rx+1||Math.abs(b.z-p.z)>b.rz+1||b.top<p.y)continue
    boxes.push([id,b.x-b.rx,b.x+b.rx,0,b.top,b.z-b.rz,b.z+b.rz])
  }
  for(const id in s.items){
    const b=s.items[id]
    if(b.hidden||Math.abs(b.x-p.x)>1.3||Math.abs(b.z-p.z)>1.3||b.y<p.y-.3||b.y>p.y+2.4)continue
    boxes.push([id,b.x-width[id],b.x+width[id],b.y-h[id],b.y+h[id],b.z-depth[id],b.z+depth[id]])
  }
  if(s.grid&&index(s).map.size){
    for(let x=Math.floor((p.x-1)/B);x<=(p.x+1)/B;x++)
      for(let z=Math.floor((p.z-1)/B);z<=(p.z+1)/B;z++)
        for(let y=Math.floor(p.y/B);y<=(p.y+2.1)/B;y++)if(isSolid(cell(s,x,y,z)))
          boxes.push(['block',x*B,(x+1)*B,y*B,(y+1)*B,z*B,(z+1)*B])
  }
  return boxes
}
// Slab intersection on the whole forearm, including its two rounded ends.
function intersects(a,b,box){
  let lo=0,hi=1,i=1
  for(const k of xyz){
    const min=box[i++]-radius,max=box[i++]+radius,d=b[k]-a[k]
    if(Math.abs(d)<1e-9){if(a[k]<min||a[k]>max)return false;continue}
    const t=(min-a[k])/d,u=(max-a[k])/d
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u))
    if(lo>hi)return false
  }
  return true
}
// The closest point on the segment in scaled space tests the entire capsule
// against the chest, pelvis and head, even with a palm beyond the far side.
function insideBody(a,b,y,rx,ry,rz){
  const q=v(a.x/rx,(a.y-y)/ry,a.z/rz),d=v((b.x-a.x)/rx,(b.y-a.y)/ry,(b.z-a.z)/rz)
  const nearest=add(q,d,clamp(-dot(q,d)/(dot(d,d)||1),0,1))
  return dot(nearest,nearest)<1
}
function elbow(f,shoulder,hand,sign){
  const reach=sub(hand,shoulder),axis=unit(reach),pole=f.rotate(v(sign*.62,-.95,-.65))
  const bend=unit(add(pole,axis,-dot(axis,pole)))
  return add(blend(hand,shoulder,.5),bend,Math.sqrt(Math.max(0,.29**2-dot(reach,reach)/4)))
}
function contact(f,shoulder,hand,sign,boxes,h){
  const joint=elbow(f,shoulder,hand,sign),a=f.torso(hand),b=f.torso(joint)
  const blocked=(id,palm)=>{if(h)h.part=palm?'hand':'forearm';return id}
  const torso=end=>insideBody(a,end,-.105,.222,.302,.191)||insideBody(a,end,-.39,.211,.22,.185)
  if(torso(b))return blocked('torso',torso(a))
  if(insideBody(a,b,.282,.157,.205,.164))return blocked('head',insideBody(a,a,.282,.157,.205,.164))
  const wrist=f.world(hand),el=f.world(joint)
  if(Math.min(wrist.y,el.y)<radius)return blocked('floor',wrist.y<radius)
  for(const box of boxes)if(intersects(wrist,el,box))return blocked(box[0],intersects(wrist,wrist,box))
  return null
}

function start(local,normal,curl,spread){
  return {point:local,velocity:v(),normal,curl,spread}
}
function advance(c,goal,dt,t,u){
  // Cubic Hermite with the incoming velocity retained on a retarget. Limit
  // the actual derivative too, since the chest may be moving under the cue.
  const desired=add(blend(c.origin,goal,u),c.initial,c.duration*t*(1-t)**2)
  const delta=sub(desired,c.point),distance=length(delta)
  if(distance<1e-8||!dt)return desired
  const speed=Math.min(2,distance/dt,Math.sqrt(32*length(sub(goal,c.point)))+.075)
  const dv=sub(scale(delta,speed/distance),c.velocity)
  const next=add(c.velocity,dv,Math.min(1,dt*18/(length(dv)||1)))
  return add(c.point,next,dt)
}

export function solveHands(s,n,dt){
  const p=s.people[n],m=p.motor??={},j=p.joints||{},f=frame(p)
  const floor=p.ground||p.action?.op==='getup'?clamp(p.crouch/.62,0,1):0
  let cache=histories.get(p),boxes
  if(!cache||!dt){cache={};histories.set(p,cache)}
  for(const side of ['right','left']){
    const sign=side==='left'?-1:1,key=sign<0?'left':'hand',id=sign<0?p.heldLeft||p.brace&&p.held:p.held
    const posed=j[side+'Shoulder']||j[side+'ShoulderOut']||j[side+'Elbow']
    const busy=!!(working(p,side)||posed),g=busy?null:p.gesture?.[side]
    const h=m[side]??={curl:{},effort:0}
    h.load=id?(mass[id]||0)/(p.brace?2:1):0;h.busy=busy;h.blocked=null;h.part=null
    const invalid=g!=null&&(!valid(g)||p.gesture.ease!=null&&(!Number.isFinite(p.gesture.ease)||p.gesture.ease<0))
    const c=cache[side]??=start(f.local(p[key]),h.normal?f.turn(h.normal):v(-sign),
      fingers.map((d,i)=>h.curl[d]??relaxed[i]),h.spread??.12)
    if(invalid){
      c.velocity=v();c.key=null
      p[key]=f.world(c.point);h.normal=f.turn(c.normal)
      continue
    }
    const shoulder=add(f.chest,f.rotate(v(.21*sign,.11)))
    let goal=busy?f.local(p[key]):g?add(f.chest,f.rotate(v(...g.at))):resting(p,sign,floor)
    if(!busy){
      const reach=sub(goal,shoulder),d=length(reach)
      if(d>.58)goal=add(shoulder,reach,.58/d)
      if(p.elbows)delete p.elbows[side]
    }
    const support=!busy&&!g&&!j[side+'Wrist']?floor||p.sitProgress||0:0
    // A large one-handed object rests on the open palm. The engine attaches
    // its grip point there, so publish how far the centre is above that point.
    const cradle=supported.has(id),action=p.action
    let lift=1
    if(cradle&&action&&(action.hand||'right')===side){
      if(action.op==='take'&&action.lift)lift=clamp((action.t-action.lift.at)/.22,0,1)
      else if(['place','drop','throw','stow'].includes(action.op))lift=clamp((.55-action.t)/.22,0,1)
    }
    h.gripHeight=cradle?(width[id]+.005)*lift:0
    const normal=p.brace?v(-sign):cradle?directions.up:arc(f.rotate(direction(g,j,side,sign)),directions.down,support)
    const curl=id?grip(id):g?.fingers||fingers.map((d,i)=>{
      const angle=j[side+d[0].toUpperCase()+d.slice(1)]??j[side+'Hand']
      return angle==null?relaxed[i]*(1-.72*support):clamp(angle/90,0,1)
    })
    const spread=g?.spread??(p.brace?.45:id?.035:.12)
    const ease=g?p.gesture.ease??.28:.24
    const stamp=g?[...g.at,...(Array.isArray(g.palm)?g.palm:[g.palm]),...curl,spread,ease].join('/'):busy?id||'work':'free'
    if(stamp!==c.key){
      c.key=stamp;c.elapsed=0;c.origin=c.point;c.initial=c.velocity
      c.fromNormal=c.normal;c.fromCurl=c.curl;c.fromSpread=c.spread
      c.duration=busy?.12:Math.max(.18,ease,.8*length(sub(goal,c.point)))
      if(!g&&!busy&&!c.active)c.elapsed=c.duration
    }
    const t=clamp((c.elapsed+=dt)/c.duration,0,1),u=t*t*(3-2*t)
    c.normal=arc(c.fromNormal,normal,u);h.normal=f.turn(c.normal)
    c.spread=h.spread=c.fromSpread+(spread-c.fromSpread)*u
    c.curl=curl.map((a,i)=>h.curl[fingers[i]]=c.fromCurl[i]+(a-c.fromCurl[i])*u)
    c.active=busy||!!g||t<1
    if(busy){
      c.point=goal;c.world=p[key];c.velocity=v()
      continue
    }
    let next=advance(c,goal,dt,t,u)
    boxes??=obstacles(s,p)
    const test=hand=>contact(f,shoulder,hand,sign,boxes)
    const hit=contact(f,shoulder,next,sign,boxes,h)
    if(hit){
      // Walking can carry the old local pose through a surface. Anchor the
      // sweep to the last world contact, then let the elbow fold behind it.
      let safe=c.world?f.local(c.world):c.point
      if(length(sub(safe,c.point))>.4)safe=c.point
      if(test(safe))safe=resting(p,sign,floor)
      if(test(safe))safe=add(f.chest,f.rotate(v(sign*.275,-.06,.21)))
      if(!test(safe)){
        let lo=0,hi=1
        for(let i=0;i<10;i++){
          const mid=(lo+hi)/2
          if(test(blend(safe,next,mid)))hi=mid;else lo=mid
        }
        next=blend(safe,next,lo)
      }
      h.blocked=hit
    }
    c.velocity=hit||!dt?v():scale(sub(next,c.point),1/dt)
    c.point=next;c.world=p[key]=f.world(next)
    if(g)(p.elbows??={})[side]=f.world(elbow(f,shoulder,next,sign))
  }
}
