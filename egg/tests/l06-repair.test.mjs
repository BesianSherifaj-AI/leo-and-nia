import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createWorld,tick,upgrade,restingSurface} from '../web/engine.js'
import {createStageRoom} from '../web/stageroom.js'
import {god} from '../web/god.js'
import {place,canPlace,dig,put} from '../web/grid.js'
import {lockArea} from '../web/locks.js'
import {placeCommand} from '../web/plans.js'
import * as placement from '../web/item-placement.js'
const {furnitureHit,carrySpot}=placement
import {solids,surfaces} from '../web/places.js'
import {blockReplayShortcut} from '../web/block-history.js'
import {createGate} from '../web/screen-gate.js'
import {realWorker,wire} from './screen-rig.mjs'
import {createFittings} from '../web/joinery.js'
import * as T from '../web/vendor/three.module.min.js'
const {Group,Raycaster,Vector3}=T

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
  const scene=new Group(),{table}=createFittings({scene,make:{keep:v=>v,contact(){}}})
  scene.updateMatrixWorld(true)
  const s=world(),w=wire(),ray=new Raycaster(new Vector3(3.1,2,1.22),new Vector3(0,-1,0))
  const web=source('scene.js'),pick=web.slice(web.indexOf('  function pick(e){'),web.indexOf("  listen('contextmenu'"))
  const groundHit=()=>({kind:'ground',point:new Vector3(3.1,0,1.22),next:[6,0,2],far:2})
  const {shadeMat,ringMat,ghostMat,samples}=Object.create(null)
  const fixture={T,scene,ray,groundHit,shadeMat,ringMat,ghostMat,samples,people:{},objects:{},
    lastCam:{},aim:()=>({}),relief:{during:(...args)=>args.at(-1)()},displayedOwner:null,displayedVariant:null,
    latest:s,furnitureRoots:new Map([[table,'table']]),stepWalking:false,stepActive:false,reachable:hit=>hit,options:{},...placement}
  const choose=Function(...Object.keys(fixture),pick+'\nreturn step=>{stepWalking=stepActive=step;return pick({})}')(...Object.values(fixture))
  const hit=choose(false)
  assert.equal(hit.kind,'scenery');assert.deepEqual(hit.support,{x:3.1,y:.78,z:1.22})
  assert.deepEqual(choose(true).support,hit.support)
  const gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{}})
  await Promise.resolve()
  assert.ok(gate.send('item','apple',carrySpot(hit,null)))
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
test('F1 the Buildings X and block replay restore or remove the cells and row together',()=>{
  const {s,host,row}=building(),before=state(s)
  host.block('make',row.id);assert.deepEqual(state(s),[{},[]])
  host.block('undo');assert.deepEqual(state(s),before)
  host.block('redo');assert.deepEqual(state(s),[{},[]])
  host.block('undo');host.block('undo');assert.deepEqual(state(s),[{},[]])
  host.block('redo');assert.deepEqual(state(s),before)
})
test('F1 a stale machine entry leaves earlier block steps reachable',()=>{
  for(const [name,x,z] of [['piston gate',3,2],['fireworks',5,1]]){
    const s=world(),host=god(s,{})
    host.block('place',[60,0,40],'wood')
    const row=host.stamp(name,{x:20,z:20})
    host.block('press',[row.x+x,0,row.z+z]);for(let i=0;i<150;i++)tick(s,1/30)
    const before=state(s)
    assert.throws(()=>host.block('undo'),/changed since/)
    assert.deepEqual(state(s),before)
    host.block('undo')
    assert.equal(s.grid.cells['60,0,40'],undefined)
    assert.deepEqual(s.grid.makes,[row])
  }
})
test('F1 Undo after taking down an extended piston gate gives back the whole machine',()=>{
  const s=world(),host=god(s,{}),row=host.stamp('piston gate',{x:20,z:20})
  host.block('press',[row.x+3,0,row.z+2]);for(let i=0;i<150;i++)tick(s,1/30)
  const before=state(s);assert.ok(Object.values(s.grid.cells).some(c=>c[0]==='head'))
  host.block('make',row.id);host.block('undo')
  assert.deepEqual(state(s),before)
})
test('F1 the worker sends one plain note for an invalidated stamp',t=>realWorker(t,async r=>{
  await r.input('attach')
  for(const p of Object.values(r.s.people))p.away=true
  await r.input('block','place',[60,0,40],'wood')
  await r.input('stamp','lamp and lever',{x:20,z:20})
  await r.input('block','clear')
  await r.input('block','undo')
  await r.input('block','undo')
  assert.equal(r.packetsFor('host').filter(p=>p.note==='This step can no longer be undone.').length,1)
  await r.input('block','undo')
  assert.equal(r.s.grid.cells['60,0,40'],undefined)
}))
test('F6 the worker reports each fresh drive input once while a ride stays off',t=>realWorker(t,async r=>{
  await r.input('attach')
  const ride=god(r.s,{}).thing('spawn','car',{x:20,z:20})
  Object.assign(r.s.people.You,{away:false,ride:ride.id,x:ride.x,z:ride.z})
  Object.assign(ride,{rider:'You',on:true})
  await r.input('thing','use',ride.id)
  const notes=()=>r.packetsFor('host').filter(p=>p.note==='This ride is off.').length
  for(let i=0;i<2;i++){await r.input('keys',['KeyW']);await r.tick(2)}
  assert.equal(notes(),1)
  await r.input('keys',['KeyW','ArrowLeft']);await r.tick(1)
  assert.equal(notes(),2)
  await r.input('keys',[],[0,0]);await r.input('keys',[],[0,1]);await r.tick(1)
  await r.input('keys',[],[0,1]);await r.tick(1)
  assert.equal(notes(),3)
  await r.input('keys',[]);await r.input('keys',['ShiftLeft']);await r.tick(1)
  assert.equal(notes(),3);assert.equal(ride.on,false);assert.equal(ride.v,0)
}))
test('F6 New screen shows only the fixed ride note after its own input',async()=>{
  const w=wire(),shown=[],gate=createGate({link:{open:true},connectTo:w.connectTo,watch:()=>()=>{},on:{driveOff:()=>shown.push('off')}})
  await Promise.resolve()
  w.deliver({note:'This ride is off.'})
  assert.ok(gate.send('keys',['KeyW']))
  w.deliver({note:'Private ride name is off.'});w.deliver({note:'This ride is off.'})
  assert.deepEqual(shown,['off']);gate.dispose()
})
test('F3 a refused editor command and its hint are visible outside the folded plans',()=>{
  const code=source('worldeditor.js'),shown=[],result={editor:'a',request:'a:1',ok:false,text:'That object is locked',hint:'Unlock it first.'}
  const receive=Function('s','editor','show','msg',
    'let lastResult,pending="";'+code.slice(code.indexOf('    const result=s.editorResult'),code.indexOf("    show('arena',s.arenaSite")))
  receive({editorResult:result},'a',(...args)=>shown.push(args),(_,v)=>v.note+'. '+v.hint)
  assert.ok(code.indexOf('id="history-result"')<code.indexOf('Plans & construction'))
  assert.deepEqual(shown.find(([id])=>id==='history-result'),['history-result','That object is locked. Unlock it first.'])
})
test('F4 the Director keys and Studio commands replay the asking editor’s draft',()=>{
  const s=world(),editor='one',call=cmd=>placeCommand(s,'You',cmd)
  const app={editorReplay:op=>call({op,editor})},bare=[]
  const room={live:true,send:(kind,cmd)=>bare.push([kind,call(cmd)])}
  const code=source('control-app.js')
  const keys=Function('app','room','blockReplayShortcut','document',
    'let current="editor",lastPressed;'+code.slice(code.indexOf('function keys(event)'),code.indexOf('  if(event.altKey',code.indexOf('function keys(event)')))+'}\nreturn keys')(app,room,blockReplayShortcut,{querySelector:()=>null})
  const palette=source('studiopanel.js').split('\n').find(line=>line.includes("msg('Undo world edit')"))
  const director=source('inspectorpanel.js').split('\n').find(line=>line.includes("msg('Undo world edit')"))
  const commands={},directorCommands={}
  Function('app','room','show','msg','add',palette)(app,room,()=>{},v=>v,(name,_,run)=>{commands[name]=run})
  const withRow=actions=>Function('app','show','msg','actions','row','button',director+'\nreturn history')(app,()=>{},v=>v,
    actions,(...buttons)=>buttons,(name,run)=>{directorCommands[name]=run;return name})
  assert.deepEqual(withRow({}),[],'a page without the undo row adds nothing, not an empty slot')
  assert.equal(Object.keys(directorCommands).length,0)
  assert.equal(withRow({editorHistory:true}).length,1)
  const last={source:'wall'}
  for(const [undo,redo] of [
    [()=>keys({code:'KeyZ',ctrlKey:true,preventDefault(){}}),()=>keys({code:'KeyY',ctrlKey:true,preventDefault(){}})],
    [commands['Undo world edit'],commands['Redo world edit']],
    [directorCommands['Undo world edit'],directorCommands['Redo world edit']]
  ]){
    assert.ok(call({op:'draft',editor,before:{source:''},after:last,label:'wall'}).ok)
    let result
    app.editorReplay=op=>{result=call({op,editor})}
    undo();assert.deepEqual(result?.draft,{source:''})
    redo();assert.deepEqual(result?.draft,last)
  }
  assert.deepEqual(bare,[])
})
