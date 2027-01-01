// What the beds really show after an order is kept with that order, and offered for the same order again.
// Engine, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,halt,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const start={do:'start',activity:'garden'},order='Leo, plant a tomato.',plant={garden:'plant',seed:'tomato'},water={garden:'water',seed:'tomato'}
const bed=(seed,grown=.2,water=.8)=>({seed,grown,water,by:'Nia',at:0})
const world=(...beds)=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};beds.forEach((b,i)=>{s.garden[i]=b});return s}
const offered=q=>q.c.recall?.skills?.[0]
// Goes to the beds for every order and takes its choices one after the other, then leaves.
function mk(s,b,seen,choices=()=>['plant tomato','water bed']){
  const at={}
  return createLife(s,{mind:b?.mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){
      const word=/forget everything about (\w+)/.exec(c.text)?.[1]
      if(word)return {kind:'chat',reply:'Forgotten.',forget:word}
      at[c.name]=0;return {kind:'order',steps:[{...start,idea:'my own words'}],finished:true}
    }
    if(kind==='act')return c.stepSucceeded?{steps:[],then:'finished'}:{steps:[],then:'cannot',think:'It did not work.'}
    if(kind==='step'){
      const want=choices(c.name)[(at[c.name]??=0,at[c.name]++)],next=want&&c.options.find(o=>o.startsWith(want))
      return {next:next||'finished here'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const settled=async m=>{for(let i=0;i<400&&m.mindPending?.length;i++)await sleep(10)}
let stored=true  // False for the world without a store.
async function give(s,life,seen,text,{channel='Room',who='Leo',during}={}){
  const m=s.minds[who],from=seen.length,known=new Set(m.tasks.map(r=>r.id))
  life.hear(who,channel,text,who)
  const mine=()=>m.tasks.filter(r=>!known.has(r.id)).at(-1)
  for(let i=0;i<8000&&!(['done','failed','stopped'].includes(mine()?.status)||mine()?.manual);i++){tick(s,.05);during?.(life);life.step(.05);await pause()}
  if(stored)await settled(m)
  const turns=seen.slice(from).filter(q=>q.c.name===who)
  return {row:mine(),hear:turns.find(q=>q.kind==='hear'),beds:turns.filter(q=>q.kind==='step')}
}
const kept=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='skill')
const shows=/This worked before/

test('a planting the beds confirm is offered for the same order, to its gardener alone, after a restart, and not in an older save',async()=>{
  let s=world()
  const b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    let life=mk(s,b,seen)
    const before=JSON.parse(JSON.stringify(s)),first=await give(s,life,seen,order)
    assert.equal(first.row.status,'done',JSON.stringify(first.row))
    assert.equal(s.garden[0].seed,'tomato')
    assert.equal(offered(first.hear),undefined)
    assert.deepEqual(kept(b).map(r=>[r.machine,r.intent,r.steps,!!r.failed]),[['body','plant a tomato.',[start,plant,water],false]])
    assert.match(kept(b)[0].result,/Watered bed 1/)
    assert.equal(first.row.stepReceipts,undefined,'the working list does not stay in the save')
    // Nia has not planted it.
    assert.equal(offered((await give(s,life,seen,'Nia, plant a tomato.',{who:'Nia'})).hear),undefined)
    s=JSON.parse(JSON.stringify(s));Object.assign(s.people.Nia,{x:-2,z:1});await b.reopen();life=mk(s,b,seen,()=>['plant tomato','water bed 3'])
    const again=await give(s,life,seen,'Leo, please plant a tomato again.')
    assert.equal(again.row.status,'done')
    assert.deepEqual(offered(again.hear).steps,[start,plant,water])
    const [told]=evidence([again.hear]),[bed1,bed2,fresh]=[again.beds[0],again.beds[1],first.beds[0]].map(q=>q.c.spot)
    assert.ok(bed1.length<=160,'the turn shows it whole')
    assert.match(told,/This worked for you before for the same order \(“plant a tomato\.”\): steps \[\{"do":"start","activity":"garden"\},\{"garden":"plant","seed":"tomato"\}/)
    assert.match(bed1,/This worked before for the same order: plant tomato\./)
    assert.match(bed2,/This worked before for the same order: water tomato\./)
    assert.doesNotMatch(fresh,shows)
    // The save from before the first planting does not know it.
    await b.reopen();life=mk(before,b,seen)
    assert.equal(offered((await give(before,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a watering and a harvest count when the beds show them',async()=>{
  const b=mindBridge(),seen=[]
  try{
    for(const [text,beds,choices,steps] of [
      ['Leo, water the corn.',[bed('corn',.2,.1),bed('onion',.2,.1)],['water bed 1'],[{garden:'water',seed:'corn'}]],
      ['Leo, water the garden.',[bed('corn',.2,.1),bed('onion',.2,.1)],['water bed 1','water bed 2'],[{garden:'water',seed:'corn'},{garden:'water',seed:'onion'}]],
      ['Leo, harvest the strawberries.',[bed('strawberry',1),bed('corn',1)],['harvest bed 1'],[{garden:'harvest',seed:'strawberry'}]],
      ['Leo, harvest everything from the garden.',[bed('carrot',1),bed('corn',.3)],['harvest bed 1'],[{garden:'harvest',seed:'carrot'}]],
      ['Leo, water bed 2.',[bed('corn',.2,.1),bed('onion',.2,.1)],['water bed 2'],[{garden:'water',seed:'onion',bed:2}]],
    ]){
      const s=world(...beds),from=kept(b).length;await b.peek(s.minds.Leo.residentId)
      const r=await give(s,mk(s,b,seen,()=>choices),seen,text)
      assert.equal(r.row.status,'done',text+JSON.stringify(r.row))
      assert.deepEqual(kept(b).slice(from).map(q=>q.steps),[[start,...steps]],text)
    }
  }finally{await b.close()}
})

test('only beds that answer the order are kept: not another plant, not half of it, not a word, not his own idea',async()=>{
  const b=mindBridge(),seen=[]
  try{
    for(const [text,beds,choices] of [
      ['Leo, plant a tomato.',[],['plant carrot']],                                                       // another plant
      ['Leo, plant three tomatoes.',[],['plant tomato']],                                                 // more than the beds can judge
      ['Leo, plant a tomato and dance.',[],['plant tomato']],                                             // only half of it
      ['Leo, water the garden.',[bed('corn',.2,.1),bed('onion',.2,.1)],['water bed 1']],                  // one bed is still dry
      ['Leo, harvest the tomatoes.',[bed('tomato',1),bed('tomato',1)],['harvest bed 1']],                 // one is still ripe there
      ['Leo, water bed 2.',[bed('corn',.2,.1),bed('onion',.2,.1)],['water bed 1']],                       // another bed
      ['Leo, show me how happy you are today.',[],['plant tomato']],                                      // not an order for the garden
      ['Leo, go to the garden.',[],['plant tomato']],                                                     // the order was the way
    ]){
      const s=world(...beds);await b.peek(s.minds.Leo.residentId)
      await give(s,mk(s,b,seen,()=>choices),seen,text)
      assert.ok(s.minds.Leo.practice.some(q=>['plant','water','harvest'].includes(q.op)&&q.ok)||/go to/.test(text),text)
      assert.deepEqual(kept(b),[],text)
    }
    // Saying it is done without touching a bed.
    const s=world(bed('tomato'));await b.peek(s.minds.Leo.residentId)
    for(const text of ['Leo, plant a tomato.','Leo, water the tomato.']){
      await give(s,mk(s,b,seen,()=>[]),seen,text);assert.deepEqual(kept(b),[],text)
    }
    // The same work without an order of the host.
    const free=world(),life=mk(free,b,seen);await b.peek(free.minds.Leo.residentId)
    const row=life.order('Leo',{text:'plant a tomato',from:'Nia',sourceKind:'resident',sourceName:'Nia',steps:[start],fin:true})
    for(let i=0;i<8000&&row.status!=='done'&&row.status!=='failed';i++){tick(free,.05);life.step(.05);await pause()}
    assert.equal(free.garden[0]?.seed,'tomato');await settled(free.minds.Leo);assert.deepEqual(kept(b),[])
  }finally{await b.close()}
})

test('a planting the engine refuses demotes the sequence, an interruption does not',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen,()=>['plant tomato'])
    assert.equal((await give(s,life,seen,order)).row.status,'done');s.garden[0]=null
    let stopped=false
    await give(s,life,seen,order,{during:()=>{if(!stopped&&s.people.Leo.action?.op==='plant'){stopped=true;halt(s,'Leo')}}})
    assert.ok(stopped);assert.ok(kept(b).every(r=>!r.failed),'nothing was measured against it')
    s.garden.fill(null)
    // Somebody else plants there first, every time.
    const refused=await give(s,life,seen,order,{during:()=>{if(s.people.Leo.action?.op==='plant')s.garden=s.garden.map(q=>q||bed('corn'))}})
    assert.deepEqual(offered(refused.hear).steps,[start,plant])
    assert.equal(kept(b).filter(r=>r.failed).length,1)
    assert.match(kept(b).at(-1).result,/already planted/)
    s.garden.fill(null)
    assert.equal(offered((await give(s,life,seen,order)).hear),undefined)
  }finally{await b.close()}
})

test('a refusal before the last remembered choice counts as well',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    await give(s,life,seen,order);s.garden[0]=null
    await give(s,life,seen,order,{during:()=>{if(s.people.Leo.action?.op==='plant')s.garden=s.garden.map(q=>q||bed('corn'))}})
    assert.deepEqual(kept(b).map(r=>[r.steps,!!r.failed]),[[[start,plant,water],false],[[start,plant,water],true]])
  }finally{await b.close()}
})

test('a forgotten word removes it from the store and from the work in hand',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    await give(s,life,seen,order);s.garden[0]=null
    life.hear('Leo','Room','Leo, '+order.slice(5),'Leo')
    let taken
    const row=()=>taken??=s.minds.Leo.tasks.find(q=>q.reuse)
    for(let i=0;i<4000&&!row()?.reuse;i++){tick(s,.05);life.step(.05);await pause()}
    assert.ok(row().reuse)
    life.hear('Leo','Room','Leo, forget everything about tomato.','Leo')
    for(let i=0;i<4000&&!s.minds.Leo.forgetRevision;i++){tick(s,.05);life.step(.05);await pause()}
    assert.equal(row().reuse,undefined)
    life.stop?.('Leo');await settled(s.minds.Leo)
    const found=await b.mind('recall',{owner:s.minds.Leo.residentId,words:'plant a tomato.',order:'plant a tomato.',stations:[],near:'',time:Math.round(s.time),private:true})
    assert.ok(!found.skills?.length,JSON.stringify(found))
  }finally{await b.close()}
})

test('what was planted in private is not offered in the room',async()=>{
  const s=world(),b=mindBridge(),seen=[]
  try{
    await b.peek(s.minds.Leo.residentId)
    const life=mk(s,b,seen)
    assert.equal((await give(s,life,seen,order,{channel:'Leo'})).row.status,'done')
    assert.equal(kept(b)[0]?.secret,true)
    const open=await give(s,life,seen,order)
    assert.equal(offered(open.hear),undefined)
    assert.doesNotMatch(open.beds[0].c.spot,shows)
  }finally{await b.close()}
})

test('without a store the garden works as before and keeps nothing',async()=>{
  const s=world(),seen=[];stored=false
  try{
    const r=await give(s,mk(s,null,seen),seen,order)
    assert.equal(r.row.status,'done');assert.equal(s.garden[0].seed,'tomato')
    assert.equal(r.row.reuse,undefined);assert.equal(s.minds.Leo.mindPending,undefined)
  }finally{stored=true}
})

test('a planting that was under way when its word was forgotten is not stored when it ends',async()=>{
  for(const word of ['tomato','lighthouse']){
    const s=world(),b=mindBridge(),seen=[]
    try{
      await b.peek(s.minds.Leo.residentId)
      const life=mk(s,b,seen)
      life.hear('Leo','Room',order,'Leo')
      const row=()=>s.minds.Leo.tasks.find(q=>/^plant a tomato/i.test(q.text.replace(/^Leo, /,'')))
      const step=async()=>{tick(s,.05);life.step(.05);await pause()}
      for(let i=0;i<4000&&s.minds.Leo.doing?.kind!=='garden';i++)await step()
      assert.equal(s.minds.Leo.doing?.kind,'garden')
      life.hear('Leo','Room','Leo, forget everything about '+word+'.','Leo')
      for(let i=0;i<4000&&!s.minds.Leo.forgetRevision;i++)await step()
      assert.ok(s.minds.Leo.forgetRevision);assert.equal(row().status==='done',false,'still under way')
      for(let i=0;i<8000&&row()?.status!=='done';i++)await step()
      assert.equal(row().status,'done');await settled(s.minds.Leo)
      assert.equal(kept(b).length,word==='lighthouse'?1:0,word)
    }finally{await b.close()}
  }
})
