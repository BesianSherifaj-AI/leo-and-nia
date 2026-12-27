import {relative,spec,seatX,seatZ,seatPose,vehicleTool} from './vehicle.js'
import {roadTool,firstRoads} from './roads.js'
import {ponds} from './places.js'
import {plan,straight,zone} from './nav.js'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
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
export function board(s,n,p,a,t,dt,end,k,walk){
  const exit=a.op==='off',m=spec(t),slot=exit?(t.rider===n?'rider':'passenger'):a.passenger?'passenger':'rider'
  const side=slot==='rider'?-1:1,fail=why=>end(false,why)
  a.limit=100
  if(side>0&&m.single)return fail('There is only one seat.')
  if(t[slot]&&t[slot]!==n)return fail(t[slot]+' already has that seat.')
  if(t.boarding&&t.boarding!==n)return fail(t.boarding+' is at the door.')
  if(!exit&&(p.held||p.heldLeft))return fail('Free both hands to board.')
  if(Math.abs(t.v)>.05)return fail('Stop before using the door.')
  const at=curb(t,side)
  if(!a.begin){
    if(t.vehicle==='boat'&&dist(at,t)>2.34)return fail('Bring the boat alongside the bank first.')
    if(!exit){
      const arrived=walk(s,n,p,a,at,.21,dt,k)
      if(!arrived)return arrived===false?fail('Cannot reach the door.'):undefined
    }else if(k.blocked(s,n,at.x,at.z,0))return fail('The exit is blocked.')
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
  k.rest(p)
  const hand=side<0?'hand':'left'
  if(m.cabin&&b<1)p[hand]={...relative(t,side*(m.width*.5+.51*t.doors[side]),seatZ(m)+.37),y:m.hip+.29}
  if(b===1)seatPose(t,p,side,k)
  if(elapsed<duration)return
  t.boarding=null
  if(exit){t[slot]=null;p.ride=null;delete p.pedals;p.crouch=0;p.y=0;k.rest(p)}
  return end(true,exit?'Stepped out of '+t.name:'In the '+slot+' seat of '+t.name+(t.belts[side]?', belt fastened.':'.'))
}
export function controls(s,t,c){
  if(c==='honk'){
    t.horn=s.time
    for(const [n,m] of Object.entries(s.minds||{}))if(dist(s.people[n],t)<23){
      m.heard.push({at:s.time,what:t.name+' horn',from:{x:t.x,y:1,z:t.z}});m.heard=m.heard.slice(-8)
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
  if(t.warning){a.blocked??=s.time;if(s.time-a.blocked>.45)return stop('Stopped for '+t.warning+'.',false)}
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
    const [x,z]=points[i%N],dy=Math.atan2(x-t.x,t.z-z)-t.yaw
    const steer=Math.atan2(2*m.base*Math.sin(dy),Math.max(1,gap(i)))
    t.steer=clamp(steer/.585,-1,1)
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
  const goal=whereIs(s,n,a.to)
  if(!goal)return stop('Unknown destination.',false)
  const d=dist(t,goal),following=c==='follow',water=m.kind==='boat'
  if(!following)a.limit=a.routeLimit??=Math.max(a.limit,30+1.5*d/speed)
  const near=following?m.length*.5+2.2:Math.max(a.near||0,goal.near||0,goal.kind==='spot'?.08:m.length*.5+.55)
  if(following&&a.seconds&&a.t>=a.seconds)return stop('Finished following '+goal.name)
  if(d<=near+(goal.kind==='spot'?.09:.18)){
    if(following){t.goalSpeed=0;t.steer=0;return}
    return stop((c==='park'?'Parked at ':'Drove to ')+goal.name)
  }
  if(!a.way?.length||following&&s.time-a.planned>.55){
    const free=(x,z)=>zone({x,z})==='out'&&!k.blocked(s,n,x,z,0,true)
    const room=(x,z)=>free(x,z)&&free(x+m.width/2,z)&&free(x-m.width/2,z)&&free(x,z+m.width/2)&&free(x,z-m.width/2)
    a.planned=s.time
    a.way=water||straight(s,n,t,goal,(x,z)=>dist({x,z},goal)<near||room(x,z))?[goal]:plan(s,n,t,goal,near,room,5200,free).path
    if(!a.way?.length)return stop('No clear route to '+goal.name,false)
  }
  while(a.way.length>1&&dist(t,a.way[0])<Math.max(1.2,m.base*.8))a.way.shift()
  const q=a.way[0],diff=Math.atan2(q.x-t.x,t.z-q.z)-t.yaw
  let dy=Math.atan2(Math.sin(diff),Math.cos(diff))
  const reverse=Math.abs(dy)>2.45&&d<8
  if(reverse)dy=Math.atan2(Math.sin(diff+Math.PI),Math.cos(diff+Math.PI))
  t.steer=clamp(dy*2.6,-1,1)*(reverse?-1:1)
  const slow=Math.sqrt((water?2:7)*Math.max(.01,d-near))
  t.goalSpeed=Math.min(speed,slow,Math.abs(dy)>.45?2.8:Math.abs(dy)>.18?5:m.top)*(reverse?-1:1)
}
