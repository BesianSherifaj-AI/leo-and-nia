// Ordinary steps of the body that the engine confirmed are kept with the order they fulfilled and offered
// for the same order again. Engine, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const take={do:'take',what:'apple'},eat={do:'eat'},trip=[{do:'go',to:'table'},{do:'go',to:'bench'}]
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const mk=(s,b,seen,decide)=>createLife(s,{mind:b.mind,brain:async(kind,c)=>{seen.push({kind,c:structuredClone(c)});return ['hear','act'].includes(kind)?decide(kind,c):{mode:'pass'}},
  ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const settled=async m=>{for(let i=0;i<400&&m.mindPending?.length;i++)await sleep(10)}
// Gives one order and lets the world run until it is closed. Returns its row and the turns it took.
async function give(s,life,seen,text,{channel='Room',who='Leo',until}={}){
  const m=s.minds[who],from=seen.length,known=new Set(m.tasks.map(r=>r.id))
  life.hear(who,channel,text,who)
  const mine=()=>m.tasks.filter(r=>!known.has(r.id)).at(-1)
  for(let i=0;i<6000&&!(until?until(seen.slice(from)):['done','failed','stopped'].includes(mine()?.status));i++){tick(s,.05);life.step(.05);await pause()}
  await settled(m)
  return {row:mine(),turns:seen.slice(from).filter(q=>['hear','act'].includes(q.kind))}
}
const offered=q=>q.c.recall?.skills?.[0]
const kept=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='skill')
// Takes one step at a time, unless the turn offers what worked.
const learner=steps=>(kind,c)=>{
  if(kind==='hear')return {kind:'order',steps:offered({c})?.steps||steps.slice(0,1),finished:!!offered({c})}
  const left=steps[(c.done||[]).filter(l=>!/did not work|^- said/.test(l)).length]
  return left?{steps:[left],then:'keep going'}:{steps:[],then:'finished'}
}

test('a trip the engine confirmed is offered for the same order and takes fewer decisions, also after a restart',async()=>{
  let s=world()
  const b=mindBridge(),seen=[]
  try{
    let life=mk(s,b,seen,learner(trip))
    const first=await give(s,life,seen,'Leo, go to the table and then go to the bench.')
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.ok(first.turns.every(q=>!offered(q)),'nothing was known before')
    assert.equal(first.row.stepReceipts,undefined,'the working list does not stay in the save')
    assert.deepEqual(kept(b).map(r=>[r.machine,r.intent,r.steps,!!r.failed]),[['body','go to the table and then go to the bench.',trip,false]])
    // The game is closed and opened from its save.
    s=JSON.parse(JSON.stringify(s));await b.reopen();life=mk(s,b,seen,learner(trip))
    const again=await give(s,life,seen,'Leo, please go to the table and then go to the bench again.')
    assert.equal(again.row.status,'done')
    assert.deepEqual(offered(again.turns[0]).steps,trip)
    assert.ok(again.turns.length<first.turns.length,first.turns.length+' decisions, then '+again.turns.length)
    const [read,before]=evidence([again.turns[0],first.turns[0]])
    assert.match(read,/This worked for you before for the same order \(“go to the table and then go to the bench\.”\): steps \[\{"do":"go","to":"table"\}/)
    assert.doesNotMatch(before,/This worked for you before/)
    // The order turned round is another order, and Nia has not done it.
    const other=await give(s,life,seen,'Leo, go to the bench and then go to the table.',{until:q=>q.length})
    assert.equal(offered(other.turns[0]),undefined)
    const nia=await give(s,life,seen,'Nia, go to the table and then go to the bench.',{who:'Nia',until:q=>q.some(r=>r.c.name==='Nia')})
    assert.equal(offered(nia.turns.find(q=>q.c.name==='Nia')),undefined)
  }finally{await b.close()}
})

test('an order put aside half way and taken up again is kept whole, and the other order apart from it',{timeout:30000},async()=>{
  let s=world()
  const b=mindBridge(),seen=[],both=(kind,c)=>learner(/apple/.test(c.text||c.task)?[take,eat]:trip)(kind,c)
  try{
    // Wait for the real store to open before spending the simulated frame budget.
    await b.peek(s.minds.Leo.residentId)
    let life=mk(s,b,seen,both)
    life.hear('Leo','Room','Leo, go to the table and then go to the bench.','Leo')
    for(let i=0;i<3000&&s.minds.Leo.doing?.stepReceipts?.count!==1;i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(s.minds.Leo.doing?.stepReceipts?.count,1,'first step before interruption')
    life.hear('Leo','Room','Leo, eat the apple.','Leo')
    for(let i=0;i<3000&&!s.minds.Leo.tasks.some(r=>r.status==='paused');i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(s.minds.Leo.tasks.some(r=>r.status==='paused'),'first order paused before reload')
    await settled(s.minds.Leo);s=JSON.parse(JSON.stringify(s));life=mk(s,b,seen,both)  // Closed and opened in between.
    for(let i=0;i<6000&&!s.minds.Leo.tasks.every(r=>r.status==='done');i++){tick(s,.05);life.step(.05);await pause()}
    await settled(s.minds.Leo)
    assert.deepEqual(kept(b).map(r=>[r.intent,r.steps]),[['eat the apple.',[take,eat]],['go to the table and then go to the bench.',trip]])
  }finally{await b.close()}
})

test('a remembered sequence that the world refuses is not offered again right away',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    const life=mk(s,b,seen,learner([take,eat]))
    const first=await give(s,life,seen,'Leo, eat the apple.')
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.deepEqual(kept(b).map(r=>r.steps),[[take,eat]])
    assert.ok(s.minds.Leo.practice.some(r=>r.op==='eat'&&r.ok))
    // This time both hands are full.
    const free=Object.keys(s.items).filter(id=>!/apple|orange/.test(id)&&!s.items[id].hidden&&!Object.values(s.people).some(p=>p.held===id||p.heldLeft===id)).slice(0,2)
    Object.assign(s.people.Leo,{held:free[0],heldLeft:free[1]})
    const turns=await give(s,life,seen,'Leo, eat the apple.',{until:q=>q.filter(r=>['hear','act'].includes(r.kind)).length>=2})
    assert.deepEqual(offered(turns.turns[0]).steps,[take,eat])
    assert.equal(offered(turns.turns[1]),undefined,'the next decision is free of it')
    assert.deepEqual(kept(b).map(r=>[r.steps,!!r.failed]),[[[take,eat],false],[[take,eat],true]])
    assert.match(kept(b)[1].result,/Both hands are occupied/)
  }finally{await b.close()}
})

test('only what the engine confirmed is kept: no bare word, no steps that depend on where one stood',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    let steps=trip
    const life=mk(s,b,seen,(kind,c)=>learner(steps)(kind,c))
    // Nothing in the engine can say that this was fulfilled. The resident's word closes the order, and teaches nothing.
    const word=await give(s,life,seen,'Leo, show me how happy you are today.')
    assert.equal(word.row.status,'done');assert.equal(word.row.word,true)
    steps=[{do:'turn',degrees:30},...trip]
    const relative=await give(s,life,seen,'Leo, go to the table and then go to the bench.')
    assert.equal(relative.row.status,'done',JSON.stringify(relative.row))
    assert.deepEqual(kept(b),[])
  }finally{await b.close()}
})

test('what was ordered in private is not offered in the room',async()=>{
  const s=world(),b=mindBridge(),seen=[],text='Leo, go to the table and then go to the bench.'
  try{
    const life=mk(s,b,seen,learner(trip))
    const secret=await give(s,life,seen,text,{channel:'Leo'})
    assert.equal(secret.row.status,'done');assert.equal(kept(b)[0].secret,true)
    assert.equal(offered((await give(s,life,seen,text,{until:q=>q.length})).turns[0]),undefined)
  }finally{await b.close()}
})
