import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {dockFixture, gesture, turn} from './fixtures/hud-bench.mjs'

import {dockStyle} from '../web/hud/dock-style.js'
import {badgeWord} from '../web/hud/readings.js'
import {resultRowHeight} from '../web/hud/search.js'
import {placeLabels,protect} from '../web/hud/spatial.js'
import {setLanguage} from '../web/lang.js'

const css = readFileSync(new URL('../web/hud/style.css',import.meta.url),'utf8')
const prefs = {observer:{enabled:true,diagnostics:true,dock:false}}
const box = (left,top,width,height) => ({left,top,width,height})

test('a picture shorter than a sheet shows disabled telemetry controls with a visible reason',async()=>{
  const s=await loadStudio(prefs)
  s.$('world').box = s.$('observer').box = box(100,70,460,78)
  s.$('cams').box = box(0,100,10,10)
  s.frame()
  for (const [id,selector] of [['observer-inspector','.observer-rail-handle'],['observer-diagnostics','.observer-diagnostics-handle']]) {
    const region=s.$(id), button=region.querySelector(selector)
    assert.equal(region.hidden,false,id)
    assert.equal(button.disabled,true,id)
    assert.equal(button.textContent,'No room to open',id)
    button.click()
    assert.equal(button.getAttribute('aria-expanded'),'false',id)
  }
})
function geometry(s,w,h,rightPanel = 0) {
  const {$} = s
  const x=w===1440?216:0, y=w===1440?89:70, edge=w-rightPanel, width=edge-x, height=h-y-108
  const world = $('world').box=$('observer').box=box(x,y,width,height)
  $('cams').box=box(x+width/2-Math.min(152,width/2-5),y+12,Math.min(304,width-10),42)
  $('tools').box=box(x,h-100,width,44)
  $('command').box=box(x,h-46,width,46)
  const add=(parent,id,cls,rect)=>{
    const node=document.createElement(id?'button':'div')
    node.id=id;node.className=cls;node.box=rect;parent.append(node)
    return rect
  }
  const controls=[add($('dock'),'newScreen','',box(edge-108,h-207,96,36)),
    add(document.body,'','layout-edge side',box(edge-33,Math.round(h/2)-62,30,125)),
    $('cams').box]
  const middle=box(x+width*.175,y+height*.175,width*.65,height*.65)
  function check(id, wideDock = false) {
    const el=$(id)
    assert.ok(!el.hidden,id+' hidden at '+w)
    const [left,top,b,h]=['left','top','width','height'].map(k=>parseFloat(el.style[k === 'height' && el.style.height === 'auto' ? 'maxHeight' : k]))
    assert.ok(left>=0&&top>=0&&b>=24&&h>=24&&left+b<=world.width&&top+h<=world.height,id)
    for(const c of wideDock ? controls : [...controls,middle]) assert.ok(x+left+b<=c.left||x+left>=c.left+c.width||y+top+h<=c.top||y+top>=c.top+c.height,
      JSON.stringify({id,w,rect:box(x+left,y+top,b,h),c}))
    return box(left,top,b,h)
  }
  return check
}

test('P3 · late New screen and a fading fixed grip at the screenshot coordinates',async()=>{
  let observer
  globalThis.MutationObserver=class{constructor(callback){this.callback=callback}observe(node,options){if(options.attributeOldValue)observer=this.callback}disconnect(){}}
  try {
    const s=await loadStudio(prefs)
    s.frame()
    const check=geometry(s,1440,900)
    globalThis.getComputedStyle=node=>({opacity:node.id==='newScreen'||node.matches('.layout-edge')?'0':'1'})
    observer([{type:'childList',target:s.$('dock'),addedNodes:[s.$('newScreen')],removedNodes:[]}])
    s.frame()
    const rail=check('observer-inspector')
    assert.ok(rail.width>=168&&rail.height>400,JSON.stringify(rail))
    assert.equal(check('observer-identity').height,32)
  } finally {
    delete globalThis.getComputedStyle
    delete globalThis.MutationObserver
  }
})

for(const [w,h] of [[1440,900],[1024,700],[820,650],[390,844],[720,450]]) {
  test('P3 · sheets and handles clear Studio controls at '+w+' × '+h,async t=>{
    const s=await loadStudio({observer:{...prefs.observer,dock:true}}),check=geometry(s,w,h)
    const {$,frame,hud,key}=s
    frame()
    const rail='observer-inspector',strip='observer-diagnostics'
    const edge=hud().querySelector('.observer-edge'),inspect=$(rail).querySelector('button')
    const diagnose=$(strip).querySelector('button')
    check(rail);check(strip)
    const compact=!edge.hidden
    if(compact){
      assert.ok(!edge.hidden)
      inspect.focus();inspect.click();frame()
      assert.equal(inspect.getAttribute('aria-expanded'),'true')
      check(rail)
      const readings=$('observer-inspector-readings')
      readings.focus();key('Escape',readings);frame()
      assert.equal(document.activeElement,inspect)
      assert.equal(inspect.getAttribute('aria-expanded'),'false')
      inspect.click();frame()
    }
    diagnose.focus();diagnose.click();frame()
    assert.equal(diagnose.getAttribute('aria-expanded'),'true')
    assert.equal(inspect.getAttribute('aria-expanded'),'false')
    check(strip);check(rail)
    const data=$('observer-diagnostics-readings')
    data.focus();key('Escape',data);frame()
    assert.equal(document.activeElement,diagnose)
    if(!edge.hidden){edge.focus();edge.click();frame()}
    check('observer-identity')
    s.layers().focus();s.layers().click();frame()
    check('observer-options')
    if(compact)assert.equal($('observer-identity').hidden,true)
    const legend=$('observer-options').querySelector('[aria-controls=observer-legend]')
    legend.focus();legend.click()
    assert.equal($('observer-legend').hidden,false)
    key('Escape',legend);frame()
    assert.equal(document.activeElement,s.layers())
    assert.ok($('observer-options').hidden)
    check('observer-identity')
    if(!edge.hidden){
      key('Escape',s.layers());frame()
      assert.equal(document.activeElement,edge)
      assert.ok($('observer-identity').hidden)
    }
    check('observer-dock')
    globalThis.fetch=()=>new Promise(()=>{})
    $('observer-dock').querySelector('.dock-handle').click();frame()
    const dock=check('observer-dock',true)
    if(w>=1000) assert.ok(dock.width>=360)
    else {
      const {height}= $('world').box
      assert.ok($('observer-dock').classList.contains('dock-band'))
      assert.ok(dock.height>=Math.min(240,Math.floor(height*.45))&&dock.height<=height*.45)
      // Two columns share the height below the toolbar, closed filters and refresh.
      assert.match(dockStyle,/\.dock-band \.dock-body\{grid-template-columns:/)
      if (height>=472) assert.ok(dock.height-4-8-9-24-19-24-2>=3*resultRowHeight)
      t.diagnostic(JSON.stringify({world:$('world').box,dock}))
    }
    assert.ok($('observer-dock-panel'),'room for the dock')
    if(!edge.hidden){
      assert.ok($('observer-identity').hidden)
      inspect.click();frame()
      assert.ok(!$('observer-dock-panel'))
      check(rail);check('observer-dock')
    }
  })
}

test('LOOK-5 · the default 1440 × 900 layout gives settings an edge slot',async t=>{
  const s=await loadStudio({observer:{...prefs.observer,dock:true}}),check=geometry(s,1440,900,370)
  publish(s)
  const rail='observer-inspector',readings=s.$('observer-inspector-readings'),closed=check(rail)
  const fixture=dockFixture(t,s)
  fixture.open();await turn();s.frame()
  const dock=check('observer-dock',true),handle=check(rail)
  assert.ok(dock.width>=340&&dock.width<=364&&dock.height>=480)
  assert.equal(handle.height,26)
  assert.ok(readings.hidden)
  assert.equal(s.$(rail).querySelector('.observer-rail-handle').getAttribute('aria-expanded'),'false')
  assert.ok(!s.layers().hidden&&!s.$('observer-identity').hidden)
  assert.ok(s.$('observer-identity').querySelector('[data-resident=leo]'))
  for (const region of [handle,check('observer-identity')]) {
    assert.ok(region.left+region.width<=dock.left||dock.left+dock.width<=region.left||
      region.top+region.height<=dock.top||dock.top+dock.height<=region.top)
  }
  s.layers().click();s.frame()
  assert.ok(!s.$('observer-options').hidden&&fixture.panel())
  s.layers().click();s.frame()
  assert.match(dockStyle,/\.dock-workspace \.dock-body\{grid-template-columns:[^;]+;grid-template-rows:minmax\(0,1fr\)/)
  // The stand-in supplies the DOM and HUD boxes. Budget CSS rows separately.
  const detailHeight=dock.height-4-8-9-32-75-40
  const list=fixture.panel().querySelector('.dock-results')
  list.clientHeight=detailHeight-2
  list.onscroll()
  assert.ok(list.clientHeight>=5*resultRowHeight)
  assert.ok(list.querySelectorAll('.dock-result').length>=5)
  fixture.connect();fixture.readings();fixture.query('world.speed')
  const detail=fixture.panel().querySelector('.dock-detail')
  const [title,current,editor,status]=detail.children
  const apply=editor.querySelector('[data-dock-apply]')
  assert.equal(title.tagName,'H3')
  assert.ok(current.matches('.dock-value')&&status.matches('.dock-status'))
  assert.equal(fixture.editor().value,'1')
  assert.ok(apply&&!apply.disabled)
  fixture.editor().value='3';fixture.editor().oninput();apply.click()
  const confirmation=editor.querySelector('.dock-arm')
  assert.ok(!confirmation.hidden&&confirmation.textContent.length>0)
  const applyBottom=2+2*24+4+2*32+4, statusBottom=applyBottom+2*72
  assert.ok(detail.scrollTop===0&&statusBottom<=detailHeight)
  gesture(s,'keydown',apply,{key:'Escape',code:'Escape'});s.frame()
  assert.ok(!readings.hidden)
  assert.deepEqual(check(rail),closed)
  t.diagnostic(JSON.stringify({world:s.$('world').box,dock,handle,closed,detailHeight,applyBottom,statusBottom}))
})

test('LOOK-4 · a selected resident and open dock at 1440 × 900',async t=>{
  const s=await loadStudio({observer:{...prefs.observer,dock:true}}),check=geometry(s,1440,900)
  publish(s)
  const closedRail=check('observer-inspector')
  const fixture=dockFixture(t,s)
  fixture.open();await turn();s.frame()
  const dock=check('observer-dock',true),rail=check('observer-inspector')
  const width=s.$('world').box.width
  t.diagnostic(JSON.stringify({world:s.$('world').box,dock,rail,closedRail}))
  assert.ok(dock.width>=360&&dock.height>=520,JSON.stringify(dock))
  assert.ok(rail.left+rail.width<=width/4&&dock.left>=width/2)
  assert.ok(dock.left-(rail.left+rail.width)>=width/2)
  assert.equal(s.$('observer-inspector').querySelector('.observer-telemetry-title').textContent,'Leo')

  // The stand-in does not lay out CSS. Use conservative fixture budgets
  // for the three header rows and the editor, including wrapped controls.
  assert.match(dockStyle,/@container \(min-width:360px\)\{\s*#observer \.dock-body\{grid-template-columns:[^;]+;grid-template-rows:minmax\(0,1fr\)/)
  const bodyHeight=dock.height-4-8-9-32-75-40
  assert.ok(dock.width-4>=360&&bodyHeight-2>=5*resultRowHeight)
  const list=fixture.panel().querySelector('.dock-results')
  list.clientHeight=bodyHeight-2
  list.onscroll()
  assert.ok(list.querySelectorAll('.dock-result').length>=5)

  fixture.connect();fixture.readings();fixture.query('world.speed')
  const detail=fixture.panel().querySelector('.dock-detail')
  const [title,current,editor,status,metadata]=detail.children
  const apply=editor.querySelector('[data-dock-apply]')
  assert.equal(title.tagName,'H3')
  assert.ok(current.matches('.dock-value')&&metadata.matches('.dock-meta'))
  assert.ok(apply&&!apply.disabled)
  assert.equal(fixture.editor().value,'1')
  fixture.editor().value='3';fixture.editor().oninput();apply.click()
  const arm=editor.querySelector('.dock-arm')
  assert.ok(!arm.hidden&&arm.textContent.length>0)
  apply.click();fixture.acknowledge();await turn()
  fixture.active['world.sim'].speed=3
  fixture.connect();fixture.readings([],1);await turn()
  assert.equal(status.getAttribute('data-phase'),'confirmed')
  assert.equal(detail.scrollTop,0)
  const applyBottom=2+2*24+4+2*32+4
  const statusBottom=applyBottom+2*72
  assert.ok(statusBottom<=bodyHeight)

  gesture(s,'keydown',apply,{key:'Escape',code:'Escape'});s.frame()
  assert.deepEqual(check('observer-inspector'),closedRail)
  t.diagnostic(JSON.stringify({bodyHeight,applyBottom,statusBottom}))
})

function publish(s){
  const {room,callbacks}=s
  room.s.people={Leo:{residentId:'leo',x:1,y:2,z:3,speaking:true,action:{op:'reach',target:'ball',hand:'left'}},
    Nia:{residentId:'nia',x:4,y:5,z:6,speaking:false}}
  room.s.minds={...room.s.minds,Leo:{...room.s.minds.Leo,thinking:'busy',mood:{energy:-1}}}
  room.h.minds={Leo:{residentId:'leo',tasks:[{state:'waiting',at:10}],last:{ok:true}},
    Nia:{residentId:'nia',tasks:[{state:'active',at:16}]}}
  room.s.events=['world','garden','score','world'].map((kind,i)=>({who:'Leo',residentId:'leo',kind,at:110.02+i}))
  room.s.time=114
  callbacks.snapshot(room.s);callbacks.change('host',room.h)
  s.reset();s.choose('leo');s.frame()
}

test('P4 · plain words, single source disclosure, latest three attributable events and truthful Eye',async()=>{
  const s=await loadStudio(prefs),{$,frame}=s
  publish(s)
  const rail=$('observer-inspector'),fields=rail.querySelectorAll('.observer-badge')
  assert.deepEqual(rail.querySelectorAll('h3').map(n=>n.textContent),['Eye','Events','Body'])
  const history=rail.querySelector('.observer-history')
  assert.deepEqual(history.querySelectorAll('.observer-value').map(n=>n.textContent),
    ['113.02 world s · Build recorded','112.02 world s · Score recorded','111.02 world s · Garden work recorded'])
  assert.match(rail.textContent,/reach · ball · left/)
  assert.match(rail.textContent,/This body draws head turn and gaze/)
  assert.match(rail.textContent,/Studio does not receive the eye frame/)
  for(const kind of ['observed','declared','derived','invalid','not-measured']){
    const word=kind.replace('-',' ')
    assert.equal(String(badgeWord(kind)),word)
    const matching = fields.filter(field => field.getAttribute('data-kind') === kind)
    assert.ok(matching.map(field => field.textContent).includes(word),word)
  }
  for(const field of fields){
    assert.equal(field.tagName,'BUTTON')
    assert.equal($(field.getAttribute('aria-controls')).hidden,true)
  }
  const source=$('observer-field-request')
  assert.match(source.textContent,/room.h.minds\[n\].tasks/)
  const badge=source.previousElementSibling
  badge.focus();badge.click()
  assert.equal(source.hidden,false)
  assert.equal(badge.getAttribute('aria-expanded'),'true')
  $('observer-diagnostics').querySelector('button').click();frame(300)
  const second=$('observer-diagnostic-rate').previousElementSibling
  second.focus();second.click()
  assert.equal(source.hidden,true)
  assert.equal(badge.getAttribute('aria-expanded'),'false')
  assert.match($('observer-diagnostic-rate').textContent,/app.js frame/)
  assert.equal(s.hud().querySelectorAll('.observer-source').filter(n=>!n.hidden).length,1)
  s.room.s.people.Leo.speaking=false
  frame(300);frame(2000)
  assert.match($('observer-field-speaking').previousElementSibling.textContent,/Stale · 2 s/)
  assert.deepEqual(s.sent,[])
  assert.ok(!s.sceneCalls.some(([op])=>['capture','focusEyes','prepareEyes'].includes(op)))
})

test('P5/P6 · one selected name, words for each mark, stale replaces speech, no resident commands',async()=>{
  const s=await loadStudio(prefs),{$,frame,room}=s
  publish(s)
  const roster=$('observer-identity').querySelector('.observer-roster')
  const pressed=()=>roster.children.filter(n=>n.getAttribute('aria-pressed')==='true').map(n=>n.textContent)
  const [leo,nia]=$('observer-labels').children
  const tag=n=>n.querySelector('.observer-tag')
  assert.deepEqual(pressed(),['Leo'])
  assert.ok(!leo.hidden&&!nia.hidden&&leo.classList.contains('chosen')&&!nia.classList.contains('chosen'))
  assert.equal(tag(leo).textContent,'LeoSpeaking')
  assert.equal(tag(nia).textContent,'NiaRequest pending')
  assert.equal(tag(nia).getAttribute('data-mark'),'pending')
  assert.match($('observer-legend').textContent,/Brackets.*tick.*Speaking.*Request pending.*Stale/)
  room.s.people.Leo.speaking=false
  room.h.minds.Leo.tasks=[{state:'waiting',secret:true}]
  s.callbacks.change('host',room.h);s.choose('nia');frame()
  assert.equal(tag(leo).textContent,'Leo')
  assert.deepEqual(pressed(),['Nia'])
  assert.ok(nia.classList.contains('chosen')&&!leo.classList.contains('chosen'))
  frame(3100);frame()
  assert.match(tag(nia).textContent,/Stale · 3 s/)
  assert.match($('observer-identity').textContent,/Live.*Stale since 3 s/)
  s.master().click();s.master().click();frame()
  assert.match($('observer-identity').textContent,/Stale since 3 s/)
  window.egg.observer.measure(true)
  frame()
  assert.equal(window.egg.observer.cost().styleWrites,0)
  window.egg.observer.measure(false)
  s.walls.add('Nia');frame()
  assert.ok(nia.hidden)
  assert.ok(!leo.hidden)
  s.scene.drew=false
  $('cams').box={left:698,top:397,width:100,height:40}
  window.egg.observer.sync()
  frame()
  assert.ok(leo.hidden,'a dirty layout cannot leave the prior beacon visible without a beauty draw')
  assert.deepEqual(s.sent,[])
})

test('P5 · face, hand and target bounds divert labels, even a far tick clears its own face',()=>{
  const picture=box(0,0,200,200),tag={id:'L',x:100,y:105,width:32,height:12,headPx:4}
  const anchors=[]
  protect(anchors,tag,null,null,picture)
  const placed=()=>placeLabels([tag],'L',picture,[],anchors)
  assert.equal(placed()[0].left,84)
  const view=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],projection=[...view]
  projection[0]=projection[5]=.2
  protect(anchors,null,{hand:{x:.7,y:.5,z:-1},goals:{left:{x:.9,y:.5,z:-1}}},{view,projection},picture)
  assert.equal(anchors.length,3)
  assert.ok(placed()[0].left<84)
})

test('P1 · CSS lint for palette, numeric instruments, reduced motion and the passive layer',()=>{
  for(const token of ['ink:#edf7fb','muted:#acc0cd','line:#728794','glass:rgb(7 15 22 / .94)',
    'signal:#62e7f5','ok:#6fe4af','wait:#ffcb73','fault:#ff8291'])assert.ok(css.includes('--'+token))
  assert.match(css,/Bahnschrift,"DIN Alternate","Segoe UI",system-ui,sans-serif/)
  assert.match(css,/"Cascadia Mono",Consolas,monospace/)
  assert.match(css,/tabular-nums slashed-zero/)
  assert.match(css,/observer-sheet 240ms var\(--ease\)/)
  assert.match(css,/25ms/)
  assert.match(css,/prefers-reduced-motion:reduce[\s\S]*animation:none!important;transition:none!important/)
  assert.doesNotMatch(css,/filter:|url\(|@import/)
  assert.match(css,/#observer\{[^}]*pointer-events:none/)
  assert.match(css,/\.chosen \.observer-tag::before\{border-left-color/)
  assert.match(css,/\.observer-roster button\[aria-pressed=true\][^{]*\{[^}]*--signal/)
})

test('P2 · 232 px rail retains whole doubled strings, values and source paths in RTL',async()=>{
  const dict={}
  for(const file of ['signals','readings','inspector','instruments','diagnostics','index','spatial']){
    const source=readFileSync(new URL('../web/hud/'+file+'.js',import.meta.url),'utf8')
    for(const [,word] of source.matchAll(/msg\('([^']+)'/g))dict[word]=word+' قراءة '+word
  }
  try{
    await loadStudio()
    globalThis.fetch=async url=>{
      assert.match(String(url),/\/lang\/ar\.json$/)
      return {ok:true,json:async()=>dict}
    }
    assert.ok(await setLanguage('ar',{save:false}))
    const s=await loadStudio(prefs)
    assert.ok(await setLanguage('ar',{save:false}))
    publish(s)
    const rail=s.$('observer-inspector')
    assert.equal(document.documentElement.dir,'rtl')
    assert.equal(rail.style.width,'232px')
    assert.match(rail.textContent,/Last operation reported success قراءة Last operation reported success/)
    assert.match(rail.textContent,/Build recorded قراءة Build recorded/)
    assert.match(rail.textContent,/room.h.minds\[n\].tasks\[\].{state,status,must,at}/)
    // This stand-in has no font engine. Assert the actual CSS contract on all
    // children of the scrollport, including long unspaced paths and RTL labels.
    assert.match(css,/\.observer-telemetry \*\{min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere/)
    assert.match(css,/\.observer-telemetry[^{}]*\{[^}]*overflow:auto;overscroll-behavior:contain/)
    assert.match(css,/\.observer-telemetry :is\(li,dl>div\)\{[^}]*flex-wrap:wrap/)
    assert.doesNotMatch(css,/observer-(?:telemetry|value|badge|source)[^{}]*\{[^}]*(?:overflow:hidden|line-clamp|nowrap|ellipsis)/)
    for(const value of rail.querySelectorAll('.observer-value'))assert.equal(value.getAttribute('dir'),'auto')
  }finally{await setLanguage('en',{save:false})}
})

test('Opt-in strip reports viewer picture intervals, including a slow draw, without a world tick',async()=>{
  const s=await loadStudio(prefs),{room,$,frame}=s
  publish(s)
  const trace=$('observer-diagnostics').querySelector('.observer-trace')
  frame(100);frame(100)
  assert.match(trace.textContent,/pictures\/s.*Time between viewer pictures · 100 ms.*Live.*2 \/ 2 reporting/)
  assert.equal(trace.querySelector('.observer-lamp').getAttribute('data-link'),'live')
  assert.match(trace.querySelector('path').getAttribute('d'),/^M/)
  frame(37481.8)
  assert.match(trace.textContent,/Time between viewer pictures · 37,481.8 ms/)
  assert.doesNotMatch(trace.textContent,/Tick|0 pictures\/s/)
  room.s.paused=true
  $('observer-inspector-readings').querySelector('button').click()
  frame(125)
  assert.match($('observer-identity').textContent,/World paused.*Display frozen/)
  assert.deepEqual(s.sent,[])
})

test('1440 × 900 with both Studio panels uses an edge rail and content-height Layers',async()=>{
  const s=await loadStudio({observer:{...prefs.observer,dock:true}})
  const {$,frame}=s
  $('world').box=s.hud().box=box(226,89,834,708)
  $('cams').box=box(440,102,304,42)
  frame();publish(s)
  const rail=$('observer-inspector').style
  assert.ok(parseFloat(rail.height)>400)
  assert.ok(parseFloat(rail.left)>=834*.825)
  assert.ok(parseFloat(rail.left)+parseFloat(rail.width)<=834)
  s.layers().focus();s.layers().click();frame()
  assert.equal(document.activeElement,$('observer-options').querySelector('[aria-controls=observer-labels]'))
  assert.equal($('observer-options').style.height,'auto')
})

test('no packet, sleep and away survive switching on, selection and stale data',async()=>{
  const s=await loadStudio({observer:{enabled:false,dock:false}})
  const {$,frame,room,callbacks}=s
  s.master().click();frame()
  assert.match($('observer-identity').textContent,/No packet seen yet/)
  s.master().click()
  room.s.engine={ready:false}
  room.s.people.Leo={...room.s.people.Leo,residentId:'leo',asleep:true,face:{blink:true}}
  room.s.people.Nia={...room.s.people.Nia,residentId:'nia',away:true}
  room.s.events=[{who:'Leo',residentId:'leo',kind:'cook',at:12}]
  callbacks.snapshot(room.s)
  frame(3100);s.master().click();frame();s.choose('leo');frame()
  assert.match($('observer-identity').textContent,/No mind connected.*Stale since 3 s/)
  assert.match($('observer-inspector').textContent,/Stale since 3 s.*cook recorded/)
  assert.match($('observer-field-state').parentElement.textContent,/Asleep.*Stale · 3 s/)
  assert.match($('observer-field-face').parentElement.textContent,/Blink cue enabled/)
  assert.match($('observer-identity').querySelector('[data-resident=nia]').textContent,/Away/i)
  s.choose('nia');frame(250)
  assert.match($('observer-field-state').parentElement.textContent,/Away/)
  assert.deepEqual(s.sent,[])
})
