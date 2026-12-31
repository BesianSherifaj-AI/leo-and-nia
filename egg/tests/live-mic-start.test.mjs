import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {publicView} from '../web/public-view.js'
import {bindLiveMic} from '../web/mic.js'
import {stageCaption} from '../web/control-talk.js'
import {stepPreference} from '../web/step-camera.js'

const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
const lines=source.split('\n')
const take=pattern=>lines.find(line=>pattern.test(line))
const boxLine=take(/^const box=/)
const prefsLine=take(/^const prefs=/)
const storedLine=take(/^try\{Object\.assign\(prefs/)
const micLine=take(/^prefs\.liveMic=/)
const keepLine=source.match(/^  keep\(\)\{\n[\s\S]*?^  \}/m)?.[0]
assert.ok(boxLine&&prefsLine&&storedLine&&micLine&&keepLine)

test('live microphone is off at start and is not saved',()=>{
  const stored={egg:JSON.stringify({liveMic:true,quality:'high',liveMicDelay:1000,privateDraft:'PRIVATE_TRANSCRIPT'})}
  const localStorage={getItem:key=>stored[key]??null,setItem:(key,value)=>stored[key]=value}
  const app=vm.runInNewContext(`${boxLine}\n${prefsLine}\n${storedLine}\n${micLine}\nconst app={${keepLine}}; ({prefs,keep:app.keep.bind(app)})`,{localStorage,publicView,stepPreference,observe(){}})
  assert.equal(app.prefs.liveMic,false)
  assert.equal(app.prefs.quality,'high')
  assert.equal(app.prefs.liveMicDelay,1000)
  assert.equal(Object.hasOwn(app.prefs,'privateDraft'),false)
  app.prefs.liveMic=true
  app.prefs.privateDraft='PRIVATE_TRANSCRIPT'
  app.keep()
  const saved=JSON.parse(stored.egg)
  assert.equal(Object.hasOwn(saved,'liveMic'),false)
  assert.equal(Object.hasOwn(saved,'privateDraft'),false)
  assert.equal(saved.quality,'high')
  assert.equal(saved.liveMicDelay,1000)
})

test('Director dictation filters the Stage voice and keeps original human speech in the draft',()=>{
  let capture,clock=1000,changes=0,sends=0
  const element=()=>({hidden:true,style:{setProperty(){}},firstElementChild:{},lastElementChild:{textContent:''},addEventListener(){},setAttribute(){}})
  const box={...element(),value:'',selectionStart:0,selectionEnd:0,setSelectionRange(){},maxLength:300}
  const text='The small bird is watching over the garden.'
  const s={time:5,caption:{at:4,until:8,text,other:{at:5,until:8,text:'Another line.'}}}
  const mic=bindLiveMic({key:'',room:()=>null,box,button:{dataset:{},...element()},preview:element(),countdown:element(),form:{requestSubmit(){sends++}},route:()=>'',prefs:{liveMic:false,liveMicDelay:null},save(){},refresh(){},
    caption:()=>stageCaption(s),now:()=>clock,names:()=>['Leo','Nia'],notify(){},onDraft(){changes++},say(){sends++},
    makeRoom:()=>({state:{clear:false},reset(){},stop(){}}),makeCapture:options=>{capture=options;return {reset(){},stop(){}}}})
  const globals={document:globalThis.document,addEventListener:globalThis.addEventListener}
  Object.assign(globalThis,{document:{addEventListener(){}},addEventListener(){}})
  try{
    mic.set(true)
    assert.deepEqual(capture.caption(),[text,'Another line.'])
    const echo=capture.onSpeech()
    clock=1500;capture.caption()
    capture.onWords(echo,text,[],true,clock,{from:1000,removed:false})
    assert.equal(box.value,'')
    s.time=40;clock=21000
    assert.deepEqual(capture.caption(),[])
    const own=capture.onSpeech()
    clock=21500
    capture.onWords(own,'Please open the window.',[],true,clock,{from:21000,removed:true})
    assert.equal(box.value.trim(),'Please open the window.')
    assert.equal(changes,1);assert.equal(sends,0)
  }finally{mic.set(false);Object.assign(globalThis,globals)}
})

test('a connected window does not start live speech by itself',()=>{
  let fetches=0,opens=0
  const oldFetch=Object.getOwnPropertyDescriptor(globalThis,'fetch')
  globalThis.fetch=()=>{fetches++}
  const oldNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{getUserMedia(){opens++}}}})
  try{
    const prefs={liveMic:false,liveMicDelay:1000,speech:''}
    const box={value:'',selectionStart:0,selectionEnd:0,addEventListener(){}}
    const element={hidden:true,style:{setProperty(){}},firstElementChild:{},lastElementChild:{textContent:''},addEventListener(){},setAttribute(){}}
    const button={dataset:{},...element}
    const mic=bindLiveMic({key:'',room:()=>null,box,button,preview:element,countdown:element,form:{},route:()=>'',prefs,save(){},refresh(){},caption:()=>[],notify(){}})
    mic.connection(true)
    mic.connection(false)
    mic.connection(true)
    assert.equal(prefs.liveMic,false)
    assert.equal(fetches,0)
    assert.equal(opens,0)
  }finally{
    if(oldFetch)Object.defineProperty(globalThis,'fetch',oldFetch)
    else delete globalThis.fetch
    if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator)
    else delete globalThis.navigator
  }
})
