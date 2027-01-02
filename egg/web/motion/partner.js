// Pair constraints are evaluated after *both* individual poses. Only an
// existing reciprocal choice can own a hand. Never move the feet or a peer
// who withdrew, is carrying something in that hand or lost their balance.
import {restPalm} from '../hands.js'
import {shoulderRest} from '../contact.js'
import {solidAt} from '../grid.js'
import {land,landmarks,roomSolids} from '../places.js'
import {bodyOf,usesIntegratedRig,residentLook,looks} from '../cast.js'

const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const mix=(a,b,u)=>({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u})
const steady=p=>p.motor&&!p.away&&!p.brace&&!p.fall&&!p.air&&!p.ride&&!p.asleep&&!p.seated
const free=p=>steady(p)&&!p.held
// A shoulder touch needs only the hand that was chosen for it.
const touchFree=p=>steady(p)&&!p[p.action.hand==='left'?'heldLeft':'held']
const pad=.016 // palm centre to its contact plane, in metres
export const hugDuration=3.3,shoulderDuration=2.5
export const handshakeRange={min:.645,max:1.02}
export const handshakeAvailable=(p,q)=>!!q&&free(p)&&free(q)&&Math.abs(p.y-q.y)<=.18
export function handshakeObstruction(s,p,q){
  if(!q)return ''
  const dx=q.x-p.x,dz=q.z-p.z,y=(p.y+q.y)*.5+1.13
  const door=(landmarks.door.z-p.z)/dz
  if(!s.practiceRoom&&door>0&&door<1&&Math.abs(p.x+door*dx)<land.rail&&(s.locked||s.open===false))
    return s.locked?'The door of the Egg is locked':'The door of the Egg is closed'
  const solids=s.practiceRoom?[]:Object.values(roomSolids(s))
  const steps=Math.ceil(Math.hypot(dx,dz)/.04)
  for(let i=1;i<steps;i++){
    const t=i/steps,x=p.x+t*dx,z=p.z+t*dz,r=Math.hypot(x,z)
    if(solidAt(s,x,y,z))return 'A wall or closed door is between you'
    if(!s.practiceRoom&&r>land.inner&&r<land.shell&&!(Math.abs(x)<.84&&z>0))
      return 'The wall of the Egg is between you'
    if(solids.some(v=>y<v.top&&(v.round?Math.hypot(x-v.x,z-v.z)<v.rx:Math.abs(x-v.x)<v.rx&&Math.abs(z-v.z)<v.rz)))
      return 'Furniture is between you'
  }
  return ''
}
export function handshakeAligned(p,q){
  if(!handshakeAvailable(p,q))return false
  const x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z)
  return d>=handshakeRange.min&&d<=handshakeRange.max&&
    x*Math.sin(p.yaw)-z*Math.cos(p.yaw)>=.94*d&&z*Math.cos(q.yaw)-x*Math.sin(q.yaw)>=.94*d
}

// Use the same moving centreline as the worker's torso capsules.
function trunk(p,h,r=0,f=0){
  const m=p.motor,c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=m.lean||0
  r+=m.shift||0;f+=(m.advance||0)+h*Math.sin(a)
  return {x:p.x+c*r+s*f,y:p.y+.91-(p.crouch||0)-(m.drop||0)+h*Math.cos(a),z:p.z+s*r-c*f}
}
// Local distances in the two production binds, measured from the planted root.
export function build(s,name,fitHeight=false){
  const look=s.cast?.[name]?.look,small=look?.body?look.body==='woman':name==='Nia'
  const height=fitHeight&&Number(look?.height)
  const size=height?Math.min(1.95,Math.max(1.55,height))/(small?1.68:1.80):look?.size||1
  return {small,size}
}
function landmark(p,r,h,f){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return {x:p.x+c*r+s*f,y:p.y+h,z:p.z+s*r-c*f}
}
export function hugContact(q,hand){
  const back=q.action?.upperBack
  return !!back&&back.some(point=>distance(hand,point)<.008)
}

// Bend on the two-link circle in a plane selected by the elbow pole.
// The viewer then recomputes the joint with the resident's actual bones.
function elbow(p,side,hand,rx,rz,out,down){
  const sh=trunk(p,.485,side==='right'?.20:-.20),mid=mix(sh,hand,.5)
  const x=hand.x-sh.x,y=hand.y-sh.y,z=hand.z-sh.z,d2=x*x+y*y+z*z
  const dot=(out*(rx*x+rz*z)-down*y)/Math.max(1e-8,d2)
  const u=out*rx-dot*x,v=-down-dot*y,w=out*rz-dot*z
  // Even at extension the pole needs a direction, especially when the
  // other resident is already inside the arc of the reaching arm.
  const k=Math.sqrt(Math.max(p.action.kind==='hug'?.012:0,.30**2-d2*.25))/Math.max(1e-5,Math.hypot(u,v,w))
  ;(p.elbows??={})[side]={x:mid.x+k*u,y:mid.y+k*v,z:mid.z+k*w}
}
function reach(p,side,goal,normal,dt,rx,rz,out,down,curl){
  const key=side==='right'?'hand':'left',pose=p.action.gripPose??={},h=p.motor[side]
  const from=pose[key]||p[key],d=distance(from,goal)
  const hand=pose[key]=p[key]=d>dt*2.15?mix(from,goal,dt*2.15/d):goal
  elbow(p,side,hand,rx,rz,out,down)
  h.normal=normal
  if(curl!=null){
    for(const digit in h.curl)h.curl[digit]=digit==='thumb'?curl*.62:curl
    h.spread=curl<.1?.28:.06
  }
  return distance(hand,goal)
}
// Contact centres on each fitted shirt after the forward lean and chest
// turn, measured from its moving root. The two pads are staggered in
// height so the fingers can follow the back without crossing each other.
const narrowBack=[[.008,1.252,-.024],[.17,1.304,-.018]]
const broadBack=[[-.010,1.330,-.060],[.053,1.435,-.033]]
function embrace(p,q,d,t,dt,over,under){
  const time=Math.min(t,hugDuration-t),lift=smooth((time-.13)/.68),wrap=smooth((time-.36)/.54)
  // Shift the heads apart before the chests approach. The taller person
  // flexes the knees to bring the shoulder lines level with feet planted.
  const ratio=under.size/over.size-1
  // When the shorter shoulder is above the other arm, keep enough
  // room to separate the heads and pass the forearms at different heights.
  const extraClearance=Math.max(0,ratio-.10)
  const separation=.185*extraClearance
  const withdraw=smooth((t-1.95)/.22)*smooth((time-.68)/.28)
  const clearHead=(.15+.10*Math.max(smooth((time-1.025)/.11),withdraw))*extraClearance
  const advance=(d-.413*(over.size+under.size)*.5)*.5
  const shoulderLine=body=>body.small?1.30:1.415-ratio*.018
  const level=Math.min(p.y+over.size*shoulderLine(over),q.y+under.size*shoulderLine(under))
  for(const [a,body] of [[p,over],[q,under]]){
    const m=a.motor,{small,size}=body
    const settle=.004*Math.sin(Math.PI*clamp((time-.72)/.93))**2
    const raised=a===q?.07*extraClearance:0
    const drop=Math.max(0,shoulderLine(body)+(small?0:.001)-(level-a.y)/size-raised)+settle
    m.drop+=lift*(drop-m.drop)
    m.close=smooth(time/.53)
    m.lean+=lift*(.243-(a===q?clearHead:0)-m.lean)
    m.advance+=lift*(advance/size-m.advance)
    m.shift+=m.close*(.032+separation-m.shift)
    if(m.pose)m.pose.weight*=1-m.close
    m.turn+=lift*(.08-m.turn)
    const pads=small?narrowBack:broadBack
    a.action.upperBack=pads.map(([r,h,f])=>landmark(a,size*(r+separation),size*(h-drop),advance+size*f))
  }
  for(const [a,b,body,other] of [[p,q,over,under],[q,p,under,over]]){
    const x=(b.x-a.x)/d,z=(b.z-a.z)/d,high=a===p
    for(const sign of [1,-1]){
      const side=sign>0?'right':'left'
      const end=b.action.upperBack[sign>0?0:1]
      const open=landmark(a,sign*(high?.39:.41),end.y-a.y+(high?.12:-.18),d*.61)
      let from=a[sign>0?'hand':'left']
      if(body.size!==1&&t>hugDuration*.5&&time<.41){
        // The released arm returns toward this body's own resting height.
        const rest=restPalm(a,sign),root={x:a.x,y:a.y,z:a.z}
        const home=mix(root,rest,body.size)
        from=mix(from,home,smooth((.41-time)/.28))
      }
      const goal=mix(mix(from,open,smooth((time-.045)/.55)),end,wrap)
      goal.y+=(high?.112:-.033)*4*wrap*(1-wrap)
      // Each owner may independently choose a right-palm pat.
      if(sign>0&&a.action.pats&&lift===1){
        const u=clamp((t-1.05)/1.15)
        const pat=.043*Math.sin(Math.PI*u*a.action.pats)**2
        goal.x+=x*pat;goal.z+=z*pat;goal.y+=pat*.46
      }
      // The elbow pole is a direction cue, not a stretched arm. Guide
      // both over-arms down the back and both under-arms up it. Account
      // for the lateral head offset and unequal reach on the far side.
      const [span,elev,prep,lat,vert]=high
        ?sign>0?[.47,.23,.033+.095*ratio,.135,.24]:
          [.49+.95*extraClearance,.16-.04*ratio+1.15*extraClearance,-.03-.12*ratio,.024,.435]
        :sign>0?[.45,-.266-.85*extraClearance,.076,.15,.24]:[.835,-.50-.67*ratio,.074-.142*ratio,-.042,.40]
      a.motor[side].prepare=prep*wrap
      const inward=1-(1-lat)*wrap
      const nx=-x*wrap+sign*z*inward,nz=-z*wrap-sign*x*inward
      reach(a,side,goal,{x:nx,y:-vert*wrap,z:nz},dt,-z,x,sign,high?1.5:1.19+.9*(1-wrap),high?.06:.025)
      const hint=landmark(b,.09*other.size-sign*span*body.size,end.y-b.y+elev*body.size,advance-other.size*.016)
      a.elbows[side]=mix(a.elbows[side],hint,smooth((time-.38)/.36))
    }
  }
}
// How an arm travels in a shoulder touch. One left and one right hand share one side of the two bodies: there the
// shorter one's arm goes up first and lies near the neck, the other one's comes later, around the outside, with the
// elbow out, and leaves first. wait and early are seconds, aside, bow and off metres, out and down the elbow's direction.
const lanes={
  alone:{wait:0,early:0,aside:0,off:0,bow:0,out:.52,down:1},
  inner:{wait:0,early:0,aside:-.037,off:.0144,bow:-.066,out:.111,down:.285},
  outer:{wait:.208,early:.438,aside:.033,off:-.0053,bow:.193,out:1.306,down:-.869},
}
function shoulder(a,b,who,body,own,t,dt,x,z,side='right',lane=lanes.alone){
  const half=shoulderDuration*.5,sign=side==='right'?1:-1
  t=t<half?Math.min(half,Math.max(0,t-lane.wait)):Math.max(half,Math.min(shoulderDuration,t+lane.early))
  const {size}=body,up=smooth((Math.min(t,shoulderDuration-t)-.05)/.64),key=side==='right'?'hand':'left'
  // Incline toward the receiving shoulder as the arm rises.
  a.motor.lean+=.063*up
  // The right hand goes to the shoulder across from it: the other's left. The surface is the drawn figure's own.
  const rest=shoulderRest(b,who,size,side==='right'?'left':'right',own.size,lane.aside)
  if(!rest)return
  for(const q of [rest.palm,...Object.values(rest.pads)])for(const c of ['x','y','z'])q[c]+=rest.normal[c]*lane.off
  const leaving=t>half,n=rest.normal,h=a.motor[side]
  // Arriving, the palm clears the deltoid and settles over its crown. Leaving, the whole hand first rises
  // off the surface the way it lies, and only then lets go of its shape.
  // Then it comes back towards its owner, so the arm sinks to rest in front of the other and not through the shoulder.
  const rise=leaving?.055*smooth((1-up)/.45):.1*(1-smooth((t-.8)/.3)),home=leaving?.17*smooth((.8-up)/.8):.24*(1-smooth((t-.5)/.3))
  const bow=sign*lane.bow*(1-up)
  const off=q=>({x:q.x+n.x*rise-x*home-z*bow,y:q.y+n.y*rise,z:q.z+n.z*rise-z*home+x*bow})
  // Arriving, the hand rises in front of the other, comes over the shoulder and only then sinks onto it.
  const goal=leaving?off(rest.palm):mix(a.action.gripPose?.[key]||a[key],off(rest.palm),smooth((t-.05)/.5))
  const down={x:-n.x,y:-n.y,z:-n.z}
  reach(a,side,goal,leaving?down:mix(h.normal||{x:0,y:-1,z:0},down,smooth(up*1.6)),dt,-z,x,sign*lane.out,lane.down,.26)
  // Close to the shoulder the hand lies along it and every finger has its own place on the surface.
  const lay=leaving?smooth(up/.12):smooth((t-.4)/.3)
  if(lay>0){
    h.gripAxis={...rest.axis,weight:lay}
    h.pads=Object.fromEntries(Object.entries(rest.pads).map(([d,p])=>[d,{...off(p),weight:lay}]))
  }else{delete h.gripAxis;delete h.pads}
  a.action.shoulderSide=side
  a.action.shoulderGap=distance(a[key],rest.surface)
  a.action.shoulderContact=distance(a[key],rest.palm)<.008
  if(a.action.shoulderContact)a.action.contact=true
}

// A clasp of two right hands, in each hand's own terms: where its palm lies from the point between the two (back
// towards its owner, off the plane the palms meet in, up), how the hand lies, and how far each finger closes.
// apart: what is added to that while the hands are still, or again, away from each other.
// Found by measuring the drawn figures against each other with tests/lab/contact-yard.mjs. Metres and radians at size 1.
export const clasp={
  height:.981,
  man:{back:.0121,off:.034,up:.0003,pitch:.3138,tilt:-.1529,roll:.0025,index:.05,middle:.3604,ring:.5382,pinky:.5642,thumb:.6,spread:.2243},
  woman:{back:.0212,off:.0247,up:.0007,pitch:.4794,tilt:-.0412,roll:.4631,index:.2915,middle:.3147,ring:.2999,pinky:.2137,thumb:.6,spread:.45},
  // The host and guests have different palm marks and finger binds. Each wraps around the hand it meets.
  guest:{
    man:{back:.0253,off:.0248,up:.0041,pitch:.713,tilt:.319,roll:.428,index:.604,middle:.542,ring:.494,pinky:.325,thumb:.225,spread:.291},
    woman:{back:.0326,off:.0197,up:.0018,pitch:.723,tilt:.282,roll:.539,index:.579,middle:.5,ring:.421,pinky:.345,thumb:.286,spread:.531}
  },
  withLeo:{
    man:{back:.0261,off:.0219,up:.0029,pitch:.5671,tilt:.4,roll:.5,index:.65,middle:.5688,ring:.5521,pinky:.5,thumb:0,spread:.05},
    woman:{back:.032,off:.0258,up:.0052,pitch:.5686,tilt:.199,roll:.5,index:.65,middle:.4831,ring:.4274,pinky:.1774,thumb:.215,spread:.05}
  },
  withNia:{
    man:{back:.0166,off:.024,up:-.0079,pitch:.4474,tilt:.4,roll:.2456,index:.65,middle:.6926,ring:.75,pinky:.8,thumb:.0075,spread:.45},
    woman:{back:.0295,off:.0162,up:-.0026,pitch:.5544,tilt:.4,roll:.4246,index:.6175,middle:.7,ring:.75,pinky:.8,thumb:0,spread:.4062}
  },
  apart:{aside:.042,behind:.12,above:-.048,pitch:.4,tilt:.05,open:.15}
}
function claspHand(s,name){
  const look=s.cast?.[name]?.look||looks[name]||looks.You
  const small=bodyOf(name,look)==='nia',rig=usesIntegratedRig(name,look)
  const stature=small?1.68:1.80,metres=Number(look.height)||stature*(look.size||1)
  const size=Math.min(1.95,Math.max(1.55,metres))/stature
  // body_build moves the skin relative to the palm mark, even when the skeleton is the same size.
  const shape=rig?0:Math.max(-.66,Math.min(1,Number(residentLook(name,look).build)||0))
  return {small,rig,shape,size}
}
function handshake(s,p,q,n,k,t,dt,x,z,d){
  const release=smooth((t-1.76)/.34)
  const stroke=.03*Math.sin(11*t)*Math.sin(Math.PI*clamp((t-.5)/1.2))**2
  const mid={x:(p.x+q.x)*.5,y:(p.y+q.y)*.5+clasp.height+stroke,z:(p.z+q.z)*.5}
  // Each hand comes along its own reach, a little to its own side, and the fingers begin to close while the palms
  // still have some centimetres to go: closed palms leave open fingers no room to wrap. The way out runs backwards.
  const meet=smooth((t-.3)/.28)*(1-smooth((t-1.62)/.24)),wrap=smooth((t-.44)/.16)*(1-smooth((t-1.62)/.16))
  const a=claspHand(s,n),b=claspHand(s,k)
  // Leo approaches below Nia. Keep that path with a guest regardless of alphabetical order.
  const reverse=a.rig&&a.small||b.rig&&!b.small
  for(const [u,sign,own,other] of [[p,1,a,b],[q,-1,b,a]]){
    const {small,size,rig,shape}=own
    const grip=rig?clasp:!other.rig?clasp.guest:other.small?clasp.withNia:clasp.withLeo
    const c=small?grip.woman:grip.man
    const fx=x*sign,fz=z*sign,nx=fz,nz=-fx,h=u.motor.right,lane=reverse?-sign:sign
    const load=smooth(t/.43)*(1-release)
    // On the older arms keep the elbow tucked and take up the extra reach in the lean.
    // Otherwise the wrist hits its stop during the downward stroke and tips the palm into its partner.
    u.motor.lean+=load*((lane>0?.115:.09)-stroke*.61+(rig?0:.8*(d-.86)))
    u.motor.turn-=load*(.105+stroke*.83)
    const w=clasp.apart,away=1-meet,pitch=c.pitch+w.pitch*away,tilt=c.tilt+.09*shape+w.tilt*away
    // Against Nia's steeper grip a broader hand needs clearance sideways instead of higher up.
    const wide=grip===clasp.withNia&&shape>0
    const off=(c.off-((small?.012:.014)-(wide?.002:0))*shape)*size+w.aside*away
    const back=(c.back-(wide?.003:.002)*shape)*size+w.behind*away
    const cp=Math.cos(pitch),sp=Math.sin(pitch),up=(c.up+(wide?0:.004*shape))*size
    const goal={x:mid.x-fx*back-nx*off,y:mid.y+up+lane*w.above*away,z:mid.z-fz*back-nz*off}
    const normal={x:nx+fx*(cp*tilt+sp*c.roll),y:-sp*tilt+cp*c.roll,z:nz+fz*(cp*tilt+sp*c.roll)}
    h.gripAxis={x:fx*cp,y:-sp,z:fz*cp,weight:smooth(t/.3)*(1-release)}
    const rest=trunk(u,-.07,.24,.075)
    const error=reach(u,'right',mix(goal,rest,release),normal,dt,-fz,fx,rig?.55:-.15,1,.10)
    for(const digit in h.curl)h.curl[digit]=w.open+wrap*(clamp(c[digit]+.08*shape)-w.open)
    h.spread=clamp(c.spread-.03*shape)
    u.action.gripContact=meet===1&&wrap===1&&release===0&&error<=.004
  }
}

export function resolvePartners(s,dt){
  // Contact is instantaneous, even when the other action disappeared.
  for(const n in s.people){
    const a=s.people[n].action
    if(a?.kind==='hug')a.upperBack=null
    if(a?.kind==='shoulder touch'){
      a.shoulderContact=false
      // A finger place on a shoulder that left is no place: the fingers go back to the hand's own shape.
      for(const side of ['left','right']){const m=s.people[n].motor?.[side];if(m?.pads){delete m.pads;delete m.gripAxis}}
    }
    if(a?.kind==='handshake')a.gripContact=false
  }
  for(const n in s.people){
    const p=s.people[n],a=p.action
    if(a?.op!=='greet'&&a?.op!=='highfive')continue
    const legacy=a.op==='highfive',k=legacy?a.target:a.to,q=s.people[k],b=q?.action
    if(!(n<k)||b?.op!==a.op)continue
    const able=a.kind==='shoulder touch'?touchFree:free
    if(!able(p)||!able(q))continue
    if(legacy?b.target!==n:b.to!==n||b.kind!==a.kind||a.joined==null||b.joined==null)continue
    const kind=legacy?'high five':a.kind,d=Math.hypot(q.x-p.x,q.z-p.z)
    if(kind==='handshake'&&(!handshakeAligned(p,q)||handshakeObstruction(s,p,q)))continue
    if(d<.35||d>1.12||Math.abs(p.y-q.y)>.18)continue
    const x=(q.x-p.x)/d,z=(q.z-p.z)/d
    if(x*Math.sin(p.yaw)-z*Math.cos(p.yaw)<.94||z*Math.cos(q.yaw)-x*Math.sin(q.yaw)<.94)continue
    const t=a.joinAt==null?Math.min(a.t-(a.joined||0),b.t-(b.joined||0)):s.time-a.joinAt
    if(kind==='hug'){
      if(!p.heldLeft&&!q.heldLeft&&d<=.65){
        // Keep the wrap independent of invitation order or scaled height.
        const first=build(s,n,true),second=build(s,k,true)
        if(first.small&&!second.small)embrace(q,p,d,t,dt,second,first)
        else embrace(p,q,d,t,dt,first,second)
      }
      continue
    }
    if(kind==='shoulder touch'){
      if(d>.65)continue
      const own=build(s,n,true),other=build(s,k,true),sides=[a,b].map(u=>u.hand==='left'?'left':'right')
      const tall=u=>u.size*(u.small?1.68:1.80),short=tall(own)<=tall(other)
      const [mine,theirs]=sides[0]===sides[1]?[lanes.alone,lanes.alone]:short?[lanes.inner,lanes.outer]:[lanes.outer,lanes.inner]
      shoulder(p,q,k.toLowerCase(),other,own,t,dt,x,z,sides[0],mine)
      shoulder(q,p,n.toLowerCase(),own,other,t,dt,-x,-z,sides[1],theirs)
      continue
    }
    if(kind==='handshake'){handshake(s,p,q,n,k,t,dt,x,z,d);continue}
    const high=kind==='high five'
    if(!high&&kind!=='hold hands')continue
    const nx=high?x:z,nz=high?z:-x
    const y=(p.y+q.y)*.5+(high?1.64:.98)
    const mid={x:(p.x+q.x)*.5,y,z:(p.z+q.z)*.5}
    const close=smooth((.20-distance(a.gripPose?.hand||p.hand,b.gripPose?.hand||q.hand))/.16)
    const release=legacy?(a.hit?smooth((a.t-a.done+.32)/.32):0):
      smooth((t-(high?.583:(a.seconds||8)-.34))/.34)
    const space=pad+(high?.103*(1-smooth((t-.39)/.18)):0)
    for(const [u,sign] of [[p,1],[q,-1]]){
      if(high&&!legacy){
        const drive=smooth(t/.47)*(1-smooth((t-.535)/.36))
        u.motor.lean+=drive*(sign>0?.115:.072)
        u.motor.turn-=drive*(sign>0?.11:.16)
      }
      const goal={x:mid.x-sign*nx*space,y:mid.y,z:mid.z-sign*nz*space}
      const rest=trunk(u,-.07,.24,.075)
      const normal={x:nx*sign,y:0,z:nz*sign}
      const curl=high?.035:.16+.41*close
      reach(u,'right',mix(goal,rest,release),normal,dt,-z*sign,x*sign,high?.49:.55,1,curl)
    }
    if(legacy&&distance(p.hand,q.hand)<=.037&&t>.35)a.contact=b.contact=true
  }
}
