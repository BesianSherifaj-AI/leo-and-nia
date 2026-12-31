import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import * as T from '../../web/vendor/three.module.min.js'

// In-memory Studio setup adapted from astra-layout.test.mjs and gui-mind.test.mjs.
const noop=()=>{}
const studioHtml=new URL('../../web/index.html',import.meta.url)
// The Studio of today without its HUD hooks: egg/web/<file> with the HUD merge 9219e32 taken back out.
// Refresh it when the Studio itself changes: git merge-file -p <file> <9219e32:file> <9219e32^1:file>
export const original = file => readFileSync(new URL('./hud-original/'+file+'.txt',import.meta.url),'utf8')
export function sceneInput(source,hit,onPick,options={}) {
  const start=source.indexOf("listen('pointerdown',e=>{"), wheel=source.indexOf("listen('wheel',e=>{",start)
  const wheelEnd=source.indexOf('  });',wheel)
  const end=wheelEnd<0?wheel:wheelEnd+5
  if(start<0||wheel<start)throw Error('Missing scene input handlers')
  const handlers={},camera=[],capture=[]
  Function('listen','canvas','pick','onPick','adjustCamera','options','clamp',
    "const observerEvent=options.observerEvent;let pointer,lastCam={},mode='Orbit',probe;"+source.slice(start,end))(
    (type,fn)=>handlers[type]=fn,{getBoundingClientRect:()=>({width:800,height:500}),setPointerCapture:id=>capture.push(id)},
    ()=>hit,onPick,(...a)=>camera.push(a),options,(n,min,max)=>Math.min(max,Math.max(n,min)))
  return {camera,capture,fire:(type,x=50,extra={})=>{
    const event={button:0,pointerId:1,clientX:x,clientY:40,timeStamp:100,deltaY:5,
      preventDefault(){this.defaultPrevented=true},...extra}
    handlers[type](event)
    return event
  }}
}
const perspective=new T.PerspectiveCamera(90,2,.1,100)
perspective.updateMatrixWorld()
let serial=0
let measure
Object.defineProperty(globalThis,'sessionStorage',{value:{},writable:true,configurable:true})
class Element {
  constructor(tag, writes){
    if(measure)measure.nodes++
    this.writes=writes
    this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:1
    this.childNodes=[];this.attributes={};this.dataset={};this.className='';this.value=''
    this.scrollHeight=this.scrollTop=0;this.clientHeight=420
    this.style=new Proxy({setProperty(k,v){this[k]=v},getPropertyValue(k){return this[k]}}, {
      set:(style,k,v)=>{this.write('style:'+k);style[k]=v;return true}
    })
    this.classList={
      contains:k=>this.className.split(' ').includes(k),
      toggle:(k,on)=>{this.write('class:'+k);this.className=[...this.className.split(' ').filter(c=>c&&c!==k),...(on?[k]:[])].join(' ')},
      add:k=>this.classList.toggle(k,true), remove:k=>this.classList.toggle(k,false)
    }
  }
  write(op){
    const region=this.closest('#observer-inspector')||this.closest('#observer-diagnostics')||this.closest('#observer')
    if(region)this.writes.push({region:region.id,node:this,op})
  }
  get parentNode(){return this.parentElement}
  get type(){return this._type??this.getAttribute('type')??''}
  set type(v){this._type=v}
  get value(){return this._value||""}
  set value(v){this.write('value');this._value=this.tagName==="SELECT"&&!this.children.some(n=>n.value===String(v))?"":String(v)}
  set hidden(v){this.write('hidden');if(this._hidden!==v){this._hidden=v;this.resized?.forEach(fn=>fn())}}
  get hidden(){if(this.id==='observer')this.hiddenReads=(this.hiddenReads||0)+1;return this._hidden}
  get children(){return this.childNodes.filter(n=>n.nodeType===1)}
  get options(){return this.children}
  get firstChild(){return this.childNodes[0]}
  get firstElementChild(){return this.children[0]}
  get lastChild(){return this.childNodes.at(-1)}
  get previousSibling(){return this.previousElementSibling}
  get previousElementSibling(){const list=this.parentElement.children;return list[list.indexOf(this)-1]}
  get textContent(){return this.data??this.childNodes.map(n=>n.textContent).join('')}
  get offsetWidth(){return this.classList.contains('observer-beacon')?64:this.getBoundingClientRect().width}
  get offsetHeight(){return this.classList.contains('observer-beacon')?32:this.getBoundingClientRect().height}
  get box(){return this._box}
  set box(v){this._box=v;this.resized?.forEach(fn=>fn())}
  getBoundingClientRect(){
    if(measure){measure.rects++;if(['side','crew'].includes(this.id))measure.sideRects++}
    return this.box||{left:0,top:0,width:0,height:0}
  }
  set textContent(v){this.replaceChildren(v)}
  setAttribute(k,v){this.write('attr:'+k);this.attributes[k]=String(v);if(k==='id')this.id=v;if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-(.)/g,(_,c)=>c.toUpperCase())]=String(v)}
  getAttribute(k){return this.attributes[k]??null}
  hasAttribute(k){return k in this.attributes}
  removeAttribute(k){this.write('remove:'+k);delete this.attributes[k];if(k==="data-gui")delete this.dataset.gui}
  remove(){if(this.parentElement){this.write('remove');this.parentElement.childNodes=this.parentElement.childNodes.filter(n=>n!==this)}this.parentElement=null}
  insertBefore(n,next){this.write('insert');n.remove();n.parentElement=this;this.childNodes.splice(next?this.childNodes.indexOf(next):this.childNodes.length,0,n)}
  append(...nodes){for(const n of nodes)this.insertBefore(n instanceof Element?n:document.createTextNode(String(n)))}
  prepend(n){this.insertBefore(n,this.childNodes[0])}
  before(n){this.parentElement.insertBefore(n,this)}
  after(n){this.parentElement.insertBefore(n,this.parentElement.childNodes[this.parentElement.childNodes.indexOf(this)+1])}
  replaceWith(n){this.before(n);this.remove()}
  replaceChildren(...nodes){for(const n of [...this.childNodes])n.remove();this.append(...nodes)}
  matches(q){
    if(q==='dialog:modal')return this.tagName==='DIALOG'&&this.open
    if(q.includes(','))return q.split(',').some(k=>this.matches(k.trim()))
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
  focus(){const previous=document.activeElement;if(previous!==this){document.activeElement=this;previous?.onblur?.({relatedTarget:this})}}
  blur(){if(document.activeElement===this)document.body.focus()}
  click(){if(!this.disabled)this.onclick?.({target:this})}
}

export async function loadStudio(initial={}, baseline=false, observerRecord=null){
  measure=null
  let stored=JSON.stringify({crew:true,side:true,toured:true,...initial})
  const listeners={},captures=new Set(),timers=new Map()
  let i=0,animation
  const writes=[], el=tag=>new Element(tag,writes)
  const root=el('html'),body=el('body')

  root.append(body)
  const $=id=>root.querySelector('#'+id)
  const unlisten=(event,fn)=>{listeners[event]=(listeners[event]||[]).filter(f=>f!==fn)}
  const listen=(event,fn,opt={})=>{
    const run=opt.once?(...args)=>{unlisten(event,run);return fn(...args)}:fn
    ;(listeners[event]??=[]).push(run)
    if(opt===true||opt.capture)captures.add(run)
    opt.signal?.addEventListener('abort',()=>unlisten(event,run),{once:true})
  }
  Object.defineProperty(globalThis,'localStorage',{value:{},writable:true,configurable:true})
  Object.assign(globalThis,{
    window:globalThis,innerWidth:1640,innerHeight:950,location:{hash:''},history:{replaceState:noop},
    document:{body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),createTextNode:data=>Object.assign(el('#text'),{data}),
      getElementById:$,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),createTreeWalker:()=>({nextNode:noop}),
      addEventListener:listen,removeEventListener:unlisten},
    addEventListener:listen,removeEventListener:unlisten,requestAnimationFrame:fn=>{animation=fn},cancelAnimationFrame:()=>{animation=null},ResizeObserver:class{
      nodes=new Set()
      observe(node){this.nodes.add(node);(node.resized??=new Map()).set(this,()=>this.callback([{target:node,contentRect:node.box||{width:0,height:0}}]))}
      unobserve(node){node.resized?.delete(this);this.nodes.delete(node)}
      disconnect(){for(const node of this.nodes)this.unobserve(node)}
      constructor(callback){this.callback=callback}
    },
    // The Studio's own bar and rail watchers. A test that drives the HUD's watcher sets its own class before loading.
    MutationObserver:globalThis.MutationObserver||class{observe(){}disconnect(){}},
    setInterval:noop,setTimeout(fn,ms){timers.set(++i,{fn,ms});return i},clearTimeout:id=>timers.delete(id),
    fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:key=>key==='egg'?stored:key==='egg.observer'?observerRecord:null,setItem(key,value){if(key==='egg')stored=value;if(key==='egg.observer')observerRecord=value},removeItem(key){if(key==='egg.observer')observerRecord=null}}
  })
  for(const [markup,tag,id] of (baseline?original('index.html'):readFileSync(studioHtml,'utf8')).matchAll(/<(\w+)[^>]* id="([^"]+)"[^>]*>/g)){
    const n=el(tag);n.id=id;n.hidden=/\shidden(?=\s|>)/.test(markup)
    if(tag==='input')n.type=markup.match(/\stype="([^"]+)"/)?.[1]||'text'
    body.append(n)
  }
  $('top').append($('help'))
  $('stage').append($('world'),$('observer'),$('cams'),$('dock'),$('command'))
  $('dock').append($('caption'),$('body'),$('tools'),$('spoken'))
  $('command').append($('say'),$('private'),$('to'),$('send'));$('say').maxLength=1800
  $('manner').append(el('button'))
  for(const [id,left,top,width,height] of [
    ['top',0,0,1640,48], ['observer',100,70,1440,840], ['world',100,70,1440,730],
    ['cams',560,80,520,41], ['tools',640,750,360,44], ['caption',560,687,520,50], ['command',100,811,1440,44]
  ]) if($(id))$(id).box={left,top,width,height}
  $('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
  for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
  const footer=el('footer');footer.append($('stopAll'),$('freeAll'))
  $('crew').append($('guide'),$('health'),$('people'),$('meters'),footer)
  const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{residentId:n.toLowerCase(),label:'Walking',tasks:[],book:[],mood:{}}]))
  const sent=[],sceneCalls=[],reads=[],rays=[],micCalls=[]
  const current={provider:'manual',ready:false,generation:0,isolated:true}
  function api(path){
    if(path==='status')return current
    throw Error('Unexpected operation')
  }
  const room={live:true,role:'host',connection:1,s:{minds:{...minds},people:{Leo:{},Nia:{}},sky:{hour:2},time:1},h:{settings:{},minds,chat:[],session:'fixture'},
    view(){return this.s},
    send(...args){if(!this.live)return false;sent.push(args);return true},api}
  const heads={Leo:{x:-1,y:0,z:-4,size:1},Nia:{x:1,y:0,z:-4,size:1}}, walls=new Set()
  const scene={ready:new Promise(noop),picture:{info:()=>({pictures:0}),choose:()=>({ok:true})},
    drew:true,eye:null,heading:0,far:10,
    render(){sceneCalls.push(['render']);return this.drew},
    syncViewport(){
      sceneCalls.push(['syncViewport'])
      const {width,height}=$('world').getBoundingClientRect()
      return {width,height}
    },
    observerPicture(){
      sceneCalls.push(['observerPicture'])
      reads.push('picture')
      return {eye:this.eye,viewport:$('world').getBoundingClientRect(),view:perspective.matrixWorldInverse.elements,projection:perspective.projectionMatrix.elements,
        head:name=>{reads.push(name);return heads[name]},blocked:name=>{rays.push(name);return walls.has(name)}}
    }}
  for(const method of ['hear','select','setQuality','mark','sketch','ground','pick','track','glide','lookAt','resetCamera',
    'adjustCamera','setScenery','setShot','capture','focusEyes','bodyReady','prepareEyes','sleep','dispose','prepareStage']) {
    scene[method]=(...args)=>{sceneCalls.push([method,...args])}
  }
  let callbacks,picked,sceneOptions
  globalThis.guiFixtures={
    'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
    'scene.js':{createSceneAsync:async(_canvas,onPick,_practice,_probe,options)=>{picked=onPick;sceneOptions=options;return scene}},
    'picture-entry.js':{people:[]},'recorder.js':{watchViewer:()=>noop},
    'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({update:noop})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
    'mic.js':{bindLiveMic:()=>({connection:noop,destination:noop,sent:noop,pushToTalk:noop,world:noop,
      talked:noop,halted:noop,escape:()=>false}),createMic:()=>({start:()=>micCalls.push('start'),stop:()=>micCalls.push('stop')})},
    'phonepanel.js':{studioPhone:(_,__,before)=>{
      const button=el('button');before.before(button)
      return {reviewDraft:()=>false,update:noop}
    }},
    'pixel-controller.js':{createPixelController:()=>({reset:noop,observe:()=>false}),viewerBuffer:noop},
  }
  const version=++serial
  const hook=registerHooks({resolve(name,ctx,next){
    const result=next(name,ctx)
    if(guiFixtures[result.url.split('/').at(-1)])return {...result,url:result.url+'?fixture='+version}
    return result
  },load(url,ctx,next){
    const name=url.split('/').at(-1).split('?')[0],mock=guiFixtures[name]
    if(baseline&&name==='app.js')return {format:'module',shortCircuit:true,source:original('app.js')}
    if(!mock)return next(url,ctx)
    return {format:'module',shortCircuit:true,source:'export const {'+Object.keys(mock).join(',')+'}=globalThis.guiFixtures["'+name+'"]'}
  }})
  const tick=async()=>{await new Promise(setImmediate);for(const [id,{fn,ms}] of timers)if(ms<=250){timers.delete(id);fn()}}

  try{await import('../../web/app.js?fixture='+version)}finally{hook.deregister()}
  const {app}=window.egg
  callbacks.state('live');callbacks.ready();await tick()
  let now=Math.round(performance.now()) // whole milliseconds: sums of frame steps stay exact
  const frame=(ms=17)=>animation(now+=ms)
  const dispatch=(type,target,extra={})=>{
    const e={type,target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},
      stopImmediatePropagation(){this.stopped=true},...extra}
    const handlers=listeners[type]||[]
    for(const capture of [true,false])for(const run of handlers){
      if(captures.has(run)===capture&&!e.stopped)run(e)
    }
    return e
  }
  const key=(code,target=$('world'),extra={})=>dispatch('keydown',target,{code,key:code,...extra})
  const reset=()=>{sent.length=sceneCalls.length=reads.length=rays.length=0}
  const hud=()=>$('observer'),master=()=>root.querySelector('.observer-master')
  const roster=()=>hud().querySelector('select'),choose=id=>hud().querySelector('[data-resident="'+id+'"]').click(),layers=()=>hud().querySelector('[aria-controls=observer-options]')
  const clickBody=(name,extra={})=>picked({kind:'resident',name,body:true,point:{x:1,y:1,z:1}},
    {button:0,x:300,y:300,short:true,...extra})
  return {app,root,$,room,scene,heads,walls,frame,key,reset,writes,stored:()=>JSON.parse(stored),sent,micCalls,sceneCalls,reads,rays,
    hud,master,roster,choose,layers,clickBody,hover:sceneOptions.hover,sceneOptions,callbacks,listeners,picked,dispatch,observerStored:()=>observerRecord,
    measure(){return measure={nodes:0,rects:0,sideRects:0}}}
}

