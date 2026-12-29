import test from 'node:test'
import assert from 'node:assert/strict'
import {printerSummary} from '../web/deskglance.js'
import printerApp from '../web/apps/printer.js'

test('resident printer summary keeps flying jobs, fabricator queue and tray distinct',()=>{
  const s={prints:[{name:'Wall',i:2,total:10}],fabrication:{
    legacy:{id:1,name:'Legacy bracket',by:'Leo',progress:.5,remaining:4},
    queue:[{id:2,name:'Hinge',by:'Nia',progress:.25,remaining:8}],
    tray:{id:3,name:'Lamp',by:'Leo'},reserve:516
  }}
  const text=printerSummary(s)
  assert.match(text,/Flying printer: Wall 2\/10/)
  assert.match(text,/Fabricator active: Legacy bracket by Leo 50% \(4 s left\)/)
  assert.match(text,/Fabricator queue: Hinge by Nia 25% \(8 s left\)/)
  assert.match(text,/Fabricator tray: Lamp by Leo/)
  assert.match(text,/reserve: 516 units/)
})

test('old snapshots remain readable and empty states do not claim a queued print',()=>{
  assert.match(printerSummary({deskQueue:[{name:'Old snapshot job',done:1,total:5}]}),/Old snapshot job 1\/5/)
  assert.equal(printerSummary({}), 'No pending jobs. Queue: none.')
})

test('Printer view labels separate queues and reports actual normalized progress',()=>{
  const labels=[],bars=[]
  const ui={colors:{accent:'accent',muted:'muted'},text:(v)=>labels.push(v),panel:(...v)=>bars.push(v)}
  printerApp.draw(null,{w:900,h:938},{flights:[{name:'Flight',done:1,total:4}],fabrication:{legacy:null,
    queue:[{name:'Hinge',progress:.25,remaining:3}],tray:{name:'Lamp'},reserve:400}},ui)
  for(const label of ['Flying printer','Fabricator · active bed','Fabricator · queue','Fabricator · finished tray','25% · 3 s left','Lamp'])assert.ok(labels.some(v=>String(v).includes(label)),label)
  assert.equal(bars.length,0)
})

test('all flying jobs and the full fabricator queue remain visible with a finished tray',()=>{
  const rows=(prefix,n)=>Array.from({length:n},(_,i)=>({id:i+1,name:prefix+' '+(i+1),by:i%2?'Nia':'Leo',progress:(i+1)/n,remaining:n-i}))
  const seen=[],outside=[]
  const ui={colors:{accent:'accent',muted:'muted'},text:(v,x,y)=>{seen.push(String(v));if(y>938)outside.push([v,y])},panel(){}}
  printerApp.draw({}, {w:1920,h:938},{flights:rows('Flight',10),fabrication:{legacy:rows('Bed',1)[0],queue:rows('Queued',12),tray:{name:'Finished part',by:'Nia'},reserve:10}},ui)
  for(const name of [...rows('Flight',10).map(j=>j.name),...rows('Queued',12).map(j=>j.name),'Bed 1','Finished part'])assert.ok(seen.some(v=>v.startsWith(name)),name)
  assert.ok(seen.includes('Material reserve: 10 units'))
  assert.deepEqual(outside,[])
})

test('compact printer view fits every row at laptop dimensions',()=>{
  const seen=[],outside=[]
  const ui={colors:{accent:'accent',muted:'muted'},text:(v,x,y)=>{seen.push(String(v));if(y>720)outside.push([v,y])},panel(){}}
  const flights=Array.from({length:4},(_,i)=>({name:'Flight '+i,done:i,total:4}))
  const queue=Array.from({length:12},(_,i)=>({name:'Queued '+i,progress:i/12}))
  printerApp.draw({}, {w:1280,h:720},{flights,fabrication:{legacy:{name:'Active'},queue,tray:{name:'Done'},reserve:0}},ui)
  for(const name of [...flights.map(j=>j.name),...queue.map(j=>j.name),'Active','Done'])assert.ok(seen.some(v=>v.startsWith(name)),name)
  assert.deepEqual(outside,[])
})

test('short wide printer view fits a full queue and reserves space for stock status',()=>{
  const seen=[],outside=[]
  const ui={colors:{accent:'accent',muted:'muted'},text:(v,x,y)=>{seen.push(String(v));if(y>400)outside.push([v,y])},panel(){}}
  const flights=Array.from({length:10},(_,i)=>({name:'Flight '+i,done:i,total:10}))
  const queue=Array.from({length:12},(_,i)=>({name:'Queued '+i,progress:i/12}))
  printerApp.draw({}, {w:960,h:400},{flights,fabrication:{legacy:{name:'Active'},queue,tray:{name:'Done'},reserve:10}},ui)
  for(const name of [...flights.map(j=>j.name),...queue.map(j=>j.name),'Active','Done'])assert.ok(seen.some(v=>v.startsWith(name)),name)
  assert.ok(seen.includes('Material reserve: 10 units'))
  assert.deepEqual(outside,[])
})
