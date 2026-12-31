import test from 'node:test'
import assert from 'node:assert/strict'
import {bindLiveMic,createLiveCapture} from '../web/mic.js'

const idle=()=>new Promise(resolve=>setImmediate(resolve))
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))

function audio(t){
  let node,source,context,stopped=0,permission=()=>Promise.resolve(stream)
  const track=Object.assign(new EventTarget(),{stop(){stopped++},getSettings(){return {echoCancellation:false}}})
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  const navigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(options){
    assert.deepEqual(options.audio.echoCancellation,{exact:true})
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
    constructor(_context,_name,options){assert.equal(options.processorOptions.samples,2048);node=this}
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

test('capture corrects without waiting for a delayed partial and releases the stream',async t=>{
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
  assert.equal(requests.filter(([phase])=>phase==='final').length,1)
  assert.deepEqual(heard.map(args=>args.slice(0,4)),[[1,'The final words',['Current resident line'],true]])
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

test('a final sentence survives closing its microphone',async t=>{
  const browser=audio(t),heard=[]
  let release
  const capture=createLiveCapture({
    async request(phase){if(phase==='activity')return {speech:true};return new Promise(resolve=>{release=resolve})},
    caption:()=>[],onSpeech:()=>1,onWords:(...args)=>heard.push(args),onQuiet(){},state(){},fail:assert.fail
  })
  await capture.start()
  for(const value of [1,1,1,0,0])await browser.frame(value)
  capture.stop()
  assert.equal(browser.stopped,1)
  release({text:'kept final sentence'})
  await idle();await idle()
  assert.equal(heard[0][1],'kept final sentence')
})

test('closing the microphone keeps queued PCM under the final request limit',async t=>{
  const browser=audio(t),sizes=[]
  let checks=0,release
  const capture=createLiveCapture({early:false,
    async request(phase,body){
      if(phase==='activity')return ++checks===48?new Promise(resolve=>{release=resolve}):{speech:true}
      sizes.push(body.size);return {text:'final sentence'}
    },
    caption:()=>[],onSpeech:()=>1,onWords(){},onQuiet(){},state(){},fail:assert.fail
  })
  await capture.start()
  for(let i=0;i<56;i++)await browser.frame(1)
  capture.stop()
  release({speech:true})
  await idle()
  assert.deepEqual(sizes,[48*8192])
})

test('a failed final after closing gets a plain message',async t=>{
  const browser=audio(t),heard=[],issues=[]
  let reject
  const capture=createLiveCapture({
    async request(phase){if(phase==='activity')return {speech:true};return new Promise((_,no)=>{reject=no})},
    caption:()=>[],onSpeech:()=>1,onWords:(...args)=>heard.push(args),onQuiet(){},state(){},fail:assert.fail,
    onIssue:message=>issues.push(String(message))
  })
  await capture.start()
  for(const value of [1,1,1])await browser.frame(value)
  capture.stop()
  reject(Error('technical failure'))
  await idle();await idle()
  assert.match(issues[0],/I lost your last sentence/)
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
  assert.match(String(messages[0]),/may not use the microphone/)
})

test('microphone permission starts during warmup and packets wait for Silero',async t=>{
  const browser=audio(t),states=[]
  let prepared
  const permission=browser.defer()
  const capture=createLiveCapture({request:assert.fail,caption:()=>[],onSpeech:assert.fail,
    onWords:assert.fail,onQuiet:assert.fail,state:value=>states.push(value),fail:assert.fail,
    warm:()=>new Promise(resolve=>{prepared=resolve})})
  const start=capture.start(),grant=await permission
  grant()
  await idle()
  assert.equal(browser.node,undefined)
  assert.deepEqual(states,['opening'])
  prepared()
  await start
  assert.ok(browser.node)
  assert.deepEqual(states,['opening','on'])
  capture.stop()
})

test('studio displays the installer message even if permission is still pending',async t=>{
  const browser=audio(t),messages=[]
  const doc=Object.assign(new EventTarget(),{hidden:false,activeElement:null})
  const win=new EventTarget()
  globalThis.document=doc
  globalThis.addEventListener=win.addEventListener.bind(win)
  t.after(()=>{delete globalThis.document;delete globalThis.addEventListener})
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    assert.equal(url,'/api/listening')
    assert.equal(signal.aborted,false)
    return Response.json({error:'Run py -3.11 -X utf8 egg/listen_fetch.py'},{status:424})
  })
  const button={dataset:{},setAttribute(name,value){this[name]=value}}
  const permission=browser.defer()
  const live=bindLiveMic({key:'test-key',room:()=>null,box:new EventTarget(),button,
    preview:{firstElementChild:{},lastElementChild:{}},countdown:{},
    form:{requestSubmit:assert.fail},route:()=>'',prefs:{liveMic:false},
    save(){},refresh(){},caption:()=>[],notify:message=>messages.push(message),locks:null,
    makeRoom:()=>({state:{clear:false,found:false,delay:0,windows:0},start(){},stop(){},reset(){}})})
  live.connection(true)
  live.set(true)
  const grant=await permission
  await idle()
  assert.deepEqual(messages,['Run py -3.11 -X utf8 egg/listen_fetch.py'])
  assert.equal(button['aria-checked'],'false')
  assert.equal(browser.node,undefined)
  grant()
  await idle()
  assert.equal(browser.stopped,1)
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
  globalThis.currentTime=3
  globalThis.sampleRate=16000
  t.after(()=>{delete globalThis.currentTime;delete globalThis.sampleRate})
  const short=new Processor({processorOptions:{samples:2048}})
  short.process([[samples.subarray(0,2048)]])
  assert.equal(short.message.pcm.byteLength,4096)
  assert.equal(short.message.end,3.128)
})

test('studio binding merges into the existing input without sending after silence',async t=>{
  const browser=audio(t)
  const doc=Object.assign(new EventTarget(),{hidden:false,activeElement:null})
  const win=new EventTarget()
  globalThis.document=doc
  globalThis.addEventListener=win.addEventListener.bind(win)
  t.after(()=>{delete globalThis.document;delete globalThis.addEventListener})
  t.mock.method(globalThis,'fetch',async(url,{body,signal,headers})=>{
    assert.equal(signal.aborted,false)
    const path=new URL(url,'http://localhost')
    if(path.pathname==='/api/listening'){
      assert.deepEqual(JSON.parse(body),{live:true,lang:''})
      return Response.json({vad:true})
    }
    const query=path.searchParams
    assert.equal(query.get('v'),'2')
    const phase=query.get('phase')
    if(phase==='activity')assert.equal(query.get('timing'),'1')
    if(phase==='final'){
      assert.equal(query.has('hint'),false)
      assert.equal(decodeURIComponent(headers['X-Room-Words']),'apple,ball')
    }
    const result=phase==='activity'?{speech:new Uint8Array(await body.arrayBuffer()).at(-1)===1}:
      {text:phase==='partial'?'live wor':'live words',language:'en'}
    return Response.json(result)
  })
  const box=Object.assign(new EventTarget(),{value:'My draft',selectionStart:2,selectionEnd:4,
    selectionDirection:'backward',maxLength:1800,scrollLeft:0,
    setSelectionRange(start,end,direction){assert.deepEqual([start,end,direction],[2,4,'backward'])}})
  const button={dataset:{},setAttribute(){}},preview={firstElementChild:{},lastElementChild:{}}
  const countdown={style:{setProperty(){}}}
  const route=()=>JSON.stringify(['Leo',true])
  const sent=[]
  const live=bindLiveMic({key:'test-key',room:()=>({s:{items:{apple:{},ball:{},'custom-label':{}}}}),box,button,preview,countdown,route,
    form:{requestSubmit(){sent.push([route(),box.value]);box.value='';live.sent()}},
    prefs:{liveMic:false,liveMicDelay:1000},save(){},refresh(){},caption:()=>[],notify:assert.fail,
    locks:null,makeRoom:()=>({state:{clear:false,found:false,delay:0,windows:0},start(){},stop(){},reset(){}})})
  t.after(()=>live.set(false))
  live.connection(true)
  live.set(true)
  live.talked()
  await idle()
  for(const value of [0,1,1])await browser.frame(value)
  assert.equal(preview.hidden,true)
  assert.equal(box.value,'My draft')
  box.value='Edited draft'
  box.dispatchEvent(new Event('input'))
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
  assert.deepEqual(sent,[])
  assert.equal(box.value,'Edited draft 日本語 live words')
  assert.equal(countdown.hidden,true)
})
