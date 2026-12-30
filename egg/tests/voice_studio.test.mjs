import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
import {createSpeech} from '../web/speech.js'
import {createVoice} from '../web/voiceplay.js'
import {controls} from '../web/ui.js'
import {voicePanel,voiceAvailability} from '../web/voicepanel.js'
import {voiceLanguages,voiceSample} from '../web/voicesettings.js'

test('voice upgrade preserves legacy presets, speech settings, and the rest of the profile',()=>{
  const s=JSON.parse(JSON.stringify(createWorld()))
  const look=structuredClone(s.cast.Leo.look)
  s.cast.Leo.voice={name:'Kokoro am_michael',rate:2,pitch:-1}
  delete s.cast.Nia.voice
  upgrade(s)
  assert.deepEqual(s.cast.Leo.voice,{name:'Kokoro am_michael',rate:2,pitch:-1,engine:'old',language:''})
  assert.deepEqual(s.cast.Leo.look,look)
  assert.deepEqual(s.cast.Nia.voice,{engine:'auto',language:''})
  const host=god(s,{})
  host.edit('Leo',{voice:{engine:'new',language:'sq'}})
  host.edit('Nia',{voice:{engine:'invalid',language:'unsupported'}})
  assert.deepEqual(upgrade(JSON.parse(JSON.stringify(s))).cast.Leo.voice,
    {name:'Kokoro am_michael',rate:2,pitch:-1,engine:'new',language:'sq'})
  assert.equal(s.cast.Nia.voice.engine,'auto')
  assert.equal(s.cast.Nia.voice.language,'')
})

test('an early save with a plain Windows voice moves to the new voices once, and the host can go back',()=>{
  const s=JSON.parse(JSON.stringify(createWorld())),name='Microsoft Zira Desktop - English (United States)'
  s.cast.Nia.voice={name,rate:1,pitch:3}
  upgrade(s)
  assert.deepEqual(s.cast.Nia.voice,{name,rate:0,pitch:0,engine:'auto',language:''})
  god(s,{}).edit('Nia',{voice:{engine:'old',rate:1,pitch:3}})
  assert.deepEqual(upgrade(JSON.parse(JSON.stringify(s))).cast.Nia.voice,{name,rate:1,pitch:3,engine:'old',language:''})
})

test('speech sends each resident’s choices without rewriting text or tone',async()=>{
  const s=createWorld(),got=[]
  s.settings={voice:true}
  s.cast.Nia.voice={name:'Kokoro af_heart',rate:1,pitch:-2,engine:'old',language:'ja'}
  const speech=createSpeech(s,async(name,data)=>{
    got.push({name,...data})
    return {ok:true,timeline:{seconds:.5}}
  })
  const tone=[{pace:1.2,gain:.7}]
  const rows=[{who:'Leo',text:'Mirëmëngjes! Hello.',id:1},{who:'Nia',text:'こんにちは。',id:2}]
  s.lines2=rows
  await Promise.all(rows.map(r=>speech.speak(r,tone)))
  assert.deepEqual(got.map(({name,who,text,tone,engine,language})=>[name,who,text,tone,engine,language]),[
    ['','Leo','Mirëmëngjes! Hello.',tone,'auto',''],
    ['Kokoro af_heart','Nia','こんにちは。',tone,'old','ja']
  ])
  assert.equal(got[1].pitch,-2)
  assert.ok(rows.every(r=>r.key))
  assert.equal(voiceLanguages.length,45)
  for(const [lang] of voiceLanguages)assert.match(voiceSample(lang),/\p{L}/u)
  assert.match(String(voiceAvailability({shqip:false,zonos:true})),/Kokoro Shqip.*fetch\.py/)
  assert.match(String(voiceAvailability({shqip:true,zonos:false})),/ZONOS3-Mini.*fetch\.py/)
  assert.match(String(voiceAvailability({shqip:true,zonos:true})),/installed/)
  const noTiming={shqip:true,zonos:true,ctc:false}
  assert.match(String(voiceAvailability(noTiming,true)),/Omnilingual.*audio levels/)
  assert.match(String(voiceAvailability(noTiming,false)),/Omnilingual.*fetch\.py/)
  assert.doesNotMatch(String(voiceAvailability(noTiming,false)),/mouth movement/i)
})

test('resident speech retries first audio and continuation while the caption still exists',async()=>{
  const s=createWorld(),calls=[]
  s.settings={voice:true}
  const row={who:'Leo',text:'First and second',id:1}
  s.lines2=[row]
  const speech=createSpeech(s,async(_,data)=>{
    calls.push(data)
    if(data.id)return {pending:true,retry:data.id}
    if(calls.length===2)return {ok:true,timeline:{seconds:.5,next:'next-part',words:[[.1,0,5]]}}
    if(calls.length===3)return {pending:true}
    return {ok:true,timeline:{seconds:.6,words:[[.1,10,6]]}}
  })
  const {timeline}=await speech.speak(row)
  await new Promise(r=>setImmediate(r))
  assert.deepEqual(calls.slice(1),[{continuation:row.key},{continuation:'next-part'},{continuation:'next-part'}])
  assert.equal(timeline.seconds,1.1)
  assert.deepEqual(timeline.words,[[.1,0,5],[.6,10,6]])
  assert.equal(timeline.next,undefined)
})

test('viewer retries pending media and cancels the retry when a caption ends',async t=>{
  const calls=new Map(),sources=[]
  const param=()=>({cancelScheduledValues(){},setTargetAtTime(){}})
  const gain=()=>({connect(){},gain:param()})
  const ac={state:'running',currentTime:1,createGain:gain,
    createStereoPanner:()=>({pan:param(),connect(){}}),
    createBiquadFilter:()=>({Q:{},frequency:param(),connect(){}}),
    createDelay:()=>({delayTime:{},connect(){}}),
    createBufferSource:()=>{
      const source={connect(){},start(){},stop(){}}
      sources.push(source)
      return source
    },decodeAudioData:async()=>({duration:.5})}
  t.mock.method(globalThis,'fetch',async url=>{
    const n=(calls.get(url)||0)+1
    calls.set(url,n)
    return n===1?{ok:false,status:503}:{ok:true,json:async()=>({seconds:.5,source:'en'}),arrayBuffer:async()=>new ArrayBuffer(4)}
  })
  t.mock.timers.enable({apis:['setTimeout']})
  const voice=createVoice('test',{master:1,voice:1},()=>ac,{voice:gain(),duck(){}})
  const s={session:'test',people:{Leo:{}},caption:{key:'current',id:1,who:'Leo',elapsed:0}}
  const settle=()=>new Promise(r=>setImmediate(r))
  voice.speech(s)
  await settle()
  assert.deepEqual([...calls.values()],[1,1])
  t.mock.timers.tick(150)
  await settle()
  assert.deepEqual([...calls.values()],[2,2])
  assert.equal(sources.length,1)
  s.caption={...s.caption,key:'removed',id:2}
  voice.speech(s)
  await settle()
  s.caption=null
  voice.speech(s)
  t.mock.timers.tick(150)
  await settle()
  assert.deepEqual([...calls.values()],[2,2,1,1])
  assert.equal(sources.length,1)
})

class Element{
  attrs=new Map()
  children=[]
  value=''
  isConnected=true
  played=0
  constructor(tag){this.tag=tag}
  setAttribute(k,v){this.attrs.set(k,v)}
  getAttribute(k){return this.attrs.get(k)}
  hasAttribute(k){return this.attrs.has(k)}
  removeAttribute(k){this.attrs.delete(k)}
  set src(v){this.setAttribute('src',v)}
  get src(){return this.attrs.get('src')}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  querySelector(tag){return this.children.find(n=>n.tag===tag)||this.children.map(n=>n.querySelector?.(tag)).find(Boolean)}
  play(){
    this.played++
    return Promise.resolve()
  }
  pause(){this.paused=true}
  load(){}
}

test('studio preview uses the visible settings and drops pending audio on resident changes',async()=>{
  const prior=globalThis.document
  globalThis.document={createElement:tag=>new Element(tag)}
  try{
    const state=createWorld(),refreshers=[],requests=[],edits=[]
    let resolve,models={shqip:true,zonos:false}
    const app={who:'Leo',prefs:{master:.5,voice:.8},voiceClipURL:id=>'/voice/'+id+'.wav',
      room:{s:state,h:state,api:(k,v,signal)=>{
        requests.push([k,v,signal])
        return new Promise(r=>{resolve=r})
      },send:(...v)=>edits.push(v)},
      status:()=>({voiceModels:models}),
      refresh:()=>refreshers.forEach(f=>f())}
    const panel=voicePanel(controls(refreshers),app)
    app.refresh()
    const [,choice,settings,buttons,player]=panel.body.children
    const who=choice.querySelector('select'),hear=buttons.querySelector('button')
    const language=settings.children[1].querySelector('select')
    language.value='sq'
    language.onchange()
    settings.children[3].children[0].querySelector('input').value='3'
    const pending=hear.onclick()
    assert.equal(requests[0][0],'voice-preview')
    assert.deepEqual(edits,[['resident','edit','Leo',{voice:{language:'sq'}}]])
    assert.equal(requests[0][1].language,'sq')
    assert.equal(requests[0][1].rate,3)
    assert.equal(requests[0][1].text,'Dritarja është hapur.')
    who.value='Nia'
    who.onchange()
    resolve({ok:false,pending:true})
    await pending
    assert.equal(player.played,0)
    assert.equal(requests.length,1)
    assert.equal(requests[0][2].aborted,true)
    const continuing=hear.onclick()
    assert.equal(requests[1][1].who,'Nia')
    assert.equal(requests[1][1].language,'')
    resolve({ok:false,pending:true,retry:'waiting-clip'})
    await new Promise(r=>setImmediate(r))
    assert.deepEqual(requests[2].slice(0,2),['voice-preview',{continuation:'waiting-clip'}])
    resolve({ok:true,timeline:{next:'last-clip'}})
    await continuing
    assert.equal(player.played,1)
    assert.equal(player.volume,.4)
    assert.equal(player.src,'/voice/waiting-clip.wav')
    const last=player.onended()
    assert.deepEqual(requests[3].slice(0,2),['voice-preview',{continuation:'last-clip'}])
    resolve({ok:true})
    await last
    assert.equal(player.played,2)
    assert.equal(player.src,'/voice/last-clip.wav')
    player.onended()
    panel.stop()
    assert.equal(player.src,undefined)
    assert.equal(player.paused,true)
    const missing=hear.onclick()
    resolve({ok:false})
    await missing
    assert.equal(hear.disabled,false)
    assert.match(panel.body.children[5].textContent,/could not be generated/)
    let repeats=0
    app.room.api=async()=>{
      repeats++
      return {pending:true}
    }
    await hear.onclick()
    assert.equal(repeats,6)
    assert.equal(hear.disabled,false)
    assert.match(panel.body.children[5].textContent,/took too long/)
    models={shqip:true,zonos:true,ctc:false}
    app.refresh()
    assert.match(panel.body.children[6].textContent,/Omnilingual/)
    assert.doesNotMatch(panel.body.children[6].textContent,/Mouth movement/)
    state.show={...state.show,bodies:'simple'};app.refresh()
    assert.match(panel.body.children[6].textContent,/Mouth movement/)
  }finally{
    if(prior)globalThis.document=prior
    else delete globalThis.document
  }
})
