// A step that is set for later is not done yet. Leo answered “bring me the apple” with a give
// at a clock time, the order was closed as done at once, and the apple never reached the host.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createTogether} from '../web/together.js'
import {clockStamp} from '../web/clock.js'

function fresh(){
  const s=createWorld()
  s.settings={auto:false,manner:'order',voice:false}
  s.people.You.away=true
  return s
}
function runWorld(s,answer){
  const calls=[]
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,c]);return answer(k,c,calls.filter(q=>q[0]===k).length)},ready:()=>true,
    model:()=>({room:16384,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const step=async()=>{tick(s,.05);life.step(.05);await new Promise(resolve=>setImmediate(resolve))}
  async function until(check,limit=900){
    for(let i=0;i<limit&&!check();i++)await step()
    assert.ok(check(),JSON.stringify(s.minds.Leo.tasks)+' '+String(s.minds.Leo.error||'world deadline'))
  }
  async function run(seconds){for(let i=0;i<seconds*20;i++)await step()}
  return {life,calls,until,run,acts:()=>calls.filter(q=>q[0]==='act').map(q=>q[1])}
}
const row=s=>s.minds.Leo.tasks.find(q=>q.must)
const ends=s=>['done','failed','stopped'].includes(row(s)?.status)
const order=(steps,finished=true)=>({kind:'order',steps,finished})

test('an order with a timed step closes when the step has run, with its real result',async()=>{
  for(const timing of [{in:4},{at:'set'}]){
    const s=fresh()
    const r=runWorld(s,kind=>{
      if(timing.at)timing.at=clockStamp(s,0,4)
      return kind==='hear'?order([{do:'turn',degrees:90,timing:{...timing}}]):{steps:[],then:'finished'}
    })
    const yaw=s.people.Leo.yaw
    r.life.hear('Leo','Room','In four seconds turn to the right.','Leo')
    await r.run(2)
    assert.equal(row(s).status,'active');assert.equal(s.people.Leo.yaw,yaw)
    await r.until(()=>ends(s))
    assert.equal(row(s).status,'done');assert.match(row(s).result,/^turn 90°: Turned to/)
    assert.notEqual(s.people.Leo.yaw,yaw)
    assert.equal(r.acts().length,0,'finished needs no second question')
  }
})

test('a timed step that fails is told and does not count as done',async()=>{
  const s=fresh()
  const r=runWorld(s,kind=>kind==='hear'?order([{do:'give',who:'Nia',timing:{in:1}}]):{steps:[],then:'cannot',think:'My hands are empty.'})
  r.life.hear('Leo','Room','Give Nia the apple.','Leo')
  await r.until(()=>ends(s)||row(s)?.status==='paused')
  assert.notEqual(row(s).status,'done')
  assert.ok(r.acts()[0].done.some(l=>/give: did not work.*hands are empty/.test(l)),r.acts()[0].done.join('\n'))
})

test('a step whose moment comes while the body is busy runs right after',async()=>{
  const s=fresh()
  const r=runWorld(s,kind=>kind==='hear'?order([{do:'jump',times:1,timing:{in:.5}},{do:'go',to:'piano'}]):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','Walk to the piano and jump.','Leo')
  await r.until(()=>ends(s))
  assert.equal(row(s).status,'done');assert.match(row(s).result,/^jump 1 times/)
  assert.deepEqual(s.minds.Leo.practice.slice(-2).map(q=>[q.op,q.ok]),[['go',true],['jump',true]])
})

test('timed words are the result of their order, spoken once',async()=>{
  const s=fresh()
  const r=runWorld(s,kind=>kind==='hear'?order([{do:'say',text:'Ready.',timing:{in:2}}]):{steps:[],then:'finished'})
  r.life.hear('Leo','Room','In two seconds say ready.','Leo')
  await r.run(1);assert.equal(row(s).status,'active')
  await r.until(()=>ends(s))
  assert.equal(row(s).result,'said: “Ready.”')
  assert.equal(s.chat.filter(q=>q.from==='Leo'&&q.text==='Ready.').length,1)
})

test('a timed step cancelled by a newer order is not taken for done',async()=>{
  const s=fresh()
  const r=runWorld(s,(kind,c)=>kind==='hear'?/jump/i.test(c.text)?order([{do:'jump',times:1}]):order([{do:'turn',degrees:90,timing:{in:20}}]):{steps:[],then:'cannot',think:'Too late.'})
  r.life.hear('Leo','Room','In twenty seconds turn to the right.','Leo')
  await r.run(2)
  r.life.hear('Leo','Room','Jump once.','Leo')
  await r.until(()=>r.acts().length>0)
  assert.ok(r.acts()[0].done.some(l=>/turn: did not work.*cancelled before its time/.test(l)),r.acts()[0].done.join('\n'))
  await r.run(2)
  assert.notEqual(s.minds.Leo.tasks.find(q=>/turn/.test(q.text)).status,'done')
})

test('a saved world keeps the timed step and its order together',async()=>{
  const s=fresh(),answer=kind=>kind==='hear'?order([{do:'turn',degrees:90,timing:{in:5}}]):{steps:[],then:'finished'}
  const r=runWorld(s,answer)
  r.life.hear('Leo','Room','In five seconds turn to the right.','Leo')
  await r.run(1)
  const later=upgrade(JSON.parse(JSON.stringify(s))),again=runWorld(later,answer)
  assert.equal(row(later).status,'active')
  await again.until(()=>ends(later))
  assert.equal(row(later).status,'done');assert.match(row(later).result,/^turn 90°: Turned to/)
  assert.equal(again.calls.length,0)
})

test('a clock time that has just passed is now, and one far away is refused',()=>{
  const s=fresh(),ran=[]
  s.practiceRoom=true
  const t=createTogether(s,{perform:(n,q)=>{ran.push(q.do)}})
  const past=clockStamp(s);s.time+=5
  assert.equal(t.schedule('Leo',{do:'jump'},{at:past}),null)
  tick(s,.05);assert.deepEqual(ran,['jump'])
  assert.match(t.schedule('Leo',{do:'jump'},{at:clockStamp(s,0,7200)}),/more than 1800 seconds away/)
})
