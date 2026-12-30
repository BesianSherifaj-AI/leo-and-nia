import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {bindLiveMic} from '../web/mic.js'

const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8')
const lines=source.split('\n')
const take=pattern=>lines.find(line=>pattern.test(line))
const boxLine=take(/^const box=/)
const prefsLine=take(/^const prefs=/)
const storedLine=take(/^try\{Object\.assign\(prefs/)
const micLine=take(/^prefs\.liveMic=/)
const keepLine=take(/^  keep\(\)\{box\(localStorage/)
assert.ok(boxLine&&prefsLine&&storedLine&&micLine&&keepLine)

test('live microphone is off at start and is not saved',()=>{
  const stored={egg:JSON.stringify({liveMic:true,quality:'high',liveMicDelay:1000})}
  const localStorage={getItem:key=>stored[key]??null,setItem:(key,value)=>stored[key]=value}
  const app=vm.runInNewContext(`${boxLine}\n${prefsLine}\n${storedLine}\n${micLine}\nconst app={${keepLine}}; ({prefs,keep:app.keep.bind(app)})`,{localStorage})
  assert.equal(app.prefs.liveMic,false)
  assert.equal(app.prefs.quality,'high')
  assert.equal(app.prefs.liveMicDelay,1000)
  app.prefs.liveMic=true
  app.keep()
  const saved=JSON.parse(stored.egg)
  assert.equal(Object.hasOwn(saved,'liveMic'),false)
  assert.equal(saved.quality,'high')
  assert.equal(saved.liveMicDelay,1000)
})

test('a connected window does not start live speech by itself',()=>{
  let fetches=0,opens=0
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
    assert.equal(fetches,0)
    assert.equal(opens,0)
  }finally{
    delete globalThis.fetch
    if(oldNavigator)Object.defineProperty(globalThis,'navigator',oldNavigator)
    else delete globalThis.navigator
  }
})
