import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createSound,mouthAt} from '../web/sound.js'
import {createFace} from '../web/face.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {Mesh,Vector3} from '../web/vendor/three.module.min.js'

const primary='sil aa aa oh E RR ih ou oh aa oh aa aa RR nn SS CH TH FF DD kk PP'.split(' ')
const pose=(id,t=.12)=>mouthAt({seconds:.32,shapes:[[0,0],[.1,id],[.2,0]]},t)?.shapes||{}
const fixtures=new URL('../../../share/voice/',import.meta.url)
const pcm=(data,sampleRate=22050)=>({getChannelData:()=>data,sampleRate,duration:data.length/sampleRate})
function fixtureAvailable(){
  const path=fileURLToPath(fixtures)
  if(process.permission?.has&&!process.permission.has('fs.read',path))return false
  try{return existsSync(path)&&readdirSync(path).some(x=>x.endsWith('.json'))}catch{return false}
}
const recordedFixtures=fixtureAvailable()

test('synthetic PCM onset versus rendered face at several frame rates',()=>{
  const sampleRate=22050,onset=.05,samples=new Float32Array(sampleRate*.30)
  for(let i=Math.floor(onset*sampleRate);i<samples.length;i++)samples[i]=.2
  const audio=pcm(samples,sampleRate),id=8,key='viseme_'+primary[id],target=pose(id)[key]*.5
  const line={seconds:audio.duration,shapes:[[0,0],[onset,id],[.22,0]]}
  let drawn=0;const face=createFace({bones:{},shape(k,w){if(k===key)drawn=w}})
  for(const fps of [24,30,60,120])for(let phase=0;phase<10;phase++){
    let frame=phase/10
    for(;frame/fps<.22;frame++){drawn=0;face.update({joints:{}},{alive:false,mouth:mouthAt(line,frame/fps,audio)});if(drawn>=target)break}
    assert.ok(Math.abs(frame/fps-onset)<=.045,`${fps} Hz phase ${phase}`)
  }
})

test('first audible PCM sample versus the rendered face channel',{skip:!recordedFixtures},t=>{
  let worst=0,count=0
  for(const file of readdirSync(fixtures).filter(x=>x.endsWith('.json'))){
    const {events,bytes}=JSON.parse(readFileSync(new URL(file,fixtures)))
    const wav=readFileSync(new URL(file.replace('.json','.wav'),fixtures))
    const samples=Float32Array.from(new Int16Array(wav.buffer,wav.byteOffset+44,bytes/2),x=>x/32768)
    const audio=pcm(samples),onset=samples.findIndex(x=>Math.abs(x)>.001)/audio.sampleRate
    const line={seconds:audio.duration,shapes:events.filter(e=>e[0]==='viseme').map(e=>[Number(e[2])/44100,e[6]])}
    const first=line.shapes.findIndex(e=>e[1])
    assert.ok(first>=0&&onset>=0,file+' missing gesture or audible sample')
    const [start,id]=line.shapes[first],key='viseme_'+primary[id],target=pose(id)[key]*(id===21?.98:.5)
    let drawn=0
    const face=createFace({bones:{},shape(k,w){if(k===key)drawn=w}})
    for(const fps of [30,60,120])for(let phase=0;phase<10;phase++){
      let frame=phase/10
      for(;frame/fps<.21;frame++){
        drawn=0
        face.update({joints:{}},{alive:false,mouth:mouthAt(line,frame/fps,audio)})
        if(drawn>=target)break
      }
      assert.ok(drawn>=target,file+' missing first gesture')
      let error=Math.abs(frame/fps-onset)
      if(id===21){
        // A 28 ms lead from silence can cross 98% up to 2.36 ms
        // before the callback. Require the first frame on or after
        // SAPI closure to be sealed, even if the approach already was.
        const end=line.shapes[first+1]?.[0]??line.seconds
        assert.ok(frame/fps>=start-.003&&frame/fps<=start+1/fps,file+' lip seal start')
        assert.ok(frame/fps<end,file+' missed initial seal')
        const sealed=at=>{
          drawn=0
          face.update({joints:{}},{alive:false,mouth:mouthAt(line,at,audio)})
          assert.ok(drawn>=target,file+' broken first seal')
        }
        if(frame/fps<start){frame++;sealed(frame/fps)}
        assert.ok(frame/fps<end,file+' late seal')
        error=Math.abs(frame/fps-onset)
        // Only a measured silent lead longer than the original tolerance
        // can need a later frame. The same seal must then span audio onset.
        if(onset-start>.040){
          assert.ok(onset<end,file+' audio outside initial closure')
          for(let f=frame+1;f/fps<=onset;f++){
            sealed(f/fps)
            error=Math.abs(f/fps-onset)
          }
          sealed(onset)
        }
      }
      assert.ok(error<=.040,`${file} at ${fps} Hz, error ${error}`)
      count++;worst=Math.max(worst,error)
    }
  }
  t.diagnostic(`${count} PCM-to-face onsets, worst ${(1000*worst).toFixed(2)} ms at -60 dBFS`)
})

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
  assert.ok(level(0)<level(.04)&&level(.04)<level(.15)&&level(.15)<level(.24)&&level(.24)<.10)
  assert.ok(pose(14).viseme_TH>0&&pose(14).viseme_TH<pose(17).viseme_TH/2)
  assert.ok(pose(14).viseme_nn>0&&!pose(17).viseme_nn)
  assert.ok(pose(7).viseme_ou>pose(8).viseme_ou&&pose(8).viseme_oh>0)
  assert.equal(mouthAt(line,.8),null)
  assert.equal(mouthAt(line,-.01),null)
  assert.equal(mouthAt(line,1),null)
  assert.equal(mouthAt(null,.05),null)
})

test('a fast vowel pair between lip seals survives a 30 Hz display',()=>{
  const line={seconds:.2,shapes:[[0,21],[.035,2],[.075,6],[.115,21],[.165,0]]}
  for(let phase=0;phase<100;phase++){
    const visible=[]
    for(let frame=phase/100;frame/30<line.seconds;frame++){
      const s=mouthAt(line,frame/30)?.shapes||{}
      if(s.viseme_PP>=.98)visible.push('seal')
      if(s.viseme_aa>=pose(2).viseme_aa/2)visible.push('aa')
      if(s.viseme_ih>=pose(6).viseme_ih/2)visible.push('ih')
    }
    assert.deepEqual(visible.filter((v,i)=>v!==visible[i-1]),['seal','aa','ih','seal'])
  }
})

// The recordings are shared test inputs, not shipped with the world.
test('recorded SAPI events against real WAV sample positions',{skip:!recordedFixtures},t=>{
  const files=readdirSync(fixtures).filter(x=>x.endsWith('.json'))
  assert.ok(files.length)
  let worst=0,transitions=0,seals=0,rounded=0,laterals=0,dentals=0,jaws=0
  const offsets=[]
  for(const file of files){
    const {events,bytes}=JSON.parse(readFileSync(new URL(file,fixtures)))
    const wav=readFileSync(new URL(file.replace('.json','.wav'),fixtures))
    const audio=pcm(Float32Array.from(new Int16Array(wav.buffer,wav.byteOffset+44,bytes/2),x=>x/32768))
    const quieter=pcm(audio.getChannelData(0).map(x=>x*.5))
    assert.equal(wav.readUInt32LE(24),audio.sampleRate)
    assert.equal(wav.length,bytes+44)
    const raw=events.filter(e=>e[0]==='viseme')
    const line={seconds:audio.duration,shapes:raw.map(e=>[Number(e[2])/44100,e[6]])}
    for(const [i,e] of raw.entries()){
      const at=Number(e[2])/2/audio.sampleRate,id=e[6],prev=raw[i-1]?.[6]||0
      const mid=at+e[3]/2000
      const sample=mouthAt(line,mid,audio)?.shapes
      if(id===7||id===8){
        assert.ok(sample['viseme_'+primary[id]]>.50,file+' '+mid)
        rounded++
      }
      if(id===14){
        assert.ok(sample.viseme_nn>.6&&sample.viseme_TH>.3&&sample.viseme_TH<.5)
        laterals++
      }
      if(id===17){
        assert.ok(sample.viseme_TH>.9&&!sample.viseme_nn)
        dentals++
      }
      if(id>=1&&id<=12){
        const quiet=mouthAt(line,mid,quieter).shapes
        assert.ok(quiet.jawOpen>0&&sample.jawOpen>quiet.jawOpen)
        jaws++
      }
      if(id===21){
        assert.deepEqual(sample,{viseme_PP:1},file+' '+at)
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
      for(const fps of [30,60,120])for(let phase=0;phase<10;phase++){
        // Start after the preceding centre so a repeated syllable cannot
        // satisfy this one. Check independent display frames, not ideal times.
        const since=at-(raw[i-1]?.[3]||0)/2000
        let frame=Math.ceil(since*fps-phase/10)+phase/10
        for(;frame/fps<at+.06;frame++){
          const weight=mouthAt(line,frame/fps,audio)?.shapes[key]||0
          if(id?weight>=threshold:weight<=threshold)break
        }
        const error=Math.abs(frame/fps-at)
        assert.ok(error<=.040,`${file} ${at}s id ${id} ${fps} Hz error ${error}`)
        offsets.push(error)
        worst=Math.max(error,worst);transitions++
      }
    }
  }
  assert.ok(seals&&laterals&&dentals&&rounded&&jaws)
  const p95=offsets.sort((a,b)=>a-b)[Math.floor(offsets.length*.95)]
  t.diagnostic(`${files.length} WAVs, ${transitions} samples, p95 ${(1000*p95).toFixed(2)} ms, max ${(1000*worst).toFixed(2)} ms, `+
    `${seals} seals, ${rounded} O/U, ${laterals} L, ${dentals} TH, ${jaws} jaw responses`)
})

// Measure the same morph deltas as the renderer, in the bind frame before
// the head turns. Omit materials so Node doesn't need an image decoder.
for(const name of ['leo','nia'])test(name+' lip seal, rounding and tongue placement while smiling',async t=>{
  const folder=process.argv.includes('--shared')?'../../../share/bodies/':'../web/models/'
  const data=readFileSync(new URL(folder+name+'.glb',import.meta.url))
  const size=data.readUInt32LE(12),doc=JSON.parse(data.subarray(20,20+size))
  doc.materials=doc.materials.map(()=>({}))
  data.fill(32,20,20+size)
  data.write(JSON.stringify(doc),20,size,'utf8')
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  const parts=[]
  scene.traverse(m=>{if(m.morphTargetDictionary)parts.push(m)})
  const part=key=>parts.find(m=>m.name.toLowerCase().includes(key))
  const head=part('head'),tongue=part('tongue'),teeth=part('teeth')
  const face=createFace({bones:{},shape(k,w){
    for(const m of parts){
      const index=m.morphTargetDictionary[k]
      if(index!=null)m.morphTargetInfluences[index]=w
    }
  }},{name})
  const at=(m,i)=>Mesh.prototype.getVertexPosition.call(m,i,new Vector3()).multiplyScalar(1000)
  const peak=(m,score)=>{
    let best=-Infinity,index
    for(let i=0;i<m.geometry.attributes.position.count;i++){
      const a=score(at(m,i),i)
      if(a>best){best=a;index=i}
    }
    assert.ok(index!=null)
    return index
  }
  const tip=peak(tongue,p=>p.z),incisor=at(teeth,peak(teeth,p=>p.z))
  const delta=k=>head.geometry.morphAttributes.position[head.morphTargetDictionary[k]]
  const corner=peak(head,(_,i)=>-delta('viseme_ou').getX(i))
  // Find the two opposing lip edges just in front of the teeth. The lower
  // lip follows the jaw down. Avoid hard-coded vertex numbers on a new mesh.
  const rim=Array.from({length:head.geometry.attributes.position.count},(_,i)=>i).filter(i=>{
    const p=at(head,i)
    return Math.abs(p.x)<1&&p.z>incisor.z+4&&Math.abs(p.y-incisor.y)<10
  })
  const upper=rim.filter(i=>delta('viseme_aa').getY(i)>.002)
  const lower=rim.filter(i=>delta('viseme_aa').getY(i)<-.01)
  assert.ok(upper.length&&lower.length)
  const p={joints:{},face:{v:{mouthSmileLeft:.65,mouthSmileRight:.65},blink:false}}
  const measure=id=>{
    face.update(p,{alive:false,mouth:{shapes:pose(id)}})
    assert.equal(head.morphTargetInfluences[head.morphTargetDictionary.mouthSmileLeft],.65)
    const height=i=>at(head,i).y
    const gap=Math.min(...upper.map(height))-Math.max(...lower.map(height))
    return {gap,corner:at(head,corner),tip:at(tongue,tip)}
  }
  const rest=measure(0),seal=measure(21),o=measure(8),u=measure(7),l=measure(14),th=measure(17)
  assert.ok(seal.gap<=0&&u.gap>3&&o.gap>u.gap)
  assert.ok(u.corner.x<o.corner.x&&o.corner.x<rest.corner.x-5)
  assert.ok(u.corner.z>o.corner.z&&o.corner.z>rest.corner.z+3)
  assert.ok(l.tip.y>rest.tip.y&&l.tip.z>rest.tip.z+3&&l.tip.z<incisor.z)
  assert.ok(th.tip.z>incisor.z&&th.tip.z<Math.max(...upper.map(i=>at(head,i).z)))
  t.diagnostic(`mm, PP gap ${seal.gap.toFixed(2)}, O/U inward ${[o,u].map(a=>(rest.corner.x-a.corner.x).toFixed(2))}, `+
    `L/TH vs teeth ${[l,th].map(a=>(a.tip.z-incisor.z).toFixed(2))}`)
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

test('audio startup can be retried after constructor and partial setup failures',async t=>{
  const {ac}=fakeAudio(),old=globalThis.AudioContext
  let attempts=0,closed=0,resumed=0
  globalThis.AudioContext=class{constructor(){
    if(++attempts===1)throw Error('audio unavailable')
    if(attempts===2)return {...ac,createGain(){throw Error('setup failed')},async close(){closed++}}
    return Object.assign(ac,{async resume(){resumed++;throw Error('resume rejected')}})
  }}
  t.after(()=>{if(old)globalThis.AudioContext=old;else delete globalThis.AudioContext})
  const sound=createSound('')
  sound.start();assert.equal(sound.running,false)
  sound.start();assert.equal(sound.running,false);assert.equal(closed,1)
  sound.start();assert.equal(sound.running,true)
  sound.start();await settle();assert.equal(resumed,1);assert.equal(attempts,3)
})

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
  // A line that has only just begun is heard from its first word.
  assert.deepEqual(sources[0].args,[2,0])
  release();await settle();sound.update(s)
  assert.equal(sources.length,1)
  assert.equal(sound.mouth('Nia'),null)
  ac.currentTime=2.24;s.caption.elapsed=.24;sound.update(s)
  assert.equal(sound.mouth('Leo').shapes.viseme_PP,1)
  ac.getOutputTimestamp=()=>({contextTime:2.24,performanceTime:performance.now()})
  assert.equal(sound.mouth('Leo').shapes.viseme_oh,pose(8).viseme_oh)
  s.paused=true;sound.update(s);assert.ok(sources[0].stopped)
  ac.currentTime=3
  assert.equal(sound.mouth('Leo').shapes.viseme_oh,pose(8).viseme_oh)
  s.paused=false;sound.update(s)
  assert.equal(sources[1].args[0],3)
  assert.ok(Math.abs(sources[1].args[1]-.24)<1e-6)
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
