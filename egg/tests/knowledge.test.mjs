// knowledge.sql tells residents how to work a machine and use other things. Every row is held against the engine here,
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
import {apply,init} from '../web/workshop.js'
import {workshopHelp} from '../web/workshopHelp.js'
import {sizes} from '../web/things.js'
import {ROOM,putIn,takeOut,storeAt} from '../web/store.js'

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

// ---------- What is not worked through operate ----------
const steps=subject=>all('select step,feedback,says from procedure where subject=? order by position',subject)
const topic=id=>all('select * from topic where id=?',id)[0]
const needs=(subject,position)=>all('select get,says from prerequisite where subject=? and position=?',subject,position)[0]
// A resident with these steps in one order. Returns the world and every line that came back.
async function plan(list,prepare){
  const s=world(),log=[]
  prepare?.(s)
  const life=createLife(s,{brain:async kind=>kind==='hear'?{kind:'order',steps:list,finished:true}:{steps:[],then:'finished'},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  life.hear('Leo','Room','Leo, please do this.','Leo')
  for(let i=0,quiet=0;i<4000&&quiet<200;i++){
    tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))
    for(const line of s.minds.Leo.doing?.log||[])if(!log.includes(line))log.push(line)
    quiet=log.length&&!s.minds.Leo.doing?quiet+1:0
  }
  return {s,log:log.join('\n')}
}
// A resident who starts with the step of the catalogue and then types these sheets, one each turn.
async function desk(sheets,s=world()){
  const seen=[]
  const life=createLife(s,{brain:async(kind,c)=>{
    if(!['code','act'].includes(kind))return {mode:'pass'}
    seen.push(c.done?.at(-1)||'')
    if(kind==='act')return {steps:[],then:'finished'} // The desk was left, because the building failed.
    const text=sheets[seen.length-1]
    return {program:'',say:'',think:'',...(text?{do:'workshop',workshop:{rev:c.workshop.rev,ops:[{op:'sheet',text}]}}:{do:'leave'})}
  },ready:()=>true,demo:()=>false,eyes:()=>null,picture:()=>null,model:()=>({ready:true,room:48000,sees:false}),
    random:()=>.4,engaged:()=>false,changed(){},speak(){}})
  life.order('Leo',{text:'Build a lamp',steps:[JSON.parse(needs('workshop',1).get)],fin:false})
  for(let i=0;i<9000&&seen.length<=sheets.length;i++){tick(s,.05);life.step();await null;await null}
  assert.equal(seen.length,sheets.length+1,'every sheet was answered')
  return {s,seen:seen.slice(1)}
}
const typist=()=>{const s=world();Object.assign(s.people.Leo,{x:-5.22,y:0,z:-1.15});init(s);return s}
const type=(s,text)=>apply(s,'Leo',{rev:s.work.drafts.Leo?.rev||0,ops:[{op:'sheet',text}]})
const lamp=JSON.parse(topic('workshop').example).sheet

test('the printer procedure runs as written and gives the promised lines',async()=>{
  const rows=steps('printer'),{log}=await plan(rows.map(r=>JSON.parse(r.step)))
  for(const r of rows)assert.ok(log.includes(r.feedback),r.feedback+' in '+log)
  assert.deepEqual(JSON.parse(needs('printer',1).get),example('refill'))
})
test('the workshop procedure builds a lamp that lights, one step each turn',async()=>{
  const rows=steps('workshop'),{s,seen}=await desk(rows.map(r=>JSON.parse(r.step).sheet))
  rows.forEach((r,i)=>assert.ok(seen[i].includes(r.feedback),r.feedback+' in '+seen[i]))
  assert.match(seen[4],/it is in my hand now/);assert.equal(s.things.length,1)
})
test('the workshop example is one sheet that is tested, saved and built',()=>{
  const r=type(typist(),lamp);assert.ok(r.ok,r.text);assert.equal(r.job.thing.size,'table');assert.equal(r.faults.length,0)
  assert.ok(lamp.includes(JSON.parse(needs('workshop',2).get).sheet))
  assert.equal(type(typist(),lamp.replace('power b sw lp; ','')).ok,false,'without the battery line')
})
test('the sizes in the workshop text are the engine\'s',()=>{
  const told=[...topic('workshop').basics.matchAll(/(hand|table|big|ride) ([\d.]+) m/g)].map(m=>[m[1],+m[2]])
  assert.deepEqual(Object.fromEntries(told),{...sizes})
})
test('each workshop refusal in the catalogue is given by the real editor, and its remedy works',()=>{
  const bare='new assembly lamp; add b battery; add lp lamp on b right; test; save; build'
  const wide='new assembly lamp table; add b battery; add lp lamp 1 0 0; power b lp; wire b.plus lp.in; test; save; build'
  const cross='new assembly x; add sw switch; add s2 switch .1 0 0; wire sw.out s2.out'
  const cases={
    'Test stopped build':[bare,s=>assert.ok(type(s,'revise; + power b lp; + wire b.plus lp.in').job)],
    'Signals need one output and one input':[cross,s=>assert.ok(type(s,lamp).ok)],
    ' m exceeds ':[wide,s=>assert.ok(type(s,wide.replace('lamp table','lamp big')).job)],
    'Unknown kind':['new assembly x; add g gizmo',()=>{for(const q of ['help','help lamp'])assert.ok(workshopHelp(q))}],
    'There is no earlier sheet to revise':['revise; 1 add b battery',s=>assert.ok(type(s,lamp).ok)],
    'Build an assembly':['new solid pebble; ball a .2 .2 .2; test; save; build',s=>{
      assert.ok(type(s,'new solid pebble; ball a .2 .2 .2; test; save').ok)
      assert.match(printerCommand(s,'Leo',{op:'print',name:'pebble'}),/^Queued #/)}],
  }
  assert.deepEqual(all("select says from fault where machine='workshop'").map(r=>r.says).sort(),Object.keys(cases).sort())
  for(const [says,[sheet,cure]] of Object.entries(cases)){
    const s=typist(),r=type(s,sheet)
    assert.equal(r.ok,false,says);assert.ok(r.text.includes(says),r.text);cure(s)
  }
})
test('a step that was left out is named by the editor',()=>{
  const [first,edit,,save]=steps('workshop')
  const s=typist(),sheet=r=>JSON.parse(r.step).sheet
  assert.ok(type(s,sheet(edit)).text.includes(first.says));assert.ok(type(s,sheet(first)).ok)
  assert.ok(type(s,'save').text.includes(edit.says));assert.ok(type(s,sheet(edit)).ok)
  assert.ok(type(s,'build').text.includes(save.says));assert.ok(type(s,'save').ok);assert.ok(type(s,'build').job)
  Object.assign(s.people.Leo,{x:0,z:0});assert.ok(type(s,'test').text.includes(needs('workshop',1).says))
})
test('an occupied printer holds the workshop up until the print is taken',async()=>{
  const s=world(),row=needs('workshop',3)
  printerCommand(s,'You',{op:'print',name:'brick',count:1})
  for(let i=0;i<400&&!printerState(s).tray;i++)tick(s,.05)
  const {seen}=await desk([lamp],s);assert.ok(seen[0].includes('did not work out. '+row.says),seen[0]);assert.ok(!s.things.length)
  assert.match(printerCommand(s,'Leo',command(JSON.parse(row.get))),/^Took 1 /)
  assert.match((await desk([lamp],s)).seen[0],/Made “lamp”/)
})
test('the chest and hand procedures run as written',async()=>{
  for(const [id,prepare] of [['chest',s=>{s.people.Leo.bag={'oak plank':4}}],['hands']]){
    const rows=steps(id),{log}=await plan(rows.map(r=>JSON.parse(r.step)),prepare)
    for(const r of rows)assert.ok(log.includes(r.feedback),r.feedback+' in '+log)
    assert.ok(rows.some(r=>r.step===topic(id).example))
  }
})
test('the chest numbers and refusals are the engine\'s',()=>{
  const s=world(),p=s.people.Leo,text=topic('chest').basics
  const put=(what,count)=>putIn(s,'Leo','egg',what,count),take=(what,count)=>takeOut(s,'Leo','egg',what,count)
  assert.ok(text.includes('holds '+ROOM.chest+' blocks and '+ROOM.things+' things. A bag holds '+ROOM.bag+' blocks'))
  p.bag={brick:100};assert.match(put('brick',0).text,/^Put 100 brick/);assert.match(take('brick',0).text,/^Took 64 brick/)
  const told=[take('gold',1).text,put('gold',1).text]
  Object.assign(p,{held:'apple',heldLeft:null});p.bag={apple:3}
  assert.equal(put('apple',1).text,'Put the apple into the chest');assert.equal(p.held,null)
  storeAt(s,'egg').things=Array.from({length:ROOM.things},(_,i)=>({id:'x'+i,name:'x'+i}))
  p.held='orange';told.push(put('orange',1).text)
  for(const {says} of all("select says from fault where machine='chest'"))assert.ok(told.some(t=>t.includes(says)),says)
  storeAt(s,'egg').things=[{id:'apple',name:'apple'}];p.heldLeft='ball'
  assert.ok(take('apple',1).text.includes('Both hands are full'));p.heldLeft=null;assert.ok(take('apple',1).ok)
})
test('the hand rules and refusals are the engine\'s',()=>{
  const s=world(),p=s.people.Leo,ops=step=>compile(s,'Leo',step).ops
  const hold=(held,heldLeft)=>Object.assign(p,{held,heldLeft}),told=[]
  hold(null,null);assert.equal(ops({do:'take',what:'apple'}).at(-1).hand,'right')
  told.push(compile(s,'Leo',{do:'give',who:'You'}).result)
  hold('orange',null);assert.equal(ops({do:'take',what:'apple'}).at(-1).hand,'left')
  hold(null,'orange');for(const step of [{do:'give',who:'You'},{do:'put on',where:'floor'}])assert.ok(ops(step).some(o=>o.op==='swap'))
  hold('ball','orange');for(const step of [{do:'give',who:'You'},{do:'put on',where:'floor'}])assert.ok(!ops(step).some(o=>o.op==='swap'))
  assert.deepEqual(ops({do:'drop'}).map(o=>o.hand),['right','left'])
  told.push(compile(s,'Leo',{do:'take',what:'apple'}).result)
  storeAt(s,'egg').things=[{id:'t9',name:'box'}];told.push(takeOut(s,'Leo','egg','box',1).text);hold(null,null)
  s.things.push({id:'t8',name:'tractor',parts:[],big:2});s.items.t8={x:0,y:0,z:0}
  told.push(compile(s,'Leo',{do:'take',what:'tractor'}).result)
  for(const {says} of all("select says from fault where machine='hands' union all select says from procedure where subject='hands' and says is not null"))
    assert.ok(told.some(t=>t.includes(says)),says+' in '+told)
})
