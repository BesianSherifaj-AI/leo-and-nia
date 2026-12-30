import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {personSnapshot,seatPose} from '../web/snapshot.js'
import {publicView} from '../web/public-view.js'
import {openPage,flush} from './screen-dom.mjs'

test('5: a real bench stand survives slower UI refreshes at 10x',async t=>{
  const s=createWorld(),p=s.people.You
  s.people.Leo.away=s.people.Nia.away=true
  Object.assign(p,{away:false,x:0,y:0,z:5.6})
  enqueue(s,'You',[{op:'sit',target:'bench'}])
  for(let i=0;i<600&&!p.seated;i++)tick(s,.05)
  assert.equal(p.seated,'bench')
  const state={time:10,sky:{hour:12,sun:{alt:30}},paused:false,
    people:{Leo:{x:0,y:0,z:0},Nia:{x:1,y:0,z:0},You:personSnapshot(p)},minds:{Leo:{},Nia:{}},items:{},gear:{},blocks:{},things:[]}
  const page=await openPage(t,{state,host:{inside:true}})
  const status=page.$('seat-status')
  await page.wait(200)
  assert.equal(status.textContent,'Seated: Stand up to walk')
  await page.canvas.requestPointerLock()
  await flush()
  enqueue(s,'You',[{op:'stand'}])
  let moving=false
  // Nine 60 Hz simulation substeps per 15 ms delivery interval at 10×.
  for(let i=0;i<8;i++){
    for(let k=0;k<9;k++)tick(s,1/60)
    moving||=p.action?.op==='stand'
  }
  assert.equal(moving,true)
  assert.equal(p.sitProgress,0)
  assert.equal(p.seated,null)
  await page.world({people:{...state.people,You:personSnapshot(p)}})
  const event=seatPose(p)
  assert.equal(event.op,'stand')
  await page.host({inside:true,seatPose:{...event,text:'PRIVATE'}})
  assert.equal(status.hidden,false)
  assert.equal(status.textContent,'Standing up')
  await page.wait(1199)
  assert.equal(status.hidden,false)
  await page.wait(1)
  assert.equal(status.hidden,true)
  await page.host({inside:true,seatPose:event})
  assert.equal(status.hidden,true,'a duplicate packet cannot restart the notice')
  assert.equal(personSnapshot(p).seatPose,undefined)
  assert.deepEqual(publicView('S',{host:{seatPose:{...event,text:'PRIVATE'}}}),{host:{seatPose:event}})
  assert.equal(publicView('A',{host:{seatPose:event}}),null)
  assert.equal(page.document.pointerLockElement,page.canvas)
})
