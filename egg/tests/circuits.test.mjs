import test from 'node:test'
import assert from 'node:assert/strict'
import {parts,partSpec,checkAssembly,device,runDevices,resetDevices,setControl,transfer,replacePart,isMachine} from '../web/circuits.js'
import {checkThing,powers} from '../web/things.js'
import {gadgets,spawnThing} from '../web/kits.js'
import {freshGrid,put} from '../web/grid.js'
import {hooks} from '../web/power.js'
import {program,runProgram,settleDesign} from '../web/chips.js'
import {inside} from '../web/forms.js'
import {makeRig,carData,remoteData,firmware} from './rig.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
const disconnect=(t,pin)=>{t.links=t.links.filter(({a,b})=>a!==pin&&b!==pin)}
const hasFault=(r,id,part,code,pin)=>r.faults[id].some(f=>f.part===part&&f.code===code&&(!pin||f.port===pin)&&f.text)
const connect=(t,a,b)=>t.links.push({a,b})
const piece=(t,id)=>t.parts.find(p=>p.id===id)
const add=(t,id,kind,at=[0,0,0])=>{t.parts.push({id,kind,at});t.done=t.parts.length}
function load(t,id,kind){
  add(t,id,kind)
  for(const pin of ['plus','minus'])connect(t,'bat.'+pin,id+'.'+pin)
}
const rated={car:{ml:{radSec:20,loadNm:.09},mr:{radSec:-20,loadNm:.09}}}

test('catalogue has all part kinds, scaled sizes, measured mass, positions and axes',()=>{
  const kinds='frame wheel axle motor servo battery chip receiver transmitter usbPlug usbSocket usbStick usbCable button lever joystick slider lamp speaker screen distance tilt custom'.split(' ')
  for(const kind of kinds){
    let last=0
    for(const size of ['small','medium','large']){
      const spec=partSpec({id:'p',kind,size})
      assert.deepEqual(spec.size,parts[kind].sizes[size])
      assert.ok(spec.kg>last);last=spec.kg
      assert.ok(spec.ratings.A>=0)
      for(const port of Object.values(spec.ports)){
        close(Math.hypot(...port.axis),1)
        assert.ok(port.type&&port.dir&&port.limits)
        assert.ok(port.at.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=spec.size[i]/2+1e-9))
      }
    }
  }
  const original=carData(),saved=structuredClone(original),checked=checkAssembly(original)
  assert.deepEqual(original,saved)
  assert.deepEqual(checked.faults,[])
  close(checked.parts.reduce((n,p)=>n+partSpec(p).kg,0),2)
  assert.deepEqual(checkAssembly({...original,...checked}),checked)
  assert.equal(checkAssembly({parts:[{id:'part',kind:'custom',ref:'a1'}],links:[]},{a1:{kind:'assembly'}}).parts[0].ref,'a1')
  assert.throws(()=>checkAssembly({parts:[{id:'piece',kind:'custom',ref:'missing'}],links:[]}),/missing/)
})

test('type, polarity, singular socket, shaft alignment and limits report the exact pin',()=>{
  for(const [code,change] of [
    ['pin',a=>connect(a,'bat.left','ml.plus')],['duplicate',a=>connect(a,'u.out','ml.in')],
    ['type',a=>connect(a,'bat.minus','ml.in')],['occupied',a=>connect(a,'u.out2','ml.in')],
    ['fit',a=>{piece(a,'fl').at[1]+=.01}],['fit',a=>{piece(a,'mr').rot=[0,90,0]}],
    ['size',a=>{piece(a,'fl').size=[.01,.1,.12]}],['size',a=>{a.size='hand'}],
    ['id',a=>{piece(a,'u').id='constructor'}],['params',a=>{piece(a,'rx').params.channel=0}],
    ['position',a=>{piece(a,'mr').at[1]=Infinity}],['legacy',a=>{a.does=['drive']}]
  ]){
    const a=carData();change(a)
    assert.throws(()=>checkAssembly(a),e=>e.code===code&&typeof e.port==='string')
  }
  const a=carData()
  disconnect(a,'ml.minus');disconnect(a,'ml.plus')
  connect(a,'ml.minus','bat.plus');connect(a,'ml.plus','bat.minus')
  assert.ok(checkAssembly(a).faults.some(f=>f.part==='ml'&&f.port==='plus'&&f.code==='polarity'))
})

test('independent batteries, powered USB firmware, radio, two motors and fixed samples',()=>{
  const s=makeRig(),car=device(s,'car'),remote=device(s,'remote')
  assert.equal(car.firmware.u.text,firmware)
  assert.equal(remote.signals.joy.y,1)
  assert.equal(car.signals.rx.out,1)
  assert.equal(car.signals.u.out2,-1)
  const start=car.chargeJ.bat,r=runDevices(s,.099,rated)
  close(r.drives.car.ml.radSec,20);close(r.drives.car.mr.radSec,-20)
  close(r.drives.car.ml.maxNm,.1);close(car.chargeJ.bat,start)
  runDevices(s,.001,rated)
  const used=start-car.chargeJ.bat
  assert.ok(used>0);close(used,car.signals.bat.amps*.6)
  assert.ok(setControl(s,'remote','joy',{x:.7,y:-.3}).ok)
  assert.match(setControl(s,'remote','joy',{x:2,y:0}).text,/x=2/)
  const out=runDevices(s,.5)
  close(out.drives.car.ml.radSec,-6);close(out.signals.car.rx.out2,.7)
  assert.doesNotMatch(JSON.stringify(s.things),/write\(|def tick/)
  console.log('measured at 0.09 N m per side',used.toFixed(4),'J / 100 ms')
})

test('unmatched channels, range, interference and unpowered transmitters lose the packet',()=>{
  for(const [reason,change] of [
    ['loss',s=>{piece(s.things[1],'tx').params.channel=9}],
    ['loss',s=>{s.items.remote.x+=100}],
    ['loss',s=>disconnect(s.things[1],'tx.minus')],
    ['loss',s=>{s.items.remote.hidden=9e12}],
    ['collision',s=>{s.things.push({...structuredClone(s.things[1]),id:'other'})}]
  ]){
    const s=makeRig();change(s)
    const r=runDevices(s,.5)
    assert.ok(hasFault(r,'car','rx',reason,'out'));close(r.signals.car.rx.out,0);close(r.drives.car.ml.radSec,0)
  }
  const s=makeRig()
  s.things.reverse();s.things[1].parts.reverse()
  close(runDevices(s,.4).drives.car.ml.radSec,20)
})

test('open return stops drive, sag reduces torque, shaft load costs energy and stall is measured',()=>{
  const s=makeRig(),car=s.things[0]
  disconnect(car,'ml.minus')
  let r=runDevices(s,.1)
  assert.equal(r.drives.car.ml,undefined);assert.ok(hasFault(r,'car','ml','open','minus'))
  assert.equal(r.signals.car.ml.minus,null);close(r.signals.car.ml.plus,6);close(r.signals.car.ml.amps,0)
  connect(car,'ml.minus','bat.minus');piece(car,'bat').size='small'
  r=runDevices(s,.1,rated)
  assert.ok(hasFault(r,'car','bat','sag','plus'))
  const torque=r.drives.car.ml.maxNm,volts=r.signals.car.ml.plus
  assert.ok(torque>0&&torque<.1);close(torque,.1*volts/6)
  console.log('sag',volts.toFixed(3),'V,',torque.toFixed(4),'N m')
  r=runDevices(s,.2,{car:{ml:{radSec:0,loadNm:.1},mr:{radSec:0,loadNm:.1}}})
  assert.ok(hasFault(r,'car','ml','stall','shaft'))
  const loss=(sensors)=>{const s=makeRig(),d=device(s,'car'),a=d.chargeJ.bat;runDevices(s,1,sensors);return a-d.chargeJ.bat}
  assert.ok(loss(rated)>loss({car:{ml:{radSec:20,loadNm:0},mr:{radSec:-20,loadNm:0}}}))
})

test('loss of a driver, storage and reset clear outputs and do not restore held controls',()=>{
  const s=makeRig(),car=s.things[0],d=device(s,'car')
  disconnect(car,'u.minus')
  let r=runDevices(s,.1)
  close(r.drives.car.ml.radSec,0);assert.ok(!r.signals.car.u.powered)
  connect(car,'u.minus','bat.minus');close(runDevices(s,.5).drives.car.ml.radSec,20)
  disconnect(car,'ml.in')
  r=runDevices(s,.1);assert.equal(r.drives.car.ml,undefined);assert.ok(hasFault(r,'car','ml','signal','in'))
  connect(car,'u.out','ml.in');close(runDevices(s,.2).drives.car.ml.radSec,20)
  s.items.car.hidden=9e12
  r=runDevices(s,.01);assert.equal(r.drives.car,undefined);assert.deepEqual(d.signals,{})
  delete s.items.car.hidden;close(runDevices(s,.5).drives.car.ml.radSec,20)
  resetDevices(s)
  assert.deepEqual(device(s,'remote').controls,{})
  assert.deepEqual(d.signals,{})
  assert.deepEqual(runDevices(s,.01).drives,{})
  assert.equal(d.firmware.u.text,firmware)
  close(runDevices(s,.6).drives.car.ml.radSec,0)
})

test('voltage follows actual net polarity, sag and the last joules in the battery',()=>{
  const s=makeRig(),car=s.things[0]
  disconnect(car,'u.minus');disconnect(car,'u.plus')
  connect(car,'u.minus','bat.plus');connect(car,'u.plus','bat.minus')
  piece(car,'bat').size='small'
  const r=runDevices(s,.1,rated),q=r.signals.car
  assert.ok(!q.u.powered&&q.bat.plus>0&&q.bat.plus<6)
  close(q.u.plus-q.u.minus,-q.bat.plus)
  assert.ok(r.faults.car.some(f=>f.code==='polarity'&&f.text.includes(String(Number((-q.bat.plus).toFixed(4))))))
  device(s,'car').chargeJ.bat=.001
  const last=runDevices(s,.1,rated)
  close(last.signals.car.bat.chargeJ,0);assert.ok(last.signals.car.bat.plus<.1)
  assert.deepEqual(runDevices(s,.1).drives.car,{})
})

test('a short heats gradually and damage survives disconnection, reset and serialization',()=>{
  let s=makeRig()
  connect(s.things[0],'bat.plus','bat.minus')
  let r=runDevices(s,.1)
  assert.ok(hasFault(r,'car','bat','short','plus'));assert.equal(device(s,'car').damage.bat,undefined)
  assert.deepEqual(r.drives.car,{})
  r=runDevices(s,.4)
  assert.ok(hasFault(r,'car','bat','smoke','plus'));assert.ok(r.signals.car.bat.smoke)
  s.things[0].links.pop();resetDevices(s)
  s=JSON.parse(JSON.stringify(s));r=runDevices(s,.5)
  assert.ok(r.signals.car.bat.smoke&&device(s,'car').damage.bat)
  assert.deepEqual(r.drives.car,{})
  assert.ok(replacePart(s,'car','bat').ok)
  assert.ok(setControl(s,'remote','joy',{x:0,y:1}).ok);r=runDevices(s,.5)
  close(r.drives.car.ml.radSec,20);assert.equal(r.signals.car.bat.smoke,undefined)
  assert.equal(replacePart(s,'car','bat').ok,false)
})

test('USB cable, adapter, ejectable stick, reach and compile checks preserve last good firmware',()=>{
  const s=makeRig(),car=s.things[0],d=device(s,'car')
  const old=structuredClone(d.firmware.u)
  const copy=(file='go',via='car.usb',target='car.u')=>transfer(s,'Leo',file,via,target)
  s.files.bad={text:'def tick(:\n    pass'}
  assert.match(copy('bad').text,/Line 1/);assert.deepEqual(d.firmware.u,old)
  s.items.car.x+=8;assert.match(copy().text,/m away/);s.items.car.x-=8
  disconnect(car,'u.usb');assert.match(copy().text,/cable path/)
  assert.deepEqual(d.firmware.u,old)
  add(car,'jack','usbSocket');add(car,'plug','usbPlug')
  connect(car,'usb.b','jack.usb');connect(car,'jack.wire','plug.wire');connect(car,'plug.usb','u.usb')
  assert.ok(copy().ok)
  disconnect(car,'u.usb')
  add(s.things[1],'stick','usbStick');s.files.stop={text:"write('out', 0)"}
  assert.ok(copy('stop','pc','remote.stick').ok)
  assert.match(copy('','remote.stick').text,/eject/)
  assert.ok(copy('','remote.stick','eject').ok)
  s.files.stop.text='bad bytes'
  s.items.remote.z+=8;assert.match(copy('','remote.stick').text,/m away/);s.items.remote.z-=8
  disconnect(car,'u.minus');assert.match(copy('','remote.stick').text,/needs power/)
  assert.deepEqual(d.firmware.u,old)
  connect(car,'bat.minus','u.minus');runDevices(s,.1)
  assert.ok(copy('','remote.stick').ok);assert.equal(d.firmware.u.text,"write('out', 0)")
  close(runDevices(s,.4).drives.car.ml.radSec,0)
})

test('away host uses the PC, same-file reflash restarts state and discards old outputs',()=>{
  const s=makeRig()
  s.people.You={x:42,y:0,z:0,away:true,hand:{x:42,y:1,z:1}}
  s.files.state={text:"n = 0\ndef tick():\n    global n\n    n += 1\n    write('out', n / 10)"}
  const flash=()=>transfer(s,'You','state','car.usb','car.u')
  assert.ok(flash().ok)
  close(runDevices(s,.5).signals.car.u.out,.4)
  assert.ok(flash().ok)
  close(runDevices(s,.1).drives.car.ml.radSec,0)
  close(runDevices(s,.1).signals.car.u.out,.1)
  s.items.car.x+=9;assert.match(flash().text,/m away/)
})

test('installed code uses only pins, has a time slice, bounded logs and VM limits',()=>{
  const s=makeRig(),d=device(s,'car')
  function install(text){
    s.files.p={text}
    assert.ok(transfer(s,'Leo','p','car.usb','car.u').ok)
    return runDevices(s,.4)
  }
  let r=install('while True:\n    print(7)')
  assert.equal(r.signals.car.u.state,'running');assert.equal(d.firmware.u.log.length,8)
  assert.ok(r.signals.remote.tx.powered)
  r=install('x = [1] * 257')
  assert.match(r.faults.car.find(f=>f.part==='u').text,/limit of 256/)
  r=install("place('lamp',0,0,0)")
  assert.ok(hasFault(r,'car','u','runtime'))
  r=install("write('wrong', 1)")
  assert.ok(hasFault(r,'car','u','runtime'))
  r=install('def tick():\n    send(receive() / 2)')
  close(r.drives.car.ml.radSec,10)
})

test('servo, sensor readings, scalar controls, lamp, screen and speaker use wired pins',()=>{
  const s=makeRig(),car=s.things[0]
  for(const kind of ['distance','tilt','servo','lamp','screen','speaker','button','slider','lever'])load(car,kind,kind)
  for(const [a,b] of [['slider.out','servo.in'],['button.out','lamp.in'],['u.out','screen.in'],['u.out','speaker.in']])connect(car,a,b)
  assert.ok(setControl(s,'car','button',1).ok&&setControl(s,'car','slider',-.5).ok)
  assert.equal(setControl(s,'car','button',-1).ok,false)
  s.files.sound={text:"def tick():\n    show('ready')\n    play(15)"}
  s.grid={shots:[]}
  assert.ok(transfer(s,'Leo','sound','car.usb','car.u').ok)
  const r=runDevices(s,.5,{car:{distance:{distanceM:2.3},tilt:{tiltRad:.125}}}),q=r.signals.car
  close(q.distance.out,2.3);close(q.tilt.out,.125)
  close(r.drives.car.servo.angleRad,-Math.PI/6);close(q.lamp.lit,1)
  assert.equal(q.screen.text,'ready');assert.equal(q.speaker.note,15)
  const shot=s.grid.shots.at(-1)
  assert.equal(shot.kind,'note');assert.equal(shot.value,15);assert.equal(shot.x,s.items.car.x)
})

test('device state remains plain JSON across sensor faults, errors, radio loss and resets',()=>{
  const s=makeRig()
  const check=()=>JSON.stringify(s.work.devices,(key,v)=>{
    assert.notEqual(v,undefined,key)
    if(typeof v==='number')assert.ok(Number.isFinite(v),key)
    if(v&&typeof v==='object')assert.ok(Array.isArray(v)||Object.getPrototypeOf(v)===Object.prototype,key)
    return v
  })
  check()
  const r=runDevices(s,.1,{car:{ml:{radSec:NaN,loadNm:Infinity}}})
  assert.ok(hasFault(r,'car','ml','sensor'));check()
  s.files.fail={text:"write('out', 5)"}
  assert.ok(transfer(s,'Leo','fail','car.usb','car.u').ok)
  runDevices(s,.3);check()
  s.items.remote.hidden=9e12;runDevices(s,.3);check()
  resetDevices(s);runDevices(s,.5);check()
  close(device(s,'car').signals.rx.out,0)
})

test('programmatic solids are separate drafts and saved shapes keep half-metre base placement',()=>{
  const s={work:{shelf:{}}}
  const r=runProgram(s,'Nia',`a = box([1,1,1])
b = ball([.6,.6,.6],[0,.4,0])
c = join(a,b)
d = turn([[0,-1],[.12,-1],[.12,1],[0,1]],360)
e = cut(c,d)
rounding(e,.02)`)
  assert.equal(r.ok,true,r.error);assert.equal(r.draft.data.nodes.length,6)
  assert.deepEqual(s.work.shelf,{})
  s.work.shelf.a1={...r.draft,ref:'a1',by:'Nia'}
  const q=runProgram(s,'Leo',`t = use('a1',[0,0,0],[1,1,1])
p = pull([[-.12,-.12],[.12,-.12],[.12,.12],[-.12,.12]],[[0,0,0],[1,0,0],[1,1,0]])
join(t,p)
shape('a1',4,2,6,2,4,2)`)
  assert.equal(q.ok,true,q.error)
  const f=q.design.forms[0]
  assert.deepEqual([f.ref,f.shape,f.x,f.y,f.z,f.h],['a1','custom',2,2,3,2])
  const g=settleDesign(q.design,{x:2,z:2,w:6,d:6}).forms[0]
  assert.equal(inside(g,g.x,g.y,g.z),false)
  assert.equal(inside(g,g.x+.3,g.y,g.z),true)
  assert.equal(runProgram(s,'Leo',"shape('nope',1,2,3)").ok,false)
  assert.match(runProgram(s,'Leo',"shape('a1',1,2,3,90)").error,/Size 90/)
  assert.equal(runProgram(s,'Leo',"a = use('nope')").ok,false)
  assert.equal(runProgram(s,'Leo','for i in range(65):\n    box([1,1,1])').ok,false)
})

test('old kits and grid chips keep their behavior, unfinished and legacy things run no circuit',()=>{
  const s={grid:freshGrid(),things:[],items:{},time:0,heavy:0}
  const legacy=spawnThing(s,gadgets.car,{x:0,z:0})
  assert.ok(legacy.does.includes('drive'));assert.ok(!powers.includes('drive'))
  legacy.v=2;assert.equal(isMachine(legacy),false)
  const modern=spawnThing(s,{...remoteData(),v:2,name:'Pad',ref:'a1',does:[]},{x:0,z:1})
  assert.ok(isMachine(modern));assert.equal(checkThing(modern).ref,'a1')
  modern.done=1;assert.deepEqual(runDevices(s,.2).signals,{})
  const c=['chip',0,0,0];put(s,0,0,0,c)
  assert.ok(program(s,'0,0,0','old',"write('front', 15)\nshow('works')",'Leo').ok)
  hooks.chip(s,'0,0,0',c)
  assert.equal(c[7][0],15);assert.equal(s.grid.notes['0,0,0'],'works')
})
