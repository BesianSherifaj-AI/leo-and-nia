// Contact in the worker's metre frame. The same shoulder/elbow FK that
// poses the arm supplies its moment arms, including shoulder abduction.
import {jointTarget} from './joints.js'
import {maxSpeed,segmentDistance2} from './limits.js'
import {pressArm,setPressHand} from './hands.js'
import {build} from './motion/partner.js'

const speedLimit=.44,friction=.55,compliance=1/180000 // m/s, Coulomb coefficient, m/N
const rad=Math.PI/180,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const add=(a,b,k=1)=>({x:a.x+k*b.x,y:a.y+k*b.y,z:a.z+k*b.z})
const sub=(a,b)=>add(a,b,-1),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z
const size=a=>Math.hypot(a.x,a.y,a.z),scale=(a,k)=>({x:a.x*k,y:a.y*k,z:a.z*k})
const unit=a=>scale(a,1/(size(a)||1)),mix=(a,b,t)=>add(a,sub(b,a),t)
const across=(v,n)=>add(v,n,-dot(v,n))
const towards=(a,b,d)=>mix(a,b,clamp(d/(size(sub(a,b))||1)))
const palm=(p,side)=>side==='left'?p.left:p.hand
const along=(a,b,p)=>clamp(dot(sub(p,a),sub(b,a))/(dot(sub(b,a),sub(b,a))||1))
const down={x:0,y:-1,z:0},up={x:0,y:1,z:0}

export function beginPress(s,n,p,q,a,side){
  const forward={x:Math.sin(p.yaw),y:0,z:-Math.cos(p.yaw)},vertical=a.direction==='down'
  const own=build(s,n,true).size,other=build(s,a.to,true).size
  // Thumb-up profile against a horizontal palm. A higher reaching
  // shoulder clears the thumb sooner. Fitted on the two production binds.
  const reach=palm(q,side).y-q.y+q.crouch
  const forwardArm=clamp((90-(q.joints[side+'ShoulderOut']||0))/60)
  const thumb=.049*clamp((reach-1.25)/.14)*forwardArm
  const handRadius=vertical?.088+thumb-clamp((own-other)*.15,0,.023)-clamp((other-own)*.038,0,.01):.117
  const lateral=clamp(((q.joints[side+'ShoulderOut']||0)-65)/20)
  const initial=unit(sub(palm(q,side),q.elbows[side]))
  return {side,forward,handRadius,lateral,level:Math.hypot(initial.x,initial.z),dir:vertical?down:forward,axis:vertical?forward:up,fore:a.part.endsWith('forearm'),
    own,other,rest:{...q.joints},rates:{},time:0,peakN:0,impulseNs:0,bodyNs:0,travel:0,peakMm:0,
    root:{x:q.x,z:q.z},minSupport:2,forceN:0}
}

// The palm mark sits inside the hand. The forearm ends at the wrist,
// leaving room for the thinner palm pad. The receiving hand is edge-on.
export function pressProxies(c,arm,other){
  const capsule=(a,b,r)=>({a,b,r})
  const pair=(a,k,axis,r,forearm=.037)=>[
    capsule(a.hand,a.hand,r*k),
    capsule(a.elbow,add(a.hand,axis,-.073*k),forearm*k)]
  // At full abduction the palm mark lies beyond the fitted palm. As
  // the forearm slopes down, the thumb turns up into the contact pad.
  const lower=unit(sub(other.hand,other.elbow))
  // On a forward arm the vertical projection of the hand width
  // decreases as it bends away from horizontal.
  const edge=.055*clamp(Math.hypot(lower.x,lower.z)-c.level,-.12,.12)
  const tilt=c.dir.y?c.lateral*clamp((-.132-lower.y)*.12,-.014,.020)+(1-c.lateral)*edge:0
  return [pair(arm,c.own,c.axis,.022,.032),pair(other,c.other,lower,c.handRadius+tilt)]
}
export function proxyGap(a,b){
  return Math.sqrt(segmentDistance2(a.a,a.b,b.a,b.b))-a.r-b.r
}
const minGap=([a,b])=>Math.min(...a.flatMap(x=>b.map(y=>proxyGap(x,y))))

// Implicit spring/damper motors. J is metres per radian at the actual
// material point. J^T F is the external torque, J omega the pad speed.
// Torque scales follow the shoulder and elbow moments in muscles.js.
function motors(c,q,at,k,hold,dt){
  const j=q.joints,side=c.side,point=angles=>{
    const {hand,elbow}=k.posedArm(q,side,angles)
    return mix(elbow,hand,at)
  }
  const start=point(j)
  return [['Shoulder',46,.34],['Elbow',27,.09],['ShoulderOut',46,.34]].map(([name,limit,inertia])=>{
    const key=side+name,angle=j[key]||0,err=((c.rest[key]||0)-angle)*rad
    const J=scale(sub(point({...j,[key]:angle+.01}),start),1/(.01*rad))
    const stiffness=limit*(.33+4.8*hold*hold),cap=limit*hold
    const torque=clamp(stiffness*err,-cap,cap)+limit*.16*err
    const damping=2*Math.sqrt(inertia*stiffness)
    const mobility=dt/(inertia+dt*(damping+dt*stiffness))
    const free=mobility*(torque+inertia*(c.rates[key]||0)/dt)
    return {key,angle,J,free,mobility}
  })
}

// A force-limited hand motor slows under load. Solve one unilateral
// compliant constraint in velocity space, with Coulomb-limited shear.
// Project the last fraction of a mm on A only, never pull B to a goal.
function load(c,q,k,at,normal,gap,drive,hold,dt,aim,hand){
  const joints=motors(c,q,at,k,hold,dt)
  const mobility=speedLimit/drive
  const correction=across(sub(aim,hand),c.dir)
  const free=add(scale(c.dir,speedLimit),unit(correction),Math.min(.22,size(correction)*16))
  let relative=free,inverse=mobility
  for(const m of joints){
    relative=add(relative,m.J,-m.free)
    inverse+=m.mobility*dot(normal,m.J)**2
  }
  // Iterate normal and friction together: a bent elbow also moves the
  // hand sideways under a purely normal load.
  let force=scale(normal,0)
  for(let i=0;i<6;i++){
    let slip=add(relative,force,-mobility)
    for(const m of joints)slip=add(slip,m.J,-m.mobility*dot(m.J,force))
    const pressure=clamp(dot(force,normal)+(dot(slip,normal)-gap/dt-dot(force,normal)*compliance/dt)/
      (inverse+compliance/dt),0,drive)
    const tangent=unit(across(slip,normal))
    const shear=across(add(force,across(slip,normal),1/(mobility+joints.reduce((x,m)=>x+m.mobility*dot(tangent,m.J)**2,0))),normal)
    force=add(scale(normal,pressure),unit(shear),Math.min(friction*pressure,size(shear)))
    force=scale(force,Math.min(1,drive/(size(force)||1)))
  }
  const j={...q.joints}
  for(const {key,angle,J,free,mobility} of joints){
    const rate=clamp((free+mobility*dot(J,force))/rad,-maxSpeed(key),maxSpeed(key))
    j[key]=jointTarget(j,key,angle+rate*dt)
    c.rates[key]=(j[key]-angle)*rad/dt
  }
  return {j,force,velocity:add(free,force,-mobility)}
}

export function releasePress(a,reason){
  const c=a.press
  c.reason??=reason
  c.forceN=0;a.inContact=false
}

export function stepPress(s,n,p,q,a,dt,k,drive,hold){
  const c=a.press,{side,dir,axis,forward,fore}=c
  const hand=palm(p,a.side),elbow=p.elbows?.[a.side]||hand
  const other={hand:palm(q,side),elbow:q.elbows?.[side]}
  if(!other.elbow){c.done=true;return releasePress(a,'arm lowered')}
  const [own,target]=pressProxies(c,{hand,elbow},other)
  const bone=target[fore?1:0],radius=own[0].r+bone.r
  const centre=mix(bone.a,bone.b,.57)
  const inward=fore?unit(across(dir,unit(sub(bone.b,bone.a)))):dir
  const aim=add(centre,inward,-radius)
  const hover=add(aim,inward,-.092)
  // Approach from the free side of the surface. Clear the fingertips
  // before crossing over an upraised arm, also on the return to rest.
  const retreat=clamp(dot(sub(hover,p),forward)-.104,0,fore?.39:Math.max(.24,radius+.105))
  const back=add(hover,forward,-retreat)
  let next,pose,j,force
  if(c.reason){
    c.out=(c.out||0)+dt
    if(!c.over||c.out>.65||size(sub(hand,back))<.025){c.done=true;return}
    const clear=dot(sub(hand,aim),inward)<-.066
    next=towards(hand,clear?back:hover,dt*1.05)
  }else if(!c.near){
    if(a.t-a.reachAt>1.8)return releasePress(a,'out of reach')
    const above=a.direction!=='down'||hand.y>hover.y-.022
    next=towards(hand,above?hover:back,dt*1.18)
    if(above)c.over=true
  }else{
    const t=along(bone.a,bone.b,hand),point=mix(bone.a,bone.b,t)
    const diff=sub(point,hand),normal=unit(diff),gap=size(diff)-radius
    if(c.time&&(gap>.003||dot(normal,dir)<.5))return releasePress(a,'separated')
    if(!c.time&&a.t-a.reachAt>2.3)return releasePress(a,'out of reach')
    if(gap>dt*speedLimit)next=towards(hand,aim,dt*speedLimit)
    else{
      const at=fore?t*(1-.073*c.other/size(sub(other.hand,other.elbow))):1
      const solved=load(c,q,k,at,normal,gap,drive,hold,dt,aim,hand)
      force=solved.force;j=solved.j
      pose=k.posedArm(q,side,j)
      const hit=pressArm(s,a.to,side,n,a.side,pose.hand,pose).blocked
      if(hit)return releasePress(a,'blocked by '+hit)
      next=add(hand,solved.velocity,dt)
      const moved=mix(pose.elbow,pose.hand,at)
      const b=pressProxies(c,{hand,elbow},pose)[1][fore?1:0]
      const closest=mix(b.a,b.b,along(b.a,b.b,next))
      const depth=own[0].r+b.r-size(sub(closest,next))
      if(depth>0)next=add(next,unit(sub(next,closest)),depth)
      // Fraction of available drive power spent moving the arm, F.v
      // divided by |F| times free speed. A stopped arm absorbs no travel.
      const v=dot(sub(moved,point),unit(force))/dt
      c.absorbed=clamp(v/speedLimit)
    }
  }
  const arm=pressArm(s,n,a.side,a.to,side,next)
  const pair=pressProxies(c,arm,pose||other),gap=minGap(pair)
  if(!c.near&&size(sub(arm.hand,hover))<.006)c.near=true
  if(arm.blocked||gap< -1e-8||force&&size(sub(arm.hand,next))>.001){
    if(c.reason)c.done=true
    return releasePress(a,arm.blocked?'blocked by '+arm.blocked:gap< -1e-8?'blocked by arm':'out of reach')
  }
  if(force&&size(force)>0&&proxyGap(pair[0][0],pair[1][fore?1:0])<.001){
    c.start??=sub(other.hand,q)
    for(const key in c.rates){
      q.joints[key]=j[key]
      const held=q.armsHeld?.[side]
      if(held)held.now[key]=j[key]
    }
    k.arms(q,[side])
    const change=sub(sub(palm(q,side),q),c.start)
    c.travel=dot(change,dir)
    c.peakMm=Math.max(c.peakMm,1000*size(change))
    c.forceN=size(force);c.peakN=Math.max(c.peakN,c.forceN)
    c.impulseNs+=c.forceN*dt;c.time+=dt
    c.force=force;a.inContact=true
  }else if(c.time&&!c.reason)return releasePress(a,'separated')
  setPressHand(p,a.side,arm,dir,axis,dt)
}
