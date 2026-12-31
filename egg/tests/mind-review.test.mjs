// Faults an independent review found, each shown with the real engine and the real store.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {observe} from '../web/observer.js'
import {queueMind} from '../web/taskcontext.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const print={do:'operate',what:'printer',op:'print',name:'oak plank',count:4},take={do:'operate',what:'printer',op:'take'}
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const mk=(s,mind,brain)=>createLife(s,{mind,brain,ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}

test('the running game hands the store to the residents',()=>{
  const worker=fs.readFileSync(new URL('../web/worker.js',import.meta.url),'utf8')
  assert.match(worker,/createLife\(s,\{[^\n]*mind:\(op,data\)=>api\('mind',\{op,\.\.\.data\}\)/)
})

test('what the host ordered in private does not come back in a turn the others hear',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    const life=mk(s,b.mind,async(kind,c)=>{seen.push({kind,c:structuredClone(c)})
      if(kind==='hear')return /surprise/.test(c.text)?{kind:'order',steps:[print,{do:'wait',seconds:30},take],finished:true}:{kind:'answer',answer:'Fine.',finished:true}
      return kind==='act'?{steps:[],then:'finished'}:{mode:'pass'}})
    life.hear('Leo','Leo','Leo, print four oak planks as a surprise for the birthday of Nia.','Leo')
    for(let i=0;i<4000&&!(s.people.Leo.bag?.['oak plank']&&s.minds.Leo.tasks.every(r=>r.status==='done'));i++){tick(s,.05);life.step(.05);await pause()}
    for(let i=0;i<300&&s.minds.Leo.mindPending?.length;i++)await sleep(10)
    assert.ok(s.minds.Leo.tasks.some(r=>r.secret),'the order was private')
    const owner=s.minds.Leo.residentId
    assert.equal((await b.mind('recall',{owner,stations:['printer'],near:'printer',words:'print oak planks surprise',time:s.time,private:true})).skills.length,1,'he keeps it for himself')
    const n=seen.length;life.hear('Leo','Room','Leo, is the printer free? Print oak planks?','Leo')
    for(let i=0;i<800&&!seen.slice(n).some(q=>q.kind==='hear');i++){tick(s,.05);life.step(.05);await pause()}
    const q=seen.slice(n).find(q=>q.kind==='hear')
    assert.equal(!!q.c.private,false)
    assert.doesNotMatch(JSON.stringify(q.c.recall||{}),/surprise/)
    assert.doesNotMatch(evidence([q])[0],/surprise for the birthday/)
  }finally{await b.close()}
})

test('a row the store refuses does not hold the rows behind it, and nothing is stored twice',async()=>{
  const s=world(),b=mindBridge(),m=s.minds.Leo
  try{
    const life=mk(s,b.mind,async kind=>kind==='hear'?{kind:'order',steps:[print,{do:'wait',seconds:16},take],finished:true}:kind==='act'?{steps:[],then:'finished'}:{mode:'pass'})
    queueMind(m,{type:'metric',kind:'act',calls:1,chars:1,modelMs:1,at:1})
    queueMind(m,{type:'social',id:'p-lost',status:'kept',at:1})            // closes a promise the store never had
    queueMind(m,{type:'social',id:'x1',kind:'gossip',text:'no such kind',at:1})  // refused
    life.hear('Leo','Room','Leo, print four oak planks.','Leo')
    for(let i=0;i<4000&&!(s.people.Leo.bag?.['oak plank']&&m.tasks.every(r=>r.status==='done'));i++){tick(s,.05);life.step(.05);await pause()}
    for(let i=0;i<300&&m.mindPending?.length;i++)await sleep(10)
    assert.equal(m.mindPending.length,0);assert.equal(m.mindStatus,undefined)
    const p=await b.peek(m.residentId,{machine:'printer',words:'print oak planks'})
    assert.equal(p.skills.length,1,'the sequence behind the bad rows was stored')
    // The same rows again, as after a lost answer: counted once.
    const rows=[{type:'metric',kind:'hear',calls:3,chars:9,modelMs:1,at:50,seq:9001}]
    const heard=q=>JSON.stringify(q.metrics).match(/"calls": ?\d+/g).map(x=>+x.replace(/\D/g,'')).reduce((a,x)=>a+x,0)
    const before=heard(p)
    for(let i=0;i<4;i++)await b.mind('event',{owner:m.residentId,rows})
    assert.equal(heard(await b.peek(m.residentId,{machine:'printer'}))-before,3)
  }finally{await b.close()}
})

test('opening an older save hides what the store wrote after it, without the test asking for it',async()=>{
  const b=mindBridge()
  try{
    const owner=createWorld().minds.Leo.residentId
    await b.mind('event',{owner,rows:[{type:'task',id:'j1',status:'suspended',machine:'printer',title:'Print planks',summary:'Queued #1',at:500}]})
    const s=world();s.minds.Leo.residentId=owner;s.time=100
    const seen=[]
    const life=mk(s,b.mind,async(kind,c)=>{seen.push(structuredClone(c));return kind==='hear'?{kind:'answer',answer:'Yes.',finished:true}:{mode:'pass'}})
    life.hear('Leo','Room','Leo, are you well?','Leo')
    for(let i=0;i<400&&!seen.length;i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(seen.length);assert.equal(seen[0].recall,undefined,'nothing from the later time')
    assert.ok(b.calls.some(c=>c.op==='rebase'&&c.time>=100),'the engine itself asked for it')
  }finally{await b.close()}
})

test('one advice per kind of trouble in five minutes, and changing numbers are the same refusal',()=>{
  const s={time:100,minds:{Leo:{practice:[],tasks:[],doing:null}}},m=s.minds.Leo
  let advices=0
  const no=(name,why)=>{s.time+=3;m.practice.push({at:s.time,op:'operate',machine:'printer',cmd:{op:name},ok:false,result:why});if(observe(s,'Leo')?.advice)advices++}
  for(const op of ['print','pause','cancel','resume','refill']){no(op,'Cannot '+op+'.');no(op,'Cannot '+op+'.')}
  assert.equal(advices,1)
  const t={time:100,minds:{Nia:{practice:[],tasks:[],doing:null}}}
  let seen=0
  for(let i=0;i<8;i++){t.time+=3;t.minds.Nia.practice.push({at:t.time,op:'operate',machine:'printer',cmd:{op:'print'},ok:false,result:'Cannot reserve 28 units. '+(9+i)+' free of 240.'});if(observe(t,'Nia')?.advice)seen++}
  assert.equal(seen,1)
})

test('advice ignored twice brings one reflection, and no second one for ten minutes',async()=>{
  const s=world(),b=mindBridge(),m=s.minds.Leo
  try{
    const life=mk(s,b.mind,async kind=>kind==='deepthink'?{answer:'My hands are full. I put something down first.'}:{mode:'pass'})
    // The engine itself stops a repeated step after a few tries; here the refusals are written as the engine
    // writes them, to drive the watcher to its limit.
    const refuse=()=>m.practice.push({at:s.time,op:'collect',ok:false,result:'I need a free hand at the printer tray.'})
    for(let i=0;i<110;i++){
      refuse()
      for(let k=0;k<100;k++){tick(s,.05);life.step(.05)}  // five seconds
      await pause()
    }
    for(let i=0;i<300&&m.mindPending?.length;i++)await sleep(10)
    const {events}=await b.peek(m.residentId)
    const reflections=events.filter(e=>/reflection/.test(e.outcome))
    assert.equal(reflections.length,1,events.map(e=>e.cause+'/'+e.outcome+'@'+e.at).join(', '))
    assert.ok(events.filter(e=>e.advice&&!e.outcome).length<=2,'550 seconds hold at most two advices for one cause')
    assert.equal(m.tasks.length,0,'the watcher started no work of its own')
  }finally{await b.close()}
})
