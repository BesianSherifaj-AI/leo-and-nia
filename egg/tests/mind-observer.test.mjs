// The same refusal again and again. The quiet check says so once, with the catalogue's way out, keeps
// the evidence in the real store, and stays quiet afterwards. Engine, store and prompt text are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {printerCommand,printerState} from '../web/printer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const take={do:'operate',what:'printer',op:'take'}
const pause=()=>new Promise(resolve=>setImmediate(resolve))
const refusals=s=>s.minds.Leo.practice.filter(r=>r.op==='collect'&&!r.ok)
function evidence(turns){
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr)
  return JSON.parse(run.stdout)
}
// A print lies on the tray and Leo's hands are both full.
function world(){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  printerCommand(s,'Leo',{op:'print',name:'oak plank',count:4})
  for(let i=0;i<600&&!printerState(s).tray;i++)tick(s,.05)
  assert.ok(printerState(s).tray)
  const free=Object.keys(s.items).filter(id=>!Object.values(s.people).some(p=>p.held===id||p.heldLeft===id)).slice(0,2)
  assert.equal(free.length,2)
  Object.assign(s.people.Leo,{held:free[0],heldLeft:free[1]})
  return s
}
async function run(decide,seconds){
  const s=world(),bridge=mindBridge(),seen=[]
  const life=createLife(s,{mind:bridge.mind,brain:async(kind,c)=>{seen.push({kind,c:structuredClone(c)});return decide(kind,c)},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  life.hear('Leo','Room','Leo, take the print from the printer.','Leo')
  const end=s.time+seconds
  for(let i=0;s.time<end&&!s.people.Leo.bag?.['oak plank'];i++){tick(s,.05);life.step(.05);await pause()}
  for(let i=0;i<80;i++){tick(s,.05);life.step(.05);await pause()}  // A few more seconds, so the check sees how it ended.
  for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await new Promise(resolve=>setTimeout(resolve,10))
  return {s,bridge,seen}
}

test('two equal refusals bring one advice with the way out, and following it ends the loop',async()=>{
  const {s,bridge,seen}=await run((kind,c)=>{
    if(kind==='hear')return {kind:'order',steps:[take],finished:false}
    if(kind!=='act')return {mode:'pass'}
    if((c.done||[]).some(t=>/Took \d/.test(t)))return {steps:[],then:'finished'}
    return c.advice?{steps:[{do:'drop'},take],then:'keep going'}:{steps:[take],then:'keep going'}
  },240)
  try{
    if(process.env.SHOW)console.log(seen.map(q=>q.kind+' advice:'+!!q.c.advice+' done:'+JSON.stringify((q.c.done||[]).slice(-2))).join('\n'),'\n',JSON.stringify(s.minds.Leo.practice.slice(-6)),s.minds.Leo.tasks.map(r=>r.status+':'+(r.result||'')+JSON.stringify(r.block||'')).join(' | '),s.people.Leo.held,s.people.Leo.heldLeft)
    assert.equal(s.people.Leo.bag?.['oak plank'],4,'the print was taken in the end')
    assert.equal(refusals(s).length,2,'the refused step was not tried a third time')
    const told=seen.filter(q=>q.c.advice)
    assert.equal(told.length,1)
    assert.equal(told[0].c.advice.cause,'same refusal')
    const [read]=evidence([told[0]])
    assert.match(read,/A quiet check of your own last steps: The step take at the printer was refused 2 times/)
    assert.match(read,/The way out: Put something down first, then op take\./)
    const {events}=await bridge.peek(s.minds.Leo.residentId)
    assert.deepEqual(events.map(e=>[e.cause,e.outcome]).reverse(),[['same refusal',''],['same refusal','recovered']])
    assert.equal(events.at(-1).evidence.times,2)
    assert.match(events.at(-1).evidence.result,/I need a free hand/)
    assert.equal(seen.filter(q=>q.kind==='deepthink').length,0,'no model reflection was needed')
    assert.deepEqual((await bridge.peek(s.minds.Nia.residentId)).events,[],'Nia sees nothing of it')
  }finally{await bridge.close()}
})

test('somebody who never listens gets one advice, one reflection at most, and no endless review',async()=>{
  const {s,bridge,seen}=await run((kind,c)=>kind==='hear'?{kind:'order',steps:[take],finished:false}:kind==='act'?{steps:[take],then:'keep going'}:kind==='deepthink'?{answer:'My hands are full. I should put something down.'}:{mode:'pass'},420)
  try{
    const told=seen.filter(q=>q.c.advice)
    assert.ok(told.length>=1&&told.length<=4,told.length+' turns carried an advice in seven minutes')
    assert.ok(seen.filter(q=>q.kind==='deepthink').length<=1)
    const {events}=await bridge.peek(s.minds.Leo.residentId)
    assert.ok(events.filter(e=>e.advice).length<=2,'one advice for one cause in five minutes')
    assert.ok(events.filter(e=>/reflection/.test(e.outcome)).length<=1)
    console.log('refusals',refusals(s).length,'turns',seen.length,'advice turns',told.length,'events',events.map(e=>e.cause+'/'+e.outcome).join(', '),'row',s.minds.Leo.tasks.map(r=>r.status+':'+(r.result||'')).join(' | '))
    // An order is now tried again twice by itself, so three rounds of three refusals, and then it is closed as failed.
    assert.ok(refusals(s).length<=9,refusals(s).length+' refusals: the engine stopped the repetition')
    assert.ok(s.minds.Leo.tasks.every(r=>r.status==='failed'),'the order that cannot be done is closed, not left paused')
  }finally{await bridge.close()}
})
