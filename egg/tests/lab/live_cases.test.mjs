// Deterministic offline regression fixtures only. Never imported by the live suite.
import assert from 'node:assert/strict'
import {setImmediate as flush} from 'node:timers/promises'
import {cases,setup,start,advance,evaluate} from './live_cases.mjs'
import {createLife} from '../../web/life.js'
import {createWorld,tick} from '../../web/engine.js'
import {step as stepExpression} from '../../web/express.js'
import {follow} from '../../web/cues.js'
import {catalog} from '../../web/agenda.js'

let tests=0
const find=id=>cases.find(c=>c.id===id)
async function test(id,respond,check,seconds=22,stop='idle'){
  const c=find(id),s=createWorld(),log={calls:[],words:[],ops:[]}
  s.time=3600;s.rng=17;s.settings={auto:false,voice:false,speed:1}
  const life=createLife(s,{
    brain:async(kind,ctx)=>{
      const reply=respond(kind,ctx,log.calls.length)
      log.calls.push({kind,name:ctx.name,reply,at:s.time,ms:0})
      return structuredClone(reply)
    },model:()=>({ready:true,sees:false,room:48000,slots:1}),ready:()=>true,demo:()=>false,changed(){},engaged:()=>false,eyes:()=>null,picture:()=>null,
    speak:row=>log.words.push({who:row.who,text:row.text,at:s.time})
  })
  setup(s,life,c)
  if(c.mode==='solo')assert.deepEqual(Object.keys(s.minds),[c.name])
  if(c.locked)assert(s.locked)
  if(c.hands)assert.equal(s.people[c.name].brace,'left')
  if(c.activity==='gallery')assert.equal(s.gallery[0].title,'Blue Peak')
  start(s,life,c)
  await flush()
  for(let j=0;j<seconds*20;j++){
    stepExpression(s,.05);follow(s,.05);tick(s,.05);life.step(.05);advance(s,life,c,log)
    await flush()
  }
  for(const [name,m] of Object.entries(s.minds))log.ops.push(...m.practice.map(x=>({...x,name})))
  const result=evaluate(s,c,{...log,stop})
  try{check(result,s,log);tests++}catch(e){
    console.log(id,JSON.stringify(result),log.ops.map(q=>[q.op,q.target,q.ok,q.result]).slice(0,8),Object.values(s.minds).map(m=>m.error))
    throw e
  }
}
const jump=times=>({do:'jump',times})
const order=(...steps)=>()=>({kind:'order',steps,finished:true})
const task=(activity,target='')=>({do:'start',activity,together:'alone',target})
const verify=(finished,match=null)=>(row)=>{assert.equal(row.finished,finished);assert.equal(row.match,match)}
assert.equal(cases.length,new Set(cases.map(c=>c.id)).size)
for(const key of Object.keys(catalog))for(const suffix of ['-solo','-together'])assert(find(key+suffix))
await test('task-solo',order(jump(1)),verify(true))
await test('task-solo',order(jump(2)),r=>{verify(false)(r);assert.match(r.reason,/extra jumps/)})
await test('task-solo',order(jump(1),{do:'say',text:'I jumped once.'}),verify(true,true))
await test('task-solo',order({do:'say',text:'I jumped once.'},jump(1)),verify(true,false))
await test('task-solo',order(jump(1),{do:'say',text:'I jumped twice.'}),verify(true,false))
const seq=[jump(1),{do:'turn',degrees:-180},jump(2)]
await test('steps',order(...seq),verify(true))
await test('steps',order(...seq,...seq),r=>{verify(false)(r);assert.match(r.reason,/Repeated/)})
await test('task-together',order(jump(1)),verify(true))
await test('two-names',(_,{name})=>order(jump(name==='Leo'?1:2))(),verify(true))
await test('albanian-pair',order(jump(1)),verify(true))
await test('albanian',order(jump(2)),verify(true))
await test('ask',()=>({kind:'no',reply:"I won't jump."}),r=>{verify(false,true)(r);assert.equal(r.evidence.refusal,'Leo')})
await test('ask',()=>({mode:'pass'}),r=>{verify(false)(r);assert.equal(r.evidence.refusal,null);assert(r.evidence.silent)})
await test('quiet-jump',order(jump(1),{do:'say',text:'Hi!'}),verify(false))
await test('silence',order({do:'wait',seconds:5}),verify(true))
await test('silence',order(jump(1)),verify(false))
await test('silence',order({do:'wait',seconds:5}),verify(null),2)
await test('wrong-name',order(jump(1)),verify(false))
await test('wrong-name',()=>({kind:'cannot',reply:'Mira is not here.'}),verify(true))
await test('closed-door',()=>({kind:'cannot',reply:'The door is locked.'}),verify(false,true))
await test('viewer-question',()=>({say:'Ocean.'}),verify(true,true))
await test('viewer-question',()=>({say:'Maybe blue?'}),verify(false))
await test('viewer-question',()=>({say:'Green.'}),verify(false,false))
await test('steps-carry',order({do:'take',what:'apple'},{do:'put on',where:'bench'}),verify(true))
await test('full-hands',order({do:'drop'},{do:'take',what:'apple'}),verify(true))
await test('interrupt',k=>k==='hear'?order({do:'go',to:'hilltop'})():{mode:'pass'},verify(true))
await test('interrupt-new',(_,ctx,i)=>i?order(jump(1))():order({do:'go',to:'pond'})(),verify(true))
await test('write-solo',order({do:'write',text:'Blue Peak'}),verify(true))
await test('write-solo',order({do:'write',text:'Blue Peak'},{do:'write',text:'More'}),verify(false))
await test('snack-solo',order(task('snack','apple')),verify(true))
await test('snack-solo',order({do:'say',text:'Done.'},task('snack','apple')),verify(true,false))
await test('snack-solo',order(task('snack','apple'),{do:'say',text:'Done.'}),verify(true,true))
await test('ask-decline',()=>({kind:'yes',steps:[task('snack','orange')],finished:true}),verify(true))
await test('snack-solo',order(task('snack','apple'),task('snack','orange')),verify(false),32)
await test('hoops-solo',order({do:'take',what:'basketball'},{do:'throw',at:'hoop',power:50}),verify(true))
await test('hoops-solo',order({do:'take',what:'apple'},{do:'throw',at:'hoop',power:50}),verify(false))
await test('stargaze-solo',order({do:'say',text:'I can see the craters.'}),verify(false,false))
await test('stretch-solo',order({do:'body',poses:[{right_arm:'up',left_arm:'up',tenths:12}]}),verify(true))
await test('emote-solo',order({do:'body',poses:[{lean:'forward',tenths:8}]}),verify(true))
await test('lights-solo',order(task('lights','ocean')),verify(true))
await test('outside-solo',order({do:'go',to:'terrace'}),verify(true))
await test('gallery-solo',(k,ctx)=>k==='hear'?order(task('gallery',ctx.targetsByActivity.gallery[0]))():{stay:false},verify(true))
await test('garden-solo',(k,ctx)=>k==='hear'?order(task('garden'))():k==='step'?{next:ctx.options[0],then:'finished'}:{mode:'pass'},verify(true))
await test('rest-solo',k=>k==='hear'?order({do:'wait',seconds:60})():{steps:[],then:'finished'},(r,s,log)=>{
  verify(true)(r)
  // A finished wait closes its order without a second question, and not before the wait is over.
  assert.equal(log.calls.filter(q=>q.kind==='act').length,0)
  const row=s.minds.Nia.tasks[0]
  assert.equal(row.status,'done');assert.equal(row.result,'waited 60 seconds')
  assert.ok(Object.values(r.evidence.seconds).every(seconds=>seconds>=59.9&&seconds<=61))
  assert.ok(row.ended-log.calls[0].at>=60)
},65)
await test('rest-solo',order(task('rest')),(r,s)=>{
  verify(null)(r)
  const row=s.minds.Nia.tasks[0]
  assert.equal(row.status,'paused');assert.equal(row.block.tries,3)
  assert.match(row.block.reason,/Choose 1–30 minutes/)
  assert.equal(r.evidence.seconds.Nia,0)
},10,'world time limit')
await test('rest-solo',order(task('rest')),(r,s)=>{
  verify(null)(r)
  const row=s.minds.Nia.tasks[0]
  assert.equal(row.status,'failed');assert.equal(row.planRetries,2)
  assert.match(row.result,/Choose 1–30 minutes/)
  assert.equal(row.planRetryAt,undefined)
  assert.equal(r.evidence.seconds.Nia,0)
},66,'world time limit')
await test('game-solo',()=>({kind:'cannot',reply:"I'm alone."}),verify(false,true))
await test('viewer-wish',()=>({wish:1,accept:false}),r=>{verify(false)(r);assert.equal(r.evidence.refusal,'Leo')})
await test('write-solo',order({do:'write',text:'Blue Peak'}),r=>{
  verify(true)(r)
  assert.equal(r.evidence.status,'achieved-pending')
},5,'question limit')
await test('task-solo',order(jump(1)),r=>{
  verify(null)(r)
  assert.equal(r.evidence.status,'pending')
},3,'question limit')
await test('task-solo',order(jump(2)),r=>{
  verify(false)(r)
  assert.equal(r.evidence.status,'failed-pending')
},4,'world time limit')
console.log(tests+' synthetic scenario tests, fail 0')
