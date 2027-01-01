import {ponds} from './places.js'
import {flow} from './fluid.js'
import {motors,transmissions} from './machineKit.js'
import {airTemperature} from './clock.js'
import {zone} from './nav.js'
import {sampleTankWeather} from './world/tank-live.js'
const clamp=(x,max=1)=>Math.max(0,Math.min(max,x))
const warn=(c,id,port,code,text)=>c.faults.push({part:id,port,code,text:id+' '+text})
const position=(c,id)=>c.d.pose?.[id]||c.s.items?.[c.t.id]||c.t
function ambientTemperature(s,at){
  if(Number.isFinite(s.sky?.celsius))return s.sky.celsius
  if(zone(at)==='in')return 21.5
  if(!Number.isFinite(s.sky?.hour))return 20
  const temp=airTemperature(s)
  return Number.isFinite(temp)?temp:20
}
function temperaturePosition(c,p){
  const pose=c.d.pose?.[p.id]
  if(pose)return pose
  const origin=position(c,p.id),[x,,z]=p.at,yaw=c.t.yaw||0
  const cos=Math.cos(yaw),sin=Math.sin(yaw)
  return {x:origin.x+x*cos-z*sin,z:origin.z+x*sin+z*cos}
}
export const wet=(x,y,z)=>y<.06&&ponds.some(p=>Math.hypot(x-p.x,z-p.z)<p.r)
function sunlight(s){
  const hour=s.sky?.hour??12
  return clamp(Math.sin((hour-6)*Math.PI/12))*(['rain','snow','storm'].includes(s.sky?.weather)?.32:1)
}
export function layout(box){
  const shafts=new Map(),byId=new Map(),paths=[],fuses=[],centroid=[0,0,0]
  let kg=0
  for(const p of box.parts){
    byId.set(p.id,p)
    const m=box.specs.get(p.id).kg
    kg+=m
    for(let i=0;i<3;i++)centroid[i]+=m*p.at[i]
    if(p.kind==='fuse')fuses.push(p)
  }
  for(const p of box.parts){
    const ports=box.specs.get(p.id).ports
    for(const key of ['shaft','through','a','b','rod']){
      if(!ports[key]||!['shaft','rod'].includes(ports[key].type))continue
      const dest=box.connected.get(p.id+'.'+key)?.[0]
      if(dest)shafts.set(p.id+'.'+key,byId.get(dest.split('.')[0]))
    }
  }
  for(const p of box.parts)if(motors.has(p.kind)||['windWheel','waterWheel'].includes(p.kind)){
    const seen=new Set([p])
    // Follow each physical end once. A through hub carries its load and passes rotation on.
    const branches=[]
    for(const end of ['shaft','through']){
      const line=[]
      let q=shafts.get(p.id+'.'+end)
      while(q&&!seen.has(q)){
        line.push(q);seen.add(q)
        const keys=shafts.has(q.id+'.through')||shafts.has(q.id+'.shaft')?['shaft','through']:['a','b']
        const left=shafts.get(q.id+'.'+keys[0])
        q=seen.has(left)?shafts.get(q.id+'.'+keys[1]):left
      }
      if(line.length)branches.push(line)
    }
    const loads=branches.flat().filter(q=>q.kind!=='axle'&&!transmissions.has(q.kind)).length
    for(const line of branches)paths.push({p,chain:line,loads:Math.max(1,loads)})
  }
  return {shafts,paths,fuses,byId,kg,centreM:centroid.map(v=>kg?v/kg:0)}
}
export function generate(c,p){
  const {id,kind}=p,q=c.signals[id],r=c.specs.get(id).ratings
  if(kind==='solar'){
    const normal=c.d.pose?.[id],tilt=normal?1-2*(normal.qx**2+normal.qz**2):Math.cos(p.rot[0]*Math.PI/180)*Math.cos(p.rot[2]*Math.PI/180)
    q.watts=1000*clamp(c.sensors[id]?.light??sunlight(c.s))*p.size[0]*p.size[2]*r.efficiency*clamp(tilt)
  }else q.watts=(c.d.signals[id]?.shaftW??0)*r.efficiency
  return Math.min(r.A,q.watts/6)
}
function transmit(c,{p,chain,loads}){
  const base=c.signals[p.id],r=c.specs.get(p.id).ratings
  let speed=0,torque=0
  if(p.kind==='windWheel'){
    const wind=c.sensors[p.id]?.windMps??c.s.sky?.windMps??(c.s.sky?.weather==='storm'?9:3)
    base.windMps=wind;speed=wind*4/p.size[1]
    const watts=.5*1.225*Math.PI*(p.size[1]/2)**2*Math.abs(wind)**3*r.efficiency
    torque=watts/Math.max(.1,Math.abs(speed))
  }else if(p.kind==='waterWheel'){
    speed=Math.sqrt(base.watts||0)*16;torque=(base.watts||0)/Math.max(.1,speed)
  }else{
    const drive=c.drives[p.id]
    speed=drive?.radSec??0;torque=drive?.maxNm??0
    // Input power bounds shaft work even with a very aggressive gear ratio.
    torque=Math.min(torque,(base.plus||0)*(base.amps||0)*.84/Math.max(.01,Math.abs(speed)))
  }
  if(!motors.has(p.kind)||!c.sensors[p.id]?.radSec&&chain.at(-1).kind!=='wheel'&&chain.at(-1).kind!=='tyre'){
    base.radSec=speed;base.torqueNm=torque
  }
  for(const node of chain){
    const {kind,id}=node,q=c.signals[id],r=c.specs.get(id).ratings
    const transfer=transmissions.has(kind)&&!c.shafts.has(id+'.shaft')&&!c.shafts.has(id+'.through')
    if(transfer){
      speed*=(kind==='gear'?-1:1)/r.ratio
      torque*=r.ratio*r.efficiency
      c.drives[id]={radSec:speed,maxNm:torque}
    }
    q.radSec=c.sensors[id]?.radSec??speed
    q.torqueNm=transfer||kind==='axle'?torque:torque/loads
    q.shaftW=Math.abs(q.radSec)*q.torqueNm
    if(kind==='rotor'||kind==='propeller'){
      const at=position(c,id),submerged=wet(at.x,at.y,at.z)||c.sensors[id]?.wet
      const rho=submerged?998:1.225,d=node.size[1],rev=Math.abs(speed)/(2*Math.PI)
      // Static thrust and ideal actuator disc power both cap the result.
      const n=Math.min(.115*rho*rev*rev*d**4,Math.cbrt(2*rho*Math.PI*(d/2)**2*q.shaftW**2))
      q.thrustN=Math.sign(speed)*r.pitch*n
      const pose=c.d.pose?.[id],a=node.rot.map(v=>v*Math.PI/180)
      const y=pose?2*(pose.qx*pose.qy+pose.qz*pose.qw):Math.cos(a[0])*Math.sin(a[2])+Math.sin(a[0])*Math.sin(a[1])*Math.cos(a[2])
      q.liftN=q.thrustN*y
      if(q.liftN<-.00001)warn(c,id,'shaft','down', 'turns but thrust points down. Reverse pitch or rotate the shaft.')
    }
    if(kind==='winch'){
      const hook=c.shafts.get(id+'.rod'),mass=r.loadKg+(hook?c.specs.get(hook.id).kg+(hook.params?.loadKg||0):0)
      q.forceN=q.torqueNm/r.radiusM
      const old=c.d.signals[id]?.ropeM??r.strokeM
      const stalled=speed>0&&q.forceN<mass*9.81
      if(stalled)warn(c,id,'rod','overload','cannot lift '+mass.toFixed(3)+' kg at '+q.forceN.toFixed(2)+' N.')
      q.ropeM=clamp(old-(stalled?0:speed)*r.radiusM*.1,r.strokeM);q.extensionM=q.ropeM
    }
    if(r.cutNm){
      const force=c.sensors[id]?.contactN??0
      q.cutMps=force>0&&q.torqueNm>=r.cutNm?Math.min(.05,Math.abs(speed)*.0006):0
      q.depthM=(c.d.signals[id]?.depthM||0)+q.cutMps*.1
    }
  }
}
function optical(c,p,r){
  const at=position(c,p.id),near=c.sensors[p.id]
  let distanceM=r.rangeM,colour=0,subject=''
  const a=at.qw!=null?Math.atan2(2*(at.qx*at.qz+at.qy*at.qw),1-2*(at.qx**2+at.qy**2)):p.rot[1]*Math.PI/180-(c.t.yaw||0)
  const mask=Array(64).fill('0')
  for(const [id,obj] of Object.entries(c.s.items||{})){
    if(obj.hidden||id===c.t.id)continue
    const x=obj.x-at.x,z=obj.z-at.z,d=Math.hypot(x,z)
    const forward=-x*Math.sin(a)-z*Math.cos(a)
    if(!d||d>r.rangeM||forward<d*.9)continue
    if(p.kind==='camera'){
      const side=x*Math.cos(a)-z*Math.sin(a)
      const i=Math.floor(4-8*side/forward),j=Math.floor(4-8*((obj.y||0)-(at.y||0))/forward)
      const radius=Math.min(3,Math.round(.7/forward))
      for(let u=Math.max(0,i-radius);u<=Math.min(7,i+radius);u++)
        for(let v=Math.max(0,j-radius);v<=Math.min(7,j+radius);v++)mask[v*8+u]='1'
    }
    if(d>=distanceM)continue
    const hex=String(obj.color??obj.colour??'').replace(/^#/,'')
    colour=/^[a-f\d]{6}$/i.test(hex)?parseInt(hex,16):0
    subject=id;distanceM=d
  }
  return {distanceM:near?.distanceM??distanceM,colour:near?.colour??colour,subject,...(p.kind==='camera'?{bits:mask.join('')}:{})}
}
export function instruments(c){
  const {s,d,signals}=c
  flow(c)
  sampleTankWeather(c)
  for(const path of c.paths)transmit(c,path)
  let thermal=0,kg=c.kg,moment
  for(const p of c.parts)if(p.kind==='tank'||p.kind==='hook'){
    const extra=p.kind==='tank'?signals[p.id].litres:c.specs.get(p.id).ratings.loadKg
    if(!extra)continue
    moment??=c.centreM.map(v=>v*kg)
    for(let i=0;i<3;i++)moment[i]+=p.at[i]*extra
    kg+=extra
  }
  if(moment){d.massKg=kg;d.centreM=moment.map(x=>x/kg)}
  for(const p of c.parts){
    const {id,kind}=p,q=signals[id],old=d.signals[id]||{},r=c.specs.get(id).ratings,sensor=c.sensors[id]||{}
    const at=position(c,id),u=q.powered?clamp(q.in??1)*q.plus/6:0
    if(kind==='lead'||kind==='plug'||kind==='breadboard'){
      q.powered=true;q.out=q.in??0;q.out2=q.in2??0
    }
    if(kind==='tank')q.massKg=q.litres
    if(sensor.travelM!=null)Object.assign(q,{travelM:sensor.travelM,reactionN:sensor.reactionN,speedMps:sensor.speedMps})
    if(kind==='antenna')q.gain=c.connected.has(id+'.mount')?r.gain:1
    if(kind==='hook')q.massKg=r.loadKg
    if(kind==='heater'||kind==='cooler'){
      q.watts=r.watts*u*(kind==='heater'?1:-1);thermal+=q.watts
    }
    if(kind==='electricPiston'||kind==='arm'||kind==='gripper'){
      const target=r.strokeM*u,prev=old.extensionM??0
      q.forceN=q.powered?r.forceN*q.plus/6:0
      q.extensionM=prev+Math.max(-.012,Math.min(.012,target-prev))
    }
    if(kind==='fan'){
      q.radSec=r.radSec*u;q.thrustN=.115*1.225*(q.radSec/(2*Math.PI))**2*p.size[1]**4
    }
    if(kind==='conveyor')q.mps=q.powered?r.mps*(q.in??1)*q.plus/6:0
    if(kind==='magnet')q.forceN=r.forceN*u
    if(['propeller','rotor','fan','gear','saw','drill','waterWheel','windWheel','pulley'].includes(kind))
      q.phase=((old.phase||0)+.1*(q.radSec||0))%(2*Math.PI)
    if(!q.powered)continue
    switch(kind){
      case 'voltmeter':q.out=q.plus;break
      case 'dimmer':q.out=clamp(q.out);break
      case 'switch':q.out=Number(q.out>.5);break
      case 'relay':q.out=q.in>.5?q.in2??1:0;break
      case 'clock':q.seconds=(old.seconds||0)+.1;q.out=Number(q.seconds%r.period<r.period/2);break
      case 'counter':case 'memory':{
        const saved=d.registers??={}
        if(kind==='counter')saved[id]=q.in2>0?0:(saved[id]??0)+Number(q.in>0&&!(old.in>0))
        else if(q.in2>0)saved[id]=q.in??0
        q.out=saved[id]??0;break
      }
      case 'gps':q.x=q.out=at.x??0;q.y=at.y??0;q.z=q.out2=at.z??0;break
      case 'light':q.out=clamp(sensor.light??sunlight(s));break
      case 'touch':q.out=Number((sensor.contactN??sensor.touch??0)>0);break
      case 'weight':q.out=(sensor.contactN??0)/9.81;break
      case 'water':q.out=Math.max(q.out||0,Number(wet(at.x,at.y,at.z)));break
      case 'temperature':q.out=sensor.celsius??d.celsius??ambientTemperature(s,temperaturePosition(c,p));break
      case 'movement':case 'camera':case 'colour':{
        Object.assign(q,optical(c,p,r))
        q.out=kind==='movement'?Number(old.distanceM!=null&&Math.abs(q.distanceM-old.distanceM)>.01):kind==='colour'?q.colour:q.distanceM
        q.out2=q.colour;q.text=q.bits??q.subject;break
      }
      case 'microphone':{
        let level=0
        for(const src of s.grid?.shots||[])if(Math.abs((src.at??s.time)-s.time)<.2)
          level=Math.max(level,clamp(1-Math.hypot(src.x-at.x,src.z-at.z)/r.rangeM))
        q.out=sensor.level??level;break
      }
      case 'hopper':{
        const feed=d.grams??={}
        const grams=feed[id]??r.grams
        // What it can give. The stock falls below, by what a head takes.
        q.gramsSec=Math.min(grams*10,.5*u);q.grams=feed[id]=grams
        break
      }
    }
  }
  if(thermal||d.celsius!=null){
    // The assembly has one shared thermal mass at its current world position.
    const env=ambientTemperature(s,s.items?.[c.t.id]||c.t)
    d.celsius=env+((d.celsius??env)-env)*.997+.1*thermal/Math.max(2,kg*80)
  }
  for(const p of c.parts)if(p.kind==='printerHead'){
    const q=signals[p.id],feed=c.parts.find(h=>h.kind==='hopper'&&signals[h.id].gramsSec>0)
    q.gramsSec=q.powered&&feed?Math.min(signals[feed.id].gramsSec,c.specs.get(p.id).ratings.gramsSec*clamp(q.in??1)):0
    if(feed){
      const h=signals[feed.id]
      h.gramsSec-=q.gramsSec
      h.grams=d.grams[feed.id]=Math.max(0,h.grams-.1*q.gramsSec)
    }
    q.printedG=(d.signals[p.id]?.printedG??0)+.1*q.gramsSec
    if(!feed&&q.powered)warn(c,p.id,'in','feed','needs a dispensing hopper.')
  }
}
