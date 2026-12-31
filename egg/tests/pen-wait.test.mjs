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
