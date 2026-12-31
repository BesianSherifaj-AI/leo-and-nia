import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {compile} from '../web/strokes.js'
import {realWorker} from './screen-rig.mjs'

function fixture(from='You',speed=10){
  const s=createWorld(),n='Leo',m=s.minds[n],p=s.people[n]
  s.settings.auto=false;s.settings.speed=speed;s.people.Nia.away=true
  let available=true
  const life=createLife(s,{model:()=>({ready:true}),ready:()=>available,demo:()=>false,changed(){},engaged:()=>false,brain:()=>new Promise(()=>{})})
  const row=life.order(n,{text:'Draw an apple',from,soft:from!=='You',sourceKind:from==='You'?'owner':from==='Nia'?'resident':'stream',sourceName:from,goal:goalFor('draw','An apple')})
  const a=m.doing
  Object.assign(p,{x:-.2,z:-3.34,held:'pen'})
  // Keep the resident at the decision boundary, including while a stroke plan is pending.
  const frame=(real,world=real*speed)=>{s.time+=world;life.step(real)}
  const draw=()=>{
    a.sent=m.results||0
    enqueue(s,n,compile([{d:'line 55 40 57 40',color:'red'}],{by:n}))
    while(p.action||p.queue.length){tick(s,1/60);life.step(1/(60*speed))}
    assert.ok(m.result.ok,m.result.result)
  }
  return {s,n,m,p,life,row,a,frame,draw,available:value=>{available=value}}
}

test('25 real minutes at 10x, then Play resumes the same drawing and marks',()=>{
  const {s,n,m,life,row,a,frame,draw}=fixture()
  draw()
  const ink=s.lines[0]
  a.ops=[{op:'draw'}]
  frame(151)
  assert.equal(row.status,'active')
  frame(1350)
  assert.equal(row.status,'paused')
  assert.equal(row.result,'session limit')
  assert.equal(row.state,a)
  assert.equal(s.lines[0],ink)
  life.task(n,'now',row.id,row.given)
  assert.equal(row.status,'active')
  assert.equal(m.doing,a)
  assert.equal(s.lines[0],ink)
  frame(40)
  assert.equal(row.status,'active')
})

for(const from of ['You','Viewer GardenGuest','Nia'])test(from+' and the five-minute progress rule',()=>{
  const {row,frame,draw}=fixture(from)
  frame(1240)
  draw()
  frame(261)
  assert.equal(row.status,from==='Nia'?'paused':'active')
  frame(40)
  assert.equal(row.status,'paused')
  assert.equal(row.result,'session limit')
})

test('1x has the same 1500-second session boundary',()=>{
  const {a,row,frame}=fixture('You',1)
  frame(1499)
  assert.equal(row.status,'active')
  assert.equal(a.sessionSeconds,1499)
  frame(1)
  assert.equal(row.status,'paused')
})

test('the work clock stands still while the minds are not ready',()=>{
  const {a,row,frame,available}=fixture('You',1)
  frame(1499);available(false);frame(600)
  assert.equal(a.sessionSeconds,1499);assert.equal(row.status,'active')
  available(true);frame(1)
  assert.equal(row.status,'paused')
})

test('new ink earns progress before the whole motor action finishes',()=>{
  const {s,n,m,p,a,life,frame}=fixture()
  frame(1240)
  const previous=m.results||0
  a.sent=previous
  enqueue(s,n,compile([{d:'line 55 40 65 40',color:'red'}],{by:n}))
  for(let i=0;i<240&&!s.lines.length;i++){tick(s,1/60);life.step(1/600)}
  assert.ok(p.action)
  assert.ok(s.lines[0]?.[7]?.trace)
  assert.equal(m.results||0,previous)
  assert.equal(a.sessionProgress,a.sessionSeconds)
})

test('the worker counts the clamped active step and excludes hidden, paused and stalled time',t=>realWorker(t,async r=>{
  const {s,life}=r
  s.settings.speed=10
  life.order('Leo',{text:'Draw an apple',goal:goalFor('draw','An apple')})
  const a=s.minds.Leo.doing
  Object.assign(s.people.Leo,{x:-.2,z:-3.34,held:'pen'})
  await r.input('attach');await r.tick(3)
  assert.ok(a.sessionSeconds>0&&a.sessionSeconds<.1)
  let offset=500
  performance.now=()=>r.ms+offset
  const before=a.sessionSeconds
  await r.tick(1)
  assert.ok(Math.abs(a.sessionSeconds-before-.25)<1e-7,'only the clamped step counts')
  const counted=a.sessionSeconds
  await r.input('pause',true);await r.tick(40)
  assert.equal(a.sessionSeconds,counted)
  await r.input('pause',false)
  document.hidden=true
  await r.tick(40)
  assert.equal(a.sessionSeconds,counted)
  document.hidden=false
  await r.tick(2)
  const visible=a.sessionSeconds
  assert.ok(visible>counted)
  offset+=3500;await r.tick(1)
  assert.equal(a.sessionSeconds,visible,'stalled worker')
  offset+=1_600_000;await r.tick(1)
  assert.equal(a.sessionSeconds,visible,'suspended PC')
  await r.tick(1)
  assert.ok(a.sessionSeconds>visible)
}))

test('reloading preserves work already counted and excludes the gap before boot',async t=>{
  let state,count
  await t.test('save a drawing with an existing clock',t=>realWorker(t,async r=>{
    const {s,life}=r
    life.order('Leo',{text:'Draw an apple',goal:goalFor('draw','An apple')})
    await r.tick(5)
    count=s.minds.Leo.doing.sessionSeconds
    assert.ok(count>0)
    state=JSON.parse(JSON.stringify(s))
  }))
  await t.test('boot the saved worker with a fresh wall clock',t=>realWorker(t,async r=>{
    const a=r.s.minds.Leo.doing
    assert.equal(a.sessionSeconds,count)
    // The minds have no eyes yet in the very first step after a boot.
    await r.tick(3)
    assert.ok(Math.abs(a.sessionSeconds-count-.03)<1e-7)
  },{state,started:1_600_000}))
})
