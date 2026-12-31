// Exercise the original studio modules against an in-memory document and room.
// No browser, sockets, graphics context, hardware, model, storage or timers.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {h} from '../web/ui.js'
import {cascade,element} from './layout-cascade.mjs'
// In-memory DOM and boundary stubs adapted from audit-gui.test.mjs.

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
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'||k==='title')this[k]=v;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-(.)/g,(_,c)=>c.toUpperCase())]=String(v)}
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
  addEventListener(type,fn){(this.listeners??={})[type]??=[];this.listeners[type].push(fn)}
  dispatch(type,event){for(const fn of this.listeners?.[type]||[])fn(event)}
  showModal(){this.open=true}
  close(){this.open=false;this.onclose?.()}
  focus(){document.activeElement=this}
  blur(){document.activeElement=document.body}
  click(){if(!this.disabled)this.onclick?.({target:this})}
}

const noop=()=>{},listeners={},timers=new Map()
let i=0
const el=tag=>new Element(tag)
const root=el('html'),body=el('body')

root.append(body)
const $=id=>root.querySelector('#'+id)
const listen=(event,fn)=>(listeners[event]??=[]).push(fn)
Object.assign(globalThis,{
  window:globalThis,innerWidth:1200,location:{hash:''},history:{replaceState:noop},
  document:{body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),createTextNode:data=>Object.assign(el('#text'),{data}),
    getElementById:$,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),createTreeWalker:()=>({nextNode:noop}),
    addEventListener:listen,removeEventListener:noop},
  addEventListener:listen,removeEventListener:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}},
  setInterval:()=>1,setTimeout(fn,ms){timers.set(++i,{fn,ms});return i},clearTimeout:id=>timers.delete(id),
  fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:k=>k==='egg'?'{"crew":false,"toured":true}':null,setItem:noop}
})
for(const [,tag,id] of readFileSync(new URL('../web/index.html',import.meta.url),'utf8').matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
  const n=el(tag);n.id=id;body.append(n)
}
$('say').maxLength=1800;$('stage').append($('command'));$('command').append($('say'),$('private'),$('to'),$('send'))
$('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{residentId:n+"-id",tasks:[],book:[],mood:{}}]))
const calls=[],errors=[],sent=[]
let current={provider:'manual',ready:false,generation:0,isolated:true}
const model={label:'Shared <model>',vision:true,slots:2,context:8192}
function api(path,data){
  calls.push([path,data])
  if(path==='status')return current
  if(path==='providers')return {provider:data.provider,models:[{...model,id:data.provider+'-ticket'}]}
  if(path==='select')return current={...current,...model,sees:true,latency:{samples:2,meanModelMs:273},provider:data.provider,ready:data.provider!=='manual',generation:current.generation+1}
  throw Error('Unexpected operation')
}
const room={live:true,role:'host',connection:1,s:{minds,people:{Leo:{},Nia:{}},sky:{hour:2}},h:{settings:{},minds,chat:[],session:'fixture'},
  send(...args){if(!this.live)return false;sent.push(args);return true},api}
const scene={ready:new Promise(noop),hear:noop,select:noop,setQuality:noop}
let callbacks,mic,live,talks=0
const halts=[]
globalThis.guiFixtures={
  'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
  'scene.js':{createSceneAsync:async()=>scene},'picture-entry.js':{people:[]},
  'recorder.js':{watchViewer:()=>noop},'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
  'mic.js':{bindLiveMic:options=>{live=options;return {connection:noop,destination:noop,sent:noop,pushToTalk:noop,talked:()=>talks++,halted:(...a)=>halts.push(a),world:noop}},createMic:options=>(mic=options)},
  'phonepanel.js':{sendPhone:()=>{},studioPhone:(_,__,before)=>{
    const button=el('button');before.before(button)
    return {reviewDraft:()=>false,update:noop}
  }},
  'pixel-controller.js':{createPixelController:()=>({reset:noop,observe:()=>false}),viewerBuffer:noop},
}
const hook=registerHooks({load(url,ctx,next){
  const name=url.split('/').at(-1),mock=guiFixtures[name]
  if(!mock)return next(url,ctx)
  return {format:'module',shortCircuit:true,source:'export const {'+Object.keys(mock).join(',')+'}=globalThis.guiFixtures["'+name+'"]'}
}})
const tick=async()=>{await new Promise(setImmediate);for(const [id,{fn,ms}] of timers)if(ms<=250){timers.delete(id);fn()}}

const tab=id=>$('tabs').querySelector('[value='+id+']')
const submit=()=> $('command').onsubmit({preventDefault:noop})
$('command').requestSubmit=submit
const old=console.error
console.error=e=>errors.push(e.stack||String(e))
await import('../web/app.js')
const {mindState,orderHelp}=await import('../web/mind-picker.js')
hook.deregister()
assert.deepEqual(errors,[])
const {app}=window.egg
callbacks.state('live');callbacks.ready();await tick()

console.error=old
const panel=q=>$('panel').querySelector(q)
const sources=()=>$('panel').querySelectorAll('.mind-source')
const check=()=>panel('.mind-check').click()
const apply=()=>panel('.mind-picker').querySelector('.main')
const choose=(i=0)=>{
  const r=panel('.mind-options').children[i].firstElementChild
  r.checked=true;r.onchange()
  return r
}
const deferred=()=>Promise.withResolvers()

function spokenRow(words){
  for(const row of $('spoken').querySelectorAll('section')){
    if(row.querySelector('.spoken-text').textContent===words)return row
  }
  assert.fail('Missing spoken row for '+words)
}

test('Mind status distinguishes manual, demo and disconnected provider states',()=>{
  const manual=mindState({provider:'manual',ready:false})
  assert.equal(manual.mode,'manual')
  assert.match(manual.title,/Manual mode/)
  const lost={provider:'manual',ready:false,manualOrders:false}
  assert.equal(mindState(lost).mode,'lost')
  assert.match(orderHelp(lost),/wait/i)
  const demo=mindState({provider:'manual',ready:false,demo:true})
  assert.equal(demo.mode,'demo')
  assert.match(demo.title,/Demo mode/)
  const disconnected=mindState({provider:'local',ready:false,detail:'Worker unavailable'})
  assert.equal(disconnected.mode,'disconnected')
  assert.match(disconnected.title,/Local · disconnected · Worker unavailable/)
  assert.match(mindState({provider:'vast',ready:true,label:'Fixture'}).title,/Vast · Fixture/)
  assert.deepEqual(mindState({provider:'manual',ready:false,link:{trying:true}}),
    {title:'Taking up the same link again · Quick orders available',badge:'Mind reconnecting',mode:'trying'})
  assert.equal(orderHelp({provider:'manual',ready:false,link:{trying:true}}),
    'The link to the model is being taken up again. Ask needs a connected model.')
})

test('relink controls send their switch, restore failures, and show newest safe log text',async()=>{
  let status={provider:'manual',ready:false,generation:5,link:{again:false,trying:false,log:[
    {at:'23:46:01',text:'old'}, {at:'23:46:02',text:'middle'}, {at:'23:46:03',text:'new'}, {at:'23:46:04',text:'latest'}]}}
  const sent=[],room={connection:1,live:true,role:'host',api:async(path,data)=>{sent.push([path,data]);if(failRelink)throw Error('failed')}}
  let failRelink=false,open,bind
  const app={room,mindMode:'providers',mindEpoch:1,status:()=>status,poll:async()=>{},focusChat:noop}
  const c={onOpen:fn=>open=fn,onClose:noop,bind:fn=>bind=fn}
  const nodes=(await import('../web/mind-picker.js')).mindPicker(c,app)
  const root=h('div',null,nodes);open()
  const find=q=>root.querySelector(q),relink=find('.mind-relink'),box=relink.querySelector('input')
  assert.deepEqual(find('.mind-log').children.map(n=>n.textContent),['23:46:04 latest','23:46:03 new','23:46:02 middle'])
  box.checked=true;await box.onchange()
  assert.deepEqual(sent.at(-1),['relink',{again:true}])
  status.link.again=true;bind()
  failRelink=true;box.checked=false;await box.onchange()
  assert.equal(box.checked,true)
  assert.match(relink.textContent,/The switch was not changed/)
  status={provider:'manual',ready:false,generation:5}
  bind()
  assert.equal(find('.mind-relink').hidden,true)
})


test('compact layout keeps the stage and composer usable while the side rail opens or closes',()=>{
  const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8')
  assert.match(css,/@media\(max-width:980px\)[\s\S]*?body:not\(\.clean\) #side\{grid-area:auto;position:fixed/)
  assert.match(css,/body:not\(\.clean\)\{grid-template-columns:138px minmax\(0,1fr\)\}/)
  assert.match(css,/body:not\(\.clean\) #side\{[^}]*inset:60px 8px 260px auto/)
  assert.match(css,/body:not\(\.clean\) #side\.shut\{inset-inline-end:8px;width:64px;grid-template-columns:0 64px\}/)
  assert.match(css,/body:not\(\.clean\) #side\.shut #tabs\{padding:0;overflow:hidden\}/)
  assert.match(css,/body:not\(\.clean\) #side\.shut #tabs button\{box-sizing:border-box;width:100%;min-width:0;overflow:hidden\}/)
  assert.match(css,/@media\(min-width:621px\) and \(max-width:980px\)[\s\S]*?body:not\(\.clean\) #command\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/)
  assert.match(css,/@media\(max-width:620px\)[\s\S]*?grid-template-columns:138px minmax\(0,1fr\)/)
  assert.match(css,/body:not\(\.clean\) #command\{display:grid;grid-template-columns:minmax\(64px,1\.1fr\) minmax\(44px,\.8fr\) minmax\(64px,1\.1fr\) minmax\(46px,\.8fr\)/)
  assert.match(css,/body:not\(\.clean\) #to\{grid-column:1;width:100%;max-width:none;min-width:64px/)
  assert.match(css,/body:not\(\.clean\) #say-wrap\{grid-column:2\/-1/)
  assert.match(css,/body:not\(\.clean\) #stage #command #mic\{min-width:44px\}/)
  assert.match(css,/body:not\(\.clean\) #stage #command #live-mic\{min-width:64px\}/)
  assert.match(css,/body:not\(\.clean\) #secret\{grid-column:1/)
  for(const selector of ['#manner','#to','#say-wrap','#secret','#mic','#live-mic','#send'])
    assert.match(css,new RegExp('body:not\\(\\.clean\\) '+selector.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')))
  assert.match(css,/body:not\(\.clean\) #dock\{bottom:174px\}/)
})

test('optional GUI repair stylesheet is gated and contains the compact layout facts',()=>{
  const css=readFileSync(new URL('../web/gui-repair.css',import.meta.url),'utf8')
  assert.match(css,/^\/\*[\s\S]*?\*\/\n\/\*[\s\S]*?\*\/\n:root\[data-gui="2"\]\{/)
  assert.equal(app.prefs.guiRepair,false)
  assert.equal(root.getAttribute('data-gui'),null)
  app.prefs.guiRepair=true;app.layoutRepair()
  assert.equal(root.dataset.gui,'2')
  app.prefs.guiRepair=false;app.layoutRepair()
  assert.equal(root.hasAttribute('data-gui'),false)
  tab('settings').click()
  const repair=panel('#layout-repair')
  assert.ok(repair)
  assert.equal(repair.querySelector('span').firstChild.textContent,'Repaired layout')
  repair.firstElementChild.checked=true;repair.firstElementChild.onchange()
  assert.equal(root.dataset.gui,'2')
  repair.firstElementChild.checked=false;repair.firstElementChild.onchange()
  assert.equal(root.hasAttribute('data-gui'),false)
  assert.equal((css.match(/@media\(max-width:980px\)/g)||[]).length,1)
  assert.match(css,/body\.layout-side-normal #side\{grid-area:stage\}/)
  assert.match(css,/\.layout-edge \.resize-grip\{display:none\}/)
  assert.match(css,/@media\(max-width:720px\)[\s\S]*?#command\{grid-template-rows:38px 38px 38px\}/)
  assert.match(css,/--cmd:92px/)
  assert.match(css,/--cmd:136px/)
  assert.match(css,/--tray:calc\(var\(--cmd\) \+ var\(--shelf\) \+ var\(--ask-space\)\)/)
  assert.match(css,/&:root body\.layout-crew-normal #crew\{padding-inline:9px 41px\}/)
  assert.match(css,/&:root body\.layout-side-normal #panel\{padding-inline:41px 5px\}/)
  assert.match(css,/body #stage #command #send\{[^}]*min-width:0;max-width:none;width:100%;justify-self:stretch;padding-inline:6px;white-space:nowrap\}/)
  assert.match(css,/body\.clean :is\(#crew,#side,#top,#tools,#command,#cams\)\{display:none!important\}/)
  assert.match(css,/body:is\(\.clean,\.layout-empty\) #stage #world\{height:100%!important\}/)
  assert.match(css,/body #stage #ask-guide\{position:absolute;inset:auto 0 100% 0;[^}]*justify-content:space-between/)
})

test('the open side panel leaves the step-in buttons free',()=>{
  const css=readFileSync(new URL('../web/gui-repair.css',import.meta.url),'utf8')
  const studio=readFileSync(new URL('../web/studio.css',import.meta.url),'utf8')
  const base=readFileSync(new URL('../web/style.css',import.meta.url),'utf8')
  assert.match(css,/body\.layout-side-normal:not\(:has\(#stage>\.stage-grips\)\):has\(#body:not\(\[hidden\]\)\) #side\{margin-block-end:calc\(var\(--tray\) \+ min\(112px,22dvh\) \+ 8px\)\}/)
  assert.match(css,/#crew\{max-height:min\(214px,22dvh\)\}/)
  assert.match(studio,/#stage #body:not\(\[hidden\]\)\{[^}]*max-height:40cqh;overflow:auto/)
  assert.match(base,/#body button\{[^}]*white-space:normal/)
  assert.match(css,/--cmd:92px;--shelf:48px;--ask-space:0px;--tray:calc\(var\(--cmd\) \+ var\(--shelf\) \+ var\(--ask-space\)\)/)
  assert.match(css,/body #stage #dock\{[^}]*bottom:calc\(var\(--cmd\) \+ var\(--ask-space\)\)/)
  assert.match(css,/body\{--cmd:136px\}/)
  assert.match(css,/body #top #toolbarStop\{min-width:32px\}/)
})

test('camera buttons, eye label and hint follow the reading direction beside the panel',()=>{
  const css=readFileSync(new URL('../web/gui-repair.css',import.meta.url),'utf8')
  const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,selector,declarations])=>({selector:selector.trim(),declarations}))
  const targets=['#cams','.eye-toggle','.eye-details','#hint']
  const sideRules=rules.filter(({selector})=>selector.includes('layout-side-normal')&&targets.some(target=>selector.includes(target)))
  assert.ok(sideRules.length>=4)
  assert.ok(sideRules.every(({declarations})=>!/(?:^|;)\s*(?:left|right)\s*:/.test(declarations)))
  for(const target of targets)assert.ok(sideRules.some(({selector,declarations})=>selector.includes(target)&&/inset-inline:8px auto/.test(declarations)),`${target} uses the reading direction`)
  const edgeLayouts=['layout-side-normal','layout-side-full','layout-crew-normal','layout-crew-full']
  const edgeRules=rules.filter(({selector})=>(selector.includes('.layout-edge.side')||selector.includes('.layout-edge.crew'))&&edgeLayouts.some(layout=>selector.includes(layout)))
  assert.ok(edgeRules.every(({declarations})=>!/(?:^|;)\s*margin\s*:\s*[^;\s]+\s+[^;\s]+\s+[^;\s]+\s+[^;\s]+(?:\s*;|$)/.test(declarations)))
  assert.ok(rules.some(({selector,declarations})=>selector==='body.layout-side-normal #stage:has(#hud:not([hidden]) .eye-toggle[aria-expanded=true]) #hint'&&/visibility:hidden/.test(declarations)))
  assert.ok(rules.some(({selector,declarations})=>selector==='body #stage #ask-note'&&/white-space:normal/.test(declarations)))
})

test('All tools prints no null word',()=>{
  tab('more').click()
  const nodes=[],walk=node=>{for(const child of node.childNodes){if(child.nodeType===3)nodes.push(child);walk(child)}}
  walk($('panel'))
  assert.ok(nodes.every(node=>node.data!=='null'))
  assert.ok($('panel').querySelector('.catalog').querySelectorAll('button').length>=5)
})

test('world editor arena label uses the imported message function',()=>{
  const source=readFileSync(new URL('../web/worldeditor.js',import.meta.url),'utf8')
  assert.match(source,/fillText\(String\(msg\('Arena'\)\)/)
  assert.doesNotMatch(source,/for\(const t of[\s\S]{0,120}?\bt\(['"]Arena/)
})

test('a refused remote key keeps the denied help state until a later retry',async()=>{
  const original={fetch:globalThis.fetch,WebSocket:globalThis.WebSocket,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval}
  const states=[],timeouts=[],sockets=[];let calls=0
  globalThis.fetch=async()=>{calls++;if(calls===1)return {status:403};if(calls===2)throw Error('offline');return {status:200,json:async()=>({url:'mock'})}}
  globalThis.setTimeout=(fn,ms)=>{timeouts.push({fn,ms});return timeouts.length}
  globalThis.clearTimeout=()=>{}
  globalThis.setInterval=()=>1;globalThis.clearInterval=()=>{}
  globalThis.WebSocket=class{constructor(){this.readyState=0;sockets.push(this)}send(){}close(){this.readyState=3}}
  try{
    const {connect}=await import('../web/remote.js?denied')
    const c=connect('fixture',{state:value=>states.push(value)})
    await new Promise(setImmediate)
    assert.deepEqual(states,['denied'])
    assert.equal(timeouts[0].ms,6000)
    timeouts.shift().fn();await new Promise(setImmediate)
    assert.deepEqual(states,['denied','waiting'])
    timeouts.shift().fn();await new Promise(setImmediate)
    const socket=sockets[0];socket.onmessage({data:JSON.stringify({full:true,engineId:1,snap:{time:1}})})
    assert.equal(states.at(-1),'live')
    socket.onclose();assert.equal(states.at(-1),'waiting')
    c.dispose()
  }finally{Object.assign(globalThis,{fetch:original.fetch,WebSocket:original.WebSocket,setTimeout:original.setTimeout,clearTimeout:original.clearTimeout,setInterval:original.setInterval,clearInterval:original.clearInterval})}
})

test('manual boot and opening Mind never discover or select a model',async()=>{
  assert.deepEqual(errors,[])
  assert.equal(app.mindMode,'providers')
  assert.ok(mic&&live&&!$('mic').disabled)
  assert.match($('mindText').textContent,/offline/)
  app.draft('Nia');$('say').value='Unsent fixture'
  $('mind').click();await tick()
  assert.deepEqual(calls,[['status',{}]])
  assert.match($('panel').textContent,/Quick orders/)
  assert.equal(sources()[0].getAttribute('aria-pressed'),'true')
  assert.ok(apply().disabled)
})

test('independent checks, explicit selection and reconnect keep the private draft',async()=>{
  check();await tick()
  assert.deepEqual(calls.at(-1),['providers',{provider:'vast'}])
  assert.match($('panel').textContent,/8,192 tokens/)
  assert.match($('panel').textContent,/Vision/)
  assert.match(panel('.mind-picker').textContent,/\d+ ms/)
  const radio=choose()
  assert.match(panel('.mind-picked').textContent,/Vast.*Shared <model>/)
  assert.equal(calls.length,2)
  await app.poll();await tick()
  assert.equal(panel('.mind-option').firstElementChild===radio,true)
  sources()[1].click()
  assert.ok(apply().disabled)
  assert.equal(calls.length,3)
  check();await tick()
  assert.deepEqual(calls.at(-1),['providers',{provider:'local'}])
  choose();apply().click();apply().click();await tick()
  assert.deepEqual(calls.filter(([k])=>k==='select'),[['select',{provider:'local',id:'local-ticket'}]])
  assert.match($('mindText').textContent,/Local.*Shared/)
  assert.ok(apply().disabled)
  assert.match(panel('.mind-latency').textContent,/273 ms/)
  check();await tick();choose()
  assert.match(apply().textContent,/Reconnect/)
  apply().click();await tick()
  assert.equal(current.generation,2)
  sources()[0].click()
  assert.equal(panel('.mind-options').children.length,0)
  check();await tick();choose()
  assert.match(panel('.mind-name').textContent,/Local/)
  assert.match(apply().textContent,/Switch to Vast/)
  apply().click();await tick()
  assert.deepEqual(calls.at(-1),['select',{provider:'vast',id:'vast-ticket'}])
  assert.match($('mindText').textContent,/Vast/)
  assert.ok(mic&&live&&!$('mic').disabled)
  assert.deepEqual([$('say').value,$('to').value,$('private').checked],['Unsent fixture','Nia',true])
  assert.equal(JSON.stringify(calls).includes('Unsent'),false)
  assert.equal(sent.some(([k])=>k==='chat'),false)
  tab('chat').click();await tick()
  assert.match($('panel').textContent,/Vast/)
  assert.doesNotMatch($('panel').textContent,/offline/i)
  $('mind').click();await tick()
  panel('.mind-live').querySelector('button').click();await tick()
  assert.deepEqual(calls.at(-1),['select',{provider:'manual'}])
  assert.match($('mindText').textContent,/offline/)
})

test('failed, empty, misrouted or ambiguous lists cannot be selected',async()=>{
  for(const reply of [null,{provider:'local',models:[{id:'x',...model}]},{provider:'vast',models:[]},
    {provider:'vast',models:[{id:'x',...model},{id:'x',...model}]}]){
    room.api=async()=>{if(!reply)throw Error('raw fixture');return reply}
    check();await tick()
    assert.equal(panel('.mind-options').children.length,0)
    assert.ok(apply().disabled)
    assert.doesNotMatch($('panel').textContent,/raw fixture/)
  }
  room.api=api
})

test('leaving cancels checks, failed selections require a fresh explicit check',async()=>{
  const late=deferred()
  let signal
  room.api=(path,data,s)=>{signal=s;return late.promise}
  check();tab('chat').click();await tick()
  assert.equal(signal.aborted,true)
  $('mind').click();await tick()
  late.resolve({provider:'vast',models:[{id:'old',...model}]});await tick()
  assert.equal(panel('.mind-options').children.length,0)
  room.api=api;check();await tick();choose()
  room.api=(path,data)=>{if(path==='select')throw Error('expired');return api(path,data)}
  apply().click();await tick()
  assert.equal(calls.at(-1)[0],'status')
  assert.ok(apply().disabled)
  assert.match(panel('.mind-feedback').textContent,/failed/)
  room.api=api
})

test('an earlier poll or a previous room cannot overwrite a newer selection',async()=>{
  check();await tick();choose()
  const stale=deferred(),old=current
  room.api=()=>stale.promise
  const polling=app.poll()
  room.api=api;apply().click();await tick()
  stale.resolve(old);await polling;await tick()
  assert.match($('mindText').textContent,/Vast/)
  check();await tick();choose()
  const pending=deferred()
  room.api=()=>pending.promise
  apply().click();await tick()
  assert.equal(app.order('fixture'),false)
  room.connection++;room.live=false;callbacks.state('waiting')
  current=old;room.live=true;room.api=api;callbacks.state('live');await tick()
  pending.resolve({...current,provider:'vast',ready:true,generation:90});await tick()
  assert.match($('mindText').textContent,/offline/)
  assert.equal(panel('.mind-options').children.length,0)
  assert.equal($('say').value,'Unsent fixture')
  assert.deepEqual(errors,[])
})

test('duplicate display names remain distinct and expiration never refreshes automatically',async()=>{
  const first={...model,id:'first'},second={...model,id:'second',vision:false}
  const duplicate=(path,data)=>path==='providers'?{provider:data.provider,models:[first,second]}:api(path,data)
  room.api=duplicate
  check();await tick();choose(1)
  assert.match(panel('.mind-options').textContent,/Text only/)
  const count=calls.length
  const now=performance.now.bind(performance)
  try{
    performance.now=()=>now()+61000
    apply().click()
    assert.equal(calls.length,count)
    assert.match(panel('.mind-picker').textContent,/expired/i)
    assert.ok(apply().disabled)
  }finally{delete performance.now}
  check();await tick();choose(1);apply().click();await tick()
  assert.deepEqual(calls.at(-1),['select',{provider:'vast',id:'second'}])
  room.api=api
})

test('a status gap retires the offer even if the same generation returns',async()=>{
  check();await tick();choose()
  room.api=()=>{throw Error('offline')}
  await app.poll();await tick()
  room.api=api;await app.poll();await tick()
  assert.ok(apply().disabled)
  assert.equal(panel('.mind-options').children.length,0)
})

test('loss of status, stale generations and non-host connections never grant selection',async()=>{
  const latest=current
  room.api=()=>({...latest,provider:'manual',ready:false,generation:latest.generation-1})
  await app.poll();await tick()
  assert.match($('mindText').textContent,/Vast/)
  room.api=()=>{throw Error('synthetic unavailable')}
  await app.poll();await tick()
  assert.match($('mindText').textContent,/unknown/)
  assert.ok(apply().disabled)
  room.api=api;room.connection++;room.role='stream'
  callbacks.state('live');await tick()
  const count=calls.length
  panel('.mind-check').onclick()
  assert.equal(calls.length,count)
  assert.ok(panel('.mind-check').disabled)
  room.connection++;room.role='host'
  current={provider:'manual',generation:0,ready:false,isolated:true}
  callbacks.state('live');await tick()
  assert.match($('mindText').textContent,/offline/)
})

test('offline Quick orders and chat controls keep their original handlers',async()=>{
  tab('chat').click();await tick()
  assert.match($('panel').textContent,/Offline/)
  const commands=panel('.chips').querySelectorAll('[data-command]')
  assert.deepEqual(commands.map(b=>b.getAttribute('data-command')),
    ['Stop','Walk two steps forward','Turn right','Jump','Wave','Nod','Turn left','Turn around','Bow'])
  assert.ok(commands.every(b=>typeof b.onclick==='function'&&!b.disabled))
  const wave=panel('.chips').querySelector('[data-command="Wave"]')
  assert.equal(wave.textContent,'Wave')
  const original=wave.onclick
  await app.poll();await tick()
  assert.equal(wave.onclick,original)
  wave.click()
  assert.deepEqual(sent.at(-1),['chat','Nia','Wave','Nia','order'])
  assert.equal($('say').value,'Unsent fixture')
  assert.equal($('private').checked,true)
})

test('Disconnect interrupts a pending selection or refresh and wins over late success',async()=>{
  $('mind').click();await tick()
  const disconnect=()=>panel('.mind-live').querySelector('button')
  for(const mode of ['select','providers']){
    const late=deferred()
    let signal
    room.api=(path,data,s)=>{
      if(path===mode&&data.provider!=='manual'){signal=s;return late.promise}
      return api(path,data)
    }
    check();await tick()
    if(mode==='select'){choose();apply().click();await tick()}
    assert.ok(!disconnect().hidden&&!disconnect().disabled)
    disconnect().click();await tick()
    assert.ok(signal.aborted)
    assert.deepEqual(calls.at(-1),['select',{provider:'manual'}])
    late.resolve({ready:true,generation:700,provider:'vast',models:[{id:'late',...model}]})
    await tick()
    assert.match($('mindText').textContent,/offline/)
    assert.ok(apply().disabled)
    assert.equal(panel('.mind-options').children.length,0)
    assert.doesNotMatch(panel('.mind-feedback').textContent,/failed/)
  }
  room.api=api
})

test('a rejected switch reports the failure and restores the prior confirmed provider',async()=>{
  check();await tick();choose();apply().click();await tick()
  const previous=current
  assert.equal(previous.provider,'vast')
  sources()[1].click();check();await tick();choose()
  room.api=(path,data)=>{
    if(path==='select')throw Error('Loaded model changed or unavailable. Refresh Mind.')
    return api(path,data)
  }
  apply().click();await tick()
  assert.equal(app.status(),previous)
  assert.match(panel('.mind-feedback').textContent,/Local switch failed.*unavailable/)
  assert.match($('mindText').textContent,/Vast/)
  assert.ok(apply().disabled)
  assert.equal(calls.at(-1)[0],'status')
  room.api=api
})

test('a late microphone result cannot auto-send the private draft across a switch',async()=>{
  mic.state('opening')
  const route=live.route()
  sources()[1].click();check();await tick();choose();apply().click();await tick()
  const prior=sent.length
  if(live.onDraft){
    mic.done('synthetic transcript')
    live.onDraft()
    assert.equal(sent.length,prior)
    assert.match($('say').value,/Unsent fixture synthetic transcript/)
    assert.equal($('private').checked,true)
    return
  }
  mic.done('synthetic transcript',{},route)
  assert.equal(sent.length,prior)
  live.form.requestSubmit()
  assert.equal(sent.length,prior)
  assert.equal($('say').value,'Unsent fixture')
  assert.equal($('spoken').textContent.includes('synthetic transcript'),true)
  assert.equal($('private').checked,true)
})

test('unresolved startup and demo/legacy screens do not probe or auto-select',async()=>{
  const wait=deferred(),start=calls.length
  room.connection++
  room.api=(path,data)=>{
    calls.push([path,data])
    if(path==='status')return wait.promise
    if(path==='shelf')return {models:[],running:[]}
    throw Error('unexpected operation')
  }
  callbacks.state('live');await tick()
  assert.match($('panel').textContent,/Waiting for room status/)
  assert.equal(panel('.mind-check'),undefined)
  wait.resolve({demo:true,ready:false});await tick()
  assert.match($('mindText').textContent,/Demo/)
  assert.match($('panel').textContent,/Own engine/)
  assert.match($('panel').textContent,/Memory limits/)
  assert.match($('panel').textContent,/Motion memory/)
  assert.deepEqual(calls.slice(start).map(c=>c[0]),['status'])
  panel('.models').querySelector('button').click();await tick()
  assert.deepEqual(calls.slice(start).map(c=>c[0]),['status','shelf'])
  room.api=api
  room.connection++;callbacks.state('live');await tick()
  assert.ok(panel('.mind-check'))
  assert.equal(panel('.models'),undefined)
  assert.match($('panel').textContent,/Free will/)
  assert.match($('panel').textContent,/Motion memory/)
  assert.ok(!document.body.dataset.manual)
})

test('manual Ask records only, and addressed Orders use branch actions',async()=>{
  const {createWorld}=await import('../web/engine.js')
  const {god}=await import('../web/god.js')
  const s=createWorld(),acted=[]
  const host=god(s,{act:(name,steps)=>acted.push([name,steps]),stop:name=>acted.push([name])})
  s.settings.manner='ask'
  assert.match(host.chat('Nia','Stop','Nia',false,true),/recorded/)
  assert.equal(acted.length,0)
  assert.equal(s.chat.at(-1).channel,'Nia')
  s.settings.manner='order'
  assert.match(host.chat('Room','Both turn left','everyone',false,true),/Order sent/)
  assert.deepEqual(acted.map(([name,steps])=>[name,steps[0].degrees]),[['Leo',-90],['Nia',-90]])
  assert.match(host.chat('Nia','Wave','Nia',false,true),/Order sent/)
  assert.match(host.chat('Room','Leo, wave','Nia',false,true),/disagree/)
  assert.equal(acted.length,3)
})

test('Eyes HUD stays compact on entry and opens opposite the other resident',async()=>{
  const {createHud}=await import('../web/hud.js')
  const old=globalThis.ResizeObserver
  let resize
  globalThis.ResizeObserver=class{constructor(fn){resize=width=>fn([{contentRect:{width,height:610}}])}observe(){} disconnect(){}}
  const root=el('div');root.hidden=true
  const hud=createHud(root,{project:x=>({x,y:.32})})
  globalThis.ResizeObserver=old
  const [,button,details]=root.children
  resize(604)
  for(const [n,name,x,side] of [['Nia','Leo',.28,'right'],['Leo','Nia',.71,'left']]){
    hud.update(n,{n,clock:'13:26',held:[],energy:89,food:78,wet:0,warm:22,near:[{name,kind:'person',x,d:2.7}]},{})
    assert.equal(button.getAttribute('aria-expanded'),'false')
    assert.ok(button.textContent.includes(n))
    button.click()
    assert.equal(details.dataset.side,side)
    assert.ok(details.textContent.includes('89%'))
  }
  details.onkeydown({key:'Escape',preventDefault:noop})
  assert.equal(document.activeElement===button,true)
  button.click();resize(880)
  assert.equal(button.getAttribute('aria-expanded'),'false')
  const tags=root.children[0],near=[{id:'a',kind:'thing',name:'Cup',x:.25,d:2},{id:'b',kind:'thing',name:'Cup',x:.75,d:3}]
  resize(0)
  hud.update('Leo',{n:'Leo',clock:'13:26',held:[],energy:89,food:78,wet:0,warm:22,near},{})
  resize(400)
  assert.deepEqual(tags.children.map(n=>n.style.transform.split(',')[0]),['translate(100.0px','translate(300.0px'])
  resize(600)
  assert.deepEqual(tags.children.map(n=>n.style.transform.split(',')[0]),['translate(150.0px','translate(450.0px'])
  hud.update('Orbit',null,{});assert.ok(root.hidden)
  hud.dispose()
})

test('same-socket snapshots preserve the picker until the engine changes',async()=>{
  $('mind').click();await tick()
  check();await tick();choose()
  const old=apply()
  callbacks.state('live');await tick()
  assert.ok(old===apply()&&!old.disabled)
  const prior=calls.length
  room.h={...room.h}
  callbacks.state('live');await tick()
  assert.ok(old!==apply()&&apply().disabled)
  old.click();await tick()
  assert.deepEqual(calls.slice(prior).map(c=>c[0]),['status'])
})

test('offline Ask keeps private draft and history through explicit Connect Mind without replay',async()=>{
  room.h.settings.manner='ask'
  current={isolated:true,provider:'manual',ready:false,generation:current.generation+1}
  room.h.chat=[{id:'fixture',channel:'Room',from:'You',text:'existing'}]
  await app.poll();tab('chat').click();await tick()
  app.draft('Nia')
  const draft='synthetic private question',before=sent.length,start=calls.length
  $('say').value=draft
  assert.equal($('ask-guide').hidden,false)
  assert.match($('ask-note').textContent,/Ask needs a connected model/)
  assert.equal($('say').getAttribute('aria-describedby'),'ask-note')
  await submit()
  assert.match($('toast').textContent,/not sent|Nothing sent/i)
  $('connect-mind').click();await tick()
  assert.ok(panel('.mind-check'))
  assert.equal(calls.length,start)
  sources()[1].click();check();await tick();choose();apply().click();await tick()
  assert.equal($('ask-guide').hidden,true)
  assert.equal($('toast').classList.contains('on'),false)
  assert.equal($('toast').textContent,'')
  app.toast('Unrelated notice')
  await app.poll()
  assert.equal($('toast').classList.contains('on'),true)
  assert.equal($('toast').textContent,'Unrelated notice')
  if(live.onDraft)live.onDraft();else live.form.requestSubmit()
  await tick()
  assert.equal(sent.length,before)
  assert.deepEqual([$('say').value,$('to').value,$('private').checked],[draft,'Nia',true])
  assert.equal(room.h.chat[0].text,'existing')
  assert.ok(!JSON.stringify(calls).includes(draft))
  await submit()
  assert.deepEqual(sent.slice(before),[['chat','Nia',draft,'Nia','ask']])
  assert.equal($('say').value,'')
})

test('Ask checks passive status on Send and retains edits or a draft after provider loss',async()=>{
  const wait=deferred(),before=sent.length
  $('say').value='first version'
  room.api=()=>wait.promise
  const sending=submit()
  $('say').value='edited version'
  wait.resolve(current);await sending
  room.api=api
  assert.equal($('say').value,'edited version')
  current={isolated:true,provider:'manual',ready:false,generation:current.generation+1}
  const start=calls.length
  await submit()
  assert.deepEqual(calls.slice(start),[['status',{}]])
  assert.equal($('ask-guide').hidden,false)
  assert.equal($('say').value,'edited version')
  assert.equal(sent.length,before)
})

test('a pending Ask choice never dispatches the draft as an Order',async()=>{
  room.h.settings.manner='order'
  const before=sent.length
  $('manner').lastChild.click()
  await submit()
  room.h.settings.manner='ask'
  await submit()
  assert.deepEqual(sent.slice(before),[['setting','manner','ask']])
  assert.equal($('say').value,'edited version')
})

test('legacy demo retains ordinary private Ask without isolated controls',async()=>{
  current={demo:true,ready:false}
  room.connection++;callbacks.state('live');await tick()
  assert.equal($('ask-guide').hidden,true)
  $('say').value='legacy fixture'
  await submit()
  assert.deepEqual(sent.at(-1),['chat','Nia','legacy fixture','Nia','ask'])
})

test('every offline example in the command receipt maps to its branch action',async()=>{
  const {createWorld}=await import('../web/engine.js')
  const {god}=await import('../web/god.js')
  const s=createWorld(),actions=[]
  const host=god(s,{act:(name,steps)=>actions.push(steps[0])})
  s.settings.manner='order'
  const hint=host.chat('Nia','unsupported fixture','Nia',false,true)
  assert.match(hint,/Ask needs a connected model/)
  assert.doesNotMatch(hint,/turn left/i)
  for(const order of ['walk two steps forward','turn right','jump']){
    assert.ok(hint.includes(order))
    assert.match(host.chat('Nia',order,'Nia',false,true),/Order sent/)
  }
  assert.deepEqual(actions,[{do:'walk',forward:1.2,right:0},{do:'turn',degrees:90},{do:'jump',times:1}])
})

test('Said and Done retain real rows and do not redraw on scroll',async()=>{
  room.h.chat=[];room.s.events=[]
  tab('chat').click();await tick()
  for(const [view,rows] of [['talk',room.h.chat],['events',room.s.events]]){
    panel('[value='+view+']').click();await tick()
    const log=panel('.talk')
    for(let i=0;i<100;i++)rows.push({id:i,from:'Leo',who:'Leo',channel:'Room',text:'reply '+i+' wrapped words '.repeat(i%5)})
    tab('person').click();tab('chat').click();await tick()
    assert.equal(log.querySelectorAll('p').length,100)
    assert.equal(log.querySelectorAll('.virtual-space').length,0)
    const first=log.firstChild
    log.scrollHeight=6000;log.scrollTop=900;log.onscroll()
    assert.equal(log.firstChild,first)
    assert.equal(log.scrollTop,900)
    rows.push({id:100,from:'Nia',who:'Nia',channel:'Room',text:'new'})
    tab('person').click();log.scrollTop=0;tab('chat').click();await tick()
    assert.equal(log.scrollTop,900)
  }
})

test('reopening Chat resumes following after the tab change reflows and detaches the viewport',async()=>{
  const rows=chatLines(102,'reopen')
  panel('[value=talk]').click();await tick()
  await updateChat(rows.slice(0,100))
  const log=panel('.talk'),latest=panel('.chat-latest'),dataset=$('panel').dataset
  let id=dataset.id
  Object.defineProperty(dataset,'id',{configurable:true,get:()=>id,set:value=>{
    if(id==='chat'&&value!=='chat')log.scrollTop=0
    id=value
  }})
  try{
    for(const count of [100,102]){
      log.scrollHeight=5000;log.scrollTop=log.scrollHeight-log.clientHeight;log.onscroll()
      tab('person').click()
      assert.equal(log.scrollTop,0,'the viewport lost its offset as the owner left Chat')
      await updateChat(rows.slice(0,count))
      log.scrollHeight=count*50
      tab('chat').click();await tick()
      assert.equal(log.scrollTop,log.scrollHeight-log.clientHeight)
      assert.equal(latest.hidden,true)
    }
  }finally{Object.defineProperty(dataset,'id',{configurable:true,enumerable:true,writable:true,value:id})}
})

test('Chat shows timestamps, thinking and a latest control for incoming messages',async()=>{
  const rows=[{id:'time',from:'Leo',channel:'Room',text:'dated',date:'2026-12-30T12:34:00Z',clock:'09:10'}]
  room.s.minds.Leo.thinking=true
  try{
    panel('[value=talk]').click();await tick()
    await updateChat(rows)
    const log=panel('.talk'),time=log.querySelector('time'),latest=panel('.chat-latest')
    assert.ok(time,log.textContent);assert.match(time.textContent,/^\d{2}:\d{2}$/);assert.match(time.title,/09:10/)
    assert.match(panel('.chat-thinking').textContent,/Leo is thinking/)
    log.scrollHeight=3000;log.scrollTop=3000;log.onscroll()
    log.scrollTop=100;log.onscroll()
    assert.equal(latest.hidden,false)
    await updateChat([...rows,{id:'new',from:'Nia',channel:'Room',text:'new'}])
    assert.match(latest.textContent,/1/)
    latest.click();assert.ok(log.scrollTop>100)
  }finally{
    room.s.minds.Leo.thinking=false
    await updateChat(room.h.chat)
  }
  assert.equal(panel('.chat-thinking').hidden,true)
})

test('Chat preserves a visible row when older rows disappear and follows an owner message',async()=>{
  room.h.chat=Array.from({length:20},(_,i)=>({id:'anchor-'+i,from:'Leo',channel:'Room',text:'row '+i}))
  tab('person').click();tab('chat').click();await tick();panel('[value=talk]').click();await tick()
  tab('person').click();tab('chat').click();await tick()
  const log=panel('.talk'),original=Element.prototype.getBoundingClientRect
  Element.prototype.getBoundingClientRect=function(){
    if(this===log)return {top:0,bottom:420}
    const index=log.children.indexOf(this),top=index*50-log.scrollTop
    return {top,bottom:top+50}
  }
  const replace=log.replaceChildren
  log.replaceChildren=function(...nodes){replace.apply(this,nodes);this.scrollTop=0}
  try{
    log.scrollHeight=1000;log.scrollTop=255;log.onscroll()
    room.h.chat.splice(0,2)
    tab('person').click();tab('chat').click();await tick()
    assert.equal(log.scrollTop,155)
    assert.equal(log.children[3].dataset.chatId,'anchor-5')
    room.h.chat.push({id:'mine',from:'You',channel:'Room',text:'hello'})
    tab('person').click();tab('chat').click();await tick()
    assert.equal(log.scrollTop,log.scrollHeight-log.clientHeight)
    assert.equal(log.querySelectorAll('time').length,0)
  }finally{log.replaceChildren=replace;if(original)Element.prototype.getBoundingClientRect=original;else delete Element.prototype.getBoundingClientRect}
})

test('Said scopes private pairs by channel and Room rows by exact author or host target',async()=>{
  room.h.chat=[
    ['Leo','You'],['Leo','Leo'],['Nia','You'],['Nia','Nia'],
    ['Room','You','Leo'],['Room','You','Nia'],['Room','You'],
    ['Room','Leo'],['Room','Nia'],['Room','You','Nia, Leo'],
    ['Room','You','Leon, Niamh'],['Room','Leon'],['Room','Niamh'],
    ['Nia','Leo']
  ].map(([channel,from,to],id)=>({id,channel,from,to,text:'row-'+id}))
  tab('chat').click();await tick()
  panel('[value=talk]').click();await tick()
  const filter=panel('select'),log=panel('.talk')
  log.scrollHeight=log.scrollTop=0
  for(const [name,ids] of [
    ['Leo',[0,1,4,6,7,9]],
    ['Nia',[2,3,5,6,8,9,13]],
    ['all',room.h.chat.map(m=>m.id)]
  ]){
    filter.value=name;filter.onchange();tab('person').click();tab('chat').click();await tick()
    assert.deepEqual(log.querySelectorAll('p').map(p=>p.lastChild.textContent),ids.map(id=>'row-'+id))
    assert.doesNotMatch(log.textContent,/null/)
  }
})

const chatLines=(count,prefix='edge')=>Array.from({length:count},(_,i)=>({id:prefix+'-'+i,from:i%2?'Nia':'Leo',channel:'Room',text:'row '+i}))
async function updateChat(rows){
  room.h.chat=rows
  callbacks.change('host',{chat:rows});await tick()
}

test('Chat anchors the first surviving visible row when an incoming burst rolls off the front',async()=>{
  const rows=chatLines(263)
  await updateChat(rows.slice(0,260))
  const log=panel('.talk'),original=Element.prototype.getBoundingClientRect,replace=log.replaceChildren
  Element.prototype.getBoundingClientRect=function(){
    if(this===log)return {top:0,bottom:420}
    const top=log.children.indexOf(this)*50-log.scrollTop
    return {top,bottom:top+50}
  }
  log.replaceChildren=function(...nodes){replace.apply(this,nodes);this.scrollTop=0}
  try{
    log.scrollHeight=13000;log.scrollTop=10;log.onscroll()
    await updateChat(rows.slice(1,261))
    assert.equal(log.firstChild.dataset.chatId,'edge-1')
    assert.equal(log.scrollTop,0,'preserve the next fully visible row as far as the top bound allows')
    log.scrollTop=2505;log.onscroll()
    await updateChat(rows.slice(3))
    assert.equal(log.lastChild.dataset.chatId,'edge-262')
    assert.equal(log.scrollTop,2405)
    assert.match(panel('.chat-latest').textContent,/\(3 new\)/)
    panel('.chat-latest').click()
    assert.equal(panel('.chat-latest').hidden,true)
  }finally{log.replaceChildren=replace;if(original)Element.prototype.getBoundingClientRect=original;else delete Element.prototype.getBoundingClientRect}
})

test('Chat keeps a 900-row history in place and only creates nodes for new rows',async()=>{
  const rows=chatLines(902,'long')
  await updateChat(rows.slice(0,900))
  const log=panel('.talk'),before=log.children,create=document.createElement
  let made=0
  document.createElement=tag=>{if(tag==='p')made++;return create(tag)}
  try{
    await updateChat(rows.slice(0,901))
    assert.equal(made,1)
    assert.ok(before.every((row,i)=>row===log.children[i]))
    const after=log.children
    await updateChat(rows.slice(2))
    assert.equal(made,2)
    assert.ok(after.slice(2).every((row,i)=>row===log.children[i]))
    await updateChat(rows.slice(2))
    assert.equal(made,2)
  }finally{document.createElement=create}
})

test('thinking-only changes do not write scroll offsets at or near the bottom',async()=>{
  await updateChat(chatLines(25,'think'))
  const thinking=panel('.chat-thinking'),log=panel('.talk')
  const scrollTop=Object.getOwnPropertyDescriptor(log,'scrollTop'),writes=[]
  log.scrollHeight=1000
  let offset=log.scrollHeight-log.clientHeight
  Object.defineProperty(log,'scrollTop',{configurable:true,get:()=>offset,set:value=>{writes.push(value);offset=value}})
  try{
    for(const distance of [0,35]){
      offset=log.scrollHeight-log.clientHeight-distance;log.onscroll()
      for(const on of [true,false]){
        room.s.minds.Nia.thinking=on
        await updateChat(room.h.chat)
        assert.equal(thinking.textContent,on?'Nia is thinking':'')
      }
    }
    assert.deepEqual(writes,[])
  }finally{
    Object.defineProperty(log,'scrollTop',scrollTop)
    room.s.minds.Nia.thinking=false
    await updateChat(room.h.chat)
  }
})

test('appending Chat rows does not write the scroll offset when no correction is needed',async()=>{
  const rows=chatLines(27,'writes')
  await updateChat(rows.slice(0,25))
  const log=panel('.talk'),scrollTop=Object.getOwnPropertyDescriptor(log,'scrollTop'),writes=[]
  log.scrollHeight=1000
  let offset=300
  Object.defineProperty(log,'scrollTop',{configurable:true,get:()=>offset,set:value=>{writes.push(value);offset=value}})
  try{
    log.onscroll()
    await updateChat(rows.slice(0,26))
    assert.deepEqual(writes,[])
    assert.equal(log.scrollTop,300)
    offset=log.scrollHeight-log.clientHeight;log.onscroll()
    log.scrollHeight+=20
    await updateChat(rows)
    assert.deepEqual(writes,[log.scrollHeight-log.clientHeight])
  }finally{Object.defineProperty(log,'scrollTop',scrollTop)}
})

test('the page cascade reserves both Chat controls while reading older rows',async()=>{
  await updateChat(chatLines(25,'read'))
  const thinking=panel('.chat-thinking'),latest=panel('.chat-latest'),log=panel('.talk')
  const director=new URL(import.meta.url).searchParams.has('director'),page=director?'control.html':'index.html'
  const html=element('html',{classes:director?'director':''}),body=element('body',{parent:html})
  const parent=element('div',{id:'panel',attrs:{'data-id':'chat'},parent:body}),style=cascade(page)
  const hiddenDisplays=[]
  for(const node of [thinking,latest]){
    assert.equal(node.parentElement,log.parentElement)
    const tag=node.tagName.toLowerCase(),classes=node.className
    const shown=element(tag,{classes,parent}),hidden=element(tag,{classes,attrs:{hidden:''},parent})
    hiddenDisplays.push(style(hidden,'display','none'))
    assert.equal(style(shown,'visibility','visible'),'visible',page+' '+classes)
    assert.equal(style(hidden,'visibility','visible'),'hidden',page+' '+classes)
  }
  assert.deepEqual(hiddenDisplays,['block','inline-block'],page+' reserves the thinking line and latest button')
  log.scrollHeight=1000;log.scrollTop=300;log.onscroll()
  try{
    room.s.minds.Nia.thinking=true
    await updateChat(room.h.chat)
    assert.equal(thinking.hidden,false)
    assert.equal(log.scrollTop,300)
  }finally{
    room.s.minds.Nia.thinking=false
    await updateChat(room.h.chat)
  }
})

test('Said reveals earlier messages, follows new updates and clears history with the live feed or session',async()=>{
  const rows=chatLines(301,'history')
  const oldSession=room.h.session,connection=room.connection
  let requests=0
  room.earlierChat=async()=>{requests++;return {session:oldSession,rows:rows.slice(0,300)}}
  try{
    await updateChat(rows.slice(40,300))
    const log=panel('.talk'),earlier=panel('.chat-earlier')
    assert.ok(earlier)
    assert.equal(earlier.hidden,false)
    assert.equal(log.firstChild.dataset.chatId,'history-40')
    await earlier.onclick();await tick()
    assert.equal(requests,1)
    assert.equal(log.children.length,300)
    assert.equal(log.firstChild.dataset.chatId,'history-0')
    assert.equal(earlier.hidden,true)
    log.scrollHeight=15000;log.scrollTop=1000;log.onscroll()
    const earlierRow=log.children[20]
    room.connection++
    await updateChat(rows.slice(40,300))
    assert.equal(log.children.length,300)
    assert.equal(log.children[20],earlierRow)
    assert.equal(log.scrollTop,1000)
    assert.equal(earlier.hidden,true)
    await updateChat(rows.slice(41))
    assert.equal(log.children.length,301)
    assert.equal(log.lastChild.dataset.chatId,'history-300')
    await updateChat([])
    assert.equal(log.firstChild.dataset.chatId,undefined)
    await updateChat(rows.slice(40,300))
    assert.equal(earlier.hidden,false)
    await earlier.onclick();await tick()
    assert.equal(requests,2)
    assert.equal(log.children.length,300)
    room.h.session='new-history'
    await updateChat(rows.slice(41))
    assert.equal(log.children.length,260)
    assert.equal(earlier.hidden,false)
    let reply
    room.earlierChat=()=>new Promise(resolve=>{reply=resolve})
    const pending=earlier.onclick()
    room.connection++
    reply({session:room.h.session,rows})
    await pending
    assert.equal(log.children.length,260,'a late reply from the previous connection is ignored')
    assert.equal(earlier.hidden,false)
  }finally{room.h.session=oldSession;room.connection=connection;delete room.earlierChat;await updateChat([])}
})

test('new Chat labels use the current language and localize their values',async()=>{
  const {setLanguage}=await import('../web/lang.js'),fetch=globalThis.fetch,walker=document.createTreeWalker
  const catalog={'Show earlier messages':'Ältere Nachrichten anzeigen','Jump to latest':'Zur neuesten Nachricht',
    'Jump to latest ({count} new)':'Zur neuesten Nachricht ({count} neu)','{name} is thinking':'{name} denkt',
    '{date} - Egg clock {clock}':'{date} - Eizeit {clock}'}
  globalThis.fetch=async url=>{assert.match(String(url),/\/lang\/de\.json$/);return {ok:true,json:async()=>catalog}}
  document.createTreeWalker=root=>{
    const walk=node=>node.childNodes.flatMap(n=>[n,...walk(n)])
    const nodes=walk(root)[Symbol.iterator]()
    return {nextNode:()=>nodes.next().value}
  }
  const rows=chatLines(261,'localized')
  rows[0].from='You';rows[0].displayClock='09:15:00';rows[0].date='2026-12-30T12:34:56Z'
  room.earlierChat=async()=>null
  try{
    assert.equal(await setLanguage('de',{save:false}),true)
    room.s.minds.Nia.thinking=true
    await updateChat(rows.slice(0,260))
    const log=panel('.talk'),latest=panel('.chat-latest')
    assert.equal(panel('.chat-earlier').textContent,'Ältere Nachrichten anzeigen')
    assert.equal(panel('.chat-thinking').textContent,'Nia denkt')
    assert.match(log.querySelector('time').title,/Eizeit 09:15:00$/)
    log.scrollHeight=13000;log.scrollTop=13000;log.onscroll()
    log.scrollTop=100;log.onscroll()
    assert.equal(latest.textContent,'Zur neuesten Nachricht')
    await updateChat(rows)
    assert.equal(latest.textContent,'Zur neuesten Nachricht (1 neu)')
  }finally{
    room.s.minds.Nia.thinking=false
    delete room.earlierChat
    await setLanguage('en',{save:false})
    globalThis.fetch=fetch;document.createTreeWalker=walker
    await updateChat([])
  }
})

test('To anyone cannot convert a private draft to a Room message',async()=>{
  $('say').value=''
  app.draft('Leo');$('say').value='private'
  $('to').value='';$('to').onchange()
  const count=sent.length
  await submit()
  assert.equal(sent.length,count)
  assert.equal($('private').checked,true)
  $('say').value=''
})

test('a new explicit private address unblocks an unaddressed draft',async()=>{
  const original=room.h.settings.manner
  try{
    for(const manner of ['order','ask']){
      room.h.settings.manner=manner
      const before=sent.length
      $('say').value=''
      app.draft('Leo')
      $('say').value='only Leo'
      $('to').value='';$('to').onchange()
      await submit()
      assert.equal(sent.length,before)
      app.draft('Leo')
      await submit()
      assert.deepEqual(sent.slice(before),[['chat','Leo','only Leo','Leo',manner]])
    }
  }finally{room.h.settings.manner=original}
})

test('a legacy draft cannot follow a reused name',async()=>{
  $('say').value=''
  const original=room.s.minds.Leo
  room.s.minds.Leo={...original,residentId:'first'}
  app.draft('Leo')
  $('say').value='only the original Leo'
  room.s.minds.Leo={...original,residentId:'next'}
  const count=sent.length
  await submit()
  assert.equal(sent.length,count)
  assert.equal($('say').value,'only the original Leo')
  $('say').value=''
  room.s.minds.Leo=original
})

// The Director fixture reuses the shared cases above. The separate spoken row is specific to Studio.
if(!new URL(import.meta.url).searchParams.has('director')){
assert.ok($('spoken'))
test('spoken orders leave a typed draft unchanged and send with spoken metadata',()=>{
  room.h.settings={manner:'order'};app.draft('Nia');$('private').checked=false
  $('say').value='keep this exactly  '
  const prior=sent.length
  mic.done('raise both hands',{},live.route())
  assert.equal($('say').value,'keep this exactly  ')
  assert.deepEqual(sent.slice(prior).map(row=>row.slice(0,4)),[['chat','Room','raise both hands','Nia']])
  assert.deepEqual(sent.at(-1)[4].spoken,true)
  assert.match($('spoken').textContent,/raise both hands/)
})

test('private spoken targeting refuses another resident and routes a general order privately',()=>{
  app.draft('Nia');$('private').checked=true
  const prior=sent.length
  mic.done('Leo, sit down',{},live.route())
  assert.equal(sent.length,prior)
  assert.match($('spoken').textContent,/Private is set to Nia, but you said Leo/)
  mic.done('Sit down',{},live.route())
  assert.deepEqual(sent.at(-1).slice(0,4),['chat','Nia','Sit down','Nia'])
  assert.equal(sent.at(-1)[4].spoken,true)
})

test('live microphone submits the separate spoken input',()=>{
  app.draft('Nia');$('say').value='typed draft';$('spoken-live').value='live words'
  const prior=sent.length
  live.form.requestSubmit()
  assert.equal($('say').value,'typed draft')
  assert.equal($('spoken-live').value,'')
  assert.deepEqual(sent.slice(prior).map(row=>row.slice(0,4)),[['chat','Nia','live words','Nia']])
  assert.equal(sent.at(-1)[4].spoken,true)
})

test('spoken Stop uses the spoken chat route and reports its heard recipients',()=>{
  room.h.settings={manner:'order'};app.draft('Nia');$('private').checked=false
  const prior=sent.length
  mic.done('Nia, stop',{},live.route())
  assert.deepEqual(sent.slice(prior).map(row=>row.slice(0,4)),[['chat','Room','Nia, stop','Nia']])
  assert.equal(sent.slice(prior).some(row=>row[0]==='stop'),false)
  app.draft('Nia');$('private').checked=true
  const next=sent.length
  mic.done('Leo, stop',{},live.route())
  assert.deepEqual(sent.slice(next)[0].slice(0,4),['chat','Nia','Leo, stop','Nia'])
  const ref=sent.at(-1)[4].ref
  callbacks.change('host',{heard:{ref,did:'sent',who:['Nia'],unsure:false}})
  assert.match($('spoken').textContent,/→ Nia/)
  assert.equal($('say').value,'typed draft')
})

test('Enter submits live words once and blur resets held V',()=>{
  room.h.settings={manner:'order'};app.draft('Nia');$('spoken-live').value='one line'
  const prior=sent.length
  const enter={key:'Enter',preventDefault(){this.prevented=true}}
  $('spoken-live').dispatch('keydown',enter)
  assert.equal(enter.prevented,true)
  assert.equal(sent.length,prior+1)
  assert.equal($('spoken-live').value,'')
  let starts=0;mic.start=()=>{starts++};mic.stop=noop
  const say=$('say');say.value='vvv'
  const repeat={code:'KeyV',key:'v',target:say,repeat:true,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}}
  for(const handler of listeners.keydown)handler(repeat)
  assert.equal(starts,1)
  for(const handler of listeners.blur)handler()
  say.value='vvv';repeat.defaultPrevented=false
  for(const handler of listeners.keydown)handler(repeat)
  assert.equal(starts,2)
})

test('every Stop tells the open microphone, so an order said before it stays behind',()=>{
  const took=run=>{halts.length=0;run();return halts.map(a=>JSON.parse(JSON.stringify(a)))}
  const last=sent.length
  assert.deepEqual(took(()=>$('stopAll').click()),[['everyone',null]])
  assert.deepEqual(took(()=>room.send('stop','Nia')),[['Nia',null]])
  assert.deepEqual(sent.slice(last),[['stop','everyone'],['stop','Nia']])
  assert.deepEqual(took(()=>room.send('chat','Room','Stop!')),[[null,{}]])
  assert.deepEqual(took(()=>room.send('chat','Room','stop','Leo')),[[['Leo'],{}]])
  assert.deepEqual(took(()=>room.send('chat','Room','Come here, please')),[])
  // Words of the open microphone come in their order and hold nothing back.
  assert.deepEqual(took(()=>room.send('chat','Room','Stop!',undefined,{spoken:true})),[])
  assert.deepEqual(took(()=>mic.done('Nia, stop',{},live.route())),[[['Nia'],{held:true}]])
  // An answer of the world about a sentence without a name is no new talk with them. A held V is.
  const before=talks
  callbacks.change('host',{heard:{ref:9999,did:'sent',who:['Nia']}})
  assert.equal(talks,before)
  mic.done('Sit down',{},live.route());assert.equal(talks,before+1)
})

test('KeyT stops everyone and V starts while the Private checkbox has focus',()=>{
  room.live=true
  for(const handler of listeners.blur)handler()
  let starts=0;mic.start=()=>{starts++}
  const dispatch=(code,target,repeat=false)=>{
    const event={code,key:code==='KeyT'?'t':'v',target,repeat,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}}
    for(const handler of listeners.keydown)handler(event)
    return event.defaultPrevented
  }
  const prior=sent.length,checkbox=$('private');checkbox.type='checkbox'
  assert.equal(dispatch('KeyT',checkbox),true)
  assert.deepEqual(sent.slice(prior),[['stop','everyone']])
  assert.equal(dispatch('KeyV',checkbox),true)
  assert.equal(starts,1)
})

test('V still records while the line to the world is down and the words wait on the screen',()=>{
  room.live=true;for(const handler of listeners.blur)handler()
  room.live=false
  let starts=0;mic.start=()=>{starts++}
  const event={code:'KeyV',key:'v',target:$('private'),repeat:false,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}}
  try{for(const handler of listeners.keydown)handler(event);assert.equal(starts,1)}
  finally{room.live=true;for(const handler of listeners.blur)handler()}
})

test('a private spoken row keeps its route through offline retry and an explicit hold',()=>{
  room.h.settings={manner:'order'};room.live=true;app.draft('Nia');$('private').checked=true
  let prior=sent.length
  mic.done('offline private words',{},live.route())
  const ref=sent.at(-1)[4].ref
  callbacks.change('host',{heard:{ref,did:'offline',who:[],unsure:false}})
  $('private').checked=false
  spokenRow('offline private words').querySelectorAll('button').find(b=>b.dataset.enLabel==='Send again').click()
  assert.deepEqual(sent.slice(prior+1).at(-1).slice(0,4),['chat','Nia','offline private words','Nia'])

  room.live=false;$('private').checked=true;prior=sent.length
  mic.done('held private words',{},live.route())
  $('private').checked=false;room.live=true
  spokenRow('held private words').querySelectorAll('button')[0].click()
  assert.deepEqual(sent.slice(prior).at(-1).slice(0,4),['chat','Nia','held private words','Nia'])
  assert.match($('spoken').textContent,/private/)
  assert.doesNotMatch($('spoken').textContent,/Viewers may see these words/)

  app.draft('Nia');$('private').checked=false;const mark=live.route();$('private').checked=true;prior=sent.length
  mic.done('spoken before private toggle',{},mark)
  spokenRow('spoken before private toggle').querySelectorAll('button')[0].click()
  assert.deepEqual(sent.slice(prior).at(-1).slice(0,4),['chat','Nia','spoken before private toggle','Nia'])
})

test('a private group recording and its retry cannot follow a new resident into the room',()=>{
  const before=sent.length
  $('to').value='everyone';$('private').checked=true;$('to').onchange()
  const mark=live.route()
  try{
    room.s.minds.Ada={residentId:'new-member'}
    mic.done('private group canary',{},mark)
    assert.equal(sent.length,before)
    const row=spokenRow('private group canary')
    row.querySelectorAll('button')[0].click()
    assert.equal(sent.length,before)
    assert.match($('spoken').textContent,/recipient left|group changed/i)
  }finally{
    delete room.s.minds.Ada
    app.draft('Nia');$('private').checked=false
  }
})

test('pure spoken stops bypass busy and changed marks',()=>{
  app.draft('Nia');$('private').checked=false;room.h.settings=null
  const prior=sent.length
  mic.done('Stop, stop!',{},'old route')
  mic.done('Stop, Leo!',{},'another old route')
  assert.deepEqual(sent.slice(prior).map(row=>row.slice(0,4)),[
    ['chat','Room','Stop, stop!','Nia'],['chat','Room','Stop, Leo!','Nia']
  ])
})

test('live words waiting at disconnect are parked before the next live request',async()=>{
  room.live=true;room.h.settings={manner:'order'};app.draft('Nia');$('private').checked=false;$('spoken-live').value='waiting line'
  const prior=sent.length
  callbacks.closed();room.live=true;callbacks.state('live');await tick();room.h.settings={manner:'order'}
  $('spoken-live').value+=' next';live.form.requestSubmit()
  assert.deepEqual(sent.slice(prior).map(row=>row[2]),[' next'.trim()])
  assert.equal($('spoken-live').value,'')
  assert.match($('spoken').textContent,/waiting line/)
})

test('V repeat restores a typed draft and a single V remains typing',()=>{
  room.live=true;for(const handler of listeners.blur)handler()
  let starts=0;mic.start=()=>{starts++};const say=$('say');say.value='Tomorrow we will';document.activeElement=say
  const dispatch=repeat=>{const e={code:'KeyV',key:'v',target:say,repeat,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};for(const handler of listeners.keydown)handler(e);return e}
  dispatch(false);say.value='Tomorrow we willv';const repeat=dispatch(true)
  assert.equal(repeat.defaultPrevented,true);assert.equal(say.value,'Tomorrow we will');assert.equal(starts,1)
  for(const handler of listeners.keyup)handler({code:'KeyV'})
  say.value='';dispatch(false);say.value='v';for(const handler of listeners.keyup)handler({code:'KeyV'})
  assert.equal(starts,1);assert.equal(say.value,'v')
})

test('V held on in a draft does not start again or eat its last letters',()=>{
  room.live=true;for(const handler of listeners.blur)handler()
  let starts=0;mic.start=()=>{starts++};const say=$('say');say.value='Kiev'
  const press=repeat=>{const e={code:'KeyV',key:'v',target:say,repeat,ctrlKey:false,altKey:false,metaKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};for(const handler of listeners.keydown)handler(e);if(!e.defaultPrevented)say.value+='v'}
  press(false);for(let i=0;i<4;i++)press(true)
  assert.equal(say.value,'Kiev');assert.equal(starts,1)
  for(const handler of listeners.blur)handler()
  say.value=''
})

test('open microphone words of a private route do not go to the Room when the box is taken off',()=>{
  room.live=true;room.h.settings={manner:'order'};$('say').value='';app.draft('Nia');assert.equal($('private').checked,true)
  $('spoken-live').value='the secret lion';const prior=sent.length
  $('private').checked=false;$('private').onchange()
  assert.equal($('spoken-live').value,'');$('spoken-live').value='open words';live.form.requestSubmit()
  assert.deepEqual(sent.slice(prior).map(row=>row.slice(0,4)),[['chat','Room','open words','Nia']])
  const row=spokenRow('the secret lion')
  assert.match(row.textContent,/→ Nia · private/);assert.doesNotMatch(row.textContent,/Viewers may see/)
  row.querySelectorAll('button')[0].click()
  assert.deepEqual(sent.at(-1).slice(0,4),['chat','Nia','the secret lion','Nia'])
})
}

test('held viewer rows say what they are and are marked for the owner',async()=>{
  const row=(id,kind,idea,status='held',user=null)=>({id,kind,idea,status,user,weight:0,at:id})
  room.live=true
  room.h.requests=[row(1,'arena','!cheer leo 40, nia 1'),row(2,'arena','!game basketball','held','twitch:amy'),
    row(3,'weather','snow','held','bo'),row(4,'ask','why?','waiting','cy')]
  tab('stream').click();await tick()
  const rows=()=>$('panel').querySelectorAll('li').filter(n=>n.querySelector('[aria-label="Remove"]'))
  assert.deepEqual(rows().map(n=>n.querySelector('small').textContent),['Cheer','Game vote for twitch:amy','Weather for bo','Question for cy'])
  assert.deepEqual(rows().map(n=>!!n.querySelector('[data-held]')),[true,true,true,false])
  // The shared row keeps its id while it grows, so the list has to notice the new count.
  room.h.requests=[{...row(1,'arena','!cheer leo 41, nia 1')}]
  app.refresh();await tick()
  assert.match(rows()[0].textContent,/leo 41/)
  delete room.h.requests
})
