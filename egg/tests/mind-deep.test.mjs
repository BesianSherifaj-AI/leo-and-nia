// Deep thinking as a session: one charge of energy on acceptance, nothing for a refusal, an interruption
// that can be taken up again for free, a rest afterwards, and a larger context of the task at hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createDeepThoughts,request} from '../web/deepthink.js'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {deepSettings,spend,refund} from '../web/powers.js'
import {validateSettingsPatch} from '../web/settings-validation.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const wait=()=>new Promise(resolve=>setTimeout(resolve,0))
const ask={question:'How do I wire the lamp so the switch works?',picture:'none',mode:'deep'}
// The real meters and the real queue. Only the model's answer is held back by the test.
function rig(settings={}){
  const s=createWorld();Object.assign(s.settings,settings)
  const m=s.minds.Leo,told=[],done=[],sends=[]
  let now=1000
  const thoughts=createDeepThoughts({s,model:()=>({ready:true,sees:false,provider:'local'}),canSee:()=>false,capture:async()=>null,busy:()=>[],
    send:(name,req,image,timeout,started,signal,session)=>new Promise((resolve,reject)=>{sends.push({req,timeout,session,resolve,reject});started?.(true);signal?.addEventListener('abort',()=>reject(Error('aborted')))}),
    spend,refund,done:(n,row)=>done.push(row),failed:(n,req,error)=>told.push(error),changed(){},deep:{settings:()=>deepSettings(s)},now:()=>now})
  rigs.push(thoughts)
  return {s,m,thoughts,told,done,sends,clock:ms=>{now+=ms}}
}
const rigs=[]
test.after(()=>{for(const t of rigs)t.cancelAll('The test is over.')})  // No session timer outlives the file.

test('the answer form takes the mode and nothing else by that name',()=>{
  assert.deepEqual(request(ask),ask)
  assert.deepEqual(request({question:'Why?',picture:'none'}),{question:'Why?',picture:'none'})
  assert.throws(()=>request({...ask,mode:'deeper'}),/only mode/)
  assert.deepEqual(deepSettings({settings:{}}),{cost:70,cooldown:600,seconds:300,on:true})
  assert.deepEqual(deepSettings({settings:{deepCost:40,deepCooldown:9e9,deepSeconds:1}}),{cost:40,cooldown:7200,seconds:30,on:true})
})

test('a refused setup costs nothing; an accepted session costs 70 once',async()=>{
  const {s,m,thoughts,told,done,sends}=rig()
  m.mood.energy=69;m.mood.focus=50
  assert.equal(thoughts.submit('Leo',ask),false)
  assert.match(told.at(-1),/costs 70 energy and you have 69.*No energy was spent/)
  assert.deepEqual([m.mood.energy,m.mood.focus,sends.length],[69,50,0])
  m.mood.energy=90
  assert.equal(thoughts.submit('Leo',ask),true);await wait()
  assert.deepEqual([m.mood.energy,m.mood.focus],[20,50],'70 energy, no focus')
  assert.equal(m.deep.state,'thinking')
  assert.deepEqual(thoughts.progress('Leo'),{state:'thinking',elapsed:0,limit:300})
  s.time+=40;assert.equal(thoughts.progress('Leo').elapsed,40)
  // A second one beside it is refused and costs nothing.
  assert.equal(thoughts.submit('Leo',{...ask,question:'Another one?'}),false)
  assert.match(told.at(-1),/already running.*No energy was spent/);assert.equal(m.mood.energy,20)
  sends[0].resolve('Connect sw.out to lp.in and power both from the battery. Then test.');await wait()
  assert.equal(done.length,1);assert.equal(done[0].mode,'deep')
  assert.equal(m.mood.energy,20,'nothing more at the end')
  // The rest afterwards.
  assert.equal(m.deep.state,'cooling');assert.equal(thoughts.progress('Leo').left,600)
  m.mood.energy=100
  assert.equal(thoughts.submit('Leo',ask),false)
  assert.match(told.at(-1),/cooling down for 600 more seconds.*No energy was spent/);assert.equal(m.mood.energy,100)
  s.time+=601
  assert.equal(thoughts.progress('Leo'),null)
  assert.equal(thoughts.submit('Leo',ask),true);await wait()
  assert.equal(m.mood.energy,30)
})

test('an interruption keeps the charge and the same question goes on for free',async()=>{
  const {s,m,thoughts,told,done,sends}=rig()
  m.mood.energy=80
  thoughts.submit('Leo',ask);await wait()
  assert.equal(m.mood.energy,10)
  thoughts.cancel('Leo','A newer order came first.');await wait()
  assert.equal(m.mood.energy,10,'no refund for an accepted session')
  assert.equal(m.deep.state,'interrupted')
  assert.match(told.at(-1),/interrupted.*costs nothing more/)
  assert.deepEqual(thoughts.progress('Leo'),{state:'interrupted',question:ask.question})
  // Going on: too little energy for a new session, and still accepted.
  assert.equal(thoughts.submit('Leo',ask),true);await wait()
  assert.equal(m.mood.energy,10,'charged once per session')
  assert.equal(m.deep.state,'thinking')
  sends.at(-1).resolve('The switch was wired to the wrong port.');await wait()
  assert.equal(done.length,1);assert.equal(m.deep.state,'cooling');assert.equal(m.mood.energy,10)
  // Another question is a new session and is refused for want of energy.
  s.time+=700
  assert.equal(thoughts.submit('Leo',{...ask,question:'Something else?'}),false);assert.equal(m.mood.energy,10)
})

test('each step shares the deadline, progress and charge, and only the final answer is delivered',async()=>{
  const {s,m,thoughts,done,sends,clock}=rig()
  m.mood.energy=90
  thoughts.submit('Leo',ask);await wait()
  const notes=[]
  for(let i=0;i<5;i++){
    assert.deepEqual(sends[i].session.notes,notes)
    assert.equal(sends[i].timeout,300000-i*10000)
    s.time+=10;clock(10000)
    sends[i].resolve({partial:'<think>hidden</think> Note '+i+'.'});await wait()
    notes.push('Note '+i+'.')
    assert.deepEqual(m.deep.notes,notes)
    assert.deepEqual(thoughts.progress('Leo'),{state:'thinking',elapsed:s.time-m.deep.started,limit:300})
    assert.equal(thoughts.progress('Leo').elapsed,(i+1)*10)
    assert.equal(m.mood.energy,20)
    assert.equal(done.length,0)
  }
  assert.deepEqual(sends[5].session.notes,notes)
  assert.equal(sends[5].timeout,250000)
  sends[5].resolve({answer:'<think>hidden</think> Test the switch.'});await wait()
  assert.deepEqual(done,[{...ask,answer:'Test the switch.',at:51000}])
  assert.equal(m.mood.energy,20)
  assert.deepEqual(thoughts.progress('Leo'),{state:'cooling',left:600})
  assert.equal(m.deep.notes,undefined)
})

test('cancel or reload keeps the finished notes and ignores the in-flight reply',async()=>{
  const {m,thoughts,sends,done}=rig()
  m.mood.energy=80
  thoughts.submit('Leo',ask);await wait()
  sends[0].resolve({partial:'The wire is loose.'});await wait()
  const saved=structuredClone({deep:m.deep,mood:m.mood})
  thoughts.cancel('Leo');sends[1].resolve({answer:'Stale.'});await wait()
  assert.equal(done.length,0)
  assert.deepEqual(m.deep.notes,['The wire is loose.'])
  assert.deepEqual(thoughts.progress('Leo'),{state:'interrupted',question:ask.question})
  assert.equal(thoughts.submit('Leo',ask),true);await wait()
  assert.deepEqual(sends[2].session.notes,['The wire is loose.'])
  assert.equal(m.mood.energy,10)
  sends[2].resolve({answer:'Reconnect the wire.'});await wait()
  assert.equal(done.length,1)
  for(const checkProgress of [true,false]){
    const later=rig()
    Object.assign(later.m,structuredClone(saved))
    if(checkProgress)assert.equal(later.thoughts.progress('Leo').state,'interrupted')
    assert.equal(later.thoughts.submit('Leo',ask),true);await wait()
    assert.deepEqual(later.sends[0].session.notes,['The wire is loose.'])
    assert.equal(later.m.mood.energy,10)
    later.sends[0].reject(Error('Model failed.'));await wait()
    assert.equal(later.m.mood.energy,80)
    assert.deepEqual(later.thoughts.progress('Leo'),{state:'cooling',left:60})
  }
})

test('a step finishing out of time cannot buy a new deadline',async()=>{
  const {m,thoughts,sends,clock,done,told}=rig({deepSeconds:30})
  m.mood.energy=90
  thoughts.submit('Leo',ask);await wait()
  clock(30000)
  sends[0].resolve({partial:'First note.'});await wait()
  assert.equal(sends.length,1)
  assert.equal(done.length,0)
  assert.match(told.at(-1),/30 second limit.*energy was given back/)
  assert.equal(m.mood.energy,90)
})

test('a resumed picture note keeps its source without another capture',async()=>{
  const {s,m,thoughts,sends,done}=rig()
  m.mood.energy=10
  m.deep={state:'thinking',question:ask.question,picture:'eyes',notes:['A loose wire.'],started:s.time,limit:300,paid:70}
  assert.equal(thoughts.progress('Leo').state,'interrupted')
  assert.equal(thoughts.submit('Leo',ask),true);await wait()
  assert.equal(sends[0].req.picture,'none')
  assert.deepEqual(sends[0].session.notes,['A loose wire.'])
  sends[0].resolve({answer:'Connect the wire.'});await wait()
  assert.equal(done[0].picture,'eyes')
  assert.equal(m.mood.energy,10)
})

test('a model that returns nothing gives the energy back, and a game closed mid-thought can go on',async()=>{
  const {s,m,thoughts,told,done,sends}=rig()
  m.mood.energy=75
  thoughts.submit('Leo',ask);await wait();assert.equal(m.mood.energy,5)
  sends[0].resolve('');await wait()
  assert.equal(m.mood.energy,75);assert.equal(m.deep.state,'cooling');assert.equal(m.deep.until,s.time+60,'a short rest after a failure')
  assert.match(told.at(-1),/no complete longer thought.*energy was given back/)
  assert.equal(thoughts.submit('Leo',ask),false);assert.match(told.at(-1),/cooling down.*No energy was spent/)
  // Saved while thinking, loaded again: no session object is alive, the charge is on record.
  m.mood.energy=5;m.deep={state:'thinking',question:ask.question,started:s.time,limit:300,paid:70}
  const later=rig();Object.assign(later.s.minds.Leo,JSON.parse(JSON.stringify({mood:m.mood,deep:m.deep})))
  assert.equal(later.thoughts.submit('Leo',ask),true);await wait()
  assert.equal(later.m.mood.energy,5);assert.equal(later.m.deep.state,'thinking')
  // Taken up again, and then the model fails: what was paid at the start goes back, as the sentence says.
  later.sends.at(-1).resolve('');await wait()
  assert.equal(later.m.mood.energy,75);assert.match(later.told.at(-1),/energy was given back/)
})

test('a session cut off by closing the game is reported as interrupted, and a shortened question goes on for free',async()=>{
  const long='Why does the lamp stay dark when the switch is on and the battery is full, although the wire from the switch goes to the lamp and the test says the circuit is closed and nothing else draws power?'
  const {s,m,thoughts}=rig()
  m.mood.energy=30;m.deep={state:'thinking',question:long,started:s.time-5000,limit:300,paid:70}
  assert.deepEqual(thoughts.progress('Leo'),{state:'interrupted',question:long})
  assert.equal(m.deep.state,'interrupted')
  assert.equal(thoughts.submit('Leo',{...ask,question:long.slice(0,120)}),true);await wait()
  assert.equal(m.mood.energy,30,'no second charge');assert.equal(m.deep.question,long)
})

test('after a world reset the new resident inherits nothing of the old session',async()=>{
  const {s,m,thoughts}=rig()
  m.mood.energy=80
  thoughts.submit('Leo',ask);await wait()
  const fresh={mood:{energy:100}};s.minds.Leo=fresh
  thoughts.cancelAll('The world was reset.');await wait()
  assert.equal(fresh.deep,undefined);assert.equal(fresh.mood.energy,100)
})

test('the host sets cost, rest and limit, and free body energy makes it free',async()=>{
  const cheap=rig({deepCost:25,deepCooldown:30,deepSeconds:120})
  cheap.m.mood.energy=30
  cheap.thoughts.submit('Leo',ask);await wait()
  assert.equal(cheap.m.mood.energy,5);assert.equal(cheap.thoughts.progress('Leo').limit,120)
  cheap.sends[0].resolve('Done.');await wait();assert.equal(cheap.thoughts.progress('Leo').left,30)
  const free=rig({freeEnergy:true});free.m.mood.energy=3
  assert.equal(free.thoughts.submit('Leo',ask),true);await wait();assert.equal(free.m.mood.energy,3)
  const off=rig();off.s.settings.powers.thought=false
  assert.equal(off.thoughts.submit('Leo',ask),false);assert.match(off.told.at(-1),/turned off/)
  for(const [key,value,ok] of [['deepCost',70,true],['deepCost',101,false],['deepCooldown',600,true],['deepSeconds',10,false]])
    assert.equal(validateSettingsPatch('world',{[key]:value})===undefined,ok,key+' '+value)
})

test('a resident at work asks for it, and the session reads the task, its results and the manual',async()=>{
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const bridge=mindBridge(),seen=[]
  const print={do:'operate',what:'printer',op:'print',name:'oak plank',count:4}
  const life=createLife(s,{mind:bridge.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear')return {kind:'order',steps:[print],finished:false}
    if(kind==='deepthink')return {answer:'Wait for the tray, take the planks, then stack them two by two.'}
    if(kind==='act')return seen.some(q=>q.kind==='deepthink')?{steps:[],then:'finished'}:
      seen.filter(q=>q.kind==='act').length===1?{steps:[{do:'wait',seconds:8}],then:'keep going',think:{question:'What is the best way to stack four planks into a shelf?',picture:'none',mode:'deep'}}:{steps:[{do:'wait',seconds:4}],then:'keep going'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  try{
    s.minds.Leo.mood.energy=90
    life.hear('Leo','Room','Leo, print four oak planks for a shelf.','Leo')
    for(let i=0;i<3000&&!(s.minds.Leo.deep?.state==='cooling'&&seen.some(q=>q.c.longThought));i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    const deep=seen.find(q=>q.kind==='deepthink')
    assert.ok(deep,'the session ran')
    assert.equal(deep.c.mode,'deep')
    assert.match(deep.c.task,/print four oak planks/)
    assert.equal(deep.c.machine,'printer')
    assert.match(deep.c.standing,/Confirmed: Queued #1 4 oak plank/)
    assert.ok(s.minds.Leo.mood.energy<35,'energy was charged: '+s.minds.Leo.mood.energy)
    assert.match(seen.find(q=>q.c.longThought).c.longThought,/stack them two by two/)
    // The real prompt of the session, and that of a short thought for comparison.
    const prompt=c=>{const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/deep_prompt.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(c),encoding:'utf8'});assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)}
    const text=messages=>messages.map(m=>typeof m.content==='string'?m.content:m.content.map(p=>p.text||'').join('\n')).join('\n')
    const long=text(prompt(deep.c)),short=text(prompt({...deep.c,mode:undefined}))
    assert.match(long,/This is deep thinking about one task/)
    assert.match(long,/Where the work stands: Confirmed: Queued #1/)
    assert.match(long,/How the printer is worked:[\s\S]*take: Takes the finished print/)
    assert.doesNotMatch(short,/How the printer is worked|Where the work stands/)
    assert.ok(long.length>short.length+800&&long.length<22000,short.length+' → '+long.length)
    // The answer is kept as Leo's own lesson. Nia cannot recall it.
    for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await new Promise(resolve=>setTimeout(resolve,10))
    assert.match((await bridge.peek(s.minds.Leo.residentId,{words:'stack planks shelf'})).social[0].text,/stack them two by two/)
    assert.deepEqual((await bridge.peek(s.minds.Nia.residentId,{words:'stack planks shelf'})).social,[])
  }finally{await bridge.close()}
})
