import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,housing,tick} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {createLife} from '../web/life.js'
import {checkMarks} from '../web/checkMarks.js'
import {computerReceipt,printStatus,refused} from '../web/workFeedback.js'
import {inspectWork} from './lab/mind_proof.mjs'

function runWorld(s,answer){
  const calls=[]
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,c]);return answer(k,c)},ready:()=>true,
    model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  async function until(test,limit=500){
    for(let i=0;i<limit&&!test();i++){tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
    assert.ok(test(),String(s.minds.Leo.error||'world deadline'))
  }
  return {life,calls,until}
}
function fresh(){
  const s=createWorld()
  s.settings={auto:false,manner:'order',voice:false}
  s.people.You.away=true
  return s
}
test('a words-only Order gets one receipt in its channel and still permits silence',async()=>{
  for(const channel of ['Room','Leo']){
    const s=fresh(),m=s.minds.Leo
    const r=runWorld(s,(_,c)=>({kind:'talk',reply:c.wordsOnly?'':"I'll check the bridge."}))
    r.life.hear('Leo',channel,'Check my bridge.','Leo')
    await r.until(()=>r.calls.length===2&&!r.life.thinking('Leo'))
    assert.equal(r.calls[1][1].wordsOnly,"I'll check the bridge.")
    assert.equal(r.calls[1][1].channel,channel)
    assert.equal(m.pending.length,0);assert.equal(m.tasks.length,0)
    assert.ok(!m.doing)
  }
})
test('a self-chosen pause, plan, lesson and explicit resumption survive a new day and JSON reload',async()=>{
  let s=fresh()
  const a=runWorld(s,()=>({mode:'pause',lesson:'Pin A is an input.',nextStep:'Inspect that pin.'}))
  a.life.order('Leo',{text:'Test the connection.',soft:true,from:null,sourceKind:'resident',sourceName:'Leo'})
  await a.until(()=>s.minds.Leo.tasks[0]?.voluntary)
  s=JSON.parse(JSON.stringify(s));s.time+=86400
  assert.equal(s.minds.Leo.book.at(-1).text,'Pin A is an input.')
  const b=runWorld(s,(k,c)=>k==='choose'?{do:c.options.find(x=>x.startsWith('go on with:'))}:{steps:[],then:'cannot',think:'Missing part.'})
  s.settings.auto=s.minds.Leo.initiative=true;s.minds.Nia.initiative=false
  await b.until(()=>b.calls.some(([k])=>k==='act'))
  const c=b.calls.find(([k])=>k==='act')[1]
  assert.equal(c.nextStep,'Inspect that pin.');assert.equal(c.must,false)
  assert.ok(c.book.includes('Pin A is an input.'))
})
test('a rejected mark leaves other marks in order and identifies the offending part',()=>{
  const page={strokes:[{d:'M1 1L3 4',color:'#345'},{d:'circle 149 10 8',part:'ear'},{d:'circle 40 50 3'}]}
  checkMarks(page,'Leo')
  assert.equal(page.strokes.length,2);assert.match(page.skipped[0],/stroke 2 \(ear\).*Outside the sheet/)
  assert.equal(page.strokes[1].d,'circle 40 50 3')
})
test('project recall retrieves relevant notes while keeping private entries out of the public turn',async()=>{
  const s=fresh(),m=s.minds.Leo
  const r=runWorld(s,()=>({steps:[],then:'cannot',think:'No inlet.'}))
  r.life.remember('Leo','Sprinkler inlet needs a valve.')
  r.life.remember('Leo','Sprinkler private message',true)
  for(let i=0;i<6;i++)r.life.remember('Leo','Piano session '+i)
  r.life.order('Leo',{text:'Check the sprinkler.'})
  await r.until(()=>r.calls.length)
  const c=r.calls[0][1]
  assert.ok(c.book.includes('Sprinkler inlet needs a valve.'))
  assert.ok(!JSON.stringify([c.book,c.story]).includes('Sprinkler private message'))
})
test('closing and running are separate from attachment, measured destination and correct output',()=>{
  const inspect=(kind,i,artifact,calls=[])=>inspectWork({kind,i,artifact,calls,keys:[],failures:0,
    s:{gallery:[]},n:'Leo',m:{tasks:[{status:'done'}]},stop:'idle'})
  const message=inspect('phone',2,{messages:[{to:['You'],from:'Leo',text:'photo 1',hasPicture:false}]})
  assert.equal(message.declaredDoneBy,'Leo');assert.equal(message.ran,false)
  const road=inspect('roadtrip',1,{goal:[0,38],driver:'Leo',metres:4,x:0,z:34,speed:0})
  assert.equal(road.ran,true);assert.equal(road.stoppedAtGoal,false)
  const p=inspect('program',1,{monitor:{by:'Leo',out:'12'},programs:[]},[{reply:{do:'run'}}])
  assert.equal(p.ran,true);assert.equal(p.exactOutput,false)
  const noWork=inspect('own',0,{library:[]})
  assert.equal(noWork.by,null);assert.equal(noWork.ran,false)
})
test('errors retain causes and count attempts once, even after rereading',()=>{
  const a={turn:2,log:['No mesh.'],computerError:'No mesh.',lastCommand:'model build'}
  computerReceipt(a);computerReceipt(a);assert.equal(a.refusals,1)
  a.turn++;a.log.push('No mesh.');computerReceipt(a)
  assert.match(a.log.at(-1),/No mesh.*tried 2 times.*box\(3,2,1\)/)
  assert.doesNotMatch(refused(a,'phone','No battery.'),/tried 3/)
})
test('a queued print has measured progress and stays distinct from a placed object',()=>{
  const item={shape:'custom',by:'Leo',ref:'a1',id:'f1',x:30,z:30}
  const s={prints:[{by:'Leo',id:3,list:[{f:item}],layers:160,seconds:62,elapsed:31,x:30,z:30}],forms:[]}
  assert.equal(printStatus(s,'Nia'),undefined)
  assert.equal(printStatus(s,'Leo').queued[0].layersDone,80)
  assert.deepEqual(printStatus(s,'Leo').placed,[])
  s.prints=[];s.forms.push(item)
  assert.equal(printStatus(s,'Leo').placed[0].id,'f1')
  assert.deepEqual(printStatus(s,'Leo').queued,[])
})
test('twenty residents are offered a choice, distant ones read less and may all decline',async()=>{
  const s=fresh()
  for(let i=2;i<20;i++)addResident(s,'Peer'+i,{},housing(s))
  s.settings.auto=true
  Object.assign(s.people.Peer19,{x:45,z:-29})
  for(const m of Object.values(s.minds)){
    m.initiative=true;m.book=Array.from({length:8},(_,i)=>({text:'A separate note '+i,at:0}))
  }
  const r=runWorld(s,()=>({mode:'pass'}))
  await r.until(()=>new Set(r.calls.filter(([k])=>k==='choose').map(([,c])=>c.name)).size===20,60)
  const far=r.calls.find(([,c])=>c.name==='Peer19')[1]
  assert.equal(far.distant,true);assert.equal(far.book.length,1)
  assert.ok(r.calls.find(([,c])=>c.name==='Leo')[1].book.length>1)
  assert.ok(Object.values(s.minds).every(m=>!m.doing&&!m.tasks.length))
})

