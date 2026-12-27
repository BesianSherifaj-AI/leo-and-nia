// Pair constraints are evaluated after *both* individual poses. Only an
// existing reciprocal choice can own a hand. Never move the feet or a peer
// who withdrew, is carrying something in that hand or lost their balance.
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const mix=(a,b,u)=>({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u})
const free=p=>p.motor&&!p.away&&!p.held&&!p.brace&&!p.fall&&!p.air&&!p.ride&&!p.asleep&&!p.seated
const pad=.016 // palm centre to its contact plane, in metres

// Use the same moving centreline as the worker's torso capsules.
function trunk(p,h,r=0,f=0){
  const m=p.motor,c=Math.cos(p.yaw),s=Math.sin(p.yaw),a=m.lean||0
  r+=m.shift||0;f+=(m.advance||0)+h*Math.sin(a)
  return {x:p.x+c*r+s*f,y:p.y+.91-(p.crouch||0)-(m.drop||0)+h*Math.cos(a),z:p.z+s*r-c*f}
}
export function hugContact(q,hand){
  const h=(hand.y-trunk(q,0).y)/Math.cos(q.motor.lean||0)
  return h>.10&&h<.62&&Math.abs(distance(hand,trunk(q,h))-(h>.31?.206:.19))<.008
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
function embrace(p,q,d,t,dt,over){
  // Both shift right, putting the heads on opposite sides. At short range
  // reduce flexion so the face and chest capsules still have clearance.
  const lift=smooth(Math.min(t/.45,(2.4-t)/.44))
  for(const a of [p,q]){
    const m=a.motor
    m.close=lift
    m.lean+=lift*(Math.max(0,Math.min(.28,(d-.30)*.86))-m.lean)
    m.shift+=lift*(.035-m.shift)
  }
  const wrap=smooth(Math.min((t-.30)/.38,(2.15-t)/.30))
  for(const [a,b] of [[p,q],[q,p]]){
    const x=(b.x-a.x)/d,z=(b.z-a.z)/d
    for(const sign of [1,-1]){
      // The taller partner reaches over both upper arms, the shorter
      // under them. Guide the elbows out past the shoulders before closing.
      const side=sign>0?'right':'left',high=a===over
      const h=high?.50:.17
      const radius=high?.206:.19,angle=(high?.39:.27)*wrap,r=radius*Math.cos(angle),back=radius*Math.sin(angle)
      const end=trunk(b,h,-sign*r,-back)
      const open=trunk(a,high?.45:.183,sign*.39,.26)
      const goal=mix(mix(a[side==='right'?'hand':'left'],open,lift),end,wrap)
      const nx=sign*z*Math.cos(angle)-x*Math.sin(angle),nz=-sign*x*Math.cos(angle)-z*Math.sin(angle)
      reach(a,side,goal,{x:nx,y:0,z:nz},dt,-z,x,sign,high?-.28:.42,.17)
    }
  }
}

export function resolvePartners(s,dt){
  for(const n in s.people){
    const p=s.people[n],a=p.action
    if(a?.op!=='greet'&&a?.op!=='highfive')continue
    const legacy=a.op==='highfive',k=legacy?a.target:a.to,q=s.people[k],b=q?.action
    if(!(n<k)||b?.op!==a.op)continue
    if(a.kind==='shoulder touch'&&b.to===n)a.shoulderContact=b.shoulderContact=false
    if(!free(p)||!free(q))continue
    if(legacy?b.target!==n:b.to!==n||b.kind!==a.kind||a.joined==null||b.joined==null)continue
    const kind=legacy?'high five':a.kind,d=Math.hypot(q.x-p.x,q.z-p.z)
    if(d<.35||d>1.12||Math.abs(p.y-q.y)>.18)continue
    const x=(q.x-p.x)/d,z=(q.z-p.z)/d
    if(x*Math.sin(p.yaw)-z*Math.cos(p.yaw)<.94||z*Math.cos(q.yaw)-x*Math.sin(q.yaw)<.94)continue
    const t=Math.min(a.t-(a.joined||0),b.t-(b.joined||0))
    if(kind==='hug'){
      if(!p.heldLeft&&!q.heldLeft&&d<=.65){
        const height=k=>(s.cast?.[k]?.look?.body==='woman'||k==='Nia'?1.68:1.8)*(s.cast?.[k]?.look?.size||1)
        embrace(p,q,d,t,dt,height(n)>=height(k)?p:q)
      }
      continue
    }
    if(kind==='shoulder touch'){
      if(d>.65)continue
      for(const [u,v,sign] of [[p,q,1],[q,p,-1]]){
        const name=sign>0?k:n,small=name==='Nia'||s.cast?.[name]?.look?.body==='woman'
        const contact=trunk(v,small?.411:.515,small?-.123:-.18,.076+pad)
        const up=smooth(Math.min(t/.38,(1.1-t)/.32))
        const goal=mix(u.hand,contact,up)
        reach(u,'right',goal,{x:x*sign,y:0,z:z*sign},dt,-z*sign,x*sign,.54,1,.12)
        u.action.shoulderContact=distance(u.hand,contact)<.008
        if(u.action.shoulderContact)u.action.contact=true
      }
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
      smooth((t-(high?.68:shake?1.76:(a.seconds||8)-.34))/.34)
    const space=pad+(high?.103*(1-smooth((t-.39)/.18)):0)
    for(const [u,sign] of [[p,1],[q,-1]]){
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
