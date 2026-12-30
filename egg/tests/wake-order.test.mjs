import test from 'node:test'
import assert from 'node:assert/strict'
import {tick,upgrade} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {rig,mind} from './life-rig.js'

function setup(finished=false,task='Rest awake'){
  const model=mind({
    hear:c=>c.text==='Sleep.'?
      {kind:'order',steps:[{do:'start',activity:'sleep',minutes:2}],finished:true}:
      {kind:'order',task,steps:[{do:'start',activity:'rest awake',minutes:0}],finished},
    look:()=>({stay:true}),
    choose:()=>({mode:'pass'})
  })
  const r=rig({brain:model.brain})
  r.s.settings.auto=false;r.s.settings.manner='order'
  r.s.minds.Leo.initiative=false
  return {...r,...model}
}

test('a wake order frees the resident for her own next choice even with an open zero-minute rest plan',async()=>{
  const {s,life,run,asked}=setup()
  life.hear('Nia','Room','Sleep.','Nia');await run(20)
  assert.ok(s.people.Nia.asleep)
  life.hear('Nia','Room','Wake up now.','Nia')
  assert.equal(s.people.Nia.asleep,false)
  s.settings.auto=true
  await run(10)
  const wake=s.minds.Nia.tasks.find(q=>q.instruction==='Wake up now.')
  assert.ok(wake?.woke)
  assert.equal(wake.status,'done')
  assert.ok(!wake.word)
  assert.ok(asked.some(([k,c])=>k==='choose'&&c.name==='Nia'))
  assert.equal(s.people.Nia.asleep,false)
})

test('a save in the indefinite rest of an already awake private wake order recovers on restart',async()=>{
  const {s,life,run,brain,asked}=setup(true)
  life.hear('Nia','Nia','Nia, please wake up.','Nia')
  let snapshot
  await run(3,()=>{
    const a=s.minds.Nia.doing
    if(!snapshot&&a?.kind==='rest'&&a.seconds===0&&a.since!=null&&a.stay!==false)snapshot=JSON.stringify(s)
  })
  assert.ok(snapshot)
  const saved=upgrade(JSON.parse(snapshot)),row=saved.minds.Nia.tasks.find(q=>q.secret)
  assert.equal(row.status,'active')
  saved.settings.auto=true
  const again=createLife(saved,{brain,ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null})
  for(let i=0;i<120;i++){tick(saved,.05);again.step();await null}
  assert.equal(row.status,'done')
  assert.ok(asked.some(([k,c])=>k==='choose'&&c.name==='Nia'))
  assert.equal(asked.filter(([k])=>k==='hear').length,1)
})

test('an explicit pause, a compound wake-and-rest order, and a clicked indefinite rest all hold',async()=>{
  for(const text of ['Stay here and rest awake until I call you.','Wake up and wait here.',null]){
    const {s,life,run,asked}=setup(true,'Wake up now.')
    if(text)life.hear('Nia','Room',text,'Nia')
    else life.direct('Nia',goalFor('rest','',{host:true,data:{seconds:0}}))
    s.settings.auto=true
    await run(12)
    assert.equal(s.minds.Nia.doing?.kind,'rest',text)
    assert.ok(!asked.some(([k,c])=>k==='choose'&&c.name==='Nia'))
  }
})

test('an explicitly open hand-authored session and a timed rest retain their duration',async()=>{
  for(const minutes of [0,1]){
    const {s,life,run}=setup()
    const row=life.order('Nia',{text:'Wake up now.',steps:[{do:'start',activity:'rest awake',minutes}],fin:minutes!==0})
    await run(8)
    assert.equal(row.status,'active')
    assert.equal(s.minds.Nia.doing?.kind,'rest')
    assert.equal(s.minds.Nia.doing.seconds,minutes*60)
  }
})
