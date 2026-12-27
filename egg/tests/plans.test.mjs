import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {compilePlan,planBounds,placeCommand} from '../web/plans.js'
import {inside,addForm,dropForm} from '../web/forms.js'
import {printStep,formTools} from '../web/store.js'
import {scene,trials} from './lab/plan-scenes.mjs'
import {lockArea,lockThing,setRights} from '../web/locks.js'
import {placeByHand} from '../web/buildturn.js'
for(const name of Object.keys(trials))test('flying printer • '+name,()=>{
  const s=createWorld(),a=scene(s,name)
  assert.equal(a.bad,0,a.why);assert.equal(s.forms.length,a.total)
  assert.ok(s.forms.some(f=>f.finish))
  if(name==='bridge')assert.ok(s.forms.some(f=>inside(f,17,1.04,8)))
  if(name==='shed'){
    assert.ok(!s.forms.some(f=>inside(f,-20,1,5.42)))
    assert.ok(s.forms.some(f=>f.mat==='glass'&&inside(f,-18.35,1.5,5.42)))
  }
  const out=placeCommand(s,'Leo',{op:'inspect',make:a.make})
  for(const word of ['Top','Front','Side'])assert.match(out.text,new RegExp(word))
})
test('check and correct an obstruction, roof, stair pitch and malformed commands',()=>{
  const code='room 0 0 5 5 3;door 0 2.42 1 2.1;stairs 0 2 1 1 2'
  const p=compilePlan(code)
  for(const word of ['blocked','roof','steep'])assert.match(p.warnings.join(),new RegExp(word))
  assert.deepEqual(compilePlan(trials.shed).warnings,[])
  for(const src of ['wall','room 0 0 -1 1 3','nothing 1','tree 1 2;repeat 999 1 1','hill 0 0 Infinity 2 4','cut 0 0 1 2 3'])assert.throws(()=>compilePlan(src))
})
test('free angles, line, circle, mirror, subtraction and fixtures',()=>{
  const p=compilePlan('wall 0 0 3 4 2;repeat 3 0 3;replace oak slate',{scale:1.5,turn:10})
  assert.equal(p.forms.length,3);assert.equal(p.forms[0].w,7.5);assert.equal(p.forms[0].turn,63.13)
  assert.ok(p.forms.every(f=>f.finish==='slate'))
  const q=compilePlan('column 2 0 .4 .4 2;circle 4 0 0')
  assert.deepEqual(q.forms.map(f=>[f.x,f.z]),[[2,0],[0,2],[-2,0],[0,-2]])
  assert.equal(compilePlan('fill 1 0 1 1 1;mirror 0').forms[1].x,-1)
  assert.equal(compilePlan('fill 0 0 3 3 3;level 1;cut 0 0 1 1 1').forms.length,6)
  for(const src of ['pond 0 0 4 4 .08','furniture 0 0','hollow 0 0 6 5 2','fence 0 0 6 4','trees 0 0 6 6 3','columns 0 0 3 4 2','arches 0 0 3 4 2','model own 1 1 1 1 1'])assert.ok(compilePlan(src).forms.length)
})
test('plain saved plans, explicit sharing, inspectable previews, no change to an older form',()=>{
  let s=createWorld()
  const f=addForm(s,{x:-14,z:9,y:.5,shape:'box',mat:'brick'},formTools(s),true)
  const before=JSON.stringify(f)
  const cmd=(op,who='Leo',rest={})=>placeCommand(s,who,{op,name:'test',by:'Leo',...rest})
  assert.ok(cmd('save','Leo',{source:trials.shed}).ok)
  s=JSON.parse(JSON.stringify(s))
  assert.ok(!cmd('preview','Nia').ok&&cmd('share').ok&&cmd('preview','Nia',{turn:20}).ok)
  assert.equal(s.forms.length,1);assert.equal(s.preview.by,'Nia')
  assert.ok(!cmd('hide').ok&&cmd('hide','Nia').ok)
  assert.equal(JSON.stringify(s.forms[0]),before)
  assert.ok(cmd('hand').hand.length)
})
test('a lock applied after dispatch prevents printing, hand edits and recolouring',()=>{
  const s=createWorld()
  assert.ok(placeCommand(s,'Leo',{op:'build',name:'shed',source:trials.shed}).ok)
  assert.ok(lockArea(s,'You','reserve',{x:-23,z:0},{x:-15,z:9}).ok)
  while(s.prints.length)printStep(s,.1)
  assert.equal(s.forms?.length||0,0);assert.match(s.printed.at(-1).why,/reserve/)
  assert.match(placeByHand(s,'Nia',{},[-38,0,8,'stone',0,0]),/reserve/)
  lockArea(s,'You','reserve')
  const f=addForm(s,{x:-19,z:4,y:.5,shape:'box',mat:'brick',by:'Leo'},formTools(s),true)
  lockThing(s,'Leo',f.id);assert.equal(dropForm(s,f.id,'Nia'),null)
  assert.match(addForm(s,{...f,by:'Nia',mat:'glass'},formTools(s),true),/locked/);assert.equal(f.mat,'brick')
  setRights(s,'You','Nia',false)
  assert.match(placeCommand(s,'Nia',{op:'build',name:'test',source:trials.street}).text,/rights/)
})
test('a resident can choose an editor command through the engine',()=>{
  const s=createWorld()
  enqueue(s,'Leo',[{op:'editor',cmd:{op:'preview',name:'trial',source:trials.shed}}])
  for(let i=0;i<10;i++)tick(s,.05)
  assert.equal(s.preview?.by,'Leo')
})
import {transformSelection,strokeLine} from '../web/worldeditor.js'
test('flying printer undo and redo isolate the print and respect later locks',()=>{
  const s=createWorld(),r=scene(s,'shed'),n=s.forms.length
  const change=op=>placeCommand(s,'Leo',{op})
  const id=s.forms[0].id
  lockThing(s,'You',id)
  assert.equal(change('undo').ok,false);assert.equal(s.forms.length,n)
  lockThing(s,'You',id,false)
  assert.ok(change('undo').ok);assert.equal(s.forms.length,0)
  assert.ok(change('redo').ok);assert.equal(s.forms.length,n)
  assert.ok(s.grid.makes.find(q=>q.id===r.make).done)
})
test('brush is atomic, group handles rotate, elevations draw at local level',()=>{
  const s=createWorld(),cmd=c=>placeCommand(s,'You',c)
  assert.ok(cmd({op:'brush',points:[{x:-18,z:4},{x:-20,z:4}]}).ok)
  const ops=transformSelection(s,s.forms.map(f=>f.id),{turn:90})
  assert.ok(cmd({op:'edit',ops}).ok)
  assert.deepEqual(s.forms.map(f=>[f.x,f.z]),[[-19,5],[-19,3]])
  assert.ok(cmd({op:'undo'}).ok&&cmd({op:'undo'}).ok);assert.equal(s.forms.length,0)
  const f=compilePlan(strokeLine('side',[-2,1],[2,3])).forms[0]
  assert.deepEqual([f.x,f.y,f.z,f.w,f.h,f.d],[0,2,0,.16,2,4])
})
test('chosen hand work really reaches a standing piece',()=>{
  const s=createWorld()
  Object.assign(s.people.Leo,{x:-19,z:6,y:0,away:false})
  enqueue(s,'Leo',[{op:'editor',cmd:{op:'hand',name:'one',source:'box 0 0 1 1 1'}}])
  for(let i=0;i<200&&!s.forms?.length;i++)tick(s,.05)
  assert.equal(s.forms?.[0]?.by,'Leo')
})
test('a saved workshop mesh can be repeated, printed, inspected and locked',async()=>{
  const {saveAsset}=await import('../web/shelf.js')
  const s=createWorld(),asset=saveAsset(s,'Leo',{name:'ring',kind:'solid',data:{nodes:[{id:'rim',op:'turn',profile:[[.28,-.4],[.5,-.4],[.5,.4],[.28,.4]]}],root:'rim'}})
  const r=placeCommand(s,'Leo',{op:'build',name:'own model',source:'model '+asset.ref+' 0 0 1 1 1 brass;repeat 2 2 0'})
  assert.ok(r.ok,r.text)
  while(s.prints.length)printStep(s,.1)
  assert.equal(s.forms.length,2);assert.ok(s.forms.every(f=>f.ref===asset.ref&&f.finish==='brass'))
  assert.ok(lockThing(s,'Leo',s.forms[0].id).ok)
  assert.ok(!placeCommand(s,'Nia',{op:'move',id:s.forms[0].id,at:{x:1}}).ok)
})
test('site editor returns measured printer feedback and refuses unknown finishes',async()=>{
  const {siteKit,prepareTurn}=await import('../web/blockcommands.js')
  const s=createWorld(),q={id:80,x:-42,z:4,w:8,d:8,log:[]}
  const ask=source=>prepareTurn(s,'Nia',q,{program:JSON.stringify({op:'editor',cmd:{op:'build',name:'trial',source}}),place:[]},[])
  ask('box 0 0 1 1 1 typo');assert.match(q.log.at(-1),/Unknown finish/)
  ask('wall -1 0 1 0 2 .15 brick');assert.ok(q.planBuild)
  while(s.prints.length)printStep(s,.1)
  assert.match(siteKit(s,'Nia',q).kit,/1 standing[\s\S]*Top[\s\S]*Front[\s\S]*Side/)
})
test('group scaling doubles all three dimensions and keeps the base on the ground',()=>{
  const s=createWorld()
  scene(s,'shed')
  const original=planBounds(s.forms)
  const ops=transformSelection(s,s.forms.map(f=>f.id),{size:2})
  const r=placeCommand(s,'You',{op:'edit',ops})
  assert.ok(r.ok,r.text)
  const after=planBounds(s.forms)
  assert.ok(Math.abs(after.lo[1])<.001)
  for(const [i,v] of original.size.entries())assert.ok(Math.abs(after.size[i]-v*2)<.002)
})
