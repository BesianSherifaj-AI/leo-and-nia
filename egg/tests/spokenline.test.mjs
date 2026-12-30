import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setLanguage,t} from '../web/lang.js'
import {createSpokenLine} from '../web/spokenline.js'

class Node{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.attributes={};this.className='';this.hidden=false;this._text='';this.dataset={}}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('')}
  set textContent(v){this._text=String(v);this.children=[]}
  append(...nodes){for(const n of nodes){if(n.parent)n.parent.children=n.parent.children.filter(child=>child!==n);n.parent=this;this.children.push(n)}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  setAttribute(k,v){this.attributes[k]=String(v)}
  querySelector(){return null}
  remove(){this.removed=true;if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this)}
}
const doc={createElement:tag=>new Node(tag)}
const setup=()=>{const root=new Node(),timers=[];const line=createSpokenLine({root,document:doc,stopTimer:(fn,ms)=>{const t={fn,ms,cleared:false};timers.push(t);return t},clearTimer:t=>{if(t)t.cleared=true}});return {root,line,timers}}
const text=root=>root.children.flatMap(n=>n.children||[]).map(n=>n.textContent).join('|')

test('opening, listening and writing states update the status head',()=>{
  const {root,line}=setup()
  line.state('opening');assert.match(root.textContent,/Opening the microphone/)
  line.state('on');assert.match(root.textContent,/Listening. Speak now/)
  assert.equal(root.children[0].dataset.state,'on')
  line.state('writing');assert.match(root.textContent,/Writing down what you said/)
})

test('words get send status, outcomes, private and unsure details, and unknown refs are ignored',()=>{
  const {root,line}=setup()
  line.words(1,'Both hands up',{secret:true,to:'Nia'})
  assert.equal(line.result({ref:999,did:'sent',who:['Leo']}),false)
  assert.equal(line.result({ref:1,did:'sent',who:['Nia'],unsure:true}),true)
  assert.match(root.textContent,/→ Nia/);assert.match(root.textContent,/private/);assert.match(root.textContent,/Not heard clearly/)
  line.words(2,'Freeze')
  line.result({ref:2,did:'stopped',who:['Leo','Nia']});assert.match(root.textContent,/Stopped: Leo, Nia/)
  line.words(3,'Sit down',{to:'Nia'})
  line.result({ref:3,did:'refused',who:['Leo']});assert.match(root.textContent,/Private is set to Nia, but you said Leo/)
})

test('offline can retry, empty and failures show their explanations, and late replies replace timeout',()=>{
  const {root,line,timers}=setup()
  line.words(1,'Walk');timers[0].fn();assert.match(root.textContent,/No answer from the world yet/)
  line.result({ref:1,did:'offline',who:[]});assert.match(root.textContent,/No mind is connected/)
  root.children[1].children[0].children[1].children[0].onclick()
  line.words(2,'No one');line.result({ref:2,did:'empty'});assert.match(root.textContent,/Nobody lives here/)
  line.fail('Microphone failed');assert.match(root.textContent,/Microphone failed/)
})

test('private held and offline rows show their recipient without the viewer note',()=>{
  const {root,line}=setup()
  line.hold('Private line','Press Send.',{to:'Nia',secret:true})
  assert.match(root.textContent,/→ Nia/);assert.match(root.textContent,/private/)
  assert.doesNotMatch(root.textContent,/Viewers may see these words/)
  line.words(9,'Stop',{to:'Leo',secret:true})
  line.result({ref:9,did:'offline',who:[],stopped:['Leo']})
  assert.match(root.textContent,/Stopped: Leo · No mind is connected/)
  assert.match(root.textContent,/→ Leo/);assert.match(root.textContent,/private/)
})

test('stopped names lead sent and refused details',()=>{
  const {root,line}=setup()
  line.words(1,'Stop, Nia, sit down',{to:'Nia'})
  line.result({ref:1,did:'sent',who:['Nia'],stopped:['Nia']})
  assert.match(root.textContent,/Stopped: Nia · → Nia/)
  line.words(2,'Stop, Leo, sit down',{to:'Nia'})
  line.result({ref:2,did:'refused',who:['Leo'],stopped:['Leo']})
  assert.match(root.textContent,/Stopped: Leo · Not sent/)
})

test('only three sentences remain and held sentences persist until dismissed',()=>{
  const {root,line,timers}=setup()
  line.hold('Keep this','Press Send.',{send:true})
  line.words(1,'One');line.result({ref:1,did:'sent',who:['Nia']})
  line.words(2,'Two');line.result({ref:2,did:'sent',who:['Leo']})
  line.words(3,'Three');line.result({ref:3,did:'sent',who:['Nia']})
  const list=root.children[1]
  assert.equal(list.children.length,4)
  assert.match(root.textContent,/Keep this/)
  assert.equal(line.hasHeld(),true)
  line.dismissHeld();assert.equal(line.hasHeld(),false)
  assert.equal(list.children.length,3)
})

test('expiry drops the row and hides the empty box; retry replaces the old row',()=>{
  const {root,line,timers}=setup()
  const row=line.words(1,'Walk')
  line.result({ref:1,did:'sent',who:['Nia']})
  timers.at(-1).fn()
  assert.equal(root.children[1].children.includes(row.node),false)
  assert.equal(root.hidden,true)
  const held=line.hold('Again','Press Send.')
  held.actions.children[0].onclick()
  assert.equal(root.children[1].children.includes(held.node),false)
})

test('viewer note appears once under words and not under a failure',()=>{
  const {root,line}=setup()
  line.words(1,'Hello')
  assert.equal((root.textContent.match(/Viewers may see these words\./g)||[]).length,1)
  line.fail('Microphone failed')
  assert.equal((root.textContent.match(/Viewers may see these words\./g)||[]).length,1)
  const notes=root.children[1].children.flatMap(row=>row.children[0].children.filter(child=>child.className==='spoken-viewer-note'))
  assert.equal(notes.length,1)
})

test('like rows keep at most two fading rows and leave other waiting rows alone',()=>{
  const {root,line,timers}=setup()
  line.hold('Mine','Press Send.')
  for(let i=1;i<=4;i++)line.hold('Heard '+i,'This sounds like something a resident just said.',{fade:45000,like:true})
  for(let i=1;i<=4;i++)line.hold('Other '+i,'You spoke while a resident was speaking.',{fade:45000})
  const shown=root.children[1].children.map(row=>row.children[0].children[0].textContent)
  assert.deepEqual(shown,['Mine','Heard 3','Heard 4','Other 1','Other 2','Other 3','Other 4'])
  assert.deepEqual([1,2,3,4].map(i=>root.textContent.includes('Other '+i)),[true,true,true,true])
  for(const timer of timers)if(!timer.cleared&&timer.ms===45000)timer.fn()
  assert.equal(root.textContent.includes('Mine'),true)
  assert.deepEqual([1,2,3,4].map(i=>root.textContent.includes('Heard '+i)),[false,false,false,false])
  assert.deepEqual([1,2,3,4].map(i=>root.textContent.includes('Other '+i)),[false,false,false,false])
})

test('a language switch updates the held private route and actions without changing the words',async()=>{
  const {line}=setup(),row=line.hold('Private draft','Press Send.',{secret:true,to:'Nia'})
  const [send,dismiss]=row.actions.children
  const previous=globalThis.fetch,priorDoc=globalThis.document
  globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(readFileSync(url,'utf8'))})
  globalThis.document={documentElement:{},createTreeWalker(){
    const nodes=[row.body,row.detail,send,dismiss]
    return {nextNode:()=>nodes.shift()}
  }}
  try{
    for(const code of ['ar','de','en']){
      assert.ok(await setLanguage(code,{save:false}))
      assert.equal(row.body.textContent,'Private draft')
      assert.equal(row.detail.textContent,[t('Press Send.'),t('→ {names}',{names:'Nia'}),t('private')].join(' · '))
      assert.equal(send.dataset.enLabel,'Send')
      assert.equal(send.textContent,t('Send'))
      assert.equal(send.attributes['aria-label'],t('Send spoken words'))
      assert.equal(dismiss.attributes['aria-label'],t('Dismiss spoken words'))
    }
  }finally{
    await setLanguage('en',{save:false})
    globalThis.fetch=previous
    if(priorDoc===undefined)delete globalThis.document
    else globalThis.document=priorDoc
  }
})

test('a refused uncertain public recipient is never labelled as a private message',()=>{
  const {root,line}=setup()
  line.words(1,'Nia Forward',{secret:false,to:'Leo',unsure:true})
  line.result({ref:1,did:'refused',who:['Nia'],unsure:true})
  assert.match(root.textContent,/Check the recipient/)
  assert.doesNotMatch(root.textContent,/Private is set/)
})
