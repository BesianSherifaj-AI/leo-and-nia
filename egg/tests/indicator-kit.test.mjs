import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createWorld,enqueue,snapPose,tick,upgrade} from '../web/engine.js'
import {begin,next} from '../web/agenda.js'
import {workContext} from '../web/workbench.js'
import {stations} from '../web/places.js'
import {supplyIndicatorKit,assembleIndicator} from '../web/indicatorKit.js'
import {printerCommand,printerState,printerStep} from '../web/printer.js'
import {printSTL} from '../web/modeller.js'
import {installNodeModeller} from './lab/node-modeller.mjs'
import {apply,control,gear} from '../web/workshop.js'
import {checkAssembly,isMachine,partSpec} from '../web/circuits.js'
import {putIn,takeOut} from '../web/store.js'
import {copyThing} from '../web/place.js'
import {compileSolid} from '../web/solids.js'

// Same recorded ngspice 47 batch output and Python parser as spice-lamp.
const [solved]=JSON.parse(execFileSync(process.platform==='win32'?'py':'python3',
  ['-B','-c','import json, test_indicator; print(json.dumps(test_indicator.replay()))'],
  {cwd:new URL('./',import.meta.url),encoding:'utf8'}))
const caseSTL=readFileSync(new URL('fixtures/scad/case.stl',import.meta.url),'utf8')
const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))
const near=(s,station)=>{Object.assign(s.people.Leo,stations[station][0]);snapPose(s,'Leo')}
const pickup=(s,by='Leo')=>printerCommand(s,by,{op:'take',id:1})
const part=(s,kind)=>s.things.find(t=>t.indicatorPart?.kind===kind)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b)
async function kit(t,drawing,stl=caseSTL){
  t.after(installNodeModeller())
  const s=createWorld()
  await printSTL(s,'Leo',{name:'Case',stl:Buffer.from(stl).toString('base64')},{},()=>{})
  printerStep(s,60)
  await supplyIndicatorKit(s,solved,drawing)
  near(s,'fabricator')
  return s
}
function stock(s){
  return structuredClone({chest:s.grid.stores.egg,held:s.people.Leo.held,left:s.people.Leo.heldLeft,
    items:Object.keys(s.items),things:s.things.map(t=>t.id),devices:Object.keys(s.work.devices),
    printer:printerState(s),next:s.thingId,rev:s.storeRev})
}
function refused(s,id,reason){
  const before=JSON.stringify(s)
  const r=assembleIndicator(s,'Leo',id)
  assert.equal(r.ok,false,r.text)
  assert.match(r.text,reason)
  assert.ok(JSON.stringify(s)===before,'refusal must leave the entire world intact')
}

test('one real print and seven counted items become a single mounted indicator that lights after reload',async t=>{
  let s=await kit(t)
  assert.deepEqual(s.things.map(t=>t.indicatorPart.kind),['board','switch','battery','screw','screw','screw','screw'])
  assert.match(pickup(s),/^Took 1 Case/)
  const caseId=s.people.Leo.held,before=stock(s)
  assert.match(pickup(s),/^Cannot .*not on the tray/)
  assert.deepEqual(stock(s),before)
  refused(s,caseId,/reach.*Egg chest/)
  const mass=s.things.reduce((kg,t)=>kg+t.kg,0)
  near(s,'computer')
  await workContext(s,'Leo')
  const request={do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:'assemble indicator '+caseId}]}}
  begin(s,'Leo',{kind:'computer',mine:true,data:{typed:true,next:request}})
  for(const expected of ['swap','assemble']){
    const order=next(s,'Leo')
    assert.equal(order.act?.at(-1).op,expected,order.fail)
    assert.deepEqual(stock(s).chest,before.chest)
    enqueue(s,'Leo',order.act)
    for(let i=0;i<300&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,.05)
    assert.ok(s.minds.Leo.result.ok,s.minds.Leo.result.result)
    assert.equal(s.minds.Leo.result.op,expected)
  }
  tick(s,.2)
  const id=s.people.Leo.heldLeft,[machine]=s.things
  assert.equal(s.things.length,1)
  assert.ok(isMachine(machine))
  assert.equal(machine.id,id)
  assert.equal(machine.done,9)
  assert.deepEqual(Object.keys(s.work.devices),[id])
  assert.deepEqual(s.grid.stores.egg.things,[])
  for(const old of before.things)assert.ok(!s.items[old])
  assert.deepEqual(s.items[id].half,[.03,.01,.0215])
  close(s.items[id].kg,mass)
  const {parts,links,faults}=checkAssembly(machine,s.work.shelf)
  assert.deepEqual(faults,[])
  assert.equal(links.filter(l=>l.a.endsWith('.mount')).length,8)
  assert.equal(s.work.shelf[parts.find(p=>p.id==='pcb').ref].data.model.holes,4)
  assert.equal(parts.filter(p=>p.kind==='lamp').length,1)
  assert.equal(machine.indicatorKit.printJob,1)
  for(const p of parts)assert.ok(partSpec(p).kg>0)
  await checkVolumes(s)
  assert.equal(gear(s,id).signals.lp.lit,0)
  refused(s,caseId,/already.*assembled/)
  const after=stock(s)
  s=reload(s)
  assert.equal(s.damaged,undefined)
  assert.deepEqual(stock(s),after)
  assert.ok(!control(s,'Nia',id,'sw',1).ok)
  assert.ok(control(s,'Leo',id,'sw',1).ok)
  tick(s,.1)
  const g=gear(s,id)
  assert.deepEqual(g.faults,[])
  close(g.signals.lp.amps,solved.closed.ledA)
  close(g.signals.b.amps,solved.closed.supplyA)
  close(g.signals.lp.lit,solved.closed.ledA/.02)
  assert.ok(g.signals.lp.lumens>0)
  assert.deepEqual(stock(s),after)
  refused(s,caseId,/already.*assembled/)
})

test('a shifted drill pattern or oversized outline leaves all eight items available',async t=>{
  for(const [drawing,reason] of [
    [{holes:[[6,6],[54.21,6],[6,34],[54,34]]},/hole 2.*standoff.*0.2 mm/i],
    [{width:56.01},/board.*exceeds.*56 × 36 mm/i],
    [{depth:37},/board.*exceeds.*56 × 36 mm/i]
  ]){
    const s=await kit(t,drawing)
    assert.match(pickup(s),/^Took/)
    near(s,'chest')
    refused(s,s.people.Leo.held,reason)
  }
})

test('a missing switch, fourth screw, wrong cell, duplicate ID or stale solve cannot spend stock',async t=>{
  const s=reload(await kit(t))
  assert.match(pickup(s,'You'),/Egg chest/)
  const id=s.things.at(-1).id
  near(s,'chest')
  for(const kind of ['switch','screw']){
    const piece=part(s,kind)
    assert.ok(takeOut(s,'Nia','egg',piece.id).ok)
    refused(s,id,new RegExp('missing '+kind,'i'))
    assert.ok(putIn(s,'Nia','egg',piece.name).ok)
  }
  const chest=s.grid.stores.egg.things
  chest.push({...chest.at(-1)})
  refused(s,id,/duplicate item/i)
  chest.pop()
  const cell=part(s,'battery').indicatorPart,pcb=part(s,'board').indicatorPart
  cell.volts=9
  refused(s,id,/6 V cell/)
  cell.volts=6
  const sw=part(s,'switch')
  sw.half[0]=s.items[sw.id].half[0]=.004
  refused(s,id,/switch.*6 mm hole/)
  sw.half[0]=s.items[sw.id].half[0]=.002
  pcb.result.rOhm=440
  refused(s,id,/stale result/)
  pcb.result.rOhm=220
  assert.ok(takeOut(s,'Leo','egg',part(s,'switch').id).ok)
  const r=assembleIndicator(s,'Leo',id)
  assert.ok(r.ok,r.text)
  assert.equal(s.people.Leo.held,r.id)
  assert.equal(s.things.length,1)
})

test('an editor copy cannot substitute for a paid print and unrelated stock remains',async t=>{
  const s=await kit(t)
  assert.match(pickup(s),/^Took/)
  const p=s.people.Leo,id=p.held
  p.held=null
  const copy=copyThing(s,'You',id,{x:-15,y:1,z:4})
  assert.ok(copy.ok,copy.text)
  near(s,'chest')
  p.held=copy.id
  assert.ok(putIn(s,'Leo','egg','Case').ok)
  p.held=id
  refused(s,copy.id,/original printed STL case/)
  const item=structuredClone(s.items[copy.id])
  const r=assembleIndicator(s,'Leo',id)
  assert.ok(r.ok,r.text)
  assert.deepEqual(s.items[copy.id],item)
  assert.deepEqual(s.grid.stores.egg.things.map(t=>t.id),[copy.id])
  assert.deepEqual(s.things.map(t=>t.id),[copy.id,r.id])
})

// Keep the original outer dimensions and change only actual STL vertices.
test('case geometry must clear the board, line up the post bores and admit the switch',async t=>{
  for(const [move,reason] of [
    [(x,y,z)=>x===58?57.5:x,/overlap.*board/i],
    [(x,y,z)=>Math.hypot(x-6,y-6)<3.1?x+.5:x,/standoff 1.*bore/i],
    [(x,y,z)=>Math.hypot(x-45,z-12)<3.1?x+1:x,/switch.*hole/i]
  ]){
    const stl=caseSTL.replace(/vertex ([^\r\n]+)/g,(_,v)=>{
      const [x,y,z]=v.split(' ').map(Number)
      return 'vertex '+[move(x,y,z),y,z].join(' ')
    })
    assert.notEqual(stl,caseSTL)
    const s=await kit(t,undefined,stl)
    assert.match(pickup(s),/^Took/)
    near(s,'chest')
    refused(s,s.people.Leo.held,reason)
  }
})

test('a counted part or built kit cannot be duplicated via make, printer or editor',async t=>{
  const s=await kit(t)
  assert.match(pickup(s),/^Took/)
  near(s,'chest')
  const print=name=>printerCommand(s,'Leo',{op:'print',name})
  const board=part(s,'board')
  assert.match(print(board.id),/^Cannot .*counted/)
  assert.match(print(board.indicatorPart.revision),/^Cannot .*counted/)
  const r=assembleIndicator(s,'Leo',s.people.Leo.held)
  assert.ok(r.ok,r.text)
  const [machine]=s.things,before=stock(s)
  assert.match(print(r.id),/^Cannot .*counted/)
  assert.throws(()=>enqueue(s,'Leo',[{op:'make',thing:machine}]),/counted/)
  const pcb=machine.parts.find(p=>p.id==='pcb')
  const save=apply(s,'You',{rev:0,ops:[{op:'new',kind:'assembly',name:'Copy'},
    {op:'use',ref:pcb.ref,id:'other',size:pcb.size},{op:'save'}]})
  assert.ok(save.ok,save.text)
  const attempt=apply(s,'You',{rev:save.rev,ops:[{op:'build'}]})
  assert.ok(!attempt.ok)
  assert.match(attempt.text,/counted/)
  assert.match(print(s.work.drafts.You.base),/^Cannot .*counted/)
  assert.deepEqual(stock(s),before)
  s.people.Leo.held=null
  const copy=copyThing(s,'You',r.id)
  assert.ok(!copy.ok)
  assert.match(copy.text,/counted/i)
  assert.equal(s.things.length,1)
})

test('even at the hole tolerance no two fitted solids share volume',async t=>{
  const s=await kit(t,{holes:[[6.2,6],[54,6],[6,34],[54,34]]})
  assert.match(pickup(s),/^Took/)
  near(s,'chest')
  const r=assembleIndicator(s,'Leo',s.people.Leo.held)
  assert.ok(r.ok,r.text)
  await checkVolumes(s)
})

// Independent of the fit code. Use the actual custom meshes and conservatively
// bound each electrical part by its full box. Shared faces have zero volume.
async function checkVolumes(s){
  const lib=await (await import('../web/vendor/manifold/manifold.js')).default()
  lib.setup()
  const {fromMesh}=await import('../web/modellerProfiles.js')
  const {Manifold:M}=lib,bodies=[]
  for(const part of s.things[0].parts){
    const mm=part.size.map(v=>v*1000)
    let m
    if(part.kind==='custom'){
      const {positions,indices}=compileSolid(s.work.shelf,part.ref).mesh()
      m=fromMesh(lib,positions,indices).scale(mm)
    }else m=M.cube(mm,true)
    m=m.rotate(part.rot).translate(part.at.map(v=>v*1000))
    assert.ok(m.volume()>0,part.id)
    for(const [id,other] of bodies){
      const volume=M.intersection([other,m]).volume()
      assert.ok(Math.abs(volume)<1e-6,id+' and '+part.id+' overlap by '+volume+' mm³')
    }
    bodies.push([part.id,m])
  }
}
