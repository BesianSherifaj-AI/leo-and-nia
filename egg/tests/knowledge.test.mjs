// knowledge.sql tells residents how to work a machine. Every row is held against the engine here,
// so an instruction cannot go stale without a failing test.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {compile,scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {printerCommand,printerState} from '../web/printer.js'
import {solids} from '../web/places.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...v)=>db.prepare(sql).all(...v)
const command=({do:_,what,...cmd})=>cmd
const example=op=>JSON.parse(all('select example from operation where machine=? and op=?','printer',op)[0].example)
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const beside=(s,n)=>Object.assign(s.people[n],{x:5.12,z:1.25,y:0})

test('every printer example is accepted by the real printer',()=>{
  const s=world();beside(s,'Leo')
  const say=op=>printerCommand(s,'Leo',command(example(op)))
  assert.match(say('print'),/^Queued #1 4 /)
  assert.match(say('pause'),/^Paused #1/);assert.match(say('resume'),/^Resumed #1/);assert.match(say('cancel'),/^Cancelled #1/)
  s.grid.fabricator.spools=[10,10]
  assert.match(say('refill'),/^Refilled 220 units/)
  printerCommand(s,'Leo',command(example('print')))
  for(let i=0;i<400&&!printerState(s).tray;i++)tick(s,.05)
  beside(s,'Leo')
  assert.match(say('take'),/^Took 4 /)
})
test('the numbers in the instructions are the engine\'s',()=>{
  const s=world(),print=cmd=>printerCommand(s,'Leo',{op:'print',...cmd})
  const {high}=all("select high from argument where name='count'")[0]
  assert.match(print({name:'brick',count:high+1}),/Choose 1 to 64/)
  assert.match(print({name:'brick',count:10}),/for 40 units/)
  assert.match(print({name:'lamp',count:1}),/for 7 units/)
  for(const size of [.08,.62])assert.match(print({name:'gear',size}),/Queued #/)
  for(const size of [.07,.63])assert.match(print({name:'gear',size}),/fit that size/)
  assert.match(print({name:'brick',count:64}),/of 240/)
})
test('each fault row still matches a sentence of the printer',()=>{
  const code=fs.readFileSync(new URL('../web/printer.js',import.meta.url),'utf8').toLowerCase()
  for(const {says} of all('select says from fault where machine=?','printer'))assert.ok(code.includes(says.toLowerCase()),says)
})
test('a resident hears about the printer and reads it only when standing there',()=>{
  const s=world(),look=()=>scene(s,'Leo',attention(s,'Leo',true)).stations[0]
  Object.assign(s.people.Leo,{x:-3,z:0});assert.deepEqual(look(),{id:'printer',near:false})
  beside(s,'Leo');assert.equal(look().near,true);assert.match(look().state,/Tray empty/)
})
test('nobody works the printer from across the room, and an unknown machine is refused',()=>{
  const s=world();assert.equal(compile(s,'Leo',{do:'operate',what:'oven',op:'print'}).bad,true)
  const {ops}=compile(s,'Leo',example('print'))
  assert.deepEqual(ops.slice(-2).map(o=>o.op),['station','operate']);assert.equal(ops.at(-2).target,'fabricator')
  assert.deepEqual(compile(s,'Leo',example('take')).ops.slice(-2).map(o=>o.op),['station','collect'])
})
test('print, wait and take in one plan: the body walks there and carries the blocks',async()=>{
  for(const who of ['Leo','Nia']){
    const s=world(),calls=[]
    const life=createLife(s,{brain:async kind=>{calls.push(kind);return kind==='hear'?
      {kind:'order',steps:[example('print'),{do:'wait',seconds:16},example('take')],finished:true}:{steps:[],then:'finished'}},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
    life.hear(who,'Room',who+', print four oak planks.',who)
    const got=()=>Object.values(s.people[who].bag||{}).reduce((a,b)=>a+b,0)
    for(let i=0;i<2400&&!got();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.equal(got(),4,who)
    assert.ok(Math.hypot(s.people[who].x-solids.fabricator.x,s.people[who].z-solids.fabricator.z)<=1.35,who)
    assert.deepEqual(calls,['hear'],who+' needed one decision')
  }
})
