import test from 'node:test'
import assert from 'node:assert/strict'
import {createDeepThoughts} from '../web/deepthink.js'

test('long thought reports waiting until its request is sent, then thinking until the answer',async()=>{
  let releaseLane,finish,send
  const lane=new Promise(resolve=>{releaseLane=resolve})
  const answer=new Promise(resolve=>{finish=resolve})
  const job=createDeepThoughts({s:{},model:()=>({ready:true}),ready:()=>true,canSee:()=>true,
    reserve:()=>({ready:lane,release(){}}),capture:async()=>null,send:(n,request,image,timeout,onRequest)=>{
      send=()=>onRequest(true)
      return answer.finally(()=>onRequest(false))
    },
    spend:()=>({ok:true,cost:8}),refund(){},done(){},failed(){},changed(){}})
  job.submit('Leo',{question:'Why?',picture:'none'})
  assert.equal(job.state('Leo'),'waiting')
  releaseLane()
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(job.state('Leo'),'waiting')
  send()
  assert.equal(job.state('Leo'),'thinking')
  finish('Done.')
  await new Promise(resolve=>setTimeout(resolve,0))
  assert.equal(job.state('Leo'),'idle')
})
