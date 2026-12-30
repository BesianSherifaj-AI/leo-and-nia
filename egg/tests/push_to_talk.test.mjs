import test from 'node:test'
import assert from 'node:assert/strict'
import {createMic} from '../web/mic.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
function fixture(t){
  let recorder
  const grants=[],recorders=[],timers=[]
  let stopped=0
  const oldNav=Object.getOwnPropertyDescriptor(globalThis,'navigator'),oldRecorder=globalThis.MediaRecorder
  const oldSetTimeout=globalThis.setTimeout,oldClearTimeout=globalThis.clearTimeout
  globalThis.setTimeout=(fn,ms)=>{const timer={fn,ms,cleared:false};timers.push(timer);return timer}
  globalThis.clearTimeout=timer=>{if(timer)timer.cleared=true}
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:()=>new Promise(resolve=>{grants.push(()=>resolve({getTracks:()=>[{stop(){stopped++}}]}))})}}})
  globalThis.MediaRecorder=class extends EventTarget{
    constructor(stream){super();this.stream=stream;this.state='inactive';this.mimeType='audio/webm';recorder=this;recorders.push(this)}
    start(){this.state='recording'}
    stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['x'])});this.onstop?.()}
  }
  t.after(()=>{if(oldNav)Object.defineProperty(globalThis,'navigator',oldNav);else delete globalThis.navigator;globalThis.MediaRecorder=oldRecorder;globalThis.setTimeout=oldSetTimeout;globalThis.clearTimeout=oldClearTimeout})
  const states=[],failures=[],done=[],requests=[]
  const button={}
  let releases=[]
  const api=(phase,blob)=>{
    if(phase==='listening')return Promise.resolve()
    requests.push(blob)
    return new Promise((resolve,reject)=>releases.push({resolve,reject}))
  }
  let marks=0
  const mic=createMic({api,button,mark:()=>`m${++marks}`,state:v=>states.push(v),fail:e=>failures.push(e),done:(...args)=>done.push(args)})
  return {mic,button,states,failures,done,requests,release(index=grants.length-1){grants[index]()},startEvent(target=recorder){target.dispatchEvent(new Event('start'))},get recorder(){return recorder},get recorders(){return recorders},get timers(){return timers},get releases(){return releases},get stopped(){return stopped}}
}

test('on waits for the recorder start event and releasing before open fails',async t=>{
  const f=fixture(t)
  const starting=f.mic.start();await tick()
  assert.equal(f.states.at(-1),'opening');f.release();await starting
  assert.equal(f.states.at(-1),'opening');f.startEvent()
  assert.equal(f.states.at(-1),'on')
  f.mic.stop();await tick()
  assert.equal(f.states.at(-1),'writing')
  const early=fixture(t),pending=early.mic.start();await tick();early.mic.stop();early.release();await pending
  assert.match(String(early.failures[0]),/let go before the microphone was open/)
  assert.equal(early.states.at(-1),'off')
})

test('quick recordings transcribe one at a time and return in speaking order with marks',async t=>{
  const f=fixture(t)
  const first=f.mic.start();await tick();f.release();await first;f.startEvent()
  f.mic.stop();await tick()
  const second=f.mic.start();await tick();f.release();await second;f.startEvent()
  f.mic.stop();await tick()
  assert.equal(f.requests.length,1)
  f.releases[0].resolve({text:'first'});await tick();await tick()
  assert.equal(f.requests.length,2)
  f.releases[1].resolve({text:'second'});await tick()
  assert.deepEqual(f.done.map(x=>[x[0],x[2]]),[['first','m1'],['second','m2']])
  assert.equal(f.states.at(-1),'off')
})

test('a failed request does not block the next and empty results explain clearly',async t=>{
  const f=fixture(t)
  for(let i=0;i<2;i++){const p=f.mic.start();await tick();f.release();await p;f.startEvent();f.mic.stop();await tick()}
  f.releases[0].reject(Error('first failed'));await tick();await tick()
  f.releases[1].resolve({text:''});await tick()
  assert.equal(f.failures[0],'first failed')
  assert.match(String(f.failures[1]),/could not make that out/)
})

test('a recorder error ends the capture and releases its microphone',async t=>{
  const f=fixture(t),pending=f.mic.start();await tick();f.release();await pending;f.startEvent()
  f.recorder.dispatchEvent(Object.assign(new Event('error'),{error:Error('device error')}))
  assert.equal(f.stopped,1)
  assert.equal(f.states.at(-1),'off')
  assert.equal(f.failures.at(-1),'device error')
})

test('mark is captured on press, before permission resolves',async t=>{
  const f=fixture(t),pending=f.mic.start()
  assert.equal(f.done.length,0)
  f.release();await pending;f.startEvent();f.mic.stop()
  f.releases[0].resolve({text:'captured'})
  await tick()
  assert.equal(f.done[0][2],'m1')
})

test('a recorder start exception releases the stream',async t=>{
  const f=fixture(t),pending=f.mic.start();await tick()
  globalThis.MediaRecorder.prototype.start=()=>{throw Error('start failed')}
  f.release()
  await pending
  assert.equal(f.stopped,1)
  assert.match(String(f.failures.at(-1)),/start failed/)
})

test('an ended recording clears its timeout before the next recording',async t=>{
  const f=fixture(t),first=f.mic.start();await tick();f.release();await first;f.startEvent()
  const stale=f.timers.at(-1)
  f.recorder.onstop()
  const second=f.mic.start();await tick();f.release();await second;f.startEvent()
  stale.fn()
  assert.equal(f.recorder.state,'recording')
  f.mic.stop()
})

test('a second press opens a fresh permission request while the first is pending',async t=>{
  const f=fixture(t),first=f.mic.start();await tick()
  f.mic.stop()
  const second=f.mic.start();await tick()
  f.release(0);await first
  assert.equal(f.stopped,1)
  f.release(1);await second
  assert.equal(f.recorders.length,1)
  f.mic.stop()
  assert.equal(f.stopped,2)
})

test('pressing again at once opens the next recording while the last one still ends',async t=>{
  const f=fixture(t)
  const first=f.mic.start();await tick();f.release();await first;f.startEvent()
  const old=f.recorder;let ended
  old.stop=()=>{old.state='inactive';ended=()=>{old.ondataavailable({data:new Blob(['x'])});old.onstop()}}
  f.mic.stop();assert.equal(f.states.at(-1),'writing')
  const second=f.mic.start();await tick();assert.equal(f.states.at(-1),'opening')
  f.release();await second;f.startEvent();assert.equal(f.states.at(-1),'on')
  ended();await tick();assert.equal(f.requests.length,1);assert.equal(f.states.at(-1),'on')
  f.releases[0].resolve({text:'first'});await tick()
  f.mic.stop();await tick();f.releases[1].resolve({text:'second'});await tick()
  assert.deepEqual(f.done.map(d=>[d[0],d[2]]),[['first','m1'],['second','m2']]);assert.equal(f.states.at(-1),'off')
})

test('a recorder stop exception and its late events cannot hold or release the next recording',async t=>{
  const f=fixture(t),first=f.mic.start()
  f.release();await first;f.startEvent()
  const old=f.recorder
  old.stop=()=>{throw Error('device lost')}
  f.mic.stop()
  assert.equal(f.failures.at(-1),'device lost')
  assert.equal(f.stopped,1)
  const second=f.mic.start()
  f.release();await second;f.startEvent()
  old.onstop();old.onerror({error:Error('late error')})
  assert.equal(f.requests.length,0)
  assert.equal(f.stopped,1)
  assert.equal(f.states.at(-1),'on')
  f.mic.stop()
  assert.equal(f.requests.length,1)
  assert.equal(f.stopped,2)
})
