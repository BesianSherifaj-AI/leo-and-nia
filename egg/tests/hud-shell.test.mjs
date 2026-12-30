import assert from 'node:assert/strict'
import {test as nodeTest} from 'node:test'
import {registerHooks} from 'node:module'
import {existsSync, readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {sceneOcclusion} from '../web/scene.js'
import {labelDetail, placeLabels, projectHead} from '../web/hud/spatial.js'

// In-memory Studio setup adapted from astra-layout.test.mjs and gui-mind.test.mjs.
const noop=()=>{}
const test=import.meta.main?nodeTest:noop
const studioHtml=new URL('../web/index.html',import.meta.url)
const perspective=new T.PerspectiveCamera(90,2,.1,100)
perspective.updateMatrixWorld()
let serial=0
Object.defineProperty(globalThis,'sessionStorage',{value:{},writable:true,configurable:true})
class Element {
  constructor(tag, writes){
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
  get value(){return this._value||""}
  set value(v){this.write('value');this._value=this.tagName==="SELECT"&&!this.children.some(n=>n.value===String(v))?"":String(v)}
  set hidden(v){this.write('hidden');this._hidden=v}
  get hidden(){return this._hidden}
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
  getBoundingClientRect(){return this.box||{left:0,top:0,width:0,height:0}}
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
  focus(){const previous=document.activeElement;if(previous!==this){document.activeElement=this;previous?.onblur?.()}}
  blur(){if(document.activeElement===this)document.body.focus()}
  click(){if(!this.disabled)this.onclick?.({target:this})}
}

export async function loadStudio(initial={}, withoutObserver=false){
  let stored=JSON.stringify({crew:true,side:true,toured:true,...initial})
  const listeners={},timers=new Map()
  let i=0,animation
  const writes=[], el=tag=>new Element(tag,writes)
  const root=el('html'),body=el('body')

  root.append(body)
  const $=id=>root.querySelector('#'+id)
  const listen=(event,fn)=>(listeners[event]??=[]).push(fn)
  Object.defineProperty(globalThis,'localStorage',{value:{},writable:true,configurable:true})
  Object.assign(globalThis,{
    window:globalThis,innerWidth:1640,innerHeight:950,location:{hash:''},history:{replaceState:noop},
    document:{body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),createTextNode:data=>Object.assign(el('#text'),{data}),
      getElementById:$,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),createTreeWalker:()=>({nextNode:noop}),
      addEventListener:listen,removeEventListener:noop},
    addEventListener:listen,removeEventListener:noop,requestAnimationFrame:fn=>{animation=fn},cancelAnimationFrame:()=>{animation=null},ResizeObserver:class{observe(){}disconnect(){}},
    setInterval:noop,setTimeout(fn,ms){timers.set(++i,{fn,ms});return i},clearTimeout:id=>timers.delete(id),
    fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:key=>key==='egg'?stored:null,setItem(key,value){if(key==='egg')stored=value}}
  })
  for(const [markup,tag,id] of readFileSync(studioHtml,'utf8').matchAll(/<(\w+)[^>]* id="([^"]+)"[^>]*>/g)){
    const n=el(tag);n.id=id;n.hidden=/\shidden(?=\s|>)/.test(markup);body.append(n)
  }
  $('top').append($('help'))
  $('stage').append($('world'),$('observer'),$('cams'),$('dock'),$('command'))
  $('dock').append($('caption'),$('body'),$('tools'),$('spoken'))
  $('command').append($('say'),$('private'),$('to'),$('send'));$('say').maxLength=1800
  for(const [id,left,top,width,height] of [
    ['top',0,0,1640,48], ['observer',100,70,1440,840], ['world',100,70,1440,730],
    ['cams',560,80,520,41], ['tools',640,750,360,44], ['caption',560,687,520,50], ['command',100,811,1440,44]
  ]) $(id).box={left,top,width,height}
  $('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
  for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
  const footer=el('footer');footer.append($('stopAll'),$('freeAll'))
  $('crew').append($('guide'),$('health'),$('people'),$('meters'),footer)
  const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{residentId:n.toLowerCase(),label:'Walking',tasks:[],book:[],mood:{}}]))
  const sent=[],sceneCalls=[],reads=[],rays=[]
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
    observerPicture(){
      sceneCalls.push(['observerPicture'])
      reads.push('picture')
      return {eye:this.eye,view:perspective.matrixWorldInverse.elements,projection:perspective.projectionMatrix.elements,
        head:name=>{reads.push(name);return heads[name]},blocked:name=>{rays.push(name);return walls.has(name)}}
    }}
  for(const method of ['hear','select','setQuality','mark','sketch','ground','pick','track','glide','lookAt','resetCamera',
    'adjustCamera','setScenery','setShot','capture','focusEyes','bodyReady','prepareEyes','sleep','dispose','prepareStage']) {
    scene[method]=(...args)=>{sceneCalls.push([method,...args])}
  }
  let callbacks,picked,hover
  globalThis.guiFixtures={
    'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
    'scene.js':{createSceneAsync:async(_canvas,onPick,_practice,_probe,options)=>{picked=onPick;hover=options.hover;return scene}},
    'picture-entry.js':{people:[]},'recorder.js':{watchViewer:()=>noop},
    'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({update:noop})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
    'mic.js':{bindLiveMic:()=>({connection:noop,destination:noop,sent:noop,pushToTalk:noop,world:noop,
      talked:noop,halted:noop,escape:()=>false}),createMic:()=>({})},
    'phonepanel.js':{studioPhone:(_,__,before)=>{
      const button=el('button');before.before(button)
      return {reviewDraft:()=>false,update:noop}
    }},
    'pixel-controller.js':{createPixelController:()=>({reset:noop,observe:()=>false}),viewerBuffer:noop},
  }
  if(withoutObserver)guiFixtures['index.js']={createObserver:()=>({active:false,owns:()=>false,clean:noop,resume:noop,dispose:noop})}
  const version=++serial
  const hook=registerHooks({resolve(name,ctx,next){
    const result=next(name,ctx)
    if(guiFixtures[result.url.split('/').at(-1)])return {...result,url:result.url+'?fixture='+version}
    return result
  },load(url,ctx,next){
    const name=url.split('/').at(-1).split('?')[0],mock=guiFixtures[name]
    if(!mock)return next(url,ctx)
    return {format:'module',shortCircuit:true,source:'export const {'+Object.keys(mock).join(',')+'}=globalThis.guiFixtures["'+name+'"]'}
  }})
  const tick=async()=>{await new Promise(setImmediate);for(const [id,{fn,ms}] of timers)if(ms<=250){timers.delete(id);fn()}}

  try{await import('../web/app.js?fixture='+version)}finally{hook.deregister()}
  const {app}=window.egg
  callbacks.state('live');callbacks.ready();await tick()
  let now=performance.now()
  const frame=(ms=17)=>animation(now+=ms)
  const key=(code,target=$('world'),extra={})=>{
    const e={code,key:code,target,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...extra}
    for(const run of listeners.keydown||[])run(e)
    return e
  }
  const reset=()=>{sent.length=sceneCalls.length=reads.length=rays.length=0}
  const hud=()=>$('observer'),master=()=>root.querySelector('.observer-master')
  const roster=()=>hud().querySelector('select'),layers=()=>hud().querySelector('[aria-controls=observer-options]')
  const clickBody=(name,extra={})=>picked({kind:'resident',name,body:true,point:{x:1,y:1,z:1}},
    {button:0,x:300,y:300,short:true,...extra})
  return {app,root,$,room,scene,heads,walls,frame,key,reset,writes,stored:()=>JSON.parse(stored),sent,sceneCalls,reads,rays,
    hud,master,roster,layers,clickBody,hover,callbacks,listeners}
}

test('Studio with the HUD off keeps the original controls, draw calls and body picking',async()=>{
  const visibleTree=(node)=>node.hidden||node.id==='observer'||node.classList.contains('observer-master')?null:
    [node.tagName,node.id,node.className,node.data,...node.childNodes.map(visibleTree).filter(Boolean)]
  const baseline=await loadStudio({},true)
  const original=visibleTree(baseline.root)
  baseline.reset();baseline.frame();baseline.clickBody('Leo')
  const studio=await loadStudio()
  assert.deepEqual(visibleTree(studio.root),original)
  assert.ok(studio.hud().hidden)
  assert.equal(studio.hud().children.length,0)
  assert.equal(studio.master().getAttribute('aria-pressed'),'false')
  assert.equal(studio.master().parentNode,studio.$('top'))
  studio.reset();studio.frame();studio.clickBody('Leo')
  assert.deepEqual(studio.sceneCalls,baseline.sceneCalls)
  assert.ok(studio.sceneCalls.some(([method])=>method==='render'))
  assert.ok(studio.sceneCalls.some(([method,name])=>method==='select'&&name==='Leo'))
  assert.deepEqual(studio.sent,baseline.sent)
  assert.deepEqual(studio.reads,[])
  assert.deepEqual(studio.rays,[])
})

test('master, four independent switches, clean view, page lifecycle and saved preferences',async()=>{
  const studio=await loadStudio({quality:'low'}),{master,hud,layers,$,key,listeners,frame}=studio
  assert.equal(key('KeyY',$('say')).defaultPrevented,false)
  assert.equal(key('KeyY',$('world'),{ctrlKey:true}).defaultPrevented,false)
  assert.ok(hud().hidden)
  assert.ok(key('KeyY').defaultPrevented)
  assert.ok(!hud().hidden)
  layers().click()
  const buttons=$('observer-options').children
  const ids=['labels','inspector','dock','diagnostics']
  assert.equal(buttons.length,4)
  assert.deepEqual(ids.map(id=>$('observer-'+id).hidden),[false,false,false,true])
  for(let i=0;i<ids.length;i++){
    const before=ids.map(id=>$('observer-'+id).hidden)
    buttons[i].click()
    assert.deepEqual(ids.map(id=>$('observer-'+id).hidden),before.map((on,j)=>i===j?!on:on))
    assert.equal(buttons[i].getAttribute('aria-pressed'),String(before[i]))
  }
  assert.deepEqual(studio.stored().observer,{enabled:true,labels:false,inspector:false,dock:false,diagnostics:true})
  studio.reset();frame();assert.deepEqual(studio.reads,[])
  key('KeyH');assert.ok(hud().hidden)
  studio.reset();frame();assert.deepEqual(studio.reads,[])
  key('Escape');assert.ok(!hud().hidden)
  assert.equal($('observer-options').hidden,true)
  assert.equal(studio.stored().observer.enabled,true)
  for(const run of [...listeners.pagehide])run({persisted:true})
  assert.equal(master(),undefined)
  assert.ok(hud().hidden)
  assert.equal(hud().children.length,0)
  for(const run of [...listeners.pageshow])run({persisted:true})
  assert.ok(master()&&!hud().hidden)

  const reloaded=await loadStudio(studio.stored())
  assert.equal(reloaded.master().getAttribute('aria-pressed'),'true')
  assert.deepEqual(ids.map(id=>reloaded.$('observer-'+id).hidden),[true,true,true,false])
  reloaded.master().click()
  assert.ok(reloaded.hud().hidden)
  assert.equal(reloaded.stored().observer.enabled,false)
  assert.equal(reloaded.stored().quality,'low')
})

test('roster and unconsumed short body clicks are local, and Escape respects existing uses',async()=>{
  const studio=await loadStudio({observer:{enabled:true}})
  const {app,roster,clickBody,hover,layers,$,room,callbacks,key,sceneCalls,sent,reset}=studio
  reset()
  const addressedTo=$('to').value
  roster().value='leo';roster().onchange()
  hover({clientX:420,clientY:330})
  layers().click()
  clickBody('Nia')
  assert.equal(roster().value,'nia')
  assert.deepEqual(sent,[])
  assert.deepEqual(sceneCalls,[])
  assert.equal($('to').value,addressedTo)
  assert.equal(app.who,null)

  $('menu').hidden=false
  key('Escape')
  assert.ok($('menu').hidden)
  assert.ok(!$('observer-options').hidden)
  app.brush.corner=[0,0,0];key('Escape')
  assert.equal(app.brush.corner,null)
  assert.ok(!$('observer-options').hidden)
  app.tool={kind:'dig'};key('Escape')
  assert.equal(app.tool.kind,'select')
  assert.ok(!$('observer-options').hidden)
  assert.ok(key('Escape',roster()).defaultPrevented)
  assert.equal(document.activeElement,layers())
  assert.ok($('observer-options').hidden)
  assert.equal(roster().value,'nia')
  assert.ok(key('Escape',layers()).defaultPrevented)
  assert.equal(roster().value,'')

  clickBody('Leo',{short:false});assert.equal(roster().value,'')
  assert.equal(app.who,'Leo')
  clickBody('Leo');assert.equal(roster().value,'leo')
  app.tool={kind:'send',who:'Leo'}
  clickBody('Nia')
  assert.equal(roster().value,'leo')
  assert.deepEqual(sent.at(-1),['walk','Leo',{x:1,y:1,z:1},undefined])

  room.s.minds.Leon=room.s.minds.Leo;delete room.s.minds.Leo
  room.s.people.Leon=room.s.people.Leo;delete room.s.people.Leo
  callbacks.change('slow',{})
  assert.equal(roster().value,'leo')
  assert.equal(roster().options.find(option=>option.value==='leo').textContent,'Leon')
  room.s.people.Leon.away=true
  callbacks.change('slow',{})
  assert.equal(roster().value,'')
  assert.ok(!roster().options.some(option=>option.value==='leo'))
})

test('Studio draws DOM tags after a picture, reserves game controls, and bounds occlusion',async()=>{
  const studio=await loadStudio({observer:{enabled:true,diagnostics:true}})
  const {frame,$,walls,heads,scene,rays,reads,room,callbacks,reset}=studio
  const visible=()=>$('observer-labels').children.filter(node=>!node.hidden)
  room.s.people.Nia.speaking=true
  room.s.minds.Nia.thinking='private model request key'
  room.s.minds.Nia.thought='private thought'
  callbacks.change('slow',{})
  frame()
  const order=studio.sceneCalls.map(([method])=>method)
  assert.ok(order.includes('render')&&order.indexOf('render')<order.indexOf('observerPicture'))
  assert.deepEqual(rays,['Leo','Nia'])
  assert.deepEqual(visible().map(node=>node.textContent),['LeoWalking','NiaSpeaking'])
  assert.ok(visible()[1].classList.contains('pending'))
  const position=visible()[1].style.transform
  heads.Nia.x=1.3
  room.s.people.Nia={speaking:false}
  frame()
  assert.deepEqual(visible().map(node=>node.textContent),['LeoWalking','NiaWalking'])
  assert.notEqual(visible()[1].style.transform,position)
  assert.equal($('observer-inspector').style.width,'232px')
  assert.equal($('observer-dock').style.height,'44px')
  assert.ok(parseFloat($('observer-dock').style.top)+44 < $('tools').box.top-$('observer').box.top)
  assert.ok(parseFloat($('observer-diagnostics').style.top)>parseFloat($('observer').querySelector('.observer-identity').style.top))

  walls.add('Leo');scene.eye='Nia';reset();frame()
  assert.deepEqual(rays,['Leo'])
  assert.deepEqual(visible(),[])
  assert.deepEqual(reads,['picture','Leo'])
  walls.clear();scene.eye=null;reset();frame(50)
  assert.deepEqual(rays,[])
  assert.deepEqual(visible(),[])
  reset();frame();assert.deepEqual(rays,['Leo','Nia'])
  assert.equal(visible().length,2)
  heads.Nia.z=4;reset();frame()
  assert.deepEqual(rays,['Leo'])
  assert.equal(visible().length,1)
  scene.drew=false;reset();frame()
  assert.deepEqual(reads,[])
  scene.drew=true

  room.s.caption={at:0,until:4,who:'Leo',text:'A caption'}
  frame()
  assert.ok($('caption').classList.contains('on'))
  const strip=$('observer-dock')
  assert.ok(strip.hidden||parseFloat(strip.style.top)+44 < $('caption').box.top-$('observer').box.top)
  $('world').box.width=600;$('observer').box.width=600
  $('cams').box={left:135,top:80,width:520,height:54}
  frame()
  assert.equal($('observer-inspector').style.width,'24px')
  assert.ok(parseFloat($('observer').querySelector('.observer-identity').style.top)>$('cams').box.top+$('cams').box.height-$('observer').box.top)
})

test('projection uses the last camera and the inset CSS picture',()=>{
  const box={left:100,top:40,width:800,height:400}
  const project=(head,camera=perspective,picture=box)=>projectHead({size:.25,...head},camera.matrixWorldInverse.elements,camera.projectionMatrix.elements,picture)
  const moved=new T.PerspectiveCamera(55,2,.1,30)
  moved.position.set(3,2,5);moved.lookAt(0,0,0);moved.updateMatrixWorld()
  const head={x:.3,y:-.1,z:.1}
  const ndc=new T.Vector3(head.x,head.y,head.z).project(moved),point=project(head,moved)
  assert.ok(Math.abs(point.x-(box.left+(ndc.x+1)*box.width/2))<1e-8)
  assert.ok(Math.abs(point.y-(box.top+(1-ndc.y)*box.height/2))<1e-8)
  const center=project({x:0,y:0,z:-4})
  assert.deepEqual([center.x,center.y,center.depth],[500,240,4])
  assert.ok(Math.abs(center.headPx-12.5)<1e-8)
  const ortho=new T.OrthographicCamera(-4,4,2,-2,.1,30)
  ortho.updateMatrixWorld()
  assert.equal(project({x:2,y:1,z:-4},ortho).headPx,25)
  assert.equal(project({x:2,y:1,z:-4},ortho).x,700)
  assert.equal(project({x:0,y:0,z:4},ortho),null)
  for(const [x,y,z] of [[0,0,1],[0,0,0],[0,0,-.02],[0,0,-150],[10,0,-2],[0,6,-2],[NaN,0,-3],[0,Infinity,-3]]) {
    assert.equal(project({x,y,z}),null)
  }
  assert.equal(project({x:0,y:0,z:-4},perspective,{...box,width:0}),null)
})

test('detail thresholds have hysteresis in both directions',()=>{
  let detail
  assert.deepEqual([19,20,26,27,24,20,19,60,61,53,52,51,24,19].map(size=>detail=labelDetail(size,detail)),
    ['tick','tick','tick','name','name','name','tick','name','state','state','state','name','name','tick'])
  assert.equal(labelDetail(NaN,'state'),'tick')
})

test('selected wins overlap, others move along a short leader or disappear',()=>{
  const box={left:0,top:0,width:500,height:500}
  const tag={x:250,y:200,width:26,height:16}
  const tags=['first','second','chosen','fourth','fifth','sixth','seventh'].map(id=>Object.freeze({id,...tag}))
  const placed=placeLabels(Object.freeze(tags),'chosen',box)
  assert.equal(placed[0].id,'chosen')
  assert.equal((placed[0].left+placed[0].right)/2,tag.x)
  assert.equal(placed[0].bottom,tag.y-6)
  assert.notDeepEqual([placed[1].left,placed[1].bottom],[placed[0].left,placed[0].bottom])
  assert.ok(placed.length<tags.length)
  assert.ok(placed.every(label=>Math.abs((label.left+label.right)/2-tag.x)<=40&&label.bottom>=tag.y-36))
  assert.deepEqual(placeLabels(tags,'chosen',box,[{left:180,top:150,right:320,bottom:210}]),[])
  assert.deepEqual(placeLabels([{id:'edge',...tag,x:5,y:0}],'edge',box),[])
})

test('the real scene ray checks depth, cut-away visibility, camera layers and recycled tree instances',()=>{
  const scene=new T.Scene(),ray=new T.Raycaster(),at=new T.Vector2()
  const shape=new T.BoxGeometry(.6,.6,.12),opaque=new T.MeshBasicMaterial()
  const wall=new T.Mesh(shape,opaque);wall.position.z=-2;scene.add(wall)
  const point={nx:0,ny:0,depth:4}
  let rays=0
  const query=(camera=perspective)=>{
    scene.updateMatrixWorld(true)
    return sceneOcclusion(scene,camera,ray,(x,y)=>{rays++;ray.setFromCamera(at.set(x,y),camera)})
  }
  ray.near=.27;ray.far=10
  assert.equal(query()('Leo',point),true)
  assert.equal(rays,1)
  assert.deepEqual([ray.near,ray.far],[.27,10])
  const ortho=new T.OrthographicCamera(-4,4,2,-2,.1,30)
  ortho.updateMatrixWorld()
  assert.equal(query(ortho)('Leo',point),true)
  assert.equal(query()('Leo',{...point,depth:1}),false)
  wall.userData.name='Leo';assert.equal(query()('Leo',point),false)
  assert.equal(query()('Nia',point),true)
  delete wall.userData.name
  wall.layers.set(1);assert.equal(query()('Leo',point),false)
  wall.layers.set(0)
  opaque.transparent=true;opaque.opacity=.25;assert.equal(query()('Leo',point),false)
  opaque.transparent=false;opaque.depthWrite=false;assert.equal(query()('Leo',point),false)
  opaque.depthWrite=true
  const cutaway=new T.Group();cutaway.visible=false;scene.add(cutaway);cutaway.add(wall)
  assert.equal(query()('Leo',point),false)
  const orchard=new T.Group();orchard.name='Orchard';scene.add(orchard)
  const tree=new T.InstancedMesh(shape,opaque,1);orchard.add(tree)
  tree.name='Spruce leaves';tree.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-2))
  assert.equal(query()('Leo',point),false)
  tree.name='Spruce wood';tree.setMatrixAt(0,new T.Matrix4().makeTranslation(10,0,-2));tree.computeBoundingSphere()
  tree.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-2))
  assert.equal(query()('Leo',point),true)
})

test('public screen, live stream and worker dependency graphs exclude the observer HUD',()=>{
  const visited=new Set()
  const visit=url=>{
    assert.ok(!url.pathname.includes('/web/hud/'),url.pathname)
    if(visited.has(url.href)||!existsSync(url))return
    visited.add(url.href)
    const contents=readFileSync(url,'utf8')
    const imports=url.pathname.endsWith('.html') ? [...contents.matchAll(/\b(?:src|href)="([^"#]+)"/g)] :
      [...contents.matchAll(/(?:\bfrom\s*|^\s*import\s*|\bimport\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/gm)]
    for(const [,path] of imports) {
      if(/^(?:https?:|#|\/\/)/.test(path))continue
      const dependency=new URL(path,url)
      if(/\.(?:js|mjs|css|html)$/.test(dependency.pathname))visit(dependency)
    }
  }
  for(const path of ['../web/screen.html','../web/live.js','../web/worker.js']){
    const url=new URL(path,import.meta.url)
    assert.ok(existsSync(url),path)
    visit(url)
  }
  assert.ok([...visited].some(path=>path.endsWith('/web/scene.js')))
})

test('observer display attaches no Three objects and calls no capture or eye API',async()=>{
  const studio=await loadStudio({observer:{enabled:true}})
  const {add,attach}=T.Object3D.prototype,attachments=[]
  T.Object3D.prototype.add=function(...nodes){attachments.push(...nodes);return add.apply(this,nodes)}
  T.Object3D.prototype.attach=function(node){attachments.push(node);return attach.call(this,node)}
  try{
    studio.reset()
    studio.clickBody('Nia');studio.frame()
    studio.layers().click();studio.hover({clientX:300,clientY:270});studio.frame()
    studio.scene.eye='Leo';studio.frame()
    assert.ok(studio.$('observer-labels').children.length>0)
    assert.deepEqual(studio.sent,[])
    assert.deepEqual(attachments,[])
    assert.ok(studio.sceneCalls.every(([method])=>['render','sketch','mark','observerPicture'].includes(method)))
  }finally{
    T.Object3D.prototype.add=add;T.Object3D.prototype.attach=attach
  }
})
