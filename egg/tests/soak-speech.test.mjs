// What the three-hour run showed about speech: an internal notice spoken aloud, and
// a line cut off by the next one. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

function rig(answers={}){
  let q=3*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),spoken=[],calls=[];s.rng=3;s.people.You.away=false
  s.settings={auto:false}
  for(const m of Object.values(s.minds))m.initiative=false
  const brain=async(kind,c)=>{
    calls.push([kind,c]);const a=answers[kind]
    if(a)return typeof a==='function'?a(c,calls.filter(r=>r[0]===kind&&r[1].name===c.name).length):a
    if(kind==='act')return {think:'done',steps:[],then:'finished'}
    if(kind==='memo')return {keep:''}
    throw Error('no answer for '+kind)
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak:r=>spoken.push(r),random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;if(each?.())return t}return seconds}
  const lines=who=>s.chat.filter(c=>c.from===who&&c.channel==='Room')
  return {s,life,run,spoken,calls,lines}
}
const order=(steps,more={})=>({kind:'order',reply:'',task:'do it',when:'now',steps,finished:false,remember:'',...more})
const UNCLEAR='That answer was unclear. Nothing was done.'

test('an unreadable answer is never a spoken line',async()=>{
  // The server names it as a problem (resident.py), and the turn ends without words.
  const unclear={mode:'pass',problem:UNCLEAR}
  const heard=rig({hear:unclear})
  heard.life.hear('Leo','Room','wave at me','Leo');await heard.run(4)
  const busy=rig({hear:order([{do:'jump',times:1}]),act:(c,i)=>i===1?unclear:{think:'done',steps:[],then:'finished'}})
  busy.life.hear('Leo','Room','hop once','Leo');await busy.run(40)
  assert.ok(busy.calls.some(c=>c[0]==='act'))
  for(const {s,spoken,lines} of [heard,busy]){
    assert.ok(!lines('Leo').some(c=>/unclear/i.test(c.text)));assert.ok(!spoken.some(r=>/unclear/i.test(r.text||'')))
  }
})
test('a spoken step lasts as long as the line, so the next line does not cut it off',async()=>{
  const long='First I walked through the whole house and looked at every single thing in it, the piano, the boards, both desks and the table.'
  const {s,life,run,calls,lines}=rig({hear:order([{do:'say',text:long},{do:'say',text:'Then I sat down and wrote all of it into the notebook.'},{do:'jump',times:1}])})
  life.hear('Leo','Room','tell me about your day','Leo')
  const at=[];let overlap=0,asked=null
  await run(60,()=>{
    const mine=lines('Leo');while(at.length<mine.length)at.push(s.time)
    overlap=Math.max(overlap,(s.lines2||[]).filter(r=>r.who==='Leo').length)
    if(asked===null&&calls.some(c=>c[0]==='act'))asked=s.time
    return s.minds.Leo.tasks[0]&&s.minds.Leo.tasks[0].status!=='active'
  })
  assert.equal(at.length,2)
  // 0.9 s plus 62 ms a letter: the first line needs about nine seconds. It used to get 0.9 s.
  assert.ok(at[1]-at[0]>.9+long.length*.062-.5,'second line after '+(at[1]-at[0]).toFixed(1)+' s')
  assert.ok(overlap<=1,'never more than one own line waiting')
})
test('the words the host puts in a mouth are always said, also twice',async()=>{
  const {life,run,lines}=rig()
  life.tell('Leo','Welcome to the stream, everybody.');await run(1);life.tell('Leo','Welcome to the stream, everybody.');await run(1)
  assert.equal(lines('Leo').length,2)
})
test('the same answer to two messages from the host is given both times',async()=>{
  const {life,run,lines}=rig({hear:{kind:'talk',reply:'I am here, at my desk, and all is well.',steps:[],finished:true}})
  life.hear('Leo','Room','where are you','Leo');await run(6);life.hear('Leo','Room','where are you now','Leo');await run(6)
  assert.equal(lines('Leo').length,2)
})
test('what the host dictates or plans to hear several times is said several times',async()=>{
  const line='Good morning, dear garden friends.'
  // Three steps of one plan.
  const plan=rig({hear:()=>order([1,2,3].map(()=>({do:'say',text:line})))})
  plan.life.hear('Leo','Room','greet the garden three times','Leo');await plan.run(40)
  assert.equal(plan.lines('Leo').length,3)
  // One step an answer, with the words of the host.
  const each=rig({hear:()=>order([{do:'say',text:line}]),act:(c,i)=>i<3?{steps:[{do:'say',text:line}],then:'keep going'}:{think:'done',steps:[],then:'finished'}})
  each.life.hear('Leo','Room','say good morning, dear garden friends, three times','Leo');await each.run(60)
  assert.equal(each.lines('Leo').length,3)
})
test('a new order hears its line also when an earlier order had the same',async()=>{
  const line='The tree crown stands above the roof now.'
  const {life,run,lines}=rig({hear:()=>order([{do:'say',text:line}])})
  life.hear('Leo','Room','tell me about the tree','Leo');await run(12);life.hear('Leo','Room','and what about the crown','Leo');await run(12)
  assert.equal(lines('Leo').length,2)
})
