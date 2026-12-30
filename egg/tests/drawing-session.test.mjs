import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {compile} from '../web/strokes.js'

function fixture(from='You',speed=10){
  const s=createWorld(),n='Leo',m=s.minds[n],p=s.people[n]
  s.settings.auto=false;s.settings.speed=speed;s.people.Nia.away=true
  let available=true
  const life=createLife(s,{model:()=>({ready:true}),ready:()=>available,demo:()=>false,changed(){},engaged:()=>false,brain:()=>new Promise(()=>{})})
  const row=life.order(n,{text:'Draw an apple',from,soft:from!=='You',goal:goalFor('draw','An apple')})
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
  const {a,row,frame,available}=fixture('You',1)
  available(false)
  frame(1499)
  assert.equal(row.status,'active')
  assert.equal(a.sessionSeconds,1499)
  frame(1)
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
