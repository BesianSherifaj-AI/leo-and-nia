// The host greets a resident at work. The work keeps its requested manual, its advice and its checkpoint.
// The engine is real; the answers and the task memory are scripted, no model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

const pause=()=>new Promise(r=>setImmediate(r)),wait=seconds=>({do:'wait',seconds})
const hang=Symbol('thinks until somebody interrupts')
const advise=s=>s.minds.Leo.observer={version:2,told:{},...s.minds.Leo.observer,advice:{key:'k',cause:'x',text:'Take was refused',turns:2}}
function rig({acts,hear,manner='order',world}){
  const s=world||createWorld()
  if(!world)s.settings={...s.settings,auto:false,manner,voice:false}
  const seen=[],open=[]
  const mind=async(op,d)=>op==='recall'?{tasks:[],skills:[],social:[],...(d.task?{resume:{title:'the work',summary:'Confirmed: Queued #1'}}:{})}:{stored:d.rows?.length||0}
  const life=createLife(s,{mind,brain:async(kind,c)=>{
    if(c.name!=='Leo')return {mode:'pass'}
    const q={kind,c:structuredClone(c)};seen.push(q)
    if(kind==='hear')return hear?.(c)||(/how are you/.test(c.text)?{kind:'talk',reply:'Fine, thank you.',finished:true}:{kind:'order',steps:[wait(1)],finished:false})
    if(kind!=='act')return {mode:'pass'}
    const answer=acts(seen.filter(t=>t.kind==='act').length,c,s)
    return answer===hang?new Promise(done=>open.push(done)):answer
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const act=()=>seen.filter(q=>q.kind==='act'),heard=()=>seen.filter(q=>q.kind==='hear')
  const until=async(done,what)=>{for(let i=0;i<4000&&!done();i++){tick(s,.05);life.step(.05);await pause()}assert.ok(done(),what)}
  return {s,life,seen,open,act,heard,until,say:text=>life.hear('Leo','Room','Leo, '+text,'Leo'),
    greet:()=>life.hear('Leo','Room','Leo, how are you today?','Leo')}
}
const going={steps:[wait(1)],then:'keep going'}

test('a greeting does not take the requested manual from the work',async()=>{
  const r=rig({acts:i=>i===1?{mode:'help',text:'printer'}:i===2?hang:going})
  r.say('print four oak planks.')
  await r.until(()=>r.open.length,'the turn with the manual is thought about');r.greet()
  await r.until(()=>r.act().length>=4,'the work goes on')
  assert.deepEqual(r.act().slice(0,4).map(q=>q.c.help),[undefined,'printer','printer',undefined])
  assert.deepEqual(r.heard().length,2)
  assert.equal(r.heard()[1].c.help,undefined)
  assert.deepEqual(r.seen.slice(0,6).map(q=>q.kind),['hear','act','act','hear','act','act'],'no extra turn')
})

test('a cut draft is still there after a greeting, and a word to forget takes it away',async()=>{
  for(const forget of [false,true]){
    const r=rig({acts:i=>i===1?{mode:'think',text:'go on',unfinished:{steps:'the secret recipe'}}:i===2?hang:going,
      hear:c=>forget&&/how are you/.test(c.text)?{kind:'talk',reply:'Forgotten.',forget:'recipe',finished:true}:null})
    r.say('write the recipe down.')
    await r.until(()=>r.open.length,'the turn with the draft is thought about')
    assert.ok(r.act()[1].c.unfinished)
    r.greet();await r.until(()=>r.act().length>=3,'the work goes on')
    assert.deepEqual(r.act()[2].c.unfinished,forget?undefined:{steps:'the secret recipe'})
  }
})

test('an answered turn leaves no manual behind for a later interruption',async()=>{
  const r=rig({acts:i=>i===1?{mode:'help',text:'printer'}:i===3?hang:going})
  r.say('print four oak planks.')
  await r.until(()=>r.open.length,'a turn without the manual is thought about');r.greet()
  await r.until(()=>r.act().length>=4,'the work goes on')
  assert.deepEqual(r.act().map(q=>q.c.help).slice(0,4),[undefined,'printer',undefined,undefined])
})

test('a greeting does not use up the advice of the work',async()=>{
  const r=rig({acts:(i,c,s)=>{if(i===1)advise(s);return i===2?hang:going}})
  r.say('print four oak planks.')
  await r.until(()=>r.open.length,'the turn with the advice is thought about')
  assert.ok(r.act()[1].c.advice)
  r.greet();await r.until(()=>r.act().length>=3,'the work goes on')
  assert.equal(r.heard()[1].c.advice,undefined)
  assert.equal(r.heard()[1].c.atWork,true)
  assert.ok(r.act()[2].c.advice)
})

test('without work a talk turn still gets the advice',async()=>{
  const r=rig({acts:()=>going});advise(r.s);r.greet()
  await r.until(()=>r.heard().length,'he is heard')
  assert.ok(r.heard()[0].c.advice);assert.equal(r.heard()[0].c.atWork,undefined)
})

test('the checkpoint counts answered turns, not interrupted ones',async()=>{
  let back=0
  const r=rig({acts:(i,c)=>{
    if(/bench/.test(c.task||''))return {steps:[],then:'finished'}
    return c.recall?.resume&&++back<=2?hang:going
  }})
  r.say('print four oak planks.');await r.until(()=>r.act().length>=2,'the first work is under way')
  r.say('go to the bench.')
  for(const turn of [1,2]){await r.until(()=>r.open.length===turn,'back at the work, thought '+turn);r.greet()}
  const from=r.act().length
  await r.until(()=>r.act().length>=from+4,'the work goes on')
  assert.deepEqual(r.act().slice(from,from+4).map(q=>!!q.c.recall?.resume),[true,true,false,false])
})

test('a save between the greeting and the next turn keeps the manual and nothing new',async()=>{
  const r=rig({acts:i=>i===1?{mode:'help',text:'printer'}:hang})
  r.say('print four oak planks.')
  await r.until(()=>r.open.length,'the turn with the manual is thought about');r.greet()
  const saved=JSON.stringify(r.s);assert.doesNotMatch(saved,/openThread|atWork/)
  const again=rig({world:JSON.parse(saved),acts:()=>going})
  await again.until(()=>again.act().length,'the loaded work goes on')
  assert.equal(again.s.minds.Leo.tasks[0].status,'active');assert.equal(again.act()[0].c.help,'printer')
})
