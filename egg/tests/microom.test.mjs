import test from 'node:test'
import assert from 'node:assert/strict'
import {compare,createRoomJudge} from '../web/microom.js'
test('room judge needs repeated matching evidence and six calm windows',()=>{
  const j=createRoomJudge();for(let i=0;i<5;i++)j.add({peak:2,lag:0});assert.equal(j.state.clear,false)
  j.add({peak:2,lag:0});assert.equal(j.state.clear,true)
  j.add({peak:16,lag:120});assert.equal(j.state.found,true);assert.equal(j.state.clear,false)
  j.reset();assert.deepEqual(j.state,{clear:false,found:false,delay:0,windows:0})
  assert.equal(j.add(null).windows,0)
})
test('silent and nonfinite samples are rejected',()=>{
  assert.equal(compare(new Float32Array(32000),new Float32Array(32000)),null)
  const a=new Float32Array(32000);a[0]=NaN;assert.equal(compare(a,a),null)
})
test('cross correlation finds a delayed noisy copy and rejects unrelated noise',()=>{
  let seed=17
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296*2-1}
  const ref=Float32Array.from({length:32000},random)
  const mic=Float32Array.from({length:32000},()=>random()*.01)
  for(let i=0;i<30080;i++)mic[i+1920]+=ref[i]*.05
  const found=compare(ref,mic)
  assert.ok(found.peak>15)
  assert.ok(Math.abs(found.lag-120)<2)
  const unrelated=Float32Array.from({length:32000},random)
  assert.ok(compare(ref,unrelated).peak<6)
})
test('worklet posts only windows with enough loud game blocks',async t=>{
  let Processor
  globalThis.AudioWorkletProcessor=class {port={postMessage:message=>{this.message=message}}}
  globalThis.registerProcessor=(_name,implementation)=>{Processor=implementation}
  t.after(()=>{delete globalThis.AudioWorkletProcessor;delete globalThis.registerProcessor})
  await import('../web/mic-room.js')
  const processor=new Processor()
  const sound=new Float32Array(32000).fill(.1),mic=new Float32Array(32000).fill(.02)
  processor.process([[sound],[mic]])
  assert.ok(processor.message.ref instanceof Float32Array)
  const silent=new Processor();silent.process([[new Float32Array(32000)],[mic]])
  assert.equal(silent.message,undefined)
})
test('room check releases a late permission stream after stop',async()=>{
  let grant,stopped=0
  const check=(await import('../web/microom.js')).createRoomCheck({
    sound:()=>null,media:()=>({getUserMedia:()=>new Promise(resolve=>{grant=resolve})}),
    makeContext:()=>({close:async()=>{}}),makeWorker:()=>({terminate(){}}),
    setTimer:()=>1,clearTimer:()=>{}
  })
  const started=check.start()
  await new Promise(resolve=>setImmediate(resolve))
  await check.stop()
  grant({getTracks:()=>[{stop(){stopped++}}]})
  await started
  assert.equal(stopped,1)
  assert.equal(check.state.clear,false)
})
test('room check leaves PATH after microphone setup failure',async()=>{
  const check=(await import('../web/microom.js')).createRoomCheck({
    sound:()=>null,media:()=>({getUserMedia:async()=>{throw Error('denied')}}),
    makeWorker:()=>({terminate(){}})
  })
  await check.start()
  assert.deepEqual(check.state,{clear:false,found:false,delay:0,windows:0})
})
