import assert from 'node:assert/strict'
import {createRefreshGate,draggedWidth,initialLayout,layoutTracks} from '../web/layout.js'
import {gridRange,windowRange} from '../web/panels.js'
import {text} from '../web/ui.js'
import {readFileSync as readSource,readdirSync} from 'node:fs'

assert.deepEqual(initialLayout({crew:false,side:false}),{crew:'closed',side:'closed',crewWidth:216,sideWidth:370})
assert.deepEqual(initialLayout({crewState:'full',sideState:'closed',crewWidth:310}),{crew:'full',side:'closed',crewWidth:310,sideWidth:370})
assert.deepEqual(initialLayout({crewWidth:232,sideWidth:440}),{crew:'normal',side:'normal',crewWidth:232,sideWidth:440})
for(const [width,stage] of [[1100,514],[1280,694],[1920,1334]]){
  assert.deepEqual(layoutTracks(width),{left:216,right:370,stage})
  assert.deepEqual(layoutTracks(width,{crew:'closed',side:'closed'}),{left:0,right:0,stage:width})
}
assert.equal(draggedWidth('crew',900,1100,false,440),300)
assert.equal(draggedWidth('side',200,1100,false,232),508)
assert.equal(draggedWidth('crew',200,1100,true,0),740)
assert.equal(draggedWidth('side',900,1100,true,232),508)
for(const [width,height] of [[1100,640],[1366,768],[1920,1080],[2560,1440],[3840,2160],[4096,2160]]){
  for(const crew of ['closed','normal'])for(const side of ['closed','normal']){
    const track=layoutTracks(width,{crew,side,crewWidth:760,sideWidth:1100})
    assert(track.left>=0&&track.right>=0&&track.stage>=360,`${width}x${height} overlaps`)
    assert.equal(track.left+track.right+track.stage,width)
  }
}

const chat=windowRange(260,0,480,62,7)
assert(chat.end-chat.start<=22&&chat.start===0)
const bottom=windowRange(260,10000,480,62,7,true)
assert.equal(bottom.end,260)
assert.equal(bottom.start,bottom.end-(chat.end-chat.start))
const album=gridRange(200,0,520,300,2,2)
assert(album.end-album.start<=12)
const catalog=gridRange(80,0,420,104,2,3)
assert(catalog.end-catalog.start<=22)

let writes=0,value='same'
const fake={get textContent(){return value},set textContent(next){writes++;value=String(next)}}
text(fake,'same');assert.equal(writes,0)
text(fake,'changed');assert.equal(writes,1)

let clock=0,nextId=0,timers=[],runs=[]
const gate=createRefreshGate(()=>runs.push(clock),{interval:250,now:()=>clock,
  schedule:(fn,wait)=>{const id=++nextId;timers.push({id,at:clock+wait,fn});return id},
  cancel:id=>{timers=timers.filter(t=>t.id!==id)}})
const advance=ms=>{
  const end=clock+ms
  while(true){timers.sort((a,b)=>a.at-b.at);const next=timers[0];if(!next||next.at>end)break
    timers.shift();clock=next.at;next.fn()
  }
  clock=end
}
gate.request();advance(0);assert.deepEqual(runs,[0])
for(let i=0;i<100;i++)gate.request()
advance(249);assert.equal(runs.length,1)
advance(1);assert.deepEqual(runs,[0,250])
for(let ms=0;ms<1000;ms+=10){clock=250+ms;gate.request();advance(0)}
assert(runs.length<=6,`refresh rate exceeded four per second: ${runs.length} in 1.25 s`)
for(let i=1;i<runs.length;i++)assert(runs[i]-runs[i-1]>=250)
gate.dispose();gate.request();advance(1000);assert.equal(runs.length,5)

let classWrites=0
class Classes{
  values=new Set()
  toggle(name,on=!this.values.has(name)){if(this.values.has(name)!==on)classWrites++;if(on)this.values.add(name);else this.values.delete(name);return on}
  add(name){this.values.add(name)}
  remove(name){this.values.delete(name)}
  contains(name){return this.values.has(name)}
}
class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.dataset={};this.classList=new Classes();this.style={values:new Map(),setProperty:(k,v)=>this.style.values.set(k,String(v)),getPropertyValue:k=>this.style.values.get(k)||''};this.hidden=false;this.scrollTop=0}
  setAttribute(key,value){this.attributes.set(key,String(value));if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value)}
  getAttribute(key){return this.attributes.get(key)??null}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=[...nodes]}
  querySelector(selector){return this.children.find(n=>selector.includes('data-layout-toggle')?n.dataset.layoutToggle!==undefined:selector.includes('data-layout-full')?n.dataset.layoutFull!==undefined:false)||null}
  remove(){this.removed=true}
}
const docListeners=new Map(),winListeners=new Map(),crewNode=new Element('aside'),sideNode=new Element('aside')
const fakeDocument={documentElement:new Element('html'),body:new Element('body'),
  createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),
  getElementById:id=>id==='crew'?crewNode:id==='side'?sideNode:null,
  querySelector:()=>null,
  addEventListener:(type,fn)=>docListeners.set(type,[...(docListeners.get(type)||[]),fn]),
  removeEventListener:(type,fn)=>docListeners.set(type,(docListeners.get(type)||[]).filter(f=>f!==fn))}
const fakeWindow={addEventListener:(type,fn)=>winListeners.set(type,[...(winListeners.get(type)||[]),fn]),removeEventListener:(type,fn)=>winListeners.set(type,(winListeners.get(type)||[]).filter(f=>f!==fn))}
globalThis.document=fakeDocument;globalThis.window=fakeWindow;globalThis.innerWidth=1100;globalThis.getComputedStyle=()=>({direction:'ltr'})
let active='chat',sleep=[],kept=0
const {createLayout}=await import('../web/layout.js')
const savedPrefs={crew:true,side:true}
const layout=createLayout({prefs:savedPrefs,keep:()=>kept++,scene:{sleep:on=>sleep.push(on)},getActivePanel:()=>active})
let beforeWrites=classWrites;layout.apply(false);assert.equal(classWrites,beforeWrites,'unchanged layout wrote classes')
assert.equal(layout.state('crew'),'normal');assert.equal(layout.state('side'),'normal')
layout.clean(true);assert.equal(layout.visible('crew'),false);assert.equal(layout.visible('side'),false)
layout.clean(false);assert.equal(layout.state('crew'),'normal');assert.equal(layout.state('side'),'normal');assert.equal(layout.visible('crew'),true);assert.equal(layout.visible('side'),true)
const press=(code,shift=false,key='')=>{
  let prevented=false
  const event={code,shiftKey:shift,key,defaultPrevented:false,target:{tagName:'BODY',matches:()=>false},preventDefault(){prevented=true}}
  for(const fn of docListeners.get('keydown')||[])fn(event)
  return prevented
}
assert(press('BracketLeft'));assert.equal(layout.state('crew'),'closed');assert(crewNode.hidden)
assert(press('BracketLeft',true));assert.equal(layout.state('crew'),'full');assert.equal(layout.visible('side'),false)
assert(press('Escape',false,'Escape'));assert.equal(layout.state('crew'),'normal')
active='settings';assert(press('BracketRight',true));assert.equal(layout.state('side'),'full');assert.deepEqual(sleep,[true])
assert(press('Escape',false,'Escape'));assert.equal(layout.state('side'),'normal');assert.deepEqual(sleep,[true,false])
innerWidth=640
for(const panel of ['crew','side']){
  layout.set(panel,'full');assert.equal(layout.visible(panel),true)
  layout.clean(true);assert.equal(layout.visible(panel),false)
  layout.clean(false);assert.equal(layout.state(panel),'full');assert.equal(layout.visible(panel),true)
  assert.equal(layout.visible(panel==='crew'?'side':'crew'),false)
  layout.set(panel,'normal')
}
innerWidth=1100
const grip=docListeners.size&&fakeDocument.body.children.find(n=>n.className?.includes('crew')).children[2]
grip.onpointerdown({clientX:0,currentTarget:grip,pointerId:3,preventDefault(){}})
for(const fn of docListeners.get('pointermove')||[])fn({clientX:300})
for(const fn of docListeners.get('pointerup')||[])fn({})
assert.equal(fakeDocument.documentElement.style.getPropertyValue('--layout-crew'),'300px')
assert.equal(savedPrefs.crewWidth,300)
assert.equal(kept>0,true)
grip.ondblclick({preventDefault(){}});assert.equal(fakeDocument.documentElement.style.getPropertyValue('--layout-crew'),'216px')
// The keyboard moves the same edge, and a screen reader hears the new width.
{
  const key=(node,key,more={})=>{let used=false;node.onkeydown({key,...more,preventDefault(){used=true}});return used}
  const sideGrip=fakeDocument.body.children.find(n=>n.className?.includes('side')).children[2]
  assert(key(grip,'ArrowRight'));assert.equal(savedPrefs.crewWidth,240);assert.equal(grip.getAttribute('aria-valuenow'),'240')
  assert(key(grip,'ArrowLeft'));assert.equal(savedPrefs.crewWidth,216)
  assert(key(sideGrip,'ArrowLeft'));assert.equal(savedPrefs.sideWidth,394);assert.equal(sideGrip.getAttribute('aria-valuenow'),'394')
  assert(!key(grip,'Enter'));assert(!key(grip,'ArrowRight',{altKey:true}));assert.equal(savedPrefs.crewWidth,216)
  globalThis.getComputedStyle=()=>({direction:'rtl'})
  assert(key(grip,'ArrowLeft'));assert.equal(savedPrefs.crewWidth,240,'right to left mirrors the edge')
  globalThis.getComputedStyle=()=>({direction:'ltr'})
}
layout.dispose()
assert.equal((docListeners.get('pointermove')||[]).length,0)

console.log('P12 layout checks passed: six viewport widths, bounded lists, unchanged text, and 4 Hz refresh gate')

// A list at its top or bottom has no spacer there. replaceChildren and append write a
// missing node out as the word "null", so such a list drops its empty places first.
{
  const web=new URL('../web/',import.meta.url),spread=/(?:replaceChildren|\.append|\.prepend|\.before|\.after)\(\.\.\.[^\n]*\?[^\n]*:null[,\]]/
  assert.match("a.replaceChildren(...[x?y:null,...rows])",spread)
  let kept=0
  for(const name of readdirSync(web).filter(name=>name.endsWith('.js')))for(const line of readSource(new URL(name,web),'utf8').split('\n')){
    if(!spread.test(line))continue
    assert.match(line,/:null\]\.filter\(Boolean\)/,name+' may write "null" into the page');kept++
  }
  assert.equal(kept,2,'the tool catalog and the album')
}
