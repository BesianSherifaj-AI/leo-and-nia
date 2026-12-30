// Exercise the original studio modules against an in-memory document and room.
// No browser, sockets, graphics context, hardware, model, storage or timers.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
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
  addEventListener:listen,removeEventListener:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,ResizeObserver:class{observe(){}disconnect(){}},
  setInterval:noop,setTimeout(fn,ms){timers.set(++i,{fn,ms});return i},clearTimeout:id=>timers.delete(id),
  fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:k=>k==='egg'?'{"crew":false,"toured":true}':null,setItem:noop}
})
for(const [,tag,id] of readFileSync(new URL('../web/index.html',import.meta.url),'utf8').matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
  const n=el(tag);n.id=id;body.append(n)
}
$('say').maxLength=1800;$('stage').append($('command'));$('command').append($('say'),$('private'),$('to'),$('send'))
$('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{tasks:[],book:[],mood:{}}]))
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
let callbacks,mic,live
globalThis.guiFixtures={
  'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
  'scene.js':{createSceneAsync:async()=>scene},'picture-entry.js':{people:[]},
  'recorder.js':{watchViewer:()=>noop},'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
  'mic.js':{bindLiveMic:options=>{live=options;return {connection:noop,destination:noop,sent:noop,pushToTalk:noop}},createMic:options=>(mic=options)},
  'phonepanel.js':{studioPhone:(_,__,before)=>{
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
const {mindState}=await import('../web/mind-picker.js')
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

test('Mind status distinguishes manual, demo and disconnected provider states',()=>{
  const manual=mindState({provider:'manual',ready:false})
  assert.equal(manual.mode,'manual')
  assert.match(manual.title,/Manual mode/)
  const demo=mindState({provider:'manual',ready:false,demo:true})
  assert.equal(demo.mode,'demo')
  assert.match(demo.title,/Demo mode/)
  const disconnected=mindState({provider:'local',ready:false,detail:'Worker unavailable'})
  assert.equal(disconnected.mode,'disconnected')
  assert.match(disconnected.title,/Local · disconnected · Worker unavailable/)
  assert.match(mindState({provider:'vast',ready:true,label:'Fixture'}).title,/Vast · Fixture/)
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
  const repair=panel('[data-en-label="Repaired layout"]')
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
  const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,selector,declarations])=>({selector:selector.trim(),declarations}))
  const sides=rules.filter(({selector,declarations})=>selector==='&:root body #side'&&/margin:[^;]*var\(--tray\)/.test(declarations))
  assert.equal(sides.length,2)
  assert.ok(sides.every(({declarations})=>/var\(--step\)/.test(declarations)))
  assert.match(css,/body\{--step:0px\}[\s\S]*?body:has\(#body:not\(\[hidden\]\)\)\{--step:104px\}/)
  assert.match(css,/body #stage:not\(:has\(>\.stage-grips\)\) #body:not\(\[hidden\]\)\{[^}]*height:var\(--step\)/)
  assert.ok(css.indexOf('body:has(#stage>.stage-grips){--step:0px}')>css.indexOf('body:has(#body:not([hidden])){--step:104px}'))
  assert.match(css,/body #stage #body button\{[^}]*white-space:normal/)
  assert.match(css,/body\{--cmd:136px\}[\s\S]*?body:has\(#body:not\(\[hidden\]\)\)\{--step:116px\}[\s\S]*?body:has\(#stage>\.stage-grips\)\{--step:0px\}/)
  assert.ok(css.lastIndexOf('body:has(#stage>.stage-grips){--step:0px}')>css.lastIndexOf('body:has(#body:not([hidden])){--step:116px}'))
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
  const prior=sent.length
  mic.state('opening')
  sources()[1].click();check();await tick();choose();apply().click();await tick()
  mic.done('synthetic transcript')
  live.form.requestSubmit()
  assert.equal(sent.length,prior)
  assert.match($('say').value,/Unsent fixture synthetic transcript/)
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
  live.form.requestSubmit();await tick()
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

test('Said and Done render no null text and retain virtual spacers while scrolling',async()=>{
  room.h.chat=[];room.s.events=[]
  tab('chat').click();await tick()
  for(const [view,rows,height] of [['talk',room.h.chat,62],['events',room.s.events,48]]){
    panel('[value='+view+']').click();await tick()
    const log=panel('.talk')
    assert.ok(log.querySelector('.empty'))
    assert.doesNotMatch(log.textContent,/null/)
    const row=id=>({id,from:'Leo',who:'Leo',channel:'Room',text:'reply '+id})
    rows.push(row(1));log.onscroll()
    assert.equal(log.textContent,'Leoreply 1')
    assert.equal(log.childNodes.length,1)
    for(let i=2;i<=100;i++)rows.push(row(i))
    log.scrollHeight=100*height
    for(const [offset,count] of [[0,1],[40,2],[94,1]]){
      log.scrollTop=offset*height;log.onscroll()
      const gaps=log.querySelectorAll('.virtual-space'),visible=log.querySelectorAll('p')
      assert.equal(gaps.length,count)
      assert.ok(visible.length>0&&visible.length<100)
      assert.equal(gaps.reduce((sum,n)=>sum+parseInt(n.style.height),0)+visible.length*height,100*height)
      assert.doesNotMatch(log.textContent,/null/)
    }
    assert.equal(log.lastChild.textContent,'Leoreply 100')
  }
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
    filter.value=name;filter.onchange();log.onscroll();await tick()
    assert.deepEqual(log.querySelectorAll('p').map(p=>p.lastChild.textContent),ids.map(id=>'row-'+id))
    assert.doesNotMatch(log.textContent,/null/)
  }
})
