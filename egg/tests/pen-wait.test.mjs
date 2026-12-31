// What a resident does when a drawing has no pen to start with. No model, browser or server.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {begin,next} from '../web/agenda.js'
import {createLife,goalFor} from '../web/life.js'
import {mind,rig} from './life-rig.js'

const takeAllPens=s=>Object.assign(s.people.Nia,{held:'pen',belt:'pen2',pocket:'pen3'})
const draw=(s,data={})=>begin(s,'Leo',{kind:'draw',idea:'a tree',mine:true,data:{log:[],...data}})
const quiet=s=>{s.settings.auto=false;for(const m of Object.values(s.minds))m.initiative=false}

test('a drawing without a free pen ends after a bounded wait and says why',async()=>{
  const {s,life,run}=rig({brain:mind({}).brain});quiet(s);takeAllPens(s)
  draw(s)
  const labels=new Set();let ended
  await run(40,()=>{if(s.minds.Leo.doing?.kind==='draw')labels.add(life.label('Leo'));else ended??=s.time})
  assert.ok(ended>=15&&ended<=30,'ended at '+ended)
  assert.ok(labels.has('No pen is free'))
  assert.ok(!labels.has('Getting a pen'),[...labels].join())
  assert.match(s.minds.Leo.lastFail,/No free pen is available/)
  assert.equal(s.minds.Leo.recent.at(-1).ok,false)
  assert.equal(s.people.Nia.held,'pen')
})

test('a larger task hears that no pen was free',async()=>{
  const {s,run}=rig({brain:mind({act:{steps:[],then:'cannot'}}).brain});quiet(s);takeAllPens(s)
  const task=begin(s,'Leo',{kind:'task',idea:'draw a tree',mine:true,data:{log:[]}})
  draw(s,{under:task})
  await run(30)
  assert.match(task.log.join('\n'),/No free pen is available/)
})

test('an ordered drawing without a pen rests with the reason after one wait',async()=>{
  const {s,life,run}=rig({brain:mind({}).brain});quiet(s);takeAllPens(s)
  const row=life.order('Leo',{text:'Draw a tree',goal:goalFor('draw','a tree')})
  await run(30)
  assert.equal(row.status,'paused')
  assert.match(row.block.reason,/No free pen is available/)
  assert.match(s.minds.Leo.lastFail,/No free pen is available/)
})

test('a pen that comes free in time is fetched and the wait starts over',()=>{
  const s=createWorld();takeAllPens(s)
  const a=draw(s)
  for(let i=0;i<5;i++)assert.equal(next(s,'Leo').wait,1.5)
  s.people.Nia.held=null
  assert.ok(next(s,'Leo').act.some(o=>o.op==='take'&&o.target==='pen'))
  assert.equal(a.drawPhase,'Getting a pen')
  assert.equal(a.penWaits,undefined)
})

test('a pen in the own pocket counts as a pen',()=>{
  const s=createWorld();takeAllPens(s)
  Object.assign(s.people.Nia,{pocket:null});s.people.Leo.pocket='pen3'
  draw(s)
  assert.deepEqual(next(s,'Leo').act,[{op:'retrieve',target:'pocket'}])
})

test('an ordered drawing with an apple in the hand rests at once with the true reason',async()=>{
  const {s,life,run}=rig({brain:mind({}).brain});quiet(s)
  s.people.Leo.held='apple'
  const row=life.order('Leo',{text:'Draw a tree',goal:goalFor('draw','a tree')}),labels=[]
  await run(.5,()=>labels.push(life.label('Leo')))
  assert.equal(row.status,'paused')
  assert.match(row.block.reason,/right hand is occupied: apple/)
  assert.equal(row.block.tries,1)
  assert.match(s.minds.Leo.lastFail,/right hand is occupied: apple/)
  assert.ok(!labels.includes('Getting a pen'),labels.join())
  // The apple is still the resident's own business.
  assert.equal(s.people.Leo.held,'apple')
})

test('the eraser goes back to the tray before the pen, and the label says so',async()=>{
  const {s,life,run}=rig({brain:mind({}).brain});quiet(s)
  s.people.Leo.held='eraser'
  draw(s)
  const labels=[]
  await run(25,()=>{const q=life.label('Leo');if(labels.at(-1)!==q)labels.push(q)})
  const down=labels.indexOf('Putting something down'),pen=labels.indexOf('Getting a pen')
  assert.ok(down>=0&&pen>down,labels.join())
})

test('without a mind an open drawing reads as paused, keeps its marks and goes on afterwards',async()=>{
  const s=createWorld();quiet(s)
  let on=true
  const model=mind({stroke:()=>({strokes:[{d:'line 65 50 85 50'}],title:'Line',then:'finished'})})
  const life=createLife(s,{brain:model.brain,ready:()=>on,demo:()=>false,picture:()=>'data:image/jpeg;base64,AA==',eyes:()=>null,engaged:()=>false,changed(){},speak(){}})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;each?.()}}
  const a=draw(s)
  await run(.5)
  assert.equal(life.label('Leo'),'Getting a pen')
  // The body finishes the steps it already has. Only then nothing moves any more.
  on=false
  await run(.1)
  assert.equal(life.label('Leo'),'Getting a pen')
  await run(20)
  assert.ok(!s.people.Leo.action&&!s.people.Leo.queue.length)
  assert.equal(life.label('Leo'),'Paused')
  assert.equal(s.minds.Leo.doing,a)
  s.people.Leo.held=null
  assert.equal(life.label('Leo'),'Paused')
  const ops=a.ops
  await run(60)
  assert.equal(s.minds.Leo.doing,a);assert.equal(a.ops,ops);assert.equal(s.album.length,0)
  on=true
  await run(60)
  assert.equal(s.album.length,1);assert.equal(s.album[0].title,'Line')
})

test('a drawing that has not started yet does not claim to fetch a pen',()=>{
  const {s,life}=rig({brain:mind({}).brain})
  draw(s)
  assert.equal(life.label('Leo'),'Drawing')
  s.people.Leo.held='apple'
  assert.equal(life.label('Leo'),'Drawing')
})
