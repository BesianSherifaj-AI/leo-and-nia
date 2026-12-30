import assert from 'node:assert/strict'
import {createPlaybackEcho} from '../web/micecho.js'

let now=1000, requests=0
class Context {
  state='running'
  get currentTime(){return now/1000}
  getOutputTimestamp(){return {performanceTime:now,contextTime:now/1000}}
  async decodeAudioData(wav){return wav.buffer}
}
class Source {
  constructor(buffer){this.context=context;this.buffer=buffer}
  start(){this.started=true}
  stop(){this.stopped=true}
}
const context=new Context()
const sampleRate=16000
const data=Float32Array.from({length:sampleRate*3},(_,i)=>i<sampleRate?.25:.5)
const buffer={sampleRate,length:data.length,duration:3,numberOfChannels:1,getChannelData:()=>data}
const localFetch=async ()=>{requests++;return {ok:true,arrayBuffer:async ()=>({buffer})}}
const env={fetch:localFetch,BaseAudioContext:Context,AudioBufferSourceNode:Source,performance:{now:()=>now}}
const initialStart=Source.prototype.start, initialDecode=Context.prototype.decodeAudioData
const tap=createPlaybackEcho(env)
const other=createPlaybackEcho(env)

const noise=await env.fetch('/ambient.wav')
new Source(await context.decodeAudioData(await noise.arrayBuffer())).start()
assert.equal(tap.frame(now),null)
const clip=await env.fetch('/voice/leo.wav?test')
const source=new Source(await context.decodeAudioData(await clip.arrayBuffer()))
source.start(1.256,1)
assert.equal(source.started,true)
assert.deepEqual(tap.voices(),[[1256,3256]])
assert.equal(requests,2)
assert.equal(tap.frame(1000),null)

now=1512
const first=tap.frame(now)
assert.equal(first.length,48)
assert.deepEqual([...first.slice(0,32)],Array(32).fill(0))
// The scheduled one-second skip starts on the louder section of the same clip.
assert.deepEqual([...first.slice(-16)],Array(16).fill(241))
source.stop(1.640)
assert.deepEqual(tap.voices(),[[1256,1640]])
now=1768
const second=tap.frame(now)
assert.deepEqual([...second.slice(-16)],Array(8).fill(241).concat(Array(8).fill(0)))
const combined=tap.header([first,second])
assert.equal(combined,'00'.repeat(32)+'f1'.repeat(24)+'00'.repeat(8))
assert.equal(tap.header([null,null]),'')
assert.equal(tap.header(Array(7).fill(first)),'')

tap.close()
assert.equal(tap.frame(now),null)
assert.notEqual(env.fetch,localFetch)
assert.ok(other.frame(now))
now=4000
assert.equal(other.frame(now),null)
other.close()
assert.equal(env.fetch,localFetch)
assert.equal(Source.prototype.start,initialStart)
assert.equal(Context.prototype.decodeAudioData,initialDecode)
assert.equal(createPlaybackEcho({}).frame(now),null)
console.log('Playback reference tests passed')
