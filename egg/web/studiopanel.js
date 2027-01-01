import {isMessage,localize,msg} from './lang.js'
// Studio-only navigation. Every command reuses a control or the same worker message.
import {$,h,text,button,icon,group,note,row,sure} from './ui.js'
import {uncover} from './subpages.js'
import {landmarks,stations,boardSpots,lots} from './places.js'
import {nameOf} from './panels.js'
import {kinds} from './grid.js'
import {blockLabel} from './blockkit.js'
import {machines,spawnable} from './kits.js'
import {commandTarget,filterCommands} from './panel-nav.js'

const strokes={
  find:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  layout:'M3 4h18v16H3zM9 4v16M15 4v16', more:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  samples:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',camera:'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  dress:'M8 4a4 4 0 0 0 8 0l6 4-3 4-2-1v10H7V11l-2 1-3-4z',
  music:'M9 17V6l11-3v13M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 16a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
  animal:'M12 12c-3 0-5.5 3-5.5 5.5 0 2 1.6 2.5 3 2.5h5c1.4 0 3-.5 3-2.5 0-2.5-2.5-5.5-5.5-5.5zM6.5 9.5a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0M11 6a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0M16 6a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0M20.5 9.5a1.5 2 0 1 1-3 0 1.5 2 0 1 1 3 0',
  screen:'M3 4h18v12H3zM8 20h8M12 16v4',
  phone:'M6 2h12v20H6zM11 18h2',arena:'M3 5h18v14H3zM12 5v14M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
export function glyph(id){
  const node=icon(strokes[id]?'chat':id)
  if(strokes[id])node.firstChild.setAttribute('d',strokes[id])
  return node
}
export const portrait=n=>h('span.face',{'data-face':n==='Leo'||n==='Nia'?n:'', 'aria-hidden':'true'},n[0])
const directions=[msg('north'),msg('northeast'),msg('east'),msg('southeast'),msg('south'),msg('southwest'),msg('west'),msg('northwest')]
export function focusOf(p,m){
  const g=p?.face?.gaze
  return g?.peer||g?.label||m?.focus?.name||m?.see|| (g?.point?msg('A point in the world'):Number.isFinite(p?.yaw)?
    msg('Facing {direction}',{direction:directions[(Math.round(p.yaw*4/Math.PI)%8+8)%8]}):msg('Focus unknown'))
}
const builtins=[
  ['Talk','chat',true,true,'Orbit'],['Build','build',false,true,'Top'],
  ['Stream','stream',true,true,'Live'],['Film','stage',false,false,'Live']
].map(([name,panel,crew,side,view])=>({name,panel,crew,side,view}))
const hints={
  chat:'conversation events said done orders',person:'people residents body face goals notebook memory voice look outfit hair tasks',stage:'perform lighting scene dance',
  settings:'preferences sound volume language save keyboard quality shortcuts reset',stream:'OBS live broadcast captions chat votes goals requests viewer link replay themes alerts',
  world:'sky lights weather time place town door land flag',things:'machine gadget parts workbench radio pantry',code:'desktop computer files programs Python games',computers:'Linux Arch desktop terminal drive',
  build:'blocks printer shapes materials',mind:'load model LM memory GPU RAM local Vast cloud provider switch reconnect',boards:'draw paint album'
}
const norm=v=>String(v).toLowerCase().trim()
export function matches(items,q){
  return filterCommands(items,q)
}
const commandKinds={Studio:msg('Studio'),Panel:msg('Panel'),Tool:msg('Tool'),Layout:msg('Layout'),Camera:msg('Camera'),
  Inside:msg('Inside'),Speed:msg('Speed'),Message:msg('Message'),Resident:msg('Resident'),Place:msg('Place'),Object:msg('Object'),
  Broadcast:msg('Broadcast'),Build:msg('Build'),Block:msg('Block'),Gadget:msg('Gadget'),Machine:msg('Machine'),
  'Current panel':msg('Current panel'),'World editor':msg('World editor')}
export function installStudio(app,panels,{show,shut,clean,phone,materials,residentMenu,menuFor}){
  const {room,prefs}=app
  const dialog=h('dialog.studio-box',{'aria-label':msg('Studio commands')})
  document.body.append(dialog)
  const close=()=>dialog.close()
  dialog.addEventListener('cancel',event=>{event.preventDefault();close()})
  const exit=()=>button(icon('close'),close,'icon',{title:msg('Close'),'aria-label':msg('Close')})
  function display(title,...body){
    document.exitPointerLock?.()
    dialog.replaceChildren(row(h('h2.grow',null,title),exit()),...body)
    if(!dialog.open)dialog.showModal()
  }
  const save=()=>prefs.layouts=Array.isArray(prefs.layouts)?prefs.layouts:[]
  const list=()=>[...builtins,...save()]
  function apply(layout){
    close();clean(false)
    if(prefs.crew!==!!layout.crew)$('toggleCrew').click()
    show(layout.panel);shut(!layout.side)
    if(['Orbit','Top','Live','Stage','Scope'].includes(layout.view)||room.s.minds[layout.view])app.look(layout.view)
    app.scene.track(layout.follow&&room.s.minds[layout.follow]?layout.follow:null);app.refresh()
    localize($('layouts'),msg('Current layout: {name}. Switch or save a layout.',{name:builtins.includes(layout)?msg(layout.name):layout.name}),'title')
  }
  function layouts(){
    const input=h('input',{placeholder:msg('Name this layout'),maxLength:30,required:true,'aria-label':msg('Layout name')})
    const form=h('form.row',null,input,h('button.main',null,msg('Save')))
    form.onsubmit=e=>{
      e.preventDefault()
      const name=input.value.trim()
      if(!name||list().some(l=>norm(l.name)===norm(name))){input.setCustomValidity(msg('Choose a new name.'));input.reportValidity();return}
      save().push({name,panel:prefs.panel,crew:prefs.crew,side:prefs.side,view:app.view,follow:app.scene.following})
      app.keep();layouts()
    }
    input.oninput=()=>input.setCustomValidity('')
    display(msg('Layouts'),h('div.layout-grid',null,builtins.map(l=>button([icon(({Talk:'chat',Build:'build',Film:'flag',Stream:'stream'})[l.name]),msg(l.name)],()=>apply(l)))),
      note(msg('Save the open panel, sidebars and camera mode on this PC.')),form,
      h('div.saved-layouts',null,save().map(l=>row(button(l.name,()=>apply(l),'grow'),sure(msg('Delete'),()=>{prefs.layouts=save().filter(r=>r!==l);app.keep();layouts()})))))
  }
  $('layouts').replaceChildren(glyph('layout'),h('span',null,msg('Layouts')));$('layouts').onclick=layouts
  const pages=[
    [msg('Meet the residents'),msg('Choose a face for their plans and senses. Double-click to follow them.')],
    [msg('Move the camera'),msg('Drag to orbit, right-drag to pan and scroll to zoom. Press H for a clean picture.')],
    [msg('Talk or direct'),msg('Ask leaves them a choice. Order gives a direct instruction. Choose one person for Private.')],
    [msg('Find anything'),msg('Press Ctrl K for tools and places. Save your workspace in Layouts.')]
  ]
  function tour(i=0){
    if(!prefs.crew)$('toggleCrew').click()
    const done=()=>{prefs.toured=true;app.keep();$('guide').replaceChildren()}
    $('guide').replaceChildren(h('small',null,msg('Studio tour · {current} / {total}',{current:i+1,total:pages.length})),h('strong',null,pages[i][0]),note(pages[i][1]),
      row(button(i===3?msg('Finish'):msg('Next'),()=>i===3?done():tour(i+1),'main'),button(msg('Skip'),done,'bare')))
  }
  function help(){
    display(msg('Studio help'),button(msg('Take the short tour'),()=>{close();tour()},'main'),
      ...pages.map(([title,help])=>group(title,note(help))),row(button(msg('Keyboard shortcuts'),()=>{close();jump('settings','Keys')}),button(msg('Model and memory'),()=>{close();show('mind')})))
  }
  $('help').onclick=help
  if(!prefs.toured&&prefs.crew)tour()
  function jump(id,title){
    show(id)
    const g=[...$('panel').querySelectorAll('h3[data-en-label]')].find(n=>norm(n.dataset.enLabel).startsWith(norm(title)))?.parentElement
    if(g){uncover(g);g.scrollIntoView({block:'start'});g.tabIndex=-1;g.focus({preventScroll:true})}
  }
  function commands(){
    const items=[],s=room.s
    const add=(name,kind,run,tags='',id)=>items.push({id,name,kind,run,index:norm([name,kind,commandKinds[kind],isMessage(name)?name.english:'',tags].join(' '))})
    const press=(id,label)=>add(msg(label),'Studio',()=>$(id).click())
    for(const [id,label] of panels.list)add(msg(label),'Panel',()=>show(id),hints[id],id)
    for(const [id,label,,,keywords] of panels.extra)if(!['phone','materials'].includes(id))add(msg(label),'Tool',()=>show(id),keywords,id)
    for(const l of list())add(builtins.includes(l)?msg(l.name):l.name,'Layout',()=>apply(l))
    for(const [id,t] of Object.entries({layouts:'Save layout',help:'Help and tour',join:'Add residents',toggleCrew:'Show or hide residents',door:'Lock or open door',sound:'Toggle sound',stopAll:'Stop everyone',freeAll:'Set everyone free',mic:'Microphone',quit:'Save and close'}))press(id,t)
    add(msg('Phone'),'Tool',phone,'messages');add(msg('Materials'),'Tool',materials,'surfaces finishes')
    add(msg('Show or hide controls'),'Studio',()=>clean(!document.body.classList.contains('clean')),'film hide H')
    add(msg('Type a message'),'Studio',()=>$('say').focus(),'talk chat')
    add(msg('Undo block edit'),'Build',()=>room.send('block','undo'),'ctrl z')
    add(msg('Redo block edit'),'Build',()=>room.send('block','redo'),'ctrl y')
    add(msg('Save now'),'Studio',()=>room.send('save'))
    for(const [id,labels] of Object.entries({settings:['Language','Motion memory','Keys','Sound in this window','Speaking to them','Energy and focus','Start over','This window'],world:['Door of the Egg','Time','Weather','Lights in the Egg','Go to','Flag','Land'],stream:['On screen','Twitch chat','Requests','Votes','Goal'],build:['Flying printer','Free shapes','Ready machines'],things:['Drop a gadget','Pantry','Loose things'],code:['Files','Chips in the world'],mind:['Memory limits',app.mindMode==='providers'?'Model selection':'Your LM Studio models']})){
      for(const label of labels)add(msg(label),id,()=>jump(id,label))
    }
    for(const [sel,kind] of [['#cams','Camera'],['#tools','Tool'],['#body','Inside'],['#pace','Speed'],['#manner','Message'],['#panel','Current panel']]){
      if(sel==='#body'&&!room.h.inside)continue
      for(const b of document.querySelector(sel).querySelectorAll('button:not(:disabled)')){
        if(b.closest('.mind-picker,.mind-live'))continue
        const label=b.textContent.trim()||b.title||b.getAttribute('aria-label')
        if(label&&b.checkVisibility())add(label,kind,()=>b.click(),b.title)
      }
    }
    for(const entry of panels.controls?.({person:'Resident'})||[])
      add(entry.section?entry.label+' · '+entry.section:entry.label,entry.panelLabel,()=>panels.openControl(entry,show),entry.index)
    for(const n of Object.keys(s.minds||{})){
      add(n,'Resident',()=>app.select(n),'inspect')
      add(msg('Follow {name}',{name:n}),'Camera',()=>app.follow(n))
      add(msg('See through {name}’s eyes',{name:n}),'Camera',()=>app.look(n))
      add(msg('Private message to {name}',{name:n}),'Resident',()=>app.draft(n))
      for(const [label,run] of residentMenu(n)[1])if(!['Open','Follow with the camera','See through their eyes'].includes(isMessage(label)?label.english:label)){
        add(msg('{action} · {name}',{action:label,name:n}),'Resident',run)
      }
      for(const title of ['Focus','Face','Relations','Manage','Orders and plans','Body','Inner life','Notebook','Life so far','Voice','Look','Hands','Character','Own moves'])add(msg('{name} · {section}',{name:n,section:msg(title)}),'Resident',()=>{app.select(n,false);panels.residentSection(title)})
    }
    function location(label,p,kind='Place',tags=''){
      if(Number.isFinite(p?.x)&&Number.isFinite(p.z))add(label,kind,()=>app.goTo(p.x,p.z,kind==='Place'?10:5,p.y||0),tags)
    }
    location('The Egg',{x:0,z:0})
    for(const [k,p] of Object.entries(landmarks))location(k,p,'Place',p.about)
    for(const [k,p] of Object.entries(stations))location(k,p[0])
    for(const b of boardSpots)location(b.name,b)
    for(const b of s.world||[])location(b.name||b.title||msg('Building'),lots[b.lot]||b)
    for(const [id,p] of Object.entries(s.items||{})){
      location(nameOf(id),p,'Object',id)
      for(const [label,run] of menuFor({kind:'item',id})[1])add(msg('{action} · {name}',{action:label,name:nameOf(id)}),'Object',run,id)
    }
    for(const t of [...s.things||[],...s.forms||[]])location(t.name||t.shape||String(t.id),{...t,...s.gear?.[t.id]},'Object',t.id)
    for(const title of ['Start','Live','Break','End','Replay last 8 s','Copy upright link','Mint','Ice','Amber']){
      add(msg(title),'Broadcast',()=>{show('stream');[...$('panel').querySelectorAll('button[data-en-label]')].find(b=>b.dataset.enLabel===title)?.click()},'stream screen theme')
    }
    for(const [name,op] of [[msg('Undo world edit'),'undo'],[msg('Redo world edit'),'redo']])add(name,'World editor',()=>{show('editor');app.editorReplay?.(op)})
    for(const k in kinds)add(blockLabel(k),'Block',()=>{app.brush.block=k;app.brush.data=0;show('build');app.arm({kind:'build'})})
    for(const k in spawnable)add(spawnable[k].name||k,'Gadget',()=>app.arm({kind:'spawn',name:k}))
    add(msg('Place console props'),'Tool',()=>room.send('thing','spawn','console set'),'tv game rig')
    add(msg('Install light meter…'),'Tool',panels.installMeter,'meter lamp lux')
    add(msg('Install console from placed props…'),'Tool',panels.installConsole,'tv game rig')
    for(const k in machines)add(machines[k].name||k,'Machine',()=>app.arm({kind:'stamp',name:k}))
    return items
  }
  function search(){
    const input=h('input',{placeholder:msg('Search actions, people, places and things'),autocomplete:'off','aria-label':msg('Search commands')})
    const results=h('div.results',{role:'listbox',id:'choices'}),all=commands(),count=h('small',{role:'status'})
    let found=[],i=0
    const go=k=>{
      const target=found[k]||commandTarget(found,input.value)
      if(target){close();target.run()}
    }
    function draw(){
      const start=Math.floor(i/9)*9
      results.replaceChildren(...found.slice(start,start+9).map(({name,kind},j)=>button([h('span',null,name),h('small',null,commandKinds[kind]||msg(kind))],()=>go(start+j),'',{role:'option',id:'result'+j,'aria-selected':String(j+start===i),tabindex:-1})))
      if(!found.length)results.append(note(msg('No match. Try a shorter name or a tool.')))
      text(count,found.length?msg('{current} of {total}   ·   ↑ ↓ choose   ·   Enter open   ·   Esc close',{current:i+1,total:found.length}):msg('No results'))
      if(found.length)input.setAttribute('aria-activedescendant','result'+(i-start))
      else input.removeAttribute('aria-activedescendant')
    }
    input.oninput=()=>{found=input.value.trim()?matches(all,input.value):['Resident','Layout','Place','Camera','Tool','Speed','Message','Studio','Object'].flatMap(k=>all.find(o=>o.kind===k)||[]);i=0;draw()}
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();go(i);return}
      const step={ArrowDown:1,ArrowUp:-1,PageDown:9,PageUp:-9}[e.key]
      if(step&&found.length){e.preventDefault();i=(i+step+found.length)%found.length;draw()}
    }
    display(msg('Find in studio'),input,results,count)
    input.oninput();input.focus()
  }
  $('find').prepend(glyph('find'));$('find').onclick=search
  addEventListener('keydown',e=>{
    if(app.observerEvent?.(e))return
    if(!room.live||e.target.hasAttribute?.('data-pc-input')||document.querySelector('dialog[open]'))return
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();e.stopImmediatePropagation();search()}
    if(e.key==='?'&&!e.target.matches('textarea,input,select')){e.preventDefault();help()}
  },true)
  let previous=''
  return function health(){
    const s=app.status(),gpu=s?.memory?.gpu,damaged=room.h.damaged?.length||0
    const near=gpu&&gpu.used>=.9*s.memory.vramLimit
    const key=[damaged,near,s?.ready,s?.demo,room.h.saved==='Save failed'].join()
    if(key===previous)return
    previous=key
    const cards=[]
    const alert=(label,action,fn,missing=false)=>cards.push(h(missing?'section.missing-model':'section',null,note(label),button(action,fn,'bare')))
    if(room.h.saved==='Save failed')alert(msg('Save failed. Keep the studio open.'),msg('Try saving again'),()=>room.send('save'))
    if(damaged)alert(msg('{count} damaged entries kept aside.',{count:damaged}),msg('Review'),()=>display(msg('Save recovery'),note(msg('The affected entries are set aside. Keep the original backup before resetting anything.')),...room.h.damaged.map(k=>note(String(k))),button(msg('Open save controls'),()=>{close();jump('settings','Save')})))
    if(near)alert(msg('GPU memory near limit.'),msg('Use light graphics'),()=>{app.graphics.step('low');app.toast(msg('Light graphics enabled in this window.'))})
    if(s&&!s.ready)alert(s.demo?msg('Demo mode is active.'):msg('Residents need a model to think.'),msg('Choose a model'),()=>show('mind'),true)
    $('health').replaceChildren(...cards)
  }
}
