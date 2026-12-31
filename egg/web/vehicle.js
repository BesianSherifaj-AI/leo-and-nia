import {arenaSpace} from './arenaSite.js'
import {recordHearing} from './mind-details.js'
import {land,ponds,trees,treeHidden,onArena,bigExtent} from './places.js'
import {partSpec} from './circuits.js'
import {solidAt} from './grid.js'
import {physics,stepPhysics} from './physics.js'
import {onRoad,firstRoads} from './roads.js'

// Centre on the ground, nose along local -Z. Wheelbase and dimensions are metres.
export const models={}
for(const [kind,name,length,width,height,base,radius,kg,kW,top,paint,hip] of [
  ['electric','Tide',3.92,1.79,1.53,2.54,.326,1420,105,18,'#146380',.51],
  ['offroad','Flint',4.38,1.92,1.89,2.72,.405,1910,135,16,'#8c925b',.77],
  ['pickup','Canyon',5,1.97,1.84,3.13,.39,2020,158,18,'#973e2b',.73],
  ['sports','Ember',4.32,1.93,1.31,2.63,.341,1290,240,26,'#d54023',.35],
  ['van','Loft',4.83,1.98,2.16,3,.36,2110,112,15,'#d9d5be',.81],
  ['kart','Comet',1.98,1.31,.86,1.3,.164,164,14,14,'#d49520',.25],
  ['bicycle','Wren',1.83,.62,1.15,1.09,.35,94,.4,7,'#368e86',.89],
  ['scooter','Pip',1.9,.67,1.29,1.31,.235,178,5,10,'#d76a44',.76],
  ['boat','Skipper',2.76,1.38,.96,1.75,.21,312,9,2.4,'#258381',.44],
  ['tractor','Barley',3.05,1.86,2.22,1.92,.6,2940,55,8,'#ba5423',1.03]
])models[kind]={kind,name,length,width,height,base,radius,kg,kW,top,paint,hip,
  two:['bicycle','scooter'].includes(kind),single:['bicycle','scooter','kart','tractor'].includes(kind),
  cabin:['electric','offroad','pickup','sports','van'].includes(kind)}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
export const spec=t=>t.chassis||models[t.vehicle]
export const steeringLock=m=>m.kind==='boat'?.92:m.two?.68:.585
export const relative=(t,x,z)=>({x:t.x+Math.cos(t.yaw)*x-Math.sin(t.yaw)*z,z:t.z+Math.sin(t.yaw)*x+Math.cos(t.yaw)*z})
export const seatX=(m,side)=>m.single?0:side*m.width*.226
export const seatZ=m=>m.kind==='van'?-.69:m.kind==='pickup'?-.28:m.kind==='tractor'?.46:m.kind==='kart'?.19:.085
export const wheelY=m=>m.hip+(m.two?.16:.36)
export const wheelZ=m=>seatZ(m)-(m.two?.51:.46)
export function chassis(parts,bodyKg=0){
  const m={...models.electric},wheels=[],motors=[]
  let kg=bodyKg+75
  for(const p of parts){
    const d=partSpec(p);kg+=d.kg
    if(p.kind==='motor')motors.push(d.ratings)
    if(p.kind==='wheel')wheels.push(d)
  }
  if(!motors.length||wheels.length<2||!Number.isFinite(kg)||kg<=0)throw Error('Fit a motor, wheels and a body with known mass.')
  const r=wheels[0].size[1]/2,torque=motors.reduce((n,p)=>n+p.maxNm,0)
  const top=Math.min(...motors.map(p=>p.radSec))*r
  return {...m,radius:r,kg,top:Math.min(top,30),kW:torque*top/r/1000,thrust:torque/r,grip:Math.min(...wheels.map(d=>d.ratings.grip))}
}
export function vehicleTool(s,who,o={}){
  if(o.kind==='custom'){
    const shelf=s.work?.shelf||{}
    const find=(ref,kind)=>Object.values(shelf).find(r=>r.kind===kind&&(r.ref===ref||r.name===ref))
    const solid=find(o.body,'solid'),built=s.things.find(t=>t.id===o.assembly&&t.parts?.some(p=>p.kind==='motor'))
    const assembly=find(o.assembly,'assembly')||built&&{data:{parts:built.parts}}
    if(!solid||!assembly){
      const names=kind=>[...new Set(Object.values(shelf).filter(r=>r.kind===kind).map(r=>r.name||r.ref))].slice(-6).join(', ')||'none'
      return {ok:false,text:'A custom car you can sit in needs two saved designs, a solid as body and an assembly with motor and wheels.'
        +(solid?'':' No saved solid “'+o.body+'”. Saved solids: '+names('solid')+'.')
        +(assembly?'':' No saved assembly “'+o.assembly+'”. Saved assemblies: '+names('assembly')+'.')
        +(built?' '+built.id+' itself is a small machine and needs no garage, its own wheels carry it on the floor.':'')}
    }
    if(!Number.isFinite(o.bodyKg)||o.bodyKg<.001||o.bodyKg>20000)return {ok:false,text:'Enter the body mass in kg.'}
    o={...o,body:solid.ref,parts:assembly.data.parts,kind:'electric',name:solid.name}
  }
  if(!Object.hasOwn(models,o.kind))return {ok:false,text:'Unknown vehicle.'}
  let m=models[o.kind]
  if(o.parts){
    try{m=chassis(o.parts,o.bodyKg)}catch(e){return {ok:false,text:e.message}}
    if(!o.body||!(s.work?.solids||s.work?.shelf)?.[o.body])return {ok:false,text:'Choose a saved solid for the body.'}
  }
  const {x,z,yaw=0}=o,boat=m.kind==='boat'
  if(![x,z,yaw].every(Number.isFinite)||Math.hypot(x,z)>land.edge-m.length/2)return {ok:false,text:'Choose a spot on the land.'}
  let serial=s.thingId||0
  while(s.things.some(t=>t.id==='t'+(serial+1)))serial++
  const id='t'+(serial+1)
  const t={id,by:who,vehicle:m.kind,name:o.parts?o.name||'Custom car':m.name+' '+m.kind,size:'ride',big:m.length,does:['drive','light'],done:1,
    // A valid rolling chassis also lets older readers preserve this thing.
    parts:[{name:'chassis',shape:'box',at:[5,1,5],size:[10*m.width/m.length,.4,9.4],tilt:[0,0,0],moves:'still',color:m.paint}],
    what:'ride as driver or passenger',x,y:0,z,yaw,v:0,steer:0,turned:0,on:false,speed:m.top,at:s.time||0}
  if(o.parts)Object.assign(t,{chassis:m,body:o.body,components:structuredClone(o.parts),assembly:o.assembly,bodyKg:o.bodyKg})
  if(onArena(s,x,z,bigExtent(t)))return {ok:false,text:arenaSpace(s,2*bigExtent(t))}
  const trailer=m.kind==='tractor'?trailerPose(t,t):null
  const why=obstacle(s,t,t,m)||vulnerable(s,t,m,0,1)||(trailer&&(obstacle(s,t,trailer,trailer)||vulnerable(s,t,trailer,0,1,trailer)))
  if(why||boat&&!ponds.some(p=>Math.hypot(x-p.x,z-p.z)<=p.r-m.length/2))return {ok:false,text:noRoom(s,t,m,why)}
  s.things.push(t);s.thingId=serial+1;s.thingRev=(s.thingRev||0)+1
  return {ok:true,id,text:'Placed '+t.name+' ('+id+').'}
}
// Say what is in the way, how much ground the vehicle covers and where such
// ground is free. Where it goes, or whether, stays the builder's choice.
function noRoom(s,t,m,why){
  const size=m.length.toFixed(1)+' by '+m.width.toFixed(1)+' m',at=v=>v.toFixed(1)
  if(m.kind==='boat'){
    const pond=ponds.filter(p=>p.r>m.length/2+.1).sort((a,b)=>Math.hypot(a.x-t.x,a.z-t.z)-Math.hypot(b.x-t.x,b.z-t.z))[0]
    return 'A boat needs water, '+size+'. '+(pond?'The nearest pond is centred at '+at(pond.x)+', '+at(pond.z)+' m.':'No pond is big enough.')
  }
  const text='No room at '+at(t.x)+', '+at(t.z)+' m, '+why+' is there. This vehicle covers '+size+'.'
  for(let r=1;r<60;r+=1.5)for(let i=0;i<16;i++){
    const a=i*Math.PI/8,q={x:Math.round((t.x+r*Math.sin(a))*2)/2,z:Math.round((t.z-r*Math.cos(a))*2)/2,yaw:t.yaw}
    if(onArena(s,q.x,q.z,bigExtent(t))||obstacle(s,t,q,m)||vulnerable(s,{...t,...q},m,0,1))continue
    const back=m.kind==='tractor'?trailerPose({...t,...q},q):null
    if(back&&obstacle(s,t,back,back))continue
    return text+' Free ground of that size: '+q.x+', '+q.z+' m.'
  }
  return text+' No free ground of that size within 60 m.'
}
export function startRoads(s){
  if(s.roads&&!s.seedCar)return
  delete s.seedCar
  s.roads??=structuredClone(firstRoads)
  vehicleTool(s,'You',{kind:'electric',x:0,z:30,yaw:Math.PI})
}
export function vehicleGear(t){
  const {x,y,z,yaw,v,steer,angle,on,rider,passenger,turned,brake,throttle,signal,lights,wipers,doors,boot,belts,roll,pitch,bounce,damage,horn,warning,trailer}=t
  return {x,y,z,yaw,v,steer,angle,on,rider,passenger,turned,brake,throttle,signal,lights,wipers,doors,boot,belts,roll,pitch,bounce,damage,horn,warning,trailer}
}
const sightings=new WeakMap()
export function vulnerable(s,t,m,ahead,dir,pose=t,h=0){
  const c=Math.cos(pose.yaw),u=Math.sin(pose.yaw),range=m.length/2+ahead+m.width/2+.1
  let seen
  if(h){
    seen=sightings.get(t)
    if(!seen){seen=new WeakMap();sightings.set(t,seen)}
  }
  function hit(p,name){
    if(!p||p.away||p.ride===t.id||p.hidden)return
    // On snow a crossing can begin well before the pedestrian reaches the lane.
    // Only the main scan records motion. Swept poses must see the same sample.
    let lateral=0
    if(seen){
      const last=seen.get(p)
      if(last){
        lateral=((p.x-last.x)*c+(p.z-last.z)*u)/h
        last.x=p.x;last.z=p.z
      }else seen.set(p,{x:p.x,z:p.z})
    }
    const x=p.x-pose.x,z=p.z-pose.z,r=Math.max(.36,p.radius||0)
    if(Math.abs(x)>range+r+2||Math.abs(z)>range+r+2)return
    const side=x*c+z*u,along=dir*(x*u-z*c)
    const crossing=side*lateral<0&&along>0?Math.min(2,Math.abs(lateral)*Math.min(1.5,along/Math.max(1,Math.abs(t.v)))):0
    if(along>=-m.length/2-r&&along<=m.length/2+r+ahead&&Math.abs(side)<m.width/2+r+(ahead>0?.34:.09)+crossing)return name
  }
  for(const n in s.people){const h=hit(s.people[n],n);if(h)return h}
  for(const n in s.animals){const p=s.animals[n];if(!p||typeof p!=='object'||!Number.isFinite(p.x)||!Number.isFinite(p.z))continue;const h=hit(p,p.name||'an animal');if(h)return h}
}
// Keep the original gadget steering and flight model. Ground rides still yield to living things.
export function legacySpeed(s,t){
  const want=t.on===false?0:t.goalSpeed||0
  if(!t.rider||t.lift>1.5||!t.does.includes('drive'))return want
  const dir=Math.sign(t.v||want||1),m={width:t.big*.72,length:t.big}
  const name=vulnerable(s,t,m,t.v*t.v/12+.24,dir)
  if(name&&name!==t.warning){
    const mind=s.minds?.[t.rider]
    if(mind)recordHearing(mind,{at:s.time,what:t.name+' braking for '+name+'.',from:{x:t.x,y:.8,z:t.z}},8)
  }
  t.warning=name||''
  if(name&&vulnerable(s,t,m,.12,dir))t.v=0
  return name?0:want
}
// Check the entire footprint even at parking speed.
// Ground where no wheels go. The route is planned with the same rule that stops the car.
export function keepOut(m,x,z,air=0){
  const l=m.length/2+air,w=m.width/2+air
  if(Math.hypot(x,z)+l>land.edge)return 'the boundary'
  if(Math.hypot(x,z)<land.shell+l||z>0&&z<11+l&&Math.abs(x)<1.8+w)return 'the Egg'
  if(ponds.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+l))return 'the pond'
  return ''
}
function obstacle(s,t,q,m){
  const water=m.kind==='boat',l=m.length/2,w=m.width/2
  if(water)return !ponds.some(p=>Math.hypot(q.x-p.x,q.z-p.z)<=p.r-l-.08)?'the bank':null
  const kept=keepOut(m,q.x,q.z)
  if(kept)return kept
  const c=Math.cos(q.yaw),u=Math.sin(q.yaw)
  for(const a of s.things||[])if(a!==t&&a.big){
    const dx=a.x-q.x,dz=a.z-q.z
    if(Math.abs(dx*c+dz*u)<w+(spec(a)?.width||a.big)*.5&&Math.abs(-dx*u+dz*c)<l+a.big*.5)return a.name
  }
  const ph=physics(s),b=ph?.get('car:'+t.id)
  if(b&&m.kind){
    const shape=b.collider(0).shape
    const hit=ph.world.intersectionWithShape({x:q.x,y:(m.height+.06)/2,z:q.z},rotation(q.yaw),shape,ph.R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,b,
      collider=>!collider.parent()?.userData?.id?.startsWith('#person:'))
    if(hit)return hit.parent()?.userData?.id?.replace(/^#(cell|tree|lot).*/, '$1')||'an obstacle'
    return null
  }
  for(let i=0;i<trees.length;i++){
    const p=trees[i],dx=p.x-q.x,dz=p.z-q.z
    if(Math.abs(dx)<l+1&&Math.abs(dx*c+dz*u)<w+.22&&Math.abs(-dx*u+dz*c)<l+.22&&!treeHidden(s,i))return 'a tree'
  }
  if(s.grid&&s.world)for(let x=-w;x<w+.2;x+=.35)for(let z=-l;z<l+.2;z+=.35)
    if(solidAt(s,q.x+x*c-z*u,.32,q.z+x*u+z*c))return 'blocks'
}
function trailerPose(t,at){
  const hitch=relative(at,0,1.48),yaw=t.trailer??at.yaw
  return {...relative({...hitch,yaw},0,2.17),yaw,width:2,length:2.55}
}
const rotation=a=>({x:0,y:-Math.sin(a/2),z:0,w:Math.cos(a/2)})
export function driveStep(s,t,h){
  if(!(h>0))return
  const m=spec(t),v=t.v,dir=Math.sign(v||t.goalSpeed||1),water=m.kind==='boat'
  const grip=(m.grip??(onRoad(s,t.x,t.z)?.96:.7))*(s.sky?.weather==='rain'?.73:s.sky?.weather==='snow'?.45:1)
  const brake=water?2.1:Math.min(8.8,grip*9.81),decel=Math.max(.1,brake)
  let want=!t.driveOff&&t.rider&&s.time-(t.driven??-1)<.25&&!t.boarding?clamp(t.goalSpeed||0,-Math.min(4,m.top),m.top):0
  const look=v*v/(2*decel)+Math.abs(v)*h+.68
  let avoid=vulnerable(s,t,m,look,dir,t,h)
  // Sweep the braking arc too. A pedestrian at a bend can be outside the straight corridor.
  const curve=clamp(Math.tan(t.angle||0)/m.base,-grip*9.81/Math.max(1,v*v),grip*9.81/Math.max(1,v*v))
  if(!avoid&&Math.abs(curve)*look>.024){
    for(let d=0;d<look&&!avoid;d+=.55){
      const yaw=t.yaw+dir*Math.min(d+.55,look)*curve
      avoid=vulnerable(s,t,m,.24,dir,{yaw,x:t.x+(Math.cos(t.yaw)-Math.cos(yaw))/curve,z:t.z+(Math.sin(t.yaw)-Math.sin(yaw))/curve})
    }
  }
  // Leave room for both cars to brake, including an approaching driver's stopping distance.
  for(const a of s.things||[])if(a!==t&&a.vehicle){
    const dx=a.x-t.x,dz=a.z-t.z,cos=Math.cos(t.yaw),sin=Math.sin(t.yaw),other=spec(a)
    const longitudinal=dir*(dx*sin-dz*cos)
    if(longitudinal<=0||Math.abs(dx*cos+dz*sin)>(m.width+other.width)*.5+.12)continue
    const approaching=Math.max(0,-dir*a.v*Math.cos(t.yaw-a.yaw))
    if(longitudinal<(m.length+other.length)*.5+look+.32+approaching**2/(2*decel))avoid??=a.name
  }
  if(avoid)want=0
  const slowing=v*want<0||Math.abs(want)<Math.abs(v)
  const power=m.kW*1000/(Math.max(2,Math.abs(v))*m.kg)
  const thrust=m.thrust!=null?Math.max(0,m.thrust*(1-Math.abs(v)/m.top)/m.kg):Math.min(power,m.kind==='sports'?7:4.6)
  const acc=slowing?decel:Math.min(thrust,9.81*grip,t.careful?2.5:Infinity)
  t.v=v+clamp(want-v,-acc*h,acc*h)
  t.brake=slowing;t.throttle=!slowing&&Math.abs(want)>.01
  // At speed only a small fraction of the rack can be used before the tyres slide.
  // Slew across that fraction in the same time as a low-speed parking turn.
  const lock=steeringLock(m)
  const usable=Math.min(lock,Math.atan2(m.base*grip*9.81,t.v*t.v))
  const turn=clamp((t.steer||0)*lock,-usable,usable),step=1.9*h*usable/lock
  t.angle=(t.angle||0)+clamp(turn-(t.angle||0),-step,step)
  const yawRate=clamp(t.v*Math.tan(t.angle)/m.base,-9.81*grip/Math.max(.4,Math.abs(t.v)),9.81*grip/Math.max(.4,Math.abs(t.v)))
  const yaw=wrap(t.yaw+yawRate*h),mid=t.yaw+yawRate*h*.5
  const next={x:t.x+Math.sin(mid)*t.v*h,z:t.z-Math.cos(mid)*t.v*h,yaw}
  const trailer=m.kind==='tractor'?trailerPose(t,next):null
  const danger=vulnerable(s,t,m,0,dir,next)||(trailer&&vulnerable(s,t,trailer,dir<0?look:0,dir,trailer))
  const wall=!danger&&Math.abs(t.v)>.0001&&(obstacle(s,t,next,m)||trailer&&obstacle(s,t,trailer,trailer))
  if(danger||wall){
    if(wall){t.v0=t.v;t.bumped=s.time;t.damage=Math.min(1,(t.damage||0)+Math.max(0,Math.abs(t.v)-1.6)*.06)}
    t.v=0;t.brake=true;avoid=danger||wall
  }else{Object.assign(t,next);t.turned+=t.v*h}
  if(avoid&&avoid!==t.warning){
    const what=t.name+' braking for '+avoid+'.'
    for(const n of [t.rider,t.passenger,avoid]){
      const mind=s.minds?.[n]
      if(mind)recordHearing(mind,{what,at:s.time,from:{x:t.x,y:.8,z:t.z}},8)
    }
  }
  t.warning=avoid||''
  const roll=clamp(yawRate*t.v*(m.two?-.062:.009),-.35,.35)
  t.roll=(t.roll||0)+(roll-(t.roll||0))*h*8
  const pitch=clamp((t.v-v)/h*.006,-.055,.045)
  t.pitch=(t.pitch||0)+(pitch-(t.pitch||0))*h*8
  const bump=water?.022*Math.sin(s.time*2+t.x):.009*Math.sin(t.turned*2.3)*Math.min(1,Math.abs(t.v)*.3)*(grip>.8?.21:1)
  t.spring=(t.spring||0)+h*(175*(bump-(t.bounce||0))-15*(t.spring||0))
  t.bounce=(t.bounce||0)+t.spring*h
  if(m.kind==='tractor')t.trailer=wrap((t.trailer??t.yaw)+t.v*h*Math.sin(t.yaw-(t.trailer??t.yaw))/2.4)
}
const connected=new WeakMap(),remainder=new WeakMap()
export function vehicleTick(s,dt,k){
  const ph=physics(s)
  function tick(h){
    const ids=new Set()
    for(const t of s.things||[])if(t.vehicle){
      const m=spec(t),id='car:'+t.id
      ids.add(id)
      const y=(m.height+.06)/2
      const b=ph?.get(id)||ph?.body(id,{type:'kinematic',x:t.x,y,z:t.z,rotation:rotation(t.yaw),size:[m.width,m.height-.06,m.length]})
      if(t.boarding&&!['ride','off'].includes(s.people[t.boarding]?.action?.op)){
        t.boarding=null;t.doors={}
      }
      if(t.rider&&s.people[t.rider]?.ride!==t.id)t.rider=null
      if(t.passenger&&s.people[t.passenger]?.ride!==t.id)t.passenger=null
      if(t.rider||t.v||Math.abs(t.bounce)>.00001||t.angle)driveStep(s,t,h)
      if(b&&(b.userData.x!==t.x||b.userData.z!==t.z||b.userData.yaw!==t.yaw)){
        const q=b.userData
        q.x=t.x;q.y=y;q.z=t.z;q.yaw=t.yaw
        b.setNextKinematicTranslation(q)
        b.setNextKinematicRotation(rotation(t.yaw))
      }
      for(const n of [t.rider,t.passenger])if(n&&n!==t.boarding)seatPose(t,s.people[n],n===t.passenger?1:-1,k)
    }
    if(ph){for(const id of connected.get(ph).ids)if(!ids.has(id))ph.remove(id);connected.get(ph).ids=ids}
  }
  if(!ph){
    let time=(remainder.get(s)||0)+dt
    while(time>=1/60-1e-9){tick(1/60);time-=1/60}
    remainder.set(s,time);return
  }
  if(!connected.has(ph))connected.set(ph,{ids:new Set(),off:ph.before(tick)})
  stepPhysics(s,dt)
}
const seatY=(t,x,z)=>t.y+(t.bounce||0)+x*(t.roll||0)-z*(t.pitch||0)
export function seatHands(t,side,out,m=spec(t),x=seatX(m,side),z=seatZ(m),y=seatY(t,x,z)){
  const a=(t.angle||0)*1.55,driver=side<0,r=m.two?.25:.169
  for(const sign of [-1,1]){
    const xx=driver?sign*r*Math.cos(a):sign*.145,yy=driver?wheelY(m)-sign*r*Math.sin(a):m.hip+.11
    out[sign>0?'hand':'left']={...relative(t,x+xx,driver?wheelZ(m):z-.25),y:y+yy}
  }
}
export function seatPose(t,p,side,k){
  const m=spec(t),x=seatX(m,side),z=seatZ(m),y=seatY(t,x,z)
  Object.assign(p,relative(t,x,z),{yaw:t.yaw,y:y+m.hip-.91+.45,crouch:.45,vy:0,walk:0})
  k.rest(p)
  seatHands(t,side,p,m,x,z,y)
  p.pedals={y:y+(m.two?.2:m.kind==='kart'?.065:.195),reach:m.two?.18:.50,press:t.throttle?.036:0,cycle:m.kind==='bicycle'?t.turned/.95:null}
}
export function blocksWalker(t,x,z,p){
  if(!t.vehicle)return Math.hypot(t.x-x,t.z-z)<t.big*.42+.2&&Math.hypot(t.x-p.x,t.z-p.z)>=t.big*.42+.2
  const m=spec(t),c=Math.cos(t.yaw),u=Math.sin(t.yaw)
  const inside=(x,z)=>Math.abs((x-t.x)*c+(z-t.z)*u)<m.width/2+.22&&Math.abs((z-t.z)*c-(x-t.x)*u)<m.length/2+.22
  return inside(x,z)&&!inside(p.x,p.z)
}
