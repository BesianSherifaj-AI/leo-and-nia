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

function player(t,{seconds=1,next,failAt,never,manual=false,words}={}){
  let now=0,settled=false
  const sources=[]
  const requests=[],ducks=[]
  const param=()=>({value:1,cancelScheduledValues(){},setTargetAtTime(v){this.value=v}})
  const gain=()=>({gain:param(),connect(){}})
  const ac={state:'running',get currentTime(){return now},set currentTime(v){now=v},createGain:gain,
    createStereoPanner:()=>({pan:param(),connect(){}}),createBiquadFilter:()=>({Q:param(),frequency:param(),connect(){}}),
    createDelay:()=>({delayTime:param(),connect(){}}),createBufferSource:()=>{
      const src={connect(){},start(when,offset){this.when=when;this.offset=offset},stop(at){this.stopAt=at}}
      sources.push(src);return src
    },decodeAudioData:async data=>({duration:data.seconds,key:data.key,sampleRate:24000,getChannelData:()=>new Float32Array(24000)})}
  const fetcher=async url=>{
    const id=decodeURIComponent(url.split('/voice/')[1].split('.')[0])
    return new Promise(resolve=>requests.push({id,url,resolve}))
  }
  t.mock.method(globalThis,'fetch',fetcher)
  const level={master:1,voice:1},bus={voice:gain(),duck:(on,channel)=>ducks.push([on,channel])}
  const voice=createVoice('key',level,()=>ac,bus)
  const release=async(index=0)=>{
    if(typeof index==='string')index=requests.findIndex(request=>request.id===index)
    const request=requests.splice(index,1)[0]
    if(!request)return false
    const {id,url,resolve}=request
    if(id===never){resolve(new Promise(()=>{}));return true}
    if(id===failAt){resolve({ok:false,status:404});return true}
    const part=id==='next'?{seconds:1,source:'en'}:{seconds,next,source:'en',words}
    const result={ok:true,json:async()=>part,arrayBuffer:async()=>({seconds:part.seconds,key:id})}
    resolve(result)
    await settle()
    return true
  }
  const flush=async()=>{
    for(let i=0;i<30&&requests.length;i++){await release();await settle()}
  }
  const tick=async(s,time,elapsed,caption=s.caption)=>{
    ac.currentTime=time;s.time=time;s.caption=caption
    if(caption&&elapsed!==undefined)caption.elapsed=elapsed
    voice.speech(s);await settle()
    if(!settled){voice.speech(s);await settle();settled=true}
    if(!manual)await flush()
  }
  const heard=key=>{
    const duration=Math.max(0,...sources.filter(src=>src.buffer?.key===key).map(src=>src.buffer.duration))||1
    const heard=new Uint8Array(Math.ceil(duration*100))
    for(const src of sources)if(src.when!=null&&src.buffer?.key===key){
      const stop=src.stopAt==null?Infinity:src.stopAt-.016
      const end=Math.min(src.when+duration-src.offset,stop)
      for(let i=0;i<Math.ceil((end-src.when)*100-1e-6);i++){
        const n=Math.floor((src.offset+i*.01)*100+1e-6)
        if(n>=0&&n<heard.length)heard[n]++
      }
    }
    return heard
  }
  return {voice,ac,sources,level,tick,heard,release,flush,requests,ducks}
}

test('a stalled caption keeps playing each sample once while its clock catches up',async t=>{
  const p=player(t,{seconds:6}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:6,text:'hello'}}
  await p.tick(s,0,0)
  for(let i=1;i<=100;i++)await p.tick(s,i/100,i/100)
  for(let i=101;i<=300;i++)await p.tick(s,1+(i-100)/100,1)
  for(let i=301;i<=600;i++)await p.tick(s,3+(i-300)/100,1+(i-300)/100*1.14)
  assert.equal(p.sources.length,1)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('a late loading clip starts with its first sample',async t=>{
  const p=player(t,{seconds:1,manual:true}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:1}}
  await p.tick(s,0,0)
  p.ac.currentTime=.4;s.time=.4;s.caption.elapsed=.4
  await p.tick(s,.4,.4)
  await p.release();await p.release();await p.tick(s,.4,.4)
  assert.equal(p.sources[0]?.offset,0)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('two captions together start in the same audio frame',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'leo',id:1,who:'Leo',elapsed:0,until:1,
    other:{key:'nia',id:2,who:'Nia',elapsed:0,until:1}}}
  await p.tick(s,0,0)
  assert.equal(p.sources.length,2)
  assert.equal(p.sources[0].when,p.sources[1].when)
})

test('the finished sentence does not replay its last samples',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:1}}
  await p.tick(s,0,0);await p.tick(s,1.2,.85);await p.tick(s,1.3,.85)
  assert.equal(p.sources.length,1)
})

test('a window joining halfway through starts at that offset',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:2,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:2,until:3}}
  await p.tick(s,2,2)
  assert.ok(Math.abs(p.sources[0].offset-2)<1e-6)
})

test('a watched window starts a newly seen sentence at its beginning',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:0,people:{Leo:{}},caption:null}
  await p.tick(s,0,0,null)
  s.time=1.2;s.caption={key:'clip',id:1,who:'Leo',at:1.1,elapsed:1.2,until:3}
  await p.tick(s,1.2,1.2)
  assert.equal(p.sources[0].offset,0)
})

test('a new window joins a sentence already in progress at its offset',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:10,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',at:8.8,elapsed:1.2,until:12}}
  await p.tick(s,10,1.2)
  assert.ok(Math.abs(p.sources[0].offset-1.2)<1e-9)
})

test('pause resumes at the exact audio sample without playing during the pause',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:3}}
  await p.tick(s,0,0);await p.tick(s,.5,.5)
  s.paused=true;await p.tick(s,.5,.5);await p.tick(s,2.5,.5)
  s.paused=false;await p.tick(s,2.5,.5);await p.tick(s,3,.5)
  assert.equal(p.sources.length,2)
  assert.ok(Math.abs(p.sources[1].offset-.5)<1e-6)
})

test('a paused line keeps its mouth at the saved audio position',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:3,
    timeline:{seconds:3,source:'en',shapes:[[0,2],[1,18]]}}}
  await p.tick(s,0,0);await p.tick(s,.5,.5)
  s.paused=true;await p.tick(s,.5,.5)
  assert.ok(p.voice.mouth('Leo'))
})

test('unmuting joins at the current caption position',async t=>{
  const p=player(t,{seconds:4}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:4}}
  await p.tick(s,0,0);await p.tick(s,1,1)
  p.level.master=0;await p.tick(s,1,1);p.level.master=1
  await p.tick(s,2,2)
  assert.equal(p.sources.length,2)
  assert.ok(Math.abs(p.sources[1].offset-2)<1e-6)
})

test('a short line still plays whole after its caption disappears',async t=>{
  const p=player(t,{seconds:.5,manual:true}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:.5,
    timeline:{seconds:.5,source:'en'}}}
  await p.tick(s,0,0)
  s.time=.5;s.caption=null;await p.tick(s,.5,.5,null)
  await p.release();await p.release();await p.tick(s,.5,.5,null)
  assert.equal(p.sources.length,1)
  assert.equal(p.sources[0].offset,0)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('host stop stops the current source during the same update',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:3}}
  await p.tick(s,0,0);await p.tick(s,.2,.2,null)
  assert.equal(p.sources[0].stopAt,.2+.016)
})

test('a phone note at half world speed plays every 10 ms once',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',at:0,until:2,phone:'Nia'}}
  delete s.caption.elapsed
  await p.tick(s,0)
  for(let i=0;i<=200;i++){
    p.ac.currentTime=i/100;s.time=i/200
    p.voice.speech(s)
  }
  assert.equal(p.sources.length,1)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('clearing the phone caption releases its duck without taking the room voice',async t=>{
  const p=player(t,{seconds:.4}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'room',id:2,who:'Nia',at:0,until:4}}
  const note={key:'note',id:1,who:'Leo',at:0,until:60,phone:'Nia'}
  p.voice.speech(s,note);await settle();p.voice.speech(s,note);await settle();await p.flush()
  for(let i=0;i<100;i++){
    p.ac.currentTime=s.time=i/100
    p.voice.speech(s,i<3?note:null)
  }
  assert.deepEqual(p.ducks.map(([on])=>on),[true,false])
  assert.deepEqual(p.sources.map(source=>source.buffer.key),['note'])
  assert.equal(p.requests.length,0)
})

for(const who of ['Nia','Leo'])test(`a slow clip finishes before the next ${who} line begins`,async t=>{
  const p=player(t,{seconds:.8,manual:true}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'late',id:1,who:'Leo',at:0,elapsed:0,until:.8,
    timeline:{seconds:.8,source:'en'}}}
  await p.tick(s,0,0)
  s.time=.8;s.caption={key:'next',id:2,who,at:.8,elapsed:0,until:1.6,timeline:{seconds:.8,source:'en'}}
  await p.tick(s,.8,0)
  assert.equal(p.voice.mouth(who),null)
  await p.release();await p.release();await p.release();await p.release()
  await p.tick(s,.8,0)
  await p.tick(s,1.6,.8)
  assert.equal(p.sources.length,2)
  assert.equal(p.sources[0].offset,0)
  assert.equal(p.sources[1].offset,0)
  assert.ok(p.sources[1].when>=p.sources[0].when+.8)
  assert.ok([...p.heard('late')].every(n=>n===1))
  assert.ok([...p.heard('next')].every(n=>n===1))
})

test('three late short lines play once in caption order without overlap',async t=>{
  const p=player(t,{seconds:.5,manual:true}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:null}
  const rows=[['one','Leo'],['two','Nia'],['three','Leo']]
  for(let i=0;i<rows.length;i++){
    const [key,who]=rows[i]
    s.time=i*.5;s.caption={key,id:i,who,at:s.time,elapsed:0,until:s.time+.5,timeline:{seconds:.5,source:'en'}}
    await p.tick(s,s.time,0)
  }
  s.caption=null;s.time=1.5;await p.tick(s,1.5,0,null)
  await p.release('one');await p.release('one');await p.tick(s,1.5,0,null)
  s.time=2;await p.release('two');await p.release('two');await p.tick(s,2,0,null)
  s.time=2.5;await p.release('three');await p.release('three');await p.tick(s,2.5,0,null)
  assert.equal(p.sources.length,3)
  assert.deepEqual(p.sources.map(src=>src.buffer.key),['one','two','three'])
  assert.ok(p.sources[1].when>=p.sources[0].when+.5)
  assert.ok(p.sources[2].when>=p.sources[1].when+.5)
  for(const [key] of rows)assert.ok([...p.heard(key)].every(n=>n===1))
})

test('a half spoken line after a long speech gap is dropped and the next starts now',async t=>{
  const p=player(t,{seconds:4}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'old',id:1,who:'Leo',elapsed:0,until:10}}
  await p.tick(s,0,0);await p.tick(s,1,1)
  p.ac.currentTime=61;s.time=61;s.caption={key:'new',id:2,who:'Nia',at:61,elapsed:0,until:65}
  await p.tick(s,61,0)
  assert.equal(p.sources[0].stopAt,61.016)
  assert.equal(p.sources[1].when,61)
})

test('an interrupted line is heard to its sentence end and does not begin again',async t=>{
  const p=player(t,{seconds:4}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'old',id:1,who:'Leo',elapsed:0,until:4}}
  await p.tick(s,0,0);await p.tick(s,1,1)
  s.caption.stop=2.5;s.caption.until=2.5
  await p.tick(s,2.4,2.4)
  assert.equal(p.sources[0].stopAt,undefined,'still inside the sentence')
  await p.tick(s,2.55,2.5)
  assert.ok(p.sources[0].stopAt>=2.5&&p.sources[0].stopAt<2.7)
  await p.tick(s,2.6,2.5)
  await p.tick(s,3.2,undefined,null)
  assert.equal(p.sources.length,1)
})

test('an unavailable later part cannot hold up the next line',async t=>{
  const p=player(t,{seconds:.5,next:'missing',failAt:'missing'}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'first',id:1,who:'Leo',elapsed:0,until:.5}}
  await p.tick(s,0,0)
  s.caption={key:'after',id:2,who:'Nia',elapsed:0,until:1,timeline:{seconds:.5,source:'en'}}
  await p.tick(s,.5,0)
  assert.ok(p.sources.some(src=>src.offset===0))
})

test('a stalled world does not cut off a sentence that is still arriving in pieces',async()=>{
  const s=createWorld()
  s.people.You.away=true
  let release
  const speech=createSpeech(s,async(_,q)=>q.continuation?new Promise(resolve=>release=resolve):{ok:true,timeline:structuredClone(first)})
  const row={id:9,who:'Leo',text:'One two'}
  s.lines2=[row]
  await speech.speak(row)
  s.lines2=[]
  s.caption={...row,at:s.time,until:s.time+.82,elapsed:0}
  const advance=(real,simulated)=>{speech.step(real,simulated);s.time+=simulated}
  for(let i=0;i<20;i++)advance(.015,.015)
  advance(1.2,.25)
  assert.ok(s.time<s.caption.until)
  release({ok:true,timeline:structuredClone(second)})
  await settle()
  for(let i=0;i<30;i++)advance(.015,.015)
  assert.ok(s.time<s.caption.until)
  assert.ok(s.caption.elapsed>.62)
})

const line=(key,id,who,at,seconds=1)=>({key,id,who,at,elapsed:0,until:at+seconds,timeline:{seconds,source:'en'}})
test('a pause after the caption is gone neither cuts nor repeats the rest of the sentence',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:line('clip',1,'Leo',0)}
  await p.tick(s,0,0);await p.tick(s,.4,.4)
  const at=async(audio,world,paused)=>{p.ac.currentTime=audio;s.time=world;s.paused=paused;s.caption=null;p.voice.speech(s);await settle()}
  await at(.4,1,false);await at(.6,1,true);await at(2.6,1,true)
  assert.equal(p.sources.length,1)
  await at(2.6,1,false)
  assert.equal(p.sources.length,2)
  assert.ok(Math.abs(p.sources[1].offset-.6)<1e-9)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('a slow loudspeaker still gives the end of the sentence, and nothing afterwards',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:line('clip',1,'Leo',0)}
  p.ac.outputLatency=.2
  await p.tick(s,0,0);await p.tick(s,1.1,1,null)
  assert.equal(p.sources[0].stopAt,undefined)
  s.caption={...line('stuck',2,'Leo',2),until:20}
  await p.tick(s,2,0)
  for(let i=0;i<100;i++)await p.tick(s,3.3+i*.01,.85)
  assert.deepEqual(p.sources.map(src=>src.buffer.key),['clip','stuck'])
})

test('a piece that never arrives holds the next line for 1.2 seconds at most',async t=>{
  const p=player(t,{seconds:.5,next:'missing',never:'missing'}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'first',id:1,who:'Leo',at:0,elapsed:0,until:.5}}
  await p.tick(s,0,0)
  s.caption={...line('after',2,'Nia',.5),until:99}
  for(let i=0;i<=85;i++)await p.tick(s,.6+i*.1,0)
  const after=p.sources.filter(src=>src.buffer.key==='after')
  assert.equal(after.length,1)
  assert.equal(after[0].offset,0)
  assert.ok(after[0].when<2.5)
})

test('a voice that needs ten seconds is still heard when the line had to wait for its turn anyway',async()=>{
  const s=createWorld()
  s.people.You.away=true
  const long={seconds:12,words:[[0,0,3]],shapes:[]}
  let asked=0
  const speech=createSpeech(s,async(_,q)=>q.who==='Leo'?{ok:true,timeline:structuredClone(long)}:
    ++asked<4?{ok:false,pending:true,retry:q.id||q.continuation}:{ok:true,timeline:structuredClone(second)})
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak})
  life.tell('Leo','A long line')
  life.tell('Nia','Now')
  await settle()
  for(let i=0;i<1400&&s.caption?.who!=='Nia';i++){speech.step(.01);s.time+=.01;life.step(.01)}
  assert.equal(s.caption.who,'Nia')
  assert.ok(s.caption.key)
})

test('a cut silences a sounding tail on the same update',async t=>{
  const p=player(t,{seconds:3}),row={key:'tail',id:1,who:'Leo',elapsed:0,until:.2,text:'tail'},s={session:'x',time:0,people:{Leo:{}},caption:row}
  await p.tick(s,0,0);s.time=.2;s.caption=null;await p.tick(s,.2,.2,null)
  s.voiceCut={Leo:1};await p.tick(s,.3,.3,null)
  assert.equal(p.sources[0].stopAt,.3+.016)
  assert.equal(p.voice.mouth('Leo'),null)
})
test('cut loading and waiting lines cannot start when their clips arrive',async t=>{
  const p=player(t,{seconds:1,manual:true}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'loading',id:1,who:'Leo',elapsed:0,until:.2}}
  await p.tick(s,0,0)
  s.time=.2;s.caption={key:'ready',id:2,who:'Nia',elapsed:0,until:1,timeline:{seconds:1,source:'en'}}
  await p.tick(s,.2,0);s.voiceCut={Leo:1,Nia:2};await p.tick(s,.3,0)
  await p.flush();await p.tick(s,.4,0)
  assert.equal(p.sources.length,0)
})
test('stale cut captions stay silent and a higher id starts from its beginning',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'old',id:1,who:'Leo',elapsed:0,until:1}}
  await p.tick(s,0,0);s.voiceCut={Leo:1}
  for(let i=0;i<3;i++)await p.tick(s,.1+i*.1,0,{...s.caption})
  s.time=.4;s.caption={key:'new',id:2,who:'Leo',elapsed:0,until:1}
  await p.tick(s,.4,0);assert.deepEqual(p.sources.map(q=>q.buffer.key),['old','new'])
  assert.equal(p.sources[1].offset,0)
})
test('cutting Leo leaves Nia sounding',async t=>{
  const p=player(t,{seconds:2}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:{key:'leo',id:1,who:'Leo',elapsed:0,until:2,other:{key:'nia',id:2,who:'Nia',elapsed:0,until:2}}}
  await p.tick(s,0,0);s.voiceCut={Leo:1};await p.tick(s,.2,.2)
  assert.ok(p.sources[0].stopAt);assert.equal(p.sources[1].stopAt,undefined)
})
test('quiet speech keeps clock driven mouths and captions, then joins at the current place',async t=>{
  const p=player(t,{seconds:3}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:3,text:'hello',timeline:{seconds:3,shapes:[[0,2]]}}}
  let quiet=true
  const voice=createVoice('key',p.level,()=>p.ac,{voice:{connect(){}}},()=>quiet)
  voice.speech(s);await settle();voice.speech(s)
  s.time=1;s.caption.elapsed=1;p.ac.currentTime=1;voice.speech(s)
  assert.equal(p.sources.length,0);assert.deepEqual(voice.captions([s.caption]),['hello']);assert.ok(voice.mouth('Leo'))
  quiet=false;voice.speech(s);await p.flush();voice.speech(s)
  assert.equal(p.sources.length,1);assert.ok(Math.abs(p.sources[0].offset-1)<1e-6)
})

test('life stop cuts the shown line and gives the next line a higher id',async()=>{
  const s=createWorld();s.people.You.away=true
  const speech=createSpeech(s,async()=>({ok:true,timeline:{seconds:1,source:'en'}}))
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak:speech.speak})
  life.tell('Leo','First');await settle();life.step(0)
  const id=s.caption.id;life.stop('Leo')
  assert.ok(s.voiceCut.Leo>=id)
  life.tell('Leo','Second');await settle();life.step(0)
  assert.ok(s.caption.id>s.voiceCut.Leo)
})
test('json timing failure does not end wav playback or break exact pause resume',async t=>{
  const p=player(t,{seconds:1}),s={session:'x',time:0,people:{Leo:{}},caption:{key:'clip',id:1,who:'Leo',elapsed:0,until:1}}
  t.mock.method(globalThis,'fetch',async url=>url.endsWith('.json?k=key')?{ok:false,status:404}:{ok:true,arrayBuffer:async()=>({seconds:1,key:'clip'})})
  await p.tick(s,0,0);await p.tick(s,.4,.4)
  s.paused=true;await p.tick(s,.4,.4);p.ac.currentTime=1.4;s.time=1.4;await p.tick(s,1.4,.4)
  s.paused=false;await p.tick(s,1.4,.4);await p.tick(s,2,.4)
  assert.equal(p.sources.length,2);assert.ok(Math.abs(p.sources[1].offset-.4)<1e-6)
  assert.ok([...p.heard('clip')].every(n=>n===1))
})

test('a ready next line waits until a late tail actually stops at its next word',async t=>{
  const p=player(t,{seconds:2,manual:true}),old={key:'old',id:1,who:'Leo',elapsed:0,until:.2,
    timeline:{seconds:2,source:'en',words:[[0,0,1],[.3,1,1],[1.7,2,1]]}},s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:old}
  await p.tick(s,0,0);await p.release('old');await p.release('old');await p.tick(s,0,0)
  s.time=.2;s.caption={...line('next',2,'Nia',.2,2),timeline:{seconds:2,source:'en',words:[[0,0,1]]}}
  await p.tick(s,.2,0);await p.release('next');await p.tick(s,.2,0)
  await p.tick(s,1.41,0)
  assert.equal(p.sources.filter(q=>q.buffer.key==='next').length,0)
  await p.tick(s,1.7,.1)
  assert.ok(Math.abs(p.sources.find(q=>q.buffer.key==='old').stopAt-1.716)<1e-6)
  const oldSource=p.sources.find(q=>q.buffer.key==='old')
  const next=p.sources.find(q=>q.buffer.key==='next')
  assert.ok(Math.abs(next.when-1.7)<1e-6)
  assert.ok(next.when>=oldSource.stopAt-.016-1e-6)
  assert.ok([...p.heard('old').slice(0,170)].every(n=>n===1))
})

for(const late of [2,1.5])test(`eight lines back to back, ${late===2?"the first clip 2 s late: one line gives way at a word, the rest is whole":"every clip 1.5 s late: nothing is cut"}`,{timeout:10000},async t=>{
  const words=Array.from({length:8},(_,i)=>[i*.25,i,1])
  const p=player(t,{seconds:2,manual:true,words}),s={session:'x',time:0,people:{Leo:{},Nia:{}},caption:null}
  const rows=Array.from({length:8},(_,i)=>({key:`line${i}`,id:i+1,who:i%2?'Nia':'Leo',at:i*2.2,elapsed:0,until:i*2.2+2,
    timeline:{seconds:2,source:'en',words}}))
  const releaseAt=rows.map(row=>row.at+(late===2&&row.id>1?0:late))
  let released=0
  const step=1/60
  for(let frame=0;frame<=Math.ceil(19/step);frame++){
    const time=frame*step
    s.time=time
    s.caption=[...rows].reverse().find(row=>time>=row.at&&time<row.until)||null
    if(s.caption)s.caption={...s.caption,elapsed:time-s.caption.at}
    p.ac.currentTime=time
    p.voice.speech(s)
    while(released<rows.length&&time>=releaseAt[released]){
      const row=rows[released++]
      for(let part=0;part<4&&p.requests.some(request=>request.id===row.key);part++)await p.release(row.key)
    }
  }
  const byKey=key=>p.sources.filter(source=>source.buffer?.key===key)
  const starts=rows.map(row=>({row,source:byKey(row.key)[0]}))
  assert.ok(starts.every(({source})=>source))
  // The late clip itself cannot come sooner than it arrives.
  assert.ok(starts.every(({row,source})=>source.when-row.at<=(row.id===1?late+step:1.85)+1e-6))
  assert.ok(starts.every(({source})=>byKey(source.buffer.key).length===1))
  const sounding=starts.map(({source})=>({start:source.when,end:source.stopAt==null?source.when+2:source.stopAt-.016,key:source.buffer.key}))
  for(let i=0;i<sounding.length;i++)for(let j=i+1;j<sounding.length;j++)
    assert.ok(sounding[i].end<=sounding[j].start+1e-6||sounding[j].end<=sounding[i].start+1e-6)
  const cut=sounding.filter(source=>source.end<source.start+2-.02)
  if(late===2){
    assert.equal(cut.length,1)
    const word=Math.ceil((cut[0].end-cut[0].start)/.25)*.25
    assert.ok(Math.abs(cut[0].end-cut[0].start-word)<.02)
    for(const source of sounding.filter(source=>source!==cut[0]))assert.ok(Math.abs(source.end-source.start-2)<.02)
  }else{
    assert.equal(cut.length,0)
    assert.ok(sounding.every(source=>Math.abs(source.end-source.start-2)<.02))
  }
})

test('repeated frames around a restart play a reused caption id only once per session',async t=>{
  const p=player(t,{seconds:2}),s={session:'before',people:{Leo:{}},caption:{key:'room',id:1,who:'Leo',elapsed:0,until:2}}
  for(const time of [0,.05,.1])await p.tick(s,time,time,{...s.caption})
  assert.equal(p.sources.length,1)
  s.session='after'
  for(const time of [.2,.25,.3])await p.tick(s,time,time-.2,{...s.caption})
  assert.equal(p.sources[0].stopAt,.2+.016)
  assert.equal(p.sources.length,2)
  assert.equal(p.sources[1].offset,0)
  assert.equal(p.sources[1].stopAt,undefined)
})
