import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,context,control,gear,init,publicWork,reset,step,view} from '../web/workshop.js'
import {createWorld,owner} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {put} from '../web/grid.js'
import {addForm,inside} from '../web/forms.js'
import {runProgram} from '../web/chips.js'
import {compileSolid} from '../web/solids.js'
import {ready,diagnostics,dispose} from '../web/mechanics.js'
import {between} from '../web/remote.js'
import {carData,remoteData,firmware,batches} from './rig.js'

function desk(){
  const s=createWorld()
  Object.assign(s.people.Leo,{x:-5.22,y:0,z:-1.15,hand:{x:-5.4,y:.9,z:-1.15}})
  init(s)
  return s
}
const request=(s,ops,who='Leo')=>apply(s,who,{rev:s.work.drafts[who]?.rev||0,ops})
function edit(s,ops,who='Leo'){
  const r=request(s,ops,who)
  assert.equal(r.ok,true,r.text)
  return r
}
const start=(kind,name='A')=>({op:'new',kind,name})
const save=name=>({op:'save',name})
const look=(mode,focus='')=>({op:'look',mode,focus})
const add=(id,kind,at=[0,0,0])=>({op:'add',id,kind,at,size:'medium'})
const pairs=(...links)=>({op:'connect',links})
const box={op:'box',id:'slab',at:[0,0,0],size:[.4,.2,.2]}

test('silence, refusal and a first leave have no effects, and an away actor cannot type',()=>{
  const s=desk(),before=JSON.stringify(s)
  for(const ops of [[],[{op:'leave'}],[{op:'nothing'}],[{op:'refuse'}]])assert.ok(!edit(s,ops).job)
  assert.equal(request(s,[start('solid'),{op:'leave'}]).ok,false)
  assert.equal(request(s,[start('solid')],'Nia').ok,false)
  assert.equal(request(s,[{op:'drive'}]).ok,false)
  assert.equal(JSON.stringify(s),before)
  assert.equal(diagnostics(s).imports,0)
})
test('strict editing, revision conflicts, program files, shared nested shapes and a real cut',()=>{
  const s=desk()
  edit(s,[start('solid'),box,{op:'ball',id:'hole',at:[0,0,0],size:[.13,.4,.13]},
    {op:'cut',id:'piece',a:'slab',b:'hole'},save('Slotted plate'),look('four')])
  const w=s.work,first=w.shelf.a1
  const stale=apply(s,'Leo',{rev:0,ops:[{op:'remove',id:'piece'}]})
  assert.match(stale.text,/stale/);assert.ok(!stale.ok)
  const before=JSON.stringify(w.drafts)
  assert.ok(!request(s,[save('No'),{op:'program',file:'x',text:'print(1)'},{op:'remove',id:'hole'}]).ok)
  assert.equal(s.files?.x,undefined);assert.equal(w.next,2)
  assert.equal(JSON.stringify(w.drafts),before)
  assert.equal(compileSolid(w.shelf,'a1').inside(0,0,0),false)
  Object.assign(s.people.Nia,{x:-5.22,z:-1.15})
  edit(s,[{op:'open',ref:first.name},{op:'move',id:'hole',at:[.1,0,0]},save('New plate')],'Nia')
  assert.equal(w.shelf.a2.parent,'a1');assert.equal(w.shelf.a2.by,'Nia');assert.equal(first.by,'Leo')
  assert.ok(compileSolid(w.shelf,'a2').inside(0,0,0))
  edit(s,[{op:'program',file:'loop',text:'ring = turn([[.12,0],[.2,0],[.2,.05],[.12,.05]],360)'},
    {op:'run',file:'loop'},save('Ring')])
  assert.equal(w.shelf.a3.kind,'solid')
  const job=edit(s,[start('assembly','Frame'),{op:'use',ref:'a3',id:'outer',size:[.3,.04,.3],at:[0,0,0]},save('Frame'),{op:'build'}]).job
  assert.equal(job.op,'make');assert.deepEqual(job.thing.does,[]);assert.equal(s.things.length,0)
  const t=spawnThing(s,job.thing,{x:-14,z:4},0,'Leo')
  assert.equal(t.parts[0].ref,'a3')
  assert.ok(!JSON.stringify(t).includes('ring ='))
  const r=runProgram(s,'Leo','shape("a4", 4,0,4, 2,1,2)')
  assert.ok(r.ok,r.error)
  const f=addForm(s,r.design.forms[0],{solid:()=>false,closed:()=>false},true)
  assert.equal(f.ref,'a4');assert.ok(!inside(f,f.x,f.y,f.z))
  const pub=publicWork(s)
  assert.deepEqual(Object.keys(pub.solids).sort(),['a3','a4'])
  assert.ok(!JSON.stringify(pub).includes('ring ='))
  const copy=JSON.parse(JSON.stringify(s));init(copy)
  assert.ok(!inside(copy.forms[0],f.x,f.y,f.z))
  reset(copy,'Creations')
  assert.ok(copy.work.shelf.a4&&copy.work.shelf.a3&&!copy.work.shelf.a1)
  assert.deepEqual(copy.work.drafts,{})
})
test('a draft pin failure, deliberate repair, measured limits and no auto-wiring',()=>{
  const s=desk()
  edit(s,[start('assembly'),add('cell','battery'),add('lamp','lamp',[.12,0,0]),
    pairs(['cell.plus','lamp.plus']),{op:'test'},look('pins','lamp.minus')])
  const first=view(s,'Leo')
  assert.equal(first.links.length,1)
  assert.ok(first.faults.some(f=>f.part==='lamp'&&f.port==='minus'))
  const bad=request(s,[pairs(['lamp.in','cell.minus'])])
  assert.ok(!bad.ok);assert.equal(bad.faults[0].part,'lamp')
  assert.equal(view(s,'Leo').focus,'lamp.in')
  assert.equal(s.work.drafts.Leo.data.links.length,1)
  const fix=edit(s,[pairs(['lamp.minus','cell.minus']),{op:'test'}])
  assert.ok(!fix.faults.some(f=>f.port==='minus'))
  assert.deepEqual(s.work.drafts.Leo.data.links[1],{a:'lamp.minus',b:'cell.minus'})
  assert.match(edit(s,[{op:'list',what:'lamp.in'}]).text,/signal/)
  assert.match(edit(s,[{op:'list',what:'motor'}]).text,/maxNm/)
  s.minds.Leo.vision=false
  const c=context(s,'Leo',true)
  assert.equal(c.image,undefined);assert.match(c.summary,/maxNm/)
  assert.match(request(s,[{op:'move',id:'lamp',at:[.9,0,0]}]).text,/span.*0.62/)
  assert.match(context(s,'Leo',true).summary,/0.965 m/)
  assert.ok(!request(s,Array(7).fill({op:'test'})).ok)
  assert.ok(!s.things.length)
})
test('profiles, bends, empty and over-budget operations',()=>{
  const s=desk()
  const profile={op:'profile',points:[[-.04,-.04],[.04,-.04],[.04,.04],[-.04,.04]]}
  edit(s,[start('solid'),profile])
  assert.equal(view(s).mode,'profile')
  edit(s,[{op:'pull',path:[[0,0,0],[0,0,.2],[.25,0,.2]],id:'bend'},look('four'),save('Tube')])
  const d=s.work.drafts.Leo
  assert.equal(d.data.root,'bend')
  assert.ok(d.dim[0]>.24&&d.dim[2]>.19)
  assert.ok(!request(s,[{op:'profile',points:Array(35).fill([0,1])}]).ok)
  assert.ok(!request(s,[{op:'use',ref:'missing',id:'bad'}]).ok)
  assert.equal(s.work.drafts.Leo,d)
})

function make(s,name,data){
  // Use only workbench operations. The editor must never depend on this fixture.
  let r
  for(const ops of batches(name,data))r=edit(s,ops)
  return spawnThing(s,r.job.thing,{x:-5.3,z:-1.15},0,'Leo')
}
test('workbench to USB, two physical joystick users, radio, tyre traction, wall, JSON restart and removal',async t=>{
  const s=desk(),remote=make(s,'Radio',remoteData()),car=make(s,'Cart',carData())
  t.after(()=>dispose(s))
  assert.equal(car.v,2);assert.deepEqual(car.does,[])
  assert.equal(diagnostics(s).imports,0)
  const tick=(s,frames)=>{for(let i=0;i<frames;i++){s.time+=1/60;step(s,1/60,{owner})}}
  const p=s.people.Leo
  p.held=remote.id;p.heldLeft=car.id
  tick(s,6)
  await ready(s)
  const flash={op:'transfer',file:'Go',via:car.id+'.usb',target:car.id+'.u'}
  edit(s,[{op:'program',file:'Go',text:firmware},flash])
  const d=s.work.devices[car.id]
  assert.equal(d.firmware.u.text,firmware)
  assert.ok(!request(s,[{op:'program',file:'Go',text:'if ('},flash]).ok)
  assert.equal(s.files.Go.text,firmware);assert.equal(d.firmware.u.text,firmware)
  assert.equal(control(s,'Nia',remote.id,'joy',{x:0,y:1}).ok,false)
  assert.ok(control(s,'You',remote.id,'joy',{x:0,y:.25}).ok)
  assert.deepEqual(gear(s,remote.id).controls.joy,{x:0,y:.25})
  assert.ok(control(s,'Leo',remote.id,'joy',{x:0,y:1}).ok)
  assert.equal(gear(s,remote.id).controls.joy.y,1)
  Object.assign(s.items[car.id],{x:-16,y:.06,z:4})
  tick(s,2);p.heldLeft=null
  for(const x of [-33,-32])put(s,x,0,4,['stone'])
  let peak=0,front=4
  for(let i=0;i<180;i++){
    tick(s,1)
    assert.notEqual(d.physics,'error',JSON.stringify(d.physicsFaults))
    for(const v of Object.values(gear(s,car.id).readings))peak=Math.max(peak,v.impactN||0)
    front=Math.min(front,d.pose.base.z-.3)
  }
  console.log('radio → wall',car.z.toFixed(3),'m, front',front.toFixed(4),'m, peak',peak.toFixed(1),'N')
  assert.ok(front>=2.49&&front<2.51&&peak>10)
  assert.ok(car.z<3&&d.signals.u.in===1&&d.signals.u.out===1)
  assert.ok(d.chargeJ.bat>0&&d.chargeJ.bat<10800)
  assert.equal(car.v,2);assert.ok(Math.abs(gear(s,car.id).v)<.02)
  edit(s,[{op:'inspect',thing:car.id},look('pins','u.in')])
  const c=context(s,'Leo')
  assert.match(c.summary,/in=1/)
  const snap={work:publicWork(s),gear:{[car.id]:gear(s,car.id)}}
  assert.equal(view(snap).signals.u.in,1)
  assert.ok(!JSON.stringify(snap).includes('def tick'))
  const packet=JSON.parse(JSON.stringify(snap))
  const a={time:1,people:{},items:{},gear:packet.gear},b=structuredClone(a)
  b.gear[car.id].pose.u.x+=1
  assert.equal(between(a,b,.5).gear[car.id].pose.u.x,a.gear[car.id].pose.u.x+.5)
  const saved=JSON.stringify(s),copy=JSON.parse(saved)
  t.after(()=>dispose(copy))
  init(copy);tick(copy,45)
  assert.equal(copy.work.devices[car.id].firmware.u.text,firmware)
  assert.equal(copy.work.devices[car.id].signals.u.out,0)
  assert.deepEqual(copy.work.devices[remote.id].controls,{})
  assert.ok(Math.abs(copy.work.devices[car.id].pose.base.z-d.pose.base.z)<.02)
  edit(copy,[{op:'back'}])
  assert.equal(copy.work.drafts.Leo.name,'Cart')
  assert.ok(!copy.work.drafts.Leo.thing)
  console.log('snapshot bytes',Buffer.byteLength(JSON.stringify(snap)),'save bytes',Buffer.byteLength(saved))
  const pose=structuredClone(d.pose)
  s.paused=true;tick(s,3);s.paused=false;assert.deepEqual(d.pose,pose)
  s.things=[];tick(s,1)
  assert.equal(diagnostics(s).bodies,0)
  assert.deepEqual(s.work.devices,{})
})
