import test from 'node:test'
import assert from 'node:assert/strict'
import {createMic} from '../web/mic.js'
import {createSound} from '../web/sound.js'
import {readFileSync} from 'node:fs'
import {createQuick} from '../web/quickturn.js'
import {createPlaces} from '../web/turnplaces.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))

// Measured in a real browser: a microphone opened with echo removal while the game plays any sound spoils his
// first seconds (4 to 6 of 12 sentences right, 0 to 1 while a resident talks); without it 12 of 12.
test('the held key opens its microphone without echo removal',async t=>{
  const asked=[],old=Object.getOwnPropertyDescriptor(globalThis,'navigator'),recorder=globalThis.MediaRecorder
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{async getUserMedia(q){asked.push(q);return {getTracks:()=>[]}}}}})
  globalThis.MediaRecorder=class extends EventTarget{constructor(){super();this.state='inactive';this.mimeType=''}start(){this.state='recording'}stop(){this.state='inactive';this.onstop?.()}}
  t.after(()=>{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;globalThis.MediaRecorder=recorder})
  const mic=createMic({api:async()=>({}),button:{},done(){},fail(){},state(){}})
  await mic.start();mic.stop();await tick()
  assert.equal(asked.length,1)
  assert.equal(asked[0].audio.echoCancellation,false)
  assert.equal(asked[0].audio.noiseSuppression,true)
})

test('the game goes down while he speaks and comes back to his own volume',t=>{
  const gains=[],node=()=>{const set=[];const g={connect(){},gain:{value:1,cancelScheduledValues(){},setTargetAtTime(v){set.push(v)}},set};gains.push(g);return g}
  const ac={state:'running',currentTime:0,sampleRate:8000,createDynamicsCompressor:()=>({connect(){}}),createGain:node,createConvolver:node,
    createBuffer:(c,n)=>({getChannelData:()=>new Float32Array(n)}),createStereoPanner:()=>({pan:{},connect(){}}),createBufferSource:()=>({connect(){},start(){},stop(){}})}
  const old=globalThis.AudioContext
  globalThis.AudioContext=class{constructor(){return ac}}
  t.after(()=>{if(old)globalThis.AudioContext=old;else delete globalThis.AudioContext})
  const sound=createSound('k',{master:.5})
  sound.quiet(true);sound.quiet(false)          // before the sound is on: nothing breaks
  sound.start()
  const out=gains[0].set,last=()=>+out.at(-1).toFixed(3)
  assert.equal(last(),.5)
  sound.quiet(true);assert.equal(last(),.05)
  sound.set('master',.8);assert.equal(last(),.08)
  sound.quiet(false);assert.equal(last(),.8)
  sound.set('master',0);sound.quiet(true);assert.equal(last(),0)
})

test('the page turns the game down only while the microphone is opening or on',()=>{
  const page=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
  assert.match(page,/state\(v\)\{const now=v==='opening'\|\|v==='on';sound\.quiet\?\.\(now\);if\(v!=='off'\)room\?\.send\('speaking',now\)/)
})

test('while he speaks nobody starts a thought of their own, and his words still get a place',async()=>{
  let at=0
  const quick=createQuick({minds:{Nia:{},Leo:{}},people:{},time:0},{now:()=>at}),places=createPlaces({size:()=>2,now:()=>at,spare:quick.spare})
  const got=[],ask=(n,rank)=>places.enter({n,rank,alive:()=>true}).ready.then(()=>got.push(n))
  quick.speaking(true);ask('Leo',2);await tick();assert.deepEqual(got,[])
  at=5;quick.speaking(false);places.pump();await tick();assert.deepEqual(got,[],'his words are being written down')
  ask('Nia',0);await tick();assert.deepEqual(got,['Nia'])
  at=10.9;places.pump();await tick();assert.deepEqual(got,['Nia'])
  at=11.1;places.pump();await tick();assert.deepEqual(got,['Nia','Leo'],'no words came: life goes on')
  places.reset();quick.speaking(true);ask('Leo',2);await tick();assert.equal(got.length,2)
  at=72;places.pump();await tick();assert.equal(got.length,3,'a key that is never let go does not stop them for ever')
})

test('failed or cancelled held input does not reserve a whole minute of thinking time',async t=>{
  const {runInNewContext}=await import('node:vm')
  const old=Object.getOwnPropertyDescriptor(globalThis,'navigator'),oldRecorder=globalThis.MediaRecorder
  let open,recorder,at=0
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia:()=>open()}}})
  globalThis.MediaRecorder=class{
    constructor(){recorder=this}
    start(){this.state='recording';this.onstart()}
    stop(){this.state='inactive';this.onstop()}
  }
  t.after(()=>{
    if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator
    if(oldRecorder)globalThis.MediaRecorder=oldRecorder;else delete globalThis.MediaRecorder
  })
  const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
  const start=source.indexOf('const sendSpoken=createSpokenSend('),end=source.indexOf("$('spoken-live').addEventListener",start)
  assert.ok(start>0&&end>start)
  const quick=createQuick({minds:{},time:0},{now:()=>at}),button={dataset:{}},signals=[],volume=[]
  const mic=runInNewContext(source.slice(start,end)+'\nmic',{
    createMic,createSpokenSend:()=>()=>{},$:()=>button,target(){},speechRoute(){},liveMic:{pushToTalk(){}},
    sound:{quiet:on=>volume.push(on)},line:{state(){},showLive(){},fail(){}},prefs:{liveMic:false},
    room:{api:async()=>({}),send:(key,on)=>{assert.equal(key,'speaking');signals.push(on);quick.speaking(on)}}
  })
  function released(){
    assert.equal(button.dataset.state,'off')
    assert.equal(volume.at(-1),false)
    assert.equal(signals.at(-1),false)
    at+=6.01
    assert.equal(quick.spare(),0)
    mic.stop()
    assert.equal(quick.spare(),0,'extra key release while off cannot renew writing time')
  }
  open=async()=>{throw Object.assign(Error(),{name:'NotAllowedError'})}
  await mic.start()
  released()
  let resolve,stopped=0
  const stream={getTracks:()=>[{stop(){stopped++}}]}
  open=()=>new Promise(done=>resolve=done)
  const pending=mic.start()
  assert.equal(quick.spare(),Infinity)
  mic.stop()
  released()
  resolve(stream)
  await pending
  assert.equal(stopped,1)
  open=async()=>stream
  await mic.start()
  assert.equal(quick.spare(),Infinity)
  recorder.onerror({error:Error('interrupted')})
  released()
  assert.equal(stopped,2)

  // Denied ownership must never announce speech. Once admitted, reserve the turn
  // before the OS permission prompt can take any time.
  signals.length=0
  let asked=0
  open=async()=>{asked++;assert.equal(quick.spare(),Infinity);return stream}
  navigator.locks={request:async(_name,_options,run)=>run(null)}
  await mic.start()
  assert.deepEqual(signals,[])
  assert.equal(asked,0)
  navigator.locks.request=async(_name,_options,run)=>run({})
  await mic.start()
  assert.equal(asked,1)
  assert.equal(signals[0],true)
  assert.equal(button.dataset.state,'on')
  // The old recorder can finish while the next lock callback is still pending.
  const previous=recorder
  previous.stop=()=>{previous.state='inactive'}
  mic.stop();await tick()
  assert.equal(stopped,3)
  signals.length=0
  let deny
  navigator.locks.request=(_name,_options,run)=>new Promise(resolve=>{deny=()=>resolve(run(null))})
  const waiting=mic.start();await tick()
  previous.onstop();await tick()
  deny();await waiting
  assert.equal(asked,1)
  assert.equal(signals.includes(true),false)
  assert.equal(button.dataset.state,'off')
})
