// Exercise the original studio modules against an in-memory document and room.
// No browser, sockets, graphics context, hardware, model, storage or timers.
import assert from 'node:assert/strict'
import {test,beforeEach} from 'node:test'
import {publicView} from '../web/public-view.js'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
// In-memory document and boundary stubs adapted from gui-mind.test.mjs.
const noop=()=>{}
let stored,serial=0,root,body,$,app,repair,tab,listeners,room,sent,voice,tick,host
const local=new Map()
Object.defineProperty(globalThis,'sessionStorage',{value:{},writable:true,configurable:true})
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
  removeAttribute(k){delete this.attributes[k];if(k==="data-gui")delete this.dataset.gui}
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

async function loadStudio(){
  const listeners={},timers=new Map()
  let i=0
  const el=tag=>new Element(tag)
  const root=el('html'),body=el('body')

  root.append(body)
  const $=id=>root.querySelector('#'+id)
  const listen=(event,fn)=>(listeners[event]??=[]).push(fn)
  Object.defineProperty(globalThis,'localStorage',{value:{},writable:true,configurable:true})
  Object.assign(globalThis,{
    window:globalThis,innerWidth:390,innerHeight:844,location:{hash:''},history:{replaceState:noop},
    document:{body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),createTextNode:data=>Object.assign(el('#text'),{data}),
      getElementById:$,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),createTreeWalker:()=>({nextNode:noop}),
      addEventListener:listen,removeEventListener:noop},
    addEventListener:listen,removeEventListener:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}},
    setInterval:noop,setTimeout(fn,ms){timers.set(++i,{fn,ms});return i},clearTimeout:id=>timers.delete(id),
    fetch:()=>{throw Error('Unexpected fetch')},sessionStorage:{getItem:noop,setItem:noop},localStorage:{getItem:key=>key==='egg'?stored:local.get(key)??null,setItem(key,value){if(key==='egg')stored=value;else local.set(key,value)}}
  })
  for(const [,tag,id] of readFileSync(new URL('../web/index.html',import.meta.url),'utf8').matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
    const n=el(tag);n.id=id;body.append(n)
  }
  $('say').maxLength=1800;$('stage').append($('command'));$('command').append($('say'),$('private'),$('to'),$('send'))
  $('mind').append(el('i'),$('mindText'));$('side').append($('tabs'),$('panel'));$('menu').hidden=true
  for(const id of ['vram','ram']){const b=el('div');b.className='meter';b.append($(id));body.append(b)}
  const footer=el('footer');footer.append($('stopAll'),$('freeAll'))
  $('crew').append($('guide'),$('health'),$('people'),$('meters'),footer)
  const names=['Leo','Nia'],minds=Object.fromEntries(names.map(n=>[n,{tasks:[],book:[],mood:{}}]))
  const sent=[],voice=[]
  const current={provider:'manual',ready:false,generation:0,isolated:true}
  function api(path){
    if(path==='status')return current
    throw Error('Unexpected operation')
  }
  const room={live:true,role:'host',connection:1,s:{minds,people:{Leo:{},Nia:{}},sky:{hour:2}},h:{settings:{},minds,chat:[],session:'fixture'},
    send(...args){if(!this.live)return false;sent.push(args);return true},api}
  const scene={ready:new Promise(noop),hear:noop,select:noop,setQuality:noop,track(n){this.following=n},resetCamera(){this.following=null;this.resets=(this.resets||0)+1},syncViewport:()=>({width:1200,height:800}),picture:{info:()=>({pictures:0}),choose:()=>({ok:true})},stepThirdPerson:false,stepCamera(on){this.stepRequested=on}}
  let callbacks
  globalThis.guiFixtures={
    'remote.js':{between:noop,connect:(_,c)=>{callbacks=c;return room}},
    'scene.js':{createSceneAsync:async()=>scene},'picture-entry.js':{people:[]},
    'recorder.js':{watchViewer:()=>noop},'sound.js':{studioLive:noop,studioSource:noop,createSound:()=>({})},'curtain.js':{uncovered:noop,curtain:()=>new Promise(noop)},
    'mic.js':{bindLiveMic:()=>({connection:noop,destination:noop,sent:noop,pushToTalk:noop,world:noop,
      talked:()=>voice.push('talked'),halted:who=>voice.push(['halted',who])}),createMic:()=>({})},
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
    if(!mock)return next(url,ctx)
    return {format:'module',shortCircuit:true,source:'export const {'+Object.keys(mock).join(',')+'}=globalThis.guiFixtures["'+name+'"]'}
  }})
  const tick=async()=>{await new Promise(setImmediate);for(const [id,{fn,ms}] of timers)if(ms<=250){timers.delete(id);fn()}}

  const tab=id=>$('tabs').querySelector('[value='+id+']')
  try{await import('../web/app.js?fixture='+version)}finally{hook.deregister()}
  const {app}=window.egg
  callbacks.state('live');callbacks.ready();await tick()

  if($('panel').dataset.id!=='settings')tab('settings').click()
  await tick()
  const group=$('panel').querySelector('h3[data-en-label="This window"]').parentElement
  const repair=group.querySelectorAll('.switch').at(-1).firstElementChild
  const host=data=>{Object.assign(room.h,data);callbacks.change('host',data)}
  return {root,body,$,app,repair,tab,listeners,room,sent,voice,tick,host,scene}
}
beforeEach(async()=>{
  stored=JSON.stringify({crew:true,side:true,toured:true})
  local.clear()
  ;({root,body,$,app,repair,tab,listeners,room,sent,voice,tick,host}=await loadStudio())
})
function enable(width=390){
  globalThis.innerWidth=width
  for(const resize of listeners.resize)resize()
  repair.checked=true;repair.onchange()
  assert.equal(root.dataset.gui,'2')
  assert.equal(JSON.parse(stored).guiRepair,true)
}
function panelState(which,state){
  const has=state=>body.classList.contains('layout-'+which+'-'+state)
  const handle=body.querySelectorAll('.layout-edge').find(n=>n.classList.contains(which))
  if(!has(state))handle.querySelector(state==='full'||has('full')&&state==='normal'?'[data-layout-full]':'[data-layout-toggle]').click()
  assert.ok(has(state))
  return handle
}

// Check specific declarations against the state set by the game. No pixel or font assumptions.
// Only the simple width/height media blocks used by gui-repair.css are needed here.
const css=readFileSync(new URL('../web/gui-repair.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'')
function rules(width,height){
  assert.equal(root.dataset.gui,'2')
  const active=css.replace(/@media([^{]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g,(_,query,content)=>{
    const conditions=[...query.matchAll(/(max|min)-(width|height):(\d+)px/g)]
    assert.ok(conditions.length)
    return conditions.every(([,kind,axis,n])=>{
      const value=axis==='width'?width:height
      return kind==='max'?value<=+n:value>=+n
    })?content:''
  })
  return [...active.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([,selectors,block])=>
    selectors.split(',').map(selector=>({selector:selector.trim(),style:Object.fromEntries(
      block.split(';').filter(Boolean).map(d=>d.trim().split(':'))
    )})))
}

test('F1 a stored string "false" leaves both the layout and its Settings checkbox off',async()=>{
  stored=JSON.stringify({guiRepair:'false',toured:true})
  const page=await loadStudio()
  assert.equal(page.root.dataset.gui,undefined)
  assert.equal(page.repair.checked,false,'Settings shows Repaired layout on even though the studio opened in the old layout')
})

test('F2 closing Residents with the side panel open keeps width for the world and the command line',()=>{
  enable()
  panelState('side','normal')
  panelState('crew','normal')
  $('toggleCrew').click()
  assert.equal($('crew').hidden,true)
  assert.equal($('side').hidden,false)
  assert.equal($('say').closest('#stage'),$('stage'))
  // All these body rules share the same root and element specificity. Each class
  // inside a :not() contributes its own specificity, just like a positive class.
  const list=rules(innerWidth,844)
  const grid=list.filter(({selector})=>/^body(?:\.[\w-]+|:not\(\.[\w-]+\))*$/.test(selector))
    .filter(({selector})=>[...selector.matchAll(/(:not\()?\.([\w-]+)/g)].every(([,neg,cls])=>
      body.classList.contains(cls)!==!!neg))
    .sort((a,b)=>a.selector.split('.').length-b.selector.split('.').length)
  const style=Object.assign({},...grid.map(rule=>rule.style))
  const areas=style['grid-template-areas'].split('"').find(row=>row.includes('stage')).split(' ')
  const tracks=style['grid-template-columns'].split(/\s+(?![^(]*\))/)
  assert.ok(areas.includes('stage'))
  assert.notEqual(tracks[areas.indexOf('stage')],'0',
    'At 390px closing Residents gives the stage, message box and Send a zero-width column while Settings is open')
})

test('F3 a missing model must leave failed-save warnings and recovery controls available',async()=>{
  enable()
  panelState('side','closed')
  panelState('crew','normal')
  room.h.saved='Save failed'
  room.h.damaged=['example']
  app.refresh()
  await tick()
  const health=$('health')
  assert.ok(health.querySelector('.missing-model'))
  assert.match(health.textContent,/Save failed/)
  assert.ok(health.querySelector('[data-en-label="Review"]'))
  health.querySelector('[data-en-label="Try saving again"]').click()
  assert.deepEqual(sent.at(-1),['save'])
  assert.ok(!rules(innerWidth,844).some(r=>r.selector==='body #health:has(.missing-model)'&&r.style.display==='none'),
    'With no model at 390px the save failure, Try saving again and Review disappear together with Choose a model')
})

test('F4 Help can still start the tour and show its navigation at phone width',()=>{
  enable()
  panelState('side','closed')
  panelState('crew','normal')
  $('help').click()
  body.querySelector('.studio-box').querySelector('.main').click()
  assert.match($('guide').textContent,/Meet the residents/)
  assert.equal($('crew').hidden,false)
  assert.deepEqual($('guide').querySelectorAll('button').map(b=>b.textContent),['Next','Skip'])
  assert.ok(!rules(innerWidth,844).some(r=>r.selector==='body #guide'&&r.style.display?.startsWith('none')),
    'At 390px Take the short tour closes Help but hides the entire tour including Next and Skip')
})

test('shared layout storage only takes finite widths and valid panel states',()=>{
  const expected={crewState:'closed',sideState:'full',crewWidth:224,sideWidth:321}
  assert.deepEqual(publicView('preferences',expected),expected)
  assert.equal(publicView('preferences',{crewState:'private',sideState:'draft',crewWidth:Infinity,sideWidth:'note'}),null)
})

test('F5 both panel resize and reset handles remain available at tablet width',()=>{
  enable(900)
  const handles=['crew','side'].map(which=>panelState(which,'normal').querySelector('.resize-grip'))
  for(const handle of handles){
    assert.equal(typeof handle.onpointerdown,'function')
    assert.equal(typeof handle.ondblclick,'function')
    handle.ondblclick({preventDefault:noop})
  }
  assert.equal(JSON.parse(stored).crewWidth,216)
  assert.equal(JSON.parse(stored).sideWidth,370)
  assert.equal(JSON.parse(stored).crewState,'normal')
  assert.equal(JSON.parse(stored).sideState,'normal')
  assert.ok(!rules(innerWidth,960).some(r=>r.selector==='body .layout-edge .resize-grip'&&r.style.display==='none'),
    'At 900px both resize handles disappear, including double-click to restore the saved panel widths')
})

// The editor builds a shadow tree from its own markup. Give it only the DOM
// interfaces it uses for the map, form fields and their initial option values.
function editorUI(t){
  const labels=[]
  const context=new Proxy({fillText(label){labels.push(label)}},{get:(o,k)=>o[k]??noop})
  globalThis.Path2D=class{moveTo(){}lineTo(){}closePath(){}}
  globalThis.Option=class extends Element{
    constructor(label,value){super('option');this.value=value;this.textContent=label}
  }
  class Shadow extends Element{
    getElementById(id){return this.querySelector('#'+id)}
    set innerHTML(markup){
      for(const [,tag,attrs] of markup.matchAll(/<(\w+)\s+([^>]*\bid="[^"]+"[^>]*)>/g)){
        const n=new Element(tag)
        n.id=attrs.match(/\bid="([^"]+)"/)[1]
        if(tag==='canvas'){n.clientWidth=288;n.clientHeight=320;n.getContext=()=>context}
        if(tag==='select'){
          n.replaceChildren=(...options)=>{
            Element.prototype.replaceChildren.call(n,...options)
            n.value=options[0]?.value??''
          }
        }else n.value=attrs.match(/value="([^"]+)"/)?.[1]||''
        this.append(n)
      }
    }
  }
  Element.prototype.attachShadow=function(){return this.shadowRoot=new Shadow('div')}
  t.after(()=>{delete Element.prototype.attachShadow;delete globalThis.Path2D;delete globalThis.Option})
  return labels
}

test('F9 hiding and reopening the World editor preserves an unsaved plan',t=>{
  const labels=editorUI(t)
  globalThis.innerWidth=1366
  repair.checked=false;repair.onchange()
  assert.equal(root.dataset.gui,undefined)
  room.s.arenaSite={x:20,z:15,yaw:0}
  tab('more').click()
  t.after(()=>tab('settings').click())
  const catalog=$('panel').querySelector('.catalog')
  catalog.querySelector('[value=editor]').click()
  const source=()=>$('panel').querySelector('.editor-host').firstElementChild.shadowRoot.getElementById('source')
  assert.ok(labels.includes('Arena'),'World editor must draw the arena first')
  const plan='wall -2 0 2 0 2.5 .16 oak'
  source().value=plan
  source().oninput()
  assert.equal(source().value,plan)
  panelState('side','closed')
  panelState('side','normal')
  assert.equal(source().value,plan,'Closing and reopening the side panel erases the unsaved World editor plan')
})

test('F10 Shift+[ gives Residents the full window even if the side panel was open',t=>{
  enable()
  panelState('crew','normal')
  panelState('side','normal')
  const event={target:body,key:'{',code:'BracketLeft',shiftKey:true,preventDefault(){this.defaultPrevented=true}}
  for(const onKey of listeners.keydown)onKey(event)
  t.after(()=>panelState('crew','normal'))
  assert.ok(event.defaultPrevented)
  assert.ok(body.classList.contains('layout-crew-full'))
  assert.equal($('side').hidden,true)
  assert.equal($('crew').hidden,false)
  const active=rules(innerWidth,844)
  assert.ok(active.some(r=>r.selector==='body.layout-crew-full #stage'&&r.style.display==='none'))
  const hidden=body.classList.contains('layout-side-normal')&&
    active.some(r=>r.selector==='body.layout-side-normal #crew'&&r.style.visibility==='hidden')
  assert.ok(!hidden,'At 390px Shift+[ hides the stage and the side panel, but the full Residents panel is invisible too')
})

test('layout choice survives a fresh page, malformed JSON and old preferences default to off',async()=>{
  assert.equal(root.dataset.gui,undefined)
  assert.equal(repair.checked,false)
  enable()
  const second=await loadStudio()
  assert.equal(second.root.dataset.gui,'2')
  assert.equal(second.repair.checked,true)
  second.repair.checked=false
  second.repair.onchange()
  assert.equal(JSON.parse(stored).guiRepair,false)
  for(const value of [stored,'{"crew":true}','{broken','null']){
    stored=value
    const page=await loadStudio()
    assert.equal(page.root.dataset.gui,undefined)
    assert.equal(page.repair.checked,false)
  }
})

// Baseline control IDs from 2b3032c. Verify presence separately from visibility.
test('original controls, rail, catalog, camera and step-in buttons survive switching both ways',()=>{
  const fixed='toolbarStop quit toggleCrew layouts door find mind sound help join stopAll freeAll world connect-mind to say private mic live-mic send output language'
  const sets={
    pace:'0 1 3 10',manner:'order ask',cams:'Orbit Live Top follow eyes Scope',
    tools:'select move build dig use walk Materials',
    tabs:'chat person stage world animals recorder build things boards computers code stream mind settings graphics more'
  }
  const catalog='build things boards mind dressing phone materials editor models machines vehicles arena computers code voices music recorder'
  const values=n=>n.querySelectorAll('button').map(b=>b.value||b.textContent).sort()
  for(const on of [false,true,false]){
    repair.checked=on
    repair.onchange()
    assert.equal(root.dataset.gui==='2',on)
    for(const id of fixed.split(' '))assert.ok($(id),id)
    for(const [id,list] of Object.entries(sets))assert.deepEqual(values($(id)),list.split(' ').sort(),id)
    assert.deepEqual($('body').querySelectorAll('button').slice(0,8).map(b=>b.dataset.enLabel),
      ['Put down','Use what I hold','Take what is offered','Sit','Stand up','Get off','Jump','Leave'])
    tab('graphics').click()
    assert.equal($('panel').dataset.id,'graphics')
    assert.ok($('panel').textContent.includes('Picture detail'))
    tab('more').click()
    assert.deepEqual(values($('panel').querySelector('.catalog')),catalog.split(' ').sort())
    tab('settings').click()
  }
})

test('the original resident menu, Stop, Space, H and an unsent message survive layout changes',()=>{
  const key=code=>{
    const e={code,target:body,preventDefault(){this.defaultPrevented=true}}
    for(const listener of listeners.keydown)listener(e)
  }
  $('say').value='Unsent draft'
  for(const on of [false,true,false]){
    repair.checked=on
    repair.onchange()
    panelState('side','closed')
    $('people').firstElementChild.firstElementChild.oncontextmenu({clientX:12,clientY:12,preventDefault:noop})
    const menu=$('menu').querySelectorAll('button')
    assert.deepEqual(menu.map(b=>b.textContent),['Open','Talk to Leo','Stop','Set free',
      'Hand pace: Auto','Hand pace: 1×','Hand pace: 5×','Hand pace: 10×','Hand pace: 20×',
      'Follow with the camera','See through their eyes','Pick up','Send somewhere'])
    menu[2].click()
    assert.deepEqual(sent.at(-1),['stop','Leo'])
    assert.equal($('crew').hidden,false)
    assert.equal($('crew').querySelector('footer').children.length,2)
    $('stopAll').click()
    $('freeAll').click()
    assert.deepEqual(sent.slice(-2),[['stop','everyone'],['free','everyone']])
    $('toolbarStop').click()
    assert.deepEqual(sent.at(-1),['stop','everyone'])
    key('Space')
    assert.deepEqual(sent.at(-1),['pause',true])
    key('KeyH')
    assert.ok(body.classList.contains('clean'))
    key('KeyH')
    assert.ok(!body.classList.contains('clean'))
    assert.equal($('say').value,'Unsent draft')
    assert.deepEqual(voice.splice(0),[['halted','Leo'],['halted','everyone'],['halted','everyone']])
    panelState('side','normal')
  }
})

test('Studio Step in shows seated status and warns without standing',async()=>{
  room.s.people.You={x:0,y:0,z:0,yaw:0,seated:'bench',sitProgress:1};room.h.inside=true
  app.refresh();await tick()
  const line=$('seat-status'),stand=$('body').querySelectorAll('button').find(b=>b.dataset.enLabel==='Stand up')
  assert.equal(line.textContent,'Seated: Stand up to walk');assert.equal(line.hidden,false)
  const e={code:'KeyW',target:body,preventDefault(){this.defaultPrevented=true}}
  for(const listener of listeners.keydown)listener(e)
  assert.ok(line.classList.contains('seat-flash'));assert.ok(stand.classList.contains('seat-flash'))
  assert.ok(sent.some(c=>c[0]==='keys'));assert.ok(!sent.some(c=>c[0]==='body'&&c[1]==='stand'))
  room.h.inside=false;app.refresh();await tick();assert.equal(line.hidden,true)
})

test('Studio gets the fast seat event before the panel refresh and keeps its own camera choice',async()=>{
  const bar=$('body'),labels=()=>bar.querySelectorAll('button').map(b=>b.dataset.enLabel||b.textContent)
  assert.deepEqual(labels(),['Put down','Use what I hold','Take what is offered','Sit','Stand up','Get off','Jump','Leave','First person (N)'])
  room.s.people.You={x:0,y:0,z:0,yaw:0};room.h.inside=true
  app.refresh();await tick()
  host({seatPose:{op:'stand',at:Date.now()}})
  assert.equal($('seat-status').textContent,'Standing up')
  host({inside:false})
  assert.equal($('seat-status').hidden,true)
  local.set('egg-step-camera-screen','false')
  bar.querySelectorAll('button').at(-1).click()
  assert.equal(local.get('egg-step-camera-studio'),'true')
  assert.equal(local.get('egg-step-camera-screen'),'false')
  const second=await loadStudio()
  assert.equal(second.scene.stepRequested,true)
  assert.equal(second.$('body').querySelectorAll('button').at(-1).textContent,'First person (N)')
})

test('narrow Studio keeps Directing open after every camera change and can return to building tools',()=>{
  enable(390)
  const strip=$('directing'),camera=id=>$('cams').querySelector('[value='+id+']')
  const press=label=>{
    const key=label==='Leo’s eyes'?'{name}’s eyes':label==='Follow Nia'?'Follow {name}':label
    const button=strip.querySelectorAll('[data-en-label="'+key+'"]')[label==='Follow Nia'?1:0]
    assert.ok(button,label);assert.equal(button.textContent,label);button.click()
  }
  const visible=(tools=false)=>{
    assert.equal(strip.hidden,false,'the strip and its switch are visible')
    assert.equal($('side').classList.contains('directing-only'),!tools)
  }
  tab('build').click();visible(true)
  press('Show directing');visible()
  camera('Live').click();visible()
  for(const [label,view,follow] of [['Leo’s eyes','Leo'],['Follow Nia','Orbit','Nia'],['Orbit','Orbit'],['Overhead','Top'],['Telescope','Scope'],['Reset','Orbit'],['Director','Live']]){
    press(label);visible()
    assert.equal(sent.at(-1)[1],view==='Leo'?'Leo':null)
    assert.equal(window.egg.scene.following,follow||null)
    assert.equal(app.view,view)
  }
  assert.equal(window.egg.scene.resets,1)
  camera('Top').click();visible()
  tab('things').click();visible()
  press('Building and object tools');visible(true)
  assert.equal($('panel').dataset.id,'things')
  tab('build').click();visible(true)
  press('Show directing');visible()
})
