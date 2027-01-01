import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick} from '../web/engine.js'
import {god} from '../web/god.js'
import {device,isMachine} from '../web/circuits.js'
import {damagedWorld} from './damaged-world.mjs'
import {paintBoard,paintPiece} from '../web/ink.js'
import {saveBlock} from '../web/blockkit.js'

test('bad ink cannot hide the neighbouring strokes in a frame or on a board',()=>{
  let strokes=0
  const canvas={width:300,height:150,getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes++}}}}
  const good=[0,0,1,1,'#ffffff',.02],warn=console.warn
  try{
    console.warn=()=>{}
    for(const paint of [paintPiece,paintBoard])paint(canvas,[good,null,good])
  }finally{console.warn=warn}
  assert.equal(strokes,4)
})
test('a missing block definition in one save cannot borrow a different world’s type',()=>{
  const s=createWorld(),d=saveBlock(s,'Nia',{name:'River clay tile',material:'red brick',form:'slab'})
  s.grid.cells['2,0,17']=[d.id,0,0,0]
  const raw=JSON.parse(JSON.stringify(s))
  assert.equal(upgrade(raw).grid.cells['2,0,17'][0],d.id)
  delete raw.grid.types[d.id]
  const warn=console.warn
  try{console.warn=()=>{};upgrade(raw)}finally{console.warn=warn}
  assert.equal(raw.grid.cells['2,0,17'],undefined)
  assert.equal(raw.damaged['Block 2,0,17'][0],d.id)
})

test('load keeps recoverable work and isolates damaged entries across saves',()=>{
  const raw=damagedWorld(),warnings=[],warn=console.warn
  let s
  try{console.warn=m=>warnings.push(m);s=upgrade(raw)}finally{console.warn=warn}
  assert.equal(s.things[0].v,2)
  assert.equal(s.things[1].food.dish,'rice')
  assert.equal(s.things.length,2)
  for(const a of [s.forms,s.lines,s.boards.garden.lines,s.album[1].lines,s.gallery,Object.keys(s.grid.cells)])assert.equal(a.length,1)
  assert.equal(s.cast.Nia.look.size,1)
  assert.equal(s.world.length,1)
  assert.deepEqual(s.world[0].cells,[[0,0,0,'#ffaa00']])
  assert.ok(warnings.some(x=>x.includes('12 Lost')))
  assert.ok(warnings.some(x=>x.includes('13 Torn')))
  assert.deepEqual(s.damaged['Thing t4'].parts,[null])
  tick(s,.05)
  const reloaded=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(reloaded.damaged,s.damaged)
  assert.equal(reloaded.things[0].v,2)
})
test('a saved in-flight memory review is allowed to retry after reload',()=>{
  const s=createWorld(),m=s.minds.Leo
  m.memoryVersion=3;m.reviewPending=true;m.reviewPendingDay='Monday';m.reviewAttemptDay='Monday'
  const reloaded=upgrade(JSON.parse(JSON.stringify(s))).minds.Leo
  assert.equal(reloaded.reviewPending,false)
  assert.equal(reloaded.reviewPendingDay,undefined)
  assert.equal(reloaded.reviewAttemptDay,'')
})
test('host tools preserve circuits while a legacy gadget travelling at 2 stays a gadget',()=>{
  const s=upgrade(damagedWorld()),h=god(s,{}),t=s.things[0],old=s.things[1]
  old.v=2
  assert.equal(isMachine(old),false)
  const d=device(s,t.id)
  d.controls.lever=1;d.body.test={x:3}
  h.give('Leo',t.id)
  h.thing('move',t.id,{x:2,z:1})
  assert.equal(s.people.Leo.held,null)
  assert.deepEqual(device(s,t.id).body,{})
  assert.equal(device(s,t.id).controls.lever,1)
  h.item(t.id,{x:-1,z:2})
  h.thing('keep',t.id,true)
  assert.match(h.thing('use',t.id),/controls/)
  const clone=h.thing('spawn',t.id,{x:2,z:3})
  assert.equal(clone.v,2)
  assert.equal(t.v,2)
  h.thing('drop',clone.id)
  assert.ok(!s.items[clone.id])
  h.thing('move',old.id,{x:3,z:2})
  assert.equal(old.v,0)
})
test('an empty row among the tasks of a resident is skipped on load and the other rows stay',()=>{
  const s=createWorld(),row={id:7,text:'Water the tomatoes',status:'waiting'}
  s.minds.Leo.tasks=[null,row,null];s.minds.Nia.tasks=[null]
  const raw=JSON.parse(JSON.stringify(s));upgrade(raw)
  assert.deepEqual(raw.minds.Leo.tasks.map(r=>r.id),[7]);assert.deepEqual(raw.minds.Nia.tasks,[])
  assert.equal(raw.minds.Leo.tasks[0].text,'Water the tomatoes')
  for(let i=0;i<60;i++)tick(raw,1/60)
})
