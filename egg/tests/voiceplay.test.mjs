import test from 'node:test'
import assert from 'node:assert/strict'
import {acoustics,createVoice,mouthAt,trimGain} from '../web/voiceplay.js'
import {createWorld} from '../web/engine.js'
import {createSpeech} from '../web/speech.js'
import {createLife} from '../web/life.js'
import {step as express} from '../web/express.js'

const settle=()=>new Promise(resolve=>setImmediate(resolve))
const first={seconds:.62,words:[[.02,0,3]],shapes:[[0,21],[.2,2],[.58,0]],next:'second'}
const second={seconds:.55,words:[[.01,4,3]],shapes:[[0,18],[.2,7],[.53,0]]}

test('word-bound gesture waits for the second audio part and the next ready speaker gets the floor',async t=>{
  const s=createWorld()
  s.people.You.away=true
  let release
  const speech=createSpeech(s,async(_,q)=>q.continuation?new Promise(resolve=>release=resolve):
    {ok:true,timeline:structuredClone(q.who==='Leo'?first:second)})
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak})
  const advance=()=>{speech.step(.01);express(s,.01);s.time+=.01;life.step(.01)}
  const by={express:[{at:2,moves:[{part:'jaw open',amount:.5}],seconds:.4,look:[],left:[],right:[]}]}
  life.tell('Leo','One two',null,by)
  life.tell('Nia','Now')
  await settle();life.step(0)
  for(let i=0;i<40;i++)advance()
  assert.equal(s.caption.who,'Leo')
  assert.ok(!s.people.Leo.face.v.jawOpen)
  release({ok:true,timeline:structuredClone(second)})
  await settle()
  for(let i=0;i<26;i++)advance()
  assert.deepEqual(speech.caption().word,[4,3])
  assert.equal(speech.mouth('Leo').shapes.viseme_FF,1)
  assert.ok(s.people.Leo.face.v.jawOpen>0)
  for(let i=0;i<100&&s.caption.who==='Leo';i++)advance()
  assert.equal(s.caption.who,'Nia')
  const gap=s.time-(.62+.53)
  assert.ok(gap>=.2&&gap<=.5)
  t.diagnostic('ready speaker gap '+gap.toFixed(3)+' s from last phoneme, 10 ms simulation steps')
})

test('camera movement, glass, fast contact, pre-rounding and loudness',async()=>{
  const p={x:2,z:0},r=[1,0,0]
  const close=acoustics(p,{x:1,z:0,y:1.5},r),glass=acoustics(p,{x:10,z:0,y:1.5},r)
  assert.ok(close.wet>0&&close.pan>0&&glass.pan<0&&glass.wet===0&&glass.hz<4000&&glass.gain<close.gain)
  assert.equal(acoustics({x:15,z:0},{x:12,z:0},r).wet,0)
  const clip={seconds:.3,phones:[[0,1,'ə',0,.3],[.11,8,'o',2,.8],[.20,21,'m',0,.1],[.24,6,'i',1,.6]]}
  assert.ok(mouthAt(clip,.085).shapes.viseme_ou>0)
  assert.deepEqual(mouthAt(clip,.215).shapes,{viseme_PP:1})
  const signal=Float32Array.from({length:24000},(_,i)=>.08*Math.sin(2*Math.PI*1000*i/24000))
  const gain=await trimGain({sampleRate:24000,getChannelData:()=>signal})
  assert.ok(Math.abs(20*Math.log10(gain*.08/Math.SQRT2)+16)<.25)
})

test('second clause scheduled on the same audio clock, all buses restore on cancellation',async t=>{
  const param=()=>({cancelScheduledValues(){},setTargetAtTime(v){this.value=v}})
  const gain=()=>({connect(){},gain:param()}),sources=[]
  const bus={voice:gain(),effects:gain(),piano:gain(),music:gain()},level={master:1,voice:1,effects:.8,piano:.7,music:.6}
  const ac={state:'running',currentTime:7,createGain:gain,createStereoPanner:()=>({pan:param(),connect(){}}),
    createBiquadFilter:()=>({Q:{},frequency:param(),connect(){}}),createDelay:()=>({delayTime:{},connect(){}}),
    createBufferSource:()=>{const s={connect(){},start(...args){this.args=args},stop(){this.stopped=true}};sources.push(s);return s},
    decodeAudioData:async duration=>({duration,sampleRate:24000,getChannelData:()=>new Float32Array(24000)})}
  t.mock.method(globalThis,'fetch',async url=>{
    const line=url.includes('second')?second:first
    return {ok:true,json:async()=>({...line,source:'en'}),arrayBuffer:async()=>line.seconds}
  })
  const voice=createVoice('key',level,()=>ac,bus)
  const s={session:'test',people:{Leo:{x:1,z:1}},caption:{key:'first',id:3,who:'Leo',elapsed:0,part:'The words playing'}}
  assert.deepEqual(voice.captions([s.caption]),[])
  voice.speech(s);await settle();voice.speech(s)
  assert.equal(sources.length,2)
  assert.deepEqual(sources[0].args,[7,0])
  assert.ok(Math.abs(sources[1].args[0]-7.62)<1e-6)
  assert.ok(bus.effects.gain.value<level.effects)
  ac.currentTime=7.68;s.caption.elapsed=.68;voice.speech(s)
  assert.equal(voice.mouth('Leo').shapes.viseme_FF,1)
  assert.deepEqual(voice.captions([s.caption]),['The words playing'])
  level.master=0
  assert.deepEqual(voice.captions([s.caption]),[])
  level.master=1
  s.caption=null;voice.speech(s)
  assert.deepEqual(voice.captions([s.caption]),[])
  assert.ok(sources.every(s=>s.stopped))
  for(const k of ['piano','music','effects'])assert.equal(bus[k].gain.value,level[k])
})
