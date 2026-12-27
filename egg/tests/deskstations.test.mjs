import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {setImmediate} from 'node:timers/promises'
import {withDesk} from '../web/deskstations.js'
import {openApp} from '../web/deskapps.js'
import {runComputer,stepDeskPrograms} from '../web/deskprogram.js'
import {createScreenLease} from '../web/desklease.js'
import {deskModel} from '../web/desk.js'
import {compactDesk} from '../web/deskmodel.js'
import {typingKey} from '../web/deskkeys.js'
import {gesture} from '../web/deskgesture.js'
import {deskSender} from '../web/deskpanel.js'
import {receiveParts} from '../web/studiowire.js'

test('studio Egg tools keep their selected desk across the wire, including large model imports',()=>{
  const rows=[],send=deskSender({send:(...msg)=>rows.push(JSON.parse(JSON.stringify(msg)))},'nia')
  for(const kind of ['music','blockKit','modelEdit','workshop']){
    send(kind,{op:'example'})
    assert.deepEqual(rows.shift(),[kind,{op:'example'},'nia'])
  }
  send('program','app','go','games')
  assert.deepEqual(rows.shift(),['program','app','go','games',null,'nia'])
  send('board','ink','wall',[],{width:.03})
  assert.deepEqual(rows.shift(),['board','ink','wall',[],{width:.03}])
  const command={op:'import',name:'Panels',parts:[{vertices:Array(6200).fill(12)}]}
  send('modelEdit',command)
  assert.ok(rows.length>2)
  let draft
  const receive=receiveParts(cmd=>{draft=cmd})
  for(const [kind,id,offset,chunk,name,pc] of rows){
    assert.equal(kind,'modelPart')
    assert.equal(pc,'nia')
    receive(id,offset,chunk,name)
  }
  assert.deepEqual(draft,command)
})

test('only physical keys depress and a Linux key name cannot select a prototype property',()=>{
  const s={time:1,pcs:{nia:{input:'linux'}},minds:{Nia:{pace:1.5}}}
  for(const keys of ['constructor','toString','__proto__']){
    gesture(s,'nia','Nia',{op:'key',keys})
    assert.equal(typingKey(s,'nia'),null)
  }
  const g=gesture(s,'nia','Nia',{op:'type',text:'Hi there'})
  assert.equal(g.rate,12)
  assert.equal(typingKey(s,'nia').key,'h')
  assert.ok(!JSON.stringify(s).includes('Hi there'))
  s.time=g.until
  assert.equal(typingKey(s,'nia'),null)
})

test('both Egg programs advance and shutting down Nia leaves Leo running',()=>{
  const s={time:0,pcs:{leo:{input:'egg'},nia:{input:'egg'}}}
  const source='count = 0\ndef frame(dt):\n    global count\n    count = count + 1\n'
  openApp(s,'Leo','home');runComputer(s,'Leo',source)
  withDesk(s,'nia',()=>{openApp(s,'Nia','home');runComputer(s,'Nia',source)})
  assert.equal(s.monitor.by,'Leo')
  assert.equal(s.pcs.nia.monitor.by,'Nia')
  for(let i=0;i<10;i++){s.time+=.02;stepDeskPrograms(s,.02)}
  assert.ok(s.monitor.frames>0)
  assert.equal(s.monitor.frames,s.pcs.nia.monitor.frames)
  withDesk(s,'nia',()=>openApp(s,'Nia','home','shutdown'))
  assert.equal(s.pcs.nia.desk.ui.off,true)
  assert.equal(s.pcs.nia.monitor.running,false)
  assert.equal(s.monitor.running,true)
  withDesk(s,'nia',()=>openApp(s,'Nia','home','power on'))
  assert.equal(s.pcs.nia.desk.ui.off,false)
})

test('a private display replaces the current image and fetches again when shown',async()=>{
  let hidden=false,frames=0,status=''
  const lease=createScreenLease('nia',{
    headers:{'X-Room-Key':'test-only'},
    request:async path=>({ok:true,json:()=>({state:'on',n:5,hidden}),blob:()=>({path})}),
    bitmap:async()=>({close(){}}),onFrame(){frames++},onStatus(value){status=value}
  })
  lease.update(true,0);await setImmediate()
  assert.equal(frames,1)
  hidden=true;lease.update(true,400);await setImmediate()
  assert.match(status,/hidden/);assert.equal(frames,1)
  hidden=false;lease.update(true,2000);await setImmediate()
  assert.equal(frames,2)
  lease.clear()
})

test('the compact model shares GLB screen geometry and leaves one draw for moving keycaps',async()=>{
  const file=await readFile(new URL('../web/models/computer.glb',import.meta.url))
  const request=globalThis.fetch,bitmap=globalThis.createImageBitmap
  let source
  try{
    globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)})
    globalThis.createImageBitmap=async()=>({width:1,height:1})
    source=await deskModel(x=>x)
  }finally{globalThis.fetch=request;globalThis.createImageBitmap=bitmap}
  const copy=compactDesk(source,x=>x),meshes=[]
  copy.root.traverse(node=>{if(node.isMesh)meshes.push(node)})
  assert.equal(meshes.length,7)
  assert.equal(copy.nodes.chair.children.length,2)
  assert.equal(copy.nodes.screen.children[0].geometry,source.nodes.screen.children[0].geometry)
  assert.ok(meshes.every(mesh=>[...mesh.geometry.attributes.position.array].every(Number.isFinite)))
})
