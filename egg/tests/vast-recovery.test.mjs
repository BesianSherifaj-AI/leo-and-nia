import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

// Real public world + life loop. Supply only the model boundary and a controllable
// monotonic clock. Simulation speed and elapsed wall time are deliberately independent.
function room({provider='vast',failures=1,failAct=false}={}){
  const s=createWorld(),choices=[],acts=[]
  s.rng=123
  s.settings.auto=true
  for(const [name,m] of Object.entries(s.minds))m.initiative=name==='Leo'
  let wall=0
  const model={provider,ready:true,sees:false,isolated:true,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>true,engaged:()=>false,
    monotonic:()=>wall,random:()=>.41,changed(){},eyes:()=>null,
    brain:async(kind,c)=>{
      if(kind==='choose'&&c.name==='Leo'){
        choices.push({sim:s.time,wall})
        if(choices.length<=failures)throw Error('Incomplete model decision.')
        if(choices.length>failures+1)return {do:'nothing',minutes:10}
        return {do:'own steps',idea:'Turn to look around'}
      }
      if(kind==='act'&&c.name==='Leo'){
        acts.push(c.task)
        if(failAct)throw Error(typeof failAct==='string'?failAct:'Eye picture expired before inference.')
        return {steps:[{do:'turn',degrees:30}],then:'finished'}
      }
      return {mode:'pass'}
    }})
  async function advance(sim,elapsed=sim){
    const count=Math.round(sim*20)
    for(let i=0;i<count;i++){
      wall+=elapsed/count
      tick(s,.05)
      life.step(.05)
      // Include the complete asynchronous dispatch chain before the next tick.
      await new Promise(resolve=>setImmediate(resolve))
    }
  }
  return {s,life,choices,acts,advance}
}

test('a failed Vast choice waits for both clocks, then a fresh choice can move the resident',async()=>{
  const {s,choices,acts,advance}=room()
  const yaw=s.people.Leo.yaw
  await advance(12,2)
  assert.equal(choices.length,1,'fast world must not spin on a failed choice')
  assert.equal(acts.length,0)
  await advance(7)
  assert.equal(choices.length,2)
  assert.ok(choices[1].wall-choices[0].wall>=8)
  assert.ok(choices[1].sim-choices[0].sim<45)
  await advance(2)
  assert.deepEqual(acts,['Turn to look around'])
  assert.ok(Math.abs(Math.cos(s.people.Leo.yaw-yaw)-Math.cos(Math.PI/6))<.01)
})

test('a second consecutive failure backs off and still needs simulation time',async()=>{
  const {choices,advance}=room({failures:2})
  await advance(2,10)
  assert.equal(choices.length,1)
  await advance(7)
  assert.equal(choices.length,2)
  await advance(14)
  assert.equal(choices.length,2)
  await advance(3)
  assert.equal(choices.length,3)
  assert.ok(choices[2].sim-choices[1].sim>=16)
})

test('a manual stop outlasts the shortened failure cooldown',async()=>{
  const {life,choices,acts,advance}=room()
  await advance(1)
  assert.equal(choices.length,1)
  life.stop('Leo',30)
  await advance(19)
  assert.equal(choices.length,1)
  assert.equal(acts.length,0)
})

test('an expired order picture is retried and the order remains active',async()=>{
  const {s,life,acts,advance}=room({failAct:true})
  s.settings.auto=false
  life.order('Leo',{text:'Look toward the door'})
  await advance(12)
  assert.ok(acts.length>1)
  const row=s.minds.Leo.tasks.find(task=>task.text==='Look toward the door')
  assert.equal(row?.status,'active')
  assert.equal(row?.manual,undefined)
})

test('an incomplete host answer becomes manual after the third failure',async()=>{
  const {s,life,advance}=room({failAct:'Incomplete model decision.'})
  s.settings.auto=false
  life.order('Leo',{text:'Look toward the door'})
  await advance(12)
  const row=s.minds.Leo.tasks.find(task=>task.text==='Look toward the door')
  assert.equal(row?.manual,true)
  assert.match(row.result,/Incomplete model decision/)
})

test('a local choice failure is asked again soon, with a growing pause',async()=>{
  const {choices,advance}=room({provider:'local'})
  // It used to stand for 45 seconds after one bad answer.
  await advance(15)
  assert.ok(choices.length>=2&&choices.length<=4,String(choices.length))
})
