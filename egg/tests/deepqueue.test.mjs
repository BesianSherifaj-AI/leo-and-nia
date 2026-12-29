import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {createLife} from '../web/life.js'

const flush=()=>new Promise(resolve=>setImmediate(resolve))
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
