import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {createSound,mouthAt} from '../web/sound.js'

const primary='sil aa aa oh E RR ih ou oh aa oh aa aa RR nn SS CH TH FF DD kk PP'.split(' ')
const pose=(id,t=.12)=>mouthAt({seconds:.32,shapes:[[0,0],[.1,id],[.2,0]]},t)?.shapes||{}
const fixtures=new URL('../../../share/voice/',import.meta.url)
const pcm=(data,sampleRate=22050)=>({getChannelData:()=>data,sampleRate,duration:data.length/sampleRate})

test('all SAPI targets, silence, energy and complete seals',()=>{
  for(let id=0;id<22;id++){
    const shapes=pose(id)
    if(id)assert.ok(shapes['viseme_'+primary[id]]>0,JSON.stringify(shapes))
    else assert.deepEqual(shapes,{})
    for(const w of Object.values(shapes))assert.ok(w>=0&&w<=1)
  }
  assert.deepEqual(pose(21),{viseme_PP:1})
  const line={seconds:1,shapes:[[0,2],[.2,21],[.24,8],[.51,0]]}
  const a=mouthAt(line,.16).shapes
  assert.ok(a.viseme_aa>0&&a.viseme_PP>0)
  const level=v=>mouthAt(line,.08,pcm(new Float32Array(22050).fill(v))).shapes.jawOpen
  assert.ok(level(0)<level(.04)&&level(.04)<level(.15)&&level(.15)<.10)
  assert.equal(mouthAt(line,.8),null)
  assert.equal(mouthAt(line,-.01),null)
  assert.equal(mouthAt(line,1),null)
  assert.equal(mouthAt(null,.05),null)
})

// The recordings are shared test inputs, not shipped with the world.
test('recorded SAPI events against real WAV sample positions',{skip:!existsSync(fixtures)},t=>{
  const files=readdirSync(fixtures).filter(x=>x.endsWith('.json'))
  assert.ok(files.length)
  let worst=0,transitions=0,seals=0
  for(const file of files){
    const {events,bytes}=JSON.parse(readFileSync(new URL(file,fixtures)))
    const wav=readFileSync(new URL(file.replace('.json','.wav'),fixtures))
    const audio=pcm(Float32Array.from(new Int16Array(wav.buffer,wav.byteOffset+44,bytes/2),x=>x/32768))
    assert.equal(wav.readUInt32LE(24),audio.sampleRate)
    assert.equal(wav.length,bytes+44)
    const raw=events.filter(e=>e[0]==='viseme')
    const line={seconds:audio.duration,shapes:raw.map(e=>[Number(e[2])/44100,e[6]])}
    for(const [i,e] of raw.entries()){
      const at=Number(e[2])/2/audio.sampleRate,id=e[6],prev=raw[i-1]?.[6]||0
      const mid=at+e[3]/2000
      if(id===21){
        assert.deepEqual(mouthAt(line,mid,audio)?.shapes,{viseme_PP:1},file+' '+at)
        // A centre sample alone could pass despite viewers missing the seal.
        for(const hz of [30,60,120])for(let phase=0;phase<10;phase++){
          const frame=(Math.ceil(at*hz-phase/10)+phase/10)/hz
          assert.ok(mouthAt(line,frame,audio)?.shapes.viseme_PP>=.98,file+' '+frame)
        }
        seals++
      }
      if(primary[id]===primary[prev])continue
      const key='viseme_'+primary[id||prev]
      const threshold=pose(id||prev)[key]*.5
      for(const fps of [30,60,120]){
        // Start after the preceding centre so a repeated syllable cannot
        // satisfy this one. Check independent display frames, not ideal times.
        const since=at-(raw[i-1]?.[3]||0)/2000
        let frame=Math.ceil(since*fps)
        for(;frame/fps<=at+.08;frame++){
          const weight=mouthAt(line,frame/fps,audio)?.shapes[key]||0
          if(id?weight>=threshold:weight<=threshold)break
        }
        const error=Math.abs(frame/fps-at)
        assert.ok(error<=.08,`${file} ${at}s id ${id} ${fps} Hz error ${error}`)
        worst=Math.max(error,worst);transitions++
      }
    }
  }
  t.diagnostic(`${files.length} WAVs, ${transitions} transitions, max ${(1000*worst).toFixed(2)} ms, ${seals} closures`)
})

const settle=()=>new Promise(resolve=>setImmediate(resolve))
function fakeAudio(){
  const sources=[]
  const gain=()=>({connect(){},gain:{cancelScheduledValues(){},setTargetAtTime(){}}})
  const ac={
    state:'running',currentTime:2,sampleRate:22050,outputLatency:.08,baseLatency:.02,
    createDynamicsCompressor:()=>({threshold:{},ratio:{},connect(){}}),
    createGain:gain,createConvolver:gain,createStereoPanner:()=>({pan:{},connect(){}}),
    createBuffer:()=>({getChannelData:()=>new Float32Array(1)}),
    createBufferSource(){
      const src={connect(){},start(...args){this.args=args},stop(){this.stopped=true}}
      sources.push(src)
      return src
    },
    async decodeAudioData(){return pcm(new Float32Array(22050).fill(.09))}
  }
  return {ac,sources}
}

test('caption clock, delayed decode, output latency, pause, mute, seek and handover',async t=>{
  const {ac,sources}=fakeAudio(),requests=[]
  const old=globalThis.AudioContext
  globalThis.AudioContext=class{constructor(){return ac}}
  t.after(()=>{if(old)globalThis.AudioContext=old;else delete globalThis.AudioContext})
  const timeline={seconds:1,shapes:[[0,0],[.1,21],[.21,8],[.32,18],[.5,0]]}
  let release
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url)
    if(url.includes('old.wav'))await new Promise(resolve=>{release=resolve})
    return {ok:true,json:async()=>timeline,arrayBuffer:async()=>new ArrayBuffer(1)}
  })
  const sound=createSound('a & b'),s={time:76,session:'A',people:{},caption:{who:'Nia',key:'old',id:1,elapsed:.13}}
  sound.update(s);await settle()
  assert.equal(sound.running,false)
  assert.deepEqual(requests,['/voice/old.json?k=a%20%26%20b'])
  assert.equal(sound.mouth('Nia').shapes.viseme_PP,1)
  assert.equal(sound.mouth('Leo'),null)
  sound.start();sound.update(s)
  s.caption={who:'Leo',key:'new',id:2,elapsed:.14}
  sound.update(s);await settle();sound.update(s)
  assert.deepEqual(sources[0].args,[2,.14])
  release();await settle();sound.update(s)
  assert.equal(sources.length,1)
  assert.equal(sound.mouth('Nia'),null)
  ac.currentTime=2.10;s.caption.elapsed=.24;sound.update(s)
  assert.equal(sound.mouth('Leo').shapes.viseme_PP,1)
  ac.getOutputTimestamp=()=>({contextTime:2.10,performanceTime:performance.now()})
  assert.ok(sound.mouth('Leo').shapes.viseme_oh>.6)
  s.paused=true;sound.update(s);assert.ok(sources[0].stopped)
  ac.currentTime=3
  assert.ok(sound.mouth('Leo').shapes.viseme_oh>.6)
  s.paused=false;sound.update(s)
  assert.deepEqual(sources[1].args,[3,.24])
  sources[0].onended();assert.equal(sources[1].stopped,undefined)
  sound.set('master',0);s.caption.elapsed=.36;sound.update(s)
  assert.ok(sources[1].stopped)
  assert.equal(sound.mouth('Leo').shapes.viseme_FF,pose(18).viseme_FF)
  s.caption={who:'Nia',id:3,key:'third',at:75.87,until:76.5}
  sound.update(s);await settle()
  assert.equal(sound.mouth('Nia').shapes.viseme_PP,1)
  assert.equal(sound.mouth('Leo'),null)
  sound.set('master',1);ac.state='suspended';sound.update(s)
  assert.equal(sources.length,2)
  s.time=77;ac.state='running';sound.update(s)
  assert.equal(sound.mouth('Nia'),null)
  assert.equal(sources.length,2)
  s.caption=null;sound.update(s)
  assert.equal(sound.mouth('Nia'),null)
})
