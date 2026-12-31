import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {loadStudio,sceneInput} from './fixtures/hud-studio.mjs'
import {residentSignals} from '../web/hud/signals.js'
import {setLanguage} from '../web/lang.js'

const source=file=>readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
const body=(id,fields={})=>({residentId:id,x:1,y:2,z:3,...fields})
function reading(node,id) {
  const row = node.querySelector('#observer-field-'+id)?.parentElement
  const diagnostic = node.querySelector('#observer-diagnostic-'+id)?.parentElement?.parentElement
  return (row ?? diagnostic)?.textContent
}
const field=(resident,id)=>residentSignals(resident).find(row=>row.id===id)

async function setup(initial={}) {
  const studio=await loadStudio({observer:{enabled:true,labels:false,dock:false,diagnostics:true,...initial}})
  const {room,$,callbacks,frame}=studio
  const rail=$('observer-inspector'), strip=$('observer-diagnostics')
  room.s.people={Leo:body('leo',{held:'LEO_ITEM',hand:{x:1,y:2,z:3}}),Nia:body('nia',{held:'NIA_ITEM'})}
  room.s.cast={Leo:{},Nia:{}}
  room.s.minds={Leo:{residentId:'leo',thinking:null,doing:{kind:'draw'}},Nia:{residentId:'nia',thinking:'job'}}
  room.h.minds={Leo:{residentId:'leo',last:{ok:true}},Nia:{residentId:'nia',last:{ok:false}}}
  function world() { callbacks.snapshot(room.s) }
  function owner() { callbacks.change('host',room.h) }
  world();owner()
  if(initial.enabled!==false){studio.choose('leo');frame(300)}
  return {...studio,rail,strip,world,owner,freeze:()=>rail.querySelector('.observer-telemetry').querySelector('button'),
    expand:()=>strip.querySelector('button').click()}
}

async function armStage(s) {
  const hook=registerHooks({load(url,ctx,next){
    if(!url.endsWith('stagepanel.js?hudRepair'))return next(url,ctx)
    return {shortCircuit:true,format:'module',source:source('stagepanel.js').replace('function directControls','export function directControls')}
  }})
  let directControls
  try { ({directControls}=await import('../web/stagepanel.js?hudRepair')) } finally { hook.deregister() }
  const {room}=s
  room.s.stage={active:true,people:{Leo:{on:true}}}
  let armed=false,tick
  globalThis.requestAnimationFrame=fn=>{tick=fn}
  directControls({room,observerEvent:s.app.observerEvent,scene:{people:{},project:()=>null},tone:()=>'',prefs:{side:true},view:'Stage',look(){}},
    {isConnected:true},()=> 'Leo',v=>v===undefined?armed:armed=v,document.createElement('b')).enable()
  assert.equal(armed,true)
  return tick
}

test('H1 · armed Stage ignores HUD movement and honors release, freeze and stop', async () => {
  const s=await setup()
  const tick=await armStage(s)
  const {$,sent,key}=s
  const target=$('observer-inspector-readings')
  key('KeyD',target);tick(performance.now()+300)
  assert.deepEqual(sent,[])
  key('KeyD');tick(performance.now()+900)
  s.dispatch('keyup',target,{code:'KeyD'})
  tick(performance.now()+1200);tick(performance.now()+1500)
  assert.equal(sent.filter(row => row[1] === 'drive' && (row[2]?.x || row[2]?.z)).length,1)
  key('KeyF',target)
  assert.equal(sent.at(-1)[1], 'freeze')
  key('KeyD');tick(performance.now()+1800)
  const before=sent.length
  key('Escape',target);tick(performance.now()+2100)
  assert.equal(sent[before]?.[1], 'drive')
  assert.deepEqual(sent[before][2],{who:'Leo',x:0,z:0,turn:0})
  key('KeyD');tick(performance.now()+2400)
  assert.equal(sent.length,before+1)
})

test('H2 · scroll surfaces take pointer and wheel above an armed world tool', async () => {
  const s=await setup()
  await armStage(s)
  const css=source('hud/style.css')
  assert.match(css,/\.observer-telemetry\s*\{[^}]*pointer-events:auto/)
  assert.match(css,/#observer\s*\{[^}]*pointer-events:none/)
  const hit={kind:'resident',name:'Nia',body:true,point:{x:1,y:1,z:1}}
  const scene=sceneInput(source('scene.js'),hit,s.picked,{observerEvent:s.app.observerEvent})
  s.app.tool={kind:'send',who:'Leo'}
  s.expand()
  for(const target of [s.$('observer-inspector-readings'),s.$('observer-diagnostics-readings')]){
    assert.ok(!target.hidden)
    s.dispatch('pointerdown',target);s.dispatch('wheel',target)
    for(const type of ['pointerdown','pointermove','pointerup','wheel']){
      assert.ok(!scene.fire(type,50,{target}).defaultPrevented,type)
    }
  }
  assert.deepEqual(s.sent,[])
  assert.deepEqual(scene.capture,[])
  assert.deepEqual(scene.camera,[])
  for(const type of ['pointerdown','pointerup','wheel'])scene.fire(type,50,{target:s.$('world')})
  assert.equal(s.sent[0][0],'walk')
  assert.equal(scene.camera.length,1)
})

test('H3 · a fast body and a late owner row cannot cross a resident lifetime', async () => {
  const {room,rail,world,owner,frame,choose}=await setup()
  room.s.people={Nia:room.s.people.Nia};world()
  room.s.people.Leo={x:8,y:2,z:3,held:'FAST_REPLACEMENT'}
  room.s.people={...room.s.people};world();frame(350)
  choose('leo');frame(300)
  assert.doesNotMatch(rail.textContent,/FAST_REPLACEMENT|LEO_ITEM/)
  assert.match(reading(rail,'rightHeld'),/identity not matched/)
  room.s.minds={...room.s.minds,Leo:{residentId:'new-leo',thinking:null}}
  world();owner();choose('new-leo');frame(300)
  assert.match(rail.textContent,/FAST_REPLACEMENT/)
  assert.match(reading(rail,'outcome'),/identity not matched/)
  room.s.minds={...room.s.minds,Leo:{residentId:'new-leo',thinking:null}}
  room.h.minds={...room.h.minds,Leo:{last:{ok:false}}}
  owner();frame(300)
  assert.match(reading(rail,'outcome'),/reported failure/)
})

test('H4 · historical name-only events never transfer to a replacement', async () => {
  const {room,rail,world,frame,choose}=await setup()
  room.s.events=[{id:1,at:1,who:'Leo',kind:'garden'}]
  room.s.minds={...room.s.minds};world()
  room.s.people={...room.s.people,Leo:body('new-leo')}
  room.s.cast={...room.s.cast}
  room.s.minds={...room.s.minds,Leo:{residentId:'new-leo'}}
  world();choose('new-leo');frame(300)
  assert.match(reading(rail,'event'),/identity not matched/)
  room.s.events=[...room.s.events,{id:2,at:2,who:'Leo',kind:'game'}]
  room.s.time=3
  room.s.minds={...room.s.minds};world();frame(300)
  assert.match(reading(rail,'event'),/Round finished/)
  assert.doesNotMatch(rail.textContent,/Garden work recorded/)
})

test('H5 · connection, both sessions and owner access invalidate a frozen rail', async () => {
  for(const boundary of [r=>{r.live=false},r=>{r.connection++},r=>{r.s.session=2},r=>{r.h.session='new'},r=>{r.h={...r.h}},
    r=>{r.role='viewer'}]){
    const s=await setup()
    s.freeze().click()
    assert.equal(s.freeze().getAttribute('aria-pressed'),'true')
    boundary(s.room)
    s.callbacks.state(s.room.live?'live':'waiting')
    s.world();s.frame(300)
    assert.equal(s.freeze().getAttribute('aria-pressed'),'false')
    assert.doesNotMatch(s.rail.textContent,/LEO_ITEM|reported success/)
    assert.match(s.rail.textContent,s.room.live?/Live/:/Offline/)
  }
})

test('H6 · identical packets preserve seen age and retain world production age', async () => {
  const {room,rail,world,owner,frame}=await setup()
  room.s.time=400
  room.s.events=[{residentId:'leo',at:17,who:'Leo',kind:'game'}]
  room.s.minds={...room.s.minds,Leo:{...room.s.minds.Leo,doing:{kind:'draw',at:15}}}
  room.h.minds.Leo={residentId:'leo',tasks:[{state:'done',at:13}],last:{ok:true}}
  world();owner();frame(300)
  room.h.minds.Leo={...room.h.minds.Leo,last:{ok:false}}
  owner();frame(300)
  for(const i of [0,1]){
    room.s.people=structuredClone(room.s.people);room.s.minds=structuredClone(room.s.minds)
    room.h.minds=structuredClone(room.h.minds);world();owner();frame(i?300:4500)
  }
  assert.match(reading(rail,'event')??rail.textContent,/produced 383 world s ago/)
  assert.match(reading(rail,'request'),/listed 387 world s ago.*age not measured/)
  assert.match(reading(rail,'doing'),/activity clock started 385 world s ago/)
  assert.match(reading(rail,'outcome'),/age not measured.*seen [45]\./)
})

test('H7 · activity allowlist drops whole records with secret markers at every depth', () => {
  const sentinel='SECRET_MARKER'
  const doing={kind:'draw',title:sentinel,next:{label:sentinel}}
  assert.equal(field({mind:{doing,label:sentinel}},'doing').value,'draw')
  for(const mind of [
    {secret:true,doing,recent:[doing]}, {doing:{...doing,secret:true}},
    {doing:{...doing,next:{secret:true,label:sentinel}}},
    {doing:{...doing,next:{items:[{deep:{secret:true,label:sentinel}}]}}}, {recent:[{...doing,secret:true}]},
    {recent:[{...doing,extra:[{secret:true}]}]}
  ]){
    const signals=JSON.stringify(residentSignals({mind}))
    assert.doesNotMatch(signals,new RegExp(sentinel+'|"value":"draw"'))
  }
  assert.doesNotMatch(JSON.stringify(residentSignals({mind:{label:sentinel,doing}})),new RegExp(sentinel))
})

test('M1 · processing includes the longer-thought marker without exposing request keys', async () => {
  const {room,rail,strip,expand,world,frame}=await setup()
  room.s.minds.Leo.thinking='longer thought';world();expand();frame(300)
  assert.match(reading(rail,'pending')??rail.textContent,/Resident processingYes/)
  assert.match(reading(strip,'processing'),/Leo, Nia/)
  assert.doesNotMatch(rail.textContent+strip.textContent,/Model requests? pending|longer thought/)
})

test('M2 · invalid field types and ranges are distinct from compact false and zero', () => {
  const resident={body:{speaking:'true',held:34,hand:{x:1,y:2,z:'3'}},mind:{mood:{energy:150,focus:0},thinking:{}}}
  for(const key of ['speaking','rightHeld','rightPose','energy','pending'])assert.equal(field(resident,key)?.kind,'invalid',key)
  assert.equal(field(resident,'focus').value,0)
  for (const key of ['speaking','rightHeld','leftHeld']) assert.equal(field({body:{}},key).kind,'not-measured')
  assert.equal(field({body:{held:null}},'rightHeld').value,false)
  assert.equal(field({},'rightHeld').value,null)
})

test('M3 · reporting distinguishes unusable residents, measured zero and unavailable roster', async () => {
  const {room,strip,world,expand,frame}=await setup()
  expand()
  room.s.people={Leo:null,Nia:body('nia',{away:true})};world();frame(300)
  assert.match(reading(strip,'reporting'),/0 \/ 2/)
  delete room.s.people;world();frame(300)
  assert.match(reading(strip,'reporting'),/not measured/)
})

test('M4 · enabling waits for a new, attributable owner publication', async () => {
  const s=await setup({enabled:false})
  s.room.s.minds=structuredClone(s.room.s.minds)
  s.room.h.minds={Leo:{last:{ok:true}},Nia:{last:{ok:false}}}
  s.owner()
  s.master().click();s.choose('leo');s.frame(300)
  const rail=s.$('observer-inspector')
  assert.match(reading(rail,'outcome'),/identity not matched/)
  s.room.s.minds=structuredClone(s.room.s.minds)
  s.room.h.minds={Leo:{residentId:'leo',last:{ok:true}},Nia:{residentId:'nia',last:{ok:false}}}
  s.owner();s.frame(300)
  assert.match(reading(rail,'outcome'),/reported success/)
  s.master().click();s.master().click();s.choose('leo');s.frame(300)
  assert.match(reading(rail,'outcome'),/identity not matched/)
})

test('M5 · an empty selection cannot freeze and a new selection samples immediately', async () => {
  const s=await setup()
  s.choose('nia');s.freeze().click()
  assert.equal(s.freeze().getAttribute('aria-pressed'),'false')
  s.frame(1)
  assert.match(s.rail.textContent,/NIA_ITEM/)
  s.freeze().click()
  assert.match(s.rail.textContent,/Display readings are frozen/)
  assert.doesNotMatch(s.rail.textContent,/world continues/)
})

test('M6 · the spoken controls remain excluded above the bottom band', async () => {
  const {$,strip,expand,frame}=await setup()
  $('world').box=$('observer').box={left:0,top:0,width:360,height:320}
  $('cams').box={left:10,top:10,width:340,height:78}
  $('tools').box={left:10,top:220,width:340,height:44}
  $('command').box={left:0,top:276,width:360,height:44}
  $('spoken').hidden=false;$('spoken').box={left:10,top:132,width:340,height:80}
  expand();frame(300)
  const x=parseFloat(strip.style.left),y=parseFloat(strip.style.top)
  assert.ok(strip.hidden||x+parseFloat(strip.style.width)<=10||x>=350||y+parseFloat(strip.style.height)<=132||y>=212)
  assert.ok(source('app.js').includes("$('dock').children"))

  $('spoken').hidden=true
  $('world').box=$('observer').box={left:0,top:0,width:1500,height:900}
  frame(300)
  assert.equal(strip.hidden,false)
  const left=parseFloat(strip.style.left),top=parseFloat(strip.style.top)
  const right=left+parseFloat(strip.style.width),bottom=top+parseFloat(strip.style.height)
  const dialog=document.createElement('dialog')
  document.body.append(dialog)
  dialog.showModal()
  dialog.box={left,top,width:right-left,height:bottom-top}
  $('world').box=$('observer').box={left:0,top:0,width:1500,height:900}
  frame(300)
  const otherX=parseFloat(strip.style.left),otherY=parseFloat(strip.style.top)
  assert.ok(strip.hidden||otherX+parseFloat(strip.style.width)<=left||otherX>=right||
    otherY+parseFloat(strip.style.height)<=top||otherY>=bottom)
})

test('M7 · a bad joint or formatter invalidates one row and leaves other readings alive', async () => {
  const s=await setup()
  s.room.s.people.Leo=body('leo',{joints:{target:3},held:'SECOND_ITEM'})
  s.world();s.expand();s.frame(300)
  assert.match(reading(s.rail,'joints'),/invalid reading/)
  assert.match(reading(s.rail,'rightHeld'),/SECOND_ITEM/)
  assert.match(reading(s.strip,'link'),/Live/)
  const descriptor=Object.getOwnPropertyDescriptor(Intl.NumberFormat.prototype,'format')
  Object.defineProperty(Intl.NumberFormat.prototype,'format',{configurable:true,get(){
    const format=descriptor.get.call(this)
    return n=>{if(n===43)throw Error('format one score');return format(n)}
  }})
  try{
    s.room.s.minds.Leo.mood={energy:43,fun:67}
    s.world();s.frame(300)
    assert.match(reading(s.rail,'energy'),/invalid reading/)
    assert.match(reading(s.rail,'fun'),/67/)
  }finally{Object.defineProperty(Intl.NumberFormat.prototype,'format',descriptor)}
})

test('M8 · every HUD key and control makes zero writes to the shared Egg record', async () => {
  const s=await setup()
  const writes=[]
  const set=localStorage.setItem
  localStorage.setItem=(key,value)=>{writes.push(key);set(key,value)}
  s.choose('nia');s.frame(300);s.freeze().click();s.freeze().click()
  s.expand();s.expand();s.layers().click()
  for(const toggle of s.$('observer-options').children){toggle.click();toggle.click()}
  const reading=s.$('observer-inspector-readings')
  for(const code of ['KeyD','KeyF','ArrowDown','Space','KeyT','KeyV','Escape','KeyH','KeyY']){
    s.key(code,reading);s.dispatch('keyup',reading,{code})
    if(s.hud().hidden&&code==='KeyH')s.key('KeyH')
  }
  s.master().click()
  assert.ok(writes.includes('egg.observer'))
  assert.deepEqual(writes.filter(key=>key==='egg'),[])
  assert.match(source('app.js'),/addEventListener\('keyup',releaseKey,true\)/)
})

test('M10 · last state change is a viewer observation and identical packets leave its age alone', async () => {
  const s=await setup()
  s.expand();s.frame(300)
  assert.match(reading(s.strip,'packet'),/not measured/)
  s.room.s.time=9;s.world();s.frame(300)
  s.room.s.people=structuredClone(s.room.s.people);s.world();s.frame(4200)
  assert.match(reading(s.strip,'packet'),/seen [45]\./)
  assert.doesNotMatch(s.strip.textContent,/Newest state packet|receipt time/)
})

test('L1 · operation code is labelled current operation', async () => {
  const {room,rail,world,frame}=await setup()
  room.s.people.Leo.action={op:'wait'};world();frame(300)
  assert.match(reading(rail,'motion'),/wait/)
})

test('L2 · viewer pass counters exclude destination renders and carry no invented timestamp', async () => {
  assert.match(source('picture.js'), /if\(!dest\)renderStats=\{\.\.\.gl\.info\.render\}/)
  const s=await setup()
  s.scene.picture.info=()=>({quality:'high',render:{calls:13,triangles:21}})
  s.expand();s.frame(300)
  assert.match(reading(s.strip,'triangles'),/21.*age not measured/)
})

test('L3 · both SVG paths are cleared on missing pose or resident change', async () => {
  const {room,rail,world,frame,choose}=await setup()
  const [achieved,target]=rail.querySelector('svg').children
  room.s.people.Leo.goals={right:{x:4,y:5,z:6}};world();frame(300)
  assert.ok(achieved.getAttribute('d')&&target.getAttribute('d'))
  delete room.s.people.Leo.hand;world();frame(300)
  assert.equal(achieved.getAttribute('d'),'')
  assert.equal(target.getAttribute('d'),'')
  room.s.people.Leo.hand={x:1,y:2,z:3};world();frame(300)
  choose('nia')
  assert.equal(achieved.getAttribute('d'),'')
  assert.equal(target.getAttribute('d'),'')
})

test('L4 · doubled diagnostics labels increase the compact bar height inside its slot', async () => {
  await loadStudio()
  globalThis.fetch=async url=>{
    assert.match(String(url),/\/lang\/ar\.json$/)
    return {ok:true,json:async()=>({Diagnostics:'Diagnostics Diagnostics',
      'Frame intervals · not measured':'Frame intervals not measured. Frame intervals not measured.'})}
  }
  try{
    assert.ok(await setLanguage('ar',{save:false}))
    const {$,strip,frame}=await setup()
    assert.ok(await setLanguage('ar',{save:false}))
    assert.equal(document.documentElement.dir,'rtl')
    $('world').box=$('observer').box={left:0,top:0,width:1100,height:600}
    $('cams').box={left:400,top:10,width:340,height:78}
    frame(300)
    const handle=strip.querySelector('button'), shortHeight=parseFloat(strip.style.height)
    assert.equal(handle.textContent,'Diagnostics Diagnostics')
    // The layout fixture supplies the observed two-line height.
    handle.parentElement.box={left:0,top:0,width:252,height:40}
    frame(300)
    assert.equal(parseFloat(strip.style.width),252)
    assert.ok(parseFloat(strip.style.height)>shortHeight)
    assert.match(source('hud/style.css'),/\.observer-diagnostics-bar button\s*\{[^}]*overflow-wrap:anywhere/)
  }finally{await setLanguage('en',{save:false})}
})

test('R5-02 ? Studio releases accepted movement and V over the off-state master',async()=>{
  const s=await loadStudio()
  s.room.h.inside=true
  s.key('KeyW')
  s.dispatch('keyup',s.master(),{code:'KeyW'})
  s.key('KeyD')
  assert.deepEqual(s.sent,[['keys',['KeyW']],['keys',[]],['keys',['KeyD']]])
  s.key('KeyV')
  s.dispatch('keyup',s.master(),{code:'KeyV'})
  s.dispatch('keyup',s.master(),{code:'KeyV'})
  assert.deepEqual(s.micCalls,['start','stop'])
})

test('R5-06 ? disabled snapshot and host hooks avoid the evidence pipeline',async()=>{
  const s=await loadStudio(), observed=[]
  const state=new Proxy(s.room.s,{get(source,key) { observed.push(key);return source[key] }})
  const owner=new Proxy(s.room.h,{get(source,key) { observed.push(key);return source[key] }})
  window.egg.observer.snapshot(state)
  window.egg.observer.host(owner)
  assert.ok(observed.length > 0 && observed.every(key => key === 'session'))
  assert.deepEqual(s.sent,[])
})

test('Stop, talk and pause remain available from HUD focus',async()=>{
  const s=await setup(), reading=s.$('observer-inspector-readings'), button=s.$('observer-inspector').querySelector('button')
  s.key('KeyT',button)
  s.key('KeyT',s.master())
  assert.equal(s.sent.filter(([op,who])=>op==='stop'&&who==='everyone').length,2)
  s.key('KeyV',button)
  s.dispatch('keyup',reading,{code:'KeyV'})
  assert.deepEqual(s.micCalls,['start','stop'])
  s.key('Space',button);assert.ok(!s.sent.some(([op])=>op==='pause'))
  s.key('Space',reading);assert.deepEqual(s.sent.at(-1),['pause',true])
})
