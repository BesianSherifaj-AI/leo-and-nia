// Worker-side foot contacts. A swing ends at a world-space footprint that survives turns and snapshot blending.
import {recorded,period,travel,transfer as gaitSample,ease5} from './gait.js'
import {capsuleHit,neighbours,obstacles,intersects} from './limits.js'
import {inside,surfaces} from './places.js'
import {B,cell,isSolid,index,floorAt} from './grid.js'
import {topAt} from './forms.js'
import {startApproach} from './motion/approach.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),unit=x=>clamp(x,0,1)
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),smooth=t=>t*t*(3-2*t)
const sides=['left','right'],rad=Math.PI/180
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
function point(o,yaw,r,y,f){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  return {x:o.x+c*r+s*f,y:o.y+y,z:o.z+s*r-c*f}
}

// Sample a shoe, not the broad collision cylinder used for moving a whole person.
export function groundAt(s,p,x,z){
  if(s.practiceRoom)return 0
  if(inside({x,z})){
    for(const t of [surfaces.bench,surfaces.table])
      if(t&&p.y>=t.top-.01&&Math.abs(x-t.x)<=t.rx&&Math.abs(z-t.z)<=t.rz)return t.top
    const cube=s.items?.cube
    if(cube&&p.y>=cube.y+.25&&Math.abs(x-cube.x)<=.26&&Math.abs(z-cube.z)<=.26)return cube.y+.26
    return 0
  }
  let y=s.forms?.length?topAt(s,x,z,p.y):0
  if(s.grid&&index(s).map.size){
    for(let k=Math.floor((p.y+.05)/B);k>=0&&(k+1)*B>y;k--)
      if(isSolid(cell(s,Math.floor(x/B),k,Math.floor(z/B)))){y=(k+1)*B;break}
  }
  return s.world?.length?Math.max(y,floorAt(s,x,z,p.y,true)):y
}
export function footLevel(s,p,t){
  const sn=Math.sin(t.yaw),cs=Math.cos(t.yaw)
  const h=d=>groundAt(s,p,t.x+sn*d,t.z-cs*d)
  return Math.max(h(-.06),h(0),h(.17))
}
function land(s,p,t){
  const sn=Math.sin(t.yaw),cs=Math.cos(t.yaw)
  const h=d=>groundAt(s,p,t.x+sn*d,t.z-cs*d)
  const heel=h(-.06),toe=h(.17),mid=h(0),slope=(toe-heel)/.23
  // Three samples distinguish a continuous ramp from a tread or a lip.
  if(Math.abs(slope)>.005&&Math.abs(slope)<.65&&Math.abs(heel+.06*slope-mid)<.004){
    t.slope=Math.atan(slope);t.y=mid
  }else t.y=Math.max(heel,toe,mid)
  return t
}
function sole(t,support=1,roll=0,pivot=0){
  // Rotate about the planted heel or metatarsals. The published point remains directly below the ankle in shoe space.
  const f=pivot*(1-Math.cos(roll))
  return {...point(t,t.yaw,0,-pivot*Math.sin(roll),f),yaw:t.yaw,support,roll:roll+(t.slope||0),slope:t.slope||0,pivot}
}
function resting(b){
  const r=(b.roll||0)-(b.slope||0)
  return {...point(b,b.yaw,0,(b.pivot||0)*Math.sin(r),-(b.pivot||0)*(1-Math.cos(r))),yaw:b.yaw,slope:b.slope||0}
}
const natural={Leo:{weight:.56,lean:.026,relax:.56},Nia:{weight:-.68,lean:.046,relax:.74}}
// Stature is already baked into the two binds. Other residents share a
// bind, with one stable cadence and support preference per resident.
function gaitProfile(s,n){
  if(natural[n])return natural[n]
  let id=7
  for(const ch of n)id=(id*31+ch.codePointAt(0))>>>0
  const look=s.cast?.[n]?.look
  const height=clamp(look?.height||((look?.body==='woman'?1.68:1.80)*(look?.size||1)),1.55,1.95)
  return {lean:.022+.004*(id%8),relax:.5+.035*(id%9),weight:(id&1?-1:1)*(.52+.022*(id%10)),
    rhythm:height/1.8*(.977+.006*(id%9)),hold:10+(id%13)}
}
const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
function posture(s,p,n,g,dt,speed,spin){
  const rest=g.profile??=gaitProfile(s,n),wish=p.posture||rest
  g.resident=n
  // Long quiet holds separated by a slow transfer. Explicit posture wins.
  g.idle=p.posture||p.action||s.minds?.[n]?.doing?.kind==='rest'||speed>.01||Math.abs(spin)>.02?0:(g.idle||0)+dt
  const weight=wish.weight??rest.weight
  const time=g.idle/(rest.hold||(n==='Nia'?16.9:19.3)),phase=time%1
  const loadSide=(Math.floor(time)%2?-1:1)*(1-2*ease5(unit((phase-.82)/.18)))
  const m=p.motor,pose=m.pose??={stance:0,weight:0,lean:0,relax:rest.relax}
  const effort=p.held||p.heldLeft||p.lower||p.gesture?.left||p.gesture?.right||p.goals?.right||p.goals?.left
  const free=!p.air&&!p.ride&&!p.ground&&p.action?.op!=='getup'&&!p.sitProgress&&!p.asleep&&!p.fall
  const stance=free?1-unit(Math.max(speed/.8,Math.abs(spin)/2,p.crouch/.28)):0
  const level=stance*(effort&&!p.posture?0:1)
  // A relaxed arm settles after the feet have taken the weight.
  if(p.action?.op==='getup')g.rising=.18
  else if(g.rising)g.rising=Math.max(0,g.rising-dt)
  const follow=dt?1-Math.exp(-(g.rising?7:15)*dt):1
  const ease=(key,value)=>Math.abs(value-pose[key])<.0001?value:pose[key]+(value-pose[key])*follow
  const lowering=m.left?.returning||m.right?.returning
  pose.stance=ease('stance',lowering?0:level*(1-smooth(unit((m.drive||0)/.48))))
  pose.weight=ease('weight',level*clamp(weight*loadSide,-1,1))
  pose.lean=ease('lean',level*clamp(wish.lean??rest.lean,-.58,.78))
  pose.relax=ease('relax',unit(wish.relax??rest.relax))
  // Incline toward a distant world target only as far as a supporting stance allows.
  // Never turn a gesture outside the arm envelope into a step.
  let reach=0,r=0,f=0
  if(free)for(const side of sides){
    const goal=p.goals?.[side]
    if(!finite(goal)||(side==='left'?p.heldLeft||p.brace:p.held))continue
    const shoulder=point(p,p.yaw,side==='left'?-.21:.21,1.415-p.crouch,0)
    const dx=goal.x-shoulder.x,dz=goal.z-shoulder.z,d=Math.hypot(dx,dz)
    const need=Math.max(0,d-.57)
    if(need<=reach)continue
    reach=need
    r=(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/d
    f=(dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw))/d
  }
  const pull=1-Math.exp(-dt*8)
  m.reach=reach
  g.reachSide=(g.reachSide||0)+(clamp(r*reach*.67,-.215,.215)-(g.reachSide||0))*pull
  g.reachLean=(g.reachLean||0)+(clamp(f*reach*2,-.52,.78)-(g.reachLean||0))*pull
  m.advance=(m.advance||0)+(clamp(f*Math.max(0,reach-.25)*.65,-.10,.22)-(m.advance||0))*pull
  return pose
}

// A knee goal is also the pole for a simultaneous ankle solve. Each link
// remains .403 m. A second requested leg must continue to bear the weight.
function legGoal(s,p,side,free,dt){
  const goal=p.goals?.[side+'Foot'],k=p.goals?.[side+'Knee']
  if(!finite(goal)&&!finite(k))return
  const m=p.motor,sign=side==='left'?-1:1
  const hip=point(p,p.yaw,sign*.103+m.shift,.91-p.crouch-m.drop,m.advance-.194*unit(p.crouch/.64))
  let foot=p.feet[side]
  if(free){
    let q=goal
    if(!finite(q)){
      const scale=.403/Math.max(.001,gap(hip,k))
      q={x:hip.x+(k.x-hip.x)*scale,y:hip.y+(k.y-hip.y)*scale-.507,z:hip.z+(k.z-hip.z)*scale}
    }
    const x=q.x-hip.x,z=q.z-hip.z,y=clamp(q.y+.104-hip.y,-.802,.27)
    const r=Math.min(1,.802/Math.max(.001,Math.hypot(x,y,z)))
    const target={x:hip.x+x*r,y:hip.y+y*r-.104,z:hip.z+z*r,yaw:p.yaw}
    const u=dt?unit(dt*3.5/Math.max(.00001,gap(foot,target))):1
    target.x=foot.x+(target.x-foot.x)*u
    target.y=foot.y+(target.y-foot.y)*u
    target.z=foot.z+(target.z-foot.z)*u
    const floor=footLevel(s,p,target)
    target.y=Math.max(floor,target.y)
    foot=sole(target,u===1&&target.y-floor<.001?1:0)
  }
  const x=foot.x-hip.x,y=foot.y+.104-hip.y,z=foot.z-hip.z
  const d=Math.max(.0001,Math.hypot(x,y,z)),pole=finite(k)?k:point(hip,p.yaw,.035*sign,0,.4)
  const proj=((pole.x-hip.x)*x+(pole.y-hip.y)*y+(pole.z-hip.z)*z)/(d*d)
  let a=pole.x-hip.x-proj*x,b=pole.y-hip.y-proj*y,c=pole.z-hip.z-proj*z
  // Degenerate or backward hints must never invert a straight knee.
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
  if(a*sn-c*cs<=.0001){
    const t=(sn*x-cs*z)/(d*d)
    a=sn-t*x;b=-t*y;c=-cs-t*z
  }
  const bend=Math.sqrt(Math.max(0,.403**2-d*d/4))/Math.max(.00001,Math.hypot(a,b,c))
  const knee={x:hip.x+x*.5+a*bend,y:hip.y+y*.5+b*bend,z:hip.z+z*.5+c*bend}
  if(free){
    const ankle={x:foot.x,y:foot.y+.104,z:foot.z}
    const hit=legContact(s,p,side,hip,knee,ankle)
    if(hit){m[side].legBlock=hit;m.limit='My '+side+' leg is blocked by '+hit+'.';return}
    p.feet[side]=foot
  }
  ;(p.knees??={})[side]=knee
}
function legContact(s,p,side,hip,knee,ankle){
  const bodies=neighbours(s,p,true)
  const body=capsuleHit(ankle,knee,.048,bodies,side)||capsuleHit(knee,hip,.059,bodies,side)
  if(body)return body
  for(const box of obstacles(s,p)){
    if(box[4]<=p.y+.003)continue
    if(intersects(ankle,knee,box,.048)||intersects(knee,hip,box,.059))return box[0]
  }
  return null
}
export function stepFeet(s,n,dt,correction){
  const p=s.people[n],m=p.motor??={},j=p.joints||{}
  const g=p.gait??={x:p.x,y:p.y,z:p.z,yaw:p.yaw,next:'left'}
  // Opening the door gives us time to turn into the seat. Route the
  // boarding heading through the same pivot steps as a standing turn.
  if(p.action?.op==='ride'&&p.action.begin!=null&&!p.ride&&dt){
    p.yaw=g.yaw+clamp(wrap(p.yaw-g.yaw),-4.8*dt,4.8*dt)
  }
  const dx=p.x-g.x,dz=p.z-g.z,dy=p.y-(g.y??p.y),dist=Math.hypot(dx,dz)
  const boarding=p.ride&&(p.action?.op==='ride'||p.action?.op==='off')&&p.action.begin!=null
  // Keep some flexion in the supporting knees while folding into a car.
  if(p.action?.op==='ride'&&p.action.begin!=null)
    m.boarding=smooth(unit((p.action.t-p.action.begin)/.16))*(1-smooth(unit(p.crouch/.16)))
  else if(m.boarding!=null)delete m.boarding
  if(boarding&&p.action.op==='ride'&&p.crouch<.16)
    g.toSeat??={shift:m.shift||0,lean:m.lean||0,weight:m.pose?.weight||0}
  else if(g.toSeat)delete g.toSeat
  const previous=boarding&&p.feet?{left:p.feet.left,right:p.feet.right}:null
  if(boarding&&p.action.op==='ride'){
    if(!!p.pedals!==g.atPedals){g.atPedals=!!p.pedals;g.seatTransfer=0}
    g.seatTransfer=unit(g.seatTransfer+dt/.09)
  }else if(g.seatTransfer!=null){delete g.seatTransfer;delete g.atPedals}
  const reset=!p.feet||dist>.48||Math.abs(dy)>.63||!dt
  startApproach(p,g,reset?0:dt)
  // Remove the preceding reach overlay before deciding where the next step starts.
  if(g.flat&&!reset)Object.assign(p.feet,g.flat)
  delete g.flat
  const speed=reset?0:dist/dt,spin=reset?0:wrap(p.yaw-g.yaw)/dt
  const forward=dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)
  const lateral=(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/Math.max(.001,dist)
  const across=lateral*lateral*unit(speed/.65)
  const moving=speed>.005||Math.abs(spin)>.02
  g.x=p.x;g.y=p.y;g.z=p.z;g.yaw=p.yaw
  const pose=posture(s,p,n,g,dt,speed,spin)
  const bracing=p.action?.op==='push'&&(!p.action.recovery||p.action.pressure>.35)
  const stagger=bracing?1.45:(g.profile.weight||0)*(1-unit(speed/.8))
  const neutral=(side,lead=0)=>{
    let yaw=p.yaw+clamp(spin*lead,-.66,.66)
    const sign=side==='left'?-1:1
    if(lead&&p.action?.op==='turn'){
      const a=p.action,duration=Math.max(.32,Math.abs(a.amount)/139+.14)
      yaw=a.yaw+rad*a.amount*smooth(unit((a.t+lead-.085)/duration))
    }
    const narrow=unit(speed/.96)*(1-across)*(forward>0?1:0)*(1-unit(Math.abs(spin)/1.2))
    const q=point(p,yaw,sign*(.094-.046*narrow+.067*across),0,.012+Math.abs(stagger)*.031-sign*stagger*.044)
    const bout=s.arena?.match,f=bout?.fighters?.[bout.players.indexOf(n)]
    if(f?.tech&&bout.phase==='play'){
      const shoe=point(q,yaw,sign*.06,0,(f.stance==='orthodox'?-sign:sign)*(bout.game==='fencing'?.19:.135))
      q.x=shoe.x;q.z=shoe.z
    }
    if(bracing){const foot=point(q,yaw,sign*.008,0,-sign*.069-.075);q.x=foot.x;q.z=foot.z}
    q.yaw=yaw+sign*(.122-.067*narrow+Math.max(0,-sign*stagger)*.135)
    return q
  }
  for(const side of sides)if(m[side]?.legBlock)delete m[side].legBlock
  if(reset||!p.feet.left||!p.feet.right||g.swing&&!g.swing.other){
    p.feet={left:sole(neutral('left')),right:sole(neutral('right'))}
    delete g.swing;delete g.launch;g.drive=g.shift=g.turn=0
  }
  // Playing and typing borrow the seat for the duration of that work.
  // A deliberate sit at the computer has its own persistent seat anchor.
  const working=m.instrument==='piano'||m.instrument==='desk'&&!p.action?.standing||m.instrument==='drums'
  const sit=working&&!p.sitProgress&&!p.ground&&!p.ride&&!p.air&&!p.fall&&speed<.3
  g.settle=unit((g.settle||0)+(sit?1:-1)*dt/.43)
  m.stool=p.sitProgress||p.ground||p.fall?0:ease5(g.settle)
  const run=unit((speed-1.9)/1.2),seat=p.sitProgress||m.stool
  const cycle=m.cycle??={arm:0,bank:0,elbow:0,nod:0,twist:0}
  let sample=null
  const look=s.cast?.[n]?.look
  const small=look?.body?look.body==='woman':n==='Nia'||look?.size<.98
  const writing=p.action?.op==='draw'&&(!p.action.strokes||p.action.nib==='front')
  const follow=1-Math.exp(-Math.max(0,dt)*15)
  const load=(m.left?.load||0)+(m.right?.load||0)
  const energy=s.minds?.[n]?.mood?.energy??s.minds?.[n]?.energy??82
  const tired=Math.max(unit((60-energy)/60),m.left?.legFatigue||0,m.right?.legFatigue||0)
  const liveliness=clamp(((s.minds?.[n]?.mood?.fun??60)-60)/80,-.6,.5)
  const style=(small?1.05:.96)*(1-.24*tired+.11*liveliness)
  g.drive=(g.drive||0)+(unit(speed/1.65)- (g.drive||0))*follow
  m.drive=g.drive
  m.close=0
  const chair=seat>0&&(p.seatAnchor||m.stool&&p)
  const floor=p.ground||p.action?.op==='getup'
  const squat=seat||floor||p.ride?0:unit((p.crouch||0)/.65)
  // Stand by shifting the chest over the feet before unloading the seat.
  const transfer=seat&&!m.stool?Math.sin(Math.PI*(p.action?.op==='stand'?seat**1.52:recorded('sitting',seat,.27))):0
  const push=p.action?.op==='push'?p.action.pressure||0:0
  if(push)m.advance+=.019*push*follow
  const impact=m.landing||0
  if(impact>0)g.impact=clamp(impact*.073,0,.28)
  g.impact=(g.impact||0)*Math.exp(-dt*6)
  g.compression=(g.compression||0)+((g.impact||0)-(g.compression||0))*follow
  const drive=clamp(forward/Math.max(.001,dt)/1.65,-.65,1)
  // A short inertial counter-lean as the body accelerates and brakes.
  const impulse=drive-(g.driveAlong||0)
  g.driveAlong=(g.driveAlong||0)+impulse*(1-Math.exp(-dt*6))
  g.incline=(g.incline||0)+((.062+.17*run)*drive+.102*impulse-(g.incline||0))*follow
  // A runner advances the pelvis over the stance foot before the rib cage.
  g.runLean=(g.runLean||0)+(.078*run*drive-(g.runLean||0))*follow
  m.advance+=g.runLean*(1-Math.exp(-dt*8))
  m.lean=.065*tired*g.drive+g.incline+.56*transfer+.48*squat+(floor?.22*smooth(unit(p.crouch/.62)):p.ride?.10:0)+(p.asleep?.15:0)-Math.min(.095,load*.023)+g.compression
  // Beyond a deep squat the remaining reach comes from the trunk, not the hips sinking to ankle height.
  // Blend the hinge into a deep squat without a change in slope.
  const bend=p.crouch-.49
  const fold=floor||seat?0:bend>.11?bend:bend<-.11?0:(bend+.11)**2/.44
  m.lean+=.226*push+fold*1.83+pose.lean+g.reachLean
  // The palm remains a world target. The rib cage rotates toward it,
  // while the pelvis stays inside the stance.
  let effort=0,sideReach=0
  if(!floor&&!seat&&!p.fall&&!p.ride&&!p.asleep)for(const side of sides){
    const right=side==='right',h=right?p.hand:p.left,sgn=right?1:-1
    if(!h||!(p.motor[side]?.busy||p.goals?.[side]||p.gesture?.[side]))continue
    const d=(h.x-p.x)*Math.sin(p.yaw)-(h.z-p.z)*Math.cos(p.yaw)
    const want=unit((d-.22)/.32+.52*unit((h.y-p.y-1.45)/.38))
    if(want>effort){effort=want;sideReach=sgn*want}
  }
  // openTick publishes the final seat pose after the ordinary pass.
  // Integrate acceleration once, keep the same lean during that re-projection.
  const task=p.action?.op
  if(p.ride){
    const vehicle=s.things?.find(o=>o.id===p.ride)
    if(dt&&vehicle){
      const v=vehicle.v||0,acc=(v-(g.rideSpeed??v))/dt
      g.rideSpeed=v
      g.brake=(g.brake||0)+(clamp(-acc*.021,-.085,.14)-(g.brake||0))*follow
      g.corner=(g.corner||0)+(clamp((vehicle.steer||0)*v*.027,-.15,.15)-(g.corner||0))*follow
    }
    m.lean+=g.brake||0
  }else if(g.rideSpeed!=null){
    delete g.brake;delete g.rideSpeed;delete g.corner
  }
  // At the eyepiece the trunk is exactly where the eye needs it, see eyepiece.js.
  if(task==='scope'&&p.action.bow!=null){effort=sideReach=0;m.lean+=(p.action.bow-m.lean)*p.action.bowed}
  if(task==='type'||task==='perform'||p.brace)sideReach=0
  const incline=task==='type'?.29:task==='perform'?.18:task==='draw'?.085:.083
  g.workLean=(g.workLean||0)+(incline*effort*(1-squat)-(g.workLean||0))*follow
  g.workTurn=(g.workTurn||0)+(.137*sideReach-(g.workTurn||0))*follow
  cycle.reach=g.workLean
  const sittingDrop=n==='Nia'?.238:.247
  m.drop=g.compression+(floor?sittingDrop*unit(p.crouch/.62):0)-fold*.85+.008*pose.stance*pose.relax
  if(p.sitProgress&&!p.seatAnchor?.desk)m.lean+=.218*p.sitProgress
  if(p.seated==='computer'&&m.instrument==='desk')m.lean+=.057*(m.right?.keyed||0)
  if(m.stool){
    m.drop+=((small?.305:.274)-(p.crouch||0))*m.stool
    m.lean+=.084*m.stool+.13*Math.sin(Math.PI*m.stool)
  }else if(m.instrument==='guitar'||m.instrument==='bass'){
    // Carry the chest forward with the hands as they rise to the guitar.
    m.lean+=.087*(m.instrument==='guitar'?Math.max(m.left?.keyed||0,m.right?.keyed||0):1)
  }
  // Fold over the knees until the palms and seat can share the load.
  if(floor&&!p.fall){
    // Shift onto the first supporting hand, then lower the free hip.
    const bend=unit(p.crouch/.62),load=Math.sin(Math.PI*bend)**2
    m.lean+=.61*load
    m.turn-=.215*load
    m.shift-=.062*load
  }
  const recline=p.recline||0
  if(recline){
    m.lean+=(-1.64-m.lean)*recline
    m.drop-=.077*recline
  }
  const fall=p.fall
  m.fall=fall?.progress||0;m.fallSide=fall?.side||0;m.fallForward=fall?.forward||0
  m.fallRoll=m.fall*m.fallSide*.42
  if(fall){
    const lift=fall.phase==='rising'?Math.sin(Math.PI*m.fall):0
    const descent=fall.phase==='falling'
    m.lean=(1-m.fall)*(descent?fall.lean:pose.lean)+m.fall*(.36+.34*m.fallForward)+.44*lift
    m.drop=m.fall*sittingDrop+(descent?fall.drop*(1-m.fall):0)
    m.advance=descent?fall.advance*(1-m.fall):0
  }
  let sway=0,turn=0
  delete p.knees
  const legs=sides.filter(side=>finite(p.goals?.[side+'Foot'])||finite(p.goals?.[side+'Knee']))
  const live=legs.length&&!moving&&!p.air&&!p.ride&&!floor&&!chair&&!correction
  // An added goal on the supporting leg cannot instantly swap the feet.
  const free=legs.length===2?(g.freeLeg||(pose.weight<0?'right':'left')):legs[0]
  g.freeLeg=live?free:null
  for(const side of sides)if(m[side]?.rung!=null)delete m[side].rung
  if(p.action?.op==='climb'&&p.action.up){
    // Opposite sides use alternating quarter-metre rungs. Each contact lasts while the
    // opposite foot clears the stile, then recovers to the next pair.
    delete g.swing
    const a=p.action
    a.startY??=p.y
    m.lean=.17
    for(const side of sides){
      const sign=side==='left'?-1:1
      const t=(p.y-a.startY)/.5+(sign<0?.5:0),phase=t-Math.floor(t)
      const u=unit((phase-.49)/.51),arc=Math.sin(Math.PI*u)**2
      const rise=.281+.5*(ease5(u)-phase)
      const shoe=point(p,p.yaw,.115*sign,rise,.091-.101*arc)
      p.feet[side]=sole({...shoe,yaw:p.yaw},u===0?1:0,-.10*arc)
      const hand=point(p,p.yaw,-.14*sign,rise+1.365,.231-.09*arc)
      p[sign<0?'hand':'left']=hand
      const h=m[sign<0?'right':'left']
      if(h)h.rung=1-arc
    }
  }else if((p.action?.op==='kick'||p.action?.op==='dribble')&&p.action.swing!=null){
    const a=p.action,light=a.op==='dribble',swing=light?.12:.24
    const t=a.t-a.swing,b=s.items.football
    if(a.shoeAt!==a.swing){
      a.shoeAt=a.swing
      a.plant={...p.feet.left};a.fromShoe={...p.feet.right}
      a.toShoe=point(b,p.yaw,0,-.078,-.215)
    }
    const release=unit((t-swing)/(light?.10:.37))
    const start=a.fromShoe,end=a.toShoe,back=point(p,p.yaw,.115,light?.075:.154,light?-.08:-.21)
    const u=unit(t/swing),wind=ease5(unit(u/.46)),hit=ease5(unit((u-.39)/.61)),recover=ease5(release)
    const shoe=neutral('right'),arc=Math.sin(Math.PI*release)
    for(const axis of ['x','y','z']){
      const ready=start[axis]+(back[axis]-start[axis])*wind
      const contact=ready+(end[axis]-ready)*hit
      shoe[axis]=contact+(shoe[axis]-contact)*recover
    }
    shoe.y=Math.max(shoe.y,p.y)+(light?.04:.17)*arc
    shoe.z-=Math.cos(p.yaw)*arc*(light?.06:.23)
    shoe.x+=Math.sin(p.yaw)*arc*(light?.06:.23)
    p.feet.right=sole(shoe,recover===1?1:0,-.24*Math.sin(Math.PI*u)-.21*arc)
    p.feet.left=sole(resting(a.plant))
    sway=-.081*(1-recover)
    m.lean+=.14*Math.sin(Math.PI*u)-.11*arc
    delete g.swing
  }else if(chair||floor){
    delete g.swing
    p.knees={}
    if(floor&&!g.floorFeet)g.floorFeet={left:resting(p.feet.left),right:resting(p.feet.right)}
    if(chair&&!m.stool&&!g.seatFeet)g.seatFeet={left:resting(p.feet.left),right:resting(p.feet.right)}
    // A shorter shin cannot keep the shoe on the floor and the hip on this
    // fixed bench. Unload the feet as the seat takes the weight.
    const hang=chair?Math.max(0,1-(s.cast?.[n]?.look?.size||1))*smooth(seat):0
    for(const side of sides){
      const sign=side==='left'?-1:1,yaw=chair?(chair.yaw??Math.PI):p.yaw
      const progress=chair?0:fall?m.fall:unit(p.crouch/.62)
      // Keep one foot loaded as the other folds out, then reverse the
      // transfer on rising. Square root converts the ballistic drop to time.
      const first=fall?.feet.left.support?'right':'left',time=Math.sqrt(progress)
      const u=fall?smooth(unit(side===first?(time-.054)/.506:(time-.56)/.44)):
        smooth(unit(sign<0?(progress-.025)/.395:(progress-.42)/.58))
      const foot=point(chair||p,yaw,sign*(floor?.203:.103),surfaces.bench.top*hang,floor?.542+sign*.07:.012-.485*hang)
      foot.yaw=yaw+sign*(floor?.275:.055)
      let deskSwing=false
      if(chair&&g.seatFeet&&!hang){
        const base=g.seatFeet[side]
        if(chair.desk){
          // The chair is stationary. Step one foot at a time under the
          // keys, then retrace those footprints on standing.
          const t=smooth(unit((seat-(sign<0?.015:.51))/.475))
          Object.assign(foot,point(base,yaw,0,t===1?0:.054*Math.sin(t*Math.PI),.417*t))
          foot.yaw=base.yaw+wrap(yaw+sign*.055-base.yaw)*t
          deskSwing=t>0&&t<1
        }else Object.assign(foot,base)
      }
      if(m.stool){
        const start=neutral(side),end=point(p,yaw,sign*.113,0,.319+sign*.022)
        if(side==='right'&&finite(m.pedal)){
          const target=point(m.pedal,yaw,0,0,-.154)
          if(gap(target,p)<.75){Object.assign(end,target);foot.yaw=yaw}
        }
        Object.assign(foot,{x:start.x+(end.x-start.x)*seat,z:start.z+(end.z-start.z)*seat,
          y:start.y+(end.y-start.y)*seat+.045*Math.sin(Math.PI*seat)})
      }
      if(floor){
        const from=fall?.phase==='falling'?fall.feet[side]:g.floorFeet[side]
        foot.x=from.x+(foot.x-from.x)*u;foot.z=from.z+(foot.z-from.z)*u
        foot.yaw=from.yaw+wrap(foot.yaw-from.yaw)*u
        foot.y=Math.max(footLevel(s,p,foot),from.y+(p.y-from.y)*u)
      }
      foot.y+=.048*4*u*(1-u)
      if(recline){
        const extended=point(p,yaw,sign*.14,0,.894)
        foot.x+=(extended.x-foot.x)*recline;foot.z+=(extended.z-foot.z)*recline
        foot.yaw-=sign*.14*recline
      }
      p.feet[side]=sole(foot,deskSwing||hang||u>0&&u<1||recline||m.stool&&(seat<1||foot.y>p.y+.005)?0:1,1.1*recline,-.058)
      const hip=point(p,yaw,sign*.103,.91-p.crouch-m.drop,0)
      const f=(foot.x-hip.x)*Math.sin(yaw)-(foot.z-hip.z)*Math.cos(yaw)
      const y=hip.y-foot.y-.104,d=Math.max(.001,Math.hypot(y,f))
      const extra=Math.sqrt(Math.max(0,.403**2-d*d*.25))
      p.knees[side]=point(hip,yaw,sign*u*.16*(1-recline),-y*.5+extra*f/d,f*.5+extra*y/d)
    }
  }else if(p.air||p.vy>0||p.ride){
    delete g.swing
    const lift=p.ride?0:unit(1-Math.abs(p.vy||0)/4)
    const toe=p.ride?0:smooth(unit((p.vy||0)/3.95))*smooth(unit((3.95-(p.vy||0))/.97))
    for(const side of sides){
      const foot=neutral(side),sgn=side==='left'?-1:1
      const t=point(foot,p.yaw,0,.115*lift,p.ride?.385:-.105*lift+sgn*.036*lift)
      const pedal=p.ride&&p.pedals
      if(pedal){
        const a=pedal.cycle
        const at=point(p,p.yaw,sgn*.086,pedal.y-p.y+(a==null?0:sgn*.143*Math.sin(a)),pedal.reach+(sgn>0?pedal.press:0)+(a==null?0:sgn*.143*Math.cos(a)))
        p.feet[side]=sole({...at,yaw:p.yaw},0,a==null?-.16:0)
      }else p.feet[side]=sole({...t,yaw:foot.yaw},0,-.38*lift-.39*toe,toe*.145)
    }
    // During entry and exit, the footwell moves relative to the ankle.
    // The second pass after openTick must not advance the transfer twice.
    if(previous)for(const side of sides){
      const f=p.feet[side],from=previous[side]
      const distance=Math.max(.00001,gap(f,from))
      const speed=g.seatTransfer==null?1.85:Math.min(1.85*smooth(g.seatTransfer),Math.sqrt(62*distance))
      const u=Math.min(1,dt*speed/distance)
      for(const key of ['x','y','z','roll'])f[key]=(from[key]||0)+((f[key]||0)-(from[key]||0))*u
      const turn=dt*6*smooth(g.seatTransfer??1)
      f.yaw=from.yaw+clamp(wrap(f.yaw-from.yaw),-turn,turn)
    }
    g.off=true
  }else if(live){
    delete g.swing
    sway=free==='left'?.09:-.09
    const planted=free==='left'?'right':'left'
    if(!p.feet[planted].support)p.feet[planted]=sole(land(s,p,neutral(planted)))
  }else if(!moving&&!correction&&(j.leftHip||j.leftKnee||j.rightHip||j.rightKnee)){
    delete g.swing;p.knees={}
    let lifted=false
    for(const side of sides){
      const sign=side==='left'?-1:1,a=(j[side+'Hip']||0)*rad,b=(j[side+'Knee']||0)*rad
      const hip=point(p,p.yaw,sign*.103,.91-p.crouch*.72,0)
      const knee=point(hip,p.yaw,0,-.403*Math.cos(a),.403*Math.sin(a))
      const foot=point(knee,p.yaw,0,-.403*Math.cos(a-b)-.104,.403*Math.sin(a-b))
      const start=neutral(side),entry=1-smooth(unit((Math.abs(a)+Math.abs(b))/.39))
      foot.x+=entry*(start.x-hip.x);foot.z+=entry*(start.z-hip.z)
      if(!lifted&&foot.y>p.y+.001&&(a||b)){
        const blocked=legContact(s,p,side,hip,knee,{...foot,y:foot.y+.104})
        if(blocked){
          m[side].legBlock=blocked
          m.limit='My '+side+' leg is blocked by '+blocked+'.'
          continue
        }
        lifted=true;p.knees[side]=knee;sway=-sign*.09
        const roll=(j[side+'Ankle']||0)*rad
        foot.yaw=p.yaw
        foot.y=Math.max(foot.y,footLevel(s,p,foot)-(roll<0?.145:-.058)*Math.sin(roll))
        p.feet[side]=sole(foot,0,roll)
      }else p.feet[side]=sole(neutral(side))
    }
  }else{
    if(g.off){for(const side of sides)p.feet[side]=sole(land(s,p,neutral(side)));g.off=false}
    if(!g.swing){
      const error=side=>{
        const v=neutral(side),b=p.feet[side]
        return gap(v,b)+.12*Math.abs(wrap(v.yaw-b.yaw))
      }
      const lateralStep=p.action?.op==='sidestep'||writing&&Math.abs(lateral)>.5
      const leadSide=!g.travelling&&lateralStep?((writing?lateral:p.action.amount)>0?'right':'left'):!g.travelling&&(across>.5||Math.abs(spin)>.02)?((across>.5?lateral:spin)>0?'right':'left'):g.next
      const side=correction?.side||(moving?leadSide:error('left')>error('right')?'left':'right')
      if(moving||correction||!g.holdStep&&error(side)>.006){
        const first=!g.travelling
        const action=p.action,planned=action?.pace&&(action.op==='walk'||action.op==='sidestep')
        const running=action?.runSpeed>0&&action.runLeft>.05
        const pace=running?Math.min(3.3,speed+.97):planned?Math.max(speed,action.pace*.84):speed
        g.steps=(g.steps||0)+1
        const rhythm=g.profile.rhythm??(small?.948:1.014)
        const cadence=1+(rhythm-1-.054*tired+.023*liveliness)*unit(forward/.001)*(1-across)*(1-run)
        const timing=Math.min(action?.op==='turn'?.285:1,period(pace,spin,across,forward<0?1:0,small,g.steps)*cadence*(1+.12*run))
        const other=side==='left'?'right':'left'
        const base=resting(p.feet[other])
        // Shorten the next transfer if a stop, sidestep or reversal left the support foot behind.
        const ahead=((base.x-p.x)*dx+(base.z-p.z)*dz)/Math.max(.0001,dist)
        const periodLeft=speed>.05?clamp((.405+run*.44+ahead)/speed,.17,timing):timing
        const span=correction?.2:moving?Math.min(first?timing*(planned?.68:.56):timing,periodLeft,writing?.22:Infinity):writing?.20:.32
        // Close the step at a simulation boundary so braking never loses a partial frame.
        const clocked=planned&&!first&&!across&&!running||!action&&moving&&!first&&forward>0
        const adjusted=span+(clocked?g.fraction||0:0)
        const duration=dt>0&&dt<=.025?Math.round(adjusted/dt)*dt:span
        g.fraction=clocked?adjusted-duration:0
        const lead=moving?duration+timing*(planned&&first?.37:.472-.199*run)-dt*.65:0,dest=neutral(side,lead)
        if(planned&&first){
          const fix=point(dest,p.yaw,0,0,-Math.abs(stagger)*.031+(side==='left'?-1:1)*stagger*.044)
          dest.x=fix.x;dest.z=fix.z
        }
        const remaining=running?Math.min(action.runLeft+(action.runLeft<.93?.082:0),duration*Math.min(3.3,speed+duration*3.9)+Math.min(.175,(speed+duration*8.2)*.077)):
          planned?travel(action,action.t+lead)-action.travel:speed*lead
        const advance=Math.min(Math.max(0,remaining),1.52)/Math.max(.000001,dist)
        dest.x+=dx*advance;dest.z+=dz*advance
        // Shorter arms need the next footprint beneath the front hip.
        // Keep the toe clear of the tray even on the highest stroke.
        if(writing)dest.z=small?p.z-.113:clamp(dest.z,p.z-.095,p.z+.06)
        if(lateralStep){
          // The trailing foot closes the gap and never overtakes the lead
          // foot. Use the command sign even on the first slow ramp sample.
          const sign=side==='left'?-1:1,c=Math.cos(p.yaw),sn=Math.sin(p.yaw)
          const spacing=sign*((dest.x-base.x)*c+(dest.z-base.z)*sn)
          const width=writing?.50:Infinity
          const fix=sign*(clamp(spacing,.157,width)-spacing)
          dest.x+=fix*c;dest.z+=fix*sn
        }
        if(action?.op==='turn'){
          const vx=dest.x-base.x,vz=dest.z-base.z,gap=Math.hypot(vx,vz)
          if(gap<.156&&gap>.001){dest.x+=vx*(.156/gap-1);dest.z+=vz*(.156/gap-1)}
        }
        if(correction){dest.x=correction.x;dest.z=correction.z}
        land(s,p,dest)
        g.swing={side,other,start:resting(p.feet[side]),base,dest,elapsed:0,duration,moving,catch:!!correction,
          release:p.feet[side].roll||0,strike:p.feet[other].roll||0,fromDrop:g.lastDrop||0,
          vx:dx/dt,vz:dz/dt,launch:g.launch,across,writing,
          brake:running?unit((1.35-action.runLeft)/.45):0,
          push:unit(forward/Math.max(.000001,dist))*unit(pace/1.33)*(writing?unit(gap(dest,base)/.52):1),
          run:running?(first?.48:unit((pace-1.88)/1.2))*unit(action.runLeft/.88):run,speed:pace,planned:!!planned||running,first}
        g.next=other
        delete g.launch
      }
    }
    const a=g.swing
    if(a){
      const redirect=!a.planned&&Math.hypot(dx/dt-a.vx,dz/dt-a.vz)>1.1
      const finish=a.writing&&a.moving||a.planned&&(a.launch||a.elapsed>a.duration*.68)
      if(!finish&&(a.moving!==moving||redirect)){
        a.release=p.feet[a.side].roll||0;a.strike=p.feet[a.other].roll||0;a.fromDrop=g.lastDrop||0
      }
      if(!finish&&moving&&!correction&&(!a.moving||redirect)){
        const remaining=writing?.20:Math.max(.085,Math.min(.19,a.duration-a.elapsed))
        a.start=resting(p.feet[a.side]);a.duration=remaining;a.elapsed=0;a.moving=true
        a.vx=dx/dt;a.vz=dz/dt;a.writing=writing
        const lead=remaining+(writing?.09:.15),q=neutral(a.side,lead)
        q.x+=lead*a.vx;q.z+=lead*a.vz
        if(writing){q.x=clamp(q.x,a.base.x-.50,a.base.x+.50);if(small)q.z=p.z-.113}
        a.dest=land(s,p,q);a.push=unit(forward/dt/1.4);a.run=run
      }else if(!finish&&!moving&&a.moving){
        a.moving=false;a.start=resting(p.feet[a.side]);a.dest=land(s,p,neutral(a.side))
        delete a.launch
        a.fromDrop=g.lastDrop||0
        a.elapsed=0;a.duration=.29;a.push=0;a.run=0;a.vx=0;a.vz=0
      }
      const t=unit(((a.elapsed+=dt)+1e-9)/a.duration)
      const {start:b,dest:d,base,side,other}=a
      const length=gap(b,d),arc=Math.sin(Math.PI*t)**2
      sample=gaitSample(a,t,length,d.y-b.y,small)
      // Bring the shin through after heel rise. Early knee extension
      // would pull the pelvis down before the heel reaches the floor.
      // Preserve forward ankle speed until late swing, then round the
      // final few centimetres into a stationary heel contact.
      const end=unit((t-.86)/.14)
      let u=smooth(t)-sample.drive*((.045-.137*a.run)*arc+(.44-.19*a.run)*t*t*t*(1-t)*(1-end*end))
      // Continue the trailing foot's forward velocity across the flight boundary.
      // Round a pair of equal-acceleration arcs into the cubic heel landing.
      if(a.launch&&length>.01){
        const v=clamp(a.launch*a.duration/length,0,2.5)
        const acc=2-v+Math.hypot(2-v,v),switchAt=.5*(1-v/acc)
        const path=t<switchAt?v*t+.5*acc*t*t:1-.5*acc*(1-t)**2
        // The longer running step needs a rounded speed peak to let the knee rise.
        u=.32*path+.68*(smooth(t)+v*t*(1-t)**2)
      }
      const rise=d.y-b.y,h=smooth(rise>.18?unit(t*2.4):rise<-.18?unit((t-.55)/.45):t)
      const foot={x:b.x+(d.x-b.x)*u,y:b.y+rise*h,z:b.z+(d.z-b.z)*u,slope:(b.slope||0)*(1-u)+(d.slope||0)*u,yaw:wrap(b.yaw+wrap(d.yaw-b.yaw)*u)}
      // A turning foot curves around the planted shin, instead of cutting
      // the chord through it. Stay on the chosen side of the support foot.
      if(p.action?.op==='turn'&&t<1){
        const dx=foot.x-base.x,dz=foot.z-base.z,d=Math.hypot(dx,dz)
        if(d<.148&&d>.00001){foot.x+=dx*(.148/d-1);foot.z+=dz*(.148/d-1)}
      }
      const peel=a.launch?0:.17*t*(1-unit(t/.15))**2*a.push*(a.first?unit(a.run/.45):1)
      foot.y+=sample.height*(1-.5*a.run)+.080*a.run*Math.sin(Math.PI*t)**2+peel+.001*sample.drive*(1-a.run)*Math.sin(Math.PI*unit(t/.18))**2
      const pivoting=p.action?.op==='turn'?unit(Math.abs(spin)/1.9):0
      const roll=sample.roll-.27*pivoting*arc
      p.feet[side]=sole(foot,t>=1?1:0,roll,roll<0?.145:-.058)
      const airborne=unit((t-.41)/.59),flight=a.run*smooth(airborne)
      const tilt=sample.tilt-.46*flight-.175*pivoting*arc
      const support=sole(base,flight>0?0:1,tilt,tilt<0?.145:-.058)
      support.y+=flight*.159
      // Recover the heel under the thigh in flight instead of stretching
      // the trailing leg back to a footprint which no longer bears weight.
      const glide=1.4*(a.brake||0)
      const recovery=a.run*(a.first?.34:.414-.062*glide)*airborne**2*(1+glide*(1-airborne))/Math.max(.01,Math.hypot(a.vx,a.vz))
      support.x+=recovery*a.vx
      support.z+=recovery*a.vz
      if(t>=1&&flight)g.launch=(2-glide)*recovery*Math.hypot(a.vx,a.vz)/(.59*a.duration)
      p.feet[other]=support
      const sign=side==='left'?1:-1
      const crossing=a.across??across
      sway=sign*(.032+.006*a.run+.026*pivoting+.023*crossing)*arc
      m.drop+=.041*crossing*arc+.016*pivoting*arc+.010*pivoting
      const runDrop=.050+.036*sample.rebound
      const loadDrop=a.moving?sample.drop*(1-a.run)+runDrop*a.run:.005*arc
      g.lastDrop=loadDrop+((a.fromDrop||0)-loadDrop)*(1-ease5(unit(t/(a.moving?.31:.42))))
      m.drop+=g.lastDrop
      if(sample.drive>.2&&Math.abs(rise)<.05&&!p.crouch){
        // The swing knee sets ankle clearance. In stance the same relation
        // sets hip height instead, so footprints are never moved by a curve.
        const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
        const targetHeight=(f,side,knee)=>{
          const x=f.x-p.x-.104*Math.sin(f.yaw)*Math.sin(f.roll)
          const z=f.z-p.z+.104*Math.cos(f.yaw)*Math.sin(f.roll)
          const across=x*cs+z*sn-side*.103-(g.shift||0)
          const along=x*sn-z*cs-side*.103*(g.turn||0)+(small?-.016:.004)
          const reach=.806*Math.cos(knee*Math.PI/360)
          return .104*Math.cos(f.roll)+Math.sqrt(Math.max(.01,reach*reach-across*across-along*along))
        }
        const plant=targetHeight(support,sign,sample.stance)+support.y-p.y
        const amount=.47*(1-a.run)*sample.drive*ease5(unit(t/.32))*ease5(unit((1-t)/.41))
        m.drop+=clamp(.91-plant-m.drop,-.025,.035)*amount
        const f=p.feet[side],y=p.y+.91-m.drop-targetHeight(f,-sign,sample.flex)
        f.y+=clamp(y-f.y,-sample.height*.85,.085)*sample.drive*(1-.8*a.run)*smooth(unit(t/(.47-.205*a.run)))*ease5(unit((1-t)/(a.first?.38:.19+.06*a.run)))
      }
      turn=sample.turn
      if(t>=1)delete g.swing
    }
    g.travelling=moving
  }
  if(push&&!g.swing&&p.feet.right.support){
    // Transfer the rear support onto the metatarsals as the knee travels.
    // Preserve the original footprint when unloading the heel.
    g.flat??={};g.flat.right=p.feet.right
    p.feet.right=sole(resting(p.feet.right),1,-.23*push,.145)
  }
  if(!chair)delete g.seatFeet
  if(!floor&&g.floorFeet)delete g.floorFeet
  if(!sample)g.lastDrop=0
  if(g.balance&&!seat&&!floor&&!p.air&&!p.ride){
    const {x,z}=g.balance,cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
    // Small impulses are absorbed through a weight shift and counterlean before a step is needed.
    sway+=clamp((x*cs+z*sn)*.11,-.075,.075)
    m.lean-=clamp((x*sn-z*cs)*.13,-.16,.16)
  }
  if(!live&&!p.knees&&!fall)sway+=(p.posture?.weight!=null?.078:.055)*pose.weight+(writing?0:.038*lateral*unit(speed/2))+g.reachSide
  // Follow a requested dance sway through the hips. A freeze, authored
  // joint frame, or stationary arm cue supplies no extra beat.
  if(task==='dance'&&!p.air&&!p.posture&&(!p.action.moves||p.action.moves[p.action.index]?.move==='sway'))
    sway+=clamp((j.torsoYaw||0)*.0024,-.057,.057)
  if(g.tracking)sway+=g.tracking.shift
  if(g.holdStep&&g.edgeStep&&!g.swing){
    const dx=(p.feet.left.x+p.feet.right.x)*.5-p.x,dz=(p.feet.left.z+p.feet.right.z)*.5-p.z
    sway=clamp((dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))*1.18,-.12,.12)
  }
  if(fall)sway=.06*m.fall*m.fallSide
  g.shift=reset?sway:(g.shift||0)+(sway-(g.shift||0))*follow
  g.turn=(g.turn||0)+(turn-(g.turn||0))*follow
  m.shift=g.shift;m.turn=g.turn
  // The vehicle takes over just as the hips start to descend. Carry
  // the last standing load into the seat through both motor passes.
  if(g.toSeat){
    const u=smooth(unit(p.crouch/.16))
    m.shift=g.toSeat.shift*(1-u)
    m.lean=g.toSeat.lean+(m.lean-g.toSeat.lean)*u
    pose.weight=g.toSeat.weight*(1-u)
  }
  // During a board stroke the marker can reverse direction at a knot.
  // Let the weight follow the side step over the planted shoes.
  if(writing||p.lower?.writing){
    const x=p.x+g.shift
    g.boardHip=reset?x:x+clamp(((g.boardHip??x)-x)*Math.exp(-43*dt),-.025,.025)
    m.shift=g.boardHip-p.x
  }else delete g.boardHip
  // Keep a small bend between lateral transfers. Locking the knee at
  // the end of each stroke makes a tiny shift of weight jerk the shin.
  if(writing||p.lower?.writing||g.boardBend){
    const bend=(writing||p.lower?.writing) ? .012 : 0
    g.boardBend=(g.boardBend||0)+(bend-(g.boardBend||0))*follow
    m.drop+=g.boardBend
    if(!bend&&g.boardBend<.00001)delete g.boardBend
  }
  const smoothCycle=(key,want)=>{const old=cycle[key]||0;cycle[key]=old+(want-old)*follow}
  smoothCycle('arm',style*(sample?.arm||0)*(1+.078*(1-run))/(1+.16*load))
  smoothCycle('elbow',Math.max(0,sample?.elbow||0)*(1-.13*tired))
  smoothCycle('bank',(sample?.bank||0)-(g.corner||0))
  smoothCycle('nod',(sample?.nod||0)+.006*pose.stance*Math.sin(g.idle*1.16))
  smoothCycle('twist',.32*(sample?.turn||0)+g.workTurn-(g.tracking?.turn||0)-clamp(spin*.046,-.135,.135)*(1+.23*Math.sin(Math.PI*recorded('pivoting',unit(g.swing?.elapsed/(g.swing?.duration||1)||0),.75))))
  let lower=0
  if(live){
    const q=p.goals[free+'Foot']
    if(finite(q)){
      const hip=point(p,p.yaw,m.shift+(free==='left'?-.103:.103),.91-p.crouch-m.drop,m.advance-.194*unit(p.crouch/.64))
      const dx=q.x-hip.x,dz=q.z-hip.z
      lower=clamp(hip.y-Math.max(p.y,q.y)-.104-Math.sqrt(Math.max(0,.8**2-dx*dx-dz*dz)),0,.18)
    }
  }
  g.lower=fall?0:(g.lower||0)+(lower-(g.lower||0))*follow
  m.drop+=g.lower
  for(const side of sides){
    const h=m[side]
    if(!h)continue
    // An ankle can rock independently without taking a step. Store the
    // original footprint so successive joint samples do not walk it away.
    const roll=(j[side+'Ankle']||0)*rad,base=p.feet[side]
    if(roll&&base.support&&!live&&!moving&&!floor&&!chair&&!g.swing){
      g.flat??={};g.flat[side]=base
      p.feet[side]=sole(resting(base),base.support,roll,roll<0?.145:-.058)
    }
    if(live)legGoal(s,p,side,side===free,dt)
    const foot=p.goals?.[side+'Foot'],knee=p.goals?.[side+'Knee']
    if(finite(foot))h.footError=gap(p.feet[side],foot)
    else delete h.footError
    if(finite(knee)){
      const q=p.knees?.[side]||point(p,p.yaw,side==='left'?-.103:.103,.507-p.crouch*.5,0)
      h.kneeError=gap(q,knee)
    }else delete h.kneeError
    if((h.footError||0)>.015||(h.kneeError||0)>.015){
      h.legClipped=h.legBlock||(!live?'leg in use':side!==free?'supporting weight':
        foot?.y<p.y?'ground':'leg reach or speed')
    }else delete h.legClipped
  }
  // Transfer weight onto the balls of the feet for high, distant work such as writing overhead.
  if(!p.air&&!seat&&!floor&&!p.ride&&(p.held||p.heldLeft)){
    const hand=p.held?p.hand:p.left
    const far=(hand.x-p.x)*Math.sin(p.yaw)-(hand.z-p.z)*Math.cos(p.yaw)
    const overhead=small&&(writing||p.lower?.writing||p.lower?.nib==='front')
    const rise=unit((hand.y-p.y-(overhead?1.61:1.76))/(overhead?.30:.23))*unit((far-.44)/.19)
    let tilt=(overhead?.235:.224)*rise
    if(overhead){
      tilt+=((g.boardTilt??tilt)-tilt)*Math.exp(-62*dt)
      g.boardTilt=tilt
    }else delete g.boardTilt
    m.drop-=overhead?.149*Math.sin(tilt):.033*rise
    if(tilt>.00001)for(const side of sides){
      const foot=p.feet[side]
      g.flat??={};g.flat[side]??=foot
      p.feet[side]=sole(resting(foot),foot.support,Math.min(foot.roll||0,-tilt),.145)
    }
  }
}
