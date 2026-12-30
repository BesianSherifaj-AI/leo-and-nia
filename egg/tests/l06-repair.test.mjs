import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createWorld,tick,upgrade,restingSurface} from '../web/engine.js'
import {createStageRoom} from '../web/stageroom.js'
import {god} from '../web/god.js'
import {place,canPlace,dig,put} from '../web/grid.js'
import {lockArea} from '../web/locks.js'
import {placeCommand} from '../web/plans.js'
import {furnitureHit,carrySpot} from '../web/item-placement.js'
import {solids,surfaces} from '../web/places.js'
import {blockReplayShortcut} from '../web/block-history.js'
import {createGate} from '../web/screen-gate.js'
import {realWorker,wire} from './screen-rig.mjs'
import {createFittings} from '../web/joinery.js'
import {Group,Raycaster,Vector3} from '../web/vendor/three.module.min.js'

const source=file=>readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
const world=()=>{const s=createWorld();for(const p of Object.values(s.people))p.away=true;return s}
const building=()=>{const s=world(),host=god(s,{}),row=host.stamp('lamp and lever',{x:20,z:20});return {s,host,row,at:[row.x+4,0,row.z]}}
const stand=(s,n,[x,,z],y)=>Object.assign(s.people[n],{away:false,x:(x+.5)*.5,z:(z+.5)*.5,y})
const state=s=>structuredClone([s.grid.cells,s.grid.makes])
test('H1 stamp replay preflights every cell and identifies all three standing bodies',()=>{
  for(const n of ['Leo','Nia','You']){
    const {s,host,at}=building(),before=state(s)
    stand(s,n,at,.5);assert.throws(()=>host.block('undo'),new RegExp(n+' (?:is|are) standing'));assert.deepEqual(state(s),before)
    s.people[n].away=true;host.block('undo');const empty=state(s)
    stand(s,n,at,0);const why=canPlace(s,...at,'lamp');assert.match(why,new RegExp(n+' (?:is|are) standing'))
    assert.throws(()=>host.block('redo'),e=>e.message===why);assert.deepEqual(state(s),empty)
    s.people[n].away=true;host.block('redo');assert.deepEqual(state(s),before)
  }
})
test('H1 stamp replay detects same-type replacements, conflicts and protected cells',()=>{
  let {s,host,at}=building()
  dig(s,...at);assert.equal(place(s,...at,'lamp'),'')
  const replaced=state(s);assert.throws(()=>host.block('undo'),/changed since/);assert.deepEqual(state(s),replaced)
  ;({s,host,at}=building());host.block('undo')
  assert.equal(place(s,...at,'wood'),'')
  let why=canPlace(s,...at,'lamp'),before=state(s)
  assert.throws(()=>host.block('redo'),e=>e.message===why);assert.deepEqual(state(s),before)
  dig(s,...at)
  const [x,,z]=at;assert.ok(lockArea(s,'You','Lamp',{x:x*.5,z:z*.5},{x:x*.5+.5,z:z*.5+.5}).ok)
  why=canPlace(s,...at,'lamp');before=state(s);assert.ok(why)
  assert.throws(()=>host.block('redo'),e=>e.message===why);assert.deepEqual(state(s),before)
})
test('H1 ordinary removal rules allow removing under a solid addition and still refuse unsafe replay',()=>{
  const {s,host,row,at}=building(),[x,,z]=at
  host.block('press',[row.x,0,row.z]);tick(s,1)
  assert.equal(place(s,x,1,z,'wood'),'')
  const normal=upgrade(structuredClone(s))
  assert.ok(dig(normal,...at));assert.deepEqual(normal.grid.cells[[x,1,z]],s.grid.cells[[x,1,z]])
  host.block('undo');assert.deepEqual(s.grid.cells,{'44,1,40':['wood',0,0,0]});assert.equal(s.grid.makes.length,0)
})
test('H1 stamp undo restores a supported cell that occupied a position above its ground footprint',()=>{
  const s=world(),host=god(s,{}),old=['wood',0,0,0]
  put(s,40,1,40,old)
  put(s,39,0,40,['stone',0,0,0])
  const row=host.stamp('cabin',{x:20,z:20})
  assert.deepEqual([row.x,row.z],[40,40]);assert.notEqual(s.grid.cells['40,1,40'],old)
  host.block('undo');assert.equal(s.grid.cells['40,1,40'],old)
  assert.throws(()=>host.block('redo'),/already/);assert.equal(s.grid.makes.length,0)
})
test('H2 a free-shape edit abandons the block redo branch',()=>{
  const {s,host}=building();host.block('undo')
  host.form('add',{x:-25,z:20,y:.5,shape:'box',w:1,h:1,d:1})
  assert.throws(()=>host.block('redo'),/redo/);assert.equal(s.grid.makes.length,0)
})
test('H2 and H4 owner input wiring exposes block Redo and uses the shared carry conversion',()=>{
  for(const file of ['app.js','screen-app.js'])assert.match(source(file),/blockReplayShortcut\(e\)/)
  for(const file of ['panels.js','screen-app.js'])assert.match(source(file),/send\('block','redo'\)/)
  assert.match(source('screen-app.js'),/carrySpot\(hit,at\)/)
})
test('H2 New screen actually forwards redo and both keyboard shortcuts choose it',async()=>{
  globalThis.localStorage??={getItem:()=>null}
  const w=wire(),gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{}})
  await Promise.resolve()
  w.deliver({full:true,snap:{people:{You:{}},minds:{}}})
  for(const [code,shiftKey] of [['KeyY',false],['KeyZ',true]]){
    const action=blockReplayShortcut({code,ctrlKey:true,shiftKey})
    assert.equal(action,'redo')
    assert.equal(gate.send('block',action),true)
  }
  assert.deepEqual(w.sent,[['block','redo'],['block','redo']])
  gate.dispose()
})
test('M5 the New screen shows the fixed session explanation without forwarding arbitrary notes',t=>realWorker(t,async r=>{
  await r.input('attach');await r.tick(1)
  await r.input('block','undo')
  const note=r.packets.filter(p=>p[0]==='H').map(p=>JSON.parse(p.slice(1))).at(-1)?.note
  assert.equal(note,'Undo only covers changes made since the world was opened')
  const w=wire(),shown=[],gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{},on:{blockResult:text=>shown.push(text)}})
  await Promise.resolve()
  gate.send('block','undo');w.deliver({note});w.deliver({note:'Private undo draft'})
  assert.deepEqual(shown,[note])
  gate.dispose()
}))
test('H3 worker rejects unscoped or stale editor requests and routes only the asking client',t=>realWorker(t,async r=>{
  await r.input('attach');await r.tick(1)
  const session=r.packetsFor('public').find(p=>p.engineId)?.engineId
  assert.ok(session)
  const drafts=(editor,owner)=>r.input('editor',{op:'draft',editor,session,before:{source:''},after:{source:owner}},owner)
  await drafts('shared','window-one');await drafts('shared','window-two')
  await r.input('editor',{op:'undo',editor:'shared',session,request:'one'},'window-one')
  await r.input('closeEditorClient','window-one')
  await r.input('editor',{op:'redo',editor:'shared',session,request:'closed'},'window-one')
  await r.input('editor',{op:'undo',editor:'shared',session:'older',request:'old'},'window-two')
  await r.input('editor',{op:'undo',session,request:'unscoped'},'window-two')
  await r.input('editor',{op:'undo',editor:'shared',session,request:'two'},'window-two')
  const replies=r.packets.filter(p=>p.slice(1).includes('"editorResult"'))
  assert.ok(replies.every(p=>p[0]==='D'))
  const rows=replies.map(p=>JSON.parse(p.slice(1))).map(p=>[p.editorClient,p.host.editorResult])
  assert.deepEqual(rows.map(([c,p])=>[c,p.request,p.ok,p.draft?.source]),[
    ['window-one','one',true,''],['window-one','closed',false,undefined],['window-two','old',false,undefined],
    ['window-two','two',true,'']
  ])
}))
test('H3 and M5 draft replay follows the requesting editor, closes and never crosses a reload',()=>{
  const s=world(),call=(c,w=s)=>placeCommand(w,'You',c)
  for(const editor of ['A','B'])assert.ok(call({editor,op:'draft',label:'wall',before:{source:''},after:{source:editor}}).ok)
  assert.deepEqual(call({op:'undo',editor:'A',request:'A:1'}).draft,{source:''})
  assert.equal(call({op:'redo',editor:'A',request:'A:2'}).editor,'A')
  assert.equal(call({op:'undo',editor:'B',request:'B:1'}).editor,'B')
  assert.ok(call({op:'closeDraft',editor:'A'}).ok)
  assert.equal(call({op:'undo',editor:'A'}).ok,false)
  const restored=upgrade(structuredClone(s)),result=call({op:'redo',editor:'B'},restored)
  assert.equal(result.ok,false);assert.equal(result.draft,undefined)
  assert.match(result.hint,/since the world was opened/)
})
test('M1 and L1 empty replay is unsuccessful and its plain note sits by the editor buttons',()=>{
  const r=placeCommand(world(),'You',{op:'undo'})
  assert.equal(r.ok,false);assert.equal(r.text,'Nothing to undo')
  assert.match(source('worldeditor.js'),/id="redo"[^<]*>Redo<\/button><output id="history-result"[^>]*>/)
  assert.match(source('worker.js'),/r\.ok\|\|r\.text==='Nothing to undo'/)
})
test('M5 stamp undo after reload explains the session boundary and keeps the building',()=>{
  const {s}=building(),restored=upgrade(structuredClone(s)),before=state(restored)
  assert.throws(()=>god(restored,{}).block('undo'),/Undo only covers changes made since the world was opened/)
  assert.deepEqual(state(restored),before)
})
test('H4 the actual Egg tabletop ray keeps its support through the New screen command',async()=>{
  const {table}=createFittings({scene:new Group(),make:{keep:v=>v,contact(){}}})
  table.updateMatrixWorld(true)
  const hit=new Raycaster(new Vector3(3.1,2,1.22),new Vector3(0,-1,0)).intersectObject(table,true)[0]
  const s=world(),support=furnitureHit(s,hit.point,hit.face.normal,'table'),w=wire()
  assert.ok(support)
  const gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{}})
  await Promise.resolve()
  assert.ok(gate.send('item','apple',carrySpot({support},null)))
  god(s,{}).item(...w.sent[0].slice(1))
  assert.equal(restingSurface(s,'apple'),'table');assert.ok(Math.abs(s.items.apple.y-.822)<.001)
  const restored=upgrade(structuredClone(s))
  tick(restored,1);assert.equal(restingSurface(restored,'apple'),'table')
  god(restored,{}).item('apple','home');assert.equal(restingSurface(restored,'apple'),'table')
  gate.dispose()
})
const cases={table:surfaces.table,computer:solids.computer,'nia computer':solids['nia computer'],kitchen:{...solids.kitchen,x:3.55}}
test('H5 and M3 four furniture tops hold a hand placement past tidying at normal and 10x speed',()=>{
  for(const speed of [1,10])for(const [name,top] of Object.entries(cases)){
    const s=world(),stage=createStageRoom(s),b=s.items.apple,point={x:top.x,z:top.z,y:top.top}
    s.settings.speed=speed;s.paused=true
    const hit=furnitureHit(s,point,{y:1})
    assert.ok(hit,name);god(s,{}).item('apple',carrySpot({support:hit},null))
    assert.ok(Math.abs(b.y-top.top-.042)<.001,name);assert.equal(restingSurface(s,'apple'),name)
    s.paused=false;for(let i=0;i<80/speed;i++)stage.advance(.2)
    assert.ok(s.time>15);assert.deepEqual([b.x,b.z],[top.x,top.z]);assert.equal(restingSurface(s,'apple'),name)
  }
})
test('M3 a moved desk carries its apple and a removed desk releases it at the same spot',()=>{
  const s=world(),top=cases['nia computer'],b=s.items.apple
  const at={x:top.x,z:top.z,y:top.top}
  assert.equal(furnitureHit(s,at,{y:Math.cos(Math.PI/18)}),null)
  assert.equal(furnitureHit(s,{...at,y:top.top+.08},{y:1}),null)
  god(s,{}).item('apple',carrySpot({support:furnitureHit(s,at,{y:1})},null))
  tick(s,1);s.pcs.nia.layout={x:-3,z:2.5};tick(s,1)
  assert.deepEqual([b.x,b.z],[-3,2.5]);assert.equal(restingSurface(s,'apple'),'nia computer')
  s.pcs.nia.layout={...s.pcs.nia.layout,blocked:true}
  for(let i=0;i<17;i++)tick(s,1)
  assert.deepEqual([b.x,b.z],[-3,2.5]);assert.equal(restingSurface(s,'apple'),'floor')
})
test('M3 a loaded loose apple rides the desk without a hand placement marker',()=>{
  const s=world(),top=cases['nia computer'],b=s.items.apple
  Object.assign(b,{x:top.x,z:top.z,y:top.top+.042,vx:0,vy:0,vz:0})
  assert.equal(b.handPlaced,undefined)
  s.pcs.nia.layout={x:-3,z:2.5};tick(s,1)
  assert.deepEqual([b.x,b.z],[-3,2.5]);assert.equal(restingSurface(s,'apple'),'nia computer')
})
test('M4 switched-off gadgets clear old drive goals and stay off under stale rider input',()=>{
  const s=world(),host=god(s,{}),t=host.thing('spawn','car',{x:20,z:20})
  Object.assign(s.people.Leo,{away:false,ride:t.id,x:t.x,z:t.z})
  Object.assign(t,{rider:'Leo',on:true,goalSpeed:4,driven:s.time,keys:true,v:0})
  const {x,z}=t;assert.match(host.thing('use',t.id),/off/)
  assert.equal(t.goalSpeed,0);assert.equal(t.keys,false)
  t.goalSpeed=4;tick(s,.2);assert.equal(t.v,0);assert.deepEqual([t.x,t.z],[x,z]);assert.equal(t.on,false)
  assert.match(host.thing('use',t.id),/on/);tick(s,.2);assert.equal(t.v,0)
})
