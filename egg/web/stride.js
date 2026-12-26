// Worker-side foot contacts. A swing ends at a world-space footprint that survives turns and snapshot blending.
import {inside,surfaces} from './places.js'
import {B,cell,isSolid,index,floorAt} from './grid.js'
import {topAt} from './forms.js'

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
  t.y=footLevel(s,p,t)
  return t
}
function sole(t,support=1,roll=0,pivot=0){
  // Rotate about the planted heel or metatarsals. The published point remains directly below the ankle in shoe space.
  const f=pivot*(1-Math.cos(roll))
  return {...point(t,t.yaw,0,-pivot*Math.sin(roll),f),yaw:t.yaw,support,roll,pivot}
}
function resting(b){
  return {...point(b,b.yaw,0,(b.pivot||0)*Math.sin(b.roll||0),-(b.pivot||0)*(1-Math.cos(b.roll||0))),yaw:b.yaw}
}
const natural={Leo:{weight:.56,lean:.026,relax:.56},Nia:{weight:-.68,lean:.046,relax:.74}}
const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
function posture(p,n,g,dt,speed,spin){
  const rest=natural[n]||{weight:0,lean:0,relax:.6},wish=p.posture||rest
  const m=p.motor,pose=m.pose??={stance:0,weight:0,lean:0,relax:rest.relax}
  const effort=p.held||p.heldLeft||p.lower||p.gesture?.left||p.gesture?.right||p.goals?.right||p.goals?.left
  const free=!p.air&&!p.ride&&!p.ground&&!p.sitProgress&&!p.asleep&&!p.fall
  const stance=free?1-unit(Math.max(speed/.8,Math.abs(spin)/2,p.crouch/.28)):0
  const level=stance*(effort&&!p.posture?0:1)
  const follow=dt?1-Math.exp(-15*dt):1
  const ease=(key,value)=>Math.abs(value-pose[key])<.0001?value:pose[key]+(value-pose[key])*follow
  pose.stance=ease('stance',level)
  pose.weight=ease('weight',level*clamp(wish.weight??rest.weight,-1,1))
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
    foot=p.feet[side]=sole(target,u===1&&target.y-floor<.001?1:0)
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
  ;(p.knees??={})[side]=knee
}
export function stepFeet(s,n,dt,correction){
  const p=s.people[n],m=p.motor??={},j=p.joints||{}
  const g=p.gait??={x:p.x,y:p.y,z:p.z,yaw:p.yaw,next:'left'}
  const dx=p.x-g.x,dz=p.z-g.z,dy=p.y-(g.y??p.y),dist=Math.hypot(dx,dz)
  const reset=!p.feet||dist>.48||Math.abs(dy)>.63||!dt
  // Remove the preceding reach overlay before deciding where the next step starts.
  if(g.flat&&!reset)Object.assign(p.feet,g.flat)
  delete g.flat
  const speed=reset?0:dist/dt,spin=reset?0:wrap(p.yaw-g.yaw)/dt
  const forward=dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)
  const lateral=(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/Math.max(.001,dist)
  const across=lateral*lateral*unit(speed/.65)
  const moving=speed>.005||Math.abs(spin)>.02
  g.x=p.x;g.y=p.y;g.z=p.z;g.yaw=p.yaw
  const pose=posture(p,n,g,dt,speed,spin)
  const stagger=(natural[n]?.weight||0)*(1-unit(speed/.8))
  const neutral=(side,lead=0)=>{
    const yaw=p.yaw+clamp(spin*lead,-.66,.66),sign=side==='left'?-1:1
    const q=point(p,yaw,sign*(.103-.026*unit(speed/1.5)+.083*across),0,.012+Math.abs(stagger)*.031-sign*stagger*.076)
    q.yaw=yaw+sign*(.055+Math.max(0,-sign*stagger)*.135)
    return q
  }
  if(reset||!p.feet.left||!p.feet.right||g.swing&&!g.swing.other){
    p.feet={left:sole(neutral('left')),right:sole(neutral('right'))}
    delete g.swing;g.drive=g.shift=g.turn=0
  }
  const run=unit((speed-1.9)/1.2),seat=p.sitProgress||0
  const follow=1-Math.exp(-Math.max(0,dt)*15)
  const load=(m.left?.load||0)+(m.right?.load||0)
  g.drive=(g.drive||0)+(unit(speed/1.65)- (g.drive||0))*follow
  m.drive=g.drive
  m.close=0
  const chair=seat>0&&p.seatAnchor
  const floor=p.ground||p.action?.op==='getup'
  const squat=seat||floor||p.ride?0:unit((p.crouch||0)/.65)
  const transfer=seat?Math.sin(Math.PI*seat):0
  const impact=m.landing||0
  if(impact>0)g.impact=clamp(impact*.051,0,.22)
  g.impact=(g.impact||0)*Math.exp(-dt*8)
  g.compression=(g.compression||0)+((g.impact||0)-(g.compression||0))*follow
  const drive=clamp(forward/Math.max(.001,dt)/1.65,-.65,1)
  g.incline=(g.incline||0)+((.068+.115*run)*drive-(g.incline||0))*follow
  m.lean=g.incline+.47*transfer+.48*squat+(floor?.22*smooth(unit(p.crouch/.62)):p.ride?.10:0)+(p.asleep?.15:0)+Math.min(.12,load*.036)+g.compression
  // Beyond a deep squat the remaining reach comes from the trunk, not the hips sinking to ankle height.
  const fold=floor||seat?0:Math.max(0,p.crouch-.49)
  m.lean+=fold*2.05+pose.lean+g.reachLean
  const sittingDrop=n==='Nia'?.238:.247
  m.drop=g.compression+(floor?sittingDrop*unit(p.crouch/.62):0)-fold*.85+.008*pose.stance*pose.relax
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
  if(chair||floor){
    delete g.swing
    p.knees={}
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
        smooth(unit((progress-(sign<0?.08:.54))/.46))
      const foot=point(chair||p,yaw,sign*(floor?.203:.103),surfaces.bench.top*hang,floor?.542+sign*.07:.012-.485*hang)
      foot.yaw=yaw+sign*(floor?.275:.055)
      if(floor){
        const from=fall?.phase==='falling'?fall.feet[side]:neutral(side)
        foot.x=from.x+(foot.x-from.x)*u;foot.z=from.z+(foot.z-from.z)*u
        foot.yaw=from.yaw+wrap(foot.yaw-from.yaw)*u
        foot.y=Math.max(footLevel(s,p,foot),from.y+(p.y-from.y)*u)
      }
      foot.y+=.048*4*u*(1-u)
      p.feet[side]=sole(foot,hang||u>0&&u<1?0:1)
      const hip=point(p,yaw,sign*.103,.91-p.crouch-m.drop,0)
      const f=(foot.x-hip.x)*Math.sin(yaw)-(foot.z-hip.z)*Math.cos(yaw)
      const y=hip.y-foot.y-.104,d=Math.max(.001,Math.hypot(y,f))
      const extra=Math.sqrt(Math.max(0,.403**2-d*d*.25))
      p.knees[side]=point(hip,yaw,sign*u*.16,-y*.5+extra*f/d,f*.5+extra*y/d)
    }
  }else if(p.air||p.vy>0||p.ride){
    delete g.swing
    const lift=p.ride?0:unit(1-Math.abs(p.vy||0)/4)
    for(const side of sides){
      const foot=neutral(side),sgn=side==='left'?-1:1
      const t=point(foot,p.yaw,0,.115*lift,p.ride?.385:-.105*lift+sgn*.036*lift)
      p.feet[side]=sole({...t,yaw:foot.yaw},0,-.34*lift)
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
      if(!lifted&&foot.y>p.y+.001&&(a||b)){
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
      const leadSide=!g.travelling&&across>.5?(lateral>0?'right':'left'):g.next
      const side=correction?.side||(moving?leadSide:error('left')>error('right')?'left':'right')
      if(moving||correction||!g.holdStep&&error(side)>.006){
        const first=!g.travelling
        const period=clamp(.48-.071*speed-.025*Math.abs(spin)-.15*across,.18,.44)
        const other=side==='left'?'right':'left'
        const base=resting(p.feet[other])
        // Shorten the next transfer if a stop, sidestep or reversal left the support foot behind.
        const ahead=((base.x-p.x)*dx+(base.z-p.z)*dz)/Math.max(.0001,dist)
        const periodLeft=speed>.05?clamp((.35+run*.15+ahead)/speed,.09,period):period
        const duration=correction?.2:moving?Math.min(first?period*.56:period,periodLeft):.24
        const lead=moving?duration+period*.46:0,dest=neutral(side,lead)
        const advance=Math.min(lead/Math.max(dt,.001),1.31/Math.max(.001,dist))
        dest.x+=dx*advance;dest.z+=dz*advance
        if(correction){dest.x=correction.x;dest.z=correction.z}
        land(s,p,dest)
        g.swing={side,other,start:resting(p.feet[side]),base,dest,elapsed:0,duration,moving,catch:!!correction,
          release:p.feet[side].roll||0,strike:p.feet[other].roll||0,
          vx:dx/dt,vz:dz/dt,
          push:unit(forward/Math.max(.001,dt)/1.4),run}
        g.next=other
      }
    }
    const a=g.swing
    if(a){
      if(a.moving!==moving||Math.hypot(dx/dt-a.vx,dz/dt-a.vz)>1.1){
        a.release=p.feet[a.side].roll||0;a.strike=p.feet[a.other].roll||0
      }
      if(moving&&!correction&&(!a.moving||Math.hypot(dx/dt-a.vx,dz/dt-a.vz)>1.1)){
        const remaining=Math.max(.085,Math.min(.19,a.duration-a.elapsed))
        a.start=resting(p.feet[a.side]);a.duration=remaining;a.elapsed=0;a.moving=true
        a.vx=dx/dt;a.vz=dz/dt
        const lead=remaining+.15,q=neutral(a.side,lead)
        q.x+=lead*a.vx;q.z+=lead*a.vz
        a.dest=land(s,p,q);a.push=unit(forward/dt/1.4);a.run=run
      }else if(!moving&&a.moving){
        a.moving=false;a.start=resting(p.feet[a.side]);a.dest=land(s,p,neutral(a.side))
        a.elapsed=0;a.duration=.19;a.push=0;a.run=0;a.vx=0;a.vz=0
      }
      const t=unit((a.elapsed+=dt)/a.duration),u=smooth(t)
      const {start:b,dest:d,base,side,other,push}=a
      const length=gap(b,d),arc=4*t*(1-t)
      const rise=d.y-b.y,h=smooth(rise>.18?unit(t*2.4):rise<-.18?unit((t-.55)/.45):t)
      const foot={x:b.x+(d.x-b.x)*u,y:b.y+rise*h,z:b.z+(d.z-b.z)*u,yaw:wrap(b.yaw+wrap(d.yaw-b.yaw)*u)}
      foot.y+=arc*(Math.min(.105,.024+length*.052)+a.run*.10)
      const roll=(a.release||0)*(1-smooth(unit(t/.45)))+push*(.14*smooth(unit((t-.55)/.38))-.38*arc*(1-u))
      p.feet[side]=sole(foot,t>=1?1:0,roll,roll<0?.145:-.058)
      const heel=(a.strike||0)*(1-smooth(unit(t/.23))),toe=smooth(unit((t-.68)/.32))
      const tilt=heel-push*.32*toe
      const flight=a.run*smooth(unit((t-.72)/.28))
      const support=sole(base,flight>.04?0:1,tilt,tilt<0?.145:-.058)
      support.y+=flight*.08
      p.feet[other]=support
      const sign=side==='left'?1:-1
      sway=sign*(.024+.012*a.run)*arc
      m.drop+=a.moving?.018*(1-arc)-.026*flight:.008*arc
      const l=p.feet.left,r=p.feet.right
      turn=clamp(((r.x-l.x)*Math.sin(p.yaw)-(r.z-l.z)*Math.cos(p.yaw))*.20,-.15,.15)
      if(t>=1)delete g.swing
    }
    g.travelling=moving
  }
  if(g.balance&&!seat&&!floor&&!p.air&&!p.ride){
    const {x,z}=g.balance,cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
    // Small impulses are absorbed through a weight shift and counterlean before a step is needed.
    sway+=clamp((x*cs+z*sn)*.11,-.075,.075)
    m.lean-=clamp((x*sn-z*cs)*.13,-.16,.16)
  }
  if(!live&&!p.knees&&!fall)sway+=.078*pose.weight+.038*lateral*unit(speed/2)+g.reachSide
  if(g.holdStep&&g.edgeStep&&!g.swing){
    const dx=(p.feet.left.x+p.feet.right.x)*.5-p.x,dz=(p.feet.left.z+p.feet.right.z)*.5-p.z
    sway=clamp((dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))*1.18,-.12,.12)
  }
  if(fall)sway=.06*m.fall*m.fallSide
  g.shift=reset?sway:(g.shift||0)+(sway-(g.shift||0))*follow
  g.turn=(g.turn||0)+(turn-(g.turn||0))*follow
  m.shift=g.shift;m.turn=g.turn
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
      h.legClipped=!live?'leg in use':side!==free?'supporting weight':
        foot?.y<p.y?'ground':'leg reach or speed'
    }else delete h.legClipped
  }
  // Transfer weight onto the balls of the feet for high, distant work such as writing overhead.
  if(!p.air&&!seat&&!floor&&!p.ride&&(p.held||p.heldLeft)){
    const hand=p.held?p.hand:p.left
    const far=(hand.x-p.x)*Math.sin(p.yaw)-(hand.z-p.z)*Math.cos(p.yaw)
    const rise=unit((hand.y-p.y-1.76)/.23)*unit((far-.44)/.19)
    m.drop-=.052*rise
    if(rise>0)for(const side of sides){
      const foot=p.feet[side]
      g.flat??={};g.flat[side]??=foot
      p.feet[side]=sole(resting(foot),foot.support,Math.min(foot.roll||0,-.355*rise),.145)
    }
  }
}
