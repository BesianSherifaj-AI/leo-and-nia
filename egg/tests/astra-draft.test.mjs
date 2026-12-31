// MUTATION: egg/web/app.js, line 343, old: if(!fresh||!status?.ready||epoch!==mindEpoch||route!==speechRoute()||draft!==input.value){, new: if(!fresh||!status?.ready||epoch!==mindEpoch||draft!==input.value){
// In-memory DOM and browser boundaries adapted from gui-mind.test.mjs.
// Import the real studio with a connected room and an independent private draft.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
class Element {
  constructor(tag){
    this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:1
    this.childNodes=[];this.attributes={};this.dataset={};this.className='';this.value=''
    this.scrollHeight=this.scrollTop=0;this.clientHeight=420
    this.style={setProperty(k,v){this[k]=v},getPropertyValue(k){return this[k]}}
    this.classList={
      contains:k=>this.className.split(' ').includes(k),
      toggle:(k,on)=>{this.className=[...this.className.split(' ').filter(c=>c&&c!==k),...(on?[k]:[])].join(' ')},
      add:k=>this.classList.toggle(k,true), remove:k=>this.classList.toggle(k,false)
    }
  }
  get parentNode(){return this.parentElement}
  get value(){return this._value||""}
  set value(v){this._value=this.tagName==="SELECT"&&!this.children.some(n=>n.value===String(v))?"":String(v)}
  get children(){return this.childNodes.filter(n=>n.nodeType===1)}
  get options(){return this.children}
  get firstChild(){return this.childNodes[0]}
  get firstElementChild(){return this.children[0]}
  get lastChild(){return this.childNodes.at(-1)}
  get previousSibling(){return this.previousElementSibling}
  get previousElementSibling(){const list=this.parentElement.children;return list[list.indexOf(this)-1]}
  get textContent(){return this.data??this.childNodes.map(n=>n.textContent).join('')}
  set textContent(v){this.replaceChildren(v)}
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='id')this.id=v;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-(.)/g,(_,c)=>c.toUpperCase())]=String(v)}
  getAttribute(k){return this.attributes[k]??null}
  hasAttribute(k){return k in this.attributes}
  removeAttribute(k){delete this.attributes[k]}
  remove(){if(this.parentElement)this.parentElement.childNodes=this.parentElement.childNodes.filter(n=>n!==this);this.parentElement=null}
  insertBefore(n,next){n.remove();n.parentElement=this;this.childNodes.splice(next?this.childNodes.indexOf(next):this.childNodes.length,0,n)}
  append(...nodes){for(const n of nodes)this.insertBefore(n instanceof Element?n:document.createTextNode(String(n)))}
  prepend(n){this.insertBefore(n,this.childNodes[0])}
  before(n){this.parentElement.insertBefore(n,this)}
  after(n){this.parentElement.insertBefore(n,this.parentElement.childNodes[this.parentElement.childNodes.indexOf(this)+1])}
  replaceWith(n){this.before(n);this.remove()}
  replaceChildren(...nodes){this.childNodes=[];this.append(...nodes)}
  matches(q){
    if(q==='dialog:modal')return this.tagName==='DIALOG'&&this.open
    if(q.includes(','))return q.split(',').some(k=>this.matches(k))
    if(q.startsWith('.'))return this.classList.contains(q.slice(1))
    if(q.startsWith('#'))return this.id===q.slice(1)
    const m=q.match(/^(\w*)\[([\w-]+)(?:="?([^"\]]+)"?)?\]$/)
    if(m)return (!m[1]||this.matches(m[1]))&&(m[3]===undefined?this.hasAttribute(m[2]):(this[m[2]]||this.getAttribute(m[2]))===m[3])
    return this.tagName===q.toUpperCase()
  }
  closest(q){return this.matches(q)?this:this.parentElement?.closest(q)}
  contains(n){return !!n&&(n===this||this.contains(n.parentElement))}
  querySelector(q){return this.querySelectorAll(q)[0]}
  querySelectorAll(q){
    if(q.startsWith(':scope > '))return this.children.filter(n=>n.matches(q.slice(9)))
    if(q.includes('] ')){const [outer,inner]=q.split(' ');return this.querySelectorAll(outer).flatMap(n=>n.querySelectorAll(inner))}
    return this.children.flatMap(n=>[...(n.matches(q)?[n]:[]),...n.querySelectorAll(q)])
  }
  addEventListener(){}
  showModal(){this.open=true}
  close(){this.open=false;this.onclose?.()}
  focus(){document.activeElement=this}
  blur(){document.activeElement=document.body}
  click(){if(!this.disabled)this.onclick?.({target:this})}
}

test('a pending Ask cannot follow a change of recipient or privacy',async t=>{
  const noop=()=>{},listen=noop
  const el=tag=>new Element(tag)
  const root=el('html'),body=el('body')

  root.append(body)
  const $=id=>root.querySelector('#'+id)
  const browser={
    window:globalThis,innerWidth:1200,location:{hash:''},history:{replaceState:noop},
    document:{body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),createTextNode:data=>Object.assign(el('#text'),{data}),
      getElementById:$,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),createTreeWalker:()=>({nextNode:noop}),
      addEventListener:listen,removeEventListener:noop},
    addEventListener:listen,removeEventListener:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}},
    fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:k=>k==='egg'?'{"crew":false,"toured":true}':null,setItem:noop}
  }
  const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{tasks:[],book:[],mood:{}}]))
  const current={isolated:true,provider:'local',ready:true,generation:2,label:'Fixture'}
  const sent=[],calls=[],voice=[]
  let pending,callbacks
  function api(path){
    calls.push(path)
    assert.equal(path,'status')
    return pending?.promise??current
  }
  const room={live:true,role:'host',connection:1,s:{minds,people:{Leo:{},Nia:{}},sky:{hour:2}},h:{settings:{manner:'ask'},minds,chat:[],session:'fixture'},
    send(...args){if(!this.live)return false;sent.push(args);return true},api}
  const scene={ready:new Promise(noop),hear:noop,select:noop,setQuality:noop}
  browser.guiFixtures={
    'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
    'scene.js':{createSceneAsync:async()=>scene},'picture-entry.js':{people:[]},
    'recorder.js':{watchViewer:()=>noop},'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
    'phonepanel.js':{studioPhone:(_,__,before)=>{
      const button=el('button');before.before(button)
      return {reviewDraft:()=>false,update:noop}
    }},
    'pixel-controller.js':{createPixelController:()=>({reset:noop,observe:()=>false}),viewerBuffer:noop},
    'mic.js':{bindLiveMic:()=>({connection:noop,destination:noop,sent:noop,pushToTalk:noop,world:noop,
      talked:()=>voice.push('talked'),halted:who=>voice.push(['halted',who])}),createMic:noop}
  }
  const old=new Map()
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  for(const key of [...Object.keys(browser),'egg'])old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
  t.after(()=>{
    for(const [key,desc] of old)if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key]
  })
  Object.assign(globalThis,browser)
  for(const [,tag,id] of readFileSync(new URL('../web/index.html',import.meta.url),'utf8').matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
    const n=el(tag);n.id=id;body.append(n)
  }
  $('say').maxLength=1800;$('stage').append($('command'));$('command').append($('say'),$('private'),$('to'),$('send'))
  $('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
  for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
  const hook=registerHooks({load(url,ctx,next){
    const name=url.split('/').at(-1),mock=browser.guiFixtures[name]
    if(!mock)return next(url,ctx)
    return {format:'module',shortCircuit:true,source:'export const {'+Object.keys(mock).join(',')+'}=globalThis.guiFixtures["'+name+'"]'}
  }})
  try{await import('../web/app.js')}finally{hook.deregister()}
  callbacks.state('live');callbacks.ready()
  await new Promise(setImmediate)
  t.mock.timers.tick(0)
  const submit=()=>$('command').onsubmit({preventDefault:noop})
  const draft='Private question about the garden'
  for(const change of ['recipient','privacy','text']){
    $('say').value=''
    window.egg.app.draft('Nia')
    $('say').value=draft
    assert.deepEqual([$('to').value,$('private').checked],['Nia',true])
    pending=Promise.withResolvers()
    calls.length=0
    const sending=submit()
    assert.deepEqual(calls,['status'])
    if(change==='recipient')$('to').value='Leo'
    if(change==='privacy')$('private').checked=false
    if(change==='text')$('say').value='Revised question'
    pending.resolve(current)
    await sending
    assert.deepEqual(sent,[],change)
    assert.deepEqual(voice,[],change)
    assert.equal($('say').value,change==='text'?'Revised question':draft)
  }
  pending=null
  await submit()
  assert.deepEqual(sent,[['chat','Nia','Revised question','Nia','ask']])
  assert.equal($('say').value,'')
  assert.ok(voice.length>0&&voice.every(event=>event==='talked'))

  // With delivery receipts the microphone should only hear about an accepted Ask.
  voice.length=0
  $('say').value='Follow-up question'
  room.deliver=async()=>false
  await submit()
  assert.equal($('say').value,'Follow-up question')
  assert.equal(sent.length,1)
  assert.deepEqual(voice,[])
  room.deliver=async(...args)=>room.send(...args)
  await submit()
  assert.deepEqual(sent.slice(1),[['chat','Nia','Follow-up question','Nia','ask']])
  assert.deepEqual(voice,['talked'])
  assert.equal($('say').value,'')
})
