import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {bodyText,freshBody,senses} from '../web/senses.js'
import {stepPhysiology} from '../web/world/physiology-live.js'

function world(){
  const s=createWorld()
  s.settings.auto=false
  Object.assign(s.sky,{sync:false,rate:0,hour:17})
  for(const n of ['Leo','Nia'])s.people[n].sense=freshBody()
  s.worldSim={...s.worldSim,version:1,physiology:{version:1,at:s.time,people:{
    Leo:{waterDeficitL:0,sleepPressure:.3},Nia:{waterDeficitL:0,sleepPressure:.3}
  }}}
  return s
}
test('an actual fountain drink relieves a thirsty resident',()=>{
  const s=world(),p=s.people.Leo
  s.worldSim.physiology.people.Leo.waterDeficitL=.85
  s.things.push({id:'t5',name:'Water Fountain',kit:'fountain',does:['water','light'],on:true,done:1,parts:[],big:1,x:p.x,y:0,z:p.z-.8,yaw:0})
  s.items.t5={x:p.x,y:.1,z:p.z-.8,vx:0,vy:0,vz:0}
  assert.match(senses(s,'Leo').body,/thirsty/)
  assert.doesNotMatch(bodyText(s,'Nia'),/thirsty/)
  enqueue(s,'Leo',[{op:'drink',id:'t5'}])
  for(let i=0;i<400;i++)tick(s,.025)
  assert.equal(s.minds.Leo.practice.find(r=>r.op==='drink')?.ok,true)
  assert.doesNotMatch(bodyText(s,'Leo'),/thirsty/)
})
test('sleep relieves sleep pressure and a body reading never takes an action',()=>{
  const s=world(),p=s.people.Leo
  s.worldSim.physiology.people.Leo.sleepPressure=.9
  const before=JSON.stringify(s)
  assert.match(bodyText(s,'Leo'),/sleepy/)
  assert.doesNotMatch(bodyText(s,'Nia'),/sleepy/)
  assert.equal(JSON.stringify(s),before)
  p.asleep=true
  s.sky.rate=60 // one hour of the world clock in this one-second physiology step
  s.time+=1;s.bodyAt=0;stepPhysiology(s,1)
  assert.ok(s.worldSim.physiology.people.Leo.sleepPressure<.72)
  assert.doesNotMatch(bodyText(s,'Leo'),/sleepy/)
})
test('missing, malformed, future and rested saves keep their original body text',()=>{
  const s=world()
  delete s.worldSim.physiology
  const baseline=bodyText(s,'Leo')
  for(const state of [undefined,{version:2,people:{}},{version:1,people:null},
    {version:1,people:{Leo:null}},{version:1,people:{Leo:{waterDeficitL:0,sleepPressure:.3}}}]){
    s.worldSim.physiology=state
    const before=JSON.stringify(s)
    assert.equal(bodyText(s,'Leo'),baseline)
    assert.equal(JSON.stringify(s),before)
  }
  s.worldSim.physiology={version:1,people:{You:{waterDeficitL:2,sleepPressure:1}}}
  assert.doesNotMatch(bodyText(s,'You'),/thirsty|sleepy/)
})
