// Experimental fixtures only. No builder, design or program is installed in a world.
import test from 'node:test'
import assert from 'node:assert/strict'
import {checkAssembly,device,runDevices,setControl,parts,partSpec,replacePart} from '../web/circuits.js'
import {airTemperature} from '../web/clock.js'
import {advance,ready,dispose,sample} from '../web/mechanics.js'
import {radioSend,radioListen} from '../web/radio.js'
import {apply} from '../web/workshop.js'
import {makeRig} from './rig.js'
import {model} from '../web/machineMetal.js'
import {sheet,lines} from '../web/sheet.js'
function build(text,id='m',x=-16,z=4){
  const data={size:'big',parts:[],links:[]}
  for(const q of sheet(lines(text))){
    if(q.op==='add')data.parts.push({...q})
    else if(q.op==='connect')data.links.push({a:q.a,b:q.b})
    else if(q.op==='set')data.parts.find(p=>p.id===q.id).params={[q.key]:q.value}
    else Object.assign(data.parts.find(p=>p.id===q.id),q)
  }
  const {parts,links,faults}=checkAssembly(data)
  assert.deepEqual(faults,[])
  return {v:2,id,x,y:0,z,yaw:0,size:'big',done:parts.length,parts,links}
}
function world(...things){
  return {time:0,people:{},items:{},things,sky:{hour:12},grid:{cells:{},shots:[]}}
}
function run(s,steps=1){
  for(let i=0;i<steps;i++){s.time+=.1;runDevices(s,.1)}
  return device(s,'m').signals
}
async function motion(s,seconds){
  await ready(s)
  try{
    for(let i=0;i<Math.round(seconds*60);i++){
      s.time+=1/60
      advance(s,1/60,{},runDevices(s,1/60,sample(s)).drives)
      for(const d of Object.values(s.work?.devices||{}))assert.notEqual(d.physics,'error',JSON.stringify(d.physicsFaults))
    }
  }finally{dispose(s)}
}
const cell='add b battery;'
const drive=cell+'add k lever;add m motor;power b k m;connect k to m;'
test('1 fan spins, and disconnecting the battery stops thrust',()=>{
  const s=world(build(cell+'add air fan;connect b to air'))
  assert.ok(run(s).air.thrustN>0)
  device(s,'m').chargeJ.b=0
  assert.equal(run(s).air.thrustN,0)
})
test('2 twilight lamp uses the actual Python chip on a daylight sensor',()=>{
  const s=world(build(cell+'add sun light;add u chip;add lamp1 lamp;power b sun u lamp1;connect sun to u;connect u to lamp1'))
  device(s,'m').firmware.u={text:"def tick():\n    write('out', value('sun') < 0.3)"}
  assert.equal(run(s,6).lamp1.lit,0)
  s.sky.hour=0
  assert.equal(run(s,4).lamp1.lit,1)
})
test('3 handheld radio steers a four-wheel car through real ground contact',async()=>{
  const s=makeRig(),t=s.things[0]
  Object.assign(s.items.car,{x:-16,z:4});Object.assign(t,{x:-16,z:4})
  await motion(s,1.35)
  assert.ok(Math.hypot(t.x+16,t.z-4)>.12)
})
test('4 crane hoists a hook, then overload stops the drum',()=>{
  const s=world(build(drive+'add w winch;add h hook;connect m to w;connect w to h'))
  setControl(s,'m','k',1)
  assert.ok(run(s,5).w.ropeM<1)
  s.things[0].parts.find(p=>p.id==='w').params={loadKg:5}
  run(s)
  assert.ok(device(s,'m').faults.some(f=>f.code==='overload'))
})
test('5 pump delivers tank water to sprinkler through a throttled valve',()=>{
  const s=world(build(cell+'add t tank;add p pump;add v valve open .2;add hose pipe;add rain sprinkler;power b p v;connect t to p;connect p to hose;connect hose to v;connect v to rain'))
  const q=run(s,10)
  assert.ok(q.rain.flowLps>0&&q.rain.flowLps<.028)
  assert.ok(Math.abs(.8-q.t.litres-q.rain.flowLps)<1e-6)
})
test('6 four independent rotors lift a balanced drone, reversed pitch reports down',async()=>{
  let text='frame deck .39 .012 .39;add k switch on deck top'
  let i=0
  for(const x of [-.155,.155])for(const z of [-.155,.155]){
    const j=++i
    text+=';add b'+j+' battery on deck top '+x/2+' '+z/2+' kg .082;add m'+j+' smallMotor on deck top '+x+' '+z+' rot 0 0 90;add r'+j+' rotor;snap m'+j+' r'+j+';power b'+j+' m'+j+';connect k to m'+j
  }
  const s=world(build(text+';power b1 k'))
  setControl(s,'m','k',1)
  const q=run(s,3)
  assert.ok(q.r1.liftN*4>device(s,'m').massKg*9.81)
  await motion(s,.5)
  assert.ok(s.things[0].y>.03,'must physically leave the ground')
  s.things[0].parts.find(p=>p.id==='r1').params={pitch:-1}
  assert.ok(run(s).r1.liftN<0)
  assert.ok(device(s,'m').faults.some(f=>f.code==='down'))
})
test('7 boat displaces pond water, a submerged screw provides forward thrust',async()=>{
  const t=build('frame f .21 .01 .24;add b battery on f top 0 -.04 kg .08;add k lever on f top .064 0;add a float size .076 .06 .1 on f bottom -.064 -.068;add d float size .076 .06 .1 on f bottom .064 -.068;add e float size .076 .06 .1 on f bottom -.064 .068;add g float size .076 .06 .1 on f bottom .064 .068;add m smallMotor 0 -.069 .09 yaw -90;mount f m;add p propeller size .01 .052 .052;snap m p;power b k m;connect k to m','m',17,8)
  const s=world(t)
  setControl(s,'m','k',.25)
  await motion(s,1)
  const d=device(s,'m')
  assert.ok(d.pose.a.y>.04&&d.pose.a.y<.12)
  assert.ok(d.signals.p.thrustN>0)
  assert.ok(t.z>8.001,JSON.stringify([t.z,d.pose.p,d.signals.p,d.body.f]))
})
test('8 electric lift raises a constrained platform instead of changing a counter',async()=>{
  const s=world(build('frame base .24 .04 .24;add b battery on base top .064 0;add p electricPiston 0 .079 0 rot 0 0 90;mount base p;frame tray .08 .01 .08 0 .136 0;connect p to tray;power b p'))
  await motion(s,1.5)
  const d=device(s,'m')
  assert.ok(d.pose.tray.y-d.pose.base.y>.17)
})
test('9 a local radio opens a servo door and a wall attenuates the signal',async()=>{
  const s=world(build('frame base .32 .024 .28;set base kg 3;add b battery on base top -.084 -.08;add r receiver on base top .1 -.08 channel 8 rangeM 10;add hinge1 servo on base top;frame door .13 .09 .012 .064 .107 0;connect hinge1.shaft to door.mount;power b r hinge1;connect r to hinge1'))
  const tx=build('add cell battery;add pad remote channel 8;power cell pad','tx',-8,4)
  s.things.push(tx)
  setControl(s,'tx','pad',{x:0,y:1})
  run(s,3)
  assert.ok(runDevices(s,.1).drives.m.hinge1.angleRad>1)
  await motion(s,.6)
  assert.ok(Math.abs(device(s,'m').pose.door.qy)>.25)
  for(const z of [7,8])s.grid.cells['-22,0,'+z]=['stone',0]
  assert.equal(run(s,2).r.out,0)
  assert.ok(device(s,'m').faults.some(f=>f.code==='loss'))
})
test('10 windmill transfers shaft power to a depleted cell and stops in still air',()=>{
  const s=world(build(cell+'add w windWheel;add g generator;snap w g;power g b'))
  const d=device(s,'m');d.chargeJ.b=0
  s.sky.windMps=6;run(s,8)
  assert.ok(d.chargeJ.b>.5)
  s.sky.windMps=0;run(s,2)
  const before=d.chargeJ.b;run(s,2)
  assert.equal(d.chargeJ.b,before)
})
test('fuse isolates its branch while a separate load stays live',()=>{
  const s=world(build(cell+'add f fuse limitA .1;add a bulb;add y strip;power b y;wire b.plus f.a;wire f.b a.plus;wire b.minus a.minus'))
  const q=run(s,3)
  assert.ok(q.y.lit>0&&!q.a.powered&&device(s,'m').damage.f)
  assert.ok(replacePart(s,'m','f').ok)
})
test('chip messages reach a phone and a reply reaches a second chip on one channel',()=>{
  const s=world(build(cell+'add u chip;add t transmitter channel 4;add r receiver channel 9;power b u t r;connect u to t;connect r to u'))
  device(s,'m').firmware.u={text:"def tick():\n    transmit(message() or 'ready')"}
  run(s,4)
  const pos={x:-12,y:0,z:4}
  assert.equal(radioListen(s,pos,4).text,'ready')
  assert.ok(radioSend(s,pos,9,'echo').ok)
  run(s,3)
  assert.equal(radioListen(s,pos,4).text,'echo')
  run(s,2);assert.equal(radioListen(s,pos,4).text,'ready')
})
test('gear ratio reduces speed and increases torque, sheet stand leaves no device',()=>{
  const s={},edit=text=>apply(s,'You',{rev:s.work?.drafts?.You?.rev??0,ops:[{op:'sheet',text}]})
  const out=edit('new assembly reduction;'+drive+'add g gear ratio 3;snap m g.a;add p propeller;snap g.b p;stand k 1;save')
  assert.ok(out.ok,out.text);assert.match(out.text,/g radSec=-6.66667 torqueNm=0.282/)
  assert.deepEqual(s.work.devices,{})
  const r=edit('new assembly base big;insert a1 L -.16 0 0 .8;insert a1 R .16 0 0 .8;scale all .9;finish L_g brass;copy L_b spare 0 .2 0;mirror spare pair x;test;save;build')
  assert.ok(r.ok,r.text)
  assert.equal(r.job.thing.parts.length,12)
  assert.ok(r.job.thing.links.some(l=>l.a==='R_g.b'&&l.b==='R_p.shaft'))
  assert.equal(r.job.thing.parts.find(p=>p.id==='L_g').material,'brass')
})
test('all stock parts have finite dimensions, mass, port offsets, geometry and normals',()=>{
  for(const kind of Object.keys(parts)){
    const spec=partSpec({kind})
    assert.ok(spec.kg>0)
    for(const p of Object.values(spec.ports))assert.ok(p.at.every((x,i)=>Math.abs(x)<=spec.size[i]/2+1e-6))
    if(kind==='custom')continue
    const g=model(kind,spec)
    for(const k of ['position','normal'])assert.ok(g.attributes[k].array.every(Number.isFinite),kind)
    g.dispose()
  }
})
test('preview is reversible, snap commits and a failed sheet keeps the old revision',()=>{
  const s={}
  const edit=(text,rev)=>apply(s,'You',{rev,ops:[{op:'sheet',text}]})
  assert.ok(edit('new assembly press;add m motor;add p propeller .2 0 0',0).ok)
  const draft=structuredClone(s.work.drafts.You)
  const preview=edit('preview m p',1)
  assert.ok(preview.ok,preview.text)
  assert.deepEqual(s.work.drafts.You,draft)
  assert.notDeepEqual(s.screen.work.parts[1].at,draft.data.parts[1].at)
  assert.ok(edit('snap m p',1).ok)
  assert.ok(!edit('add g gear; snap m g.a',2).ok)
  assert.equal(s.work.drafts.You.data.parts.length,2)
})
test('solar generation, lead, board, voltage, edge count, memory and thermal feedback',()=>{
  const s=world(build('add sun solar;add b battery;add meter voltmeter;add k switch;add l lead;add bus breadboard;add n counter;add mem memory;add hot heater;add temp temperature;power sun b;power b k meter n mem hot temp;connect k to l;connect l to bus;connect bus to n;connect n to mem;wire k.out mem.in2'))
  const d=device(s,'m')
  d.chargeJ.b=500
  setControl(s,'m','k',1)
  const q=run(s,8)
  assert.equal(q.meter.out,6);assert.equal(q.n.out,1);assert.equal(q.mem.out,1)
  assert.ok(q.temp.out>airTemperature(s)&&q.sun.amps>.6)
  setControl(s,'m','k',0);run(s,5)
  setControl(s,'m','k',1);assert.equal(run(s,6).n.out,2)
  s.sky.hour=0;assert.equal(run(s).sun.availableA,0)
})
test('tank contents count towards mass, centre of mass and saved remaining volume',()=>{
  const s=world(build('add t tank .1 0 0;add drain tap;add f frame -.1 0 0;connect t to drain'))
  run(s,2)
  const d=device(s,'m'),mass=d.massKg,centre=d.centreM[0]
  assert.ok(mass>1&&centre>0)
  const copy=JSON.parse(JSON.stringify(s))
  run(copy,8)
  const after=device(copy,'m')
  assert.ok(after.massKg<mass&&after.centreM[0]<centre&&after.litres.t<d.litres.t)
})
test('camera sends an 8 by 8 occupancy image and a colour probe reads the near item',()=>{
  const s=world(build(cell+'add eye camera;add color colour;add screen1 pixels;power b eye color screen1;connect eye to screen1'))
  s.items.cube={x:-16,y:0,z:3,color:'#4070af'}
  const q=run(s,3)
  assert.equal(q.eye.subject,'cube')
  assert.match(q.screen1.text,/^[01]{64}$/);assert.match(q.screen1.text,/1/)
  assert.equal(q.color.out,0x4070af)
  s.items.cube.hidden=true
  assert.equal(run(s,2).screen1.text,'0'.repeat(64))
})
test('stopped equipment gives useful stand diagnostics without dispensing material',()=>{
  const s=world(build(cell+'add p printerHead;add h hopper;add k switch;power b p h k;connect k to h'))
  const q=run(s,4)
  assert.equal(q.p.printedG,0)
  assert.ok(device(s,'m').faults.some(f=>f.code==='feed'))
  setControl(s,'m','k',1)
  assert.ok(run(s,4).p.printedG>0)
  const bad=checkAssembly({parts:[{id:'fan1',kind:'rotor'},{id:'tap1',kind:'tap'}],links:[]})
  assert.deepEqual(bad.faults.map(f=>f.code),['uncoupled','dry'])
})
