// knowledge.sql tells residents how to work a machine and use other things. Every row is held against the engine here,
// so an instruction cannot go stale without a failing test.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {installNodeModeller} from './lab/node-modeller.mjs'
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
// Plain ? only: Node 22 does not bind positional values to numbered parameters such as ?1.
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

// ---------- OPUS rows ----------
// Each topic: its procedure is done in the real engine, then every refusal is provoked and its way out is taken.
import {enqueue} from '../web/engine.js'
import {deskSpot} from '../web/deskstations.js'
import {god} from '../web/god.js'
import {fountainProblem} from '../web/fountain.js'
import {cook} from '../web/senses.js'
import {profile} from '../web/deskstate.js'
import {connectPhone} from '../web/phoneworld.js'
import {call,initPhones} from '../web/messages.js'
import {place as placeBlock} from '../web/grid.js'
import * as places from '../web/place.js'
import * as plans from '../web/plans.js'

// A resident who answers every turn with the next row: steps on foot, commands at the desk, the pot, a choice in the garden.
// Steps on foot come as one plan up to a start. null ends a plan early, so what follows is a new decision.
async function perform(rows,prepare,during){
  const s=world(),log=[],left=rows.map(r=>r&&({...r}))
  prepare?.(s)
  const add=line=>{if(line&&!log.includes(line))log.push(line)}
  const foot=()=>{const out=[];while(left.length){const r=left.shift();if(!r&&out.length)break;if(!r)continue;out.push(r);if(r.do==='start')break}return out}
  const life=createLife(s,{brain:async(kind,c)=>{
    c.done?.forEach(add)
    if(kind==='hear')return {kind:'order',steps:foot(),finished:false}
    if(kind==='act'){const list=foot();return {steps:list,then:list.length?'keep going':'finished'}}
    if(kind==='code')return {program:'',name:'',say:'',think:'',...(left.shift()||{do:'leave'})}
    if(kind==='cook')return left.shift()||{mode:'pass'}
    if(kind==='step')return left.shift()||{next:'finished here'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,
    changed(){},eyes:()=>null,picture:()=>null,speak(){}})
  life.hear('Leo','Room','Leo, please do this.','Leo')
  for(let i=0,quiet=0;i<40000&&quiet<200;i++){
    during?.(s);tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))
    for(let a=s.minds.Leo.doing;a;a=a.under)a.log?.forEach(add)
    add(s.minds.Leo.result?.result)
    quiet=log.length&&!s.minds.Leo.doing?quiet+1:0
  }
  assert.equal(left.length,0,'every row was used: '+JSON.stringify(left)+log.join('\n'))
  return {s,log}
}
// The feedback lines of a procedure, in their order.
const promised=(id,log)=>{
  let from=0
  for(const r of steps(id)){const at=log.findIndex((line,i)=>i>=from&&line.includes(r.feedback));assert.ok(at>=0,id+': '+r.feedback+' in '+log.join('\n'));from=at}
}
// Replay just the Linux responses. The desk, travel, workshop, printer and hands run as usual.
async function engineering(t,id,text,command,bring){
  const s=world(),log=[],rows=steps(id).map(r=>JSON.parse(r.step))
  const start=JSON.parse(needs(id,1).get)
  const desktop=createLinuxDesktop(s,{api:async(route,req)=>{
    assert.equal(route,'resident-pc')
    if(req.op==='context')return {ok:true,state:'on',installed:true}
    if(req.op==='run'){
      assert.match(req.command,command)
      return {ok:true,done:true,code:0,text:'private terminal receipt'}
    }
    assert.equal(req.op,'bring')
    return bring(req)
  }})
  t.after(()=>desktop.close())
  const life=createLife(s,{desktop,ready:()=>true,model:()=>({ready:true,sees:false}),engaged:()=>false,changed(){},
    async brain(kind,c){
      if(kind==='code'){
        if(c.linux)log.push(c.linux.text)
        log.push(...c.done||[])
        if(c.app)log.push('Current window: '+c.app)
        const r=rows.shift()||{do:'leave'}
        if(r.do==='linux'||r.do==='egg')assert.ok(c.linux,'the resident is seated for '+r.do)
        if(r.sheet||r.ops)return {do:'workshop',workshop:{rev:c.workshop.rev,ops:r.ops||[{op:'sheet',text:r.sheet}]}}
        return r
      }
      if(kind==='act'){
        log.push(...c.done)
        if(!rows.length)return {steps:[],then:'finished'}
        return {steps:[rows.shift()],then:'keep going'}
      }
      return {mode:'pass'}
    }})
  const task=life.order('Leo',{text,steps:[start],fin:false})
  for(let i=0;i<6000&&task.status!=='done';i++){
    tick(s,.05);life.step()
    await new Promise(setImmediate)
  }
  promised(id,log)
  assert.ok(!JSON.stringify(s).includes('private terminal receipt'))
  return s
}
test('the OpenSCAD procedure goes from the Linux desk to one live job, status and pickup',async t=>{
  t.after(installNodeModeller())
  const s=await engineering(t,'openscad','Design a case and get it from the printer.',/cd \/drive\/world .*openscad -o case\.stl case\.scad/,req=>{
    assert.equal(req.place,'printer')
    assert.equal(req.path,'world/case.stl')
    return {ok:true,name:'case',stl:fs.readFileSync(new URL('fixtures/scad/case.stl',import.meta.url),'base64')}
  })
  assert.equal(s.grid.fabricator.serial,1)
  assert.equal(s.people.Leo.held,s.things.find(q=>q.name==='case').id)
})
test('the ngspice procedure returns with the built lamp, binds it and reads both switch positions',async t=>{
  const indicator=JSON.parse(execFileSync(process.platform==='win32'?'py':'python3',
    ['-B','-c','import json, test_indicator; print(json.dumps(test_indicator.replay()[0]))'],
    {cwd:new URL('./',import.meta.url),encoding:'utf8'}))
  const s=await engineering(t,'ngspice','Simulate the circuit and test a workshop lamp.',/cd \/drive\/world .*indicator\.py solve led\.cir --r 220 -o out\.json/,req=>{
    assert.equal(req.place,'indicator')
    assert.equal(req.path,'world/out.json')
    return {ok:true,indicator}
  })
  assert.deepEqual(s.work.devices.t1.indicator.result,indicator)
  assert.equal(s.things.length,1)
})
// What knowledge.after gives somebody who reads this line: the first topic that knows it, a fault before a missing step.
const way=line=>{
  for(const {id} of all('select id from topic order by rowid')){
    const found=all(`select move from (select 1 as rank,says,remedy as move from fault where machine=? union all
      select 2,says,get from prerequisite where subject=? union all select 3,says,step from procedure where subject=?)
      where instr(lower(?),lower(says))>0 order by rank,length(says) desc limit 1`,id,id,id,line)
    if(found.length)return {id,move:found[0].move}
  }
}
const order=text=>JSON.parse(/\{"[^}]*\}/.exec(text||'')?.[0]||'null')
const told=(id,says,line)=>{
  assert.ok(line?.includes(says),id+': '+says+' in '+line)
  const found=way(line);assert.equal(found?.id,id,says+' belongs to another topic')
  const own=all('select remedy from fault where machine=? and says=?',id,says)[0]?.remedy
  if(own)assert.equal(found.move,own)
  return order(found.move)
}
const complete=(id,cases)=>assert.deepEqual(cases.map(q=>q[0]).sort(),
  all('select says from fault where machine=? union all select says from prerequisite where subject=? and says is not null union all select says from procedure where subject=? and says is not null order by 1',id,id,id).map(r=>r.says).sort())
const app=(name,program)=>({do:'open app',name,...(program?{program}:{})}),run=(program,name)=>({do:'run',program,...(name?{name}:{})})
const sit=JSON.parse(topic('egg computer').example)
// [refusal, commands of which the last is refused, world before, what must be done before the remedy, what else happens all the while]
async function atDesk(id,cases){
  complete(id,cases)
  for(const [says,commands,prepare,first=[],during] of cases){
    const own=order(all('select remedy from fault where machine=? and says=?',id,says)[0]?.remedy)
    const again=own?.do==='start'?[own,run('print(2+3)')]:[sit,...first,own]
    const {log}=await perform([sit,...commands,...(own&&commands.length?[{do:'leave'}]:[]),...(own?again:[])],prepare,during)
    const ends=log.filter(line=>/^- at the computer.*(finished|did not work)/s.test(line))
    assert.ok(ends[0].includes('did not work'),says+': '+ends[0])
    const move=told(id,says,ends[0]);if(id!=='egg python'||own)assert.deepEqual(move,own)
    if(own){assert.equal(ends.length,2,says);assert.match(ends[1],/: finished/,says+' '+JSON.stringify(own))}
  }
}
const elsewhere=s=>Object.assign(s.people.Leo,{x:12,z:14,y:0})
// One step on foot, done by the engine alone.
function act(s,step,who='Leo',during){
  const {ops,result,bad}=compile(s,who,step)
  if(bad||!ops?.length)return {ok:false,text:result}
  enqueue(s,who,ops)
  const p=s.people[who]
  for(let i=0;i<1600&&(p.action||p.queue.length);i++){during?.(s);tick(s,.05)}
  const r=s.minds[who].practice.at(-1);return {ok:r.ok,text:r.result}
}
const ring=command=>({do:'phone',command})
// [refusal, steps of which the last is refused, world before, what must be done before the remedy]
function onFoot(id,cases){
  complete(id,cases)
  for(const [says,list,prepare,first=[]] of cases){
    const s=world();prepare?.(s);let r
    for(const step of list)if(typeof step==='function')step(s);else r=act(s,typeof step==='string'?ring(step):step)
    assert.equal(r.ok,false,says+': '+r.text)
    const move=told(id,says,r.text);if(!move)continue
    for(const step of first)assert.ok((r=act(s,step)).ok,r.text)
    r=act(s,move);assert.ok(r.ok,says+' '+JSON.stringify(move)+' '+r.text)
  }
}

// ---------- Everyday steps ----------
const everyday=id=>JSON.parse(topic(id).example)
const takeApple=everyday('hands'),bench=everyday('sit'),rise=everyday('stand')
const offer=everyday('give'),release=everyday('drop'),jump=everyday('jump')
const accept=s=>{
  if(s.people.Leo.offer==='You'&&!s.people.You.action)enqueue(s,'You',[{op:'accept',target:'Leo'}])
}
const facingNorth=s=>{elsewhere(s);s.people.Leo.yaw=0}
test('everyday examples give the promised replies in a resident’s plan',async()=>{
  const movingHost=s=>{
    facingNorth(s);Object.assign(s.people.You,{x:12,z:12,yaw:0})
    enqueue(s,'You',[{op:'walk',amount:2}])
  }
  for(const [ids,prepare,during] of [
    [['go','look']], [['follow'],movingHost], [['say','wait']], [['sit','stand']], [['walk','turn','jump'],facingNorth],
    [['give'],s=>god(s,{}).give('Leo','apple'),accept], [['drop'],s=>god(s,{}).give('Leo','apple')]
  ]){
    const {s,log}=await perform(ids.map(everyday),prepare,during)
    for(const id of ids)promised(id,log)
    if(ids.includes('follow')){
      const {Leo,You}=s.people
      assert.ok(You.z<10.1&&Math.hypot(Leo.x-You.x,Leo.z-You.z)<1.6)
    }
    if(ids.includes('give'))assert.equal(s.people.You.held,'apple')
    if(ids.includes('drop'))assert.equal(s.people.Leo.held,null)
    if(ids.includes('walk')){
      const p=s.people.Leo
      assert.ok(Math.hypot(p.x-13,p.z-12)<.05)
      assert.ok(Math.abs(p.yaw-Math.PI/2)<.01)
      const landings=s.minds.Leo.practice.filter(r=>r.op==='jump')
      assert.equal(landings.length,jump.times)
      for(const r of landings)assert.match(r.result,/You jumped \d+ cm high, [\d.]+ s in the air, landed/)
    }
  }
})
test('the step fields have their advertised effects, including limits on speech and movement',async()=>{
  for(const id of ['say','wait','turn'])complete(id,[]) // Speech and waiting have no refusal. Turning shares the walk obstruction.
  const s=world(),job=step=>compile(s,'Leo',step),go=everyday('go'),follow=everyday('follow')
  for(const how of ['walk','run','fly','teleport'])assert.deepEqual(job({...go,how,height:5}),job(go))
  assert.equal(job({...go,run:true}).ops[0].run,true)
  assert.deepEqual(job({...jump,how:'high'}),job(jump))
  assert.equal(job({...follow,seconds:0}).endless,true)
  assert.equal(job(follow).endless,false)
  assert.equal(job({do:'say',text:'  a  b '+'x'.repeat(320)}).say,'a b '+'x'.repeat(296))
  assert.ok(topic('say').basics.includes('300'))
  const {log}=await perform([{do:'say',text:' '},bench,bench,rise,rise])
  for(const words of ['said nothing','Already sitting','stand: Standing'])assert.ok(log.some(line=>line.includes(words)),log)
  assert.ok(act(s,takeApple).ok)
  assert.equal(job(takeApple).result,'Already in the hand')
  assert.equal(act(s,{do:'look',at:'apple'}).text,'Looked at apple in my right hand')
  assert.equal(act(s,{do:'take',what:'orange'}).text,'Left hand holds orange')
  const full=act(s,{do:'take',what:'basketball'})
  assert.equal(full.ok,false)
  assert.ok(act(s,told('hands','Both hands are occupied',full.text)).ok)
  assert.ok(act(s,takeApple).ok)
  assert.ok(act(s,release).ok)
  assert.deepEqual([s.people.Leo.held,s.people.Leo.heldLeft],[null,null])
  const machine=type(typist(),lamp).job.thing
  s.things.push({...machine,id:'t1'});s.people.Leo.held='t1'
  assert.deepEqual(job(release).ops,[{op:'place',target:'floor'}])
})

// Each case causes a real failure and carries out the catalogue's advice in the same world.
function recover(id,cases){
  complete(id,cases)
  for(const [says,attempt,fix] of cases){
    const s=world(),r=attempt(s)
    assert.equal(r.ok,false,says+' in '+r.text)
    const move=told(id,says,r.text),again=fix(s,move)
    assert.ok(again.ok,says+' → '+again.text)
  }
}
test('wrong and unreachable destinations, missing people and a lost trail',()=>{
  const go=everyday('go'),look=everyday('look'),follow=everyday('follow')
  const locked=(s,step)=>{elsewhere(s);s.locked=true;return act(s,step)}
  const reopen=(s,step)=>{s.locked=false;return act(s,step)}
  recover('go',[
    ['I do not know where “',s=>act(s,{do:'go',to:'nowhere'}),s=>act(s,go)],
    ['That is me',s=>act(s,{do:'go',to:'Leo'}),(s,move)=>act(s,move)],
    ['Could not get to ',s=>locked(s,go),s=>reopen(s,go)]
  ])
  recover('follow',[
    ['Nobody to follow',s=>act(s,{...follow,who:'Bob'}),(s,move)=>act(s,move)],
    ['Lost the way to ',s=>locked(s,follow),s=>reopen(s,follow)]
  ])
  recover('look',[
    ['is not in the room',s=>{s.people.Nia.away=true;return act(s,look)},s=>{s.people.Nia.away=false;return act(s,look)}],
    ['Get up before moving',s=>{elsewhere(s);assert.ok(act(s,{do:'lie down'}).ok);return act(s,look)},
      (s,move)=>{assert.ok(act(s,move).ok);return act(s,look)}]
  ])
  const s=world(),r=act(s,{do:'look',at:'nowhere'})
  assert.equal(r.ok,false);told('go','I do not know where “',r.text);assert.ok(act(s,look).ok)
})
test('empty hands, a refused offer, a seated drop and an item taken before it settles',()=>{
  const s=world(),empty=act(s,offer)
  assert.equal(empty.ok,false)
  assert.ok(act(s,told('hands','My hands are empty',empty.text)).ok)
  assert.ok(act(s,offer,'Leo',accept).ok);assert.equal(s.people.You.held,'apple')
  recover('give',[
    ['That person is not here',s=>{
      god(s,{}).give('Leo','apple')
      // Isolate the handover check. A missing name at the start would already fail on the way there.
      const handover=compile(s,'Leo',{...offer,who:'Bob'}).ops.at(-1)
      enqueue(s,'Leo',[handover]);tick(s,.05)
      const r=s.minds.Leo.practice.at(-1)
      return {ok:r.ok,text:r.result}
    },s=>act(s,offer,'Leo',accept)],
    ['did not take it',s=>{
      god(s,{}).give('Leo','apple')
      const r=act(s,offer)
      assert.equal(s.people.Leo.held,'apple')
      assert.ok(topic('give').basics.includes('18 seconds'))
      const [offered,ended]=s.minds.Leo.practice.slice(-2)
      assert.ok(Math.abs(ended.at-offered.at-18)<.1)
      return r
    },(s,move)=>act(s,move)]
  ])
  recover('drop',[
    ['Stand before moving or interacting',s=>{
      god(s,{}).give('Leo','apple');assert.ok(act(s,bench).ok);return act(s,release)
    },(s,move)=>{assert.ok(act(s,move).ok);return act(s,release)}],
    ['Resting surface unconfirmed',s=>{
      god(s,{}).give('Leo','apple')
      return act(s,release,'Leo',s=>{if(s.people.Leo.action?.release)god(s,{}).give('Nia','apple')})
    },s=>{assert.equal(s.people.Nia.held,'apple');return act(s,everyday('look'))}]
  ])
})
test('bench space is checked when sitting down and getting up',()=>{
  const occupy=(s,during)=>act(s,bench,'Leo',s=>{
    const p=s.people.Leo,seat=p.action?.seat
    if(seat&&!!p.sitProgress===during)Object.assign(s.people.Nia,{x:seat.x,z:seat.z-.48})
  })
  const moveAside=s=>Object.assign(s.people.Nia,{x:3,z:3})
  recover('sit',[
    ['Stand on the ground before sitting',s=>{Object.assign(s.people.Leo,{y:1,air:true,vy:1});return act(s,bench)},
      s=>{for(let i=0;i<40;i++)tick(s,.05);return act(s,bench)}],
    ['No open seat with foot clearance',s=>{
      Object.assign(s.people.Nia,{x:-3.32,z:-1.4});Object.assign(s.people.You,{x:-2.68,z:-1.4});return act(s,bench)
    },(s,move)=>act(s,move)],
    ['Seat occupied',s=>occupy(s,false),(s,move)=>act(s,move)],
    ['Seat no longer clear',s=>occupy(s,true),(s,move)=>{moveAside(s);assert.ok(act(s,move).ok);return act(s,bench)}]
  ])
  const seated=s=>{assert.ok(act(s,bench).ok);return s.people.Leo.seatAnchor}
  recover('stand',[
    ['who stands where the feet must go',s=>{
      const {x,z}=seated(s);Object.assign(s.people.Nia,{x,z:z+.05});return act(s,rise)
    },(s,move)=>{moveAside(s);return act(s,move)}],
    ['Standing space blocked by',s=>{
      const {x,z}=seated(s);Object.assign(s.items.cube,{x,y:.2,z})
      Object.assign(s.people.Nia,{x:x-.58,z:z+.15});Object.assign(s.people.You,{x:x+.58,z:z+.15})
      return act(s,rise)
    },(s,move)=>{Object.assign(s.items.cube,{x:0,z:2});return act(s,move)}]
  ])
})
test('a blocked walk or turn needs room for the body and its load',()=>{
  const walk=everyday('walk'),turn=everyday('turn'),back={do:'walk',forward:-1,right:0}
  recover('walk',[
    ['Blocked by ',s=>{Object.assign(s.people.Leo,{x:3.45,z:-.8,yaw:Math.PI});return act(s,walk)},
      s=>{assert.ok(act(s,back).ok);return act(s,{do:'go',to:'table'})}]
  ])
  const s=world()
  facingNorth(s);Object.assign(s.people.Nia,{x:12.8,z:14});god(s,{}).give('Leo','cube')
  const blocked=act(s,turn)
  assert.equal(blocked.ok,false);told('walk','Blocked by ',blocked.text)
  assert.ok(act(s,back).ok);assert.ok(act(s,turn).ok)
})
test('jumping needs energy, free movement and the host setting',async()=>{
  const s=world()
  facingNorth(s);god(s,{}).give('Leo','cube')
  const off='jump is turned off in host settings',cube='Both hands support the cube. Drop it first.',low='energy needs 1.00 points'
  complete('jump',[[off],[cube],[low]])
  s.settings.powers.jump=false
  const held=act(s,jump)
  assert.equal(held.ok,false);assert.ok(act(s,told('jump',cube,held.text)).ok)
  const disabled=act(s,jump)
  assert.equal(disabled.ok,false);told('jump',off,disabled.text)
  s.settings.powers.jump=true;assert.ok(act(s,jump).ok)
  const tired=s=>{s.settings.freeEnergy=false;s.minds.Leo.mood.energy=0}
  const first=await perform([jump],tired),wait=told('jump',low,first.log.find(line=>line.includes('did not work')))
  const {log}=await perform([jump,null,wait,{do:'jump',times:1}],tired)
  assert.match(log.join('\n'),/energy needs 1\.00 points[\s\S]*waited 5 seconds[\s\S]*You jumped/)
})

test('OPUS: the desk procedures run as written',async()=>{
  for(const id of ['egg computer','egg python','desk files','spreadsheet','calculator','calendar']){
    promised(id,(await perform([JSON.parse(needs(id,1).get),...steps(id).map(r=>JSON.parse(r.step))])).log)
    const other=JSON.parse(topic(id).example)
    if(other.do!=='start')assert.ok((await perform([sit,...(id==='spreadsheet'?[app('table','A1 12')]:[]),other])).log.some(line=>/^- at the computer.*: finished/s.test(line)))
  }
})
test('OPUS: each refusal of the computer is the engine\'s, and its remedy works',async()=>{
  const at=(who,pc)=>s=>{const {x,z}=deskSpot(pc,s);Object.assign(s.people[who],{x,z,y:0,away:false})}
  await atDesk('egg computer',[
    ['Computer off. Use home',[app('home','shutdown'),app('files')]],
    ['Unknown app',[app('nosuch')]],
    ['No such action in',[app('sky','foo')]],
    ['Unknown home command',[app('home','dance')]],
    ['takes no argument',[app('home','minimize now')]],
    ['Unknown computer command',[{do:'fly'}]],
    ['Left the computer without running a command',[]],
    ['Both computer stations are occupied',[],s=>{at('Nia','nia')(s);at('You','leo')(s)}],
    ['occupies the space at',[],undefined,[],s=>{if(s.minds.Leo.doing?.deskPC==='leo')at('Nia','leo')(s)}],
  ])
  const lines=n=>'a=1\n'.repeat(n),code='print(2+3)',edit=(name,program)=>({do:'edit lines',name,program})
  await atDesk('egg python',[
    ['There is no program yet.',[{do:'run'}]],
    ['No file with that name',[{do:'open a file',name:'none'}]],
    ['It stopped with an error',[run('x=(')]],
    ['Give a line or range',[run(code),edit('9','a=1')]],
    ['Give one unique old piece',[run(code),{do:'replace',program:'foo\n---\nbar'}]],
    ['No earlier revision',[run(code),{do:'undo'},{do:'undo'}]],
    ['Put test statements in program',[run(code),{do:'test'}]],
    ['Run a frame program',[run(code),{do:'key',name:'left'}]],
    ['Use a file name of 1 to 40',[run(code),{do:'save it',name:'a'.repeat(50)}],undefined,[run(code)]],
    ['The library holds 60 files',[run(code),{do:'save it',name:'new'}],s=>{for(let i=0;i<60;i++)(s.files??={})['f'+i]={text:code,at:0,by:'Leo'}}],
    ['Limit 400 lines',[run(lines(500))]],
    ['The program places no blocks',[{do:'build it',name:'cube',program:code}]],
    ['Nothing was built, the program has an error',[{do:'build it',name:'cube',program:'x=('}]],
    ['The printer still has',[1,2,3,4,5].map(n=>({do:'build it',name:'cube'+n,program:'fill("brick",0,0,0,19,19,'+n+')'}))],
    ['There is no such chip',[run(code),{do:'put it on the chip',chip:'chip 9'}]],
    ['Use a built display',[run(code),{do:'display',name:'t1.s'}]],
  ])
  const file=(command,program=command)=>app(command==='text'||command==='notes'?command:'files',command==='text'||command==='notes'?program:command)
  const page=[app('text','write Hello'),app('text','save letter')]
  const full=s=>{for(let i=0;i<128;i++)profile(s,'Leo').files.push({path:'f'+i,type:'text',text:'a',at:0,version:1})}
  const long=s=>profile(s,'Leo').files.push({path:'long',type:'text',text:'a'.repeat(31999),at:0,version:1})
  await atDesk('desk files',[
    ['No such folder',[file('cd nowhere')]],
    ['No such document',[file('open none')]],
    ['Choose a document',[file('copy none')]],
    ['Choose an existing item',[file('move none | other')]],
    ['Choose an existing file or empty folder',[file('delete none')]],
    ['Use share file | resident',[...page,file('share letter | Bob')]],
    ['needs two values separated by',[...page,file('share letter')]],
    ['needs an argument',[file('mkdir')]],
    ['Clipboard empty',[app('text','paste')]],
    [' named /',[file('mkdir plans'),file('mkdir plans')]],
    ['Folder /',[file('mkdir a/b')]],
    ['Each name between slashes',[file('mkdir '+'a'.repeat(70))]],
    ['That path has',[file('mkdir '+'a/'.repeat(80)+'b')]],
    ['128 files per desktop',[app('text','write Hello'),app('text','save letter')],full],
    ['Unknown files command',[file('foo')]],
    ['Give a file name',[app('text','save')]],
    ['Use write, append, line, new',[app('text','foo bar')]],
    ['Choose line 1',[app('text','line 9 x')]],
    ['Give a page number starting at 0',[app('text','page x')]],
    ['Notes hold 3,000 characters',[app('notes','a'.repeat(3001))]],
    ['A document holds 32,000 characters',[app('text','open long'),app('text','append more')],long],
    ['Note missing',[app('notes','Buy milk'),app('notes','/show 7')]],
  ])
  const table=program=>app('table',program),sum=program=>app('calculator',program),date=program=>app('calendar',program)
  await atDesk('spreadsheet',[['Use A1 3 or B2',[table('Z9 4')]],['Use page 0–4',[table('page 9')]]])
  await atDesk('calculator',[
    ['Choose matching units',[sum('5 km to kg')]],['Use a numeric expression in x',[sum('sum(3)')]],
    ['invalid syntax',[sum('2+*')]],['is not defined',[sum('foo+1')]],
  ])
  await atDesk('calendar',[
    ['Give a time and reminder text',[date('tea')]],['Use 15m meeting',[date('25:99 lunch')]],['Use a time within one year',[date('400d x')]],
    ['cancel takes a reminder number',[date('cancel')]],['No such reminder',[date('cancel 5')]],
    ['Remove an old reminder first',[date('41m tea')],s=>{for(let i=1;i<41;i++)profile(s,'Leo').events.push({at:i*60,text:'tea',label:i+'m'})}],
  ])
})
test('OPUS: the phone procedures run as written',async()=>{
  for(const id of ['phone','phone call'])promised(id,(await perform(steps(id).map(r=>JSON.parse(r.step)))).log)
  promised('phone world',(await perform(steps('phone world').map(r=>JSON.parse(r.step)),withChair)).log)
  for(const id of ['phone','phone call','phone world']){
    const s=world();withChair(s);assert.ok(act(s,JSON.parse(needs(id,1).get)).ok);assert.ok(act(s,JSON.parse(topic(id).example)).ok,id)
  }
})
function withChair(s){
  connectPhone(s,{place:places,plans})
  s.things.push({id:'t1',name:'Chair',by:'Leo',big:1,done:0,parts:[],does:[],v:0,x:0,y:0,z:1,yaw:0})
}
test('OPUS: each refusal of the phone is the engine\'s, and its remedy works',()=>{
  const empty=s=>{initPhones(s);s.phones.Leo.battery=0},atTable=s=>Object.assign(s.people.Leo,{x:3.45,z:2.1})
  const borrowed=s=>{initPhones(s);s.phones.Nia.pocket=null;s.people.Leo.held=s.phones.Nia.id;s.items[s.phones.Nia.id]={...s.people.Leo.hand,vx:0,vy:0,vz:0}}
  const full=[{do:'take',what:'apple'},{do:'take',what:'orange'}]
  onFoot('phone',[
    ['Take your phone first',['messages']],
    ['You need a free hand',[...full,'take']],
    ['It is out of your pocket',['take','drop','take']],
    ['The screen is not visible',['take','messages'],s=>{s.minds.Leo.vision=false}],
    ['Personal apps are locked',['messages'],borrowed],
    ['Return a borrowed phone',['pocket'],borrowed],
    ['Empty battery',['take','messages'],empty,[{do:'go',to:'table'}]],
    ['Stand by the table to charge',['take','charge']],
    ['Choose other people from Contacts',['take','read Bob']],
    ['Use a short message',['take','send Nia']],
    ['Give words for the voice note',['take','voice Nia']],
    ['That would send only the words',['take','send Nia photo Nia 2']],
    ['Choose a photo number from Album',['take','photo Nia 3']],
    ['No such photo',['take','show 4']],
    ['Choose a matching message number',['take','play 9']],
    ['Voice playback unavailable',['take','play 1'],s=>{for(const c of ['take','voice Leo Hello'])assert.ok(act(s,ring(c),'Nia').ok)}],
    ['No picture captured',['take','snap']],
    ['Choose 1–86400 seconds',['take','timer 0']],
    ['Use a 24-hour time like 18:30',['take','alarm 25:00']],
    ['Slide a tile next to the blank',['take','game 1']],
    ['Choose a cell from 1 to 9',['take','lights 0']],
    ['Choose on or off',['take','torch']],
    ['Missing closing bracket',['take','calc 2*(3']],
    ['Use numbers, + − * /',['take','calc x']],
    ['Invalid calculation',['take','calc 1/0']],
    ['No saved song titled',['take','music Nothing']],
    ['Use radio channel',['take','radio 100 1']],
    ['Unknown command. Check phone help',['take','foo']],
  ])
  const rings=s=>call(s,'Nia','call','Leo')
  onFoot('phone call',[
    ['is calling you. Accept or reject first',['take','call Nia'],rings],
    ['Already connected with',['take','accept','call Nia'],rings],
    ['Still ringing',['take','call Nia','call Nia']],
    ['No line available',['take','call Nia'],s=>{initPhones(s);s.phones.Nia.battery=0}],
    ['There is no call',['take','hang']],
    ['No matching call',['take','hang'],rings],
  ])
  const chair=['take','select t1']
  onFoot('phone world',[
    ['The World editor is offline',['take','select t1']],
    ['Select a nearby thing first',['take','select t99'],withChair],
    ['Give numbers for',[...chair,'move 1 0'],withChair],
    ['Nearest free spot checked',[...chair,'move 1 0 2','turn 90','size 1.5'],withChair],
    ['Use a positive scale',[...chair,'size 0'],withChair],
    ['take it out of storage or get off first',[...chair,s=>{s.items.t1={x:0,y:0,z:1,vx:0,vy:0,vz:0};s.people.Nia.heldLeft='t1'},'move 1 0 2'],withChair],
    ['Nothing to undo',['take','undo'],withChair],
    ['Give a name and x y z',['take','block oak 1 0'],withChair],
    ['Choose save, preview, check, build or hand',['take','block oak 12 0 14'],withChair],
  ])
})
test('OPUS: notebook, signs and switches do what the catalogue says',async()=>{
  const block=(kind,x,y=0)=>s=>assert.equal(placeBlock(s,x,y,28,kind)||'','')
  for(const [id,prepare] of [['notebook'],['signs',s=>{elsewhere(s);block('sign',28)(s)}],['gadgets',s=>{elsewhere(s);block('lever',28)(s)}]])
    promised(id,(await perform(steps(id).map(r=>JSON.parse(r.step)),prepare)).log)
  const text=topic('notebook').basics,{s}=await perform([{do:'write',text:'x'.repeat(220)}],s=>{s.minds.Leo.book=Array.from({length:80},(_,i)=>({text:'n'+i,at:0}))})
  assert.ok(text.includes('last '+s.minds.Leo.book.length+' notes'))
  assert.ok(text.includes(s.minds.Leo.book.at(-1).text.length+' characters'))
  const w=world();elsewhere(w);for(const [kind,x] of [['lever',28],['lamp',29],['button',31],['door',21]])block(kind,x)(w)
  const use=what=>act(w,{do:'use',what}).text
  assert.equal(use('lever 1'),'The lever is on.');assert.match(use('lamp 1'),/nothing like that/)
  assert.equal(use('button 1'),'Pressed the button.');assert.equal(use('door 1'),'The door is open.');assert.equal(use('door 1'),'The door is closed.')
  block('chip',33)(w);assert.match(act(w,{do:'set text',what:'chip 1',text:'def tick():\n    write("front", 15)'}).text,/runs on the chip/)
  onFoot('signs',[
    ['There is no sign',[{do:'set text',what:'sign 1',text:'Hello'}],elsewhere],
    ['There is no display',[{do:'set text',what:'display 1',text:'Hello'}],elsewhere],
    ['There is no chip',[{do:'set text',what:'chip 1',text:'Hello'}],elsewhere],
    ['The program has an error in line',[{do:'set text',what:'chip 1',text:'def tick(:'}],s=>{elsewhere(s);block('chip',26)(s)}],
  ])
  onFoot('gadgets',[
    ['There is nothing like that here',[{do:'use',what:'lever 1'}]],
    ['No such model',[{do:'use',what:'display 5'}]],
    ['No unique imported library asset',[{do:'use',what:'made 0123456789ab'}]],
  ])
})
test('OPUS: the numbers in the texts are the engine\'s',async()=>{
  const says=(id,words)=>assert.ok(topic(id).basics.includes(words)||topic(id).purpose.includes(words),id+' '+words)
  const phone=prepare=>{const s=world();prepare?.(s);assert.ok(act(s,ring('take')).ok);return s}
  let s=phone()
  says('phone call','36 seconds');act(s,ring('call Nia'))
  for(let i=0;i<35*20;i++)tick(s,.05);assert.match(act(s,ring('call Nia')).text,/Still ringing/)
  for(let i=0;i<40;i++)tick(s,.05);assert.match(act(s,ring('call Nia')).text,/^Calling/)
  says('phone world','24 metres')
  for(const [far,sees] of [[23.5,true],[24.5,false]]){
    s=phone(withChair);Object.assign(s.people.Leo,{x:0,z:1+far,y:0});assert.equal(act(s,ring('select t1')).ok,sees,far)
  }
  says('signs','120 characters');s=world();elsewhere(s);placeBlock(s,28,0,28,'sign')
  assert.equal(act(s,{do:'set text',what:'sign 1',text:'y'.repeat(200)}).text,'It now says “'+'y'.repeat(120)+'”')
  const near=all("select remedy from fault where says='There is nothing like that here'")[0].remedy;assert.ok(near.includes('30 metres'))
  for(const [far,sees] of [[29,true],[31,false]]){
    s=world();placeBlock(s,28,0,28,'lever');Object.assign(s.people.Leo,{x:14.25+far,z:14.25,y:0})
    assert.equal(!compile(s,'Leo',{do:'use',what:'lever 1'}).bad,sees,far)
  }
  says('spreadsheet','A1 to H50')
  const {log}=await perform([sit,app('table','H50 7'),{do:'leave'},sit,app('table','H51 7')])
  const ends=log.filter(line=>/^- at the computer/.test(line));assert.match(ends[0],/finished/);assert.match(ends.at(-1),/Cells A1 to H50/)
})
test('OPUS: cooking, eating and the garden run as written',async()=>{
  for(const id of ['cooking','eating','garden'])promised(id,(await perform(steps(id).map(r=>JSON.parse(r.step)))).log)
  const {log}=await perform([JSON.parse(topic('cooking').example),{put:['potato','water'],seconds:36,dish:'soup',then:'eat it'}])
  assert.match(log.join('\n'),/done just right[\s\S]*Ate “soup”/)
  assert.match((await perform([JSON.parse(topic('eating').example)])).log.join('\n'),/Ate the orange\. It tasted/)
})
test('OPUS: the kitchen and garden numbers are the engine\'s',()=>{
  const list=['potato','carrot','onion','corn','tomato','water']
  for(let n=1;n<=6;n++)for(const spice of [[],['salt'],['salt','sugar','pepper']]){
    const parts=[...list.slice(0,n),...spice],need=20+8*n
    assert.equal(cook(parts,need).state,'done just right');assert.equal(cook(parts,need*.7).state,'still hard');assert.equal(cook(parts,need*2).state,'overcooked')
  }
  const far=x=>fountainProblem({name:'Water Fountain',big:1,on:true,does:['water'],x:4.3+x,z:3.4},true)
  assert.ok(all("select remedy from fault where says='The fountain is too far from the garden'")[0].remedy.includes('6 metres'))
  assert.equal(far(5.9),'');assert.equal(far(6.1),'The fountain is too far from the garden')
  let s=world();act(s,{do:'take',what:'apple'});assert.ok(act(s,{do:'eat'}).ok)
  for(let i=0;i<43*20;i++)tick(s,.05);assert.ok(s.items.apple.hidden)
  for(let i=0;i<7*20;i++)tick(s,.05);assert.ok(!s.items.apple.hidden)
  s=world();s.garden=[1,0].map(water=>({seed:'carrot',grown:0,water,by:'Leo',at:0})).concat(null,null);s.place=null;Object.assign(s.sky,{weather:'clear',hour:12,rate:0})
  const ripe=[];for(let t=0;t<920&&ripe.length<2;t+=.05){for(const i of [0,1])if(!ripe[i]&&s.garden[i].grown>=1)ripe[i]=t;tick(s,.05);if(s.garden[0].water<.4)s.garden[0].water=1}
  assert.ok(Math.abs(ripe[0]-213)<2&&ripe[1]===undefined&&s.garden[1].grown===0,ripe)
  Object.assign(s.people.Leo,{x:3.58,z:2.68,y:0});enqueue(s,'Leo',[{op:'harvest',amount:1}]);const had=s.pantry.carrot||0
  for(let i=0;i<200;i++)tick(s,.05);assert.match(s.minds.Leo.practice.at(-1).result,/now in the pantry of the kitchen/);assert.equal(s.pantry.carrot,had+5)
})
// [refusal, answers in their order, world before, does knowledge.after see it, what happens all the while]
test('OPUS: each refusal of the kitchen and the garden is the engine\'s, and its remedy works',async()=>{
  const start={do:'start',activity:'cook'},soup={put:['potato','water'],seconds:36,dish:'soup',then:'eat it'},snack=target=>({do:'start',activity:'snack',...(target?{target}:{})})
  const holds=(held,heldLeft)=>s=>Object.assign(s.people.Leo,{held,heldLeft}),gone=(...ids)=>s=>{for(const id of ids)s.items[id].hidden=999}
  const lines=async(...a)=>(await perform(...a)).log
  const kitchen=[
    ['The right hand is occupied',[start],holds('apple',null),[start,soup]],
    ['Cooking needs both hands free',[start,soup],holds(null,'apple'),[start,soup]],
    ['Somebody is using the pot',[start,soup],s=>{s.pot={parts:['potato'],by:'Nia',at:0,seconds:30,state:'raw'}}],
    ['There is not enough',[start,{...soup,put:Array(5).fill('potato')}]],
    ['Nothing for the pot',[start,{...soup,put:[]}]],
    [' at the kitchen. It has one place',[start],s=>Object.assign(s.people.Nia,{x:3.2,z:4.56,y:0})],
  ]
  complete('cooking',kitchen)
  for(const [says,rows,prepare,then=[]] of kitchen){
    const log=await lines(rows,prepare),move=told('cooking',says,log.find(line=>line.includes(says)))
    if(!move)continue
    const again=await lines([...rows,null,...(move.put?[start,move]:[move,...then])],prepare)
    assert.match(again.join('\n'),/Ate “soup”/,says)
  }
  const food=[
    ['The food must be in my hand',[{do:'eat'}]],
    ['No available target for snack',[snack()],gone('apple','orange')],
    ['The selected fruit is no longer available',[snack('apple')],undefined,s=>{if(s.minds.Leo.doing?.kind==='snack'&&s.people.Leo.action)s.people.Nia.held='apple'}],
    ['There is no apple to take',[{do:'take',what:'apple'}],gone('apple')],
    ['There is no orange to take',[{do:'take',what:'orange'}],gone('orange')],
    ['has been eaten. A new one grows soon',[{do:'take',what:'apple'}],undefined,s=>{if(s.people.Leo.action?.op==='take')s.items.apple.hidden=999}],
  ]
  complete('eating',food)
  for(const [says,rows,prepare,during] of food){
    const move=told('eating',says,(await lines(rows,prepare,during)).find(line=>line.includes(says)))
    if(move)assert.match((await lines([...rows,null,move,...(move.do==='take'?[{do:'eat'}]:[soup])],prepare,during)).join('\n'),/Ate /,says)
  }
  const corn={seed:'corn',grown:.2,water:.1,at:0,by:'Nia'},fountain=(on,x=8.4,z=4)=>s=>{s.garden[0]={...corn};const f=god(s,{}).thing('spawn','fountain',{x,z});f.on=on;assert.equal(f.id,'t1')}
  const bed=(op,amount,plot)=>s=>{s.garden[0]=plot;Object.assign(s.people.Leo,{x:4.06,z:2.68,y:0});enqueue(s,'Leo',[{op,amount,target:op==='plant'?'carrot':''}])}
  const wet={do:'use',what:'water bed 1 from fountain t1'},drink={do:'use',what:'drink from fountain t1'}
  const plots=[
    ['Go to the garden first',s=>{bed('water',1,corn)(s);s.people.Leo.x=0}],['is already planted',bed('plant',1,corn)],[' is empty',bed('water',1,null)],
    ['needs more time',bed('harvest',1,corn)],['Choose a garden bed from 1 to 4',bed('harvest',5,null)],
    ['The fountain is off',fountain(false),wet],['The fountain is off',fountain(false),drink],['The fountain is too far from the garden',fountain(true,14,14),wet],['The fountain is gone',()=>{},drink],
    ['cannot reach that bed',s=>{bed('plant',1,null)(s);Object.assign(s.people.Nia,{x:3.58,z:2.68,y:0})}],
  ]
  complete('garden',plots.filter((q,i)=>i!==6))
  for(const [says,prepare,step] of plots){
    const s=world();prepare(s)
    for(let i=0;i<200;i++)tick(s,.05)
    const r=step?act(s,step):s.minds.Leo.practice.at(-1),move=told('garden',says,r.text||r.result)
    assert.equal(r.ok,false)
    if(move?.do==='use'){assert.ok(act(s,move).ok);assert.match(act(s,step).text,/from the fountain$/)}
    else if(move)assert.match((await lines([move,{next:'plant carrot in bed 2'}],s=>{s.garden[0]={...corn}})).join('\n'),/Planted carrot in bed 2/)
  }
  const w=world();fountain(true)(w);assert.equal(act(w,drink).text,'Drank from the fountain');assert.equal(act(w,wet).text,'Watered bed 1 from the fountain')
})
