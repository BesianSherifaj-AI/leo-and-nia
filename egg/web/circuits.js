// Electrical state lives with the built device. Draft checks never draw power or run programs.
import {commitEnergy} from './world/energy-live.js'
import {layout,generate,instruments} from './machinePlant.js'
import {broadcasts,receive} from './radio.js'
import {hubs,modules,motors,lights,displays,sources,controls,sticks,settings} from './machineKit.js'
import {compile,createRun} from './code.js'
import {activeDesk,deskLabel,deskSolid,nearbyPC,seatPC} from './deskstations.js'
import {sound} from './grid.js'
import {lookup as finishInfo} from './material-data.js'

const dimensions={hand:.34,table:.62,big:1.5,ride:2.4}
const xyz=[0,1,2],zero=[0,0,0],X=[1,0,0],Y=[0,1,0],Z=[0,0,1]
const mul=(a,b)=>a.map((v,i)=>v*b[i]),scale=(a,x)=>a.map(v=>v*x),sum=(a,b)=>a.map((v,i)=>v+b[i])
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const digits=x=>Number(x.toFixed(4)),label=(part,port)=>part+(port?'.'+port:'')
const bad=(part,port,code,text)=>{throw Object.assign(Error((part?label(part,port)+' ':'')+text),{part,port,code})}
const fault=(part,port,code,text)=>({part,port,code,text})
const validId=id=>typeof id==='string'&&/^[A-Za-z][\w-]{0,23}$/.test(id)&&!(id in Object.prototype)
const triple=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const pin=(type,dir,at,axis,limits={})=>({type,dir,at,axis,limits})
const shaft=(x,dir='both')=>pin('shaft',dir,[x,0,0],x<0?[-1,0,0]:X,{fitM:.003})
const signal=(dir,x,z=-.5)=>pin('signal',dir,[x,.18,z],scale(Z,Math.sign(z)),{min:-1,max:1})
const usb=(dir,x)=>pin('usb',dir,[x,0,0],scale(X,Math.sign(x)))
const inputs={in:signal('in',-.27),in2:signal('in',.27)}
const outputs={out:signal('out',-.27,.5),out2:signal('out',.27,.5)}
const load={in:signal('in',0)}
const source={out:signal('out',0,.5)}

// Catalogue ports are in metres for the medium part. Mass follows volume, current capacity
// follows cross-section. Signal and power pins can be wired, shaft ends must actually meet.
function spec(size,kg,A,extra={},ratings={}){
  const supply=A?{plus:pin('power',(ratings.J||ratings.supply)?'out':'in',[-.28,.5,0],Y,{V:6}),
    minus:pin('return',(ratings.J||ratings.supply)?'in':'out',[.28,.5,0],Y,{V:0})}:{}
  const ports={mount:pin('mount','both',[0,-.5,0],[0,-1,0]),...supply,...extra}
  for(const [name,p] of Object.entries(ports))ports[name]={...p,at:mul(p.at,size)}
  return {sizes:{small:scale(size,.6),medium:size,large:scale(size,1.6)},kg,ports,ratings:{V:A?6:0,A,...ratings}}
}
export const parts={
  frame:spec([.2,.025,.28],.16,0),
  wheel:spec([.035,.12,.12],.08,0,{shaft:shaft(0)},{grip:.8}),
  axle:spec([.06,.012,.012],.018,0,{a:shaft(-.5),b:shaft(.5)}),
  motor:spec([.06,.05,.05],.12,.85,{...load,shaft:shaft(.5,'out')},{maxNm:.1,radSec:20}),
  servo:spec([.046,.05,.03],.07,.65,{...load,shaft:pin('shaft','out',[0,.5,0],Y,{fitM:.003})},{maxNm:.15,angleRad:Math.PI/3}),
  battery:spec([.09,.04,.05],.225,3,{}, {J:10800}),
  chip:spec([.055,.019,.04],.018,.035,{...inputs,...outputs,usb:usb('socket',.5)}),
  receiver:spec([.05,.022,.035],.02,.025,outputs,{rangeM:30}),
  transmitter:spec([.05,.022,.035],.025,.05,inputs,{rangeM:30}),
  usbPlug:spec([.025,.01,.015],.005,0,{usb:usb('plug',.5),wire:usb('socket',-.5)}),
  usbSocket:spec([.025,.012,.017],.005,0,{usb:usb('socket',.5),wire:usb('plug',-.5)}),
  usbStick:spec([.06,.012,.022],.01,0,{usb:usb('plug',.5)}),
  usbCable:spec([.08,.012,.012],.021,0,{a:usb('plug',-.5),b:usb('plug',.5)},{lengthM:2}),
  button:spec([.026,.018,.026],.01,.002,source),
  lever:spec([.032,.05,.025],.015,.002,source),
  joystick:spec([.055,.046,.055],.045,.008,{x:outputs.out,y:outputs.out2}),
  slider:spec([.065,.02,.025],.018,.002,source),
  lamp:spec([.04,.038,.04],.026,.15,load),
  speaker:spec([.05,.03,.05],.05,.12,load),
  screen:spec([.095,.055,.012],.045,.12,load),
  distance:spec([.04,.024,.025],.012,.015,source,{rangeM:8}),
  tilt:spec([.03,.017,.024],.009,.012,source),
  custom:spec([.1,.1,.1],.35,0),
  ...modules({spec,pin,shaft,source,inputs,outputs,load})
}

for(const kind of hubs){
  const {ports,sizes}=parts[kind],half=sizes.medium[0]/2
  ports.shaft??=shaft(-half)
  ports.through=shaft(ports.shaft.at[0]>0?-half:half)
}
// A supply can bias a control high. It is still a signal, never a return wire.
export const highInput=(x,y)=>x.type==='power'&&x.dir==='out'&&y.type==='signal'&&y.dir==='in'
export const settingsOf=kind=>Object.keys(settings).filter(k=>k==='kg'||Object.hasOwn(parts[kind].ratings,k)||k==='channel'&&['receiver','transmitter'].includes(kind))
export function partSpec(p){
  const {kind,id,params={}}=p
  if(!Object.hasOwn(parts,kind))bad(id,'','kind','unknown part '+kind)
  const def=parts[kind],size=Array.isArray(p.size)?p.size:def.sizes[p.size??'medium']
  if(!triple(size)||size.some(v=>v<.001||v>2.4))bad(id,'','size','size '+String(p.size)+' must be small, medium, large or three lengths 0.001 to 2.4 m')
  if(['wheel','tyre','axle'].includes(kind)&&Math.abs(size[1]-size[2])>1e-6)bad(id,'shaft','size','diameters '+size[1]+' and '+size[2]+' m must match')
  const ratio=size.map((v,i)=>v/def.sizes.medium[i]),volume=ratio[0]*ratio[1]*ratio[2],length=Math.cbrt(volume)
  if(!params||typeof params!=='object'||Array.isArray(params))bad(id,'','params','expected part settings')
  for(const [name,value] of Object.entries(params)){
    if(!settingsOf(kind).includes(name))bad(id,'','params',kind+' has no '+name+' setting')
    const [lo,hi]=settings[name]
    if(!Number.isFinite(value)||value<lo||value>hi||name==='channel'&&!Number.isInteger(value))bad(id,'','params',name+' '+value+' must be '+lo+' to '+hi+(name==='channel'?' (whole numbers)':''))
  }
  const ratings={...def.ratings}
  ratings.A*=length**2
  if(ratings.J)ratings.J*=volume
  if(ratings.maxNm)ratings.maxNm*=length**2
  if(ratings.lengthM)ratings.lengthM*=length
  if(ratings.rangeM)ratings.rangeM*=length
  if(ratings.litres)ratings.litres*=volume
  if(ratings.areaM2)ratings.areaM2*=length**2
  if(ratings.strokeM)ratings.strokeM*=length
  if(kind==='receiver'||kind==='transmitter')ratings.channel=1
  for(const key of Object.keys(params))if(key!=='kg')ratings[key]=params[key]
  const ports=Object.fromEntries(Object.entries(def.ports).map(([k,q])=>[k,{...q,at:mul(q.at,ratio)}]))
  if(kind==='distance')ports.out.limits={minM:0,maxM:ratings.rangeM}
  if(kind==='tilt')ports.out.limits={minRad:0,maxRad:Math.PI}
  return {sizes:def.sizes,size:[...size],kg:params.kg??def.kg*volume,ports,ratings}
}

// Local XYZ Euler angles, matching Three's default order.
export function rotate(v,rot){
  const p=[...v]
  for(const i of [2,1,0]){
    const a=rot[i]*Math.PI/180,c=Math.cos(a),s=Math.sin(a),j=(i+1)%3,k=(i+2)%3
    ;[p[j],p[k]]=[p[j]*c-p[k]*s,p[j]*s+p[k]*c]
  }
  return p
}
export function extents(part){
  const axes=xyz.map(i=>rotate(xyz.map(j=>Number(i===j)*part.size[i]/2),part.rot))
  return xyz.map(i=>axes.reduce((n,a)=>n+Math.abs(a[i]),0))
}
// Old shafts meet a wheel at its centre. A new through-to-wheel joint
// touches the two faces, leaving both tyre widths clear.
export function shaftPoint(port,otherPin,size){
  return otherPin==='through'&&port.at[0]===0?[-size[0]/2,0,0]:port.at
}
function checkFit(a,b){
  const shaftEnd=a.port.type==='shaft'?a:b,other=shaftEnd===a?b:a
  const {p,pin,port}=shaftEnd
  if(other.port.type==='mount'){
    if(!['servo','hinge'].includes(p.kind)||other.p.kind==='axle')bad(p.id,pin,'type','only a servo shaft can pivot a rigid mount')
    const at=sum(p.at,rotate(port.at,p.rot)),local=other.p.at,half=extents(other.p)
    const gap=Math.hypot(...at.map((v,i)=>Math.max(0,Math.abs(v-local[i])-half[i])))
    if(gap>.003)bad(p.id,pin,'fit','servo is '+digits(gap)+' m from the mounted part, limit 0.003 m')
    return
  }
  if(a.p.kind==='servo'||b.p.kind==='servo'||(a.p.kind==='motor'&&b.p.kind==='motor'))bad(p.id,pin,'type','a shaft needs an axle, wheel or steering mount')
  const axis=q=>rotate(q.port.axis,q.p.rot),point=(q,r)=>sum(q.p.at,rotate(shaftPoint(q.port,r.pin,q.p.size),q.p.rot))
  const gap=dist(point(a,b),point(b,a)),align=Math.abs(dot(axis(a),axis(b)))
  if(gap>.003||align<.999){
    // Where the gap lies says what would close it: along the shaft an axle, beside it none.
    const to=point(b,a).map((v,i)=>v-point(a,b)[i]),along=Math.abs(dot(to,axis(a))),beside=Math.sqrt(Math.max(0,gap*gap-along*along))
    const lies=align<.999?'':beside>.003?' They lie side by side, '+digits(beside)+' m apart, and one shaft is one straight line.':' They lie on one line, so an axle '+digits(along)+' m long would reach from one to the other.'
    bad(p.id,pin,'fit','shaft gap '+digits(gap)+' m to '+other.p.id+'.'+other.pin+', axis angle '+digits(Math.acos(Math.min(1,align))*180/Math.PI)+' degrees. Limits 0.003 m and 2.56 degrees.'+lies)
  }
}
const powerPin=p=>p.type==='power'||p.type==='return'
// Whatever stands still can hold several parts, as physics joins them into one body. A turning part has one bearing.
export function holdsMany(part){
  return part.kind==='frame'||motors.has(part.kind)||['servo','generator'].includes(part.kind)||!Object.values(partSpec(part).ports).some(q=>q.type==='shaft')
}
const required=new Set(['motor','servo','lamp','speaker','screen','transmitter'])
function inspect(data,shelf,showSpare=false){
  if(!Array.isArray(data?.parts)||data.parts.length>64)bad('','','count','expected up to 64 parts, got '+data?.parts?.length)
  if(!Array.isArray(data.links)||data.links.length>256)bad('','','count','expected up to 256 links, got '+data.links?.length)
  if(data.does?.length)bad('','','legacy','built machines take no ready-made powers')
  const size=data.size??'table'
  if(!Object.hasOwn(dimensions,size))bad('','','size','unknown size '+size)
  const pins=new Map(),specs=new Map(),lo=[Infinity,Infinity,Infinity],hi=scale(lo,-1)
  const list=data.parts.map(raw=>{
    const id=raw?.id,kind=raw?.kind,at=raw?.at??zero,rot=raw?.rot??zero
    if(!validId(id)||specs.has(id))bad(id,'','id','choose a unique part name starting with a letter, up to 24 letters, digits, - or _')
    if(!triple(at)||!triple(rot)||at.some(x=>Math.abs(x)>2.4)||rot.some(x=>Math.abs(x)>360))bad(id,'','position','need metre triples within ±2.4 m and degrees within ±360')
    const spec=partSpec(raw),p={id,kind,at:[...at],size:spec.size,rot:[...rot]}
    if(raw.material!=null){
      const d=finishInfo(raw.material)
      if(!d)bad(id,'','material','choose a stock or saved material')
      p.material=d.id
    }
    if(raw.params)p.params={...raw.params}
    if(kind==='custom'){
      if(!Object.hasOwn(shelf??{},raw.ref)||!['solid','assembly'].includes(shelf[raw.ref]?.kind))bad(id,'','ref','no saved solid or assembly '+String(raw.ref))
      p.ref=raw.ref
    }
    const half=extents(p)
    for(const i of xyz){
      lo[i]=Math.min(lo[i],at[i]-half[i]);hi[i]=Math.max(hi[i],at[i]+half[i])
      if(hi[i]-lo[i]>dimensions[size]+1e-7)bad(id,'','size','span '+digits(hi[i]-lo[i])+' m exceeds '+size+' '+dimensions[size]+' m on '+'XYZ'[i])
    }
    specs.set(id,spec)
    for(const [pin,port] of Object.entries(spec.ports))pins.set(id+'.'+pin,{p,pin,port})
    return p
  })
  const connected=new Map(),inputs=new Map()
  function endpoint(name){
    const q=pins.get(name)
    if(!q){const [id,pin]=String(name).split('.');bad(id,pin,'pin','no such pin. '+(specs.has(id)?'Pins '+Object.keys(specs.get(id).ports).join(', '):'No such part'))}
    return q
  }
  const links=data.links.map(l=>{
    const a=l?.a,b=l?.b,u=endpoint(a),v=endpoint(b),x=u.port,y=v.port
    if(a===b||connected.get(a)?.includes(b))bad(u.p.id,u.pin,'duplicate','already connected or the same pin')
    if(powerPin(x)&&powerPin(y)){ /* Both terminals are wireable, even backwards. */ }
    else if(x.type==='fluid'&&y.type==='fluid'&&x.dir!==y.dir&&u.p!==v.p){ /* routed hose */ }
    else if(u.p!==v.p&&((x.type==='rod'&&y.type==='mount')||(x.type==='mount'&&y.type==='rod'))){ /* sliding joint */ }
    else if(highInput(x,y)||highInput(y,x)||x.type==='signal'&&y.type==='signal'&&x.dir!==y.dir)inputs.set(x.dir==='in'?a:b,x.dir==='out'?a:b)
    else if(x.type==='usb'&&y.type==='usb'&&x.dir!==y.dir&&u.p!==v.p){ /* plug and socket */ }
    else if(x.type==='mount'&&y.type==='mount'&&u.p!==v.p){ /* rigid fastening */ }
    else if(u.p!==v.p&&[x.type,y.type].includes('shaft')&&[x.type,y.type].every(t=>t==='shaft'||t==='mount'))checkFit(u,v)
    else bad(u.p.id,u.pin,'type',x.type+' '+x.dir+' cannot connect to '+b+' '+y.type+' '+y.dir)
    for(const [name,q,peer] of [[a,u,b],[b,v,a]]){
      const {port,p,pin}=q,neighbours=connected.get(name)??[]
      if(neighbours.length&&port.type!=='fluid'&&!powerPin(port)&&!(port.type==='mount'&&holdsMany(p))&&!(port.type==='signal'&&port.dir==='out'))bad(p.id,pin,'occupied','already connected to '+neighbours[0])
      neighbours.push(peer);connected.set(name,neighbours)
    }
    return {a,b}
  })
  const faults=[],sources=[],supplies=[]
  for(const [name,{port}] of pins)if(port.dir==='out'){
    if(port.type==='signal')sources.push(name)
    if(port.type==='power')supplies.push(name)
  }
  sources.push(...supplies)
  for(const [name,{p,pin,port}] of pins){
    if(port.type!=='signal'||port.dir!=='in'||inputs.has(name))continue
    const optional=pin!=='in'||!required.has(p.kind)
    if(optional&&!showSpare)continue
    // Show valid sheet syntax without making a connection or prescribing a circuit.
    const other=sources.filter(src=>!src.startsWith(p.id+'.'))
    const source=(pin==='in2'&&other[1])||other[0]||sources[0]
    const hint=source?'Example: wire '+source+' '+name:'Add a signal output first, then wire ID.PIN '+name
    faults.push(fault(p.id,pin,optional?'spare':'signal',name+' has no signal wire'+(optional?' (optional)':'')+'. '+hint))
  }
  for(const p of list){
    if(['generator','propeller','rotor','saw','drill','winch'].includes(p.kind)&&!connected.has(p.id+'.shaft')&&!connected.has(p.id+'.through'))
      faults.push(fault(p.id,'shaft','uncoupled',p.id+' needs shaft power. Use snap SOURCE.shaft '+p.id+'.shaft.'))
    if(['sprinkler','tap','waterPiston','airPiston'].includes(p.kind)&&!connected.has(p.id+'.inlet'))
      faults.push(fault(p.id,'inlet','dry',p.id+' needs fluid. Connect a pump or tank outlet to '+p.id+'.inlet.'))
  }
  if(showSpare)for(const p of list)if(['pipe','valve','pump'].includes(p.kind)&&!connected.has(p.id+'.inlet')&&(p.kind!=='pump'||list.some(q=>['sprinkler','tap','waterPiston'].includes(q.kind)))){
    const from=list.filter(q=>q!==p&&specs.get(q.id).ports.outlet?.type==='fluid').map(q=>q.id+'.outlet').find(name=>!connected.has(name))
    faults.push(fault(p.id,'inlet','spare','Nothing feeds water into '+p.id+'.inlet'+(p.kind==='pump'?', it pumps air.':'.')+(from?' Example: fit '+from+' '+p.id+'.inlet':'')))
  }
  if(showSpare&&list.some(p=>motors.has(p.kind)))for(const p of list)if(['wheel','tyre'].includes(p.kind)&&!connected.has(p.id+'.shaft')&&!connected.has(p.id+'.through'))
    faults.push(fault(p.id,'shaft','spare',p.id+' is on no shaft. It rolls freely, no motor turns it.'))
  const nets=powerNets(list,connected,specs,faults)
  return {parts:list,links,faults,inputs,connected,specs,nets}
}
export function checkAssembly(data,shelf={},showSpare=false){
  const {parts,links,faults}=inspect(data,shelf,showSpare)
  return {parts,links,faults}
}

// Find electrically common terminals, then match each two-terminal load to its supply.
// Parallel cells share current according to their rating. A missing return never borrows
// ground from a separate battery or from a signal lead.
function powerNets(list,connected,specs,faults,damage={}){
  const net=new Map(),groups=[]
  const jump=new Map()
  for(const p of list)if(p.kind==='fuse'&&!damage[p.id]){
    jump.set(p.id+'.a',p.id+'.b');jump.set(p.id+'.b',p.id+'.a')
  }
  function wire(name){
    if(!net.has(name)){
      const group=new Set([name])
      for(const x of group){net.set(x,group);if(jump.has(x))group.add(jump.get(x));for(const y of connected.get(x)??[])group.add(y)}
    }
    return net.get(name)
  }
  const pair=p=>[wire(p.id+'.plus'),wire(p.id+'.minus')]
  for(const p of list)if(sources.has(p.kind)){
    const [pos,neg]=pair(p)
    let group=groups.find(g=>g.pos===pos&&g.neg===neg)
    if(!group){group={pos,neg,cells:[],loads:[],reversed:[],open:[],short:pos===neg};groups.push(group)}
    group.cells.push(p)
  }
  for(const g of groups){
    if(groups.some(q=>q!==g&&q.pos===g.neg&&q.neg===g.pos))g.short=true
    if(g.short)for(const p of g.cells)faults.push(fault(p.id,'plus','short',p.id+'.plus shorted to return. Disconnect power'))
  }
  // A lever or button with no battery wire of its own is fed by the part it steers, along the same cable.
  const throughCable=p=>{
    if(!controls.has(p.kind)||connected.get(p.id+'.plus')?.length||connected.get(p.id+'.minus')?.length)return
    for(const [pin,q] of Object.entries(specs.get(p.id).ports))if(q.type==='signal'&&q.dir==='out')
      for(const far of connected.get(p.id+'.'+pin)??[]){
        const [pos,neg]=pair({id:far.split('.')[0]}),g=groups.find(q=>q.pos===pos&&q.neg===neg)
        if(g)return g
      }
  }
  for(const p of list)if(!sources.has(p.kind)&&specs.get(p.id).ratings.A){
    const [pos,neg]=pair(p),g=groups.find(q=>q.pos===pos&&q.neg===neg)||throughCable(p)
    if(g){g.loads.push(p);continue}
    const reversed=groups.find(q=>q.pos===neg&&q.neg===pos),supply=groups.find(q=>q.pos===pos)
    const pin=supply?'minus':'plus'
    if(reversed)reversed.reversed.push(p)
    else if(supply)supply.open.push(p)
    const cell=(supply||groups.find(q=>q.neg===neg)||groups[0])?.cells[0]
    const hint=cell?'Example: power '+cell.id+' '+p.id:'Add a battery first, then power BATTERY_ID '+p.id
    faults.push(reversed?fault(p.id,'plus','polarity',p.id+'.plus has reversed polarity'):
      fault(p.id,pin,'open',p.id+'.'+pin+' open '+(pin==='minus'?'return':'supply')+', no complete battery circuit. '+hint))
  }
  return groups
}

const worlds=new WeakMap()
const empty=()=>({drives:{},signals:{},faults:{}})
// Older saves can hold a machine whose version was overwritten when the host moved it. Its links and part kinds still tell.
export const isMachine=t=>Array.isArray(t?.links)&&(t.v===2||Array.isArray(t.parts)&&!!t.parts.length&&t.parts.every(q=>q?.kind))
const builds=s=>(s.things??[]).filter(t=>isMachine(t)&&Array.isArray(t.parts)&&t.parts.length&&t.done>=t.parts.length&&!s.items?.[t.id]?.hidden)
const built=(s,id)=>builds(s).find(t=>t.id===id)
const place=(s,t)=>s.items?.[t.id]??t
const location=p=>[p.x,p.y??0,p.z]
const distance=(a,b)=>dist(location(a),location(b))
const status=(ok,text)=>({ok,text})
export function device(s,id){
  if(!id||id in Object.prototype)throw Error('Invalid device ID '+id)
  s.work??={v:1,rev:0,next:0,shelf:{},drafts:{},devices:{}}
  const d=(s.work.devices??={})[id]??={}
  for(const key of ['chargeJ','damage','heat','firmware','media','controls','body','signals'])d[key]??={}
  d.faults??=[]
  return d
}
function runtime(s){
  if(!worlds.has(s))worlds.set(s,{time:0,boxes:new Map(),runs:new Map(),last:empty()})
  return worlds.get(s)
}
export function resetDevices(s){
  worlds.delete(s)
  for(const d of Object.values(s.work?.devices??{})){
    d.controls={};d.signals={};d.faults=[]
  }
}
function circuit(s,t){
  const boxes=runtime(s).boxes,old=boxes.get(t.id)
  const key=JSON.stringify([t.size,t.parts,t.links,t.does])
  if(old?.key===key)return old
  const box={...inspect(t,s.work?.shelf),key}
  Object.assign(box,layout(box))
  boxes.set(t.id,box)
  return box
}

const unit=v=>Number.isFinite(v)&&Math.abs(v)<=1
// A valve or tap is turned by its own handle, unless a lever, chip or sensor commands it.
const taps=new Set(['valve','tap'])
export const handled=(t,p)=>controls.has(p.kind)||taps.has(p.kind)&&!(t.links||[]).some(l=>
  l.a===p.id+'.in'&&!l.b.endsWith('.plus')||l.b===p.id+'.in'&&!l.a.endsWith('.plus'))
export const restsAt=p=>taps.has(p.kind)?p.params?.open??1:0
export function setControl(s,id,part,value){
  const t=built(s,id),p=t?.parts.find(q=>q.id===part)
  if(p&&taps.has(p.kind)&&!handled(t,p))return status(false,part+' follows its wire at '+part+'.in, not a hand')
  if(!p||!handled(t,p))return status(false,id+'.'+part+' is not a built control')
  if(sticks.has(p.kind)){
    if(!unit(value?.x)||!unit(value?.y))return status(false,part+' got x='+value?.x+', y='+value?.y+'. Both must be -1 to 1')
    value={x:value.x,y:value.y}
  }else if(!unit(value)||value<0&&(p.kind==='button'||taps.has(p.kind)))return status(false,part+' got '+value+'. Use '+(p.kind==='button'||taps.has(p.kind)?'0':'-1')+' to 1')
  device(s,id).controls[part]=value
  return status(true,part+' set to '+JSON.stringify(value))
}
export function replacePart(s,id,part){
  const p=built(s,id)?.parts.find(q=>q.id===part)
  if(!p)return status(false,'No built '+id+'.'+part)
  const d=device(s,id)
  if(!d.damage[part]&&!(p.kind==='battery'&&d.chargeJ[part]===0))return status(false,part+' is neither damaged nor empty')
  for(const key of ['chargeJ','heat','damage','firmware','media','controls','signals'])delete d[key][part]
  if(d.burnedAt)delete d.burnedAt[part]
  for(const key of ['litres','extensionM','registers','grams'])if(d[key])delete d[key][part]
  runtime(s).runs.delete(id+'.'+part)
  return status(true,'Replaced '+part+'. Check the connections before powering it')
}

function temperature(c,p,amps,excess,reason){
  const {d,faults,signals}=c,id=p.id
  d.heat[id]=Math.max(0,(d.heat[id]??0)+(excess>0?excess:-.1))
  if(d.heat[id]<1)return
  d.damage[id]=true
  ;(d.burnedAt??={})[id]=c.s.time
  Object.assign(signals[id],{powered:false,smoke:true,plus:0})
  faults.push(fault(id,'plus','smoke',id+' damaged by '+reason+' at '+digits(amps)+' A. Replace the part'))
}

// One device.indicator maps V1, S1 and D1 to built parts. Verify the same
// wires and operating points at binding and on each tick, even on a cached assembly.
function indicatorFault({byId,inputs,nets},{battery,switch:sw,lamp,netlistHash,rOhm,ratedA=.02,result}){
  if(byId.get(lamp)?.kind!=='lamp')return 'needs a lamp'
  if(byId.get(sw)?.kind!=='switch')return 'needs a wire from a switch output to '+lamp+'.in'
  const supply=nets.find(g=>g.cells.length===1&&g.cells[0].id===battery&&g.cells[0].kind==='battery')
  // A signal cable can power ordinary controls. Here both poles must really be wired.
  if(!supply||supply.short||![sw,lamp].every(id=>supply.pos.has(id+'.plus')&&supply.neg.has(id+'.minus')))
    return 'needs both poles of '+sw+' and '+lamp+' wired to '+(battery?'the single battery '+battery:'a single battery')
  if(inputs.get(lamp+'.in')!==sw+'.out')return 'needs a wire from '+sw+'.out to '+lamp+'.in'
  if(!result)return 'is missing its ngspice result'
  if(result.error!=null)return 'ngspice solve failed'
  if(typeof netlistHash!=='string'||!/^[a-f0-9]{64}$/.test(netlistHash)||result.netlistHash!==netlistHash||
    !Number.isFinite(rOhm)||rOhm<=0||result.rOhm!==rOhm)return 'has a stale result. Solve again with the current netlist and R1'
  if(!Number.isFinite(ratedA)||ratedA<=0)return 'has an invalid rated LED current'
  if(typeof result.ngspice!=='string'||!result.ngspice.trim())return 'is missing the ngspice version'
  for(const state of ['open','closed']){
    const point=result[state]
    if(!point||![point.ledA,point.supplyA,point.n1V,point.n2V].every(v=>Number.isFinite(v)&&v>=0))
      return 'has a missing or invalid '+state+' current or voltage'
  }
}

export function connectIndicator(s,id,lamp,result){
  const t=built(s,id)
  if(!t)throw Error(id+' is not a reachable built device.')
  const box=circuit(s,t)
  const sw=box.inputs.get(lamp+'.in')?.split('.')[0]
  const supply=box.nets.find(g=>g.pos.has(lamp+'.plus')&&g.neg.has(lamp+'.minus'))
  const battery=supply?.cells[0]?.id
  const binding={battery,switch:sw,lamp,netlistHash:result?.netlistHash,rOhm:result?.rOhm,result}
  const why=indicatorFault(box,binding)
  if(why)throw Error(lamp+' indicator '+why)
  device(s,id).indicator=binding
  return 'Bound '+id+'.'+lamp+' to ngspice at '+binding.rOhm+' ohms, switch '+id+'.'+sw+'.'
}

function prepareIndicator(c){
  const {d,byId,signals,faults}=c
  const {battery,switch:sw,lamp,ratedA=.02,result}=d.indicator
  const why=indicatorFault(c,d.indicator)
  if(why)faults.push(fault(lamp,'in','spice',lamp+' indicator '+why))
  const lampPart=byId.get(lamp),control=byId.get(sw)
  if(lampPart?.kind!=='lamp')return
  // Reserve the branch even on failure, so the ordinary lamp rule cannot light it.
  const branch=c.indicator={lamp:lampPart,ratedA,ledA:0,supplyA:0}
  const q=signals[lamp]
  q.in=q.lit=q.lumens=0
  if(control?.kind==='switch')branch.switch=control
  if(why||d.damage[battery]||d.damage[sw]||d.damage[lamp]||!d.chargeJ[battery])return
  // S1 follows the handle now, with the same threshold as the workshop switch.
  q.in=Number(d.controls[sw]>.5)
  const point=q.in?result.closed:result.open
  branch.ledA=point.ledA
  branch.supplyA=point.supplyA
}

// Use the same checks before spending kit stock and on every live reading.
export function indicatorError({result,netlistHash,rOhm,ratedA=.02}){
  if(!result)return 'is missing its ngspice result'
  if(result.error!=null)return 'ngspice solve failed'
  if(typeof netlistHash!=='string'||!/^[a-f0-9]{64}$/.test(netlistHash)||result.netlistHash!==netlistHash||
    !Number.isFinite(rOhm)||rOhm<=0||result.rOhm!==rOhm)return 'has a stale result. Solve again with the current netlist and R1'
  if(!Number.isFinite(ratedA)||ratedA<=0)return 'has an invalid rated LED current'
  if(typeof result.ngspice!=='string'||!result.ngspice.trim())return 'is missing the ngspice version'
  for(const state of ['open','closed']){
    const point=result[state]
    if(!point||![point.ledA,point.supplyA,point.n1V,point.n2V].every(v=>Number.isFinite(v)&&v>=0))
      return 'has a missing or invalid '+state+' current or voltage'
  }
}

const bareShaft=(c,p)=>motors.has(p.kind)&&p.kind!=='servo'&&!!c.connected&&!c.connected.has(p.id+'.shaft')
function draw(c,p){
  const {id,kind}=p,{ratings:r}=c.specs.get(id),q=c.signals[id],sensor=c.sensors[id]
  if(c.d.damage[id])return 0
  if(p===c.indicator?.switch)return 0
  if(p===c.indicator?.lamp)return c.indicator.supplyA
  if(motors.has(kind)){
    const view=name=>{
      const value=sensor?.[name]??0
      if(Number.isFinite(value))return value
      c.faults.push(fault(id,'shaft','sensor',id+' invalid '+name+' reading '+value))
      return 0
    }
    const command=unit(q.in)?q.in:0,loadNm=view('loadNm'),load=Math.abs(loadNm)/r.maxNm
    // Nothing on the shaft holds it back.
    const speed=bareShaft(c,p)?command*r.radSec:view('radSec'),error=kind!=='servo'?Math.abs(command-speed/r.radSec):Math.abs(command-view('angleRad')/r.angleRad)
    const effort=Math.min(1,Math.max(error,load))
    const amps=r.A*(.025+.125*Math.abs(command)+.85*effort)
    q.radSec=speed;q.loadNm=loadNm
    if(kind!=='servo'&&Math.abs(command)>.5&&Math.abs(speed)<.5&&load>=.75){
      c.faults.push(fault(id,'shaft','stall',id+' stalled at '+digits(speed)+' rad/s under '+digits(load*r.maxNm)+' N m'))
      q.stall=true
    }
    return amps
  }
  if(['pump','heater','cooler','fan','magnet','conveyor','arm','gripper','electricPiston'].includes(kind))
    return r.A*(.01+.99*Math.min(1,Math.abs(q.in??1)))
  if(lights.has(kind))return r.A*Math.min(1,Math.abs(q.in??(kind==='lamp'?0:1)))
  if(kind==='speaker')return r.A*(q.note!=null?1:.01)
  return r.A
}
function power(c){
  const {d,parts,specs,faults,signals}=c
  for(const {id,kind} of parts){
    const q=signals[id]
    if(d.damage[id]){
      q.smoke=true
      faults.push(fault(id,'plus','damaged',id+' burned out. Replace the part'))
    }
    if(kind==='battery'){
      d.chargeJ[id]??=specs.get(id).ratings.J
      if(d.chargeJ[id]<=0)faults.push(fault(id,'plus','empty',id+' has 0 J left'))
    }
  }
  c.beforeChargeJ={...d.chargeJ}
  if(c.fuses.some(p=>d.damage[p.id]))c.nets=powerNets(parts,c.connected,specs,faults,d.damage)
  if(d.indicator)prepareIndicator(c)
  for(const g of c.nets){
    const live=g.cells.filter(p=>!d.damage[p.id]&&p.kind==='battery'&&d.chargeJ[p.id]>0)
    const producers=g.cells.filter(p=>p.kind!=='battery'&&!d.damage[p.id])
    let offered=0
    for(const p of producers){
      const q=signals[p.id]
      q.availableA=generate(c,p);offered+=q.availableA
    }
    // Account for the last fraction of a joule. A nearly empty cell cannot source
    // its nameplate current for another complete 100 ms sample.
    const available=p=>Math.min(specs.get(p.id).ratings.A,d.chargeJ[p.id]/(.1*6*(g.short?3:1)))
    const batteryA=live.reduce((n,p)=>n+available(p),0)
    const capacity=batteryA+offered
    if(!capacity)continue
    const loads=g.loads.map(p=>[p,draw(c,p)])
    const demand=g.short?capacity*3:loads.reduce((n,[,a])=>n+a,0)
    const fraction=g.short?0:demand>capacity?capacity/demand:1
    const volts=6*fraction,current=g.short?demand:demand*fraction
    let spare=Math.max(0,offered-current)
    for(const p of g.cells)if(p.kind==='battery'&&!d.damage[p.id]&&spare>0){
      const {id}=p,r=specs.get(id).ratings
      const charge=Math.min(spare,r.A,Math.max(0,(r.J-d.chargeJ[id])/.54))
      d.chargeJ[id]+=charge*.54;spare-=charge
      Object.assign(signals[id],{plus:volts,powered:!!volts,chargingA:charge,chargeJ:d.chargeJ[id]})
      if(charge>0){
        const index=faults.findIndex(f=>f.part===id&&f.code==='empty')
        if(index>=0)faults.splice(index,1)
      }
    }
    for(const p of producers){
      const q=signals[p.id]
      q.amps=offered?q.availableA*(1-spare/offered):0;q.plus=volts;q.powered=q.availableA>0
    }
    for(const p of live){
      // Compute the share first so a single cell keeps the exact solved supply current.
      const {id}=p,amps=batteryA?Math.max(0,current-offered)*(available(p)/batteryA):0
      // The cell also pays for heat lost inside a current-limited supply.
      d.chargeJ[id]=Math.max(0,d.chargeJ[id]-6*amps*.1)
      if(d.chargeJ[id]<1e-10)d.chargeJ[id]=0
      Object.assign(signals[id],{plus:volts,powered:!!volts,amps,chargeJ:d.chargeJ[id]})
      temperature(c,p,amps,g.short?.21:0,'short')
      if(!g.short&&fraction<1)faults.push(fault(id,'plus','sag',id+' supplies '+digits(volts)+' V. Need '+digits(demand)+' A, limit '+digits(capacity)+' A'))
    }
    for(const fuse of c.fuses){
      const {id}=fuse
      if(d.damage[id]||!g.pos.has(id+'.a')||!g.pos.has(id+'.b'))continue
      // Measure loads that lose their positive feed when this fuse opens.
      const reach=new Set(g.cells.map(p=>p.id+'.plus'))
      for(const pin of reach){
        for(const v of c.connected.get(pin)||[])reach.add(v)
        for(const f of c.fuses)if(f!==fuse&&!d.damage[f.id]){
          if(pin===f.id+'.a')reach.add(f.id+'.b')
          if(pin===f.id+'.b')reach.add(f.id+'.a')
        }
      }
      const amps=g.short?current:loads.reduce((n,[p,a])=>n+(reach.has(p.id+'.plus')?0:a*fraction),0)
      Object.assign(signals[id],{amps,powered:true})
      if(amps>specs.get(id).ratings.limitA){
        d.damage[id]=true
        faults.push(fault(id,'a','fuse',id+' opened at '+digits(amps)+' A. Replace after removing the overload.'))
      }
    }
    for(const p of g.open)Object.assign(signals[p.id],{plus:volts,minus:null})
    for(const p of g.reversed){
      signals[p.id].minus=volts
      const index=faults.findIndex(f=>f.part===p.id&&f.code==='polarity')
      faults[index]={...faults[index],text:p.id+'.plus reversed polarity, '+digits(-volts)+' V across the input'}
    }
    for(const [p,a] of loads){
      // V1 pays for the whole indicator once. The lamp reports D1's own current.
      const q=signals[p.id],amps=(p===c.indicator?.lamp?c.indicator.ledA:a)*fraction
      const threshold=['motor','servo','lamp'].includes(p.kind)?0:2.4
      q.plus=volts;q.amps=amps;q.powered=!d.damage[p.id]&&volts>threshold
      if(volts>0&&volts<=threshold)faults.push(fault(p.id,'plus','brownout',p.id+' has '+digits(volts)+' V, needs over '+threshold+' V'))
      if(!d.damage[p.id]&&motors.has(p.kind)&&p.kind!=='servo')temperature(c,p,amps,q.stall?.025*fraction:0,'stall')
    }
  }
}

function chip(c,p){
  const {d,runs,t}=c,q=c.signals[p.id],key=t.id+'.'+p.id,file=d.firmware[p.id]
  if(!file||!q.powered){runs.delete(key);return}
  let vm=runs.get(key)
  if(!vm||vm.src!==file.text){
    const result=compile(file.text)
    if(!result.ok){c.faults.push(fault(p.id,'usb','compile','line '+result.line+' '+result.message));return}
    vm={src:file.text,ticks:0,wait:0,state:'running',out:{out:0,out2:0}}
    function read([pin='in']){
      if(!['in','in2'].includes(pin))throw Error('read in or in2')
      return vm.pins[pin]??0
    }
    function write([pin='out',value=1]){
      if(!['out','out2'].includes(pin))throw Error('write out or out2')
      if(typeof value==='boolean')value=Number(value)
      if(!unit(value))throw Error(pin+' value '+value+' must be -1 to 1')
      vm.out[pin]=value
      return null
    }
    const api={read,write,
      value:([id,key='out'])=>{
        if(!vm.parts.has(id)||typeof key!=='string')throw Error('value needs a part ID and reading name')
        const v=vm.previous[id]?.[key]
        if(v==null)return 0
        if(typeof v==='number'||typeof v==='string'||typeof v==='boolean')return v
        throw Error('Choose a single numeric or text reading')
      },
      message:()=>vm.pins.text??'',
      transmit:([text])=>{vm.out.text=String(text).slice(0,160);return null},
      pixels:([bits])=>{
        if(typeof bits!=='string'||!/^[01]{64}$/.test(bits))throw Error('pixels needs 64 bits')
        vm.out.text=bits;return null
      },
      ticks:()=>vm.ticks,time:()=>vm.ticks/10,
      send:([value=1])=>write(['out',value]),receive:()=>read([]),
      show:a=>{vm.out.text=a.join(' ').slice(0,80);return null},
      play:([note=12])=>{if(!Number.isInteger(note)||note<0||note>24)throw Error('note must be 0 to 24');vm.out.note=note;return null}}
    vm.run=createRun(result.program,{api,limits:{string:1024,collection:256,depth:24},print:t=>{
      file.log=[...(file.log??[]),String(t).trimEnd().slice(0,120)].slice(-8)
    }})
    runs.set(key,vm)
  }
  vm.pins=q;vm.parts=c.byId;vm.previous=d.signals;vm.ticks++
  delete vm.out.note
  if(vm.state==='waiting'&&vm.ticks>=vm.wait){vm.run.wake();vm.state='running'}
  if(vm.state==='done'&&vm.run.has('tick')){vm.run.call('tick');vm.state='running'}
  if(vm.state==='running'){
    vm.state=vm.run.step(1500)
    if(vm.state==='waiting')vm.wait=vm.ticks+Math.max(1,Math.ceil(10*vm.run.waitFor))
  }
  if(vm.state==='error'){
    const err=vm.run.error
    c.faults.push(fault(p.id,'usb','runtime','line '+err.line+' '+err.message))
  }else Object.assign(q,vm.out)
  q.state=vm.state
}
function sample(s,t,sensors,runs){
  const box=circuit(s,t),d=device(s,t.id),signals={}
  // Every input sees the previous committed outputs, regardless of part or thing order.
  for(const {id,kind} of box.parts){
    const q=signals[id]=box.specs.get(id).ratings.A?{plus:0,minus:0,amps:0,powered:false}:{}
    if(['lead','plug','breadboard'].includes(kind))q.powered=true
    for(const pin of ['in','in2']){
      const src=box.inputs.get(id+'.'+pin)
      if(!src)continue
      const [other,name]=src.split('.'),old=d.signals[other]
      // A hard tie has no logic delay. Count its load on the very first sample.
      q[pin]=name==='plus'?Number(!d.damage[other]&&d.chargeJ[other]!==0):old?.powered?old[name]??0:0
      if(pin==='in'&&name==='out'&&old?.powered){
        if(old.text!=null)q.text=old.text
        if(old.note!=null)q.note=old.note
      }
    }
  }
  const c={...box,s,t,d,signals,sensors:sensors[t.id]??{},faults:[...box.faults],runs,drives:{}}
  d.massKg=box.kg;d.centreM=box.centreM
  power(c)
  // No held bit survives an unpowered driver. This also drops display and audio data.
  for(const [dest,src] of box.inputs){
    const [id,pin]=dest.split('.')
    const source=signals[src.split('.')[0]]
    if(!source.powered||!signals[id].powered||src.endsWith('.plus')&&!source.plus){
      signals[id][pin]=0
      if(pin==='in'){delete signals[id].note;delete signals[id].text}
    }
  }
  return c
}
function evaluate(c,radio){
  const {s,t,d,signals}=c
  for(const p of c.parts){
    const {id,kind}=p,q=signals[id],v=d.controls[id],sensor=c.sensors[id],r=c.specs.get(id).ratings
    if(kind==='chip'){chip(c,p);continue}
    if(!q.powered){delete q.text;delete q.note;continue}
    if(controls.has(kind)){
      if(sticks.has(kind)){q.x=v?.x??0;q.y=v?.y??0}
      else q.out=v??0
    }
    if(kind==='distance'||kind==='tilt'){
      const name=kind==='distance'?'distanceM':'tiltRad',reading=sensor?.[name]
      if(Number.isFinite(reading))q.out=q[name]=reading
      else c.faults.push(fault(id,'out','sensor',id+' has no '+name+' reading'))
    }
    if(kind==='receiver')receive(c,id,r,radio)
    if(motors.has(kind)){
      if(!unit(q.in)){
        if(q.in!==undefined)c.faults.push(fault(id,'in','range',id+'.in '+digits(q.in)+' must be -1 to 1'))
        continue
      }
      q.maxNm=r.maxNm*q.plus/r.V
      const target=kind==='servo'?{angleRad:q.in*r.angleRad}:{radSec:q.in*r.radSec*q.plus/r.V}
      if(kind==='stepper'){
        const unit=20*Math.PI/r.steps
        target.radSec=Math.round(target.radSec/unit)*unit
        q.steps=Math.round(target.radSec/unit)
      }
      c.drives[id]={...target,maxNm:q.maxNm}
      if(bareShaft(c,p)){q.radSec=target.radSec;q.bare=true}
    }
    if(lights.has(kind)){
      if(p===c.indicator?.lamp){
        // Open-contact leakage still drains the cell but gives no visible light.
        q.lit=q.in?Math.min(1,q.amps/c.indicator.ratedA):0
      }else{
        if(Math.abs(q.in)>1)c.faults.push(fault(id,'in','range',id+'.in '+digits(q.in)+' exceeds full brightness at 1'))
        q.lit=Math.min(1,Math.abs(q.in??(kind==='lamp'?0:1)))*q.plus/r.V
      }
      q.lumens=q.lit*(r.lumens??85)
    }
    if(displays.has(kind))q.text??=String(q.in??'')
    if(kind==='buzzer'&&(q.in??1)>0)q.note=12
    if((kind==='speaker'||kind==='buzzer')&&q.note!=null&&s.grid?.shots){
      const {x,y,z}=c.d.pose?.[id]||place(s,c.t)
      sound(s,'0,0,0','note',q.note)
      Object.assign(s.grid.shots.at(-1),{x,y,z})
    }
  }
}
import {phoneSignals} from './phoneradio.js'
function tick(s,sensors,world,things){
  const result=empty(),circuits=[]
  for(const t of things){
    try{
      const c=sample(s,t,sensors,world.runs)
      circuits.push(c)
    }catch(e){
      const d=device(s,t.id)
      result.faults[t.id]=d.faults=[fault(e.part??'',e.port??'',e.code??'assembly',e.message)]
      result.signals[t.id]=d.signals={}
    }
  }
  const radio=broadcasts(s,circuits,phoneSignals(s))
  for(const c of circuits){
    evaluate(c,radio)
    instruments(c)
    const {id}=c.t
    result.drives[id]=c.drives
    result.signals[id]=c.d.signals=c.signals
    result.faults[id]=c.d.faults=c.faults
    commitEnergy(c.d,c.beforeChargeJ)
  }
  return result
}
export function runDevices(s,dt,sensors={}){
  const world=runtime(s),things=builds(s),ids=new Set(things.map(t=>t.id))
  if(!things.length&&world.boxes.size)broadcasts(s,[])
  for(const id of world.boxes.keys())if(!ids.has(id)){
    world.boxes.delete(id)
    for(const key of world.runs.keys())if(key.startsWith(id+'.'))world.runs.delete(key)
    for(const map of Object.values(world.last))delete map[id]
    const d=s.work?.devices?.[id]
    if(d){d.controls={};d.signals={};d.faults=[]}
  }
  if(!things.length){world.time=0;return world.last=empty()}
  if(Number.isFinite(dt)&&dt>0)world.time+=dt
  while(world.time>=.1-1e-9){world.time-=.1;world.last=tick(s,sensors,world,things)}
  return world.last
}

function computerPort(s,actor){
  const pc=actor&&!actor.away&&(seatPC(actor)||nearbyPC(actor,.35,s))||activeDesk(s)
  const desk=deskSolid(pc,s)
  if(!desk)throw Error('No open floor space for '+deskLabel(pc)+'.')
  return {x:desk.x,y:desk.top,z:desk.z}
}
function near(a,b,max,name){
  const d=distance(a,b)
  if(!Number.isFinite(d)||d>max)throw Error(name+' is '+(Number.isFinite(d)?digits(d)+' m away':'not located')+', limit '+digits(max)+' m')
}
function hardware(s,name){
  const [id,part,extra]=String(name).split('.'),t=built(s,id)
  const p=t?.parts.find(p=>p.id===part)
  if(!p||extra!==undefined)throw Error('No accessible built '+name+'. Use thing.part')
  const d=device(s,id)
  if(d.damage[part])throw Error(name+' is damaged')
  return {id,part,t,p,d,at:place(s,t),box:circuit(s,t)}
}
function fileCopy(s,file){
  const f=Object.hasOwn(s.files??{},file)&&s.files[file]
  if(typeof f?.text!=='string')throw Error('No computer file '+file)
  if(!f.text.trim()||f.text.length>4000)throw Error('Program has '+f.text.length+' characters. Use 1 to 4000')
  return {name:file,text:f.text,by:f.by??null}
}
// Follow the actual plugs and feed-throughs from the chip. A cable with both ends
// occupied has no spare plug for the computer, even if its case is nearby.
function cablePath(chip,cable){
  if(chip.id!==cable.id||cable.p.kind!=='usbCable')return false
  const {connected,parts}=chip.box,visited=new Set()
  let from=chip.part+'.usb'
  while(connected.has(from)){
    const next=connected.get(from)[0],[id,pin]=next.split('.')
    if(visited.has(id))return false
    visited.add(id)
    const kind=parts.find(p=>p.id===id).kind
    if(kind==='usbCable')from=id+(pin==='a'?'.b':'.a')
    else if(kind==='usbPlug'||kind==='usbSocket')from=id+(pin==='wire'?'.usb':'.wire')
    else return false
  }
  return visited.has(cable.part)&&from.startsWith(cable.part+'.')
}
export function transfer(s,who,file,via,target){
  try{
    const actor=s.people?.[who],hand=who==='You'&&actor?.away?null:actor?.hand??actor
    if(via==='pc'||target==='eject'){
      const stick=hardware(s,via==='pc'?target:via)
      if(stick.p.kind!=='usbStick')throw Error('Use a usbStick')
      const {d,part,at}=stick
      if(stick.box.connected.has(part+'.usb'))throw Error(part+'.usb already plugged in')
      const pc=computerPort(s,actor)
      near(at,pc,2,part)
      if(hand)near(hand,pc,2,'Computer')
      if(target==='eject'){
        const f=d.media[part]
        if(!f||f.ejected)throw Error(part+' has no pending write')
        f.ejected=true
        return status(true,'Ejected '+via+' with '+f.name)
      }
      const copy=fileCopy(s,file)
      d.media[part]={...copy,ejected:false}
      return status(true,'Wrote '+copy.text.length+' characters to '+target+'. Eject before moving it')
    }
    const chip=hardware(s,target),src=hardware(s,via)
    if(chip.p.kind!=='chip')throw Error(target+' is not a chip')
    const {part,d,t}=chip
    let copy
    if(src.p.kind==='usbStick'){
      const media=src.d.media[src.part]
      if(!media?.ejected)throw Error('Write and eject '+via+' first')
      const plugged=chip.box.connected.get(part+'.usb')?.[0]
      if(plugged&&(src.id!==chip.id||plugged!==src.part+'.usb'))throw Error(target+'.usb occupied by '+plugged)
      if(!plugged&&src.box.connected.has(src.part+'.usb'))throw Error(via+'.usb occupied')
      near(chip.at,src.at,1.5,via)
      if(hand)near(hand,chip.at,2,target)
      copy={name:media.name,text:media.text,by:media.by}
    }else{
      if(!cablePath(chip,src))throw Error('No cable path from '+via+' to '+target+'.usb with one free computer plug')
      const pc=computerPort(s,actor)
      near(src.at,pc,src.box.specs.get(src.part).ratings.lengthM,via)
      if(hand)near(hand,pc,2,'Computer')
      copy=fileCopy(s,file)
    }
    // Check the live net even if the user unplugged it since the previous sample.
    const group=chip.box.nets.find(g=>g.loads.some(p=>p.id===part))
    if(!d.signals[part]?.powered||!group||group.short||!group.cells.some(p=>!d.damage[p.id]&&(d.chargeJ[p.id]>0||d.signals[p.id]?.availableA>0)))throw Error(target+'.plus needs power and a complete return')
    const result=compile(copy.text)
    if(!result.ok)throw Error('Line '+result.line+' '+result.message)
    d.firmware[part]={...copy,installedBy:who??null,log:[]}
    for(const key of ['out','out2','note','text','state'])delete d.signals[part][key]
    runtime(s).runs.delete(t.id+'.'+part)
    return status(true,'Installed '+copy.name+' on '+target+' ('+copy.text.length+' characters)')
  }catch(e){return status(false,e.message)}
}
