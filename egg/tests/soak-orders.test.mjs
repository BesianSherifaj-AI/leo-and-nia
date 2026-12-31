// Orders that stayed open in the three-hour run. Each test replays what the residents answered then.
// No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

function rig(answers={}){
  let q=3*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),calls=[];s.rng=3;s.people.You.away=false
  s.settings={auto:false}
  for(const m of Object.values(s.minds))m.initiative=false
  const brain=async(kind,c)=>{
    calls.push([kind,c]);const a=answers[kind]
    if(a)return typeof a==='function'?a(c,calls.filter(r=>r[0]===kind&&r[1].name===c.name).length):a
    if(kind==='act')return {think:'done',steps:[],then:'finished'}
    if(kind==='memo')return {keep:''}
    throw Error('no answer for '+kind)
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak(){},random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;if(each?.())return t}return seconds}
  const row=(who,i=0)=>s.minds[who].tasks.filter(r=>r.from==='You')[i]
  return {s,life,run,calls,row}
}
const order=(steps,more={})=>({kind:'order',reply:'',task:'do it',when:'now',steps,finished:false,remember:'',...more})
const pass={mode:'pass',text:'',seconds:0,say:''}
const unclear={mode:'pass',problem:'That answer was unclear. Nothing was done.'}
const draw={do:'start',activity:'draw',idea:'a house with a tree',together:'alone'}
const acts=calls=>calls.filter(c=>c[0]==='act').map(c=>c[1].done.join('\n'))

test('no decision inside a started activity ends that activity, and the order is closed by its owner',async()=>{
  // Minute 36: the drawing was made, then one open turn in the gallery left the whole order as “Stopped for now”.
  const {s,life,run,calls,row}=rig({hear:()=>order([{...draw}]),stroke:pass,act:{think:'It is over.',steps:[],then:'finished'}})
  life.hear('Leo','Room','draw a house with a tree','Leo')
  const seen=new Set()
  await run(90,()=>{const r=row('Leo');if(r)seen.add(r.status+'|'+(r.result||''));return r&&!['active','waiting'].includes(r.status)})
  // Nothing was drawn, and the list says so. It does not say that the order was stopped.
  assert.equal(row('Leo').status+'|'+row('Leo').result,'failed|Leo did not draw anything.',JSON.stringify([...seen]))
  assert.ok(![...seen].some(t=>/Stopped for now/.test(t)),[...seen].join())
  assert.match(acts(calls).at(-1),/drawing “a house with a tree” ended without a result: you gave no decision for it/)
  assert.ok(s.minds.Leo.story.some(t=>/is still open/.test(t)))
  // An order that never asked for a drawing is closed by the word of its owner.
  const free=rig({hear:()=>order([{do:'jump',times:1},{...draw}]),stroke:pass,act:{think:'It is over.',steps:[],then:'finished'}})
  free.life.hear('Leo','Room','have a nice time','Leo')
  await free.run(90,()=>free.row('Leo')&&free.row('Leo').status!=='active')
  assert.equal(free.row('Leo').status,'done')
})
test('the order is put aside only when its own question gets no decision',async()=>{
  const {life,run,row}=rig({hear:()=>order([{do:'jump',times:1}]),act:pass})
  life.hear('Leo','Room','hop once','Leo')
  await run(40,()=>row('Leo')&&row('Leo').status!=='active')
  assert.equal(row('Leo').status,'paused');assert.equal(row('Leo').result,'Stopped for now');assert.equal(row('Leo').manual,true)
})
test('an answer that could not be read is not recorded as the resident stopping',async()=>{
  // Minute 130: two unreadable answers during the dance closed the order as “Stopped for now”.
  const nested=rig({hear:()=>order([{...draw}]),stroke:unclear,act:{think:'',steps:[],then:'cannot'}})
  nested.life.hear('Leo','Room','draw a house with a tree','Leo')
  const seen=new Set()
  await nested.run(90,()=>{const r=nested.row('Leo');if(r)seen.add(r.status+'|'+(r.result||''));return r&&!['active','waiting'].includes(r.status)})
  assert.match(acts(nested.calls).at(-1),/ended without a result: the decision failed \(That answer was unclear\. Nothing was done\)/)
  assert.ok(![...seen].some(t=>/Stopped for now/.test(t)),[...seen].join())
  assert.equal(nested.row('Leo').status,'failed','the owner said it cannot be done: '+[...seen].join())

  const top=rig({hear:()=>order([{do:'jump',times:1}]),act:unclear})
  top.life.hear('Leo','Room','hop once','Leo')
  await top.run(40,()=>top.row('Leo')&&top.row('Leo').status!=='active')
  assert.equal(top.row('Leo').status,'paused')
  assert.equal(top.row('Leo').result,'Decision failed: '+unclear.problem)
})
test('open turns do not start the same activity for ever',async()=>{
  const {run,life,row,calls}=rig({hear:()=>order([{...draw}]),stroke:pass,act:()=>({think:'Again.',steps:[{...draw}],then:'keep going'})})
  life.hear('Leo','Room','draw a house with a tree','Leo')
  await run(200,()=>row('Leo')&&row('Leo').status!=='active')
  assert.equal(row('Leo').status,'paused');assert.equal(row('Leo').result,'Stopped for now')
  assert.equal(calls.filter(c=>c[0]==='stroke').length,3)
})
const openRest={do:'start',activity:'rest',minutes:0,posture:'stand'}
const rested=(c,i)=>c.done?.some(t=>/This rest had no end/.test(t))?{think:'Rested.',steps:[],then:'finished'}:{steps:[],then:'keep going'}
test('a rest without an end does not keep an order in work for ever',async()=>{
  // Minute 115: both chose “rest, 0 minutes” as a step. Their orders were still “active” an hour later.
  const {s,life,run,row,calls}=rig({hear:()=>order([{do:'say',text:'Today I built a house.'},{...openRest}]),act:rested})
  life.hear('Nia','Room','talk about what you did today','Nia')
  await run(600)
  assert.equal(s.minds.Nia.doing?.kind,'rest','the rest goes on while nothing else is asked for');assert.equal(row('Nia').status,'active')
  await run(1300,()=>row('Nia').status!=='active')
  assert.equal(row('Nia').status,'done');assert.match(acts(calls).at(-1),/awake for half an hour\. This rest had no end, so you are asked again/)
})
test('whoever was told to rest until called may rest on after half an hour',async()=>{
  const {s,life,run,row,calls}=rig({hear:()=>order([{...openRest}]),act:()=>({think:'He has not called.',steps:[{...openRest}],then:'keep going'})})
  life.hear('Nia','Room','do nothing until I call you','Nia');await run(2400)
  assert.equal(row('Nia').status,'active');assert.equal(s.minds.Nia.doing?.kind,'rest');assert.equal(calls.filter(c=>c[0]==='act').length,1)
})
test('a newer order ends an open rest at once, an older one that was interrupted comes back later',async()=>{
  // Minute 100: the blocks order was interrupted by the next one and never came back.
  const answers=[order([{do:'follow',who:'You',seconds:0}],{task:'follow me'}),order([{...openRest}],{task:'talk'}),order([{do:'jump',times:1}],{task:'hop',when:'after'})]
  const {s,life,run}=rig({hear:()=>answers.shift(),act:rested})
  const task=text=>s.minds.Nia.tasks.find(r=>r.text===text)
  life.hear('Nia','Room','follow me','Nia');await run(4)
  assert.equal(task('follow me').status,'active')
  life.hear('Nia','Room','talk about your day','Nia');await run(60)
  assert.equal(task('talk').status,'active','his last word is not cut short by an older order');assert.equal(s.minds.Nia.doing?.kind,'rest')
  await run(300,()=>task('talk')?.status==='done');await run(3)
  assert.equal(task('talk').status,'done');assert.equal(task('follow me').status,'active','the earlier order goes on')

  const next=[order([{...openRest}],{task:'talk'}),order([{do:'jump',times:1}],{task:'hop',when:'after'})]
  const r=rig({hear:()=>next.shift(),act:rested}),of=text=>r.s.minds.Nia.tasks.find(q=>q.text===text)
  r.life.hear('Nia','Room','talk about your day','Nia');await r.run(6)
  r.life.hear('Nia','Room','then hop once','Nia');await r.run(12)
  assert.equal(of('talk').status,'done');assert.notEqual(of('hop')?.status,'waiting')
})
test('a rest of some minutes is a step like any other and the order closes after it',async()=>{
  const {life,run,row,calls}=rig({hear:()=>order([{do:'start',activity:'rest',minutes:1,posture:'stand'}]),act:{think:'Rested.',steps:[],then:'finished'}})
  life.hear('Leo','Room','rest for a minute','Leo')
  await run(20);assert.equal(row('Leo').status,'active')
  await run(120,()=>row('Leo').status!=='active')
  assert.equal(row('Leo').status,'done');assert.match(acts(calls).at(-1),/nothing: finished/)
})
