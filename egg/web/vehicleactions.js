import {blocksWalker,keepOut,relative,spec,seatX,seatZ,seatPose,seatHands,steeringLock,vehicleTool} from './vehicle.js'
import {recordHearing} from './mind-details.js'
import {roadTool,firstRoads} from './roads.js'
import {ponds,trees,treeHidden} from './places.js'
import {plan,straight,zone} from './nav.js'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function insideTurn(t,m,q,near){
  const radius=m.base/Math.tan(steeringLock(m))+.25
  const angle=Math.atan2(q.x-t.x,t.z-q.z)-t.yaw,length=dist(t,q)
  return radius-Math.hypot(Math.abs(length*Math.sin(angle))-radius,length*Math.cos(angle))>near+.35
}
export function driveFields(a,step){
  if(a.op==='garage'||a.op==='road'){
    step.kind=String(a.kind||'').slice(0,16)
    if(a.kind==='custom')Object.assign(step,{body:String(a.body).slice(0,48),assembly:String(a.assembly).slice(0,48),bodyKg:a.bodyKg})
    step.x=a.x;step.z=a.z;step.points=a.points?.slice?.(0,193)
    step.width=a.width;step.id=a.id
  }
  if(a.op==='drive'){
    step.command=String(a.command||'route').slice(0,16)
    if(Number.isFinite(a.x)&&Number.isFinite(a.z))step.to={x:a.x,z:a.z}
    if(Number.isFinite(a.kmh))step.kmh=clamp(a.kmh,0,100)
    if(Number.isFinite(a.degrees))step.degrees=clamp(a.degrees,-360,360)
    step.style=a.style==='fast'?'fast':'careful'
  }
  if(a.op==='ride'&&a.passenger)step.passenger=true
}
export function fitting(s,n,a,end){
  const r=a.op==='garage'?vehicleTool(s,n,a):roadTool(s,n,a)
  return end(r.ok,r.text)
}
function curb(t,side){
  const m=spec(t)
  if(t.vehicle==='boat'){
    const pond=ponds.reduce((a,b)=>dist(t,a)<dist(t,b)?a:b)
    const d=Math.max(.001,dist(t,pond))
    return {x:pond.x+(t.x-pond.x)*(pond.r+.49)/d,z:pond.z+(t.z-pond.z)*(pond.r+.49)/d}
  }
  return relative(t,side*(m.width/2+.67),seatZ(m)+.17)
}
function stepOut(t,n,p,k){
  t.boarding=null
  t[t.rider===n?'rider':'passenger']=null;p.ride=null;delete p.pedals;p.crouch=0;p.y=0;k.rest(p)
}
// Stop after the feet reached the ground ends the ride. Otherwise the next tick seats them again.
export function stoppedAtCurb(s,n,p,a,k){
  const t=a?.op==='off'&&a.atCurb&&s.things.find(t=>t.id===p.ride)
  if(!t||t.boarding!==n)return
  if(t.doors)t.doors[t.rider===n?-1:1]=0
  stepOut(t,n,p,k)
}
export function board(s,n,p,a,t,dt,end,k,walk){
  const exit=a.op==='off',m=spec(t),slot=exit?(t.rider===n?'rider':'passenger'):a.passenger?'passenger':'rider'
  const side=slot==='rider'?-1:1,fail=why=>end(false,why)
  a.limit=100
  if(side>0&&m.single)return fail('There is only one seat.')
  if(t[slot]&&t[slot]!==n)return fail(t[slot]+' already has that seat.')
  if(!exit&&(p.held||p.heldLeft))return fail('Free both hands to board.')
  if(Math.abs(t.v)>.05)return fail('Stop before using the door.')
  const at=curb(t,side)
  if(exit){
    // A host can change the kerb during the animation. Walking's escape allowance
    // for a body already inside a vehicle must not authorize stepping out into it.
    // Loose items on the ground do not count, or an apple would lock the rider in.
    const blocked=k.blocked(s,n,at.x,at.z,0,false,false,true)||
      s.things.some(other=>other!==t&&other.vehicle&&blocksWalker(other,at.x,at.z,t))
    if(blocked){
      if(a.begin!=null&&t.boarding===n){
        t.boarding=null;t.doors[side]=0
        t.belts[side]=a.seatedBelt??(!m.two&&m.kind!=='boat')
      }
      return fail('The exit is blocked.')
    }
  }
  if(!a.begin){
    if(t.vehicle==='boat'&&dist(at,t)>2.34)return fail('Bring the boat alongside the bank first.')
    if(!exit){
      const arrived=walk(s,n,p,a,at,.21,dt,k,1.15)
      if(!arrived)return arrived===false?fail('Cannot reach the door.'):undefined
    }
    if(t.boarding&&t.boarding!==n){
      // One door moves at a time. Stand by at this one until the other
      // person is seated or out, rather than giving the trip up.
      a.waiting??=a.t
      return a.t-a.waiting>6?fail(t.boarding+' is at the door.'):undefined
    }
    if(exit)a.seatedBelt=!!t.belts?.[side]
    if(m.cabin&&!exit)a.handFrom={hand:p.hand,left:p.left}
    a.begin=a.t;a.from=exit?at:{x:p.x,z:p.z};t.boarding=n
    t.doors??={};t.belts??={}
  }
  const elapsed=a.t-a.begin,duration=m.cabin?2.36:1.08
  const u=exit?1-elapsed/duration:elapsed/duration,b=ease((u-.23)/.42)
  t.doors[side]=m.cabin?ease(u/.23)*(1-ease((u-.76)/.24)):0
  t.belts[side]=u>.72&&!m.two&&m.kind!=='boat'
  const seat=relative(t,seatX(m,side),seatZ(m))
  Object.assign(p,{x:a.from.x+(seat.x-a.from.x)*b,z:a.from.z+(seat.z-a.from.z)*b,
    y:(m.hip-.46)*b,crouch:b*.45+.12*Math.sin(b*Math.PI),yaw:t.yaw-side*(1-b)*1.37,walk:0,vy:0})
  if(b>.02){p.ride=t.id;t[slot]=n}
  if(exit)a.atCurb=b===0
  k.rest(p)
  const hand=side<0?'hand':'left'
  if(!exit)a.handReady=!m.cabin||elapsed>.24
  if(b===1)seatPose(t,p,side,k)
  else if(m.cabin){
    const handle={...relative(t,side*(m.width*.5+.51*t.doors[side]),seatZ(m)+.37),y:m.hip+.29}
    // Release the handle into a bent arm before turning the hips
    // into the seat. Reach for the wheel from in front of the chest.
    // Getting out retraces that path. From the seat the open door's
    // handle is behind the far shoulder, so the hand leaves the wheel
    // for the bent arm and takes the handle once it has come round.
    const from=exit?null:a.handFrom??={hand:p.hand,left:p.left}
    const entry=ease(elapsed/.45),release=exit?ease(b/.28):ease((b+.22)/.50),seated=ease((b-.6)/.4)
    const aim={}
    seatHands(t,side,aim,m)
    for(const key of ['hand','left']){
      const tucked=k.local(p,key==='hand'?.25:-.25,1.04,.25)
      const grip=key===hand?k.mix(handle,tucked,release):tucked
      const to=k.mix(grip,aim[key],seated)
      p[key]=exit?to:k.mix(from[key],to,entry)
    }
  }
  if(elapsed<duration)return
  t.boarding=null
  if(exit)stepOut(t,n,p,k)
  return end(true,exit?'Stepped out of '+t.name:'In the '+slot+' seat of '+t.name+(t.belts[side]?', belt fastened.':'.'))
}
export function controls(s,t,c){
  if(c==='honk'){
    t.horn=s.time
    for(const [n,m] of Object.entries(s.minds||{}))if(dist(s.people[n],t)<23){
      recordHearing(m,{at:s.time,what:t.name+' horn',from:{x:t.x,y:1,z:t.z}},8)
    }
    return 'Sounded the horn.'
  }
  if(['left','right','cancel'].includes(c)){t.signal=c==='cancel'?null:c;return t.signal?'Signalling '+c+'.':'Indicators off.'}
  if(c==='repair'&&!t.v){t.damage=0;return 'Dents repaired.'}
  if(['boot','wipers'].includes(c)&&!spec(t).cabin)return 'No '+c+' fitted.'
  if(['lights','wipers','boot'].includes(c)&&!(c==='boot'&&t.v)){
    t[c]=!t[c];return c+(t[c]?' on.':' off.')
  }
}
// The way for a whole vehicle. First with some air on both sides, for corners swing out, then through a tight gap.
// Where wheels cannot go at all it ends at the nearest place they reach.
function* route(s,n,t,m,goal,near,k,exactly){
  const water=m.kind==='boat',known=new Map(),bins=new Map(),size=4,bin=(i,j)=>i*4096+j
  trees.forEach((q,i)=>{if(!treeHidden(s,i)){const k=bin(Math.floor(q.x/size),Math.floor(q.z/size));if(!bins.has(k))bins.set(k,[]);bins.get(k).push(q)}})
  const trunk=(x,z,r)=>{
    for(let i=Math.floor((x-r)/size);i<=Math.floor((x+r)/size);i++)for(let j=Math.floor((z-r)/size);j<=Math.floor((z+r)/size);j++)
      for(const q of bins.get(bin(i,j))||[])if(Math.hypot(q.x-x,q.z-z)<r)return true
    return false
  }
  const free=(x,z)=>zone({x,z})==='out'&&!k.blocked(s,n,x,z,0,true)
  const inside=!water&&keepOut(m,t.x,t.z,.3)
  // A trunk is thinner than the gap between two checked points, so its distance is measured.
  const wide=(r,air)=>(x,z)=>{
    const key=r+','+air+','+Math.round(x*40)+','+Math.round(z*40),seen=known.get(key)
    if(seen!==undefined)return seen
    const ok=(air==null||inside||!keepOut(m,x,z,air))&&!trunk(x,z,r+.2)&&free(x,z)&&[r,r/2].every(d=>free(x+d,z)&&free(x-d,z)&&free(x,z+d)&&free(x,z-d))
    known.set(key,ok);return ok
  }
  const body=m.width/2,find=(room,to,by)=>straight(s,n,t,to,(x,z)=>dist({x,z},to)<by&&by>.2||dist({x,z},t)<m.length*.5||room(x,z))?{path:[to]}:plan(s,n,t,to,by,room,5200,free)
  if(water)return {way:find(wide(body,null),goal,near).path}
  // One search per step of the world. A search for a goal that wheels never reach is the long one.
  const ends=[]
  for(const room of [wide(body+.55,.3),wide(body,.05)]){
    const r=find(room,goal,near)
    if(r.path?.length)return {way:r.path}
    if(!exactly&&r.close&&dist(r.close,t)>.6)ends.push({room,x:r.close.x,z:r.close.z,short:dist(r.close,goal)})
    yield
  }
  // The roomy way counts when it ends almost as near as the tight one.
  if(ends[1]&&ends[0].short<=ends[1].short+2.5)ends.pop()
  const end=ends.at(-1)
  if(end){
    const way=find(end.room,end,.08).path
    if(way?.length)return {way,spot:{x:end.x,z:end.z,kind:'spot',name:goal.name,short:end.short}}
    yield
  }
  return {way:find(wide(body,null),goal,near).path,tight:true}
}
const searches=new WeakMap()
// How far the drive came, so that the next step starts from facts.
function goalLeft(s,n,t,a,whereIs){
  const g=a.to&&whereIs(s,n,a.to)
  return ' at '+t.x.toFixed(1)+', '+t.z.toFixed(1)+' m'+(g?', '+dist(t,g).toFixed(0)+' m before '+(g.kind==='spot'?'the goal':g.name):'')
}
export function navigate(s,n,t,a,end,k,whereIs){
  if(t.rider!==n)return end(false,'Only the driver can steer.')
  if(t.boarding)return end(false,'Someone is using the door.')
  const m=spec(t),c=a.command||'route',msg=controls(s,t,c)
  if(msg)return end(!msg.startsWith('No '),msg)
  a.limit=150;t.driven=s.time;t.on=true;t.careful=a.style==='careful'
  const stop=(text,ok=true)=>{
    t.goalSpeed=0;t.steer=0
    if(Math.abs(t.v)<.05)return end(ok,text)
  }
  const speed=Math.min(m.top,(a.kmh!=null?a.kmh/3.6:(a.style==='fast'?13:5)*(a.speed||1)))
  if(c==='stop'||c==='park'&&!a.to||!speed)return stop(c==='park'?'Parked.':'Stopped.')
  if(t.boot)return stop('Close the boot first.',false)
  // A short stretch the other way, to get free or to line up. Whoever drives a route does that without being told.
  if(a.back){
    const gone=Math.abs(t.turned-a.back.from),hit=t.warning&&s.time-a.back.at>.6
    const goal=a.back.untilClear
    if(gone<a.back.metres&&!hit&&s.time-a.back.at<9&&(!goal||insideTurn(t,m,goal,goal.near))){
      t.steer=a.back.steer;t.goalSpeed=a.back.dir*Math.min(1.4,speed);return
    }
    t.goalSpeed=0;t.steer=0
    if(Math.abs(t.v)>.05)return
    delete a.back;delete a.way;delete a.blocked
    return
  }
  const backOff=(metres,dir,steer,untilClear)=>{a.backs=(a.backs||0)+1;a.back={from:t.turned,at:s.time,metres,dir,steer,untilClear}}
  if(t.warning){
    a.blocked??=s.time;a.met=t.warning
    if(s.time-a.blocked>.45){
      const fixed=!s.people[t.warning]&&!(s.things||[]).some(q=>q!==t&&q.vehicle&&q.name===t.warning)
      const end=a.spot||a.to&&whereIs(s,n,a.to)
      if(fixed&&end&&['route','park'].includes(c)&&dist(t,end)<(end.near||0)+1)return stop('Drove to within '+dist(t,end).toFixed(1)+' m of '+end.name+', '+t.warning+' is in the way.')
      if(fixed&&!a.tight&&['route','park'].includes(c)&&m.kind!=='boat'&&(a.backs||0)<6){
        const goal=whereIs(s,n,a.to),q=a.way?.[0]||goal,dir=(a.dir||1)<0?1:-1
        const side=q?Math.sin(Math.atan2(q.x-t.x,t.z-q.z)-t.yaw):0
        return backOff(2.2+.6*(a.backs||0),dir,Math.sign(side)*dir*.8)
      }
      return stop('Stopped for '+t.warning+(a.backs?', also after backing up '+a.backs+' times':'')+(goalLeft(s,n,t,a,whereIs))+'.',false)
    }
  }
  else delete a.blocked
  if(c==='ring'||c==='circuit'||c==='outer'){
    const road=(s.roads||firstRoads).find(r=>c==='outer'?r.id===c:r.kind===c)
    if(!road)return stop('No '+c+' is laid.',false)
    const points=road.points,N=points.length-1,pace=Math.min(speed,c==='circuit'?3.1:14)
    a.length??=points.reduce((d,[x,z],i)=>i?d+Math.hypot(x-points[i-1][0],z-points[i-1][1]):0,0)
    a.limit=Math.max(a.limit,30+1.5*a.length/pace)
    const gap=i=>Math.hypot(t.x-points[i%N][0],t.z-points[i%N][1])
    if(a.startIndex==null){
      let i=0
      for(let j=1;j<N;j++)if(gap(j)<gap(i))i=j
      if(gap(i)>road.width)return stop('Reach the '+c+' before starting a lap.',false)
      a.startIndex=i;a.index=i
    }
    const endIndex=a.startIndex+N
    while(a.index<endIndex&&gap(a.index+1)<gap(a.index))a.index++
    if(a.index===endIndex&&gap(endIndex)<.8)return stop('Completed the '+c+' lap.')
    let i=a.index+1
    while(i<endIndex&&gap(i)<(c==='circuit'?Math.max(1.35,m.base):4.6))i++
    const [x,z]=points[i%N],angle=Math.atan2(x-t.x,t.z-z)-t.yaw
    const dy=Math.atan2(Math.sin(angle),Math.cos(angle))
    const lock=steeringLock(m),steer=Math.atan2(2*m.base*Math.sin(dy),Math.max(1,gap(i)))
    t.steer=Math.abs(dy)>Math.PI/2?Math.sign(dy):clamp(steer/lock,-1,1)
    t.goalSpeed=Math.min(pace,endIndex-a.index<6?Math.max(.7,Math.sqrt(6*gap(endIndex))):speed)
    if(gap(a.index)>road.width*1.5)return stop('Lost the marked course.',false)
    return
  }
  if(c==='turn'){
    const delta=(a.degrees||0)*Math.PI/180
    a.last??=t.yaw
    a.turned=(a.turned||0)+Math.atan2(Math.sin(t.yaw-a.last),Math.cos(t.yaw-a.last));a.last=t.yaw
    const left=Math.abs(delta)-Math.sign(delta)*a.turned
    if(left<.035)return stop('Turned '+Math.round(a.turned*180/Math.PI)+' degrees.')
    t.steer=Math.sign(delta);t.goalSpeed=Math.min(speed,3,Math.sqrt(left*15));return
  }
  if(!['route','park','follow'].includes(c))return stop('Cannot use '+c+' while moving.',false)
  const goal=a.spot||whereIs(s,n,a.to)
  if(!goal)return stop('Unknown destination.',false)
  const d=dist(t,goal),following=c==='follow',water=m.kind==='boat'
  if(!following)a.limit=a.routeLimit??=Math.max(a.limit,30+1.5*d/speed)
  const near=following?m.length*.5+2.2:Math.max(a.near||0,goal.near||0,goal.kind==='spot'?.08:m.length*.5+.55)
  if(following&&a.seconds&&a.t>=a.seconds)return stop('Finished following '+goal.name)
  const arrived=()=>{
    const to=whereIs(s,n,a.to)||goal,left=dist(t,to)
    if(goal.short)return 'Drove as near to '+goal.name+' as wheels get. '+left.toFixed(1)+' m are left on foot.'
    return d>near+.2?'Drove to within '+left.toFixed(1)+' m of '+goal.name:(c==='park'?'Parked at ':'Drove to ')+goal.name
  }
  if(d<=near+(goal.kind==='spot'?.09:.18)){
    if(following){t.goalSpeed=0;t.steer=0;return}
    return stop(arrived())
  }
  if(!a.way?.length||following&&s.time-a.planned>.55){
    a.planned=s.time
    if(!searches.has(a))searches.set(a,route(s,n,t,m,goal,near,k,following||a.spot))
    const found=searches.get(a).next()
    if(!found.done){t.goalSpeed=0;t.steer=0;return}
    searches.delete(a);Object.assign(a,found.value)
    if(!a.way?.length)return stop('No clear route to '+goal.name,false)
  }
  while(a.way.length>1&&dist(t,a.way[0])<Math.max(1.2,m.base*.8))a.way.shift()
  const q=a.way[0],diff=Math.atan2(q.x-t.x,t.z-q.z)-t.yaw
  let dy=Math.atan2(Math.sin(diff),Math.cos(diff))
  const reverse=Math.abs(dy)>2.45&&d<8
  if(reverse)dy=Math.atan2(Math.sin(diff+Math.PI),Math.cos(diff+Math.PI))
  a.dir=reverse?-1:1
  // Right beside the goal and still turning around it: that is as exact as this vehicle steers.
  if(!following&&d<near+.9){
    a.nearAt??=s.time
    if(s.time-a.nearAt>5)return stop(arrived())
  }
  // A goal inside the turning circle is never reached by circling around it.
  if(!water&&!reverse&&!following&&a.way.length===1&&insideTurn(t,m,q,near)){
    // How far the tightest turn would pass beside it.
    if((a.backs||0)>5)return stop('Drove to within '+d.toFixed(1)+' m of '+goal.name+', there is no room to line up closer.',d<3)
    return backOff(9,-1,-Math.sign(dy)*.8,{x:q.x,z:q.z,near})
  }
  t.steer=clamp(dy*2.6,-1,1)*(reverse?-1:1)
  const slow=Math.sqrt((water?2:7)*Math.max(.01,d-near))
  t.goalSpeed=Math.min(speed,slow,Math.abs(dy)>.45?2.8:Math.abs(dy)>.18?5:m.top)*(reverse?-1:1)
}
