// A drawing the engine says is finished is kept with the order it fulfilled, and offered for the same order again.
// Only the surface and the maker's own names of the parts are kept. Nobody judges what it looks like.
// Engine, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,halt,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const start={do:'start',activity:'draw'},order='Leo, draw a house.',made={draw:'whiteboard',parts:['wall','roof']}
const wall={d:'line 30 60 50 60',part:'wall',color:'blue'},roof={d:'line 30 50 50 50',part:'roof',color:'red'}
const turn=(strokes,then='finished',more={})=>({strokes,then,title:'My house',...more})
const world=()=>{
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  Object.assign(s.people.Leo,{x:-.2,z:-3.34,held:'pen'});Object.assign(s.people.Nia,{x:-2,z:1})
  return s
}
const offered=q=>q.c.recall?.skills?.[0]
// Starts to draw for every order and hands in its turns one after the other.
function mk(s,b,seen,turns=()=>[turn([wall],'keep going'),turn([roof])]){
  const at={}
  return createLife(s,{mind:b?.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){
      const word=/forget everything about (\w+)/.exec(c.text)?.[1]
      if(word)return {kind:'chat',reply:'Forgotten.',forget:word}
      at[c.name]=0;return {kind:'order',steps:[{...start,idea:'my own words',together:'alone'}],finished:true}
    }
    if(kind==='act')return c.stepSucceeded?{steps:[],then:'finished'}:{steps:[],then:'cannot',think:'It did not work.'}
    if(kind==='stroke')return structuredClone(turns(c.name)[(at[c.name]??=0,at[c.name]++)]||turn([],'give up'))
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
  for(let i=0;i<8000&&!(['done','failed','stopped'].includes(mine()?.status)||mine()?.manual);i++){tick(s,.05);during?.(life);life.step(.05);await pause()}
  await settled(m)
  const turns=seen.slice(from).filter(q=>q.c.name===who)
  return {row:mine(),hear:turns.find(q=>q.kind==='hear'),strokes:turns.filter(q=>q.kind==='stroke')}
}
const kept=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='skill')
const shows=/This worked before/


test('a finished drawing is offered for the same order, to its maker alone, after a restart, and not in an older save',async()=>{
  let s=world()
  const b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    let life=mk(s,b,seen)
    const before=JSON.parse(JSON.stringify(s)),first=await give(s,life,seen,order)
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.equal(s.album.length,1)
    assert.equal(offered(first.hear),undefined)
    assert.deepEqual(kept(b).map(r=>[r.machine,r.intent,r.steps,!!r.failed]),[['body','draw a house.',[start,made],false]])
    assert.equal(first.row.stepReceipts,undefined,'the working list does not stay in the save')
    // Nia has not drawn it.
    s.people.Leo.x=2;Object.assign(s.people.Nia,{x:-.2,z:-3.34,held:'pen2'})
    assert.equal(offered((await give(s,life,seen,'Nia, draw a house.',{who:'Nia'})).hear),undefined)
    Object.assign(s.people.Nia,{x:-2,z:1})
    s=JSON.parse(JSON.stringify(s));await b.reopen();life=mk(s,b,seen)
    const again=await give(s,life,seen,'Leo, please draw a house again.')
    assert.deepEqual(offered(again.hear).steps,[start,made])
    const [told,sheet,next,fresh]=evidence([again.hear,...again.strokes.slice(0,2),first.strokes[0]])
    assert.match(told,/This worked for you before for the same order \(“draw a house\.”\): steps \[\{"do":"start","activity":"draw"\},\{"draw":"whiteboard","parts":\["wall","roof"\]\}\]/)
    for(const text of [sheet,next])assert.match(text,/This worked before for the same order: a drawing on the whiteboard with these parts: wall, roof/)
    assert.doesNotMatch(fresh,shows)
    // The save from before the first drawing does not know it.
    await b.reopen();life=mk(before,b,seen)
    assert.equal(offered((await give(before,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('only a finished picture that answers the order and is still there is kept',async()=>{
  const b=mindBridge(),seen=[]
  try{
    const one=[turn([wall])]
    for(const [text,turns,during] of [
      ['Leo, draw a house.',[turn([wall],'keep going'),turn([],'give up')]],              // left unfinished
      ['Leo, draw a house.',[turn([],'finished'),turn([],'give up')]],                    // a word without a mark
      ['Leo, draw a house.',one,s=>{if(s.minds.Leo.doing?.finished)s.lines=[]}],          // wiped before it was over
      ['Leo, draw a house and dance.',one],                                              // only half of the order
      ['Leo, draw a house twice.',one],                                                  // more than one picture says
      ['Leo, show me how happy you are today.',one],                                     // not an order to draw
      ['Leo, draw a house.',[turn(Array.from({length:30},(_,i)=>({...wall,part:'a very long name of a small part '+i})))]], // too long to offer whole
    ]){
      const s=world();await b.peek(s.minds.Leo.residentId)
      await give(s,mk(s,b,seen,()=>turns),seen,text,{during:()=>during?.(s)})
      assert.deepEqual(kept(b),[],text+JSON.stringify(turns).slice(0,120))
    }
    // The same work without an order of the host.
    const s=world(),life=mk(s,b,seen,()=>one);await b.peek(s.minds.Leo.residentId)
    const row=life.order('Leo',{text:'draw a house',from:'Nia',sourceKind:'resident',sourceName:'Nia',steps:[start],fin:true})
    for(let i=0;i<8000&&row.status!=='done'&&row.status!=='failed';i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(s.album.length,1);await settled(s.minds.Leo);assert.deepEqual(kept(b),[])
  }finally{await b.close()}
})

test('a drawing the engine ends demotes the sequence; an interruption, giving up and another picture do not',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  let turns=[turn([wall])]
  const ready=()=>{s.lines=[];Object.assign(s.people.Leo,{x:-.2,z:-3.34,held:'pen'})}
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen,()=>turns)
    assert.equal((await give(s,life,seen,order)).row.status,'done');ready()
    let stopped=false
    await give(s,life,seen,order,{during:()=>{if(!stopped&&s.people.Leo.action?.op==='draw'){stopped=true;halt(s,'Leo')}}})
    assert.ok(stopped);assert.ok(kept(b).every(r=>!r.failed),'an interruption measures nothing');ready()
    turns=[turn([wall],'keep going'),turn([],'give up')]
    await give(s,life,seen,order);assert.ok(kept(b).every(r=>!r.failed),'giving up is a choice');ready()
    // The marks land, then the sheet is wiped: the engine finds nothing to finish.
    const wiped={during:()=>{const d=s.minds.Leo.doing;if(d?.kind==='draw'&&!d.finished&&!s.people.Leo.action)s.lines=[]}}
    turns=[turn([roof])]
    await give(s,life,seen,order,wiped);assert.ok(kept(b).every(r=>!r.failed),'another picture was tried');ready()
    turns=[turn([wall])]
    const lost=await give(s,life,seen,order,wiped)
    assert.deepEqual(offered(lost.hear).steps,[start,{draw:'whiteboard',parts:['wall']}])
    assert.equal(kept(b).filter(r=>r.failed).length,1)
    assert.match(kept(b).at(-1).result,/no new marks left/);ready()
    assert.equal(offered((await give(s,life,seen,order)).hear),undefined)
    // That one was finished, so it counts again. Now the ink is lifted under the pen until the order rests.
    ready();const failed=()=>kept(b).filter(r=>r.failed).length
    const lifted=await give(s,life,seen,order,{during:()=>{if(s.minds.Leo.doing?.kind==='draw')s.lines=[]}})
    assert.ok(offered(lifted.hear));assert.notEqual(lifted.row.status,'done')
    for(let i=0;i<5;i++){tick(s,.05);life.step(.05);await pause()}
    await settled(s.minds.Leo)
    assert.equal(failed(),2);assert.match(kept(b).at(-1).result,/lifted from the board/)
  }finally{await b.close()}
})

test('a forgotten word removes it from the store and from the work in hand',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    await give(s,life,seen,order)
    life.hear('Leo','Room',order,'Leo')
    let taken
    for(let i=0;i<4000&&!(taken=s.minds.Leo.tasks.find(q=>q.reuse));i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(taken)
    life.hear('Leo','Room','Leo, forget everything about roof.','Leo')
    for(let i=0;i<4000&&!s.minds.Leo.forgetRevision;i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(taken.reuse,undefined)
    await settled(s.minds.Leo)
    const found=await b.mind('recall',{owner:s.minds.Leo.residentId,words:'draw a house.',order:'draw a house.',stations:[],near:'',time:Math.round(s.time),private:true})
    assert.ok(!found.skills?.length,JSON.stringify(found))
  }finally{await b.close()}
})

test('what was drawn in private is not offered in the room',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order,{channel:'Leo'})).row.status,'done')
    assert.equal(kept(b)[0]?.secret,true)
    const open=await give(s,life,seen,order)
    assert.equal(offered(open.hear),undefined)
    assert.doesNotMatch(evidence([open.strokes[0]])[0],shows)
  }finally{await b.close()}
})

test('a drawing that was under way when its word was forgotten is not stored when it ends',async()=>{
  for(const word of ['roof','lighthouse']){
    const s=world(),b=mindBridge(),seen=[]
    try{
      await b.peek(s.minds.Leo.residentId)
      const life=mk(s,b,seen)
      life.hear('Leo','Room',order,'Leo')
      const row=()=>s.minds.Leo.tasks.find(q=>/^draw a house/i.test(q.text.replace(/^Leo, /,'')))
      const step=async()=>{tick(s,.05);life.step(.05);await pause()}
      for(let i=0;i<4000&&s.minds.Leo.doing?.kind!=='draw';i++)await step()
      assert.equal(s.minds.Leo.doing?.kind,'draw')
      life.hear('Leo','Room','Leo, forget everything about '+word+'.','Leo')
      for(let i=0;i<4000&&!s.minds.Leo.forgetRevision;i++)await step()
      assert.ok(s.minds.Leo.forgetRevision);assert.equal(row().status==='done',false,'still under way')
      for(let i=0;i<8000&&row()?.status!=='done';i++)await step()
      assert.equal(row().status,'done');await settled(s.minds.Leo)
      assert.equal(kept(b).length,word==='lighthouse'?1:0,word)
    }finally{await b.close()}
  }
})
