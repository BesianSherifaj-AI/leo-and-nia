// Three courses a reviewer played: a forgotten word that came back with the resumed task, another dish chosen while
// a pot waits, and a next step that outlived its task. Engine, store and prompt data are real; only choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {forgetReuse} from '../web/taskcontext.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const turnA={text:'Turn around.',steps:[{do:'turn',degrees:45}],fin:true}
const stirring=x=>s=>s.pot?.by==='Leo'&&s.people.Leo.action?.workElapsed>=x
function kit({mind,brain}={}){
  const s=createWorld(),seen=[]
  s.settings={...s.settings,auto:false,manner:'order',voice:false};Object.assign(s.pantry,{potato:3,carrot:3})
  const life=createLife(s,{...(mind?{mind}:{}),brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    const r=await brain?.(kind,c);if(r)return r
    if(kind==='cook')return {put:['potato','water'],seconds:36,dish:'potato soup',then:'take it along'}
    if(kind==='act')return {steps:[],then:'finished'}
    if(kind==='step')return {next:c.options[0]}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},random:()=>.4})
  const m=s.minds.Leo
  return {s,m,seen,life,
    async run(done,what,frames=6000){for(let i=0;i<frames;i++){if(done(s))return;tick(s,.05);life.step(.05);await pause()}
      assert.fail('never happened: '+what+' '+JSON.stringify(m.tasks.map(r=>[r.text,r.status,r.result,r.block?.reason])))},
    async stored(){for(let i=0;i<400&&m.mindPending?.length;i++)await sleep(10);assert.equal(m.mindPending?.length||0,0)},
    row:t=>m.tasks.find(r=>r.text===t),
    food:()=>s.things.filter(t=>t.food).map(t=>t.food.parts.join(' '))}
}

// ---------- 1. A forgotten word and the task that goes on ----------
const isBench=c=>/bench/.test(c.text||c.task||'')
async function forgotten(word,twice){
  const b=mindBridge(),cooked=()=>k.m.practice.some(r=>r.op==='cook'&&r.ok)
  const k=kit({mind:b.mind,brain:(kind,c)=>{
    if(kind==='cook')return {put:['carrot','water'],seconds:36,dish:'carrot velvet',then:'take it along'}
    if(kind==='hear'){
      const w=/forget everything about (\w+)/.exec(c.text)?.[1]
      return w?{kind:'chat',reply:'Forgotten.',forget:w}:{kind:'order',steps:isBench(c)?[{do:'go',to:'bench'}]:[{do:'start',activity:'cook'}],finished:false}
    }
    if(kind==='act')return isBench(c)||cooked()?{steps:[],then:'finished'}:{steps:[{do:'start',activity:'cook'}],then:'keep going'}
  }})
  try{
    k.life.hear('Leo','Room','Leo, cook something nice.','Leo');await k.run(stirring(8),'stirring')
    k.life.hear('Leo','Room','Leo, go to the bench.','Leo');await k.run(()=>k.m.tasks.some(r=>r.ctx),'put aside');await k.stored()
    assert.match(JSON.stringify((await b.peek(k.m.residentId)).tasks),/velvet/,'the checkpoint names the dish')
    k.life.hear('Leo','Room','Leo, forget everything about '+word+'.','Leo');await k.run(()=>k.m.forgetRevision,'told to forget')
    const from=k.seen.length
    if(twice){
      await k.run(stirring(15),'stirring again')
      k.life.hear('Leo','Room','Leo, go to the bench again.','Leo')
      await k.run(()=>k.m.tasks.some(r=>r.ctx&&r.status==='paused'),'put aside again');await k.stored()
    }
    const rows=b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='task')
    await k.run(cooked,'the dish');await k.run(()=>k.m.tasks.every(r=>r.status==='done'),'all done')
    const resumed=k.seen.slice(from).filter(q=>q.c.recall).map(q=>q.c.recall)
    return {rows,recall:JSON.stringify(resumed.map(r=>[r.resume,r.tasks])),resumed}
  }finally{await b.close()}
}
test('a word forgotten while the task waits does not come back when it goes on',{timeout:60000},async()=>{
  assert.doesNotMatch((await forgotten('velvet')).recall,/velvet/)
  const other=await forgotten('lighthouse')
  assert.match(other.recall,/velvet/,'another word leaves the summary')
})
test('the next checkpoint of that task is written without the forgotten words',{timeout:60000},async()=>{
  const {rows,recall}=await forgotten('velvet',true),last=rows.filter(r=>r.status==='suspended').at(-1)
  assert.ok(rows.filter(r=>r.status==='suspended'&&r.id===last.id).length>1)
  assert.doesNotMatch(JSON.stringify(last),/velvet/);assert.match(last.summary,/cook/)
  assert.doesNotMatch(recall,/velvet/)
})
test('what the same task does after the forgetting is written down again',{timeout:60000},async()=>{
  const b=mindBridge(),order='Leo, tidy up.'
  const k=kit({mind:b.mind,brain:(kind,c)=>{
    if(kind==='hear'){const w=/forget everything about (\w+)/.exec(c.text)?.[1]
      return w?{kind:'chat',reply:'Forgotten.',forget:w}:{kind:'order',steps:isBench(c)?[{do:'go',to:'bench'}]:[{do:'take',what:'cube'},{do:'drop'}],finished:false}}
    if(kind==='act')return isBench(c)?{steps:[],then:'finished'}:k.again?{steps:[{do:'take',what:'cube'},{do:'drop'},{do:'wait',seconds:40}],then:'keep going'}:{steps:[{do:'wait',seconds:40}],then:'keep going'}
  }})
  const drops=()=>k.m.practice.filter(r=>r.op==='drop'&&r.ok).length,last=()=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='task'&&r.status==='suspended').at(-1)
  try{
    k.life.hear('Leo','Room',order,'Leo');await k.run(()=>drops()===1,'the first drop');await k.run(()=>k.seen.some(q=>q.kind==='act'),'the next turn')
    k.life.hear('Leo','Room','Leo, go to the bench.','Leo');await k.run(()=>k.m.tasks.some(r=>r.ctx),'put aside');await k.stored()
    assert.match(last().summary,/cube/)
    k.life.hear('Leo','Room','Leo, forget everything about cube.','Leo');await k.run(()=>k.m.forgetRevision,'told to forget')
    k.again=true;await k.run(()=>drops()===2,'the second drop');await k.run(s=>!s.people.Leo.action,'a pause',40).catch(()=>{})
    k.life.hear('Leo','Room','Leo, go to the bench again.','Leo');await k.run(()=>k.m.tasks.some(r=>r.ctx&&r.status==='paused'),'put aside again');await k.stored()
    assert.match(last().summary,/cube/)
  }finally{await b.close()}
})
test('a sequence an older save took up without its order and result is matched by the words of its task',()=>{
  const m=word=>{const q={tasks:[{id:'j1',text:'cook a velvet dinner.',status:'active',reuse:{machine:'body',steps:[{do:'start',activity:'cook'},{put:['potato','water'],seconds:36,then:'eat it'}],planned:1,after:0}}]};forgetReuse(q,word,5);return q.tasks[0].reuse}
  assert.equal(m('velvet'),undefined);assert.equal(m('potato'),undefined);assert.equal(m('velvet potato'),undefined)
  assert.ok(m('lighthouse'));assert.ok(m('velvet lighthouse'))
})

// ---------- 2. Another dish while a pot waits ----------
async function second(idea,{begun=true}={}){
  let acts=0,cooks=0
  const k=kit({brain:(kind,c)=>{
    if(kind==='cook'&&++cooks>1)return {put:['carrot','water'],seconds:36,dish:'carrots',then:'take it along'}
    if(kind==='act'&&/soup/.test(c.task)&&++acts===1)return {steps:[{do:'wait',seconds:2},{do:'start',activity:'cook',...(idea?{idea}:{})}],then:'finished'}
  }})
  k.life.order('Leo',{text:'Cook soup.',steps:[{do:'start',activity:'cook'}],fin:true})
  await k.run(begun?stirring(10):s=>s.people.Leo.action?.op==='cook'&&s.people.Leo.action.began==null,'at the stove')
  k.life.order('Leo',turnA)
  k.s.pot={parts:['corn'],by:'Nia',at:0,seconds:99,state:'raw'};await k.run(()=>acts===1,'the refusal');k.s.pot=null
  await k.run(()=>k.food().length,'a dish');const made=k.m.practice.filter(r=>r.op==='cook'&&r.ok)
  await k.run(()=>!k.m.doing,'the end')
  const row=k.row('Cook soup.')
  return {k,cooks,made,row,log:row.result,food:k.food(),pantry:[k.s.pantry.potato,k.s.pantry.carrot]}
}
test('a new dish in the same task replaces the waiting one, and the result says what became of it',async()=>{
  const r=await second('carrots')
  assert.deepEqual([r.food,r.cooks,r.pantry],[['carrot water'],2,[2,2]])
  assert.match(r.log,/potato soup.*lost/);assert.doesNotMatch(JSON.stringify(r.k.m.tasks),/"pot":\{/)
})
test('a dish that was only planned costs nothing when another one replaces it',async()=>{
  const r=await second('carrots',{begun:false})
  assert.deepEqual([r.food,r.cooks,r.pantry],[['carrot water'],2,[3,2]])
  assert.doesNotMatch(r.log,/lost/)
})
for(const idea of ['','the potato soup again','soup','finish the waiting meal'])test('“'+idea+'” goes on with the waiting pot',async()=>{
  const r=await second(idea)
  assert.deepEqual([r.food,r.cooks,r.pantry],[['potato water'],1,[2,3]]);assert.doesNotMatch(r.log,/lost/)
})
test('the new dish is itself put aside and goes on, without the old food in it',async()=>{
  let acts=0,cooks=0
  const k=kit({brain:(kind,c)=>{
    if(kind==='cook'&&++cooks>1)return {put:['carrot','water'],seconds:36,dish:'orange dream',then:'take it along'}
    if(kind==='act'&&/soup/.test(c.task)&&++acts===1)return {steps:[{do:'wait',seconds:2},{do:'start',activity:'cook',idea:'pancakes'}],then:'finished'}
  }})
  k.life.order('Leo',{text:'Cook soup.',steps:[{do:'start',activity:'cook'}],fin:true});await k.run(stirring(10),'stirring');k.life.order('Leo',turnA)
  k.s.pot={parts:['corn'],by:'Nia',at:0,seconds:99,state:'raw'};await k.run(()=>acts===1,'the refusal');k.s.pot=null
  await k.run(s=>cooks===2&&stirring(12)(s),'stirring the new one');k.life.order('Leo',{...turnA,text:'Turn again.'})
  await k.run(()=>k.food().length,'a dish')
  assert.deepEqual([k.food(),cooks,k.s.pantry.potato,k.s.pantry.carrot],[['carrot water'],2,2,2])
})

// ---------- 3. The next step of a task with a cook on top ----------
test('the next step of a task put aside from inside its cooking is no open intention of the order in between',async()=>{
  const k=kit({brain:(kind,c)=>{
    if(kind==='act'&&/soup/.test(c.task))return k.m.practice.some(r=>r.op==='cook')?{steps:[],then:'finished'}:{steps:[{do:'start',activity:'cook'}],then:'keep going',nextStep:'carry the soup to Nia'}
  }})
  k.life.order('Leo',{text:'Cook soup.',steps:[{do:'turn',degrees:20}],fin:false});await k.run(stirring(5),'stirring')
  k.life.order('Leo',{text:'Go to the bench.',steps:[{do:'go',to:'bench'}],fin:false})
  await k.run(()=>k.row('Cook soup.').status==='done','the soup')
  const acts=k.seen.filter(q=>q.kind==='act'),away=acts.filter(q=>/bench/.test(q.c.task))
  assert.ok(away.length);for(const q of away)assert.equal(q.c.nextStep,'')
  assert.equal(acts.filter(q=>/soup/.test(q.c.task)).at(-1).c.nextStep,'carry the soup to Nia','his own task still knows it')
})
