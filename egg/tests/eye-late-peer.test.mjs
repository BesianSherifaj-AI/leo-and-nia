import test from 'node:test'
import assert from 'node:assert/strict'
import {createPrivateEyeMemory} from '../web/eye-memory.js'

test('a late successful read cannot replace newer peer timing and starve that peer',async t=>{
  const s={time:0,session:1,settings:{},people:{Leo:{},Nia:{}},minds:{Leo:{},Nia:{}}}
  let ms=0
  const calls={Leo:[],Nia:[]},due=[]
  const memory=createPrivateEyeMemory(s,n=>{
    const start=ms
    calls[n].push(ms)
    // One slow frame, then a stalled camera. The other camera remains responsive.
    const delay=n==='Nia'?60:ms===0?1500:Infinity
    return new Promise(resolve=>{
      due.push({at:start+delay,finish:()=>resolve('data:image/jpeg;base64,'+Buffer.from(n+start).toString('base64'))})
    })
  },{now:()=>ms})
  for(;ms<=3400;ms+=15){
    s.time=ms/1000
    for(const event of due)if(event.at===ms)event.finish()
    await Promise.resolve()
    memory.tick(['Leo','Nia'])
  }
  t.diagnostic(JSON.stringify(calls))
  assert.ok(memory.has('Nia'),'responsive peer lost its entire two-second history')
  assert.ok(calls.Nia.slice(1).every((start,i)=>start-calls.Nia[i]<1000))
})
