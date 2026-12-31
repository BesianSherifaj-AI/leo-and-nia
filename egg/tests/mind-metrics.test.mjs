// What task memory costs and saves, measured: decisions, the size of the real prompt with and without it,
// and the time of a recall. No model runs here, so tokens are an estimate and model time is not measured.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const print={do:'operate',what:'printer',op:'print',name:'oak plank',count:4},take={do:'operate',what:'printer',op:'take'}
const pause=()=>new Promise(resolve=>setImmediate(resolve))
const planks=s=>Object.values(s.people.Leo.bag||{}).reduce((a,b)=>a+b,0)
async function order(text,decide,bridge){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  const seen=[]
  const life=createLife(s,{...(bridge?{mind:bridge.mind}:{}),brain:async(kind,c)=>{const answer=decide(kind,c,seen);seen.push({kind,c:structuredClone(c),answer});return answer},
    ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  life.hear('Leo','Room',text,'Leo')
  for(let i=0;i<4000&&!(planks(s)>=4&&s.minds.Leo.tasks.every(r=>r.status==='done'));i++){tick(s,.05);life.step(.05);await pause()}
  for(let i=0;i<1300;i++){tick(s,.05);life.step(.05);await pause()}  // Past the minute, so the counts are written.
  for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await new Promise(resolve=>setTimeout(resolve,10))
  return {s,seen}
}
// The first time: one step, look at the result, then the next.
const learner=(kind,c)=>{
  if(kind==='hear')return c.recall?.skills?.[0]?{kind:'order',steps:c.recall.skills[0].steps,finished:true}:{kind:'order',steps:[print],finished:false}
  if(kind!=='act')return {mode:'pass'}
  const told=(c.done||[]).join(' ')
  return /Took \d/.test(told)?{steps:[],then:'finished'}:/waited/.test(told)?{steps:[take],then:'keep going'}:{steps:[{do:'wait',seconds:16}],then:'keep going'}
}

test('the second time the same order takes fewer decisions, and every turn stays inside its budget',async()=>{
  const bridge=mindBridge()
  try{
    const first=await order('Leo, print four oak planks.',learner,bridge)
    assert.equal(planks(first.s),4)
    // A new day in the same world file: the store still has what worked.
    const again=await (async()=>{
      const owner=first.s.minds.Leo.residentId
      const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};s.minds.Leo.residentId=owner
      s.time=first.s.time+60  // later than everything the store holds, or it would count as an older save
      const seen=[]
      const life=createLife(s,{mind:bridge.mind,brain:async(kind,c)=>{const answer=learner(kind,c);seen.push({kind,c:structuredClone(c),answer});return answer},
        ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
      life.hear('Leo','Room','Leo, print four oak planks.','Leo')
      for(let i=0;i<4000&&!(planks(s)>=4&&s.minds.Leo.tasks.every(r=>r.status==='done'));i++){tick(s,.05);life.step(.05);await pause()}
      return {s,seen}
    })()
    assert.equal(planks(again.s),4)
    const decisions=run=>run.seen.filter(q=>['hear','act'].includes(q.kind)).length
    assert.ok(decisions(again)<decisions(first),decisions(first)+' → '+decisions(again))
    // The real prompts of the first run, with and without what was added.
    const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/prompt_size.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],
      {input:JSON.stringify([...first.seen,...again.seen].filter(q=>['hear','act'].includes(q.kind))),encoding:'utf8',maxBuffer:1<<26})
    assert.equal(run.status,0,run.stderr)
    const sizes=JSON.parse(run.stdout)
    for(const row of sizes){assert.ok(row.with&&row.without,JSON.stringify(row));assert.ok(row.with-row.without<=3300,'a turn grew by '+(row.with-row.without))}
    // The prompt has one fixed size limit, so what is added takes the place of older history and cannot grow a turn.
    assert.ok(sizes.at(-1).has.includes('worked for you before'),'the remembered sequence is in the full prompt')
    assert.ok(sizes[0].has.includes('How to use the printer'))
    for(const row of sizes)assert.ok(row.with<=10600,'a prompt of '+row.with+' characters')
    const sum=(rows,key)=>rows.reduce((a,r)=>a+r[key],0),a=sizes.slice(0,decisions(first)),b=sizes.slice(decisions(first))
    // Recall: the time of the real store answering, through a pipe that is slower than the game's own route.
    const times=[]
    for(let i=0;i<30;i++){const t=performance.now();await bridge.mind('recall',{owner:first.s.minds.Leo.residentId,words:'print four oak planks',stations:['printer'],near:'',time:100});times.push(performance.now()-t)}
    times.sort((x,y)=>x-y)
    const stored=(await bridge.peek(first.s.minds.Leo.residentId)).metrics
    assert.ok(stored.some(r=>r.kind==='act'&&r.calls>=1),'the counts reached the store')
    console.log(JSON.stringify({firstOrder:{decisions:decisions(first),promptChars:sum(a,'with'),withoutTaskMemory:sum(a,'without')},
      sameOrderAgain:{decisions:decisions(again),promptChars:sum(b,'with'),withoutTaskMemory:sum(b,'without')},
      perTurnAdded:sizes.map(r=>r.with-r.without),historyTrimmed:sizes.map(r=>r.has.includes('[Earlier material omitted]')),estimatedTokensPerChar:0.25,recallMs:{median:+times[15].toFixed(2),worst:+times.at(-1).toFixed(2)},stored},null,1))
    assert.ok(sum(b,'with')<sum(a,'with'),'the whole order cost less prompt the second time')
    assert.ok(times[15]<50,'recall median '+times[15].toFixed(1)+' ms')
  }finally{await bridge.close()}
})
