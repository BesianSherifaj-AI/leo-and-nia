// What the three-hour run showed about speech: an internal notice spoken aloud, and one resident
// pouring out the same lines again and again. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {alike,createEcho,dictated} from '../web/echo.js'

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
const WALL='I kept hitting the same wall. Every time I put a bridge tone between the echoes, the guard fired on the first tone after the spacer.'

test('lines from the run: the same and nearly the same are recognised, different ones are not',()=>{
  assert.equal(alike(WALL,WALL),'same')
  assert.equal(alike('Morning. I spent most of the night on the tone guard.','morning — I spent most of the night on the tone guard!'),'same')
  assert.equal(alike('What about the house? Did you get the tree crown sorted?','You were on the house. Did you get the tree crown sorted?'),'near')
  assert.equal(alike('Record button. Red dot, right there. Clicking it now.','Record button. Right there. Clicking it now.'),'near')
  assert.equal(alike(WALL,'Roof slabs meet at the ridge, the tree crown is higher and the door has an arch now.'),'')
  assert.equal(alike('You were on the house. I was on the guard.','I was on the house. You were on the guard, and it never fired.'),'')
  // Short lines are a game or an answer. Only the very same words count, and only for a moment.
  assert.equal(alike('Rock.','Paper.'),'');assert.equal(alike('Yes, now.','Yes, later.'),'');assert.equal(alike('Rock.','rock'),'same')
  assert.equal(alike('',''),'');assert.equal(alike('…','…'),'')
})
test('a line is held back only for a short while and only for its own speaker',()=>{
  const echo=createEcho({seconds:30,brief:3})
  assert.equal(echo.again('Leo',WALL,100,9),null)
  assert.equal(echo.again('Leo',WALL,108,9),WALL)
  assert.equal(echo.again('Nia',WALL,108,9),null,'another speaker may say the same')
  assert.equal(echo.again('Leo',WALL.replace('the guard fired','that guard fired'),120,9),WALL)
  assert.equal(echo.again('Leo','Did you get the tree crown sorted, or is it still too low?',121,4),null)
  assert.equal(echo.again('Leo',WALL,140,9),null,'after its window the line may come again')
  assert.equal(echo.again('Leo','Rock.',200,1),null)
  assert.equal(echo.again('Leo','Paper.',201,1),null)
  assert.equal(echo.again('Leo','Rock.',202,1),'Rock.')
  assert.equal(echo.again('Leo','Rock.',206,1),null,'a short line may come again after three seconds')
  echo.forget('Leo');assert.equal(echo.again('Leo','Paper.',207,1),null)
})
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
test('work that keeps producing the same lines says each of them once',async()=>{
  // Each answer is a fresh object, as from a model. The work takes its steps off the list one by one.
  const batch=()=>({steps:[{do:'say',text:'Morning. I spent most of the night on the tone guard. You were on the house.'},{do:'say',text:WALL},
    {do:'say',text:'What about the house? Did you get the tree crown sorted?'}],then:'keep going'})
  const {s,life,run,calls,lines}=rig({hear:()=>order(batch().steps),act:(c,i)=>i<4?batch():{think:'done',steps:[],then:'finished'}})
  life.hear('Leo','Room','talk about what you did today','Leo')
  await run(90,()=>calls.filter(c=>c[0]==='act').length>=2&&s.minds.Leo.tasks[0]?.status!=='active')
  const said=lines('Leo').map(c=>c.text)
  assert.equal(said.length,3,said.join(' | '));assert.equal(new Set(said).size,3)
  assert.ok(calls.filter(c=>c[0]==='act').length>=2,'the model was asked again and repeated itself')
  assert.ok(s.minds.Leo.story.some(row=>/nearly the same a moment ago/.test(row)),'the resident hears that a line was left out')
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
  assert.equal(dictated('Please say “Good morning, dear garden friends” twice.','Good morning dear garden friends!'),true)
  assert.equal(dictated('talk about your day','Good morning'),false);assert.equal(dictated('say hello','hell'),false)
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
test('the same question to two people is asked twice, to one person once',()=>{
  const echo=createEcho(),q='Would you like to dance with me?'
  assert.equal(echo.again('Leo',q,1,2,{to:'Nia'}),null);assert.equal(echo.again('Leo',q,2,2,{to:'Mia'}),null)
  assert.equal(echo.again('Leo',q,3,2,{to:'Nia'}),q)
})
