// The other three causes of the quiet check: no progress, an order left waiting, an overloaded context.
// Each one is played with the real engine, the real store and the real prompt text. Only the brain is scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {catalog} from '../web/agenda.js'
import {observe,limits} from '../web/observer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(resolve=>setImmediate(resolve))
const egg=fileURLToPath(new URL('..',import.meta.url))
function python(code,input){
  const run=spawnSync('py',['-3.11','-B','-X','utf8','-c','import json,sys\nsys.path.insert(0,sys.argv[1])\ndata=json.load(sys.stdin)\n'+code,egg],{input:JSON.stringify(input),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr)
  return JSON.parse(run.stdout)
}
const evidence=turns=>python('import resident\njson.dump([resident._evidence(t["c"],t["kind"],[]) for t in data],sys.stdout)',turns)
const helps=(c,names)=>python('from resident_help import help_for\njson.dump([help_for(data["c"],k) for k in data["names"]],sys.stdout)',{c,names})
const wait=seconds=>({steps:[{do:'wait',seconds}],then:'keep going'})
const refused=()=>({steps:[{do:'operate',what:'printer',op:'take'}],then:'keep going'})  // The tray is empty.

// mute: the same world with this one cause already silenced, to see what the advice itself changes.
async function play({decide,seconds,hear=[],free=false,store=true,mute}){
  const s=createWorld();s.settings={...s.settings,auto:free,manner:'order',voice:false}
  for(const m of Object.values(s.minds))m.initiative=false
  s.minds.Leo.initiative=free
  if(mute)s.minds.Leo.observer={causes:{[mute]:Infinity}}
  const bridge=store?mindBridge():null,turns=[]
  let open=0  // The world stands still while the store answers, so a slow PC changes no time in it.
  const mind=(op,data)=>{open++;return bridge.mind(op,data).finally(()=>{open--})}
  const life=createLife(s,{...(bridge?{mind}:{}),brain:async(kind,c)=>{
      if(c.name!=='Leo')return {mode:'pass'}
      const m=s.minds.Leo
      turns.push({kind,at:s.time,c:structuredClone(c),loads:[...(m.observer?.loads||[])],tasks:structuredClone(m.tasks),results:m.results||0})
      return decide(kind,c,turns.filter(q=>q.kind==='act').length)
    },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const left=[...hear]
  while(s.time<seconds){
    if(left[0]?.at<=s.time)life.hear('Leo','Room',left.shift().text,'Leo')
    tick(s,.05);life.step(.05);await pause()
    while(open)await pause()
  }
  for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await new Promise(resolve=>setTimeout(resolve,10))
  return {s,bridge,turns,told:turns.filter(q=>q.c.advice)}
}
const body=({s,turns})=>{
  const p=s.people.Leo,m=s.minds.Leo
  return {place:[p.x,p.y,p.z,p.yaw],held:[p.held,p.heldLeft],practice:m.practice,results:m.results,tasks:m.tasks,turns:turns.map(q=>[q.kind,q.at])}
}
// The same brain, which does not react to the advice, with and without it: the body, the order and its tries are the same.
async function changesNothing(setup,cause){
  const loud=await play({...setup,store:false}),quiet=await play({...setup,store:false,mute:cause})
  assert.ok(loud.told.some(q=>q.c.advice.cause===cause))
  assert.equal(quiet.told.length,0)
  assert.deepEqual(body(loud),body(quiet),'the advice moved nothing and counted nothing')
  return loud
}
async function kept({s,bridge,told},cause,times){
  const {events}=await bridge.peek(s.minds.Leo.residentId),said=events.filter(e=>e.advice).sort((a,b)=>a.at-b.at)
  assert.deepEqual(said.map(e=>[e.cause,e.outcome]),Array(times).fill([cause,'']))
  for(let i=1;i<said.length;i++)assert.ok(said[i].at-said[i-1].at>=limits.SAME_CAUSE-1,'advice after '+(said[i].at-said[i-1].at)+' seconds')
  assert.ok(told.every(q=>q.c.advice.cause===cause))
  assert.ok(told.length>=times&&told.length<=times*2,'one advice is carried by two turns at most: '+told.length)
  assert.equal(s.minds.Leo.longThoughts.length,0,'no model reflection was asked')
  assert.deepEqual((await bridge.peek(s.minds.Nia.residentId)).events,[],'Nia sees nothing of it')
  return said
}

// Waits, one refused step while the advice is on its way, then waits again. The order is open all the time and nothing is confirmed.
const standing={seconds:640,hear:[{at:1,text:'Leo, get the parcel ready.'}],
  decide:(kind,c,n)=>kind==='hear'?{kind:'order',steps:[{do:'wait',seconds:48}],finished:false}:kind==='act'?n===5?refused():wait(48):{mode:'pass'}}
test('four minutes without a confirmed step bring one advice, and the order keeps its tries',async()=>{
  const r=await play(standing)
  try{
    const said=await kept(r,'no progress',2),first=r.told[0]
    assert.equal(said[0].evidence.kind,'task')
    assert.ok(said[0].evidence.idle>=limits.STALL&&said[0].evidence.idle<limits.STALL+60,'idle '+said[0].evidence.idle)
    assert.ok(said[0].evidence.turns>=3)
    assert.match(evidence([first])[0],/A quiet check of your own last steps: About 4 minutes at this without one confirmed step\./)
    const row=first.tasks.find(q=>q.must)
    assert.equal(row.status,'active');assert.equal(row.block,undefined)
    const after=r.told[1].tasks.find(q=>q.must)
    assert.equal(after.status,'active');assert.equal(after.block.tries,1,'one refusal under the advice is one try')
  }finally{await r.bridge.close()}
  const row=(await changesNothing(standing,'no progress')).s.minds.Leo.tasks.find(q=>q.must)
  assert.equal(row.status,'active','the order is still open');assert.ok(!row.manual);assert.equal(row.block.tries,1)
})
test('the help that the advice names exists, for work of any kind',async()=>{
  const r=await play({...standing,store:false,seconds:420,decide:(kind,c,n)=>{
    const named=c.advice&&/wait "help ([^"]+)"/.exec(c.advice.text)?.[1]
    return named&&!c.help?{mode:'help',text:named}:standing.decide(kind,c,n)
  }})
  const asked=r.turns.find(q=>q.c.help)
  assert.ok(asked,'the resident followed the advice')
  const names=Object.keys(catalog).map(kind=>{
    const doing={kind,mine:true,turn:3,sessionSeconds:300}
    return /wait "help ([^"]+)"/.exec(observe({time:0,minds:{Leo:{doing,tasks:[],practice:[]}}},'Leo').advice.advice)[1]
  })
  const unknown=helps(asked.c,names).flatMap((text,i)=>/^Unavailable or unknown/.test(text)?[Object.keys(catalog)[i]+' -> help '+names[i]]:[])
  assert.deepEqual(unknown,[])
  assert.doesNotMatch(helps(asked.c,[asked.c.help])[0],/^Unavailable or unknown/)
})

const waiting={seconds:560,free:true,hear:[{at:20,text:'Leo, when you are done, turn around.'}],
  decide:(kind,c,n)=>kind==='choose'?{do:'own steps',idea:'wait for the rain',posture:'keep'}:
    kind==='hear'?{kind:'order',task:'Turn around',steps:[{do:'turn',degrees:180}],when:'after',finished:true}:kind==='act'?wait(45):{mode:'pass'}}
test('an order that waits behind own work is named once in five minutes, and stays as it is',async()=>{
  const r=await play(waiting)
  try{
    const said=await kept(r,'conflicting goals',2),first=r.told[0]
    assert.equal(said[0].evidence.doing,'task');assert.equal(said[0].evidence.order,'Turn around')
    assert.ok(said[0].evidence.waiting>=120&&said[0].evidence.waiting<130,'waiting '+said[0].evidence.waiting)
    assert.match(evidence([first])[0],/An order has been waiting for 2 minutes while you do something of your own: “Turn around”\. Decide which comes first\./)
    const now=r.s.minds.Leo.tasks.find(q=>q.must)
    assert.equal(now.status,'waiting');assert.equal(now.block,undefined)
    assert.deepEqual(now,r.turns.find(q=>q.tasks.some(t=>t.must)).tasks.find(q=>q.must),'nothing touched the order')
    assert.equal(r.s.people.Leo.action,null);assert.equal(r.s.minds.Leo.practice.filter(q=>q.op==='turn').length,0)
  }finally{await r.bridge.close()}
  await changesNothing(waiting,'conflicting goals')
})
test('ending the own work after that advice lets the order run, once',async()=>{
  const {s}=await play({...waiting,store:false,seconds:260,decide:(kind,c,n)=>c.advice?{steps:[],then:'finished'}:waiting.decide(kind,c,n)})
  assert.equal(s.minds.Leo.tasks.find(q=>q.must).status,'done')
  assert.equal(s.minds.Leo.practice.filter(q=>q.op==='turn'&&q.ok).length,1)
})

// A diary in full sentences. The notebook and the work log grow with every turn until the context is too large.
let page=0
const diary={seconds:400,hear:[{at:1,text:'Leo, keep a diary of the window.'}],
  decide:(kind,c,n)=>{
    if(n===1)page=0
    const write=()=>({do:'write',text:('Note '+(++page)+' about the slow work at the window and what I measured there today, in full. ').repeat(4).slice(0,255)})
    return kind==='hear'?{kind:'order',steps:[{do:'wait',seconds:1}],finished:false}:kind==='act'?{steps:Array.from({length:6},write),then:'keep going'}:{mode:'pass'}
  }}
test('three turns above the size limit bring one advice, two do not',async()=>{
  const r=await play(diary)
  try{
    const first=r.told[0],before=r.turns.filter(q=>q.at<first.at&&q.loads.length===3)
    await kept(r,'context overload',1)
    assert.ok(first.loads.every(n=>n>limits.CROWDED),first.loads.join())
    assert.ok(before.some(q=>q.loads.filter(n=>n>limits.CROWDED).length===2),'two large turns were seen first, and said nothing')
    const {events}=await r.bridge.peek(r.s.minds.Leo.residentId)
    assert.deepEqual(events.find(e=>e.advice).evidence,{characters:first.loads})
    assert.match(evidence([first])[0],/Your last three turns carried more than you can hold at once\. Put this work aside and come back to it/)
    assert.equal(first.tasks.find(q=>q.must).status,'active')
  }finally{await r.bridge.close()}
  await changesNothing(diary,'context overload')
})
