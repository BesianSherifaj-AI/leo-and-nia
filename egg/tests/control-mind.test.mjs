// Run the studio's original cases here too. Only the entry point and the
// browser boundaries change. In particular the panels are the real modules.
import assert from 'node:assert/strict'
import {test,afterEach} from 'node:test'
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {check} from '../web/screen-link.js?validator'

const noop=()=>{}
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
const html=read('../web/control.html')
const refused=[]
const report=console.error
afterEach(()=>{
  console.error=report
  assert.deepEqual(refused.splice(0),[],'Stage rejected Director traffic')
})

test('the open side panel leaves the step-in buttons free',()=>{
  const css=read('../web/gui-repair.css'),studio=read('../web/studio.css')
  assert.match(css,/body\.layout-side-normal:not\(:has\(#stage>\.stage-grips\)\):has\(#body:not\(\[hidden\]\)\) #side\{margin-block-end:calc\(var\(--tray\) \+ min\(112px,22dvh\) \+ 8px\)\}/)
  assert.match(css,/#crew\{max-height:min\(214px,22dvh\)\}/)
  assert.match(studio,/#stage #body:not\(\[hidden\]\)\{[^}]*max-height:40cqh;overflow:auto/)
  assert.match(css,/--tray:calc\(var\(--cmd\) \+ var\(--shelf\) \+ var\(--ask-space\)\)/)
  assert.match(css,/body #stage #dock\{[^}]*bottom:calc\(var\(--cmd\) \+ var\(--ask-space\)\)/)
  assert.match(css,/body\{--cmd:136px\}/)
})

function screen(page,stageOpen=true,answers,held=true){
  return {
    createLink(side,{known,on,peer}){
      assert.equal(side,'director')
      Object.assign(page,{on,peer})
      page.receive=(type,data={})=>{
        const from=type==='bye.newer'?'director':'stage'
        const incoming={v:1,from,id:'abcdefgh-1',type,data:structuredClone(data)}
        assert.equal(check(incoming,known),'','Invalid incoming '+type)
        on[type](incoming.data)
      }
      function record(type,data){
        // Keep a failure even if the caller catches a DataCloneError.
        const message={v:1,from:'director',id:'abcdefgh-1',type,data:undefined}
        try{message.data=structuredClone(data)}
        catch(error){refused.push({type,error});throw error}
        const verdict=check(message,known)
        page.wire.push({message,verdict})
        if(verdict!=='')refused.push({message,verdict})
      }
      return {
        ask(type,data){
          record(type,data)
          return Promise.resolve(answers?.[type]??(stageOpen?{ok:true,why:''}:{ok:false,why:'closed'}))
        },
        tell(type,data){record(type,data);return true},
        get open(){return stageOpen},
        close(){record('bye',{})}
      }
    },
    async holdWindow(){
      return {held,lost:new Promise(noop),release(){page.releases++}}
    },
    watched(raw,changed){
      let queued=false
      const value=new Proxy(raw,{set(target,key,value){
        target[key]=value
        if(key!=='corner'&&!queued){
          queued=true
          queueMicrotask(()=>{queued=false;changed()})
        }
        return true
      }})
      return {value,apply(next){Object.assign(raw,next)}}
    }
  }
}

// Node caches the dependencies of control-app.js even across query strings.
// Only these forwarding functions are exported by the GUI fixture hook.
const first=globalThis.directorPage={wire:[],releases:0}
first.link=screen(first)
globalThis.directorFixtures=fixtures=>{
  fixtures['phonepanel.js'].mountPhone=()=>({notice:noop,update:noop})
  for(const [file,key] of [['remote.js','remote'],['mic.js','microphone'],['phonepanel.js','phone'],['screen-link.js','link']]){
    first[key]=fixtures[file]
    fixtures[file]=Object.fromEntries(Object.keys(first[key]).map(name=>[
      name,(...args)=>globalThis.directorPage[key][name](...args)
    ]))
  }
  return fixtures
}
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{
  locks:{request:async(_name,_options,fn)=>fn({}),query:async()=>({held:[]})},
  clipboard:{writeText:async()=>{}},language:'en'
}})
Object.assign(globalThis,{dispatchEvent:()=>true,open:noop,close:noop,focus:noop,resizeTo:noop,moveTo:noop,
  screenX:0,screenY:0,outerWidth:1100,outerHeight:900,IntersectionObserver:class{observe(){}unobserve(){}disconnect(){}}})

const guiURL=new URL('./gui-mind.test.mjs?director',import.meta.url)
const hook=registerHooks({load(url,ctx,next){
  if(url!==guiURL.href)return next(url,ctx)
  let source=read('./gui-mind.test.mjs')
  function replace(from,to){
    assert.ok(source.includes(from),'Missing GUI fixture fragment '+from)
    source=source.replace(from,()=>to)
  }
  replace("'../web/index.html'","'../web/control.html'")
  replace("await import('../web/app.js')","await import('../web/control-app.js')")
  replace("$('stage').append($('command'));",'')
  replace("$('side').append($('tabs'),$('panel'));",'')
  replace('globalThis.guiFixtures={',`globalThis.guiFixtures=globalThis.directorFixtures({
  'screen-link.js':globalThis.directorPage.link,`)
  replace('}\nconst hook=registerHooks','})\nconst hook=registerHooks')
  source+=`
export {Element,room,sent,calls,$,tick,body,listeners,timers}
export const getCallbacks=()=>callbacks,getMic=()=>mic,getLive=()=>live
`
  return {format:'module',shortCircuit:true,source}
}})
let gui
try{gui=await import('./gui-mind.test.mjs?director')}finally{hook.deregister();console.error=report}
const {Element}=gui
const {catalog}=await import('../web/agenda.js')

// Dispatch synchronously, but return the result of an async form handler so
// the test can wait for e.g. the passive status check on an Ask.
const events=new WeakMap()
function listen(name,fn,options={}){
  const at=this??globalThis // the page may call it bare
  if(!events.has(at))events.set(at,[])
  events.get(at).push({name,fn,capture:options===true||!!options.capture,signal:options.signal})
}
function unlisten(name,fn){
  const at=this??globalThis
  events.set(at,(events.get(at)||[]).filter(l=>l.name!==name||l.fn!==fn))
}
function dispatch(target,type,extra={}){
  assert.ok(target,'Missing target for '+type)
  let stopped=false,immediate=false,result
  const event={type,target,defaultPrevented:false,
    preventDefault(){this.defaultPrevented=true},
    stopPropagation(){stopped=true},
    stopImmediatePropagation(){immediate=stopped=true}}
  Object.assign(event,extra)
  const path=[]
  for(let node=target;node;node=node.parentElement)path.push(node)
  if(path.at(-1)===document.documentElement)path.push(document,window)
  function visit(node,capture){
    event.currentTarget=node
    if(!capture&&node['on'+type]){
      const value=node['on'+type](event)
      if(node===target)result=value
    }
    for(const l of events.get(node)||[]){
      if(immediate)break
      if(l.name===type&&l.capture===capture&&!l.signal?.aborted)l.fn.call(node,event)
    }
  }
  for(const node of path.slice().reverse()){visit(node,true);if(stopped)return}
  for(const node of path){visit(node,false);if(stopped)break}
  if(type==='click'&&!event.defaultPrevented&&target.tagName==='BUTTON'&&
    (!target.type||target.type==='submit')&&target.closest('form'))return submit(target.closest('form'))
  return ['beforeunload','keydown'].includes(type)?event:result
}
function press(button){
  assert.ok(button,'Missing button')
  assert.ok(!button.disabled,'Disabled button '+button.textContent)
  button.focus()
  return dispatch(button,'click')
}
function type(field,words){field.focus();field.value=words;return dispatch(field,'input')}
function change(field){return dispatch(field,'change')}
function submit(form){assert.equal(form?.tagName,'FORM');return dispatch(form,'submit')}

class PageElement extends Element {
  addEventListener=listen
  removeEventListener=unlisten
  clientWidth=480
  select(){this.focus()}
  removeAttribute(k){
    super.removeAttribute(k)
    if(k==='data-gui')delete this.dataset.gui
  }
  // Stage groups its options under optgroup. HTML selects the first option
  // automatically when there is no previous selection.
  get options(){return this.querySelectorAll('option')}
  get value(){
    if(this.tagName!=='SELECT')return super.value
    return this.options.find(n=>n.value===this._value)?.value??this.options[0]?.value??''
  }
  set value(v){
    if(this.tagName==='SELECT')this._value=String(v)
    else super.value=v
  }
  click(){if(!this.disabled)return press(this)}
  requestSubmit(){return submit(this)}
  get isConnected(){return document.documentElement.contains(this)}
  attachShadow(){return this.shadowRoot=new PageElement('shadow-root')}
  get nextElementSibling(){
    const list=this.parentElement?.children
    return list?.[list.indexOf(this)+1]
  }
  replaceChildren(...nodes){
    for(const n of this.childNodes)n.parentElement=null
    super.replaceChildren(...nodes)
  }
  matches(q){
    if(q==='#panel button')return this.tagName==='BUTTON'&&!!this.closest('#panel')
    if(q==='button:last-child')return this.tagName==='BUTTON'&&!this.nextElementSibling
    if(q==='dialog[open]')return this.tagName==='DIALOG'&&this.open
    if(q==='.stage-console ol.rows li')return this.tagName==='LI'&&!!this.closest('.stage-console')&&!!this.closest('ol.rows')
    const pair=q.match(/^(\w+)\.(\w[\w-]*)$/)
    return pair?super.matches(pair[1])&&super.matches('.'+pair[2]):super.matches(q)
  }
  getContext(kind){
    assert.equal(kind,'2d')
    return this.context??={canvas:this,fillRect:noop,clearRect:noop,save:noop,restore:noop,
      drawImage:noop,fillText:noop,measureText:s=>({width:String(s).length*8}),
      beginPath:noop,closePath:noop,moveTo:noop,lineTo:noop,arc:noop,fill:noop,stroke:noop,
      rect:noop,roundRect:noop,strokeRect:noop,clip:noop,translate:noop,scale:noop,
      createLinearGradient:()=>({addColorStop:noop})}
  }
}

function makeDocument(){
  const el=tag=>new PageElement(tag)
  const root=el('html'),body=el('body'),$=id=>root.querySelector('#'+id)
  root.append(body)
  const doc={body,documentElement:root,activeElement:body,createElement:el,createElementNS:(_,tag)=>el(tag),
    createTextNode:data=>Object.assign(el('#text'),{data}),getElementById:$,
    querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),
    addEventListener:listen,removeEventListener:unlisten,createTreeWalker:()=>({nextNode:noop})}
  // Keep the real parent chain, attributes and static text of this simple page.
  let parent=body
  for(const token of html.split('<body>')[1].split('<script')[0].match(/<[^>]+>|[^<]+/g)){
    if(token.startsWith('</')){parent=parent.parentElement;continue}
    if(!token.startsWith('<')){
      if(token.trim())parent.append(doc.createTextNode(token))
      continue
    }
    const tag=token.match(/^<(\w+)/)[1],node=el(tag)
    for(const [,key,value=''] of token.matchAll(/\s([\w-]+)(?:="([^"]*)")?/g)){
      node.setAttribute(key,value)
      if(key==='class')node.className=value
      if(key==='hidden')node.hidden=true
      if(key==='type')node.type=value
      if(key==='maxlength')node.maxLength=Number(value)
    }
    parent.append(node)
    if(tag!=='input')parent=node
  }
  assert.equal(parent===body,true)
  return {document:doc,$,body}
}

function storage(data,writes){
  return {getItem:key=>data[key]??null,
    setItem(key,value){writes.push(key);data[key]=String(value)},
    removeItem(key){writes.push(key);delete data[key]}}
}
const tabs=new WeakMap()
let counter=0
async function openDirector({store={},stageOpen=true,minds={Leo:{residentId:"id1"},Nia:{residentId:"id2"}},phone,answers,beforeReady,late=false,capture,held=true}={}){
  const sent=[],calls=[],timers=new Map(),opened=[],written=[],session=tabs.get(store)||{},sessionWrites=[]
  tabs.set(store,session)
  const page=globalThis.directorPage={...makeDocument(),sent,calls,store,opened,written,session,sessionWrites,
    wire:[],releases:0,closes:0,recordings:[],timers}
  let tid=0
  page.advance=ms=>{
    for(const [id,t] of [...timers]){
      if(!timers.has(id))continue
      t.ms-=ms
      if(t.ms<=0){timers.delete(id);t.fn()}
    }
  }
  page.tick=async()=>{await new Promise(setImmediate);page.advance(250);await new Promise(setImmediate)}
  events.delete(globalThis)
  Object.assign(globalThis,{document:page.document,location:{hash:'#test-key',pathname:'/control.html',origin:'http://localhost'},
    localStorage:storage(store,written),sessionStorage:storage(session,sessionWrites),
    addEventListener:listen,removeEventListener:unlisten,
    setTimeout(fn,ms=0){timers.set(++tid,{fn,ms});return tid},clearTimeout:id=>timers.delete(id),
    open(url,name,features){opened.push({url,name,features});return null},
    close(){page.closes++;window.closed=true},closed:false})
  // Panel refreshers catch exceptions internally and report them here.
  console.error=error=>{throw error}
  const room=page.room={live:false,connection:1,role:'host',s:{},h:{},dispose:noop,
    send(...args){sent.push(args);return true},
    async api(path,data){
      calls.push([path,data])
      if(path==='status')return {provider:'local',ready:true,generation:1,isolated:true,label:'Fixture'}
      if(['try','chat','stage'].includes(path))return {}
      throw Error('Unexpected operation '+path)
    }}
  page.remote={between:noop,connect(key,callbacks){
    assert.equal(key,'test-key')
    page.callbacks=callbacks
    return room
  }}
  page.link=screen(page,stageOpen,answers,held)
  page.microphone={
    bindLiveMic(options){
      page.live=options
      return {connection:noop,destination:noop,sent:noop,pushToTalk:noop,set:noop,escape:noop}
    },
    createMic(options){
      if(capture)return capture(options)
      page.mic=options
      return {start:()=>page.recordings.push('start'),stop:explicit=>page.recordings.push(explicit?'send':'stop')}
    }
  }
  page.phone={studioPhone(_room,_key,before,options){
    page.phoneOptions=options
    before.before(document.createElement('button'))
    return {reviewDraft:()=>false,update:noop}
  },mountPhone:()=>({notice:noop,update:noop})}
  // Observe the actual list and opener, including panels without a tab or
  // catalog button. No changes to the application or panel implementations.
  const entry=new URL('../web/control-app.js?'+(++counter),import.meta.url)
  const expose=registerHooks({load(url,ctx,next){
    if(url!==entry.href)return next(url,ctx)
    const source=read(entry).replace('window.egg={room,app}','window.egg={room,app};globalThis.directorPage.entry={panels,show,talk}')
    return {format:'module',shortCircuit:true,source}
  }})
  try{await import(entry.href)}finally{expose.deregister()}
  if(!held)return page
  page.app=window.egg.app
  assert.equal(page.app.room===room,true,'page must use its own room')
  beforeReady?.(page)
  const names=Object.keys(minds)
  room.s={minds:structuredClone(minds),people:Object.fromEntries(names.map(name=>[name,{}])),
    sky:{hour:2},time:0,things:[],items:{},cast:{},events:[]}
  room.h={settings:{manner:'order'},chat:[],cast:{},session:'fixture',phone,
    minds:Object.fromEntries(names.map(n=>[n,{tasks:[],book:[],mood:{},...minds[n]}]))}
  const host=room.h
  if(late)room.h={}
  room.live=true
  page.callbacks.state('live')
  page.callbacks.ready(room)
  if(late){await page.tick();room.h=host;page.callbacks.change('host',host)}
  await page.tick()
  return page
}

test('a Director without the lease leaves the handoff for another window',async()=>{
  const handoff=JSON.stringify({v:1,draft:{text:'handoff'}}),store={'egg-control':handoff}
  const page=await openDirector({store,held:false})
  assert.equal(store['egg-control'],handoff)
  assert.deepEqual(page.written,[])
  assert.equal(page.callbacks,undefined)
  assert.equal(page.$('cover').className,'')
  assert.deepEqual(page.wire.map(({message})=>message.type),['bye'])
})

const saved=p=>JSON.parse(p.session['egg-control'])
const button=(root,label)=>{
  const b=root.querySelectorAll('button').find(n=>says(n,label))
  assert.ok(b,'Missing button '+label)
  return b
}
const field=(p,label)=>{
  const n=p.$('panel').querySelector('[aria-label="'+label+'"]')
  assert.ok(n,'Missing '+label+' in '+p.$('panel').dataset.id)
  return n
}
// These cases run in English only, so a button may be found by its words.
const says=(node,words)=>node?.textContent===words
const begins=(node,words)=>node.textContent.startsWith(words)
function choose(select,value){
  select.value=value
  assert.equal(select.value,value,'Missing option '+value)
  change(select)
}
function privacy(p,on){
  const box=p.$('private')
  assert.ok(!box.disabled)
  box.checked=on
  change(box)
}
function tab(p,id){
  press(p.$('tabs').querySelector('[value='+id+']'))
  assert.equal(p.$('panel').dataset.id,id)
}
function tool(p,id){
  tab(p,'more')
  const grid=p.$('panel').querySelector('.catalog')
  press(grid.querySelector('[value='+id+']'))
  assert.equal(p.$('panel').dataset.id,id)
}
function resident(p,name='Leo',section='Orders'){
  const pick=p.$('cards').querySelectorAll('.resident-pick').find(n=>says(n.querySelector('b'),name))
  press(pick)
  assert.equal(p.app.who,name)
  press(button(p.$('panel').querySelector('.section-list'),section))
}
async function message(p,words,to){
  choose(p.$('to'),to)
  type(p.$('say'),words)
  await submit(p.$('command'))
}
function sendField(p,label,words){
  const input=field(p,label)
  type(input,words)
  return submit(input.closest('form'))
}
function activity(p,kind,idea,partner=''){
  choose(field(p,'Activity'),kind)
  choose(field(p,'With'),partner)
  sendField(p,'Idea',idea)
}
function invent(p,name,idea){
  tool(p,'things')
  choose(field(p,'Inventor'),name)
  sendField(p,'Idea',idea)
}
// The fifth direct argument is undefined for a solo activity. Preserve all
// other arguments, especially the null task id in the middle of an add.
function orders(p){
  return JSON.parse(JSON.stringify(p.sent)).map(line=>{
    if(line[0]==='direct'&&line.length===5&&line.at(-1)===null)line.pop()
    return line
  })
}
const duo=Object.keys(catalog).find(k=>catalog[k].duo)

test('1. PRIVATE Director has no world canvas or renderer imports',()=>{
  assert.equal(html.match(/<title>(.*?)<\/title>/s)?.[1],'PRIVATE Director')
  assert.doesNotMatch(html,/<canvas\b[^>]*\bid\s*=\s*["']?world\b/i)
  const seen=new Set()
  function inspect(file){
    if(seen.has(file))return
    seen.add(file)
    const source=read('../web/'+file)
    for(const [,path] of source.matchAll(/\bimport\s*(?:\(\s*|[^'";]*?\bfrom\s*)?['"]([^'"]+)['"]/g)){
      const name=path.split(/[?#]/)[0].split('/').at(-1)
      assert.doesNotMatch(name,/^(scene|app|picture-entry|sound)\.js$/,file+' imports '+path)
      if(/^control-.*\.js$/.test(name))inspect(name)
    }
  }
  for(const file of ['control-app.js','control-talk.js','control-mind.js'])inspect(file)
})

test('2. First start addresses Leo publicly and warns that viewers may hear it',async()=>{
  const p=await openDirector()
  assert.equal(p.$('private').checked,false)
  assert.equal(p.$('to').value,'Leo')
  assert.equal(p.$('route-text').textContent,'Viewers may hear this.')
  assert.equal(p.$('route-mark').hidden,true)
  assert.doesNotMatch(p.$('route').textContent,/PRIVATE/)
  // Ignore hidden sections, not the visible header. The order marks are
  // hidden by control.css until the body has data-private.
  function visible(n){
    // The title names the whole window and always stands there; it says nothing about the next message.
    if(n.hidden||n.id==='brand'||n.matches('.order-mark')&&!p.body.dataset.private)return ''
    return n.nodeType===3?n.data:n.childNodes.map(visible).join(' ')
  }
  assert.doesNotMatch(visible(p.body),/PRIVATE/)
})

test('3. Public messages, tasks, activities, partners and inventions keep their wire format',async()=>{
  const p=await openDirector()
  await message(p,'hello Leo','Leo')
  await message(p,'hello all','everyone')
  resident(p)
  sendField(p,'New task','water the garden')
  activity(p,'draw','a bird')
  activity(p,'draw','a tree','Nia')
  invent(p,'Nia','a lamp')
  assert.doesNotMatch(JSON.stringify(p.sent),/secret/)
  assert.deepEqual(orders(p),[
    ['chat','Room','hello Leo','Leo','order'],['chat','Room','hello all','everyone','order'],
    ['task','Leo','add',null,'water the garden'],['direct','Leo','draw','a bird'],
    ['direct','Leo','draw','a tree',{with:'Nia'}],['direct','Nia','invent','a lamp']
  ])
})

test('4. Private messages split by resident and solo orders carry secret:true',async()=>{
  const p=await openDirector()
  privacy(p,true)
  assert.equal(p.$('route-mark').hidden,false)
  assert.equal(p.$('route-mark').textContent,'PRIVATE')
  await message(p,'hello Leo','Leo')
  await message(p,'hello all','everyone')
  resident(p)
  sendField(p,'New task','water the garden')
  activity(p,'draw','a bird')
  invent(p,'Nia','a lamp')
  assert.deepEqual(p.sent,[
    ['chat','Leo','hello Leo','Leo','order'],['chat','Leo','hello all','Leo','order'],['chat','Nia','hello all','Nia','order'],
    ['task','Leo','add',null,'water the garden',{secret:true}],
    ['direct','Leo','draw','a bird',{secret:true}],['direct','Nia','invent','a lamp',{secret:true}]
  ])
})

test('5. A private partner or duo order needs explicit permission to send openly',async()=>{
  const p=await openDirector(),dialog=p.$('join-box')
  resident(p)
  privacy(p,true)
  assert.ok(duo)
  const expected=[]
  for(const [kind,withName,words] of [['draw','Nia','a landscape'],[duo,'','take turns']]){
    activity(p,kind,words,withName)
    const idea=field(p,'Idea')
    assert.deepEqual(orders(p),expected)
    assert.equal(dialog.open,true)
    assert.match(dialog.textContent,/Two residents cannot share a private order/)
    press(button(dialog,'Cancel'))
    assert.equal(dialog.open,false)
    assert.equal(idea.value,words)
    assert.deepEqual(orders(p),expected)
    submit(idea.closest('form'))
    assert.equal(dialog.open,true)
    assert.deepEqual(orders(p),expected)
    press(button(dialog,'Send openly'))
    assert.equal(dialog.open,false)
    expected.push(['direct','Leo',kind,words,...(withName?[{with:withName}]:[])])
    assert.deepEqual(orders(p),expected)
    assert.equal(p.$('private').checked,true)
  }
})

test('6. Task controls, edits and saved-move chat pass through in either privacy state',async()=>{
  const p=await openDirector({minds:{Leo:{tasks:[{id:16,status:'waiting',text:'check the path'},
    {id:17,given:39,status:'waiting',text:'check the door'},{id:18,status:'waiting',text:'check the bench'}],
    book:[{text:'old note'}],movement:{mine:['spin']}},Nia:{}}})
  resident(p)
  for(const on of [false,true]){
    privacy(p,on)
    const start=p.sent.length
    press(button(p.$('panel').querySelector('.section-list'),'Orders'))
    const row=p.$('panel').querySelectorAll('li').find(q=>q.dataset.orderId==='17')
    for(const name of ['Do this now','Earlier','Later','Remove'])press(row.querySelector('[aria-label="'+name+'"]'))
    // panels.js has no task edit button. Exercise that command at the same
    // guarded room boundary, plus the actual panel's notebook edit and chat.
    p.room.send('task','Leo','edit',17,'new task')
    press(button(p.$('panel'),'Order to play'))
    press(button(p.$('panel').querySelector('.section-list'),'Memory'))
    const note=field(p,'Note 1'),words='edited '+on
    type(note,words);change(note)
    press(button(p.$('panel').querySelector('.section-list'),'Mind'))
    const persona=p.$('panel').querySelectorAll('textarea').find(n=>n.maxLength===400)
    type(persona,words);change(persona)
    assert.deepEqual(p.sent.slice(start),[
      ['task','Leo','now',17,39],['task','Leo','up',17],['task','Leo','down',17],['task','Leo','drop',17,39],
      ['task','Leo','edit',17,'new task'],['chat','Leo','Perform your saved move "spin".','Leo','order'],
      ['book','Leo','edit',0,words],['resident','edit','Leo',{persona:words}]
    ])
  }
})

test('Orders explains the queue boundary and shows the same blocked status as Now',async()=>{
  const blocked='blocked: The door is locked, trying another way',paused='paused: blocked: The door is locked'
  const order={id:17,status:'active',text:'check the door',blocked},Leo={label:blocked,tasks:[
    {id:16,status:'waiting',text:'hear the request',queue:'hearing'},order]}
  const p=await openDirector({minds:{Leo,Nia:{}}})
  resident(p)
  const cross=field(p,'Later')
  assert.ok(cross.disabled)
  assert.match(cross.title,/separate queues/)
  const row=()=>p.$('panel').querySelectorAll('li').find(q=>q.dataset.orderId===String(order.id))
  assert.ok(row().textContent.includes(blocked))
  assert.ok(!row().textContent.includes('doing it now'))
  const section=name=>press(button(p.$('panel').querySelector('.section-list'),name))
  section('Now')
  assert.ok(p.$('panel').textContent.includes(blocked))
  Object.assign(order,{status:'paused',blocked:paused});Leo.label=paused
  p.callbacks.change('host',{minds:{Leo,Nia:{}}})
  await p.tick()
  assert.ok(p.$('panel').textContent.includes(paused))
  section('Orders')
  assert.ok(row().textContent.includes(paused))
  assert.ok(!row().querySelector('[aria-label="Do this now"]').disabled)
  const back=row().querySelector('[aria-label="Earlier"]')
  assert.ok(back.disabled)
  assert.match(back.title,/separate queues/)
})

test('Orders shows a written source and a distinct color class for every source',async()=>{
  const kinds=['owner','stream','resident','ai','unknown'],names=['You','Mika','Nia','Model A',null]
  const p=await openDirector({minds:{Leo:{tasks:kinds.map((sourceKind,i)=>({
    id:i,status:'waiting',text:'Order '+i,sourceKind,sourceName:names[i]
  }))},Nia:{}}})
  resident(p)
  press(button(p.$('panel').querySelector('.section-list'),'Orders'))
  const labels=p.$('panel').querySelectorAll('.order-source')
  assert.deepEqual(Array.from(labels,q=>q.textContent),['Owner · You','Stream · Mika','Resident · Nia','AI · Model A','Unknown source'])
  assert.deepEqual(Array.from(labels,q=>q.className),kinds.map(k=>'order-source '+k))
})

test('7. A kept Ask draft survives reopening and both microphones until explicit Send',async()=>{
  const p=await openDirector()
  type(p.$('say'),'draft words')
  choose(p.$('to'),'Nia')
  privacy(p,true)
  press(button(p.$('manner'),'Ask'))
  assert.deepEqual(p.sent,[['setting','manner','ask']])
  p.room.h.settings.manner='ask'
  p.callbacks.change('host',{settings:p.room.h.settings})
  await p.tick()
  assert.equal(p.$('manner').lastChild.getAttribute('aria-pressed'),'true')
  const draft=saved(p).draft
  const next=await openDirector({store:p.store})
  const {$,mic,live,sent}=next
  next.room.h.settings.manner='ask'
  next.callbacks.change('host',{settings:next.room.h.settings})
  await next.tick()
  assert.equal($('say').value,'draft words')
  assert.equal($('to').value,'Nia')
  assert.equal($('private').checked,true)
  assert.equal($('kept').hidden,false)
  assert.match($('kept').textContent,/Kept draft/)
  assert.deepEqual(sent,[])
  mic.state('opening')
  mic.done('more')
  await next.tick()
  assert.deepEqual(sent,[])
  assert.equal($('say').value,'draft words more')
  await live.onDraft()
  await next.tick()
  assert.deepEqual(sent,[])
  await submit($('command'))
  assert.deepEqual(sent,[['chat','Nia','draft words more','Nia','ask']])
  assert.equal(saved(next).draft,null)
  assert.deepEqual(draft,{words:'draft words',to:'Nia',private:true,manner:'ask',owners:{Nia:'id2'}})
})

test('8. Private persists with no draft, speech and volumes migrate once, live mic starts off',async()=>{
  const prefs={speech:'de',master:.1,voice:.2,piano:.3,effects:.4,music:.5}
  const store={egg:JSON.stringify({...prefs,liveMic:true})}
  for(const on of [false,true,false]){
    const p=await openDirector({store})
    assert.equal(p.$('private').checked,on)
    assert.equal(p.app.prefs.liveMic,false)
    for(const [key,value] of Object.entries(prefs))assert.equal(p.app.prefs[key],value,key)
    privacy(p,!on)
    assert.equal(saved(p).draft,null)
    assert.ok(p.written.includes('egg-control'))
    assert.ok(!p.written.includes('egg'))
    store.egg=JSON.stringify({speech:'it',master:.9,voice:.9,piano:.9,effects:.9,music:.9,liveMic:true})
  }
})

for(const source of ['egg','egg-control','session'])test('Director layout needs a saved boolean from '+source,async()=>{
  for(const guiRepair of ['false',1,'true',true,false]){
    const store={},raw=JSON.stringify({v:1,prefs:{guiRepair},seen:{},texts:{}})
    if(source==='egg')store.egg=JSON.stringify({guiRepair})
    else if(source==='session')tabs.set(store,{'egg-control':raw})
    else store['egg-control']=raw
    const p=await openDirector({store}),on=guiRepair===true
    tab(p,'settings')
    const input=p.$('panel').querySelector('#layout-repair').querySelector('input')
    assert.equal(p.document.documentElement.dataset.gui==='2',on,JSON.stringify(guiRepair))
    assert.equal(input.checked,on)
    assert.equal(p.app.prefs.guiRepair,on)
    assert.equal(saved(p).prefs.guiRepair,on)
  }
})

test('Director remembers an explicit layout choice after migrating an invalid value',async()=>{
  const store={egg:JSON.stringify({guiRepair:'false'})}
  for(const on of [false,true,false]){
    const p=await openDirector({store})
    tab(p,'settings')
    const input=p.$('panel').querySelector('#layout-repair').querySelector('input')
    assert.equal(input.checked,on)
    assert.equal(p.document.documentElement.dataset.gui==='2',on)
    input.checked=!on
    change(input)
    assert.equal(saved(p).prefs.guiRepair,!on)
    assert.equal(p.document.documentElement.dataset.gui==='2',!on)
  }
})

test('9. Card actions name their resident and stop everyone targets everyone',async()=>{
  const p=await openDirector()
  const cards=p.$('cards').querySelectorAll('.resident-card')
  assert.equal(cards.length,2)
  for(const [i,name] of ['Leo','Nia'].entries()){
    const card=cards[i]
    assert.equal(card.querySelector('.resident-pick').querySelector('b').textContent,name)
    assert.deepEqual(card.querySelectorAll('button').filter(b=>!b.matches('.resident-pick')).map(b=>b.textContent),
      ['Stop '+name,'Set '+name+' free','Follow '+name,name+'’s eyes'])
  }
  press(button(cards[0],'Stop Leo'))
  press(button(cards[1],'Set Nia free'))
  press(button(p.$('head'),'Stop everyone'))
  assert.deepEqual(p.sent,[['stop','Leo'],['free','Nia'],['stop','everyone']])
})

// Enumerate the real panel catalog, then use the page's own navigation.
async function visitPanels(p,visit=noop){
  // Every panel has a page of its own under one of the categories.
  const tabs=p.$('tabs').querySelectorAll('button').map(b=>b.value).filter(Boolean)
  assert.deepEqual([...tabs].sort(),Object.keys(p.entry.panels.make).filter(id=>!['phone','materials'].includes(id)).sort())
  const {panels,show}=p.entry,unreachable=[]
  // Visit the resident last. Changing their name schedules a delayed select
  // which would otherwise change panels in the middle of the walk.
  const ids=new Set(['more',...panels.list.map(([id])=>id)])
  ids.delete('person')
  for(const id of [...ids,'person']){
    if(tabs.includes(id))tab(p,id)
    else{
      tab(p,'more')
      const panel=p.$('panel'),label=panels.list.find(item=>item[0]===id)[1]
      const target=panel.querySelector('[value='+id+']')||
        panel.querySelectorAll('button').find(b=>says(b,label))
      if(target)press(target)
      else{
        // Continue exercising the real panel even if navigation is missing.
        unreachable.push(id)
        show(id)
      }
    }
    await p.tick()
    const panel=p.$('panel')
    assert.equal(panel.dataset.id,id)
    assert.ok(panel.children.length>0,id+' panel is empty')
    if(id==='more')assert.equal(panel.querySelector('h2').textContent,'All tools')
    await visit(panel,id)
  }
  return unreachable
}

test('10. Closed Stage rejects camera and tool requests but every panel and room orders still work',async()=>{
  const p=await openDirector({stageOpen:false}),{app}=p
  for(const [kind,run] of [['follow',()=>app.follow('Leo')],['view',()=>app.look('Top')],
    ['arm',()=>app.arm({kind:'build'})],['goto',()=>app.goTo(3,4)]]){
    p.$('toast').classList.remove('on')
    const start=p.wire.length
    await run()
    await p.tick()
    assert.deepEqual(p.wire.slice(start).map(x=>x.message.type),[kind])
    assert.ok(p.$('toast').classList.contains('on'))
    assert.equal(p.$('toast').textContent,'The game screen is not open')
    assert.deepEqual(app.tool,{kind:'select'})
  }
  const unreachable=await visitPanels(p)
  await message(p,'walk outside','Leo')
  assert.deepEqual(p.sent.at(-1),['chat','Room','walk outside','Leo','order'])
  assert.deepEqual(unreachable,[],'Listed panels missing from both tabs and All tools')
})

test('Director landmark and body buttons send camera requests and keep blocked-shot feedback local',async()=>{
  const blocked={ok:true,why:'blocked'},p=await openDirector({answers:{landmark:blocked,'frame.body':blocked}}),panel=p.$('panel')
  tab(p,'world')
  press(button(panel,'Quarry'))
  await p.tick()
  assert.deepEqual(p.wire.at(-1).message.data,{x:20,z:-11,far:12})
  assert.equal(p.wire.at(-1).message.type,'landmark')
  assert.match(panel.textContent,/No clear angle found/)
  tab(p,'person')
  press(button(panel,'Body'))
  press(button(panel,'Frame body'))
  await p.tick()
  assert.equal(p.wire.at(-1).message.type,'frame.body')
  assert.deepEqual(p.wire.at(-1).message.data,{who:'Leo'})
  assert.match(panel.textContent,/No clear angle found/)
  press(button(panel,'Now'))
  assert.deepEqual(p.wire.at(-1).message.data,{who:null})
})

test('11. Typed text stays off the Stage link across panel edits, sends and tool changes',async()=>{
  const p=await openDirector(),word='QuartzFinch',{$,app}=p
  const plant=root=>{
    const fields=root.querySelectorAll('input,textarea').filter(n=>
      n.tagName==='TEXTAREA'||['text','search','email','url','tel','password'].includes(n.type||'text'))
    for(const input of fields){
      type(input,input.getAttribute('aria-label')==='Additional design fields'?JSON.stringify({name:word}):word)
      change(input)
    }
    return fields
  }
  for(const on of [false,true]){
    privacy(p,on)
    for(const who of ['Leo','everyone']){
      choose($('to'),who)
      assert.ok(plant($('command')).includes($('say')))
      await press($('send'))
    }
    p.mic.state('opening')
    p.mic.done(word)
    await p.tick()
    type(p.live.box,word)
    const before=p.sent.length
    await p.live.onDraft()
    await p.tick()
    assert.equal(p.sent.length,before)
    await submit($('command'))
    assert.ok(app.order(word))
  }
  assert.ok(p.sent.some(line=>line[0]==='chat'&&line[1]==='Room'&&line[2]===word))
  assert.ok(p.sent.some(line=>line[0]==='chat'&&line[1]==='Nia'&&line[2]===word))
  press($('join'))
  plant($('join-box'))
  submit($('join-box').querySelector('form'))
  resident(p)
  await visitPanels(p,async(panel,id)=>{
    if(id==='things')choose(field(p,'Inventor'),'Nia')
    if(id==='person')choose(field(p,'Activity'),'draw')
    const fields=plant(panel)
    for(const form of new Set(fields.map(n=>n.closest('form')).filter(Boolean)))await submit(form)
    const actions={
      stage:['Save pose','Add step','Save'],build:['Preview on desk','Print'],
      code:['Send action','Run','Build it','Save'],animals:['Add'],
      things:['New solid','Write file','Transfer','Apply operations']
    }
    for(const label of actions[id]||[])await press(button(panel,label))
    if(id==='person'){
      activity(p,'draw',word,'Nia')
      press(button($('join-box'),'Send openly'))
    }
  })
  for(const kind of ['task','direct','resident','book','program','workshop','blockKit','animals','stage','setting']){
    assert.ok(p.sent.some(line=>line[0]===kind&&JSON.stringify(line).includes(word)),'No planted '+kind+' sent')
  }
  assert.ok(p.sent.some(([k,n,a,w])=>k==='direct'&&n==='Nia'&&a==='invent'&&w===word))
  assert.ok(p.calls.some(([k,data])=>k==='try'&&data.text===word))
  // A successful rename makes this an actual resident identifier before
  // the deferred selection fires. It is still text typed by the player.
  assert.ok(p.sent.some(([k,op,n,v])=>k==='resident'&&op==='rename'&&n==='Leo'&&v===word))
  for(const map of [p.room.h.minds,p.room.s.minds,p.room.s.people]){
    map[word]=map.Leo
    delete map.Leo
  }
  p.callbacks.change('host',{minds:p.room.h.minds})
  p.advance(700)
  await p.tick()
  type($('say'),word)
  app.brush.shape='box'
  app.form.w=4
  app.arm({kind:'build'})
  resident(p,'Nia')
  await p.tick()
  app.arm({kind:'select'})
  await p.tick()
  const messages=p.wire.map(x=>x.message)
  for(const type of ['arm','disarm','brush','select'])assert.ok(messages.some(m=>m.type===type),type)
  assert.ok(messages.some(m=>m.type==='brush'&&m.data.brush.shape==='box'&&m.data.form.w===4))
  assert.ok(messages.some(m=>m.type==='select'&&m.data.who==='Nia'))
  const allowed='hello bye bye.newer brush view view.reset follow goto arm disarm picture tags volume clean select'.split(' ')
  assert.deepEqual(messages.filter(m=>!allowed.includes(m.type)),[])
  // The word is now the name of a resident whom viewers see. Only the plain mark of who is chosen may carry a name.
  const named=m=>m.type==='select'&&m.data.who===word
  assert.equal(messages.filter(named).length,1)
  assert.deepEqual(messages.filter(m=>!named(m)&&JSON.stringify(m).includes(word)),[],'Typed text sent to Stage')
})

function notes(p){
  press(p.$('messages'))
  const dialog=p.$('messages-box')
  assert.equal(dialog.open,true)
  const rows=dialog.querySelectorAll('p.note').map(n=>n.textContent.slice(n.querySelector('time').textContent.length).trim())
  press(button(dialog,'Close'))
  return rows
}

test('12. Kept messages are consumed once at startup and again at Stage hello',async()=>{
  const lines=(a,b)=>JSON.stringify([{at:10,kind:'note',text:a},{at:20,kind:'error',text:b}])
  const store={'egg-kept':lines('first','second')}
  const p=await openDirector({store})
  assert.equal(Object.hasOwn(store,'egg-kept'),false)
  assert.deepEqual(notes(p),['first','second'])
  store['egg-kept']=lines('third','fourth')
  p.receive('hello',{ask:true})
  assert.equal(Object.hasOwn(store,'egg-kept'),false)
  p.receive('hello',{ask:true})
  assert.deepEqual(notes(p),['first','second','third','fourth'])
})

test('13. Old screen and Stage open in their named windows with noopener and the room key',async()=>{
  const p=await openDirector({stageOpen:false})
  tab(p,'more')
  press(button(p.$('panel'),'Open the old screen'))
  // The document capture listener redirects an old-only control, suppressing
  // the control's normal click. Exercise that path in addition to the shortcut.
  p.room.s.stage={active:true,people:{Leo:{on:true},Nia:{on:true}}}
  p.entry.show('stage')
  const arm=p.$('panel').querySelectorAll('button').find(n=>begins(n,'Enable controls'))
  assert.ok(arm.querySelector('.old-only'))
  press(arm)
  press(p.$('open-stage'))
  assert.deepEqual(p.opened.map(({url,name})=>[url,name]),[
    ['/?screen=old#test-key','egg-old'],['/?screen=old#test-key','egg-old'],
    ['/screen.html#test-key','egg-stage']
  ])
  for(const {features} of p.opened)assert.ok(features.split(',').includes('noopener'))
})

test('14. A departing Stage releases controls once and a newer Director retires this one',async()=>{
  const p=await openDirector()
  p.peer(true,'hello')
  p.peer(false,'bye')
  p.peer(false,'bye')
  assert.deepEqual(p.sent,[['releaseControls']])
  type(p.$('say'),'save before leaving')
  assert.equal(saved(p).draft.words,'save before leaving')
  // A last edit that has not yet raised input needs a save during leave.
  p.$('say').value+=' now'
  const start=p.wire.length
  p.receive('bye.newer')
  await p.tick()
  assert.deepEqual(saved(p).draft,{words:'save before leaving now',to:'Leo',private:true,manner:'order',owners:{Leo:'id1'}})
  assert.equal(p.releases,1)
  assert.deepEqual(p.wire.slice(start).map(x=>x.message.type),['bye'])
  assert.equal(p.closes,1)
  assert.deepEqual(p.sent,[['releaseControls']])
})

function closesAfterDelay(p){
  assert.equal(p.closes,0)
  p.advance(1499)
  assert.equal(p.closes,0)
  p.advance(1)
  assert.equal(p.closes,1)
}
test('15. Save and close waits for closed, and removes the cover on error',async()=>{
  for(const answer of ['closed','error']){
    const p=await openDirector(),cover=p.$('cover')
    assert.ok(cover.classList.contains('off'))
    press(button(p.$('head'),'Save and close'))
    assert.deepEqual(p.sent,[['quit']])
    assert.ok(!cover.classList.contains('off'))
    p.advance(1600)
    assert.equal(p.closes,0)
    if(answer==='closed'){
      p.callbacks.closed()
      closesAfterDelay(p)
    }else{
      p.callbacks.error('could not save')
      assert.ok(cover.classList.contains('off'))
      p.advance(1500)
      assert.equal(p.closes,0)
    }
  }
})

test('16. The phone page closes 1500 ms after its room reports closed',async()=>{
  const p=await openDirector()
  const director=p.callbacks
  await import('../web/phonepage.js')
  assert.notEqual(p.callbacks,director)
  p.callbacks.closed()
  closesAfterDelay(p)
})

test('17. Thought, note and error appear locally without crossing the Stage link',async()=>{
  const thought='privateThought',note='privateNote',error='privateFailure'
  const p=await openDirector()
  resident(p,'Leo','Mind')
  p.room.h.minds.Leo.thought=thought
  p.callbacks.change('host',{minds:p.room.h.minds})
  p.callbacks.note(note)
  p.callbacks.error(error)
  await p.tick()
  const inner=p.$('panel').querySelectorAll('.group').find(g=>says(g.querySelector('h3'),'Inner life'))
  assert.ok(!inner.hidden&&inner.textContent.includes(thought))
  assert.deepEqual(notes(p),[note,error])
  resident(p,'Nia')
  await p.tick()
  assert.ok(p.wire.some(x=>x.message.type==='select'&&x.message.data.who==='Nia'))
  for(const secret of [thought,note,error])assert.ok(!JSON.stringify(p.wire).includes(secret),secret)
})

test('18. Restored persona waits for Use it, and changing program text retains it',async()=>{
  const persona='Carefully kept personality'
  const store={'egg-control':JSON.stringify({v:1,prefs:{who:'Leo'},seen:{},texts:{persona:{id1:persona}}})}
  const p=await openDirector({store})
  press(button(p.$('panel').querySelector('.section-list'),'Mind'))
  p.callbacks.change('host',{})
  await p.tick()
  const box=p.$('panel').querySelectorAll('textarea').find(n=>n.maxLength===400)
  assert.equal(box.value,persona)
  const row=box.nextElementSibling
  assert.ok(row?.matches('.kept-row'))
  assert.match(row.textContent,/Not taken over yet\./)
  assert.equal(p.$('panel').querySelectorAll('.kept-row').length,1)
  assert.deepEqual(p.sent,[])
  assert.equal(saved(p).texts.persona.id1,persona)
  press(button(row,'Use it'))
  await p.tick()
  assert.deepEqual(p.sent,[['resident','edit','Leo',{persona}]])
  assert.equal(saved(p).texts.persona?.id1,undefined)
  assert.ok(!p.$('panel').querySelector('.kept-row'))
  tool(p,'code')
  const code=p.$('panel').querySelector('textarea.code')
  const program='print("kept source")'
  type(code,program)
  assert.equal(saved(p).texts.program.leo,program)
  change(code)
  await p.tick()
  assert.equal(saved(p).texts.program.leo,program)
})

test('19. Early state, open and talk wait for the room to become ready',async()=>{
  const p=await openDirector({beforeReady(page){
    const {receive,app,$,recordings}=page
    receive('state',{view:'Top',who:null,following:null,tool:{kind:'select',name:null,who:null,what:null,back:null},
      focus:{x:2,y:1,z:3},far:12,inside:false,picture:{quality:'high'},sound:true,tags:true,hidden:false,
      volumes:{master:.4,voice:.6,piano:.5,effects:.8,music:.2},
      brush:{block:'red',data:0,face:'away',shape:'box',high:6},
      form:{shape:'box',w:2,h:1,d:1,turn:0,tilt:0,roll:0,color:'cream',mat:'plain'}})
    receive('open',{section:'messages',who:'Nia'})
    receive('talk',{on:true})
    receive('talk',{on:false})
    assert.ok(!$('messages-box').open)
    assert.equal(app.who,null)
    assert.equal(app.view,'Orbit')
    assert.deepEqual(recordings,[])
  }})
  assert.equal(p.app.who,'Nia')
  assert.equal(p.$('messages-box').open,true)
  assert.equal(p.app.view,'Top')
  assert.equal(p.app.brush.high,6)
  assert.deepEqual(p.recordings,['start','stop'])
})

test('20. The first start opens the page of the first resident, also when the minds arrive after the world',async()=>{
  for(const late of [false,true]){
    const p=await openDirector({late})
    assert.equal(p.app.who,'Leo')
    assert.ok(p.$('panel').querySelector('.section-list'),'still the list of residents, late '+late)
    assert.doesNotMatch(p.$('panel').querySelector('h2').textContent,/Residents/)
  }
})

test('21. The sound sliders say that they belong to the game screen',async()=>{
  const p=await openDirector()
  tab(p,'settings')
  await p.tick()
  const titles=p.$('panel').querySelectorAll('h3').map(n=>n.textContent)
  assert.ok(titles.includes('Sound on the game screen'))
  assert.ok(!titles.includes('Sound in this window'))
})

test('22. What viewers see or hear says so: the Egg screen, and words that a resident speaks',async()=>{
  const p=await openDirector()
  tool(p,'computers')
  assert.match(p.$('panel').textContent,/Viewers see this screen\./)
  resident(p)
  let found=null
  const list=p.$('panel').querySelector('.section-list')
  const open=[...list.querySelectorAll('button').map(b=>()=>press(b)),
    ...(list.querySelector('select')?.options||[]).filter(o=>o.value).map(o=>()=>choose(list.querySelector('select'),o.value))]
  for(const go of open){
    go()
    await p.tick()
    found=p.$('panel').querySelector('[aria-label="Words to say"]')
    if(found)break
  }
  assert.ok(found,'Words to say is on no page of a resident')
  assert.match(found.closest('form').textContent,/Viewers hear this\./)
})

test('23. A gadget of the world can be carried from the Director',async()=>{
  const p=await openDirector()
  p.room.s.things=[{id:'t7',name:'Lamp',by:'Leo'}]
  p.wire.length=0
  p.app.carry({kind:'thing',id:'t7'})
  await p.tick()
  const armed=p.wire.find(w=>w.message.type==='arm')
  assert.deepEqual(armed?.message.data.tool,{kind:'carry',name:null,who:null,what:{kind:'thing',id:'t7'},back:'select'})
  assert.equal(armed.verdict,'')
})

test('24. To anyone keeps Private on and blocks a private message',async()=>{
  const store={'egg-control':JSON.stringify({v:1,prefs:{private:true},draft:null,texts:{},seen:{}})}
  const p=await openDirector({store})
  choose(p.$('to'),'')
  assert.equal(p.$('private').checked,true)
  assert.notEqual(p.$('private').disabled,true)
  assert.equal(saved(p).prefs.private,true)
  assert.equal(p.$('route-mark').textContent,'PRIVATE')
  assert.equal(p.$('route-text').textContent,'Choose a resident for this private message.')
  assert.equal(p.$('say').getAttribute('placeholder'),'Choose a resident for this private message.')
  assert.equal(p.$('say').getAttribute('aria-label'),'Choose a resident for this private message.')
  type(p.$('say'),'held words')
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[])
  assert.equal(p.$('say').value,'held words')
  resident(p)
  sendField(p,'New task','task words')
  activity(p,'draw','activity words')
  invent(p,'Nia','invention words')
  assert.deepEqual(p.sent.slice(-3),[
    ['task','Leo','add',null,'task words',{secret:true}],
    ['direct','Leo','draw','activity words',{secret:true}],
    ['direct','Nia','invent','invention words',{secret:true}]
  ])
  choose(p.$('to'),'Nia')
  await submit(p.$('command'))
  assert.deepEqual(p.sent.at(-1),['chat','Nia','held words','Nia','order'])
  const again=await openDirector({store})
  assert.equal(again.$('private').checked,true)
})

test('25. Message everyone keeps the Private switch state',async()=>{
  const p=await openDirector()
  privacy(p,true)
  assert.equal(p.entry.talk.draft(null),true)
  assert.equal(p.$('private').checked,true)
  assert.equal(saved(p).prefs.private,true)
  type(p.$('say'),'everyone words')
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[['chat','Leo','everyone words','Leo','order'],['chat','Nia','everyone words','Nia','order']])
  privacy(p,false)
  assert.equal(p.entry.talk.draft(null),true)
  assert.equal(p.$('private').checked,false)
  assert.equal(saved(p).prefs.private,false)
  type(p.$('say'),'room words')
  await submit(p.$('command'))
  assert.deepEqual(p.sent.at(-1),['chat','Room','room words','everyone','order'])
  assert.equal(p.entry.talk.draft('Leo'),true)
  assert.equal(p.$('private').checked,true)
})

test('26. A chosen resident leaving does not change Private',async()=>{
  const p=await openDirector()
  privacy(p,true)
  choose(p.$('to'),'Nia')
  type(p.$('say'),'kept for Nia')
  delete p.room.s.minds.Nia
  delete p.room.h.minds.Nia
  p.entry.talk.recipients()
  assert.equal(p.$('private').checked,true)
  assert.notEqual(p.$('private').disabled,true)
  // Nobody is left: the choice falls back to nobody, his box does not.
  type(p.$('say'),'')
  p.room.s.minds={}
  p.entry.talk.recipients()
  assert.equal(p.$('to').value,'')
  assert.equal(p.$('private').checked,true)
  assert.equal(saved(p).prefs.private,true)
})

test('27. Stage steps block leaving until the room closes',async()=>{
  const p=await openDirector()
  const stage=p.document.createElement('div'),list=p.document.createElement('ol'),row=p.document.createElement('li')
  stage.className='stage-console';list.className='rows';stage.append(list);list.append(row);p.document.body.append(stage)
  assert.equal(dispatch(globalThis,'beforeunload').defaultPrevented,true)
  p.callbacks.error('save failed')
  assert.equal(dispatch(globalThis,'beforeunload').defaultPrevented,true)
  p.callbacks.closed()
  assert.equal(dispatch(globalThis,'beforeunload').defaultPrevented,false)
})

test('28. Director gives the phone viewer note',async()=>{
  const p=await openDirector()
  assert.equal(String(p.phoneOptions.note),'Viewers hear what residents say on a call.')
  const {mountPhone,studioPhone}=await import('../web/phonepanel.js?viewer-note-test')
  const withNote=p.document.createElement('div');p.document.body.append(withNote)
  mountPhone(withNote,{send:noop,note:'Viewers hear what residents say on a call.'})
  assert.match(withNote.shadowRoot.textContent,/Viewers hear what residents say on a call\./)
  const withoutNote=p.document.createElement('div');p.document.body.append(withoutNote)
  mountPhone(withoutNote,{send:noop})
  assert.doesNotMatch(withoutNote.shadowRoot.textContent,/Viewers hear what residents say on a call\./)
  const anchor=p.document.createElement('span');p.document.body.append(anchor)
  const open=globalThis.open
  let popoutUrl,features
  globalThis.open=(url,name,flags)=>{popoutUrl=url;features=flags;return {}}
  try{
    const before=p.document.body.querySelectorAll('dialog').length
    studioPhone(p.room,'test-key',anchor,{note:'Viewers hear what residents say on a call.'})
    let dialog=p.document.body.querySelectorAll('dialog')[before]
    const pop=dialog.querySelector('div').shadowRoot.querySelectorAll('button').find(n=>n.getAttribute('aria-label')==='Open phone in its own window')
    assert.ok(pop,'Missing popout '+dialog.querySelector('div').shadowRoot.textContent)
    press(pop)
    assert.match(features,/noopener/)
    assert.equal(popoutUrl,'/phone.html?viewers=1#test-key')
    const anchor2=p.document.createElement('span');p.document.body.append(anchor2)
    const prior=p.document.body.querySelectorAll('dialog').length
    studioPhone(p.room,'test-key',anchor2)
    dialog=p.document.body.querySelectorAll('dialog')[prior]
    const pop2=dialog.querySelector('div').shadowRoot.querySelectorAll('button').find(n=>n.getAttribute('aria-label')==='Open phone in its own window')
    assert.ok(pop2,'Missing popout '+dialog.querySelector('div').shadowRoot.textContent)
    press(pop2)
    assert.match(features,/noopener/)
    assert.equal(popoutUrl,'/phone.html#test-key')
  }finally{globalThis.open=open}
})

test('29. Writing and computer activities show one viewer note',async()=>{
  const p=await openDirector()
  resident(p)
  const select=field(p,'Activity'),form=select.closest('form')
  choose(select,'write')
  assert.equal(form.querySelectorAll('.viewer-note').length,1)
  assert.equal(form.querySelector('.viewer-note').textContent,'Viewers can read what they write.')
  choose(select,'computer')
  assert.equal(form.querySelectorAll('.viewer-note').length,1)
  choose(select,'draw')
  assert.equal(form.querySelectorAll('.viewer-note').length,0)
})

test('30. Enter on a kept draft moves focus to Send without sending',async()=>{
  const p=await openDirector({store:{'egg-control':JSON.stringify({v:1,prefs:{},draft:{words:'kept words',to:'Nia',private:true,manner:'order'},texts:{},seen:{}})}})
  const enter=dispatch(p.$('say'),'keydown',{key:'Enter'})
  assert.equal(enter.defaultPrevented,true)
  assert.equal(p.document.activeElement,p.$('send'))
  assert.deepEqual(p.sent,[])
})

const choosePrivate='Choose a resident for this private message.'
function removeNia(p){
  delete p.room.s.minds.Nia
  delete p.room.h.minds.Nia
  p.entry.talk.recipients()
}
test('private drafts and late speech lose their recipient when Nia leaves',async()=>{
  for(const voice of [false,true]){
    const p=await openDirector()
    privacy(p,true)
    choose(p.$('to'),'Nia')
    if(voice){p.mic.state('opening');p.mic.state('writing')}
    else type(p.$('say'),'for Nia')
    removeNia(p)
    if(voice)p.mic.done('for Nia')
    await submit(p.$('command'))
    assert.deepEqual(p.sent,[])
    assert.equal(p.$('to').value,'')
    assert.equal(p.$('route-text').textContent,choosePrivate)
    assert.equal(saved(p).draft.to,'')
    assert.equal(saved(p).draft.words,'for Nia')
    const q=await openDirector({store:p.store})
    await submit(q.$('command'))
    assert.deepEqual(q.sent,[])
  }
})

test('Director phone keeps the draft until a new recipient is chosen',async()=>{
  const p=await openDirector()
  const {mountPhone}=await import('../web/phonepanel.js?director')
  const root=document.createElement('div'),sent=[]
  document.body.append(root)
  const phone=mountPhone(root,{send:r=>sent.push(r),note:p.phoneOptions.note,visible:()=>false})
  const update=names=>phone.update({phone:{names,messages:[]}})
  update(['Leo','Nia'])
  const box=root.shadowRoot.querySelector('textarea')
  type(box,'for Leo')
  update(['Nia'])
  update(['Nia'])
  await submit(box.closest('form'))
  assert.deepEqual(sent,[])
  assert.equal(box.value,'for Leo')
  assert.equal(root.shadowRoot.querySelector('.status').textContent,choosePrivate)
  press(root.shadowRoot.querySelector('.person'))
  await submit(box.closest('form'))
  assert.deepEqual(sent,[{action:'send',to:['Nia'],text:'for Leo',voice:false}])
})

test('microphone holds speech and typed words under the strictest privacy seen',async()=>{
  for(const [start,during,end,typed] of [
    [false,true,false,'private text'],[true,false,false,'public draft'],
    [false,false,true,''],[true,true,true,'typed later'],[false,false,false,'new words']
  ]){
    const p=await openDirector()
    privacy(p,start)
    p.mic.state('opening')
    p.mic.state('on')
    if(start!==during)privacy(p,during)
    if(typed)type(p.$('say'),typed)
    p.mic.state('writing')
    if(end!==during)privacy(p,end)
    p.mic.done('speech')
    p.mic.state('off')
    await p.tick()
    assert.deepEqual(p.sent,[])
    const secret=start||during||end
    assert.equal(p.$('private').checked,secret)
    assert.equal(saved(p).draft.private,true,'saved copies always reopen privately')
    assert.equal(p.$('say').value,[typed,'speech'].filter(Boolean).join(' '))
    assert.match(p.$('toast').textContent,/review/i)
    await submit(p.$('command'))
    assert.equal(p.sent[0][1],secret?'Leo':'Room')
  }
})

test('an unchanged recording still sends speech alone and holds existing text',async()=>{
  const p=await openDirector()
  p.mic.state('opening')
  p.mic.done('speech',{},true)
  assert.deepEqual(p.sent,[['chat','Room','speech','Leo','order',0]])
  privacy(p,true)
  type(p.$('say'),'typed before')
  p.mic.state('opening')
  p.mic.done('more')
  assert.equal(p.sent.length,1)
  assert.equal(p.$('say').value,'typed before more')
  privacy(p,false)
  await submit(p.$('command'))
  assert.equal(p.sent.at(-1)[1],'Leo')
})

test('Private and draft survive a failed second write and inconsistent older saves',async()=>{
  const p=await openDirector()
  type(p.$('say'),'for one')
  const write=sessionStorage.setItem
  let writes=0
  sessionStorage.setItem=(k,v)=>{
    if(++writes>1)throw Error('storage unavailable')
    write(k,v)
  }
  privacy(p,true)
  assert.equal(saved(p).prefs.private,true)
  assert.equal(saved(p).draft.private,true)
  for(const [pref,draft] of [[true,true],[false,true],[true,false]]){
    const data=saved(p)
    data.prefs.private=pref
    data.draft.private=draft
    const q=await openDirector({store:{'egg-control':JSON.stringify(data)},late:true})
    assert.equal(q.$('private').checked,true)
    await submit(q.$('command'))
    assert.deepEqual(q.sent,[['chat','Leo','for one','Leo','order']])
  }
})

test('Message everyone retries only missing private deliveries, even after reload',async()=>{
  for(const reload of [false,true]){
    const p=await openDirector()
    const send=p.room.send
    let failed=false
    p.room.send=(...args)=>{
      if(args[1]==='Nia'&&!failed){failed=true;return false}
      return send(...args)
    }
    privacy(p,true)
    choose(p.$('to'),'everyone')
    type(p.$('say'),'group')
    await submit(p.$('command'))
    assert.equal(p.$('say').value,'group')
    const q=reload?await openDirector({store:p.store}):p
    await submit(q.$('command'))
    assert.deepEqual(reload?[...p.sent,...q.sent]:q.sent,[['chat','Leo','group','Leo','order'],['chat','Nia','group','Nia','order']])
    assert.equal(q.$('say').value,'')
    type(q.$('say'),'group')
    await submit(q.$('command'))
    assert.deepEqual(q.sent.slice(-2),[['chat','Leo','group','Leo','order'],['chat','Nia','group','Nia','order']])
  }
})

test('a missing group recipient blocks a private retry',async()=>{
  const p=await openDirector()
  const send=p.room.send
  p.room.send=(...args)=>args[1]!=='Nia'&&send(...args)
  privacy(p,true)
  choose(p.$('to'),'everyone')
  type(p.$('say'),'group')
  await submit(p.$('command'))
  removeNia(p)
  await submit(p.$('command'))
  assert.equal(p.$('to').value,'')
  assert.equal(p.$('say').value,'group')
  assert.equal(p.$('route-text').textContent,choosePrivate)
  assert.deepEqual(p.sent,[['chat','Leo','group','Leo','order']])
})

test('Private tooltip explains separate delivery to everyone',async()=>{
  const p=await openDirector()
  privacy(p,true)
  choose(p.$('to'),'everyone')
  const title=p.$('secret').getAttribute('title')
  assert.equal(title,'Each recipient hears this alone. Hidden from the stream.')
  assert.equal(JSON.parse(read('../web/lang/en.json'))[title],title)
})

test('Director and phone request echo cancellation, exclude simultaneous recording and keep late transcripts separate',async t=>{
  const {createMic}=await import('../web/mic.js?capture')
  const {mountPhone}=await import('../web/phonepanel.js?capture')
  const asked=[],released=[],sent=[],requests=[],finish={},speakers=[]
  const api=source=>async method=>{
    requests.push([source,method])
    if(method==='listen')return new Promise(resolve=>{finish[source]=text=>resolve({text})})
  }
  for(const [object,key] of [[navigator,'mediaDevices'],[globalThis,'MediaRecorder'],[globalThis,'AudioContext'],[globalThis,'Audio']]){
    const old=Object.getOwnPropertyDescriptor(object,key)
    t.after(()=>{if(old)Object.defineProperty(object,key,old);else delete object[key]})
  }
  navigator.mediaDevices={async getUserMedia({audio}){
    const index=asked.push(audio)
    return {getTracks:()=>[{stop:()=>released.push(index)}]}
  }}
  globalThis.AudioContext=class{constructor(){speakers.push('open')}}
  globalThis.Audio=class{async play(){speakers.push('play')}}
  globalThis.MediaRecorder=class{
    start(){this.state='recording';this.onstart()}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['sample'])});this.onstop()}
  }
  const p=await openDirector({capture:createMic})
  assert.equal(p.calls.some(([path])=>path.startsWith('listen')),false)
  p.room.api=api('director')
  privacy(p,true)
  choose(p.$('to'),'Nia')
  const root=document.createElement('div')
  document.body.append(root)
  const phone=mountPhone(root,{api:api('phone'),send:r=>sent.push(r),note:p.phoneOptions.note,visible:()=>false})
  phone.update({phone:{names:['Leo','Nia'],messages:[]}})
  const record=root.shadowRoot.querySelector('[aria-label="Voice note"]')
  await p.tick()
  assert.deepEqual([asked,requests,speakers],[[],[],[]])
  const wire=p.wire.length,out=p.sent.length
  p.receive('talk',{on:true})
  await record.onclick()
  p.receive('talk',{on:true})
  await p.tick()
  assert.equal(root.shadowRoot.querySelector('.status').textContent,'Another window is listening now.')
  assert.equal(asked.length,1)
  p.receive('talk',{on:false})
  await record.onclick()
  record.onclick()
  assert.deepEqual(released,[1,2])
  assert.deepEqual(requests,[['director','listening'],['director','listen'],['phone','listening'],['phone','listen']])
  p.receive('talk',{on:true}) // still transcribing the first clip
  p.receive('talk',{on:false})
  finish.phone('phone-only')
  finish.director('director-only')
  await p.tick()
  p.advance(61000)
  assert.equal(p.$('say').value,'director-only')
  assert.equal(root.shadowRoot.querySelector('textarea').value,'phone-only')
  assert.equal(p.$('mic').dataset.state,'off')
  assert.deepEqual([p.wire.slice(wire),p.sent.slice(out),sent,speakers],[[],[],[],[]])
  assert.deepEqual(asked,Array(2).fill({echoCancellation:true,noiseSuppression:true,channelCount:1}))
})

test('Director phone holds a late voice note when its recipient leaves',async()=>{
  const p=await openDirector(),sent=[]
  const hook=registerHooks({resolve(specifier,ctx,next){
    if(specifier==='./mic.js'&&ctx.parentURL.endsWith('phonepanel.js?late-voice'))
      return {shortCircuit:true,url:'data:text/javascript,export const createMic=options=>globalThis.directorPage.phoneMic=options'}
    return next(specifier,ctx)
  }})
  try{
    const {mountPhone}=await import('../web/phonepanel.js?late-voice')
    const root=document.createElement('div')
    document.body.append(root)
    const phone=mountPhone(root,{api:noop,send:r=>sent.push(r),note:p.phoneOptions.note,visible:()=>false})
    const update=names=>phone.update({phone:{names,messages:[]}})
    update(['Leo','Nia'])
    p.phoneMic.state('opening')
    p.phoneMic.state('writing')
    update(['Nia'])
    p.phoneMic.done('for Leo')
    p.phoneMic.state('off')
    const box=root.shadowRoot.querySelector('textarea')
    await submit(box.closest('form'))
    assert.deepEqual(sent,[])
    assert.equal(box.value,'for Leo')
    assert.equal(root.shadowRoot.querySelector('.status').textContent,choosePrivate)
  }finally{hook.deregister()}
})

test('a private send checks departures before the next screen refresh',async()=>{
  const p=await openDirector()
  privacy(p,true)
  choose(p.$('to'),'Nia')
  type(p.$('say'),'for Nia')
  delete p.room.s.minds.Nia
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[])
  assert.equal(p.$('to').value,'')
  assert.equal(p.$('route-text').textContent,choosePrivate)
  assert.equal(saved(p).draft.to,'')
})

test('opening a private draft during recording protects the transcript',async()=>{
  const p=await openDirector()
  p.mic.state('opening')
  p.entry.talk.draft('Leo')
  privacy(p,false)
  p.mic.done('only Leo')
  assert.deepEqual(p.sent,[])
  assert.equal(p.$('private').checked,true)
  assert.equal(saved(p).draft.private,true)
})

test('a partial microphone send explains the retry and keeps only missing recipients',async()=>{
  const p=await openDirector()
  privacy(p,true)
  choose(p.$('to'),'everyone')
  const send=p.room.send
  p.room.send=(...args)=>{
    if(args[1]==='Nia')throw Error('disconnected')
    return send(...args)
  }
  p.mic.state('opening')
  p.mic.done('group',{},true)
  assert.match(p.$('toast').textContent,/retry/)
  assert.equal(p.$('say').value,'group')
  p.room.send=send
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[['chat','Leo','group','Leo','order',0],['chat','Nia','group','Nia','order']])
})

test('Director and phone page explicitly select the D and P feeds',async()=>{
  const p=await openDirector()
  assert.equal(p.callbacks.feed,'D')
  await import('../web/phonepage.js?feed')
  assert.equal(p.callbacks.feed,'P')
})
test('private group freezes on first input even if someone joins before Send',async()=>{
  const p=await openDirector()
  privacy(p,true);choose(p.$('to'),'everyone');type(p.$('say'),'group')
  p.room.s.minds.Mar={residentId:'third'};p.entry.talk.recipients()
  type(p.$('say'),'group continued')
  await submit(p.$('command'))
  assert.deepEqual(p.sent.map(a=>a[1]),['Leo','Nia'])
})
test('Quick Stop reaches everyone and leaves only Nia pending',async()=>{
  const p=await openDirector()
  privacy(p,true);choose(p.$('to'),'everyone');type(p.$('say'),'group')
  const send=p.room.send
  p.room.send=(...a)=>a[1]!=='Nia'&&send(...a)
  await submit(p.$('command'));p.room.send=send
  p.app.order('Stop')
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[['chat','Leo','group','Leo','order'],['stop','everyone'],['chat','Nia','group','Nia','order']])
})
test('Stop everyone holds a private recording while the Director waits for the worker',async()=>{
  const p=await openDirector()
  privacy(p,true)
  p.room.h.stops={Leo:3,Nia:8}
  p.mic.state('opening')
  p.mic.state('writing')
  press(button(p.$('head'),'Stop everyone'))
  p.mic.done('Check the gate',{},true)
  await p.tick()
  assert.deepEqual(p.sent,[['stop','everyone']])
  assert.equal(p.$('say').value,'Check the gate')
  assert.equal(saved(p).draft.private,true)
  assert.ok(!JSON.stringify(p.wire).includes('Check the gate'))
})
test('neither a departed public recipient nor a reused private name can receive a restored draft',async()=>{
  for(const secret of [false,true]){
    const p=await openDirector({minds:{Leo:{residentId:'first'},Nia:{residentId:'second'}}})
    privacy(p,secret);choose(p.$('to'),'Nia');type(p.$('say'),'jump')
    const q=await openDirector({store:p.store,minds:secret?{Nia:{residentId:'new'}}:{Leo:{residentId:'first'}}})
    await submit(q.$('command'))
    assert.deepEqual(q.sent,[])
    assert.equal(q.$('say').value,'jump')
    assert.equal(q.$('to').value,'')
  }
})
test('storage failure cannot restore a public send or leave plaintext in shared storage',async()=>{
  const p=await openDirector()
  type(p.$('say'),'private after typing')
  localStorage.setItem=sessionStorage.setItem=()=>{throw Error('no space')}
  privacy(p,true)
  assert.match(p.$('toast').textContent,/Save failed/)
  const q=await openDirector({store:p.store})
  assert.equal(q.$('private').checked,true)
  assert.equal(q.$('say').value,'private after typing')
  await submit(q.$('command'))
  assert.ok(!q.sent.some(a=>a[1]==='Room'))
  assert.ok(!JSON.stringify(p.store).includes('private after typing'))
})
test('sixty seconds ends a recording without sending',async()=>{
  const p=await openDirector()
  const {createMic}=await import('../web/mic.js?real-record')
  navigator.mediaDevices={getUserMedia:async()=>({getTracks:()=>[]})}
  globalThis.MediaRecorder=class{start(){this.state='recording';this.onstart()}stop(){this.ondataavailable({data:new Blob(['sound'])});this.state='inactive';this.onstop()}}
  privacy(p,true)
  const mic=createMic({...p.mic,api:async kind=>kind==='listen'?{text:'sixty seconds'}:{}})
  await mic.start();p.advance(60000);await p.tick()
  assert.deepEqual(p.sent,[]);assert.equal(p.$('say').value,'sixty seconds')
})
for(const mode of ['plain','hidden','failed','call'])test('phone protects '+mode+' draft',async()=>{
  const p=await openDirector(),sent=[],root=document.createElement('div')
  document.body.append(root)
  const {mountPhone}=await import('../web/phonepanel.js?ordinary')
  const phone=mountPhone(root,{send:r=>mode==='failed'?false:sent.push(r),visible:()=>false})
  const update=(names,who)=>phone.update({phone:{names,messages:[],call:who?{live:['You',who],ringing:[],lines:[]}:null}})
  update(['Leo','Nia'])
  const box=root.shadowRoot.querySelector('textarea')
  type(box,'for Leo')
  if(mode==='hidden'){
    press(root.shadowRoot.querySelectorAll('.person')[1]);update(['Nia']);update(['Nia','Leo']);press(root.shadowRoot.querySelectorAll('.person')[1])
  }else if(mode==='call'){
    update(['Leo','Nia'],'Leo');type(box,'only Leo');update(['Leo','Nia'],'Nia')
  }else if(mode==='plain')update(['Nia'])
  await submit(box.closest('form'))
  assert.deepEqual(sent,[])
  if(mode==='failed'||mode==='plain')assert.equal(box.value,'for Leo')
  if(mode==='failed')assert.ok(root.shadowRoot.querySelector('.status').textContent)
})
test('a refused voice note plays with the next click, once',async()=>{
  const p=await openDirector(),root=document.createElement('div'),tried=[]
  document.body.append(root)
  const {mountPhone}=await import('../web/phonepanel.js?refused-note')
  const old=globalThis.Audio;let allowed=false
  globalThis.Audio=class{constructor(url){this.url=url}pause(){}async play(){tried.push(this.url);if(!allowed)throw Error('NotAllowedError')}}
  try{
    const phone=mountPhone(root,{send:noop,visible:()=>false})
    const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()}
    const status=()=>root.shadowRoot.querySelector('.status').textContent
    const click=async()=>{dispatch(document.body,'click');await settle()}
    phone.update({phoneClip:'note-1'});await settle()
    assert.equal(tried.length,1);assert.ok(status())
    phone.update({phoneClip:'note-1'});await settle()
    assert.equal(tried.length,1)
    allowed=true
    await click()
    assert.equal(tried.length,2);assert.equal(tried[1],tried[0]);assert.equal(status(),'')
    await click()
    assert.equal(tried.length,2)
    allowed=false
    phone.update({phoneClip:'note-2'});await settle()
    assert.equal(tried.length,3)
    phone.stop();allowed=true
    await click()
    assert.equal(tried.length,3)
  }finally{globalThis.Audio=old}
})
test('worker rejection keeps public and private words for review',async()=>{
  for(const secret of [true,false]){
    const p=await openDirector()
    p.room.deliver=async()=>false
    privacy(p,secret);type(p.$('say'),'keep me')
    await submit(p.$('command'))
    assert.equal(p.$('say').value,'keep me')
    assert.match(p.$('toast').textContent,/not sent/i)
  }
})

test('a recording without an explicit click stays in the box',async()=>{
  const p=await openDirector()
  privacy(p,true)
  p.mic.state('opening');p.mic.state('writing');p.mic.done('hold')
  assert.deepEqual(p.sent,[])
  assert.equal(p.$('say').value,'hold')
})
test('a reused name cannot receive a draft after an intervening input event',async()=>{
  const p=await openDirector()
  privacy(p,true);type(p.$('say'),'first')
  p.room.s.minds.Leo={residentId:'new'}
  type(p.$('say'),'first more')
  await submit(p.$('command'))
  assert.deepEqual(p.sent,[])
})

test('a rejected Director task keeps its text',async()=>{
  const p=await openDirector()
  resident(p)
  privacy(p,true)
  p.room.deliver=async()=>false
  sendField(p,'New task','keep this order')
  await p.tick()
  assert.equal(field(p,'New task').value,'keep this order')
})
test('three rapid Director orders leave before the first receipt and duplicate clicks stay local',async()=>{
  const p=await openDirector(),calls=[]
  p.room.deliverWithId=(id,...args)=>new Promise(resolve=>calls.push({id,args,resolve}))
  const send=(name,text)=>{
    choose(p.$('to'),name);type(p.$('say'),text)
    return submit(p.$('command'))
  }
  const first=send('Nia','Say the word saffron aloud.')
  const second=send('Leo','Walk to the bench.')
  const third=send('Leo','Say the word pepper aloud.')
  await submit(p.$('command'))
  assert.deepEqual(calls.map(c=>c.args),[
    ['chat','Room','Say the word saffron aloud.','Nia','order'],
    ['chat','Room','Walk to the bench.','Leo','order'],
    ['chat','Room','Say the word pepper aloud.','Leo','order']
  ])
  assert.equal(new Set(calls.map(c=>c.id)).size,3)
  calls[1].resolve(true);await second
  await submit(p.$('command'))
  assert.equal(calls.length,3)
  assert.equal(p.$('say').value,'Say the word pepper aloud.')
  calls[2].resolve(true);await third
  assert.equal(p.$('say').value,'')
  type(p.$('say'),'new unsent draft')
  calls[0].resolve(true);await first
  assert.equal(p.$('say').value,'new unsent draft')
})

test('late group failure cannot replace a newer private draft or its retry receipt',async()=>{
  const p=await openDirector(),calls=[]
  p.room.deliverWithId=(id,...args)=>new Promise(resolve=>calls.push({id,args,resolve}))
  privacy(p,true);choose(p.$('to'),'everyone');type(p.$('say'),'group')
  const group=submit(p.$('command'))
  choose(p.$('to'),'Leo');type(p.$('say'),'private follow-up')
  const direct=submit(p.$('command'))
  assert.equal(calls.length,3)
  calls[0].resolve(true);calls[1].resolve(false);await group
  assert.equal(p.$('say').value,'private follow-up')
  assert.equal(p.$('private').checked,true)
  assert.equal(p.$('to').value,'Leo')
  calls[2].resolve(false);await direct
  const retry=submit(p.$('command'))
  assert.equal(calls[3].id,calls[2].id)
  assert.deepEqual(calls.slice(2).map(c=>c.args),Array(2).fill(['chat','Leo','private follow-up','Leo','order']))
  calls[3].resolve(true);await retry
  assert.equal(p.$('say').value,'')
})

test('new private group text restores the frozen audience after partial delivery and a reload',async()=>{
  for(const reused of [false,true]){
    const p=await openDirector(),calls=[]
    const deliver=async(id,kind,n,words)=>{calls.push([n,words,id]);return n==='Leo'}
    p.room.deliverWithId=deliver
    privacy(p,true);choose(p.$('to'),'everyone');type(p.$('say'),'first')
    await submit(p.$('command'))
    const q=await openDirector({store:p.store})
    q.room.deliverWithId=deliver
    q.room.s.minds.Mar={residentId:'third'};q.entry.talk.recipients()
    type(q.$('say'),' first ')
    await submit(q.$('command'))
    assert.deepEqual(calls[2],calls[1])
    if(reused)q.room.s.minds.Leo={residentId:'different'}
    type(q.$('say'),'replacement')
    await submit(q.$('command'))
    if(reused){
      assert.equal(calls.length,3)
      assert.equal(q.$('to').value,'')
      assert.equal(q.$('say').value,'replacement')
    }else{
      assert.deepEqual(calls.slice(3).map(c=>c.slice(0,2)),[['Leo','replacement'],['Nia','replacement']])
      assert.equal(new Set(calls.map(c=>c[2])).size,4)
    }
  }
})

test('public to private starts separate delivery and rejected switch back keeps the active receipt',async()=>{
  const p=await openDirector(),calls=[]
  p.room.deliverWithId=(id,...args)=>new Promise(resolve=>calls.push({id,args,resolve}))
  choose(p.$('to'),'Leo');type(p.$('say'),'same')
  const first=submit(p.$('command'))
  privacy(p,true)
  const second=submit(p.$('command'))
  assert.deepEqual(calls.map(c=>c.args[1]),['Room','Leo'])
  assert.notEqual(calls[0].id,calls[1].id)
  privacy(p,false)
  assert.equal(p.$('private').checked,true)
  calls[0].resolve(true);await first
  assert.equal(p.$('say').value,'same')
  await submit(p.$('command'))
  assert.equal(calls.length,2)
  calls[1].resolve(true);await second
  assert.equal(p.$('say').value,'')
  assert.equal(saved(p).draft,null)
})


test('retry uses the same receipt ID for the uncertain copy after reload',async()=>{
  const p=await openDirector(),ids=[]
  const miss=async(id,kind,n)=>{if(n==='Nia')ids.push(id);return n==='Leo'}
  p.room.deliverWithId=miss
  privacy(p,true);choose(p.$('to'),'everyone');type(p.$('say'),'check')
  await submit(p.$('command'))
  const q=await openDirector({store:p.store})
  q.room.deliverWithId=miss
  await submit(q.$('command'))
  assert.equal(ids.length,2);assert.ok(ids[0]);assert.equal(ids[0],ids[1])
})

test('dictated changes are retained without a send',async()=>{
  const p=await openDirector()
  privacy(p,true)
  p.live.box.value='unsubmitted'
  p.live.onDraft()
  assert.deepEqual(p.sent,[])
  assert.equal(saved(p).draft.words,'unsubmitted')
})

test('phone submission keeps the selected identity and retry receipt until confirmed',async()=>{
  await openDirector()
  const root=document.createElement('div'),attempts=[]
  document.body.append(root)
  const {mountPhone,sendPhone}=await import('../web/phonepanel.js?receipts')
  const room={deliverWithId:async(...args)=>{attempts.push(args);return attempts.length>1},send:()=>false}
  const phone=mountPhone(root,{send:r=>sendPhone(room,r),visible:()=>false})
  phone.update({phone:{names:['Leo'],owners:{Leo:'first'},messages:[]}})
  const box=root.shadowRoot.querySelector('textarea')
  type(box,'only for Leo')
  await submit(box.closest('form'))
  assert.equal(box.value,'only for Leo')
  await submit(box.closest('form'))
  assert.equal(attempts.length,2)
  assert.ok(attempts[0][0])
  assert.equal(attempts[0][0],attempts[1][0])
  assert.deepEqual(attempts[0][2].owners,{Leo:'first'})
  assert.equal(box.value,'')
})

test('Director opens Graphics from Settings and sends picture choices through the Stage link',async()=>{
  const p=await openDirector()
  tab(p,'settings')
  press(button(p.$('panel'),'Graphics settings'))
  assert.equal(p.$('panel').dataset.id,'graphics')
  press(button(p.$('panel'),'×3'))
  await p.tick()
  assert.deepEqual(p.wire.findLast(w=>w.message.type==='picture')?.message.data,{key:'detail',value:3})
  tab(p,'settings')
})

test('Notebook focus reveals the complete note without sending an edit',async()=>{
  const words='A long notebook entry '.repeat(10),p=await openDirector({minds:{Leo:{book:[{text:words}]},Nia:{}}})
  resident(p)
  press(button(p.$('panel').querySelector('.section-list'),'Memory'))
  const input=field(p,'Note 1'),read=input.parentNode.querySelector('.notebook-read'),before=p.sent.length
  assert.equal(read.hidden,true)
  input.onfocus()
  assert.equal(read.hidden,false);assert.equal(read.textContent,words);assert.equal(p.sent.length,before)
})

test('World directing group exposes camera controls for each resident',async()=>{
  const p=await openDirector()
  press(button(p.$('tabs'),'World'))
  const panel=p.$('panel'),group=panel.querySelector('[data-directing]')
  assert.ok(group)
  const camera=panel.querySelector('h3[data-en-label="Camera on the game screen"]').parentElement
  for(const name of ['Leo','Nia']){assert.ok(button(group,name+'’s eyes'));assert.ok(button(group,'Follow '+name))}
  const start=p.wire.length
  for(const name of ['Leo','Nia']){press(button(group,name+'’s eyes'));press(button(group,'Follow '+name))}
  for(const name of ['Orbit','Director','Overhead','Telescope','Reset'])press(button(camera,name))
  assert.deepEqual(p.wire.slice(start).map(x=>[x.message.type,x.message.data]),[
    ['view',{name:'Leo'}],['follow',{who:'Leo'}],['view',{name:'Nia'}],['follow',{who:'Nia'}],
    ['view',{name:'Orbit'}],['view',{name:'Live'}],['view',{name:'Top'}],['view',{name:'Scope'}],['view.reset',{}]
  ])
})

test('Mind distinguishes old thoughts and private model status',async()=>{
  const p=await openDirector()
  resident(p,'Leo','Mind')
  Object.assign(p.room.h.minds.Leo,{thought:'An old thought',thoughtAt:Date.now()-3000,modelState:'waiting'})
  p.callbacks.change('host',{minds:p.room.h.minds})
  await p.tick()
  const inner=p.$('panel').querySelectorAll('.group').find(g=>says(g.querySelector('h3'),'Inner life'))
  assert.match(inner.textContent,/updated \d+ seconds ago/)
  assert.match(inner.textContent,/waiting for a turn/i)
  p.room.h.minds.Leo.modelState='thinking'
  p.callbacks.change('host',{minds:p.room.h.minds})
  await p.tick()
  assert.match(inner.textContent,/thinking now/i)
  assert.ok(!JSON.stringify(p.wire).includes('An old thought'))
})

test('Mind uses singular and plural thought and perception ages',async()=>{
  const p=await openDirector()
  resident(p,'Leo','Mind')
  const m=p.room.h.minds.Leo,at=Date.now()
  Object.assign(m,{thought:'Checking the time',thoughtAt:at-1100,modelState:'idle',perception:{kind:'heard',text:'a bell',at:at-2100}})
  p.callbacks.change('host',{minds:p.room.h.minds})
  await p.tick()
  const inner=p.$('panel').querySelectorAll('.group').find(g=>says(g.querySelector('h3'),'Inner life'))
  assert.match(inner.textContent,/Last thought \(updated 1 second ago\): Checking the time/)
  assert.match(inner.textContent,/heard 2 seconds ago: a bell/)
})

test('Mind shows private perception and defined next action',async()=>{
  const p=await openDirector()
  resident(p,'Nia','Mind')
  Object.assign(p.room.h.minds.Nia,{perception:{kind:'saw',text:'a private blue cup',at:Date.now()-12000},action:{now:'walking',next:'look at desk'}})
  p.callbacks.change('host',{minds:p.room.h.minds})
  await p.tick()
  const inner=p.$('panel').querySelectorAll('.group').find(g=>says(g.querySelector('h3'),'Inner life'))
  assert.ok(Array.from(inner.querySelectorAll('p'),line=>line.textContent).includes('Now: walking \u00b7 Next: look at desk'))
  assert.match(inner.textContent,/saw \d+ seconds ago: a private blue cup/i)
  assert.ok(!JSON.stringify(p.wire).includes('a private blue cup'))
})

test('World directing buttons follow additions, removals and renames while World is open',async()=>{
  const p=await openDirector()
  press(button(p.$('tabs'),'World'))
  const group=p.$('panel').querySelector('[data-directing]')
  const roster=async names=>{
    p.callbacks.change('world',p.room.s)
    await p.tick()
    const labels=root=>root.querySelectorAll('button').map(b=>b.textContent)
    const expected=names.flatMap(name=>[name+'’s eyes','Follow '+name])
    assert.ok(expected.every(label=>labels(p.$('cards')).includes(label)))
    assert.deepEqual(labels(group),expected)
    assert.equal(p.$('panel').querySelector('[data-directing]'),group)
  }
  for(const field of [p.room.s.minds,p.room.h.minds,p.room.s.people])field.Sam={...field.Leo,residentId:'id3'}
  await roster(['Leo','Nia','Sam'])
  for(const field of [p.room.s.minds,p.room.h.minds,p.room.s.people]){
    field.Ada=field.Nia
    delete field.Nia
    delete field.Leo
  }
  await roster(['Sam','Ada'])
  const start=p.wire.length
  press(button(group,'Follow Ada'));press(button(group,'Sam’s eyes'))
  assert.deepEqual(p.wire.slice(start).map(x=>[x.message.type,x.message.data]),[['follow',{who:'Ada'}],['view',{name:'Sam'}]])
})

test('World keeps the existing Director camera controls in one group',async()=>{
  const p=await openDirector()
  press(button(p.$('tabs'),'World'))
  const labels=p.$('panel').querySelectorAll('button').map(b=>b.textContent)
  for(const label of ['Orbit','Director','Overhead','Telescope','Reset'])assert.equal(labels.filter(value=>value===label).length,1,label)
  assert.ok(!labels.includes('Live'))
})

test('the PRIVATE Director clock uses the sun even at 16:44',async()=>{
  const p=await openDirector()
  p.room.s.sky={hour:16+44.25/60,sun:{alt:-4}}
  p.callbacks.change('world',p.room.s)
  await p.tick()
  assert.match(p.$('clock').textContent,/Night.*16:44/)
})

test('Categories open their last page and show only their own pages',async()=>{
  const p=await openDirector(),heads=()=>p.$('tabs').querySelectorAll('.nav-category')
  const shown=()=>p.$('tabs').querySelectorAll('.nav-pages').filter(list=>!list.hidden).length
  const head=label=>heads().find(b=>says(b,label))
  press(head('World'));assert.equal(p.$('panel').dataset.id,'world');assert.equal(shown(),1)
  tab(p,'vehicles')
  press(head('Mind'));assert.equal(p.$('panel').dataset.id,'mind');assert.equal(shown(),0)
  press(head('World'));assert.equal(p.$('panel').dataset.id,'vehicles')
  assert.equal(p.$('tabs').querySelectorAll('button').filter(b=>b.getAttribute('aria-current')==='page').length,1)
  for(let n=1;n<=heads().length;n++){
    dispatch(document.body,'keydown',{key:String(n),code:'Digit'+n,altKey:true})
    assert.ok(heads()[n-1].getAttribute('data-open')!==null,'Alt+'+n)
  }
})

test('Subpages keep every section of a panel and show each on exactly one page',async()=>{
  const {topics}=await import('../web/subpages.js')
  const p=await openDirector()
  for(const id of Object.keys(topics)){
    p.entry.show(id)
    const panel=p.$('panel'),nav=panel.querySelector('.subpages')
    assert.ok(nav,id+' has no subpages')
    const sections=panel.children.filter(n=>n.matches('.group')),seen=new Map(sections.map(n=>[n,0]))
    const labels=nav.querySelectorAll('button').map(b=>b.textContent)
    assert.deepEqual(labels.filter(label=>!topics[id].some(([name])=>name===label)),[],id+' has a section without a topic')
    for(const pick of nav.querySelectorAll('button')){
      press(pick)
      const open=sections.filter(n=>n.getAttribute('data-off')===null)
      assert.ok(open.length,id+' has an empty page')
      for(const n of open)seen.set(n,seen.get(n)+1)
    }
    assert.ok([...seen.values()].every(n=>n===1),id+' loses or repeats a section')
  }
})

test('The search finds a control, opens its panel and subpage, and the page stays chosen',async()=>{
  const p=await openDirector(),find=p.$('find')
  tab(p,'chat')
  for(const [words,panel,page,label] of [['spotlight','stage',null,'Spotlight'],['rain','world','Time and weather','Rain'],
    ['start over','settings','Save','Start over'],['notebook','person',null,'Notebook'],['latitude','world','Time and weather','Latitude']]){
    type(find,words)
    const row=p.$('found').querySelectorAll('button').find(b=>says(b.querySelector('b'),label))
    assert.ok(row,words)
    press(row)
    assert.equal(p.$('panel').dataset.id,panel,words)
    const hit=p.$('panel').querySelector('.control-hit')
    assert.ok(hit,'nothing marked for '+words)
    for(let n=hit;n;n=n.parentElement)assert.ok(!n.hidden&&n.getAttribute('data-off')===null,words+' is out of sight')
    if(page)assert.equal(p.$('panel').querySelector('.subpages').querySelectorAll('button').find(b=>b.getAttribute('aria-pressed')==='true').textContent,page)
    assert.equal(p.$('found').hidden,true)
  }
  assert.deepEqual(p.sent,[],'searching must not operate anything')
  tab(p,'chat');tab(p,'world')
  assert.equal(p.$('panel').querySelector('.subpages').querySelectorAll('button').find(b=>b.getAttribute('aria-pressed')==='true').textContent,'Time and weather')
})
