// After a restart their own work waits for their decision. Host orders go on by themselves.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {begin} from '../web/agenda.js'

function world(s,pick=()=>({do:'doing nothing',minutes:1,posture:'keep'})){
  const asked=[]
  const life=createLife(s,{brain:async(kind,c)=>{asked.push([kind,c]);return kind==='choose'?pick(c):{steps:[],then:'finished',say:'',stay:true}},
    ready:()=>true,demo:()=>false,model:()=>({ready:true,room:16384,slots:2,sees:false}),engaged:()=>false,changed(){}})
  const run=async seconds=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step(.05);await new Promise(r=>setImmediate(r))}}
  return {s,life,run,asked}
}
const first=()=>{const s=createWorld();for(const [n,m] of Object.entries(s.minds))m.initiative=n==='Leo';return s}
const reload=s=>upgrade(JSON.parse(JSON.stringify(s)))
const drawing=s=>begin(s,'Leo',{kind:'draw',idea:'a boat',mine:true,data:{log:[],title:'a boat'}})

test('own work waits, the fact is told and going on is one option',async()=>{
  const a=world(first());drawing(a.s);await a.run(.5);assert.ok(a.s.people.Leo.action)
  const b=world(reload(a.s))
  assert.equal(b.s.minds.Leo.doing,null)
  await b.run(3)
  const [,c]=b.asked.find(([kind,q])=>kind==='choose'&&q.name==='Leo')
  assert.ok(c.options.includes('go on with: drawing “a boat”'),c.options.join(', '))
  assert.ok(c.story.some(q=>q.includes('The world was started again. What you were doing waits: drawing “a boat”. You can go on with it or not.')))
  assert.notEqual(b.s.minds.Leo.doing?.kind,'draw')
})
test('choosing it goes on with the same drawing',async()=>{
  const a=world(first());drawing(a.s);await a.run(.5)
  const b=world(reload(a.s),c=>({do:c.options.find(q=>q.startsWith('go on with: '))||'doing nothing',minutes:1}))
  await b.run(2)
  assert.equal(b.s.minds.Leo.doing?.kind,'draw');assert.equal(b.s.minds.Leo.doing.title,'a boat')
})
test('an order of the host goes on after a restart without a question',async()=>{
  const a=world(first());a.life.order('Leo',{text:'Draw a tree',goal:goalFor('draw','a tree')});await a.run(.5)
  const b=world(reload(a.s))
  assert.equal(b.s.minds.Leo.doing?.kind,'draw')
  await b.run(1);assert.ok(!b.asked.some(([kind,c])=>kind==='choose'&&c.name==='Leo'))
})
