// Pair constraints are evaluated after *both* individual poses. Only an
// existing reciprocal choice can own a hand. Never move the feet or a peer
// who withdrew, is carrying something in that hand or lost their balance.
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const mix=(a,b,u)=>({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u})
const free=p=>p.motor&&!p.away&&!p.held&&!p.brace&&!p.fall&&!p.air&&!p.ride&&!p.asleep&&!p.seated
const pad=.016 // palm centre to its contact plane, in metres
export const hugDuration=3.3,shoulderDuration=1.8

// Use the same moving centreline as the worker's torso capsules.
function trunk(p,h,r=0,f=0){
  const m=p.motor,c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=m.lean||0
  r+=m.shift||0;f+=(m.advance||0)+h*Math.sin(a)
  return {x:p.x+c*r+s*f,y:p.y+.91-(p.crouch||0)-(m.drop||0)+h*Math.cos(a),z:p.z+s*r-c*f}
}
// Local distances in the two production binds, measured from the planted root.
function build(s,name){
  const look=s.cast?.[name]?.look,small=look?.body?look.body==='woman':name==='Nia'
  return {small,size:look?.size||1}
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
function embrace(p,q,d,t,dt,left,right){
  const time=Math.min(t,hugDuration-t),lift=smooth((time-.13)/.68),wrap=smooth((time-.36)/.54)
  // Shift the heads apart before the chests approach. The taller person
  // flexes the knees to bring the shoulder lines level with feet planted.
  const advance=(d-.45*(left.size+right.size)*.5)*.5
  const level=Math.min(p.y+left.size*(left.small?1.30:1.415),q.y+right.size*(right.small?1.30:1.415))
  for(const [a,body] of [[p,left],[q,right]]){
    const m=a.motor,{small,size}=body
    const settle=.004*Math.sin(Math.PI*clamp((time-.72)/.93))**2
    const drop=Math.max(0,(small?1.30:1.428)-(level-a.y)/size)+settle
    m.drop+=lift*(drop-m.drop)
    m.close=smooth(time/.53)
    m.lean+=lift*(.36-m.lean)
    m.advance+=lift*(advance/size-m.advance)
    m.shift+=m.close*(.056-m.shift)
    if(m.pose)m.pose.weight*=1-m.close
    // Contact planes measured on the flexed shirt, including the palm pad.
    // Keep them on the action so the worker cannot reuse an old hug.
    a.action.upperBack=[true,false].map(high=>{
      const h=(small?1.17:1.255)+(high?.123:0)
      const r=high?-.008:.219
      const f=advance+size*(small?(high?.022:.014):(high?-.014:-.032))
      return landmark(a,size*r,size*(h-drop),f)
    })
  }
  for(const [a,b] of [[p,q],[q,p]]){
    const x=(b.x-a.x)/d,z=(b.z-a.z)/d
    for(const sign of [1,-1]){
      const side=sign>0?'right':'left',high=sign>0
      // Both right arms pass over, both left arms under. The hands arc
      // around the shoulders, settle for 1.5 s and retrace the same path.
      const end=b.action.upperBack[high?0:1]
      const open=landmark(a,sign*(high?.39:.41),high?1.40:1.02,d*.61)
      const goal=mix(mix(a[high?'hand':'left'],open,smooth((time-.045)/.55)),end,wrap)
      goal.y+=(high?.112:-.033)*4*wrap*(1-wrap)
      // A pat is a separate, explicit choice by this arm's owner.
      // Only the upper palm leaves the shirt, on its outward normal.
      if(high&&a.action.pats&&lift===1){
        const u=clamp((t-1.05)/1.15)
        const pat=.043*Math.sin(Math.PI*u*a.action.pats)**2
        goal.x+=x*pat;goal.z+=z*pat;goal.y+=pat*.46
      }
      const inward=high?1-wrap:1-.555*wrap
      const nx=-x*wrap+sign*z*inward,nz=-z*wrap-sign*x*inward
      reach(a,side,goal,{x:nx,y:-(high?.33:.21)*wrap,z:nz},dt,-z,x,sign,high?.10:1.19+.9*(1-wrap),.06)
    }
  }
}
function shoulder(a,b,body,t,dt,x,z){
  const {small,size}=body,up=smooth((Math.min(t,shoulderDuration-t)-.05)/.64)
  // Incline toward the receiving shoulder as the arm rises. Move its
  // contact plane with the same forward displacement of the thorax.
  a.motor.lean+=.063*up
  const contact=landmark(b,-size*(small?.13:.17),size*(small?1.38:1.482),size*(.022+.027*up))
  // Clear the deltoid on the way up and settle palm down over its crown.
  const goal=mix(a.hand,contact,up)
  goal.y+=.105*4*up*(1-up)
  const down={x:0,y:-1,z:0}
  reach(a,'right',goal,mix(a.motor.right.normal||down,down,smooth(up*1.6)),dt,-z,x,.52,1,.26)
  a.action.shoulderContact=distance(a.hand,contact)<.008
  if(a.action.shoulderContact)a.action.contact=true
}

export function resolvePartners(s,dt){
  // Contact is instantaneous, even when the other action disappeared.
  for(const n in s.people){
    const a=s.people[n].action
    if(a?.kind==='hug')a.upperBack=null
    if(a?.kind==='shoulder touch')a.shoulderContact=false
  }
  for(const n in s.people){
    const p=s.people[n],a=p.action
    if(a?.op!=='greet'&&a?.op!=='highfive')continue
    const legacy=a.op==='highfive',k=legacy?a.target:a.to,q=s.people[k],b=q?.action
    if(!(n<k)||b?.op!==a.op)continue
    if(!free(p)||!free(q))continue
    if(legacy?b.target!==n:b.to!==n||b.kind!==a.kind||a.joined==null||b.joined==null)continue
    const kind=legacy?'high five':a.kind,d=Math.hypot(q.x-p.x,q.z-p.z)
    if(d<.35||d>1.12||Math.abs(p.y-q.y)>.18)continue
    const x=(q.x-p.x)/d,z=(q.z-p.z)/d
    if(x*Math.sin(p.yaw)-z*Math.cos(p.yaw)<.94||z*Math.cos(q.yaw)-x*Math.sin(q.yaw)<.94)continue
    const t=Math.min(a.t-(a.joined||0),b.t-(b.joined||0))
    if(kind==='hug'){
      if(!p.heldLeft&&!q.heldLeft&&d<=.65){
        embrace(p,q,d,t,dt,build(s,n),build(s,k))
      }
      continue
    }
    if(kind==='shoulder touch'){
      if(d>.65)continue
      shoulder(p,q,build(s,k),t,dt,x,z)
      shoulder(q,p,build(s,n),t,dt,-x,-z)
      continue
    }
    const high=kind==='high five',shake=kind==='handshake'
    if(!high&&!shake&&kind!=='hold hands')continue
    const nx=high?x:z,nz=high?z:-x
    const y=(p.y+q.y)*.5+(high?1.64:shake?1.07:.98)
    const stroke=shake?.036*Math.sin(11*t)*Math.sin(Math.PI*clamp((t-.29)/1.54))**2:0
    const mid={x:(p.x+q.x)*.5,y:y+stroke,z:(p.z+q.z)*.5}
    const close=smooth((.20-distance(a.gripPose?.hand||p.hand,b.gripPose?.hand||q.hand))/.16)
    const release=legacy?(a.hit?smooth((a.t-a.done+.32)/.32):0):
      smooth((t-(high?.583:shake?1.76:(a.seconds||8)-.34))/.34)
    const space=pad+(high?.103*(1-smooth((t-.39)/.18)):0)
    for(const [u,sign] of [[p,1],[q,-1]]){
      if(high&&!legacy){
        const drive=smooth(t/.47)*(1-smooth((t-.535)/.36))
        u.motor.lean+=drive*(sign>0?.115:.072)
        u.motor.turn-=drive*(sign>0?.11:.16)
      }
      if(shake){
        // Share the load through the shoulder girdle while the grip is
        // closed. A small following movement keeps the feet planted.
        const load=smooth(t/.43)*(1-release)
        u.motor.lean+=load*((sign>0?.115:.09)-stroke*.61)
        u.motor.turn-=load*(.105+stroke*.83)
      }
      const goal={x:mid.x-sign*nx*space,y:mid.y,z:mid.z-sign*nz*space}
      const rest=trunk(u,-.07,.24,.075)
      reach(u,'right',mix(goal,rest,release),{x:nx*sign,y:0,z:nz*sign},dt,-z*sign,x*sign,
        high?.49:.55,1,high?.035:.16+.41*close)
    }
    if(legacy&&distance(p.hand,q.hand)<=.037&&t>.35)a.contact=b.contact=true
  }
}
