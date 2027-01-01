import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'

const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('a queued conversation gets the single place between deep steps, without replaying eyes',async t=>{
  const s=createWorld(),calls=[],steps=[],first=Promise.withResolvers(),talk=Promise.withResolvers()
  const model={provider:'vast',ready:true,sees:true,room:48000,generation:1}
  s.minds.Leo.mood.energy=90
  const life=createLife(s,{model:()=>model,ready:()=>true,engaged:()=>false,changed(){},speak(){},
    eyes:n=>{calls.push('eyes '+n);return 'one frame'},
    brain:async(kind,c,preview,timeout,generation,stamp)=>{
      calls.push(kind+' '+c.name)
      if(kind==='reply'&&c.name==='Leo')return {say:'',deepThink:{question:'What changed?',picture:'eyes',mode:'deep'}}
      if(kind==='reply')return talk.promise
      if(kind==='deepthink'){
        steps.push({c,stamp})
        return steps.length===1?first.promise:{answer:'The lamp is lit.'}
      }
      return {mode:'pass'}
    }})
  t.after(()=>life.reset())
  life.converse('Leo','Room','Look around')
  await flush()
  assert.deepEqual(calls,['reply Leo','eyes Leo','deepthink Leo'])
  assert.equal(steps[0].c.image,'one frame')
  assert.ok(steps[0].stamp)
  life.converse('Nia','Room','Hello?')
  first.resolve({partial:'The light turned on.'})
  await flush()
  assert.deepEqual(calls.slice(3),['reply Nia'])
  assert.equal(s.minds.Leo.longThoughts.length,0)
  assert.equal(life.modelState('Leo'),'waiting')
  talk.resolve({say:''})
  await flush()
  assert.deepEqual(calls.slice(3),['reply Nia','deepthink Leo'])
  assert.deepEqual(steps[1].c.notes,['The light turned on.'])
  assert.equal(steps[1].c.picture,'none')
  assert.equal(steps[1].c.image,null)
  assert.equal(steps[1].stamp,undefined)
  assert.equal(s.minds.Leo.mood.energy,20)
  assert.equal(s.minds.Leo.longThoughts.length,1)
  assert.equal(s.minds.Leo.longThoughts[0].answer,'The lamp is lit.')
  assert.equal(s.minds.Leo.longThoughts[0].picture,'eyes')
})

for(const picture of ['eyes','none'])test('Vast serializes '+picture+' thought before the next hear capture',async t=>{
  const s=createWorld(),events=[],prior=Promise.withResolvers(),capture=Promise.withResolvers(),answer=Promise.withResolvers()
  const model={provider:'vast',ready:true,sees:true,room:48000,generation:1}
  const life=createLife(s,{model:()=>model,ready:()=>true,engaged:()=>false,changed(){},speak(){},
    eyes:n=>{events.push('eyes '+n);return n==='Leo'?capture.promise:'fresh'},
    brain:async(kind,c)=>{
      events.push(kind+' '+c.name)
      if(kind==='reply'&&c.name==='Leo')return {say:'',deepThink:{question:'Why?',picture}}
      if(kind==='reply')return prior.promise
      if(kind==='deepthink')return answer.promise
      return {mode:'pass'}
    }})
  t.after(()=>life.reset())
  life.converse('Leo','Room','Why?')
  life.converse('Nia','Room','Hello?')
  await flush()
  assert.deepEqual(events,['reply Leo','reply Nia'])
  prior.resolve({say:''})
  await flush()
  life.hear('Nia','Room','Look here')
  await flush()
  if(picture==='eyes')assert.deepEqual(events.slice(2),['eyes Leo'])
  capture.resolve('original')
  await flush()
  assert.deepEqual(events.slice(2),picture==='eyes'?['eyes Leo','deepthink Leo']:['deepthink Leo'])
  answer.resolve({answer:'Because.'})
  await flush()
  assert.deepEqual(events.slice(-2),['eyes Nia','hear Nia'])
  assert.equal(s.minds.Leo.longThoughts[0].answer,'Because.')
})

for(const change of [false,true])test(change?'provider change releases pending thought':'failed thought refunds and releases lane',async t=>{
  const s=createWorld(),answer=Promise.withResolvers(),calls=[]
  const model={provider:'vast',ready:true,sees:false,room:48000,generation:1}
  const life=createLife(s,{model:()=>model,ready:()=>true,engaged:()=>false,changed(){},speak(){},
    brain:async(kind,c)=>{
      calls.push(kind+' '+c.name)
      if(kind==='deepthink')return answer.promise
      if(c.name==='Leo')return {say:'',deepThink:{question:'Why?',picture:'none'}}
      return {say:''}
    }})
  t.after(()=>life.reset())
  const m=s.minds.Leo,before=m.mood.focus
  life.converse('Leo','Room','Why?')
  await flush()
  assert.equal(m.mood.focus,before-8)
  if(change){
    model.generation++
    model.provider='local'
    life.modelLost()
    answer.resolve({answer:'Old result.'})
  }else answer.reject(Error('Offline failure'))
  life.converse('Nia','Room','Hello?')
  await flush()
  assert.equal(m.mood.focus,before)
  assert.equal(m.longThoughts.length,0)
  assert.deepEqual(calls,['reply Leo','deepthink Leo','reply Nia'])
})
