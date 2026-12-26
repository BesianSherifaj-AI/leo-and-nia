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
function land(s,p,t){
  const sn=Math.sin(t.yaw),cs=Math.cos(t.yaw)
  const h=d=>groundAt(s,p,t.x+sn*d,t.z-cs*d)
  const heel=h(-.06),mid=h(0),toe=h(.17)
  t.y=Math.max(heel,mid,toe)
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
  const neutral=(side,lead=0)=>{
    const yaw=p.yaw+clamp(spin*lead,-.66,.66),sign=side==='left'?-1:1
    const q=point(p,yaw,sign*(.103-.026*unit(speed/1.5)+.083*across),0,.012)
    q.yaw=yaw+sign*.055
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
  if(impact>0)g.impact=clamp(impact*.043,0,.19)
  g.impact=(g.impact||0)*Math.exp(-dt*8)
  g.compression=(g.compression||0)+((g.impact||0)-(g.compression||0))*follow
  m.lean=.068*g.drive+.115*run+.47*transfer+.48*squat+(floor?.22:p.ride?.10:0)+(p.asleep?.15:0)+Math.min(.12,load*.036)+(g.compression||0)
  // Beyond a deep squat the remaining reach comes from the trunk, not the hips sinking to ankle height.
  const fold=floor||seat?0:Math.max(0,p.crouch-.49)
  m.lean+=fold*2.05
  m.drop=(g.compression||0)+(floor?.15*unit(p.crouch/.62):0)-fold*.85
  let sway=0,turn=0
  delete p.knees
  if(chair||floor){
    delete g.swing
    p.knees={}
    // A shorter shin cannot keep the shoe on the floor and the hip on this
    // fixed bench. Unload the feet as the seat takes the weight.
    const hang=chair?Math.max(0,1-(s.cast?.[n]?.look?.size||1))*smooth(seat):0
    for(const side of sides){
      const sign=side==='left'?-1:1,yaw=chair?Math.PI:p.yaw
      const progress=chair?0:unit(p.crouch/.62)
      const u=smooth(unit((progress-(sign<0?.08:.54))/.46))
      const foot=point(chair||p,yaw,sign*(.103+.1*u),surfaces.bench.top*hang,.012+u*(.53+sign*.07)-.485*hang)
      foot.yaw=yaw+sign*(.055+.22*u)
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
  }else if(!moving&&(j.leftHip||j.leftKnee||j.rightHip||j.rightKnee)){
    delete g.swing;p.knees={}
    let lifted=false
    for(const side of sides){
      const sign=side==='left'?-1:1,a=(j[side+'Hip']||0)*rad,b=(j[side+'Knee']||0)*rad
      const hip=point(p,p.yaw,sign*.103,.91-p.crouch*.72,0)
      const knee=point(hip,p.yaw,0,-.403*Math.cos(a),.403*Math.sin(a))
      const foot=point(knee,p.yaw,0,-.403*Math.cos(a-b)-.104,.403*Math.sin(a-b))
      if(!lifted&&foot.y>p.y+.001&&(a||b)){
        lifted=true;p.knees[side]=knee
        p.feet[side]=sole({...foot,yaw:p.yaw},0,(j[side+'Ankle']||0)*rad)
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
      if(moving||correction||error(side)>.006){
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
        g.swing={side,other,start:resting(p.feet[side]),base,dest,elapsed:0,duration,moving,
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
  g.shift=(g.shift||0)+(sway-(g.shift||0))*follow
  g.turn=(g.turn||0)+(turn-(g.turn||0))*follow
  m.shift=g.shift;m.turn=g.turn
  // Transfer weight onto the balls of the feet for high, distant work such as writing overhead.
  if(!p.air&&!seat&&!floor&&!p.ride&&(p.held||p.heldLeft)){
    const hand=p.held?p.hand:p.left
    const far=(hand.x-p.x)*Math.sin(p.yaw)-(hand.z-p.z)*Math.cos(p.yaw)
    const rise=unit((hand.y-p.y-1.76)/.23)*unit((far-.44)/.19)
    m.drop-=.052*rise
    if(rise>0)for(const side of sides){
      const foot=p.feet[side]
      g.flat??={};g.flat[side]=foot
      p.feet[side]=sole(resting(foot),foot.support,Math.min(foot.roll||0,-.355*rise),.145)
    }
  }
}
