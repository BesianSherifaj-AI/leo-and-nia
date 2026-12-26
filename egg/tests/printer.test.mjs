import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick} from '../web/engine.js'
import {saveBlock} from '../web/blockkit.js'
import {place,cell,press} from '../web/grid.js'
import {printerCommand,printerState,printerStep,printerPiece,flight} from '../web/printer.js'
import {outline,printGeometry} from '../web/printslice.js'
import {saveAsset} from '../web/shelf.js'
import {stations} from '../web/places.js'

const machine=(s,op,args={},by='Leo')=>printerCommand(s,by,{op,...args})
const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))
const near=s=>Object.assign(s.people.Leo,stations.fabricator[0])

test('the exact paid version survives edit, reload, blocked pickup, take, placement and touch',()=>{
  let s=createWorld()
  const a=saveBlock(s,'Leo',{name:'Blue Ember',form:'arch',material:'copper',rules:['when touched: glow 2 s']})
  assert.match(machine(s,'print',{name:'blue ember',count:2}),/Queued #1 2 Blue Ember v1/)
  assert.equal(printerState(s).queue[0].cost,a.price*2)
  saveBlock(s,'Leo',{name:'Blue Ember',form:'cube',material:'stone'})
  s=reload(s)
  assert.equal(printerPiece(s).block,a.id)
  tick(s,.05)
  assert.ok(printerState(s).queue[0].progress>0)
  printerStep(s,90)
  assert.equal(printerState(s).tray.count,2)
  assert.match(machine(s,'take'),/Cannot reach/)
  near(s);s.people.Leo.held='cup';s.people.Leo.heldLeft='box'
  assert.match(machine(s,'take'),/Both hands/)
  s.people.Leo.held=null
  assert.match(machine(s,'take'),/my bag/)
  assert.equal(s.people.Leo.bag[a.id],2)
  assert.match(machine(s,'take'),/Cannot/)
  assert.equal(place(s,-30,0,-60,a.id),'')
  assert.match(press(s,-30,0,-60),/glow 2 s/)
  assert.equal(cell(s,-30,0,-60)[2],1)
})

test('reservations, pauses, cancellation, finite spools and tray back pressure',()=>{
  const s=createWorld()
  assert.match(machine(s,'print',{name:'brick',count:60}),/240 units/)
  assert.match(machine(s,'print',{name:'brick'}),/0 free/)
  assert.match(machine(s,'cancel',{},'Nia'),/Cannot/)
  printerStep(s,2)
  const used=240-printerState(s).spools.reduce((a,b)=>a+b)
  assert.ok(used>0)
  machine(s,'pause')
  const before=printerState(s)
  printerStep(s,15)
  assert.deepEqual(printerState(s),before)
  assert.match(machine(s,'cancel'),new RegExp(used+' already used'))
  assert.match(machine(s,'refill'),/Refilled/)
  assert.equal(printerState(s).reserve,720-used)
  for(const name of ['oak planks','lamp'])assert.match(machine(s,'print',{name}),/Queued/)
  printerStep(s,30);printerStep(s,30)
  assert.equal(printerState(s).queue[0].progress,0)
  assert.match(machine(s,'take',{id:3},'You'),/Cannot/)
  assert.match(machine(s,'take',{id:2},'You'),/Egg chest/)
  assert.equal(s.grid.stores.egg.blocks['oak plank'],1)
  printerStep(s,30)
  assert.equal(printerState(s).tray.name,'lamp')
})

test('a solid keeps its holes, size and source when transferred to a free hand',()=>{
  const s=createWorld()
  const row=saveAsset(s,'Nia',{kind:'solid',name:'Sleeve',data:{nodes:[{id:'rim',op:'turn',profile:[[.28,-.4],[.5,-.4],[.5,.4],[.28,.4]]}],root:'rim'}})
  assert.match(machine(s,'print',{name:row.ref,size:.27}),/Queued/)
  const piece=printerPiece(s),g=printGeometry(piece)
  g.computeBoundingBox()
  assert.ok(Math.abs(g.boundingBox.max.x-g.boundingBox.min.x-.27)<.002)
  const contour=outline(g,.12)
  for(let i=0;i<30;i++){
    const p=contour(i/30)
    if(!p.travel)assert.ok(Math.hypot(p.x,p.z)>.06)
  }
  printerStep(s,30);near(s);s.people.Leo.held='cup'
  assert.match(machine(s,'take'),/left hand/)
  assert.equal(s.people.Leo.heldLeft,s.things.at(-1).id)
  assert.deepEqual(s.things.at(-1).printed,piece)
})

test('part, drawing, site, multi-head projection and invalid print requests',()=>{
  const s=createWorld()
  s.album.push({id:88,title:'Rays',lines:[[0,.5,1,.5,'#ed9020',.04]]})
  s.world.push({id:89,name:'House',cells:[[0,0,0,'#aaabac']]})
  for(const [name,kind] of [['Rays','drawing'],['House','build'],['gear','part']]){
    assert.match(machine(s,'print',{name,kind,size:'hand'}),/Queued/)
    assert.equal(printerPiece(s).kind,kind);machine(s,'cancel')
  }
  for(const cmd of [{name:'brick',count:-1},{name:'brick',size:1},{name:'absent'},{name:'gear',size:NaN},{name:'__proto__'}])assert.match(machine(s,'print',cmd),/^Cannot /)
  s.prints=[{name:'Wall',total:200,i:3,list:Array.from({length:10},(_,i)=>({c:[i,0,0,'brick']})),wait:.35}]
  assert.deepEqual(flight(s).next.map(q=>q.c[0]),[3,4,5])
})
