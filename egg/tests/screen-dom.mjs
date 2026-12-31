// A small document in memory and one whole Stage page in it: the real screen-app.js, gate, link, remote.js,
// vehicle keys and language code. Only the 3D picture, the sound and the network line are stand-ins.
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'

const web=new URL('../web/',import.meta.url)
export const read=name=>readFileSync(new URL(name,web),'utf8')
const real={immediate:setImmediate,now:Date.now}
export const flush=async(n=4)=>{for(let i=0;i<n;i++)await new Promise(done=>real.immediate(done))}

class Node{
  constructor(tag,data=''){Object.assign(this,{tagName:tag.toUpperCase(),nodeType:tag==='#text'?3:1,data,childNodes:[],parentNode:null,attrs:{},listeners:{}});this.style={setProperty(k,v){this[k]=String(v)}}}
  get className(){return this.attrs.class||''} set className(v){this.attrs.class=String(v)}
  get id(){return this.attrs.id||''} set id(v){this.attrs.id=v}
  get title(){return this.attrs.title||''} set title(v){this.attrs.title=String(v)}
  get value(){return this.live??this.attrs.value??''} set value(v){this.live=String(v)}
  get hidden(){return 'hidden' in this.attrs} set hidden(v){if(v)this.attrs.hidden='';else delete this.attrs.hidden}
  get dataset(){const a=this.attrs,key=k=>'data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());return new Proxy({},{get:(_,k)=>a[key(k)],set:(_,k,v)=>{a[key(k)]=String(v);return true},has:(_,k)=>key(k) in a,deleteProperty:(_,k)=>delete a[key(k)]})}
  get classList(){const n=this,all=()=>n.className.split(/\s+/).filter(Boolean),put=a=>{n.className=[...new Set(a)].join(' ')};return {contains:c=>all().includes(c),add:(...c)=>put([...all(),...c]),remove:(...c)=>put(all().filter(x=>!c.includes(x))),toggle(c,on=!all().includes(c)){on?put([...all(),c]):put(all().filter(x=>x!==c));return on}}}
  get children(){return this.childNodes.filter(n=>n.nodeType===1)}
  get firstChild(){return this.childNodes[0]||null} get lastChild(){return this.childNodes.at(-1)||null}
  get firstElementChild(){return this.children[0]||null} get lastElementChild(){return this.children.at(-1)||null}
  get parentElement(){return this.parentNode} get isConnected(){for(let n=this;n;n=n.parentNode)if(n.tagName==='HTML')return true;return false}
  get textContent(){return this.nodeType===3?this.data:this.childNodes.map(n=>n.textContent).join('')}
  set textContent(v){if(this.nodeType===3)this.data=String(v);else this.replaceChildren(String(v))}
  get nodeValue(){return this.data} set nodeValue(v){this.data=String(v)}
  setAttribute(k,v){this.attrs[k]=String(v)} getAttribute(k){return this.attrs[k]??null} hasAttribute(k){return k in this.attrs} removeAttribute(k){delete this.attrs[k]}
  append(...ns){for(let n of ns){if(typeof n!=='object')n=new Node('#text',String(n));n.remove();n.parentNode=this;this.childNodes.push(n)}}
  replaceChildren(...ns){for(const n of this.childNodes)n.parentNode=null;this.childNodes=[];this.append(...ns)}
  remove(){if(this.parentNode)this.parentNode.childNodes=this.parentNode.childNodes.filter(n=>n!==this);this.parentNode=null}
  all(){return this.children.flatMap(n=>[n,...n.all()])}
  matches(list){return list.split(',').some(q=>{const m=q.trim().match(/^([a-z]*)((?:[#.][\w-]+|\[[^\]]+\])*)$/i);if(!m)throw Error('selector '+q);return (!m[1]||this.tagName===m[1].toUpperCase())&&(m[2].match(/[#.][\w-]+|\[[^\]]+\]/g)||[]).every(p=>{if(p[0]==='#')return this.id===p.slice(1);if(p[0]==='.')return this.classList.contains(p.slice(1));const [,k,v]=p.match(/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/);return k in this.attrs&&(v===undefined||this.attrs[k]===v)})})}
  querySelectorAll(q){return this.all().filter(n=>n.matches(q))} querySelector(q){return this.querySelectorAll(q)[0]||null}
  closest(q){for(let n=this;n;n=n.parentNode)if(n.nodeType===1&&n.matches(q))return n;return null}
  contains(n){for(;n;n=n.parentNode)if(n===this)return true;return false}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f)} removeEventListener(k,f){this.listeners[k]=(this.listeners[k]||[]).filter(x=>x!==f)}
  click(){this.onclick?.({type:'click',target:this,preventDefault(){}})}
  focus(){globalThis.document.activeElement=this} blur(){}
  get offsetWidth(){return 200} get offsetHeight(){return 100}
  getBoundingClientRect(){return {left:0,top:0,right:1200,bottom:800,width:1200,height:800}}
}
export function makeDocument(html){
  const root=new Node('html'),listeners={};let here=root
  for(const [,close,tag,attrs,words] of html.replace(/<!doctype[^>]*>|<\/?html[^>]*>/gi,'').matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>([^<]*)/gi)){
    if(close){here=here.closest(tag)?.parentNode||root;if(words.trim())here.append(words);continue}
    const n=new Node(tag);for(const [,k,v] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g))n.attrs[k]=v??''
    here.append(n);if(words.trim())n.append(words);if(!['meta','link','input','img','br','hr'].includes(tag.toLowerCase()))here=n
  }
  let titled=0;const title=root.querySelector('title')
  const document={documentElement:root,body:root.querySelector('body'),head:root.querySelector('head'),activeElement:null,pointerLockElement:null,hidden:false,focused:true,listeners,
    get title(){return title.textContent},set title(v){titled++;title.textContent=v},get titleWrites(){return titled},
    createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:v=>new Node('#text',String(v)),
    getElementById:id=>root.all().find(n=>n.id===id)||null,querySelector:q=>root.querySelector(q),querySelectorAll:q=>root.querySelectorAll(q),
    createTreeWalker(from){const list=[],walk=n=>{list.push(n);n.childNodes.forEach(walk)};walk(from);let i=0;return {get currentNode(){return list[i]},nextNode(){return list[++i]||null}}},
    addEventListener(k,f){(listeners[k]??=[]).push(f)},removeEventListener(k,f){listeners[k]=(listeners[k]||[]).filter(x=>x!==f)},
    hasFocus(){return document.focused},exitPointerLock(){if(document.pointerLockElement){document.pointerLockElement=null;for(const f of listeners.pointerlockchange||[])f({})}}}
  return document
}
// Everything a viewer can read: words, titles and names for screen readers of nodes that are not hidden.
export function visible(document){
  const out=[],clean=document.getElementById('stage')?.classList.contains('clean'),gone=['top','eyes','cards','bottom','hint','near','card','menu','cross']
  const walk=n=>{
    if(n.nodeType===3){out.push(n.data);return}
    if(n.hidden||['SCRIPT','STYLE'].includes(n.tagName)||clean&&gone.includes(n.id))return
    for(const k of ['title','aria-label','placeholder','alt'])if(n.attrs[k])out.push(n.attrs[k])
    n.childNodes.forEach(walk)
  }
  walk(document.documentElement);return out.join('\n')
}

export const stubs={'./scene.js':'export const createSceneAsync=(...a)=>globalThis.rig.build(...a)','./picture-entry.js':'export const people={}','./sound.js':'export const createSound=(...a)=>globalThis.rig.makeSound(...a)','./curtain.js':'export const curtain=async b=>{await b}'}
let pages=0
export async function openPage(t,{state,host={},stored={},session={},hash='#KEY123',lockTaken=false,connected=true,app='screen-app.js',html='screen.html',building}={}){
  const url=new URL(app+'?page='+(++pages),web).href,old=new Map(),events={},timers=new Map()
  let clock=1e6,ids=0,frame=null,socket=null,loseStage
  const log={calls:[],sent:[],channel:[],opened:[],assigned:[],console:[],sound:[],scene:[],fetched:[],connectTroubles:[],status:200,drawn:[],forbidden:[],closed:0,built:0,trouble:''}
  const document=makeDocument(read(html)),store=v=>{const m=new Map(Object.entries(v));return {getItem:k=>m.get(k)??null,setItem:(k,x)=>m.set(k,String(x)),removeItem:k=>m.delete(k),map:m}}
  const canvas=document.getElementById('world');canvas.requestPointerLock=async()=>{document.pointerLockElement=canvas;for(const f of document.listeners.pointerlockchange||[])f({})}
  const forbid=name=>()=>{log.forbidden.push(name);throw Error(name)}
  Node.prototype.showModal=forbid('showModal');Node.prototype.getContext=()=>({measureText:v=>({width:v.length*8}),fillText:v=>log.drawn.push(String(v)),fillRect(){},clearRect(){},strokeText(){},beginPath(){},fill(){},stroke(){},save(){},restore(){}})
  const lines=new Set(),taken=new Set(lockTaken?['egg-stage']:[]),resizeObservers=new Set()
  class Line{constructor(){lines.add(this)}postMessage(m){m=structuredClone(m);log.channel.push(m);for(const l of lines)if(l!==this)queueMicrotask(()=>l.onmessage?.({data:structuredClone(m)}))}close(){lines.delete(this)}}
  const locks={query:async()=>({held:[...taken].map(name=>({name}))}),request(name,options,run){
    if(taken.has(name))return Promise.resolve(run(null))
    taken.add(name)
    const held=Promise.resolve(run({name})),result=name==='egg-stage'?Promise.race([held,new Promise((_,lose)=>{loseStage=lose})]):held
    return result.finally(()=>taken.delete(name))
  }}
  const later=every=>(f,ms=0)=>{timers.set(++ids,{f,at:clock+ms,every:every?Math.max(1,ms):0});return ids}
  const scene={focus:{x:1,y:0,z:2},far:9,heading:0,following:null,viewportSize:{width:1200,height:800},picture:{loading:false,gl:{domElement:{clientWidth:1200,clientHeight:800,width:1200,height:800}},resize(){}},ready:Promise.resolve()}
  for(const name of ['setQuality','hear','select','resetCamera','lookAt','adjustCamera','glide','setShot','sketch','mark','dispose'])scene[name]=(...a)=>{log.scene.push([name,...a])}
  scene.stepCamera=on=>{scene.stepRequested=on;log.scene.push(['stepCamera',on])}
  scene.render=(...a)=>{scene.stepThirdPerson=!!(a[1]==='Walk'&&a[3]&&scene.stepRequested&&!scene.stepBlocked);log.scene.push(['render',...a])}
  Object.assign(scene,{track(n){scene.following=n},project:()=>({x:.5,y:.5}),aim:null,pick:()=>scene.aim,ground:()=>({kind:'ground',point:{x:3,y:0,z:4},next:[6,0,8]}),viewer(){},setBuffer(){}})
  const page={document,log,scene,canvas,events}
  const rig={build:async(_canvas,picked,_a,_b,options)=>{log.built++;page.sceneOptions=options;page.pick=(hit,which=0,shift=false)=>picked(hit,{button:which,x:300,y:300,shift});options.hover({clientX:300,clientY:300});if(building)await building;return scene},
    makeSound:()=>({start:()=>log.sound.push(['start']),set:(k,v)=>log.sound.push(['set',k,v]),update(){},mouth(){}})}
  const say=kind=>(...a)=>log.console.push(kind+' '+a.map(String).join(' '))
  const globals={rig,document,window:globalThis,egg:undefined,innerWidth:1200,innerHeight:800,localStorage:store(stored),sessionStorage:store(session),
    location:{hash,pathname:'/'+html,search:'',assign:a=>log.assigned.push(a),replace:a=>log.assigned.push(a),reload:()=>log.assigned.push('reload')},history:{replaceState(){globalThis.location.hash=''}},
    navigator:{locks,languages:['en'],language:'en',getGamepads:()=>[],mediaDevices:{getUserMedia:forbid('getUserMedia')}},performance:{now:()=>clock},
    BroadcastChannel:Line,ResizeObserver:class{constructor(run){this.run=run;this.nodes=new Set();resizeObservers.add(this)}observe(node){this.nodes.add(node)}disconnect(){resizeObservers.delete(this)}},NodeFilter:{SHOW_TEXT:4,SHOW_ELEMENT:1,SHOW_ALL:-1},
    requestAnimationFrame:f=>{frame=f;return 1},cancelAnimationFrame(){frame=null},setTimeout:later(false),setInterval:later(true),clearTimeout:id=>timers.delete(id),clearInterval:id=>timers.delete(id),
    addEventListener:(k,f)=>(events[k]??=[]).push(f),removeEventListener:(k,f)=>{events[k]=(events[k]||[]).filter(x=>x!==f)},
    open:(...a)=>{log.opened.push(a);return null},close:()=>{log.closed++},alert:forbid('alert'),confirm:forbid('confirm'),prompt:forbid('prompt'),
    fetch:async(path,options)=>{log.fetched.push(String(path));if(String(path).includes('/lang/'))return {ok:true,json:async()=>JSON.parse(read('lang/'+String(path).split('/lang/')[1]))};const answer={url:'ws://rig',role:'host',trouble:log.trouble};log.connectTroubles.push(answer.trouble);return {ok:log.status===200,status:log.status,json:async()=>answer}},
    WebSocket:class{constructor(){this.readyState=1;socket=this}send(v){if(v[0]==='[')log.sent.push(JSON.parse(v))}close(){}},
    console:{log:say('log'),warn:say('warn'),error:say('error'),info:say('info'),debug:say('debug')}}
  for(const [k,v] of Object.entries(globals)){old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v})}
  Date.now=()=>clock
  const hooks=registerHooks({resolve:(spec,context,next)=>context.parentURL===url&&stubs[spec]?{url:'data:text/javascript,'+encodeURIComponent(stubs[spec]),shortCircuit:true}:next(spec,context)})
  t.after(async()=>{for(const f of [...(events.pagehide||[])])f({persisted:false});await flush();hooks.deregister();Date.now=real.now;for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]})
  const fire=(type,data)=>{for(const f of [...(events[type]||[])])f(data)}
  const named=b=>b.textContent||b.getAttribute('aria-label')
  Object.assign(page,{
    $:id=>document.getElementById(id),visible:()=>visible(document),fire,
    resize(node){for(const o of resizeObservers)if(o.nodes.has(node))o.run([{target:node,contentRect:node.getBoundingClientRect()}])},
    async wait(ms){const end=clock+ms;for(;;){const due=[...timers].filter(([,q])=>q.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;const [id,q]=due;clock=Math.max(clock,q.at);if(q.every)q.at=clock+q.every;else timers.delete(id);q.f();await flush(1)}clock=end;await flush()},
    draw(ms=17){clock+=ms;const f=frame;frame=null;f?.(clock)},
    async give(packet){socket.onmessage({data:JSON.stringify(packet)});await flush()},
    async host(h){await page.give({host:h})},
    key(code,{type='keydown',key=({Escape:'Escape',Enter:'Enter',Space:' '})[code]||code.replace(/^(Key|Digit)/,''),target=document.body,...more}={}){const e={type,code,key,target,repeat:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...more};fire(type,e);return e},
    buttons:id=>page.$(id).hidden?[]:page.$(id).querySelectorAll('button').map(named),
    press(id,label){const b=page.$(id).querySelectorAll('button').find(b=>named(b)===label);if(!b)throw Error('no button '+label+' in '+id+': '+page.buttons(id));b.click()},
    commands(run){const n=log.sent.length;run();return log.sent.slice(n).map(c=>c)},
    async world(patch){await page.give({snap:{...page.moving,...patch}})},
    socket:()=>socket,loseStage:()=>loseStage(new DOMException('Replaced','AbortError')),Line
  })
  await import(url);await flush()
  if(lockTaken)await page.wait(1700)
  else if(connected&&state){page.moving={time:state.time,people:state.people,items:state.items,gear:state.gear};await page.give({full:true,engineId:'e1',snap:state});await page.host({inside:false,settings:{speed:1},saved:true,...host});await page.wait(200)}
  return page
}
