import {test} from 'node:test'
import assert from 'node:assert/strict'
import {advance,sample,ready,owns,diagnostics,dispose} from '../web/mechanics.js'
import {device,runDevices,partSpec,checkAssembly,setControl} from '../web/circuits.js'
import {freshGrid,put,index} from '../web/grid.js'
import {makeRig,carData} from './rig.js'

const dt=1/60,drive={car:{ml:{radSec:20,maxNm:.1},mr:{radSec:-20,maxNm:.1}}}
const near=(x,y,tol)=>assert.ok(Math.abs(x-y)<=tol,`${x} outside ${y} ± ${tol}`)
const worlds=new Set()
function rig(edit){
  const s=makeRig(),t=s.things[0],d=device(s,t.id)
  // An open patch of ground, within radio range of the control held by the test host.
  Object.assign(t,{x:-16,y:0,z:4,yaw:0})
  Object.assign(s.items.car,{x:t.x,y:t.y,z:t.z})
  edit?.(t,s)
  worlds.add(s)
  return {s,t,d}
}
function run(s,n,drives=drive,after){
  for(let i=0;i<n;i++){
    s.time+=dt
    const input=drives==='radio'?runDevices(s,dt,sample(s)).drives:drives
    advance(s,dt,{},input)
    const d=s.work.devices.car
    if(d.physics==='error')assert.fail(JSON.stringify(d.physicsFaults))
    after?.(sample(s).car,i)
  }
}
test.afterEach(()=>{for(const s of worlds)dispose(s);worlds.clear()})

test('load only for built mechanisms, share one import, retire every body',async()=>{
  const {s,t,d}=rig()
  t.done--
  s.things.push({id:'old',v:2,parts:[{kind:'wheel'}],done:1,does:['drive']})
  s.things.push({id:'meter',x:-16,y:.1,z:3,yaw:0,v:2,links:[],done:2,
    parts:[{id:'range',kind:'distance',at:[0,0,0]},{id:'angle',kind:'tilt',at:[.05,0,0],rot:[30,0,0]}]})
  wall(s,'stone')
  advance(s,dt,{},{});await ready(s)
  near(sample(s).meter.range.distanceM,.4875,.011);near(sample(s).meter.angle.tiltRad,Math.PI/6,.001)
  assert.equal(diagnostics(s).imports,0)
  for(const id of ['old','remote','car'])assert.equal(owns(s,id),false)
  t.done++;s.things.pop();wall(s,null)
  s.things.push({...structuredClone(t),id:'second',x:-14,big:.6})
  advance(s,dt,{},drive)
  assert.equal(d.physics,'loading')
  assert.equal(owns(s,'car'),true)
  await ready(s);run(s,1)
  const a=diagnostics(s)
  assert.equal(a.imports,1);assert.equal(a.version,'0.21.0')
  assert.equal(a.machines,2)
  assert.equal(Object.keys(d.body).length,5)
  assert.equal(Object.keys(d.pose).length,t.parts.length)
  s.things.pop();run(s,1)
  assert.equal(diagnostics(s).bodies,a.bodies-5)
  s.things.shift();advance(s,dt,{},drive)
  assert.equal(diagnostics(s).colliders,0)
  assert.equal(diagnostics(s).bodies,0)
  assert.deepEqual(sample(s),{})
})

test('two 0.1 N·m motors at 20 rad/s, 2 kg, 0.6 m, 60 mm tyres, μ=0.8',async()=>{
  const off=rig(),on=rig(),up=rig(t=>{t.parts.find(p=>p.id==='base').at[1]=-.1})
  await ready(on.s)
  near(on.t.parts.reduce((n,p)=>n+partSpec(p).kg,0),2,1e-6)
  near(on.t.parts.find(p=>p.id==='base').size[2],.6,1e-6)
  for(const p of on.t.parts.filter(p=>p.kind==='wheel')){
    near(p.size[1]/2,.06,1e-6);near(partSpec(p).ratings.grip,.8,1e-6)
  }
  run(off.s,180,{})
  let last
  run(on.s,180,drive,()=>{
    const p=on.d.pose.rl,q=[p.qx,p.qy,p.qz,p.qw]
    near(Math.hypot(...q),1,1e-6)
    if(last)assert.ok(q.reduce((n,v,i)=>n+v*last[i],0)>0)
    last=q
  })
  run(up.s,180)
  const drift=Math.hypot(off.t.x+16,off.t.z-4),travel=4-on.t.z,lifted=Math.hypot(up.t.x+16,up.t.z-4)
  console.log('180 steps (m) idle, powered, wheels raised',drift,travel,lifted)
  assert.ok(drift<.02&&travel>1&&lifted<.02)
  const q=sample(up.s).car
  assert.ok(q.ml.radSec>18&&q.mr.radSec< -18)
  assert.equal(q.rl.contact,false)
  assert.equal(on.t.v,2);assert.ok(on.t.speedMps>1)
})

test('installed firmware and a matching joystick channel propel the actual rig',async()=>{
  const {s,t,d}=rig()
  await ready(s)
  const before=d.chargeJ.bat
  run(s,180,'radio')
  const q=sample(s).car
  console.log('radio travel (m), terminal speed (m/s)',4-t.z,t.speedMps)
  assert.ok(4-t.z>1&&q.ml.radSec>15&&q.mr.radSec< -15)
  assert.ok(d.chargeJ.bat<before)
  assert.equal(d.faults.length,0)
  assert.deepEqual(t.does,[])
})

function steering(t){
  const c=carData()
  c.links=c.links.filter(l=>!['al.mount','ar.mount'].includes(l.b))
  for(const [side,k] of [['l',-1],['r',1]]){
    c.parts.push({id:'servo'+side,kind:'servo',at:[k*.11,-.025,-.2],size:'medium'},
      {id:'yoke'+side,kind:'frame',at:[k*.128,.006,-.2],size:[.052,.012,.03],params:{kg:.055}})
    c.links.push({a:'base.mount',b:'servo'+side+'.mount'},{a:'servo'+side+'.shaft',b:'yoke'+side+'.mount'},
      {a:'yoke'+side+'.mount',b:'a'+side+'.mount'},{a:'rx.out2',b:'servo'+side+'.in'},
      {a:'bat.plus',b:'servo'+side+'.plus'},{a:'bat.minus',b:'servo'+side+'.minus'})
  }
  const {parts,links}=checkAssembly(c)
  Object.assign(t,{parts,links,done:parts.length})
}
test('mirrored steering pivots turn in opposite directions',async()=>{
  const yaw=[]
  for(const angleRad of [-.28,.28]){
    const {s,t}=rig(steering),servo={angleRad,maxNm:.15}
    await ready(s)
    run(s,180,{car:{...drive.car,servol:servo,servor:servo}})
    near(sample(s).car.servol.angleRad,angleRad,.05)
    yaw.push(t.yaw)
  }
  console.log('steering yaw (rad)',...yaw)
  assert.ok(yaw[0]>.1&&yaw[1]<-.1)
})

test('lateral joystick input steers both wired servos while firmware drives the rear tyres',async()=>{
  const yaw=[]
  for(const x of [-.25,.25]){
    const {s,t,d}=rig(steering)
    await ready(s)
    assert.ok(setControl(s,'remote','joy',{x,y:1}).ok)
    run(s,180,'radio')
    assert.equal(d.signals.rx.out2,x)
    assert.equal(d.signals.u.out,1)
    for(const side of ['l','r'])near(sample(s).car['servo'+side].angleRad,x*Math.PI/3,.05)
    yaw.push(t.yaw)
  }
  console.log('radio steering yaw (rad)',...yaw)
  assert.ok(yaw[0]>.1&&yaw[1]<-.1)
})

test('doubling ballast reduces acceleration, less grip increases slip, a 10° climb costs distance',async()=>{
  const flat=rig(),heavy=rig(t=>{t.parts[0].params.kg*=2})
  const ice=rig(t=>{for(const p of t.parts)if(p.kind==='wheel')p.params={grip:.025}})
  const hill=rig((t,s)=>{
    const h=8*Math.tan(Math.PI/18)
    s.forms=[{id:'up',shape:'ramp',x:t.x,z:2,y:h/2,w:4,h,d:8}]
    s.items.car.y=t.y=h/4+.05
  })
  await ready(flat.s)
  for(const r of [flat,heavy,ice,hill]){
    r.slip=0
    run(r.s,180,drive,(q,i)=>{
      if(i===14)r.accel=r.t.speedMps/.25
      if(i<35)r.slip+=q.rl.slipMps/35
    })
  }
  console.log('acceleration (m/s²) normal/heavy',flat.accel,heavy.accel,'slip (m/s) normal/ice',flat.slip,ice.slip,'uphill (m)',4-hill.t.z)
  assert.ok(heavy.accel>0&&heavy.accel<flat.accel*.9)
  assert.ok(ice.slip>flat.slip+.2)
  assert.ok(hill.t.z>flat.t.z+.5)
})

function wall(s,kind){
  s.grid??=freshGrid()
  for(const x of [-33,-32])put(s,x,0,4,kind?[kind]:null)
}
test('live block edits, wall contact within 1 cm, impact, stall, loss of power and recovery',async()=>{
  const {s,t,d}=rig()
  await ready(s);run(s,10)
  wall(s,'stone')
  let front=Infinity,peak=0
  run(s,170,drive,q=>{
    const {z,qw,qx,qy,qz}=d.pose.base
    const extent=.14*Math.abs(2*(qx*qz-qw*qy))+.02*Math.abs(2*(qy*qz+qw*qx))+.30*Math.abs(1-2*(qx*qx+qy*qy))
    front=Math.min(front,z-extent)
    peak=Math.max(peak,...Object.values(q).map(p=>p.impactN||0))
  })
  console.log('wall clearance (m), peak (N)',front-2.5,peak)
  near(front,2.5,.01)
  assert.ok(peak>10&&sample(s).car.ml.stall)
  near(sample(s).car.ml.loadNm,.1,.001)
  assert.ok(index(s).changed.has('-32,0,4'))
  run(s,2,{})
  assert.equal(sample(s).car.ml.loadNm,0)
  wall(s,null);run(s,90)
  assert.ok(t.z<2);assert.ok(!sample(s).car.ml.stall)
})

test('a second free chassis receives the collision impulse without interpenetration',async()=>{
  const {s,t}=rig(),other={...structuredClone(t),id:'other',z:2.5,big:.6}
  s.things.push(other);await ready(s)
  let gap=Infinity
  run(s,180,drive,()=>{gap=Math.min(gap,t.z-other.z)})
  assert.ok(other.z<2&&gap>.59)
})

test('unlocking the Egg removes the door from the live contact world',async()=>{
  const {s,t}=rig((t,s)=>{
    Object.assign(t,{x:0,z:5.8,yaw:Math.PI});Object.assign(s.items.car,{x:0,z:5.8});s.locked=true
  })
  await ready(s);run(s,120)
  near(t.z,6.65,.01)
  s.locked=false;run(s,120)
  assert.ok(t.z>8)
})

test('fixed ticks, pause, hand ownership, release velocity once, storage and disposal',async()=>{
  const {s,t,d}=rig()
  await ready(s);run(s,12)
  const before=JSON.stringify(d.body)
  s.paused=true;advance(s,dt,{},drive);s.paused=false
  advance(s,0,{},drive);advance(s,5,{},drive);advance(s,dt/2,{},drive)
  assert.equal(JSON.stringify(d.body),before)
  advance(s,dt/2,{},drive);assert.notEqual(JSON.stringify(d.body),before)
  const p=s.people.Leo,item=s.items.car
  p.held='car';Object.assign(item,{x:-14,y:1,z:5})
  run(s,2)
  near(d.pose.base.y,1.05,.002);near(t.x,-14,.002);assert.equal(d.physics,'held')
  item.z-=.025;run(s,1)
  p.held=null;run(s,1,{})
  near(item.vz,-1.5,.03);assert.ok(item.vy<-.1)
  run(s,2,{});near(item.vz,-1.5,.03);assert.ok(item.vy<-.4)
  p.pocket='car';run(s,1,{})
  assert.equal(d.physics,'stored');assert.equal(diagnostics(s).bodies,0)
  p.pocket=null;run(s,1,{})
  assert.equal(d.physics,'running')
  dispose(s);dispose(s)
  assert.deepEqual(sample(s),{});assert.equal(diagnostics(s).bodies,0)
})

test('plain JSON reload resumes all five bodies from measured poses and velocity',async()=>{
  const {s,t,d}=rig()
  await ready(s);run(s,80)
  const copy=JSON.parse(JSON.stringify(s));worlds.add(copy)
  assert.deepEqual(copy.work.devices.car.body,d.body)
  run(copy,1)
  near(copy.things[0].z,t.z-t.speedMps*dt,.003)
  assert.equal(diagnostics(copy).machines,1)
  assert.equal(diagnostics(s).machines,1)
  dispose(s);run(copy,30)
  assert.ok(copy.things[0].z<t.z-.4)
})

test('reject damaged poses and links without disabling a neighbouring mechanism',async()=>{
  const {s,t}=rig()
  for(const id of ['badPose','badWire'])s.things.push({...structuredClone(t),id,big:.6,x:-13})
  device(s,'badPose').body.al={x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:0}
  s.things.at(-1).links.push({a:'ml.shaft',b:'missing.a'})
  await ready(s);run(s,90)
  assert.ok(t.z<3)
  for(const id of ['badPose','badWire']){
    const d=s.work.devices[id]
    assert.equal(d.physics,'error')
    assert.ok(d.physicsFaults[0].text.length>0)
  }
  assert.equal(diagnostics(s).machines,1)
})

test('range excludes the whole machine, static custom holes pass rays, tilt follows the part',async()=>{
  const {s,d}=rig((t,s)=>{
    t.parts.push({id:'eyes',kind:'distance',size:[.04,.024,.025],at:[0,.03,-.275],rot:[0,0,0]},
      {id:'level',kind:'tilt',size:[.03,.017,.024],at:[0,.03,.25],rot:[10,0,0]})
    t.links.push({a:'base.mount',b:'eyes.mount'},{a:'base.mount',b:'level.mount'});t.done=t.parts.length
    s.work.shelf.tunnel={root:'hole',nodes:[{id:'outer',op:'box',size:[2,.6,.4]},
      {id:'bore',op:'box',size:[.8,.4,.6]},{id:'hole',op:'cut',a:'outer',b:'bore'}]}
    s.forms=[{id:'f1',shape:'custom',ref:'tunnel',x:t.x,y:.12,z:3,w:2,h:.6,d:.4}]
    wall(s,'stone')
  })
  await ready(s);run(s,10,{})
  near(sample(s).car.eyes.distanceM,1.2125,.01)
  near(sample(s).car.level.tiltRad,10*Math.PI/180,.01)
  s.forms[0]={...s.forms[0],x:-16.6};s.formRev=1
  run(s,2,{});near(sample(s).car.eyes.distanceM,.5125,.025)
  assert.deepEqual(d.physicsFaults,[])
})

test('a movable custom part keeps its bore open between convex pieces',async()=>{
  const {s}=rig((t,s)=>{
    s.work.shelf.tunnel={kind:'solid',data:{root:'hole',nodes:[{id:'outer',op:'box',size:[2,.6,.4]},
      {id:'bore',op:'box',size:[.8,.4,.6]},{id:'hole',op:'cut',a:'outer',b:'bore'}]}}
    const gate=checkAssembly({size:'table',parts:[
      {id:'portal',kind:'custom',ref:'tunnel',at:[0,0,0],size:[.6,.3,.2],params:{kg:1}},
      {id:'hub',kind:'motor',at:[.22,0,0]}],links:[{a:'portal.mount',b:'hub.mount'}]},s.work.shelf)
    s.things.push({id:'gate',x:t.x,y:0,z:3,v:2,yaw:0,done:2,big:.6,...gate})
    for(const [id,x] of [['eye',0],['edge',.16]]){
      t.parts.push({id,kind:'distance',size:[.04,.024,.025],at:[x,.07,-.275],rot:[0,0,0]})
      t.links.push({a:'base.mount',b:id+'.mount'})
    }
    t.done=t.parts.length
    wall(s,'stone')
  })
  await ready(s);run(s,10,{})
  assert.equal(s.work.devices.gate.physics,'running')
  near(sample(s).car.eye.distanceM,1.2125,.01)
  near(sample(s).car.edge.distanceM,.6125,.01)
})
