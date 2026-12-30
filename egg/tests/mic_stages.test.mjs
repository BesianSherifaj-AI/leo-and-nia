import test from 'node:test'
import assert from 'node:assert/strict'
import {createLiveCapture} from '../web/mic.js'
import {createLiveMic,reduceLiveMic} from '../web/livemic.js'

function microphone(t,frameMs=256){
  let node,context,clock=1000
  const track=Object.assign(new EventTarget(),{stop(){}})
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  const navigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:async()=>stream}}})
  t.mock.method(performance,'now',()=>clock)
  globalThis.AudioContext=class {
    constructor(){context=this}
    destination={}
    audioWorklet={addModule:async()=>{}}
    state='running'
    currentTime=0
    async resume(){}
    async close(){}
    createMediaStreamSource(){return {connect(){},disconnect(){}}}
  }
  globalThis.AudioWorkletNode=class {
    constructor(){node=this}
    port={postMessage:g=>{this.generation=g},close(){}}
    connect(){}
    disconnect(){}
  }
  t.after(()=>{
    Object.defineProperty(globalThis,'navigator',navigator)
    delete globalThis.AudioContext
    delete globalThis.AudioWorkletNode
  })
  return async (tag,lagMs=0)=>{
    clock+=frameMs
    context.currentTime+=frameMs/1000
    const pcm=new Uint8Array(frameMs*32)
    pcm[pcm.length-1]=tag
    node.port.onmessage({data:{generation:node.generation,pcm:pcm.buffer,end:context.currentTime-lagMs/1000}})
    await new Promise(resolve=>setImmediate(resolve))
  }
}

const sample=async body=>new Uint8Array(await body.arrayBuffer()).at(-1)
const unavailable=()=>Object.assign(Error('Run py -3.11 -X utf8 egg/listen_fetch.py'),{status:424})

test('corrections receive clause language and continue if the partial model is absent',async t=>{
  const frame=microphone(t),hints=[],finals=[],issues=[]
  let partialCalls=0,starts=0
  const capture=createLiveCapture({
    async request(phase,body,signal,meta){
      assert.equal(signal.aborted,false)
      if(phase==='activity')return {speech:await sample(body)===1}
      if(phase==='partial'){
        partialCalls++
        if(partialCalls>=2)throw unavailable()
        return {text:'përshëndetje',language:'sq'}
      }
      hints.push(meta.hint)
      return {text:'corrected'}
    },
    caption:()=>[],onSpeech:()=>++starts,onQuiet(){},state(){},fail:assert.fail,onIssue:x=>issues.push(x),
    onWords(id,text,_captions,final){if(final)finals.push([id,text])}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(let clause=0;clause<3;clause++)for(const tag of [1,0,0])await frame(tag)
  assert.deepEqual(hints,['sq',undefined,undefined])
  assert.deepEqual(finals,[[1,'corrected'],[2,'corrected'],[3,'corrected']])
  assert.equal(partialCalls,2)
  assert.deepEqual(issues,[])
})

test('a failed correction keeps live words using the timestamp at the end of speech',async t=>{
  const frame=microphone(t),finals=[],issues=[]
  let revised=0
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase==='activity')return {speech:await sample(body)===1,speechEndMs:64}
      if(phase==='partial')return {text:'live words'}
      revised++
      throw unavailable()
    },
    caption:()=>[],onSpeech:()=>1,onQuiet(){},state(){},fail:assert.fail,onIssue:x=>issues.push(x),
    onWords(_id,text,_captions,final,endedAt){if(final)finals.push([text,Math.round(endedAt)])}
  })
  await capture.start()
  t.after(()=>capture.stop())
  await frame(1,20)
  assert.equal(revised,0)
  await frame(0)
  assert.equal(revised,1)
  assert.deepEqual(finals,[['live words',1044]])
  assert.match(issues[0],/listen_fetch\.py/)
})

test('128 ms activity dispatches corrections after 400 to 528 ms of verified quiet',async t=>{
  const frame=microphone(t,128),dispatch=[],finished=[]
  let starts=0
  const capture=createLiveCapture({
    async request(phase,body,_signal,meta){
      if(phase==='activity'){
        assert.equal(meta.hop,128)
        assert.ok(body.size<=4*4096)
        const offset=await sample(body)
        return {speech:offset>0,speechEndMs:offset}
      }
      if(phase==='final')dispatch.push(performance.now())
      return {text:'words'}
    },
    caption:()=>[],onSpeech:()=>++starts,onQuiet(){},state(){},fail:assert.fail,
    onWords(_id,_text,_captions,final,endedAt){if(final)finished.push(endedAt)}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(const offset of [1,32,64,96,128]){
    await frame(offset)
    for(let i=0;i<5;i++)await frame(0)
  }
  assert.equal(finished.length,5)
  for(const [i,endedAt] of finished.entries()){
    const elapsed=dispatch[i]-endedAt
    assert.ok(elapsed>=400&&elapsed<528,`Dispatch occurred after ${elapsed} ms`)
  }
  for(const tag of [128,0,0,0,128,0,0,0,0])await frame(tag)
  assert.equal(starts,6)
  assert.equal(finished.length,6)
})

test('echo does not start a clause and a coincident host phrase keeps its own words',async t=>{
  const frame=microphone(t),heard=[]
  let starts=0
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase==='activity'){
        const tag=await sample(body)
        return {speech:tag>0,echo:tag>0,overlap:tag===2}
      }
      return {text:'That phrase is mine'}
    },
    caption:()=>['That phrase is mine'],onSpeech:()=>++starts,onQuiet(){},state(){},fail:assert.fail,
    onWords(...args){heard.push(args.slice(0,4))}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(const tag of [1,1,0])await frame(tag)
  assert.equal(starts,0)
  assert.deepEqual(heard,[])
  for(const tag of [2,0,0])await frame(tag)
  assert.equal(starts,1)
  assert.deepEqual(heard,[[1,'That phrase is mine',['That phrase is mine'],false],[1,'That phrase is mine',['That phrase is mine'],true]])
})

test('a slow failed correction can finish as soon as its pending partial becomes available',async t=>{
  const frame=microphone(t),heard=[]
  let partial
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase==='activity')return {speech:await sample(body)===1}
      if(phase==='partial')return new Promise(resolve=>{partial=resolve})
      throw Error('Correction failed')
    },
    caption:()=>[],onSpeech:()=>1,onQuiet(){},state(){},fail:assert.fail,
    onWords(_id,text,_captions,final){heard.push([text,final])}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(const tag of [1,0,0])await frame(tag)
  assert.deepEqual(heard,[])
  partial({text:'late live words'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(heard,[['late live words',true]])
})

test('unrecognized host speech postpones sending by the actual speech time',()=>{
  let draft=createLiveMic()
  const apply=(type,extra={})=>{
    const result=reduceLiveMic(draft,{type,...extra})
    draft=result.state
    return result
  }
  apply('enable')
  let segment=apply('speech-start').segment
  const spoken=apply('final',{segment,text:'a draft',endedAt:1000,now:2100,realSpeech:true})
  assert.equal(spoken.state.pending.deadline,4000)
  segment=apply('speech-start').segment
  const blank=apply('final',{segment,text:'',endedAt:2300,now:3100,realSpeech:true,composer:spoken.value})
  assert.equal(blank.value,'a draft')
  assert.equal(blank.state.pending.deadline,5300)
  assert.equal(apply('settle',{now:4000}).send,false)
  assert.equal(apply('settle',{now:5300}).send,true)
})

test('a busy activity detector retries the same packet without losing the active clause',async t=>{
  const frame=microphone(t,128),seen=[],completed=[]
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase!=='activity')return {text:'words'}
      const tag=await sample(body)
      seen.push(tag)
      if(seen.length===2||seen.length===3)throw Object.assign(Error('Detector busy'),{status:503})
      return {speech:tag>0}
    },
    caption:()=>[],onSpeech:()=>1,onQuiet(){},state(){},fail:assert.fail,
    onWords(_id,text,_captions,final){if(final)completed.push(text)}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(const tag of [1,2,0,0,0,0])await frame(tag)
  assert.deepEqual(seen,[1,2,2,2,0,0,0,0])
  assert.deepEqual(completed,['words'])
})

test('rolling CTC windows preserve the prefix and send the complete clause for correction',async t=>{
  const frame=microphone(t,128),heard=[]
  let last=0,full=0
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase==='activity')return {speech:await sample(body)>0}
      if(phase==='final'){full=body.size;return {text:'corrected'}}
      assert.ok(body.size<=65536)
      last=await sample(body)
      const count=body.size/4096
      const parts=Array.from({length:count},(_,i)=>[i*128+64,String(last-count+i+1)])
      return {parts,text:parts.map(p=>p[1]).join(' ')}
    },
    caption:()=>[],onSpeech:()=>1,onQuiet(){},state(){},fail:assert.fail,
    onWords(_id,text,_captions,final){if(!final)heard.push(text)}
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(let n=1;n<=41;n++)await frame(n)
  assert.equal(last,41)
  assert.equal(heard.at(-1),Array.from({length:41},(_,i)=>String(i+1)).join(' '))
  for(let i=0;i<4;i++)await frame(0)
  assert.equal(full,45*4096)
})

test('2,000 clauses settle once each without accumulating pending segments',async t=>{
  const frame=microphone(t)
  let draft=reduceLiveMic(createLiveMic({delayMs:'never'}),{type:'enable'}).state,finals=0
  const capture=createLiveCapture({
    async request(phase,body){
      assert.ok(body.size<=4*8192)
      if(phase==='activity')return {speech:await sample(body)===1}
      return {text:'words'}
    },
    caption:()=>[],onQuiet(){},state(){},fail:assert.fail,
    onSpeech(){
      const opened=reduceLiveMic(draft,{type:'speech-start'})
      draft=opened.state
      return opened.segment
    },
    onWords(segment,text,captions,final,endedAt){
      draft=reduceLiveMic(draft,{type:final?'final':'partial',segment,text,captions,endedAt}).state
      if(final){
        assert.equal(draft.segments.length,0)
        assert.equal(draft.pending,null)
        finals++
      }
    }
  })
  await capture.start()
  t.after(()=>capture.stop())
  for(let n=0;n<2000;n++)for(const tag of [1,0,0])await frame(tag)
  assert.equal(finals,2000)
})
