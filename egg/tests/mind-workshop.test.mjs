// A machine the engine really assembled for an order is kept with that order, and offered for the same order again.
// Engine, workbench, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,halt,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const start={do:'start',activity:'computer'},order='Leo, build a lamp.'
const parts='frame f .23 .015 .086 0 .092 0; frame grip .03 .146 .034 0 .012 0; mount f grip; add b battery on f top; add sw switch on f top -.085 0; add lp lamp on f top .084 0 size .054 .05 .054; power b sw lp; wire sw.out lp.in'
const lamp='new assembly tester hand; '+parts+'; test; save; build',made={sheet:lamp}
const broken=lamp.replace('wire sw.out lp.in','wire sw.out lp.nowhere')
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};return s}
const offered=q=>q.c.recall?.skills?.[0]
const machines=s=>(s.things||[]).filter(t=>t.v===2)
// Goes to the computer for every order and types its sheets one after the other, then leaves.
function mk(s,b,seen,sheets=()=>[lamp]){
  const at={}
  return createLife(s,{mind:b.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){at[c.name]=0;return {kind:'order',steps:[{...start,idea:'my own words'}],finished:true}}
    if(kind==='act')return {steps:[],then:'cannot',think:'It did not work.'}
    if(kind==='code'){
      const text=sheets(c.name)[at[c.name]++],base={program:'',say:'',think:''}
      return text?{...base,do:'workshop',workshop:{rev:c.workshop.rev,ops:Array.isArray(text)?text:[{op:'sheet',text}]}}:{...base,do:'leave'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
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
  return {row:mine(),hear:turns.find(q=>q.kind==='hear'),desk:turns.find(q=>q.kind==='code')}
}
const kept=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='skill')
// The plate of the machine shop is free again and the hands are empty.
const clear=s=>{for(const t of machines(s)){delete s.items[t.id];for(const p of Object.values(s.people)){if(p.held===t.id)p.held=null;if(p.heldLeft===t.id)p.heldLeft=null}}s.things=s.things.filter(t=>t.v!==2)}

test('a machine the engine assembled is offered for the same order, to its maker alone, after a restart, and not in an older save',async()=>{
  let s=world()
  const b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    let life=mk(s,b,seen)
    const before=JSON.parse(JSON.stringify(s)),first=await give(s,life,seen,order)
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.equal(offered(first.hear),undefined)
    assert.equal(machines(s).length,1)
    assert.deepEqual([Object.keys(s.work.shelf).length,s.work.drafts.You],[1,undefined],'the check on an empty bench leaves the real one alone')
    assert.ok(s.minds.Leo.practice.some(r=>r.op==='make'&&r.ok))
    assert.deepEqual(kept(b).map(r=>[r.machine,r.intent,r.steps,!!r.failed]),[['body','build a lamp.',[start,made],false]])
    assert.match(kept(b)[0].result,/^Made “tester” \(t1\)/)
    assert.equal(first.row.stepReceipts,undefined,'the working list does not stay in the save')
    clear(s)
    // Nia has not built it.
    const nia=await give(s,life,seen,'Nia, build a lamp.',{who:'Nia'})
    assert.equal(offered(nia.hear),undefined);assert.doesNotMatch(evidence([nia.desk])[0],/This worked before/)
    clear(s)
    s=JSON.parse(JSON.stringify(s));await b.reopen();life=mk(s,b,seen)
    const again=await give(s,life,seen,'Leo, please build a lamp again.')
    assert.equal(again.row.status,'done',JSON.stringify(again.row))
    assert.deepEqual(offered(again.hear).steps,[start,made])
    const [desk,fresh]=evidence([again.desk,first.desk])
    assert.ok(desk.includes('This worked before for the same order, as one sheet: '+lamp),desk)
    assert.doesNotMatch(fresh,/This worked before/)
    // The save from before the first machine does not know it.
    await b.reopen();life=mk(before,b,seen)
    assert.equal(offered((await give(before,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a remembered machine the engine refuses to make is not offered again right away',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order)).row.status,'done')
    clear(s)
    s.grid.fabricator={serial:1,queue:[],spools:[120,120],reserve:720,tray:{id:1,name:'oak plank',kind:'block',count:1,cost:1,by:'You',seconds:1,elapsed:1}}
    const refused=await give(s,life,seen,order)
    assert.deepEqual(offered(refused.hear).steps,[start,made])
    assert.notEqual(refused.row.status,'done')
    assert.deepEqual(kept(b).map(r=>[r.steps,!!r.failed]),[[[start,made],false],[[start,made],true]])
    assert.match(kept(b)[1].result,/The printer is occupied/)
    delete s.grid.fabricator
    assert.equal(offered((await give(s,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a machine lost during assembly demotes the sheet, an interruption does not',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    await give(s,life,seen,order);clear(s)
    let stopped=false
    await give(s,life,seen,order,{during:()=>{if(!stopped&&s.people.Leo.action?.op==='make'&&s.people.Leo.action.id){stopped=true;halt(s,'Leo')}}})
    assert.ok(stopped);assert.ok(kept(b).every(r=>!r.failed),'nothing was measured against it')
    clear(s)
    const lost=await give(s,life,seen,order,{during:()=>{const a=s.people.Leo.action;if(a?.op==='make'&&a.id)s.things=s.things.filter(t=>t.id!==a.id)}})
    assert.deepEqual(offered(lost.hear).steps,[start,made])
    assert.equal(kept(b).at(-1).failed,true)
    assert.match(kept(b).at(-1).result,/It is gone/)
  }finally{await b.close()}
})

test('a sheet corrected or finished over several turns is kept as the one sheet that makes the machine',async()=>{
  const b=mindBridge(),seen=[]
  try{
    const open=lamp.replace('; test; save; build','')
    for(const sheets of [
      [broken,'revise; 9 wire sw.out lp.in'],   // refused, then corrected
      [open,'test; save','build'],              // finished later
      [open.replace('; wire sw.out lp.in',''),'wire sw.out lp.in; test; save; build'], // continued
    ]){
      const s=world(),from=kept(b).length;await b.peek(s.minds.Leo.residentId)
      const r=await give(s,mk(s,b,seen,()=>sheets),seen,order)
      assert.equal(r.row.status,'done',JSON.stringify([sheets,r.row]))
      assert.deepEqual(kept(b).slice(from).map(q=>q.steps),[[start,made]],sheets.join(' | '))
    }
  }finally{await b.close()}
})

test('only a machine that answers the order is kept: not another machine, not a word, not a build that cannot be repeated from its sheet',async()=>{
  const b=mindBridge(),seen=[]
  try{
    for(const [text,sheets] of [
      ['Leo, build a windmill.',[lamp]],                       // another machine than asked for
      ['Leo, build a lamp that can fly.',[lamp]],              // more than the engine can judge
      ['Leo, show me how happy you are today.',[lamp]],        // not an order to build
      ['Leo, go to the computer.',[lamp]],                     // the order was the way, not the machine
      ['Leo, build a lamp.',[lamp.replace('; build',''),[{op:'open',ref:'a1'},{op:'build'}]]], // from the library, not from a sheet
    ]){
      const s=world();await b.peek(s.minds.Leo.residentId)
      const r=await give(s,mk(s,b,seen,()=>sheets),seen,text)
      assert.ok(s.minds.Leo.practice.some(q=>q.op==='make'&&q.ok)||/go to/.test(text),text+JSON.stringify(r.row))
      assert.deepEqual(kept(b),[],text)
    }
    // Saying it is done without a machine.
    const s=world();await b.peek(s.minds.Leo.residentId)
    await give(s,mk(s,b,seen,()=>[]),seen,order)
    assert.equal(machines(s).length,0);assert.deepEqual(kept(b),[])
  }finally{await b.close()}
})

test('what was built in private is not offered in the room',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order,{channel:'Leo'})).row.status,'done')
    assert.equal(kept(b)[0]?.secret,true);clear(s)
    const open=await give(s,life,seen,order)
    assert.equal(offered(open.hear),undefined)
    assert.doesNotMatch(evidence([open.desk])[0],/This worked before/)
  }finally{await b.close()}
})
