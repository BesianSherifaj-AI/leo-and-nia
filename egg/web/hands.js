// Positions and velocities live in the resident's frame (right, up, forward).
// Keeping the path here lets a turn or a moving seat carry the arm along.
import {mass,h as halfHeight,itemWidth,itemHeight,itemDepth} from './item-spec.js'
import {shellContact} from './world-contact.js'
import {writingPose} from './motion/nib.js'
import {recorded} from './gait.js'
import {neighbours,capsuleHit,obstacles,intersects,guardTrunk,jointCurl,relaxedFingers as relaxed} from './limits.js'
import {stirGrip} from './motion/stir.js'
import {grasp} from './motion/grip.js'
import {finishApproach} from './motion/approach.js'
import {trunkPose,spineAngle} from './motion/posture.js'
import {adultJoints,limbDistance,shoulderExtension} from './joints.js'
import {heldHand} from './heldarms.js'

const histories=new WeakMap(),rad=Math.PI/180
const fingers=['thumb','index','middle','ring','pinky']
const v=(x=0,y=0,z=0)=>({x,y,z}),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const add=(a,b,k=1)=>v(a.x+k*b.x,a.y+k*b.y,a.z+k*b.z)
const length=a=>Math.sqrt(dot(a,a)),unit=a=>scale(a,1/(length(a)||1))
const scale=(a,k)=>v(a.x*k,a.y*k,a.z*k),sub=(a,b)=>add(a,b,-1)
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),blend=(a,b,t)=>add(a,sub(b,a),t)
const xyz=['x','y','z']
const directions={up:v(0,1),down:v(0,-1),forward:v(0,0,1),back:v(0,0,-1)}
const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
const point=q=>q!=null&&xyz.every(k=>Number.isFinite(q[k]))
const upperLength=.29, palmLength=.29
// Deltas between the measured pelvis, spine and collar centres in the adult binds.
const tallArm={hip:v(.024,.9378,-.002),spine:[[-.00336,.082376,.01764],[-.003,.07355,.00325],[-.00564,.138274,.00611]],
  collar:.184,span:.186,reach:.610,height:1.80}
const shortArm={hip:v(.024,.87528,-.002),spine:[[-.00336,.068242,.01764],[-.003,.06093,.00325],[-.00564,.114548,.00611]],
  collar:.184,span:.146,reach:.559,height:1.68}
function valid(g){
  return (g.palm==null||g.palm==='in'||g.palm==='out'||Object.hasOwn(directions,g.palm)||tuple(g.palm,3)&&length(v(...g.palm))>1e-6)
    &&(g.fingers==null||tuple(g.fingers,5)&&g.fingers.every(x=>x>=0&&x<=1))
    &&(g.spread==null||Number.isFinite(g.spread)&&g.spread>=0&&g.spread<=1)
}
function frame(p){
  const m=p.motor||{},j=p.joints||{},yaw=(j.torsoYaw||0)*rad+(m.turn||0),pitch=(j.torsoPitch||0)*rad-(m.lean||0)
  const c=Math.cos(yaw),s=Math.sin(yaw),u=Math.cos(pitch),t=Math.sin(pitch)
  const roll=m.fallRoll||0,cr=Math.cos(roll),sr=Math.sin(roll)
  const rotate=a=>{
    const x=cr*a.x+sr*a.y,y=cr*a.y-sr*a.x,z=u*a.z-t*y
    return v(c*x+s*z,u*y+t*a.z,-s*x+c*z)
  }
  const chest=add(v(m.shift||0,.925-(m.drop||0),m.advance||0),rotate(v(0,.38)))
  const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw),base=v(p.x,p.y-(p.crouch||0),p.z)
  const turn=a=>v(cs*a.x+sn*a.z,a.y,sn*a.x-cs*a.z)
  return {rotate,chest,turn,world:a=>add(base,turn(a)),local:a=>turn(sub(a,base)),
    torso:a=>{
      const r=sub(a,chest),f=s*r.x+c*r.z,x=c*r.x-s*r.z,y=u*r.y-t*f
      return v(cr*x-sr*y,sr*x+cr*y,t*r.y+u*f)
    }}
}
export function chestPoint(p,offset){
  const f=frame(p)
  return f.world(add(f.chest,f.rotate(v(...offset))))
}
export function chestOffset(p,world){
  const f=frame(p),a=f.torso(f.local(world))
  return [a.x,a.y,a.z]
}
// Action controllers already move the working palm. Leave the other one free.
const twoHands=new Set(['swap','perform','dance','emote','shoot','plant','weather','stargaze','write',
  'guard','forms','label','store','fetch','cook','type','scope','make','climb'])
const oneHand=new Set(['catch','give','accept','push','stow','retrieve','throw','place','draw','erase','spray','wipe',
  'highfive','mark','lights','eat','water','harvest','blocks','unform','examine','press','fire','handover'])
function working(p,side){
  const right=side==='right',a=p.action
  if(right?p.held||p.lower||p.offer:p.heldLeft||p.brace==='left')return true
  if(p.motor?.[side]?.keyed!=null)return true
  if(p.ride&&!p.goals?.[side]&&!p.gesture?.[side]?.at)return true
  if(!a)return false
  if(a.press)return a.side===side
  if(a.op==='phone'&&a.state?.reach)return a.state.key===(right?'hand':'left')
  if(a.op==='take'||a.op==='drop')return a.both||a.release?.item==='cube'||(a.hand||'right')===side
  if(['raise','wave','salute'].includes(a.op))return (a.target==='left'?'left':'right')===side
  if(a.op==='point'||a.op==='control')return a.side===side
  if(a.op==='ride')return a.handReady??a.begin!=null
  if(a.op==='off')return a.begin!=null
  if(a.op==='scope')return a.on!=null
  if(a.op==='cook')return a.began!=null
  if(a.op==='blocks')return right
  if(a.op==='push')return !!a.load&&(right||a.pair)
  if(a.op==='greet')return (a.kind==='handshake'?a.joined!=null:!!a.met)&&(a.kind==='hug'||(a.kind==='shoulder touch'&&a.hand==='left'?!right:right))
  return twoHands.has(a.op)||right&&oneHand.has(a.op)
}
export function handActivity(p,side){
  const a=p.action,j=p.joints,m=p.motor?.[side]
  if(m?.keyed!=null)return 'working'
  if(p.goals?.[side]||p.goals?.[side+'Elbow']||p.gesture?.[side]||
    ['raise','wave','salute','point','body','pose','greet','highfive'].includes(a?.op)&&working(p,side)||
    ['Shoulder','ShoulderOut','Elbow','Wrist','Hand','Thumb','Index','Middle','Ring','Pinky'].some(key=>j?.[side+key]))return 'posed'
  if(a&&working(p,side)||p.ride||side==='right'&&p.offer)return 'working'
  return 'free'
}
function direction(g,j,side,sign){
  const a=g?.palm
  if(Array.isArray(a))return unit(v(...a))
  if(directions[a])return directions[a]
  if(a==='out')return v(sign)
  const twist=a==='in'?0:(j[side+'Wrist']||0)*rad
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
function smooth(t){
  t=clamp(t,0,1)
  return t*t*(3-2*t)
}
function rotated(x,y,z,{x:a,y:b,z:c}){
  const cz=Math.cos(c),sz=Math.sin(c),cx=Math.cos(a),sx=Math.sin(a),cy=Math.cos(b),sy=Math.sin(b)
  const u=cz*x-sz*y,w=sz*x+cz*y,d=sx*w+cx*z
  return v(cy*u+sy*d,cx*w-sx*z,-sy*u+cy*d)
}
function shoulders(s,p,n){
  const look=s.cast?.[n]?.look,arm=(look?.body?look.body==='woman':n==='Nia')?shortArm:tallArm
  const k=clamp(Number(look?.height)||arm.height*(look?.size||p.size||1),1.55,1.95)/arm.height
  const pose=trunkPose(p,arm===tallArm,true,arm.hip,k,0,{})
  let spine=v(pose.x,pose.y,pose.z),angle={x:pose.hipPitch,y:pose.spin,z:pose.hipRoll}
  for(let i=0;i<3;i++){
    spine=add(spine,rotated(...arm.spine[i],angle))
    spineAngle(pose,i,angle)
  }
  return {arm,k,spine,angle}
}
function workingReach({arm,k,spine,angle},p,sign,goal){
  const collar=add(spine,rotated(.023*sign,arm.collar+(sign<0?.008:0),-.049,angle))
  const home=add(collar,rotated(sign*arm.span,-.009,.027,angle))
  const delta=sub(goal,v(home.x*k,home.y*k+(p.crouch||0),-home.z*k))
  const elevation=Math.atan2(Math.hypot(delta.x,delta.z),-delta.y)
  const lift=clamp((elevation-.52)/3,adultJoints.collarbone.x[0]*rad,adultJoints.collarbone.x[1]*rad)
  const turn=clamp(delta.z*2,adultJoints.collarbone.y[0]*rad,adultJoints.collarbone.y[1]*rad)
  const across=arm.span*Math.cos(lift)
  const world=add(collar,rotated(sign*across*Math.cos(turn),arm.span*Math.sin(lift)-.014,.027-across*Math.sin(turn),angle))
  const socket=v(world.x*k,world.y*k+(p.crouch||0),-world.z*k)
  const ray=sub(goal,socket),distance=length(ray),max=arm.reach*k
  return distance>max?add(socket,ray,max/distance):goal
}
function legContact(f,p,sign,goal){
  if(goal.y>.98||!p.knees&&!p.ground&&p.crouch<.30&&p.action?.op!=='climb')return null
  const m=p.motor||{},y=.91-(m.drop||0)
  const back=p.ground?0:.194*smooth((p.crouch||0)/.64)*(1-(p.sitProgress||0))
  let target=goal,blocked
  for(const side of ['left','right']){
    const foot=p.feet?.[side]
    if(!foot)continue
    const hip=v((side==='left'?-.103:.103)+(m.shift||0),y,(m.advance||0)-back)
    const ankle=f.local(v(foot.x,foot.y+.104,foot.z)),span=sub(ankle,hip),distance=length(span)
    const along=unit(span),forward=unit(add(v(0,0,1),along,-along.z))
    const knee=p.knees?.[side]?f.local(p.knees[side]):add(blend(hip,ankle,.5),forward,Math.sqrt(Math.max(0,.403**2-distance**2/4)))
    for(const [from,to,r,name] of [[hip,knee,.081,'thigh'],[knee,ankle,.068,'shin']]){
      const ray=sub(to,from),offset=sub(target,from)
      const near=add(from,ray,clamp(dot(offset,ray)/(dot(ray,ray)||1),0,1))
      const radial=sub(target,near),gap=length(radial)
      if(gap>=r)continue
      target=add(near,gap<1e-6?v(sign):scale(radial,1/gap),r)
      blocked=side+' '+name
    }
  }
  return blocked?{target,blocked}:null
}
const onFloor=p=>p.ground||p.action?.op==='getup'?clamp(p.crouch/.62,0,1):0
function resting(p,sign,floor,name,scale=1){
  const m=p.motor||{},seat=p.sitProgress||0,drive=m.drive||0
  const pose=m.pose||p.posture,relax=pose?.relax??.62,weight=sign*(pose?.weight||0)
  const swing=sign*(m.cycle?.arm??-clamp((m.turn||0)*1.85,-.22,.22))
  const flex=clamp(m.cycle?.elbow||0,0,1.5)
  // The wrist hangs below the shoulder with a small carrying angle. Loading
  // a leg drops the shoulder above it, leaving the other arm a little freer.
  const tension=.62-relax
  const gap=name==='Leo'?.042-.004*sign:name==='Nia'?.012+.003*sign:.026
  const free=v(sign*(.220+gap*(pose?.stance||0)+.016*tension+.006*drive)+(m.shift||0),
    .802+.021*tension-.011*weight+.92*swing*swing+.18*swing+.021*drive-(m.drop||0),
    .064+.026*tension-.012*weight+swing+.026*drive+.17*(m.lean||0))
  // A free swing hangs from this body's shoulder rather than from a
  // shared world height. Keep the elbow soft as it passes the seam.
  if(!seat&&!floor&&drive){
    const walking=smooth(drive/.67)*(1-smooth((flex-.32)/.55))
    // A relaxed elbow still needs clearance at the bottom of the
    // swing, including the taller shoulder on the original bind.
    free.y-=walking*(name==='Nia'?.024:.007)
    free.z+=walking*((name==='Nia'?.009:.056))
  }
  if(!seat&&!floor){
    const squat=smooth((p.crouch||0)/.43)
    const turn=clamp(Math.abs((p.joints?.torsoYaw||0)/42),0,1)
    const knee=p.knees?.left||p.knees?.right
    free.x+=sign*(.113*squat+.078*turn+(knee?.017:0)+.015*clamp(Math.abs(m.turn||0)*8,0,1))
    free.z+=.075*squat
    // Keep the free forearm above the row being laid. Otherwise a turn
    // traps the hanging hand against the corner of the preceding block.
    if(sign<0&&p.action?.op==='blocks'){
      free.y+=.27*squat
      free.z+=.084*squat
    }
  }
  // Rotate the forearm about the elbow, retaining the stride's signed swing.
  if(flex){
    free.y+=.29*(Math.cos(.24)-Math.cos(.24+flex))
    free.z+=.29*(Math.sin(.24+flex)-Math.sin(.24))
    const jog=smooth((flex-.34)/.72)
    free.z+=jog*(.016+.39*swing)
    free.y+=jog*(.047+.67*swing)
    free.x+=sign*jog*(.024-.125*swing)
  }
  if(m.fall){
    // A free arm plants ahead of the falling shoulder, palm towards the floor.
    const side=sign*(m.fallSide||0),front=m.fallForward||0,away=Math.max(0,-side)
    const brace=v(sign*(.456+.093*Math.max(0,side))+(m.shift||0),p.crouch+radius,
      .115+.17*front-.26*away)
    // Open to either side of the rising knees. On a sideways fall the
    // unloaded arm counterbalances instead of reaching across both legs.
    const q=blend(free,brace,m.fall)
    q.x=free.x+(brace.x-free.x)*Math.min(1,2.4*m.fall)
    q.y+=.41*away*Math.min(1,1.65*m.fall)
    if(p.fall?.phase==='down'){
      // Once the hips bear the weight the far hand can settle behind the knee.
      q.x-=sign*.085*away
      q.y-=.235*away
      q.z-=.09*away
    }
    return q
  }
  if(p.action?.op==='jump'){
    // Free arms follow the requested push-off. Hand work and deliberate poses have already taken priority.
    const lift=p.air||p.vy?clamp((p.vy+3.4)/5.3,0,1):smooth(((p.action.launch||0)-.42)/.58)
    free.z+=.30*lift-.085*clamp(p.crouch/.134,0,1)
    free.y+=.33*lift
    free.x+=sign*.09*lift
  }
  if(floor){
    const lay=p.recline||0,lead=sign<0
    const brace=v(sign*(.367-.054*lay),.62+radius,-.126+.094*lay)
    const hand=blend(free,brace,floor)
    // First hand reaches back beside the hip. The free arm balances
    // forward over the knees until the seat can take its weight.
    const transfer=Math.sin(Math.PI*floor)**2
    hand.z+=transfer*(lead?-.09:.26)
    hand.y+=transfer*(lead?-.064:.185)
    return hand
  }
  if(!seat)return free
  // The shorter torso takes its support farther along the thigh. Scale
  // the rise from the seat so larger thighs clear the approaching palm.
  const short=name==='Nia',rise=short?.154:sign>0?.173:.153
  const height=.5+rise+Math.max(0,scale-1)*.24
  return blend(free,v(sign*.115,height+.31,short?.365:.245),seat)
}
export function restPalm(p,sign){
  return frame(p).world(resting(p,sign,onFloor(p),p.gait?.resident))
}

const radius=.042
// The closest point on the segment in scaled space tests the entire capsule
// against the chest, pelvis and head, even with a palm beyond the far side.
function insideBody(a,b,y,rx,ry,rz){
  const q=v(a.x/rx,(a.y-y)/ry,a.z/rz),d=v((b.x-a.x)/rx,(b.y-a.y)/ry,(b.z-a.z)/rz)
  const nearest=add(q,d,clamp(-dot(q,d)/(dot(d,d)||1),0,1))
  return dot(nearest,nearest)<1
}
// A straight interpolation between two possible positions can pass through
// the abdomen. Steer the desired path around its front, before limiting the
// acceleration. Actual contact is still tested on the whole forearm below.
function aroundChest(f,from,to){
  const d=length(sub(to,from)),t=Math.min(1,.15/(d||1))
  const a=f.torso(blend(from,to,t))
  if(a.z<.02||a.z>.23||Math.abs(a.x)>.25||a.y>.23||a.y<-.63)return to
  const front=(y,rx,ry,rz)=>rz*Math.sqrt(Math.max(0,1-(a.x/rx)**2-((a.y-y)/ry)**2))
  const z=Math.max(front(-.105,.243,.318,.22),front(-.39,.233,.242,.212))
  if(z<=a.z)return to
  a.z=z
  return add(f.chest,f.rotate(a))
}
function elbow(f,shoulder,hand,sign,hint){
  const reach=sub(hand,shoulder),axis=unit(reach)
  const local=f.torso(hand)
  const cross=clamp((.24-sign*local.x)/.21,0,1)*clamp(local.z/.15,0,1)
  let pole=hint?sub(hint,shoulder):f.rotate(v(sign*(.62+.54*cross),-.95+.38*cross,-.65+1.57*cross))
  let bend=add(pole,axis,-dot(axis,pole))
  if(dot(bend,bend)<1e-6){
    pole=f.rotate(v(sign))
    bend=add(pole,axis,-dot(axis,pole))
    if(dot(bend,bend)<1e-6){
      pole=f.rotate(v(0,-1))
      bend=add(pole,axis,-dot(axis,pole))
    }
  }
  bend=unit(bend)
  const distance=limbDistance(length(reach),upperLength,palmLength,adultJoints.elbow.x[1])
  const along=(upperLength**2-palmLength**2+distance**2)/(2*distance)
  return add(add(shoulder,axis,along),bend,Math.sqrt(Math.max(0,upperLength**2-along**2)))
}
function contact(s,p,f,shoulder,hand,sign,boxes,h,hint,joint=elbow(f,shoulder,hand,sign,hint)){
  const a=f.torso(hand),b=f.torso(joint)
  const blocked=(id,palm)=>{if(h)h.part=palm?'hand':'forearm';return id}
  const torso=end=>insideBody(a,end,-.105,.222,.302,.191)||insideBody(a,end,-.39,.211,.22,.185)
  if(torso(b))return blocked('torso',torso(a))
  if(insideBody(a,b,.282,.157,.205,.164))return blocked('head',insideBody(a,a,.282,.157,.205,.164))
  const wrist=f.world(hand),el=f.world(joint)
  if(Math.min(wrist.y,el.y)<radius)return blocked('floor',wrist.y<radius)
  const sh=f.world(shoulder),id=sign>0?p.held:p.heldLeft,item=s.items[id]
  const heldRadius=item?Math.max(radius,itemWidth(id,item)??0,itemDepth(id,item)??0):radius
  const half=item?(itemHeight(id,item)??radius):radius
  for(const box of boxes){
    if(box[0]===id)continue
    const held=item&&intersects(wrist,wrist,[box[0],box[1]-heldRadius,box[2]+heldRadius,box[3]-half,box[4]+half,box[5]-heldRadius,box[6]+heldRadius],-1e-6)
    if(held||intersects(wrist,el,box))return blocked(box[0],held||intersects(wrist,wrist,box))
    if(intersects(el,sh,box,.047)){if(h)h.part='upper arm';return box[0]}
  }
  const wall=shellContact(s,wrist,el,radius)||shellContact(s,el,sh,.047)||item&&shellContact(s,wrist,wrist,heldRadius)
  if(wall)return blocked(wall,!!shellContact(s,wrist,wrist,heldRadius))
  if(boxes.bodies){
    const side=sign>0?'right':'left'
    const hit=capsuleHit(wrist,el,radius,boxes.bodies,side)
    if(hit)return blocked(hit,!!capsuleHit(wrist,wrist,radius,boxes.bodies,side))
    const upper=capsuleHit(el,sh,.046,boxes.bodies,side)
    if(upper){if(h)h.part='upper arm';return upper}
  }
  return null
}

// A paired solve owns just one forearm on each side. Replace that one
// neighbour with the pair's narrower wrist and palm proxies. Keep all
// other clearance tests, including the two upper arms and the furniture.
export function pressArm(s,n,side,peer,other,point,pose){
  const p=s.people[n],f=frame(p),sign=side==='left'?-1:1
  const boxes=obstacles(s,p)
  boxes.bodies=neighbours(s,p).filter(b=>b.id!==peer+' '+other+' arm')
  const sh=pose?f.local(pose.shoulder):add(f.chest,f.rotate(v(.21*sign,.11)))
  const hand=pose?f.local(point):workingReach(shoulders(s,p,n),p,sign,f.local(point))
  const pole=add(sh,f.rotate(v(sign,-.25,-.35)))
  const joint=pose?f.local(pose.elbow):elbow(f,sh,hand,sign,pole)
  return {hand:f.world(hand),elbow:f.world(joint),blocked:contact(s,p,f,sh,hand,sign,boxes,null,null,joint)}
}

// Start the ordinary hand controller's release at the solved world point.
export function setPressHand(p,side,arm,normal,axis,dt){
  const f=frame(p),key=side==='left'?'left':'hand',h=p.motor[side],c=histories.get(p)[side]
  c.velocity=scale(sub(arm.hand,p[key]),1/dt)
  c.velocity=f.turn(c.velocity)
  c.world=p[key]=arm.hand;c.point=f.local(arm.hand)
  ;(p.elbows??={})[side]=arm.elbow
  h.normal=normal;c.normal=f.turn(normal)
  h.gripAxis={...axis,weight:1};h.follow=0
  for(const d of fingers)h.curl[d]=.02
}

function start(local,normal,curl,spread){
  return {point:local,velocity:v(),normal,curl,spread}
}
function advance(c,goal,dt,t,u,f,gesture){
  if(c.releasing){
    // A released working arm follows one continuous minimum-jerk return.
    // Retain its incoming velocity and end with zero velocity and acceleration.
    const momentum=t*(1+t*t*(-6+t*(8-3*t)))
    const released=add(blend(c.origin,goal,u),c.initial,c.duration*momentum)
    return f?aroundChest(f,c.point,released):released
  }
  // Cubic Hermite with the incoming velocity retained on a retarget. Limit
  // the actual derivative too, since the chest may be moving under the cue.
  let desired=add(blend(c.origin,goal,u),c.initial,c.duration*t*(1-t)**2)
  if(gesture&&t<1){
    // Only a requested beat gets a preparation. Start from the elbow
    // and lift through the accent without moving either endpoint.
    const envelope=64*t**3*(1-t)**3
    const extent=Math.min(1,length(sub(goal,c.origin))/.23)
    desired.y+=extent*envelope*(.073*t-.028)
    desired.z+=extent*envelope*(.055*t-.029)
  }
  if(f)desired=aroundChest(f,c.point,desired)
  const delta=sub(desired,c.point),distance=length(delta)
  if(distance<1e-8||!dt)return desired
  // A sampled goal carries velocity through an intermediate key. Braking to
  // rest at every sample would leave the hand behind even on a steady sweep.
  const along=c.aim?clamp(dot(sub(goal,c.aim),delta)/(distance*dt),0,2):0
  const speed=Math.min(2,distance/dt,Math.sqrt(along*along+32*length(sub(goal,c.point)))+.075)
  const dv=sub(scale(delta,speed/distance),c.velocity)
  const next=add(c.velocity,dv,Math.min(1,dt*18/(length(dv)||1)))
  return add(c.point,next,dt)
}

export function solveHands(s,n,dt){
  const p=s.people[n],m=p.motor??={},j=p.joints||{}
  let cache=histories.get(p)
  if(!cache||!dt){
    cache={}
    histories.set(p,cache)
  }
  if(cache.reachLean&&m.lean===cache.reachLean.applied)m.lean=cache.reachLean.base
  let shoulderPose
  const action=p.action,placing=p.lower?.placing&&p.lower
  const reach=placing?placing.origin:p.setDown?p.setDown.place:action?.op==='take'?action.reach?.position:action?.op==='place'?action.place:null
  const progress=placing?1-smooth((s.time-placing.at)/.64):p.setDown?p.setDown.u:action?.gripProgress
  const baseLean=m.lean||0
  if(reach&&progress){
    const low=smooth((.30-reach.y+p.y)/.22)
    const bend=smooth((p.crouch||0)/.68)
    // A floor transfer rotates at the hips as the hand nears the grip.
    // Bending the knees alone moves the pelvis back and can lose the reach.
    m.lean=baseLean+.30*low*bend*smooth(progress)
  }
  const wantedLean=m.lean
  let boxes=guardTrunk(s,p)
  if(m.lean!==wantedLean)cache.guardLean=m.lean
  else if(dt&&Number.isFinite(cache.guardLean)&&!p.fall){
    // Picking up the object clears its obstacle. Ease into the newly
    // available space without taking the shoulders off both grip points.
    const delta=(m.lean||0)-cache.guardLean,max=dt*1.1
    if(Math.abs(delta)>max)m.lean=cache.guardLean+=clamp(delta,-max,max)
    else delete cache.guardLean
  }
  cache.reachLean=reach?{base:baseLean,applied:m.lean}:null
  const floor=onFloor(p),f=frame(p)
  const look=p.sitProgress?s.cast?.[n]?.look:null
  const height=(look?.body?look.body==='woman':n==='Nia')?1.68:1.80
  const size=look?clamp(Number(look.height)||height*(look.size||1),1.55,1.95)/height:1
  for(const side of ['right','left']){
    const sign=side==='left'?-1:1,key=sign<0?'left':'hand',id=sign<0?p.heldLeft||p.brace&&p.held:p.held
    const world=p.goals?.[side],pole=p.goals?.[side+'Elbow'],requested=world!=null||pole!=null
    const posed=!world&&(j[side+'Shoulder']||j[side+'ShoulderOut']||j[side+'Elbow'])
    const work=working(p,side),busy=!!(work||posed&&!pole)
    const bodyHand=p.action?.op==='body'&&p.action.frames?.[p.action.i??0]?.keep?.includes(side+'Hand')===false
    const gesture=p.gesture?.[side],held=gesture?.independent&&heldHand(p,side)
    const expression=gesture?.independent&&(bodyHand||held&&!(gesture.owner&&gesture.started>=held.at))?null:gesture
    const g=busy?null:world??(!posed&&expression?.at?expression:null)
    const h=m[side]??={curl:{},effort:0}
    if(h.gripAxis)delete h.gripAxis
    h.load=id?(mass[id]||0)/(p.brace?2:1):0;h.busy=busy;h.blocked=null;h.part=null
    h.error=h.elbowError=h.reachGap=0;h.clipped=work&&requested?'working':null
    const ease=world?.ease??pole?.ease??(g?p.gesture?.ease??.28:.24)
    const invalid=!busy&&(world!=null&&!point(world)||pole!=null&&!point(pole)
      ||g!=null&&(!valid(g)||!world&&(!tuple(g.at,3)||g.at.some(x=>Math.abs(x)>=100)))
      ||!Number.isFinite(ease)||ease<0)
    const c=cache[side]??=start(f.local(p[key]),h.normal?f.turn(h.normal):v(-sign),
      fingers.map((d,i)=>h.curl[d]??relaxed[i]),h.spread??.12)
    if(invalid){
      c.velocity=v();c.key=null
      p[key]=f.world(c.point);h.normal=f.turn(c.normal);h.clipped='invalid'
      continue
    }
    const shoulder=add(f.chest,f.rotate(v(.21*sign,.11)))
    const free=resting(p,sign,floor,n,size)
    if(busy&&(p.action?.op==='ride'||p.action?.op==='off')&&p.action.begin!=null){
      // The door may swing farther than an arm can reach. Let go and
      // transfer to the wheel rather than carrying the hand through the seat.
      const delta=sub(f.local(p[key]),shoulder)
      const target=f.world(add(shoulder,delta,Math.min(1,.556/(length(delta)||1))))
      const from=c.world||p[key]
      const distance=length(sub(target,from))||1
      // Brake before the handle, so the hand does not stop dead at full speed.
      const speed=Math.min(1.96*(p.pedals&&p.gait?.seatTransfer!=null?smooth(p.gait.seatTransfer):1),Math.sqrt(56*distance))
      p[key]=blend(from,target,Math.min(1,dt*speed/distance))
    }
    if(p.recline&&!g&&!pole&&!busy){
      // The floor carries the arm while the torso descends past it.
      // A chest collision fallback here would lift both hands off the mat.
      c.point=free;c.world=p[key]=f.world(free);c.velocity=v()
      h.normal=f.turn(directions.down);h.support=1
      const elbow=f.world(v(sign*.351,.695,-.122-.193*p.recline))
      ;(p.elbows??={})[side]=elbow
      continue
    }
    let goal=busy||posed?f.local(p[key]):world?f.local(world):g?add(f.chest,f.rotate(v(...g.at))):free
    const asked=goal
    // A hanging arm lowers its shoulder blade. Use the same offset for the
    // reach and the obstacle tests, keeping the chest origin fixed for cues.
    const hang=clamp((shoulder.y-goal.y-.27)/.30,0,1)
    shoulder.y-=hang*(.037+.019*(m.pose?.relax??p.posture?.relax??.62))
    shoulder.y-=hang*sign*.011*(m.pose?.weight||0)
    // Match the shorter bind on free swings. A high, shared shoulder
    // otherwise shortens the forward reach and holds the elbow behind.
    if(!busy&&!g&&!pole&&n==='Nia')shoulder.y-=.042*hang*smooth((m.drive||0)/.64)
    let hint
    if(!busy){
      if(pole){
        const arm=unit(sub(f.local(pole),shoulder))
        hint=add(shoulder,arm,upperLength)
        if(!g&&!posed){
          // With no palm constraint the forearm hangs from the guided elbow.
          goal=add(hint,unit(v(-sign*.015,-.28,.072)),palmLength)
        }
        const last=c.hint||elbow(f,shoulder,c.point,sign)
        const delta=sub(hint,last),distance=length(delta)
        hint=add(last,delta,Math.min(1,dt*2/(distance||1)))
      }
      if(g){
        const q=f.torso(goal),up=Math.atan2(Math.max(0,q.y+.12),Math.hypot(q.x,q.z))/rad
        const rear=(upperLength+palmLength)*Math.sin(shoulderExtension(up)*rad)-.12*smooth((q.y+.12)/.45)
        if(q.z< -rear){
          q.z=-rear
          goal=add(f.chest,f.rotate(q))
          h.clipped='shoulder'
        }
      }
      const reach=sub(goal,shoulder),d=length(reach),stop=limbDistance(d,upperLength,palmLength,adultJoints.elbow.x[1])
      if(d!==stop){
        goal=add(shoulder,d>1e-8?scale(reach,1/d):v(0,-1),stop)
        if(g||pole)h.clipped??='reach'
      }
      if(p.elbows)delete p.elbows[side]
    }
    // Turn the hand and open the fingers before impact, while the wrist
    // still has room to rotate without dragging the fingertips on the floor.
    const support=!busy&&!g&&!pole&&!j[side+'Wrist']?(m.fall?clamp(m.fall/.78,0,1):floor||p.sitProgress||0):0
    h.support=support
    if(!busy&&!support){
      const legs=legContact(f,p,sign,goal)
      if(legs){
        goal=legs.target
        if(g||pole)h.clipped??=legs.blocked
      }
    }
    // The thigh now carries the palm. Mark the measured support so the
    // passive shoulder settling pass cannot rotate it off the leg.
    if(support&&p.sitProgress)h.busy=true
    // A large one-handed object rests on the open palm. The engine attaches
    // its grip point there, so publish how far the centre is above that point.
    const action=p.action,grip=work?grasp(s,id,action,side,p):null
    const pen=id&&/^pen\d*$/.test(id)&&side==='right'
    const writing=pen&&action?.op==='draw'&&(!action.strokes||action.nib)
    const leaving=pen&&(p.lower?.nib||p.lower?.writing)
    if(writing||leaving){
      const board=(writing?action:p.lower).nib!=='down'
      const u=writing?smooth(action.t/(board?.17:.205)):1-smooth((s.time-p.lower.at)/(board?.47:.31))
      h.nib=writingPose(p,writing?action:p.lower,u)
    }else if(h.nib)delete h.nib
    if(grip?.pose.contact)h.contact=grip.pose.contact
    else if(h.contact)delete h.contact
    const cradle=grip?.pose.up
    let lift=1
    if(cradle&&action&&(action.hand||'right')===side){
      if(action.op==='take'&&action.lift)lift=clamp((action.t-action.lift.at)/.22,0,1)
      else if(['place','drop','throw','stow'].includes(action.op))lift=clamp((.55-action.t)/.22,0,1)
    }
    h.gripHeight=cradle&&id?((halfHeight[id]??0)+.005)*lift:0
    const shove=action?.op==='push'&&busy&&!id?action.pressure||0:0
    const salute=action?.op==='salute'&&busy&&!id?smooth(Math.min(action.t,1.5-action.t)/.59):0
    if(salute)h.salute=salute
    else if(h.salute)delete h.salute
    h.pressing=shove
    const cooking=stirGrip(p,side)
    const shapeCue=!work&&!p.recline&&!m.fall&&expression?.independent?expression:null
    const normal=cooking?f.turn(cooking.normal):salute?arc(v(-sign),directions.forward,salute):shove?arc(v(-sign),directions.forward,shove):h.nib?f.turn(h.nib.normal):h.keyNormal?f.turn(h.keyNormal):p.brace?v(-sign):cradle?directions.up:
      arc(f.rotate(direction(g??(!posed?shapeCue:null),j,side,sign)),directions.down,support)
    const knob=action?.op==='scope'?action.bowed||0:0
    const handle=h.rung??(p.ride&&busy?1:null)
    let curl=cooking?cooking.curl:h.nib?[.57,.46,.52,.47,.56]:grip?.pose.curl??g?.fingers??shapeCue?.fingers??fingers.map((d,i)=>{
      if(knob&&!id){
        const grip=side==='right'?[.64,.58,.38,.26,.23]:[.49,.36,.46,.51,.56]
        return relaxed[i]+knob*(grip[i]-relaxed[i])
      }
      if(shove||salute)return relaxed[i]*(1-.87*Math.max(shove,salute))
      if(handle!=null)return .18+handle*(i===0?.58:.53)
      return jointCurl(j,side,d[0].toUpperCase()+d.slice(1))??
        (relaxed[i]*(1-.33*(m.pose?.stance||0))+(i?.27:.17)*smooth((m.cycle?.elbow||0)/1.1))*(1-.88*support)
    })
    // Only an actual device input flexes the thumb. Merely holding the
    // phone, reading its screen or thinking about a task produces no taps.
    if(id&&action?.op==='phone'&&action.state?.key===key&&!action.state.reach&&/^phone\d+$/.test(id)){
      const press=Math.sin(Math.PI*clamp(action.t/.31,0,1))**2
      if(press>0){
        const shape=curl.slice()
        shape[0]=clamp(shape[0]+.21*press,0,1)
        curl=shape
      }
    }
    const spread=g?.spread??grip?.pose.spread??shapeCue?.spread??.12
    // A moving world target is one continuous reach, including sampled
    // keyframes. Re-starting the easing clock on each sample would freeze it.
    const stamp=busy?id||(grip?'reach':'work'):requested?'goal':g?.beat?'beat':g?
      [...g.at,...(Array.isArray(g.palm)?g.palm:[g.palm]),...(g.independent?[]:[...curl,spread]),ease].join('/'):'free'
    if(stamp!==c.key){
      c.key=stamp;c.elapsed=0;c.origin=c.point;c.initial=c.velocity
      c.fromNormal=c.normal;c.fromCurl=c.curl;c.fromSpread=c.spread
      c.releasing=stamp==='free'&&c.working
      c.duration=c.releasing?.46:busy?.12:requested&&ease===0?.001:Math.max(.18,ease,.8*length(sub(goal,c.point)))
      if(!g&&!busy&&!requested&&!c.active)c.elapsed=c.duration
    }
    c.working=busy
    const t=clamp((c.elapsed+=dt)/c.duration,0,1),u=smooth(t)
    // Prepare only a commanded reach. At peak aperture the thumb and index
    // are open. The outer fingers start wrapping a little earlier.
    const preparing=grip&&!id,phase=preparing?grip.reach:t
    const shape=preparing?smooth(phase/.57):g&&!requested?smooth(p.speaking?(t-.17)/.83:t/.84):u
    const close=preparing?smooth((phase-.53)/.47):1
    c.normal=arc(c.fromNormal,normal,preparing?smooth(phase/.78):u);h.normal=f.turn(c.normal)
    const aperture=spread+(1-close)*.23*(1-spread)
    const freeShape=!work&&(shapeCue||c.shape),shapeRate=clamp(dt*8,0,1)
    c.spread=h.spread=freeShape?c.spread+shapeRate*(aperture-c.spread):c.fromSpread+(aperture-c.fromSpread)*shape
    let bend=shape,fromCurl=c.fromCurl
    if(g?.beat){
      if(c.accent!==curl){
        c.accent=curl;c.accentFrom=c.curl;c.accentTime=0
        const travel=Math.max(...curl.map((v,i)=>Math.abs(v-c.curl[i])))
        // Minimum-jerk peak speed and acceleration for up to 110 degrees.
        c.accentDuration=Math.max(.072,.13*travel,Math.sqrt(.00993*travel))
      }
      const t=clamp((c.accentTime+=dt)/c.accentDuration,0,1)
      bend=t*t*t*(10+t*(6*t-15));fromCurl=c.accentFrom
    }else c.accent=null
    c.curl=curl.map((a,i)=>{
      if(preparing){
        const start=.56-.035*i
        a*=1-(i<2?.73:.48)*(1-smooth((phase-start)/(1-start)))
      }
      const from=freeShape?c.curl[i]:fromCurl[i]
      return h.curl[fingers[i]]=from+(a-from)*(freeShape?shapeRate:bend)
    })
    c.shape=!!shapeCue||!!freeShape&&(t<1||Math.abs(c.spread-aperture)>.004||c.curl.some((value,i)=>Math.abs(value-curl[i])>.004))
    // Start a chosen cue at the shoulder. The fingers finish at the stroke.
    h.prepare=g&&!requested?.023*Math.sin(Math.PI*smooth(t/.64)):0
    c.active=busy||!!g||requested||t<1
    // Keep the passive shoulder pose out until a released hand has come
    // back down. Dropping a tool or ending a guard only releases the goal.
    h.returning=busy||!!g||requested||t<.91
    if(busy){
      h.follow=0
      if(h.keyNormal&&h.keyed===1)h.normal=f.turn(c.normal=normal)
      const previous=c.world?f.local(c.world):c.point
      c.world=action?.gripPose?.[key]||p[key]
      c.point=c.world===p[key]?goal:f.local(c.world)
      if(work&&c.world===p[key]){
        const reached=workingReach(shoulderPose??=shoulders(s,p,n),p,sign,c.point)
        const legs=legContact(f,p,sign,reached),accepted=legs?.target??reached
        if(accepted!==c.point){
          h.reachGap=length(sub(c.point,accepted))
          c.point=accepted
          const current=p[key]
          c.world=p[key]=f.world(accepted)
          // The nib and pads move with the solved palm. A clipped reach
          // cannot leave the rendered tool floating at its old target.
          if(h.nib){
            const x=c.world.x-current.x,y=c.world.y-current.y,z=c.world.z-current.z
            h.nib.tip.x+=x;h.nib.tip.y+=y;h.nib.tip.z+=z
            for(const d of fingers){
              const pad=h.nib.pads[d]
              if(pad){pad.x+=x;pad.y+=y;pad.z+=z}
            }
          }
          h.clipped??=legs?.blocked??'reach'
          if(legs){
            h.blocked=legs.blocked
            h.part='hand'
          }
          m.limit='My '+side+' palm is '+(100*h.reachGap).toFixed(1)+' cm short of the target'+
            (legs?' ('+legs.blocked+').':'.')
        }
      }
      const delta=sub(c.point,previous),speed=dt?length(delta)/dt:0
      c.velocity=dt?scale(delta,Math.min(1,3/speed)/dt):v()
      c.hint=null
      if(point(world))h.error=length(sub(world,p[key]))
      if(point(pole))h.elbowError=length(sub(pole,p.elbows?.[side]??f.world(elbow(f,shoulder,goal,sign))))
      continue
    }
    // A final, stationary request still runs up to the real skin contact,
    // including when someone deliberately asks for a point inside the body.
    const moving=c.aim&&length(sub(goal,c.aim))>1e-5
    const route=c.active&&(t<1||moving||length(sub(goal,c.point))>.12&&f.torso(goal).z>.215)
    // Zero endpoint acceleration for a discrete cue and its return to rest.
    // Sampled world goals still carry their incoming velocity through keys.
    const path=!requested&&c.active?t*t*t*(10+t*(6*t-15)):u
    const timing=g&&!requested?recorded(p.speaking?'emphasis':'raising',path,.19):path
    let next=advance(c,goal,dt,t,timing,route?f:null,g&&!requested)
    if(t===1)c.releasing=false
    c.aim=goal
    boxes??=obstacles(s,p)
    if(g||pole||boxes.near)boxes.bodies??=neighbours(s,p)
    const test=hand=>contact(s,p,f,shoulder,hand,sign,boxes,null,hint)
    let hit=contact(s,p,f,shoulder,next,sign,boxes,h,hint)
    if(hit&&hint&&!contact(s,p,f,shoulder,next,sign,boxes)){
      // Preserve palm contact by relaxing a pole that points into the body.
      h.clipped=hit;hint=null;hit=null;h.part=null
    }
    if(hit){
      // Walking can carry the old local pose through a surface. Anchor the
      // sweep to the last world contact, then let the elbow fold behind it.
      let safe=c.world?f.local(c.world):c.point
      if(length(sub(safe,c.point))>.4)safe=c.point
      if(test(safe))safe=free
      if(test(safe))safe=add(f.chest,f.rotate(v(sign*.275,-.06,.21)))
      if(!test(safe)){
        let lo=0,hi=1
        for(let i=0;i<10;i++){
          const mid=(lo+hi)/2
          if(test(blend(safe,next,mid)))hi=mid;else lo=mid
        }
        const surface=blend(safe,next,lo)
        // Keep the tangential component of the remaining travel. Accept
        // each axis only if the whole chain still clears the obstacle.
        for(const k of xyz){
          const old=surface[k]
          surface[k]=next[k]
          if(test(surface))surface[k]=old
        }
        next=surface
      }
      h.blocked=h.clipped=hit
    }
    c.velocity=hit||!dt?v():scale(sub(next,c.point),1/dt)
    // Slight wrist deviation trails the movement. It dies away once the
    // palm stops, without displacing the palm or changing its normal.
    const trail=clamp(sign*.076*c.velocity.z,-.11,.11)
    h.follow=hit||!dt||support||j[side+'Wrist']?0:trail+((h.follow||0)-trail)*Math.exp(-dt/.055)
    c.point=next;c.world=p[key]=f.world(next)
    c.hint=null
    if(g||pole){
      c.hint=elbow(f,shoulder,next,sign,hint)
      p.elbows??={}
      p.elbows[side]=f.world(c.hint)
      if(requested&&g?.palm==null&&!j[side+'Wrist']){
        // Without a chosen palm direction, turning the forearm across the
        // chest carries the palm with it. Keep a vertical wrist neutral.
        const a=sub(f.torso(next),f.torso(c.hint))
        const loose=unit(v(-sign*Math.hypot(a.z,.56*a.y),0,sign*a.x))
        c.normal=arc(c.fromNormal,f.rotate(loose),u)
        h.normal=f.turn(c.normal)
      }
      if(g)h.error=length(sub(asked,next))
      if(pole){
        h.elbowError=length(sub(pole,p.elbows[side]))
        if(h.elbowError>.015&&t===1&&h.error<.015)h.clipped??='elbow'
      }
      if(h.clipped&&t===1){
        const miss=h.clipped==='elbow'?h.elbowError:h.error
        if(miss>.015){
          const part=h.clipped==='elbow'?'elbow':'palm'
          const measured=(miss*100).toFixed(1)+' cm from its target'
          m.limit=h.clipped==='shoulder'?'My '+side+' arm does not go further back. My palm is '+measured+'.':
            'My '+side+' '+part+' is '+measured+' ('+h.clipped+').'
        }
      }
    }
  }
  finishApproach(p,dt)
}
