import test from 'node:test'
import assert from 'node:assert/strict'
import {bindLiveMic,createLiveCapture} from '../web/mic.js'

const idle=()=>new Promise(resolve=>setImmediate(resolve))
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))

function audio(t){
  let node,source,context,stopped=0,permission=()=>Promise.resolve(stream)
  const track=Object.assign(new EventTarget(),{stop(){stopped++}})
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  const navigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(options){
    assert.equal(options.audio.echoCancellation,true)
    return permission()
  }}}})
  t.after(()=>Object.defineProperty(globalThis,'navigator',navigator))
  globalThis.AudioContext=class {
    constructor({sampleRate}){assert.equal(sampleRate,16000);context=this}
    destination={}
    audioWorklet={addModule:async path=>assert.equal(path,'/mic-pcm.js')}
    state='running'
    async resume(){}
    async close(){this.state='closed'}
    createMediaStreamSource(){return source={connect(){},disconnect(){source.closed=true}}}
  }
  globalThis.AudioWorkletNode=class {
    constructor(){node=this}
    port={postMessage:g=>{this.generation=g},close(){this.closed=true}}
    connect(){}
    disconnect(){this.closed=true}
  }
  t.after(()=>{delete globalThis.AudioContext;delete globalThis.AudioWorkletNode})
  return {
    async frame(value){
      const pcm=new Uint8Array(8192);pcm[pcm.length-1]=value
      node.port.onmessage({data:{generation:node.generation,pcm:pcm.buffer}})
      await idle()
    },
    defer(){return new Promise(resolve=>{permission=()=>new Promise(accept=>resolve(()=>accept(stream)))})},
    deny(){permission=()=>Promise.reject(new DOMException('denied','NotAllowedError'))},
    get node(){return node},get source(){return source},get context(){return context},get stopped(){return stopped}
  }
}

test('capture prioritizes delayed finals, associates playback captions and releases the stream',async t=>{
  const browser=audio(t),begun=[],heard=[],requests=[]
  let release
  const capture=createLiveCapture({
    async request(phase,body){
      requests.push([phase,body.size])
      if(phase==='activity')return {speech:new Uint8Array(await body.arrayBuffer()).at(-1)===1}
      if(phase==='partial')return new Promise(resolve=>{release=resolve})
      return {text:'The final words'}
    },
    caption:()=>['Current resident line'],
    onSpeech(at){assert.ok(Number.isFinite(at));begun.push(at);return begun.length},
    onWords(...args){heard.push(args)},onQuiet(){},state(){},fail:assert.fail
  })
  await capture.start()
  for(const value of [0,1,1,1,0,0])await browser.frame(value)
  assert.equal(begun.length,1)
  assert.equal(requests.filter(([phase])=>phase==='partial').length,1)
  assert.equal(requests.filter(([phase])=>phase==='final').length,0)
  release({text:'Outdated preview'})
  await idle()
  assert.deepEqual(heard.map(args=>args.slice(0,4)),[[1,'The final words',['Current resident line'],true]])
  assert.equal(requests.at(-1)[1],6*8192)
  capture.stop()
  assert.equal(browser.stopped,1)
  assert.equal(browser.node.port.onmessage,null)
  assert.equal(browser.node.port.closed,true)
  assert.equal(browser.source.closed,true)
  assert.equal(browser.context.state,'closed')
})

test('stale results and streams returned after stop have no effect',async t=>{
  const browser=audio(t)
  let reply
  const capture=createLiveCapture({
    request(){return new Promise(resolve=>{reply=resolve})},caption:()=>[],
    onSpeech:assert.fail,onWords:assert.fail,onQuiet:assert.fail,state(){},fail:assert.fail
  })
  await capture.start()
  await browser.frame(1)
  capture.reset()
  reply({speech:true})
  await idle()
  capture.stop()
  const permission=browser.defer()
  const pending=capture.start()
  const grant=await permission
  capture.stop()
  grant()
  await pending
  assert.equal(browser.stopped,2)
})

test('a recipient change mid-utterance waits for quiet before accepting new speech',async t=>{
  const browser=audio(t),begun=[]
  const capture=createLiveCapture({
    async request(phase,body){
      if(phase==='activity')return {speech:new Uint8Array(await body.arrayBuffer()).at(-1)===1}
      return {text:'new draft'}
    },
    caption:()=>[],onSpeech(){begun.push(1);return begun.length},
    onWords(){},onQuiet(){},state(){},fail:assert.fail
  })
  await capture.start()
  for(const value of [1,1])await browser.frame(value)
  capture.reset(true)
  for(const value of [1,0,1,0,0,1])await browser.frame(value)
  assert.equal(begun.length,2)
  capture.stop()
})

test('a denied microphone closes its audio context and gives a plain message',async t=>{
  const browser=audio(t),messages=[]
  browser.deny()
  const capture=createLiveCapture({request:assert.fail,caption:()=>[],onSpeech:assert.fail,
    onWords:assert.fail,onQuiet:assert.fail,state(){},fail:message=>messages.push(message)})
  await capture.start()
  assert.equal(browser.context.state,'closed')
  assert.match(messages[0],/may not use the microphone/)
})

test('audio worklet emits bounded little-endian frames without carrying samples across a reset',async t=>{
  let Processor
  globalThis.AudioWorkletProcessor=class {port={postMessage:message=>{this.message=message}}}
  globalThis.registerProcessor=(name,implementation)=>{assert.equal(name,'mic-pcm');Processor=implementation}
  t.after(()=>{delete globalThis.AudioWorkletProcessor;delete globalThis.registerProcessor})
  await import('../web/mic-pcm.js')
  const processor=new Processor()
  processor.process([[Float32Array.of(.3)]])
  processor.port.onmessage({data:4})
  const samples=new Float32Array(4096)
  samples.set([-1,.5,1])
  assert.equal(processor.process([[samples]]),true)
  assert.equal(processor.message.generation,4)
  const pcm=new DataView(processor.message.pcm)
  assert.equal(pcm.byteLength,8192)
  assert.deepEqual([0,2,4,6].map(i=>pcm.getInt16(i,true)),[-32768,16384,32767,0])
})

test('studio binding merges into the existing input and submits the same form',async t=>{
  const browser=audio(t)
  const doc=Object.assign(new EventTarget(),{hidden:false,activeElement:null})
  const win=new EventTarget()
  globalThis.document=doc
  globalThis.addEventListener=win.addEventListener.bind(win)
  t.after(()=>{delete globalThis.document;delete globalThis.addEventListener})
  t.mock.method(globalThis,'fetch',async(url,{body,signal})=>{
    assert.equal(signal.aborted,false)
    const phase=new URL(url,'http://localhost').searchParams.get('phase')
    const result=phase==='activity'?{speech:new Uint8Array(await body.arrayBuffer()).at(-1)===1}:
      {text:phase==='partial'?'live wor':'live words'}
    return Response.json(result)
  })
  const box=Object.assign(new EventTarget(),{value:'My draft',selectionStart:2,selectionEnd:4,
    selectionDirection:'backward',maxLength:1800,scrollLeft:0,
    setSelectionRange(start,end,direction){assert.deepEqual([start,end,direction],[2,4,'backward'])}})
  const button={dataset:{},setAttribute(){}},preview={firstElementChild:{},lastElementChild:{}}
  const countdown={style:{setProperty(){}}}
  const route=()=>JSON.stringify(['Leo',true])
  const sent=[]
  const live=bindLiveMic({key:'test-key',room:()=>({api:async()=>{}}),box,button,preview,countdown,route,
    form:{requestSubmit(){sent.push([route(),box.value]);box.value='';live.sent()}},
    prefs:{liveMic:false,liveMicDelay:1000},save(){},refresh(){},caption:()=>[],notify:assert.fail})
  t.after(()=>live.set(false))
  live.connection(true)
  live.set(true)
  await idle()
  for(const value of [0,1,1])await browser.frame(value)
  assert.equal(preview.lastElementChild.textContent,'live wor')
  assert.equal(box.value,'My draft')
  box.value='Edited draft'
  box.dispatchEvent(new Event('input'))
  assert.equal(preview.firstElementChild.textContent,'Edited draft ')
  box.dispatchEvent(new Event('compositionstart'))
  for(const value of [1,0,0])await browser.frame(value)
  assert.equal(box.value,'Edited draft')
  box.value='Edited draft 日本語'
  box.dispatchEvent(new Event('compositionend'))
  await delay(16)
  assert.equal(box.value,'Edited draft 日本語 live words')
  assert.equal(preview.hidden,true)
  assert.equal(countdown.hidden,false)
  for(let i=0;i<20&&!sent.length;i++)await delay(75)
  assert.deepEqual(sent,[[route(),'Edited draft 日本語 live words']])
})
