// A dish the engine really made is kept with the order it fulfilled, and offered for the same order again.
// Engine, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,halt,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const start={do:'start',activity:'cook'},soup={put:['potato','water'],seconds:36,then:'eat it'},order='Leo, cook potato soup.'
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};s.pantry.potato=6;return s}
const offered=q=>q.c.recall?.skills?.[0]
// Starts to cook for every order. At the pot the offered recipe is used when there is one.
function mk(s,b,seen,recipe=()=>soup){
  const last={}
  return createLife(s,{mind:b.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){last[c.name]=offered({c});return {kind:'order',steps:[{...start,idea:'my own words'}],finished:true}}
    if(kind==='act')return c.stepSucceeded?{steps:[],then:'finished'}:{steps:[],then:'cannot',think:'It did not work.'}
    if(kind==='cook')return {...(last[c.name]?.steps.at(-1)||recipe()),dish:'my soup'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const settled=async m=>{for(let i=0;i<400&&m.mindPending?.length;i++)await sleep(10)}
async function give(s,life,seen,text,{channel='Room',who='Leo',during}={}){
  const m=s.minds[who],from=seen.length,known=new Set(m.tasks.map(r=>r.id))
  life.hear(who,channel,text,who)
  const mine=()=>m.tasks.filter(r=>!known.has(r.id)).at(-1)
  for(let i=0;i<8000&&!(['done','failed','stopped'].includes(mine()?.status)||mine()?.manual);i++){tick(s,.05);during?.();life.step(.05);await pause()}
  await settled(m)
  const turns=seen.slice(from).filter(q=>q.c.name===who)
  return {row:mine(),turns,hear:turns.find(q=>q.kind==='hear'),pot:turns.find(q=>q.kind==='cook')}
}
const kept=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='skill')

test('a dish the engine made is offered for the same order, to its cook alone, after a restart, and not in an older save',async()=>{
  let s=world()
  const b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    let life=mk(s,b,seen)
    const before=JSON.parse(JSON.stringify(s)),first=await give(s,life,seen,order)
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.equal(offered(first.hear),undefined)
    assert.ok(s.minds.Leo.practice.some(r=>r.op==='cook'&&r.ok)&&s.minds.Leo.practice.some(r=>r.op==='eat'&&r.ok))
    assert.deepEqual(kept(b).map(r=>[r.machine,r.intent,r.steps,!!r.failed]),[['body','cook potato soup.',[start,soup],false]])
    assert.match(kept(b)[0].result,/done just right/)
    assert.equal(first.row.stepReceipts,undefined,'the working list does not stay in the save')
    // Nia has not cooked it.
    assert.equal(offered((await give(s,life,seen,'Nia, cook potato soup.',{who:'Nia'})).hear),undefined)
    s=JSON.parse(JSON.stringify(s));await b.reopen();life=mk(s,b,seen,()=>({...soup,put:['carrot']}))
    const again=await give(s,life,seen,'Leo, please cook potato soup again.')
    assert.equal(again.row.status,'done')
    assert.deepEqual(offered(again.hear).steps,[start,soup])
    const [told,pot]=evidence([again.hear,again.pot])
    assert.match(told,/This worked for you before for the same order \(“cook potato soup\.”\): steps \[\{"do":"start","activity":"cook"\},\{"put":\["potato","water"\],"seconds":36,"then":"eat it"\}\]/)
    assert.match(pot,/This worked before for the same order: potato, water, 36 s, then eat it/)
    assert.doesNotMatch(evidence([first.pot])[0],/This worked before/)
    // The save from before the first dish does not know it.
    await b.reopen();life=mk(before,b,seen)
    assert.equal(offered((await give(before,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a remembered recipe the kitchen refuses is not offered again right away',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order)).row.status,'done')
    s.pantry.potato=0
    const refused=await give(s,life,seen,order)
    assert.deepEqual(offered(refused.hear).steps,[start,soup])
    assert.notEqual(refused.row.status,'done')
    assert.deepEqual(kept(b).map(r=>[r.steps,!!r.failed]),[[[start,soup],false],[[start,soup],true]])
    assert.match(kept(b)[1].result,/There is not enough potato/)
    s.pantry.potato=6
    assert.equal(offered((await give(s,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a dish lost before the bite demotes the recipe, an interruption at the stove does not',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    await give(s,life,seen,order)
    let stopped=false
    await give(s,life,seen,order,{during:()=>{if(s.pot&&!stopped){stopped=true;halt(s,'Leo')}}})
    assert.ok(stopped);assert.equal(kept(b).length,1,'nothing was measured, so nothing is said')
    const lost=await give(s,life,seen,order,{during:()=>{if(s.people.Leo.action?.op==='eat')s.people.Leo.held=null}})
    assert.deepEqual(offered(lost.hear).steps,[start,soup])
    assert.deepEqual(kept(b).map(r=>!!r.failed),[false,true])
    assert.match(kept(b)[1].result,/food must be in my hand/)
  }finally{await b.close()}
})

test('only a dish that answers the order is kept: not another dish, not a burnt one, not a word',async()=>{
  const b=mindBridge(),seen=[]
  try{
    for(const [text,recipe] of [
      ['Leo, cook carrot soup.',soup],                     // another dish than asked for
      ['Leo, cook potato soup.',{...soup,put:['potato']}], // no soup without water
      ['Leo, cook potato soup.',{...soup,seconds:120}],    // burnt
      ['Leo, cook potato soup without water.',soup],       // more than the engine can judge
      ['Leo, show me how happy you are today.',soup],      // not an order to cook
      ['Leo, go to the kitchen.',soup],                    // the order was the way, not the dish
    ]){
      const s=world();await b.peek(s.minds.Leo.residentId)
      const r=await give(s,mk(s,b,seen,()=>recipe),seen,text)
      assert.ok(s.minds.Leo.practice.some(q=>q.op==='cook'&&q.ok),text+JSON.stringify(r.row))
      assert.deepEqual(kept(b),[],text)
    }
  }finally{await b.close()}
})

test('what was cooked in private is not offered in the room',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order,{channel:'Leo'})).row.status,'done')
    assert.equal(kept(b)[0]?.secret,true)
    const open=await give(s,life,seen,order)
    assert.equal(offered(open.hear),undefined)
    assert.doesNotMatch(evidence([open.pot])[0],/This worked before/)
  }finally{await b.close()}
})
