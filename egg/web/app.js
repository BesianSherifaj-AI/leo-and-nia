import {createSeatStatus} from './seat-status.js'
import {publicView} from './public-view.js'
import {isDay} from './sky-phase.js'
// The host's studio: the world in the middle, residents on the left, every control on the
// right and the tools of a god below. Nothing here runs the world. It only sends requests.
import {installStudio,portrait,focusOf,glyph} from './studiopanel.js'
import {extendPanels} from './inspectorpanel.js'
import {carKey,carFrame} from './vehiclehost.js'
import {materialPanel} from './materialpanel.js'
import {connect} from './remote.js'
import {createSceneAsync} from './scene.js'
import {people} from './picture-entry.js'
import {startStudioBodies} from './early-body.js'
import {watchViewer} from './recorder.js'
import {stageShot} from './stagecast.js'
import {arenaShot} from './arenaStream.js'
import {createDirector,lensOf} from './director.js'
import {createSound} from './sound.js'
import {createFloor} from './voicefloor.js'
import {voiceOffer} from './voiceoffer.js'
import {curtain} from './curtain.js'
import {carrySpot} from './item-placement.js'
import {blockReplayShortcut} from './block-history.js'
import {mindState,orderHelp} from './mind-picker.js'
import {createPanels,nameOf} from './panels.js'
import {hostFilesPanel} from './hostfilespanel.js'
import {computerView} from './computerview.js'
import {$,h,text,button,icon,cap,field,fill} from './ui.js'
import {blockLabel} from './blockkit.js'
import {kinds,dirs,B} from './grid.js'
import {spawnable,machines,machineSize,standsOnTop} from './kits.js'
import {boardSpots} from './places.js'
import {createHud} from './hud.js'
import {createObserver,observerError} from './hud/index.js'
import {observerEvent} from './hud/input.js'
import {createPictureGate} from './picture-gate.js'
import {bindLiveMic,createMic} from './mic.js'
import {openWords} from './micguard.js'
import {checkForm,frameOf} from './forms.js'
import {Vector3} from './vendor/three.module.min.js'
import {resolveGraphics,startQuality,createGraphics,readGraphics,adopt,sizes as quality} from './graphics.js' // dock
import {graphicsPanel} from './graphicspanel.js'
import {createLayout,createRefreshGate} from './layout.js'
import {saveMessage,showSaveWarning,closeFailure} from './save-status.js'
import {clearMessage,dateMessage,languagePicker,localize,msg,startLanguage} from './lang.js'
import {watchBar} from './topfit.js'
import {activityText,drawingText} from './activitylabels.js'
import {arrowTarget,fitText,navigationMap,rememberPanel} from './panel-nav.js'
import {createPixelController,viewerBuffer} from './render29/pixel-controller.js'
import {stopping,stopTargets} from './spoken.js'
import {createSpokenLine} from './spokenline.js'
import {createSpokenSend} from './spokensend.js'
import {stepPreference} from './step-camera.js'

void startLanguage()
$('language').append(languagePicker())
const box=(kind,k,v)=>{try{return v===undefined?kind.getItem(k):kind.setItem(k,v)}catch{return null}}
// The key arrives in the address fragment, which browsers never send anywhere.
const key=location.hash.slice(1)||box(sessionStorage,'studio')||''
box(sessionStorage,'studio',key);history.replaceState(null,'','/')
const prefs={thirdPerson:box(localStorage,stepPreference('studio'))==='true',quality:'mid',tags:true,master:.9,voice:1,piano:.8,effects:.7,music:0,panel:'chat',crew:true,side:true,speech:'',sayNow:true,liveMic:false,liveMicDelay:0,guiRepair:false}
try{Object.assign(prefs,publicView('preferences',JSON.parse(box(localStorage,'egg')||'{}')))}catch{}
prefs.liveMic=false // The microphone opens only by a click in this window, even if an old setting says true.
prefs.guiRepair=prefs.guiRepair===true
if(prefs.guiRepair)document.documentElement.dataset.gui='2'

let mindMode='pending',status=null,view='Orbit',loading=false,room,toastTimer
const toast=m=>{text($('toast'),m);$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),4200)}
startStudioBodies({'X-Room-Key':key})
let repaint=true,editing=false,brakes=true
function redraw(){repaint=true}
const dockActiveWorld=readGraphics(prefs).world // dock
const building=createSceneAsync($('world'),(...a)=>picked(...a),false,null,{quality:startQuality(prefs),people,studioBodies:true,ratio:1.5,pixels:2_600_000,redraw,assetHeaders:{'X-Room-Key':key},observerEvent,observerActive:()=>!!observerFrame,hover:e=>{mouse=e}})
const shown=curtain(building,()=>room?.s,$('stage'))
const scene=await building
const pixelController=createPixelController()
let pixelBase=quality[prefs.quality]||quality.mid
const director=createDirector(),sound=createSound(key,{music:0},createFloor('studio'))
// The lips of the realistic bodies follow the voice that is really playing.
scene.hear(sound.mouth)
let mouse=null

// ---------- What the panels may use ----------
const app={
  observerEvent,
  who:null,tool:{kind:'select'},brush:{block:'red',data:0,face:'away',shape:'one',high:3,corner:null},form:{shape:'box',w:2,h:1,d:1,turn:0,tilt:0,roll:0,color:'cream',mat:'plain'},prefs,toast,
  get room(){return room},
  eggPc:'leo',pickEggPc(pc,switchInput=true){app.eggPc=pc;if(switchInput)room.send('pcInput',pc,'egg');show('code')},
  scene,get view(){return view},
  keep(){
    const saved=publicView('preferences',prefs)
    try{
      const record=JSON.parse(localStorage.getItem('egg'))
      if(record&&Object.hasOwn(record,'observer'))saved.observer=record.observer
    }catch{}
    box(localStorage,'egg',JSON.stringify(saved))
    observe('dockPage') // dock
  },
  layoutRepair(){if(prefs.guiRepair===true)document.documentElement.dataset.gui='2';else document.documentElement.removeAttribute('data-gui');app.keep();layout.apply(false)},
  async copyStream(options={}){
    if(!status?.liveUrl)return toast(msg('The stream link is not ready yet.'))
    const url=new URL(status.liveUrl,location.origin)
    if(url.origin!==location.origin||url.pathname!=='/live')return toast(msg('The local viewer address has changed. Reopen this window.'))
    for(const [k,v] of Object.entries(options))url.searchParams.set(k,v)
    try{await navigator.clipboard.writeText(url.href);toast(msg('Link copied. Paste it into a browser source.'))}
    catch{toast(msg('Clipboard unavailable. Allow clipboard access for this local window and try again.'))}
  },
  status:()=>status,loading:()=>loading,poll,switchMind,
  get mindMode(){return mindMode},
  get mindEpoch(){return mindEpoch},
  focusChat(){if(layout.state('side')==='full')shut(true);$('say').focus()},
  openVoices(){show('voices')},
  openGraphics(){show('graphics')},
  voiceClipURL:id=>'/voice/'+encodeURIComponent(id)+'.wav?k='+encodeURIComponent(key),
  tone(n){const l=room?.s.cast?.[n]?.look;return n==='You'?'#7d97e0':l?.tag||l?.shirt||'#7d97e0'},
  select(n,open=true){app.who=n;scene.select(n);if(!$('say').value.trim()){if(n)$('to').value=n;else if(!['','everyone'].includes($('to').value))$('to').value='';secret()}if(open&&(n||current==='person'))show('person');else if(current==='person')show('person');refresh();observe('follow',n)},
  renamed(old,name){if(app.who===old){app.who=name;setTimeout(()=>app.select(name),700)}},
  draft(n){
    const message=$('say')
    if(message.value.trim()&&!(n&&$('private').checked&&!$('to').value)){
      toast(msg('Finish the current draft before starting a new one.'))
      return message.focus()
    }
    if(n&&!Object.hasOwn(room.s.minds,n))return toast(msg('That resident has left.'))
    if(n)app.select(n,false)
    $('to').value=n||'everyone'
    $('private').checked=!!n
    draftOwner=recipientId();secret();message.focus()
  },
  canSendChat,setManner,
  cancelDraft(n){
    if(!$('private').checked||$('to').value===n)$('command').cancelPending()
  },
  stop(n){app.cancelDraft(n);room.send('stop',n)},
  order(words,quick=false,delayed=false){
    if(words==='Stop')return app.stop($('to').value||'everyone')
    if(!canSendChat())return false
    const to=$('to').value
    if(($('private').checked||to&&to!=='everyone')&&!Object.hasOwn(room.s.minds,to)){toast(msg('Choose a resident for this private message.'));return false}
    const sent=room.send('chat',$('private').checked?to:'Room',words,to||undefined,manner(),...(delayed?[stopClock()]:[]))
    if(sent&&quick)$('command').cancelPending()
    if(sent!==false)liveMic.talked()
    return sent
  },
  arm(tool){app.tool=tool;app.brush.corner=null;hint();refresh()},
  carry(what){app.arm({kind:'carry',what,back:app.tool.kind==='move'?'move':'select'})},
  bring(n){const p=room.s.people.You,at=room.h.inside?{x:p.x+Math.sin(p.yaw)*1.4,z:p.z-Math.cos(p.yaw)*1.4,y:p.y}:{x:scene.focus.x,z:scene.focus.z};room.send('resident','teleport',n,at)},
  look,follow(n){look('Orbit');scene.track(scene.following===n?null:n);cams()},
  goTo(x,z,far=11,y=0,angle){look('Orbit');scene.lookAt(x,z,far,y,angle);cams()},
  goToLandmark(x,z,far){
    const result=scene.goToLandmark(x,z,far)
    if(result==='busy')return toast(msg('The world is still loading.'))
    look('Orbit');if(result==='blocked')toast(msg('No clear angle found. Using the usual view.'));cams()
  },
  frameBody(name){
    const result=scene.frameBody(name)
    if(result==='busy')return toast(msg('The world is still loading.'))
    if(result==='nothing')return toast(msg('That resident is not in view.'))
    look('Test');if(result==='blocked')toast(msg('No clear angle found. Using the usual view.'))
  },
  join:joinBox,
  hudNames:()=>!!observerDraw,
  async load(arg){
    if(mindMode!=='legacy'||!status||loading||!room.live)return
    const epoch=mindEpoch
    cancelPoll();loading=true;refresh()
    mindText(arg?msg('Loading the model…'):msg('Unloading the model…'))
    try{if(arg)await room.api('model',arg);else await room.api('unload')}
    catch(e){if(epoch===mindEpoch)toast(e.message)}
    finally{if(epoch===mindEpoch){loading=false;await poll()}}
  },
  quality(){
    if(adopt(prefs))app.keep()
    const g=resolveGraphics(prefs)
    pixelBase=g.base;brakes=g.auto;pixelController.reset()
    scene.setQuality(...g.base,g.surfaces);viewerBuffer(scene,g.base[0],g.base[1],1)
    redraw()
    return scene.picture?.choose(g.picture,tellDetail)??{ok:true}
  },
  volumes(){for(const k of ['voice','piano','effects','music'])sound.set(k,prefs[k]);sound.set('master',$('sound').getAttribute('aria-pressed')==='true'?prefs.master:0)},
  liveMicrophone(on){liveMic.set(on)},
  liveMicSends:true,
  liveMicDelay(value){if(value===0)parkLive('Press Send.');liveMic.delay(value)},
  refresh:()=>refresh()
}
let observer, observerFrame, observerDraw
function stopObserver(error){
  observerFrame=observerDraw=null
  try{
    if(observer)observer.stop(error)
    else observerError($('help'),error)
  }catch{}
}
function observe(method,...args){
  try{return observer?.[method](...args)}
  catch(error){stopObserver(error)}
}
try{
  observer=createObserver({root:$('observer'),canvas:$('world'),before:$('help'),
    controls:()=>{
      const eyes=$('hud')
      const stage=$('stage')
      return [$('top'),$('crew'),$('side'),$('guide'),$('menu'),$('toast'),$('cover'),
        ...document.querySelectorAll('.layout-edge,dialog'),
        ...Array.from(stage.children).flatMap(node=>node.matches('.stage-grips')?Array.from(node.children):
          ['world','observer','dock','hud'].includes(node.id)?[]:[node]),
        ...$('dock').children,...(eyes.hidden?[]:eyes.querySelectorAll('.eye-toggle,.eye-details,.left,.right,.mind'))]
    },
    controlRoots:[document.body,$('stage'),$('dock'),$('hud')],
    storage:localStorage,redraw,state:()=>room?.s,
    dockWindow:()=>({prefs,view,following:view==='Orbit'?scene.following:null,who:app.who,brush:app.brush,form:app.form,clean:document.body.classList.contains('clean'),speaker:$('sound').getAttribute('aria-pressed')==='true',recipient:$('to').value,pinned:status?.pinned,crew:layout.state('crew'),side:layout.state('side'),picture:scene.picture?.info?.()}), // dock
    dockStudio:()=>({settings:panels?.make.settings,graphics:app.graphics,picture:()=>scene.picture?.info?.(),activeWorld:()=>dockActiveWorld,namesOverridden:()=>!!observerDraw,layout, // dock
      clean:{get:()=>document.body.classList.contains('clean'),set:clean}, // dock
      sound:{get:()=>$('sound').getAttribute('aria-pressed')==='true',set:on=>{if(on!==($('sound').getAttribute('aria-pressed')==='true'))$('sound').onclick()}}, // dock
      show:id=>{if(!Object.hasOwn(panels.make,id)||!room?.live)return null;show(id);return $('panel')}}), // dock
    dockRelease:()=>releaseInputs(), // dock
    picture:()=>scene.observerPicture(),connection:()=>room,renderer:()=>scene.picture?.info?.(),
    setFrame:(frame,draw)=>{observerFrame=frame;observerDraw=draw}})
}catch(error){
  // A failed mount cannot prevent Studio from starting.
  stopObserver(error)
}
function tellDetail(asked,drawn){toast(msg('Picture detail ×{asked} does not fit this window. Drawn at ×{drawn}.',{asked,drawn}))}
app.graphics=createGraphics({prefs,save:()=>app.keep(),apply:()=>app.quality()})
let panels,health
// ---------- Frame of the page ----------
let current=null
const layout=createLayout({prefs,keep:app.keep,scene,observerEvent,getPanel:()=>$('panel'),getActivePanel:()=>current,onSide:on=>panels?.visible(on&&room.live)})
function show(id,reveal=true){
  if(!Object.hasOwn(panels.make,id))id='chat'
  const root=$('panel'),full=layout.state('side')==='full'
  if(id!==current)layout.settings(root,false)
  current=id;rememberPanel(prefs,id,app.keep)
  for(const b of $('tabs').querySelectorAll('button[role=tab]')){
    const selected=String(b.value===id||b.value==='more'&&(panels.nested.includes(id)||panels.extra.some(t=>t[0]===id)))
    if(b.getAttribute('aria-selected')!==selected)b.setAttribute('aria-selected',selected)
    if(selected==='true')root.setAttribute('aria-labelledby',b.id)
  }
  if(root.dataset.id!==id)root.dataset.id=id
  if(room.live)panels.open(id,root)
  if(reveal&&layout.state('crew')==='full')layout.set('crew','normal')
  if(reveal)layout.set('side',full?'full':'normal')
  layout.apply(false)
  panels.visible(layout.visible('side')&&room.live)
  syncDirecting()
}
function shut(on){layout.set('side',on?'closed':'normal')}
$('toggleCrew').append(icon('crew'));$('toggleCrew').onclick=()=>layout.toggle('crew')
const paces=[['0',[icon('pause'),h('span',null,msg('Pause'))],'Pause or resume time (Space)'],['1','1×','Normal time'],['3','3×','Three times as fast'],['10','10×','Ten times as fast']]
for(const [v,t,title] of paces)$('pace').append(button(t,()=>{if(v==='0')return room.send('pause',!room.s.paused);if(room.s.paused)room.send('pause',false);room.send('setting','speed',Number(v))},'',{value:v,title:msg(title)}))
const paceStatus=h('small.pace-status',{id:'pace-status'})
$('pace').append(paceStatus)
$('toolbarStop').onclick=()=>$('stopAll').click()
$('mind').onclick=()=>show('mind')
const output=button([icon('stream'),h('span',null,msg('Stream'))],()=>show('stream'),'bare',{id:'output',title:msg('Connected stream windows on this PC. Open broadcast controls.')})
$('brand').after(output)
const stopBarFit=watchBar($('top'))
function speaker(on){$('sound').replaceChildren(icon(on?'sound':'mute'));$('sound').setAttribute('aria-pressed',on);localize($('sound'),on?msg('Sound on'):msg('Sound off'),'aria-label')}
speaker(false);$('sound').style.cssText='background:none;color:inherit';$('sound').onclick=()=>{const on=$('sound').getAttribute('aria-pressed')!=='true';speaker(on);if(on)sound.start();app.volumes();observe('dockPage')} // dock
let closing=false
const saveWarning=h('div',{id:'saveWarning',role:'alert',hidden:true})
document.body.append(saveWarning)
$('quit').onclick=()=>{
  if(!room.send('quit'))return toast(msg('Not connected right now.'))
  closing=true;text($('coverText'),msg('Saving…'));$('cover').className=''
}

// ---------- Residents ----------
$('join').onclick=()=>app.join()
$('stopAll').onclick=()=>{$('command')?.cancelPending();if(room.send('stop','everyone'))toast(msg('Stopped: {names}',{names:Object.keys(room.s?.minds||{}).join(', ')}))};$('freeAll').onclick=()=>room.send('free','everyone')
const handPaceItems=n=>['auto',1,5,10,20].map(v=>[msg('Hand pace: {value}',{value:v==='auto'?msg('Auto'):v+'×'}),()=>room.send('resident','edit',n,{pace:v})])
const rows=new Map()
function crew(){
  const names=Object.keys(room.s.minds||{}),h_=room.h.minds||{}
  const count=$('crewCount')
  if(count.dataset.count!==String(names.length)){
    count.dataset.count=names.length
    localize(count,msg('{count}',{count:names.length}))
    localize(count,msg({one:'{count} resident',other:'{count} residents'},{count:names.length}),'title')
  }
  for(const [n,r] of rows)if(!names.includes(n)){r.li.remove();rows.delete(n)}
  names.forEach((n,i)=>{
    let r=rows.get(n)
    if(!r){
      const face=portrait(n),name=h('b',null,n),jobs=h('em'),what=h('small.resident-status'),mood=h('small.mood.resident-status'),focus=h('small.resident-status'),b=button('',()=>app.select(n))
      b.append(face,name,jobs,what,mood,h('span.gaze',null,icon('eye'),focus))
      b.ondblclick=()=>app.follow(n);b.oncontextmenu=e=>{e.preventDefault();menu(e.clientX,e.clientY,...residentMenu(n))};localize(b,msg('Click for everything about {name}, double-click to follow',{name:n}),'title')
      const follow=button(msg('Follow'),()=>{app.select(n,false);app.follow(n)},'bare',{title:msg('Track {name} with the camera',{name:n})})
      const eyes=button(msg('Eyes'),()=>{app.select(n,false);look(view===n?'Orbit':n)},'bare',{title:msg('See through {name}’s eyes',{name:n})})
      const pace=button(msg('Auto'),e=>menu(e.clientX,e.clientY,n,handPaceItems(n)),'bare',{title:msg('Set hand pace')})
      rows.set(n,r={li:h('li',null,b,h('div.quick-cameras',null,follow,eyes,pace)),b,face,jobs,what,mood,focus,follow,eyes,pace})
    }
    if($('people').children[i]!==r.li)$('people').insertBefore(r.li,$('people').children[i]||null)
    const m=room.s.minds[n],d=m.doing,open=(h_[n]?.tasks||[]).filter(t=>['waiting','active','paused'].includes(t.status)).length
    if(r.tone!==app.tone(n)){r.tone=app.tone(n);r.b.style.setProperty('--who',r.tone)}
    pressed(r.b,app.who===n);const thinking=!!m.thinking;if(r.face.classList.contains('think')!==thinking)r.face.classList.toggle('think',thinking)
    pressed(r.follow,view==='Orbit'&&scene.following===n);pressed(r.eyes,view===n)
    text(r.jobs,open?msg('{count} ›',{count:open}):'›');if(r.open!==open){r.open=open;localize(r.jobs,open?msg('{count} on the list',{count:open}):msg('Inspect {name}',{name:n}),'title')}
    const activity=(d?.kind==='draw'&&drawingText(m.label))||d?.title||activityText(m.label)||msg('Free');text(r.what,activity);localize(r.what,activity,'title')
    const energy=Number.isFinite(m.mood?.energy)?Math.round(m.mood.energy):null,focus=Number.isFinite(m.mood?.focus)?Math.round(m.mood.focus):null,feeling=h_[n]?.feeling||m.feeling||''
    if(r.energyValue!==energy||r.focusValue!==focus||r.feeling!==feeling){
      r.energyValue=energy;r.focusValue=focus;r.feeling=feeling
      const fields=[feeling,energy===null?'':msg('{label} {count}',{label:msg('Energy'),count:energy}),focus===null?'':msg('{label} {count}',{label:msg('Focus'),count:focus})].filter(Boolean)
      const mood=fields.length?{toString:()=>fields.join(' · ')}:msg('No mood shared')
      localize(r.mood,mood);localize(r.mood,mood,'title')
    }
    const pace=h_[n]?.pace??'auto'
    if(r.handPace!==pace){r.handPace=pace;text(r.pace,pace==='auto'?msg('Auto'):msg('{rate}×',{rate:pace}))}
    const gaze=focusOf(room.s.people[n],h_[n]);text(r.focus,gaze);localize(r.focus,gaze,'title')
  })
}
function syncRecipients(){
    const names=Object.keys(room.s.minds||{})
    const list=['','everyone',...names],box_=$('to');if(box_.dataset.id!==list.join()){const keep=box_.value;box_.dataset.id=list.join();box_.replaceChildren(h('option',{value:''},msg('To anyone')),h('option',{value:'everyone'},msg('To everyone')),...names.map(n=>h('option',{value:n},msg('To {name}',{name:n}))));box_.value=list.includes(keep)?keep:''
    if(keep&&!box_.value&&$('say').value.trim()){
      box_.append(h('option',{value:keep,disabled:true},'Left · '+keep));box_.value=keep
      toast(msg('The recipient left. Choose a new recipient before sending.'))
    }
    secret()}
  if(app.who&&!names.includes(app.who))app.select(null,false)
}
function joinBox(){
  const name=h('input',{maxLength:16,placeholder:msg('Leave empty for a surprise')}),persona=h('textarea',{rows:3,maxLength:400,placeholder:msg('You are curious and a bit clumsy. You love machines.')}),many=h('input',{type:'number',min:1,max:28,value:1}),where=h('select',null,h('option',{value:''},msg('By the door')),h('option',{value:'view'},msg('Where I am looking')))
  const go=h('form',{method:'dialog'},h('h2',{id:'join-title'},msg('Who moves in?')),h('div.two',null,field(msg('Name'),name),field(msg('How many'),many)),field(msg('Personality'),persona,msg('Empty means one of the ready characters. Looks and voice can be changed afterwards.')),field(msg('Where'),where),h('div.row',null,h('span.grow'),button(msg('Cancel'),()=>$('join-box').close(),'quiet'),h('button.main',null,msg('Add'))))
  go.onsubmit=e=>{e.preventDefault();room.send('resident','add',{name:name.value.trim()||undefined,persona:persona.value.trim()||undefined,count:Number(many.value)||1,at:where.value?{x:scene.focus.x,z:scene.focus.z}:undefined});$('join-box').close()}
  $('join-box').setAttribute('aria-labelledby','join-title');$('join-box').replaceChildren(go);$('join-box').showModal();name.focus()
}

// ---------- The door ----------
$('door').onclick=()=>{
  const b=$('door').getBoundingClientRect(),s=room.s
  menu(b.left,b.bottom+4,s.locked?msg('The door is locked'):msg('The door is open'),s.locked?[[msg('Open the door'),()=>room.send('lock',false)]]:[[msg('Call everybody in, then lock'),()=>room.send('lock',true,true)],[msg('Lock it now'),()=>room.send('lock',true)]])
}
function door(){const on=!!room.s.locked,b=$('door');if(b.dataset.on===String(on))return;b.dataset.on=on;b.replaceChildren(icon(on?'lock':'unlock'),h('span',null,on?msg('Door locked'):msg('Door open')))}
// Order: they do what you say. Ask: they hear a wish and decide for themselves.
let pendingManner=null
function setManner(v){
  if(room.send('setting','manner',v)&&mindMode==='providers'){
    pendingManner=v===manner()?null:v
    if(pendingManner)holdDraft()
  }
}
for(const [v,t,title] of [['order','Order','They do what you say'],['ask','Ask','They hear it as a wish and may say no']])$('manner').append(button(msg(t),()=>setManner(v),'',{value:v,title:msg(title)}))

// ---------- Speaking ----------
$('mic').append(icon('mic'))
// Keep unsent text and late transcripts for explicit review after any route change.
let draftRevision=0
const manner=()=>room?.h.settings?.manner||'order'
let draftOwner
const recipientId=()=>room?.s?.minds?.[$('to').value]?.residentId
let seenStops={}
const stopClock=()=>$('private').checked&&$('to').value!=='everyone'?room?.h.stops?.[$('to').value]||0:Math.max(0,...Object.values(room?.h.stops||{}))
const spokenGroup=()=>$('to').value==='everyone'?JSON.stringify(Object.entries(room?.s?.minds||{}).map(([name,mind])=>[name,mind.residentId])):undefined
const speechRoute=()=>JSON.stringify([room?.connection,status?.generation,manner(),$('to').value,$('private').checked,recipientId(),stopClock(),draftRevision,spokenGroup()])
const target=()=>({to:$('to').value||undefined,secret:$('private').checked,owner:recipientId(),manner:manner(),group:spokenGroup()})
// Open microphone words wait in their own field for the one who was chosen when he said them.
let line=null,liveFor=target()
function submitLive(){const input=$('spoken-live'),words=input.value.trim();if(words){input.value='';sendSpoken(words,{live:true});liveMic.sent()}}
function parkLive(why){const input=$('spoken-live'),words=input.value.trim();if(!words)return;input.value='';liveMic.sent();line.hold(words,why,{live:true,...liveFor})}
function holdDraft(){
  parkLive('The mind is not ready yet. Press Send in a moment.')
  liveMic.destination()
}
$('command').cancelPending=()=>{draftRevision++;holdDraft()}
$('say').addEventListener('input',()=>{draftRevision++})
function showListening(now){
  const head=$('open-mic-line'),atOnce=prefs.liveMicDelay===0
  head.dataset.state=now.state
  head.replaceChildren(...openWords(now).map(words=>{const part=document.createElement('span');text(part,words);return part}))
  $('spoken-live').hidden=$('live-send').hidden=atOnce
}
const liveMic=bindLiveMic({key,room:()=>room,prefs,observerEvent,save:app.keep,refresh:()=>{refresh();line?.showLive(prefs.liveMic)},notify:toast,caption:()=>sound.captions(room?.s||{}),
  box:$('spoken-live'),form:{requestSubmit:submitLive},button:$('live-mic'),preview:$('mic-partial'),countdown:$('mic-countdown'),
  route:speechRoute,names:()=>Object.keys(room?.s?.minds||{}),paused:()=>!!room?.s?.paused,sound:()=>sound.tap(),
  say:(words,told)=>sendSpoken(words,{live:true,...told}),show:(words,why,told)=>sendSpoken(words,{live:true,...told,show:why}),
  status:showListening})
line=createSpokenLine({root:$('spoken'),live:$('spoken-live-wrap'),retry:(words,options={})=>{halting(words,options.to,{misheard:true});if(!options.unsure)liveMic.talked();sendSpoken(words,{...options,retry:true})}})
line.showLive(prefs.liveMic)
const sendSpoken=createSpokenSend({room:()=>room,line,route:speechRoute,target,busy:()=>!!(selection||!room?.h?.settings||pendingManner),sayNow:()=>prefs.sayNow})
let heldSpeechRoom=null
const mic=createMic({api:(...a)=>room.api(...a),button:$('mic'),fail:m=>line.fail(m),mark:speechRoute,
  pauseLive:()=>liveMic.pushToTalk(true),
  state(v){const now=v==='opening'||v==='on';sound.quiet?.(now);if(v!=='off')room?.send('speaking',now);
    // Permission denial, early release and recorder errors skip the writing state.
    else if(heldSpeechRoom===room)room?.send('speaking',false)
    heldSpeechRoom=now?room:null
    liveMic.pushToTalk(v!=='off');$('mic').dataset.state=v;line.showLive(prefs.liveMic);line.state(v)},
  done(words,result,mark,explicit=true){halting(words,spokenTo(mark),{misheard:true,held:true});if(explicit&&!result?.unsure)liveMic.talked();sendSpoken(words,{mark,unsure:result?.unsure===true,...(!explicit?{show:'Press Send.'}:{})})}})
$('spoken-live').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submitLive()}})
$('live-send').onclick=submitLive

// ---------- Talking ----------
function draftLabel(){
  const next=target()
  if(next.to!==liveFor.to||next.secret!==liveFor.secret||next.owner!==liveFor.owner||next.manner!==liveFor.manner||next.group!==liveFor.group)parkLive('Who hears it has changed. Press Send.')
  liveFor=next
  liveMic.destination()
  const n=$('to').value
  const privateNote=$('private').checked
  const named=n&&n!=='everyone'
  const label=privateNote?msg('Private to {name}',{name:n}):named?msg('Public to {name}',{name:n}):msg('Public message')
  localize($('say'),label,'placeholder')
  localize($('say'),label,'aria-label')
  localize($('send'),privateNote?msg('Send privately'):msg('Send publicly'))
  for(const b of $('panel').querySelectorAll('.recipient'))pressed(b,privateNote&&b.value===n)
}
$('private').onchange=draftLabel
function secret(){if(!$('say').value.trim())draftOwner=recipientId();const named=!['','everyone'].includes($('to').value);localize($('secret'),named?msg('Only {name} hears this. Hidden from the stream.',{name:$('to').value}):msg('Choose one resident to send a private message.'),'title');draftLabel()}
$('to').onchange=()=>{draftOwner=recipientId();secret();$('say').focus()}
// Keep the route visible even when the chat log is full or the drawer is closed.
$('connect-mind').onclick=()=>{
  show('mind')
  const panel=$('panel')
  panel.scrollTop=0
  const target=panel.querySelector('[aria-pressed=true]')
  if(target&&!target.disabled)target.focus()
  else $('mind').focus()
}
const offlineAskNotice=String(msg('Ask not sent. Connect Mind and press Send for a reply. Use Order for quick controls.'))
function chatGuide(){
  const notice=$('toast')
  if(status?.ready&&notice.textContent===offlineAskNotice){
    clearTimeout(toastTimer)
    notice.classList.remove('on')
    text(notice,'')
  }
  const visible=mindMode==='providers'&&(!status?.ready||!!selection)
  $('ask-guide').hidden=!visible
  if(visible){
    const state=selection?'Switching…':status?'Offline':'Status unknown'
    text($('ask-note'),state+' · Ask needs a connected model.')
  }
  for(const node of [$('say'),$('manner').lastChild]){
    if(visible)node.setAttribute('aria-describedby','ask-note')
    else node.removeAttribute('aria-describedby')
  }
}
function canSendChat(){
  if(!room?.live){toast(msg('Not connected right now.'));return false}
  if(selection||mindMode==='pending'||!room.h.settings){
    toast(msg('Waiting for room status. Nothing sent.'));return false
  }
  if(mindMode!=='providers')return true
  if(pendingManner===manner())pendingManner=null
  if(pendingManner){
    toast(msg('Wait for Ask or Order to update. Nothing sent.'));return false
  }
  if(manner()==='ask'&&!status?.ready){
    holdDraft()
    toast(offlineAskNotice)
    return false
  }
  return true
}

let checkingAsk=false
$('command').onsubmit=async e=>{
  e.preventDefault()
  const input=$('say'),draft=input.value,words=draft.trim()
  if(!words||checkingAsk)return
  if(!canSendChat()){holdDraft();return}
  if(mindMode==='providers'&&manner()==='ask'){
    // A provider can drop between toolbar updates. Check passive room status
    // only. Never queue or retry a draft when the destination changes.
    const route=speechRoute(),epoch=mindEpoch,revision=draftRevision
    checkingAsk=true
    $('send').setAttribute('aria-busy','true')
    let fresh
    try{cancelPoll();fresh=await poll()}
    finally{checkingAsk=false;$('send').removeAttribute('aria-busy')}
    if(!fresh||!status?.ready||epoch!==mindEpoch||route!==speechRoute()||revision!==draftRevision||draft!==input.value){
      holdDraft()
      toast(msg('Ask not sent. Check Mind and your draft before sending again.'))
      return
    }
  }
  const to=$('to').value,secret=$('private').checked
  if((secret||to&&to!=='everyone')&&(!Object.hasOwn(room.s.minds,to)||draftOwner!==recipientId())){toast(msg('The recipient left. Choose a new recipient before sending.'));return}
  const sent=room.deliver?await room.deliver('chat',secret?to:'Room',words,to||undefined,manner()):app.order(words)
  if(!sent){holdDraft();toast(msg('Message not sent. Your draft is still here.'));return}
  draftRevision++
  if(input.value!==draft)return
  input.value='';liveMic.talked()
}

// ---------- Camera ----------
const camList=[['Orbit','Orbit'],['Live','Director'],['Top','Overhead'],['follow','Follow'],['eyes','Their eyes'],['Scope','Telescope']]
for(const [id,label] of camList)$('cams').append(button(msg(label),()=>{
  if(id==='follow'||id==='eyes'){const n=app.who||Object.keys(room.s.minds)[0];if(!n)return toast(msg('Add a resident first.'));if(!app.who)app.select(n,false);return id==='eyes'?look(view===n?'Orbit':n):app.follow(n)}
  if(id==='Orbit'&&view==='Orbit'){scene.resetCamera()}
  look(id)
},'',{value:id,title:id==='Orbit'?msg('Free camera. Drag to orbit, press again to reset.'):msg('{camera} camera',{camera:msg(label)})}))
function pressed(b,v){if(b.getAttribute('aria-pressed')!==String(!!v))b.setAttribute('aria-pressed',!!v)}
let directing=false,directingKey=''
function syncDirecting(){
  const root=$('directing'),on=['build','things'].includes(current),names=Object.keys(room?.s.minds||{})
  root.hidden=!on;$('side').classList.toggle('directing-only',on&&directing)
  if(!on)return
  const key=JSON.stringify([names,directing]);if(key===directingKey)return;directingKey=key
  const toggle=button(directing?msg('Building and object tools'):msg('Show directing'),()=>{directing=!directing;syncDirecting()})
  const residents=h('div.chips',null,names.flatMap(name=>[button(msg('{name}’s eyes',{name}),()=>look(name)),button(msg('Follow {name}',{name}),()=>app.follow(name))]))
  const angles=h('div.chips',null,[['Orbit',msg('Orbit')],['Top',msg('Overhead')],['Scope',msg('Telescope')],['Live',msg('Director')]].map(([id,label])=>button(label,()=>{if(id==='Orbit')scene.track(null);look(id)})))
  root.replaceChildren(h('strong',null,msg('Directing')),toggle,...directing?[residents,angles,button(msg('Reset'),()=>{scene.resetCamera();look('Orbit')})]:[])
}
function cams(){
  syncDirecting()
  const eyes=room?.s.minds?.[view]?view:null,follow=view==='Orbit'&&scene.following
  const target=app.who||Object.keys(room?.s.minds||{})[0]
  for(const b of $('cams').children){
    const tracking=b.value==='follow',pov=b.value==='eyes'
    pressed(b,tracking?!!target&&follow===target:pov?!!target&&eyes===target:b.value===view&&!follow)
    if(!tracking&&!pov)continue
    const n=target
    if(b.dataset.target===(n||''))continue
    b.dataset.target=n||''
    const label=tracking?(n?msg('Follow {name}',{name:n}):msg('Follow')):(n?msg('{name}’s eyes',{name:n}):msg('Their eyes'))
    localize(b,label);localize(b,label,'title')
  }
}
function look(id){redraw();if(id!=='Orbit')scene.track(null);if(id==='Live')directing=true;view=id;$('stage').classList.toggle('testing',id==='Test');const eyes=room?.s.minds?.[id]?id:null;room?.send('peek',eyes);if(id!=='Walk')document.exitPointerLock?.();cams()}

// ---------- Tools ----------
const tools=[['select','Select','Choose, and right-click for more'],['move','Move','Pick anybody or anything up and put it down'],['build','Build','Place blocks'],['dig','Remove','Take blocks and gadgets away'],['use','Use','Press switches and start gadgets'],['walk','Step in','Walk through the world yourself']]
tools.forEach(([id,label,about],i)=>{const b=button('',()=>choose(id),'',{value:id,title:msg('{tip} ({key})',{tip:msg(about),key:String(i+1)})});b.append(icon(id),h('span',null,msg(label)),h('kbd',null,i+1));$('tools').append(b)})
function choose(id){
  if(id==='walk')return room.send('inside',!room.h.inside)
  if(id==='build'&&current!=='build')show('build')
  app.arm({kind:app.tool.kind===id&&id!=='select'?'select':id})
}
const faceWord={away:msg('away from you'),right:msg('to the right'),towards:msg('towards you'),left:msg('to the left'),up:msg('up'),down:msg('down')}
function hint(more){
  const t=app.tool,b=app.brush,n=cap(blockLabel(b.block))
  const carry=t.what&&(t.what.kind==='resident'?t.what.id:t.what.kind==='thing'?room.s.things?.find(q=>q.id===t.what.id)?.name||'it':nameOf(t.what.id))
  const line=(more??({build:b.shape==='box'?(b.corner?msg('Now click the opposite corner. Esc starts again.'):msg('Click the first corner of the box of {name}.',{name:n})):kinds[b.block]?.dir?msg('{name}, facing {direction}. Click to place, right-click to take away.',{name:n,direction:faceWord[b.face]}):msg('{name}. Click to place, right-click to take away.',{name:n}),dig:b.shape==='box'?(b.corner?msg('Now click the opposite corner.'):msg('Click the first corner of what should go.')):msg('Click a block or a gadget to take it away.'),
    move:msg('Click somebody or something to pick it up.'),use:msg('Click a switch, a door or a gadget.'),stamp:msg('Place {name} by clicking where it should stand.',{name:cap(t.name||'')}),spawn:msg('Place {name} by clicking where it should appear.',{name:spawnable[t.name]?.name||''}),carry:carry&&msg('Click where {name} should go.',{name:carry}),
    send:msg('{name} walks to where you click.',{name:t.who}),flag:msg('Click where the flag should stand.'),form:msg('Click where the {shape} should stand. Hold Shift for exact places. Right-click takes a shape away.',{shape:app.form.shape})})[t.kind])||''
  text($('hint'),line);$('hint').hidden=!line
}
const facing=()=>{
  const f=app.brush.face;if(f==='up')return 4;if(f==='down')return 5
  const you=room.s.people?.You,a=view==='Walk'?you.yaw:-scene.heading,x=Math.sin(a),z=-Math.cos(a),v=f==='away'?[x,z]:f==='towards'?[-x,-z]:f==='right'?[-z,x]:[z,-x]
  return [0,1,2,3].sort((p,q)=>(dirs[q][0]*v[0]+dirs[q][2]*v[1])-(dirs[p][0]*v[0]+dirs[p][2]*v[1]))[0]
}
const spot=hit=>{const [x,y,z]=hit.next||[0,0,0];return hit.kind==='block'?{x:(x+.5)*B,y:y*B,z:(z+.5)*B}:{x:hit.point.x,y:hit.kind==='ground'||hit.kind==='scenery'?0:hit.point.y>.2?hit.point.y:0,z:hit.point.z}}
const boxOf=(a,b,high)=>[a,[b[0],Math.max(a[1],b[1])+high-1,b[2]]]
const openSamples=id=>materialPanel(app,id)
$('tools').append(button([glyph('samples'),h('span',null,msg('Materials'))],()=>openSamples(),'',{title:msg('Browse materials')}))
function picked(hit,{button:which,x,y,shift}){
  $('menu').hidden=true
  if(view==='Walk'){
    if(document.pointerLockElement!==$('world')){grab();return}
    hit=aimed()
  }
  if(hit?.kind==='material')return openSamples(hit.id)
  if(hit?.kind==='resident'&&hit.name==='You')hit=scene.ground({clientX:x,clientY:y})
  const t=app.tool,b=app.brush,send=(...a)=>room.send(...a)
  if(!hit)return
  if(t.kind==='form'){if(which===2)return hit.kind==='form'?send('form','drop',hit.id):undefined;return send('form','add',planned(hit,shift))}
  if(hit.kind==='form'&&t.kind==='dig')return send('form','drop',hit.id)
  if(t.kind==='build'||t.kind==='dig'){
    const away=t.kind==='dig'||which===2,cell=hit.kind==='block'?hit.cell:null
    if(away){
      if(hit.kind==='thing')return send('thing','drop',hit.id)
      if(!cell)return which===2?menu(x,y,...groundMenu(hit)):undefined
      if(b.shape==='box'&&which!==2){if(!b.corner){b.corner=cell;return hint()}send('block','fill',b.corner,cell,'air');b.corner=null;return hint()}
      return send('block','dig',cell)
    }
    if(!hit.next)return
    // Clicking a switch while building on foot uses it, as everybody expects. Shift builds against it.
    if(cell&&kinds[room.s.blocks?.[cell.join()]?.[0]]?.use&&!shift&&view==='Walk')return send('block','press',cell)
    if(b.shape==='box'){if(!b.corner){b.corner=hit.next;return hint()}const [p,q]=boxOf(b.corner,hit.next,b.high);send('block','fill',p,q,b.block,facing());b.corner=null;return hint()}
    return send('block','place',hit.next,b.block,facing(),b.data)
  }
  if(which===2)return menu(x,y,...menuFor(hit))
  const at=hit.point?spot(hit):null
  if(t.kind==='stamp')return send('stamp',t.name,at)
  if(t.kind==='spawn')return send('thing','spawn',t.name,standsOnTop(t.name)?carrySpot(hit,at):at)
  if(t.kind==='flag'){send('flag',at);return app.arm({kind:'select'})}
  if(t.kind==='send'){send('walk',t.who,at,shift);return app.arm({kind:'select'})}
  if(t.kind==='carry'){const {kind,id}=t.what,place=kind==='resident'?at:carrySpot(hit,at);if(kind==='resident')send('resident','teleport',id,at);else if(kind==='thing')send('thing','move',id,place);else send('item',id,place);return app.arm({kind:t.back||'select'})}
  if(t.kind==='move'){if(hit.kind==='resident')app.carry({kind:'resident',id:hit.name});else if(hit.kind==='thing'||hit.kind==='item')app.carry({kind:hit.kind,id:hit.id});return}
  const cell=hit.kind==='block'&&room.s.blocks?.[hit.cell.join()]
  if(cell&&kinds[cell[0]]?.use)return send('block','press',hit.cell)
  if(view==='Walk')return touch(hit)
  if(t.kind==='use'){if(hit.kind==='thing')send('thing','use',hit.id);return}
  if(hit.kind==='resident')return app.select(hit.name)
  if(hit.kind==='board'){panels.make.boards.pick(hit.id);return show('boards')}
  if(hit.kind==='form'&&t.kind!=='use')return menu(x,y,...menuFor(hit))
  if(hit.kind==='thing'||hit.kind==='item')return menu(x,y,...menuFor(hit))
  if(app.who&&['ground','scenery'].includes(hit.kind))app.select(null,false)
}
// On foot a click does the obvious thing.
function touch(hit){
  const you=room.s.people.You,t=hit.id&&room.s.things?.find(q=>q.id===hit.id)
  if(hit.kind==='resident')return menu(innerWidth/2,innerHeight/2,...residentMenu(hit.name))
  if(t)return room.send('body',t.does.some(d=>d==='drive'||d==='fly')&&t.big?'ride':t.big?'stop':'take',hit.id),t.big&&!t.does.some(d=>d==='drive'||d==='fly')&&room.send('thing','use',hit.id)
  if(hit.kind==='item')return room.send('body',hit.id==='football'?'kick':'take',hit.id==='football'?'blue goal':hit.id,you.held?'left':'right')
  if(you.held&&room.s.things?.some(q=>q.id===you.held))return room.send('body','fire',you.held)
}
const residentMenu=n=>[n,[[msg('Open'),()=>app.select(n)],[msg('Talk to {name}',{name:n}),()=>{app.select(n,false);$('say').focus()}],[msg('Stop'),()=>app.stop(n)],[msg('Set free'),()=>room.send('free',n)],...handPaceItems(n),...(room.h.inside?[[msg('Shake hands'),()=>room.send('body','greet',n,'handshake')],[msg('High five'),()=>room.send('body','greet',n,'high five')],[msg('Point at {name}',{name:n}),()=>room.send('body','point',n)]]:[]),[msg('Follow with the camera'),()=>app.follow(n)],[msg('See through their eyes'),()=>look(n)],[msg('Pick up'),()=>app.carry({kind:'resident',id:n})],[msg('Send somewhere'),()=>app.arm({kind:'send',who:n})]]]
const groundMenu=hit=>{const at=spot(hit);return [msg('Here'),[...(app.who?[[msg('Send {name} here',{name:app.who}),()=>room.send('walk',app.who,at)]]:[]),[msg('Everyone, come here'),()=>room.send('walk','everyone',at,true)],[msg('Put the flag here'),()=>room.send('flag',at)],[msg('Step in here'),()=>room.send('inside',true,at)],[msg('Build here'),()=>{show('build');app.arm({kind:'build'})}],[msg('Gadgets'),()=>show('things')],[msg('Look here'),()=>app.goTo(at.x,at.z,10)]]]}
// The free shape at the place under the mouse, resting on whatever is there.
function planned(hit,exact){
  const f=checkForm({...app.form,x:0,y:0,z:0}),{lo,hi}=frameOf(f),snap=v=>exact?v:Math.round(v*4)/4,p=hit.point,q=[p.x,p.y,p.z]
  if(hit.kind==='block'&&hit.next&&hit.cell){const i=hit.next.findIndex((v,k)=>v!==hit.cell[k]);if(i>=0&&i!==1){const side=Math.sign(hit.next[i]-hit.cell[i]);q[i]+=side*(hi[i]-lo[i])/2;return {...f,x:i===0?q[0]:snap(q[0]),y:exact?q[1]:Math.max(-lo[1],snap(q[1])),z:i===2?q[2]:snap(q[2])}}}
  return {...f,x:snap(q[0]),y:q[1]-lo[1],z:snap(q[2])}
}
function menuFor(hit){
  if(hit.kind==='form'){const f=hit.form;return [cap(f.shape)+(f.by?' by '+(f.by==='You'?'you':f.by):''),[[msg('Take away'),()=>room.send('form','drop',hit.id)],[msg('Build with this one'),()=>{for(const k of ['shape','w','h','d','turn','tilt','roll','color','mat'])app.form[k]=f[k];show('build');app.arm({kind:'form'})}],...groundMenu(hit)[1].slice(0,2)]]}
  if(hit.kind==='resident')return residentMenu(hit.name)
  if(hit.kind==='thing'){const t=room.s.things.find(q=>q.id===hit.id);return [t?.name||msg('Gadget'),[[msg('Use'),()=>room.send('thing','use',hit.id)],[msg('Pick up'),()=>app.carry({kind:'thing',id:hit.id})],[t?.keep?msg('Do not keep'):msg('Always keep'),()=>room.send('thing','keep',hit.id,!t?.keep)],...(app.who&&!t?.big?[[msg('Give it to {name}',{name:app.who}),()=>room.send('resident','give',app.who,hit.id)]]:[]),...(t?.benchKind==='wood'?[[t.clamped?msg('Release the clamp'):msg('Clamp'),()=>room.send('thing',t.clamped?'unclamp':'clamp',hit.id)]]:[]),[msg('Remove'),()=>room.send('thing','drop',hit.id)]]]}
  if(hit.kind==='item')return [nameOf(hit.id),[[msg('Pick up'),()=>app.carry({kind:'item',id:hit.id})],...(app.who?[[msg('Give it to {name}',{name:app.who}),()=>room.send('resident','give',app.who,hit.id)]]:[]),[msg('Put back'),()=>room.send('item',hit.id,'home')]]]
  if(hit.kind==='board')return [boardSpots.find(b=>b.id===hit.id)?.name||msg('Board'),[[msg('Open'),()=>{panels.make.boards.pick(hit.id);show('boards')}],[msg('Keep the drawing in the album'),()=>room.send('board','keep',hit.id)],[msg('Wipe'),()=>room.send('board','wipe',hit.id)]]]
  if(hit.kind==='block'){
    const c=room.s.blocks?.[hit.cell.join()];if(!c)return groundMenu(hit)
    const tune=(d,v)=>()=>room.send('block','tune',hit.cell,null,d,v),range={repeater:[1,4],clock:[1,100],note:[0,24],motor:[1,20]}[c[0]],step=c[0]==='clock'?2:1,now=c[3]||{repeater:1,clock:5,note:12,motor:5}[c[0]]
    return [cap(blockLabel(c[0])),[...(kinds[c[0]].use?[[msg('Use'),()=>room.send('block','press',hit.cell)]]:[]),...(range?[[[msg('More'),' ('+now+')'],tune(null,Math.min(range[1],now+step))],[msg('Less'),tune(null,Math.max(range[0],now-step))]]:[]),...(kinds[c[0]].dir?[[msg('Turn'),tune((c[1]+1)%6,null)]]:[]),[msg('Build with this one'),()=>{app.brush.block=c[0];app.brush.data=c[3]||0;show('build');app.arm({kind:'build'})}],[msg('Take away'),()=>room.send('block','dig',hit.cell)],...groundMenu(hit)[1].slice(0,4)]]
  }
  return groundMenu(hit)
}
let menuFrom=null
// Escape and a chosen entry give the keyboard back to the button that opened the menu.
function closeMenu(){
  const m=$('menu');if(m.hidden)return
  const inside=m.contains(document.activeElement);m.hidden=true
  if(inside&&menuFrom?.isConnected)menuFrom.focus({preventScroll:true})
}
function menu(x,y,title,items){
  document.exitPointerLock?.()
  const m=$('menu');if(!m.contains(document.activeElement))menuFrom=document.activeElement?.tagName==='BUTTON'?document.activeElement:null
  localize(m,title,'aria-label');m.replaceChildren(h('b',null,title),...items.map(([label,run])=>button(label,()=>{closeMenu();run()},'',{role:'menuitem'})));m.hidden=false
  m.style.left=Math.max(6,Math.min(innerWidth-m.offsetWidth-6,x))+'px';m.style.top=Math.max(6,Math.min(innerHeight-m.offsetHeight-6,y))+'px';m.children[1]?.focus({preventScroll:true})
}
addEventListener('pointerdown',e=>{if(observerEvent(e))return;if(!observe('ownsDock',e.target)&&!$('menu').contains(e.target))$('menu').hidden=true},true) // dock
// The box or block under the mouse, drawn before anything is placed.
function preview(){
  const t=app.tool,b=app.brush,walk=view==='Walk'
  if(t.kind==='form'){scene.mark(null);const hit=(mouse||walk)&&scene.ground(walk?middle():mouse);return scene.sketch(hit?planned(hit,held.has('ShiftLeft')):null)}
  scene.sketch(null)
  if(!['build','dig','stamp'].includes(t.kind)||!mouse&&!walk)return scene.mark(null)
  const hit=scene.ground(walk?middle():mouse);if(!hit)return scene.mark(null)
  if(t.kind==='stamp'){const [w,d]=machineSize(t.name),[x,y,z]=hit.next;return scene.mark([x,y,z],[x+w-1,y,z+d-1],'#f4b942')}
  if(t.kind==='dig'){if(!hit.cell)return scene.mark(null);return scene.mark(b.corner||hit.cell,hit.cell,'#ff7a5c')}
  if(b.shape==='box'&&b.corner)return scene.mark(...boxOf(b.corner,hit.next,b.high),kinds[b.block].color)
  scene.mark(hit.next,hit.next,kinds[b.block].color)
}

// ---------- Walking through the world yourself ----------
const middle=()=>{const b=$('world').getBoundingClientRect();return {clientX:b.left+b.width/2,clientY:b.top+b.height/2}}
const aimed=()=>{const hit=scene.pick(middle());return hit?.name==='You'?scene.ground(middle()):hit}
const turn={yaw:0,pitch:0,on:false,sent:0,dirty:false}
async function grab(){try{await $('world').requestPointerLock()}catch{toast(msg('Click into the world once more to look around with the mouse.'))}}
document.addEventListener('pointerlockchange',()=>{const on=document.pointerLockElement===$('world'),p=room?.s.people?.You;turn.on=on;if(on&&p){turn.yaw=p.yaw;turn.pitch=p.pitch||0}$('cross').hidden=!(view==='Walk')})
document.addEventListener('mousemove',e=>{if(observerEvent(e))return;if(!turn.on)return;turn.yaw+=e.movementX*.0023;turn.pitch=Math.max(-1.4,Math.min(1.4,turn.pitch-e.movementY*.0023));turn.dirty=true})
const bodyButtons=[['Put down',()=>room.send('body','drop',undefined,'right')],['Use what I hold',()=>room.send('body','fire')],['Take what is offered',()=>{const n=Object.keys(room.s.minds).find(n=>room.s.people[n].offer==='You');return n?room.send('body','accept',n):toast(msg('Nobody is offering you anything.'))}],['Sit',()=>room.send('body','sit')],['Stand up',()=>room.send('body','stand')],['Get off',()=>room.send('body','off')],['Jump',()=>room.send('jump')],['Leave',()=>room.send('inside',false)]]
let standButton
for(const [label,run] of bodyButtons){const b=button(msg(label),run);$('body').append(b);if(label==='Stand up')standButton=b}
const seatStatus=createSeatStatus($('body'),standButton)
const stepView=button('',toggleStepView,'',{title:msg('Switch player camera (N)')});$('body').append(stepView)
function showStepView(){
  const third=scene.stepThirdPerson;
  if(stepView.getAttribute('aria-pressed')===String(third))return;
  localize(stepView,third?msg('Third person (N)'):msg('First person (N)'));pressed(stepView,third);
}
function updateStepView(){scene.stepCamera?.(prefs.thirdPerson);showStepView()}
function toggleStepView(){prefs.thirdPerson=!prefs.thirdPerson;box(localStorage,stepPreference('studio'),String(prefs.thirdPerson));updateStepView();redraw()}
updateStepView()
let wasInside=false
function inside(){
  const on=!!room.h.inside;seatStatus.update(on,room.s.people.You,room.h.seatPose);if(on===wasInside)return
  wasInside=on;$('body').hidden=!on;$('cross').hidden=!on;look(on?'Walk':'Orbit')
  if(on){const p=room.s.people.You;turn.yaw=p.yaw;turn.pitch=p.pitch||0;toast(msg('Click into the world to look around with the mouse. W A S D walks, Shift runs, Space jumps, Esc lets the mouse go.'))}
}

// ---------- Keys ----------
const held=new Set(),moveKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','KeyQ','KeyE'])
const shortcutText=e=>e.target.isContentEditable||e.target.matches('textarea,select,[contenteditable]')||
  e.target.tagName==='INPUT'&&!['radio','checkbox','range','color','button','submit','reset'].includes(e.target.type)
const typing=e=>/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)&&!['range','checkbox','color'].includes(e.target.type)
addEventListener('keydown',e=>{
  const hudEvent=!!e.target.closest?.('#observer')
  if(hudEvent&&!e.defaultPrevented&&e.key==='Escape'){e.preventDefault();observe('escape',true);return}
  if((e.code==='KeyY'||e.code==='KeyH'&&observe('enabled'))&&!e.defaultPrevented&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.repeat&&
     !shortcutText(e)&&!e.target.shadowRoot&&!document.querySelector('dialog[open]')){
    if(e.code==='KeyH')return clean(!document.body.classList.contains('clean'))
    if(e.code==='KeyY'&&!e.shiftKey&&!document.pointerLockElement&&observe('toggle')){e.preventDefault();return}
  }
  if(!e.defaultPrevented&&e.key==='Escape'&&liveMic.escape()){$('spoken-live').value='';e.preventDefault();return}
  // The offer of voices stands beside the game and does not close it, so V and T still work then.
  // V also records while the line to the world is down: the words then wait on the screen instead of being lost.
  const always=e.code==='KeyV'||e.code==='KeyT'
  if(e.defaultPrevented||document.querySelector(always?'dialog:modal':'dialog[open]')||e.target.shadowRoot||!room||!always&&!room.live)return
  if(e.key==='Escape'){
    if(line.hasHeld()){line.dismissHeld();e.preventDefault();return}
    if(!$('menu').hidden)return closeMenu()
    if(document.body.classList.contains('clean'))return clean(false)
    if(typing(e))return e.target.blur()
    if(app.brush.corner){app.brush.corner=null;return hint()}
    if(!document.pointerLockElement&&app.tool.kind==='select'&&observe('escape')){e.preventDefault();return}
    return app.arm({kind:'select'})
  }
  const textFocus=e.target.tagName==='TEXTAREA'||e.target.tagName==='SELECT'||(e.target.tagName==='INPUT'&&!['checkbox','radio','range'].includes(e.target.type))||e.target.isContentEditable
  if(e.code==='KeyT'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!textFocus){e.preventDefault();return $('stopAll').click()}
  if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.code==='KeyV'){
    if(e.target.isContentEditable)return
    if(swallowV){e.preventDefault();return}
    if(e.target===$('say')){
      // The first V may be a letter. Held on, it is his voice: the draft goes back to what it was.
      const say=e.target
      if(e.isComposing)return
      if(!e.repeat){draftV=[say.value,say.selectionStart,say.selectionEnd];return}
      if(draftV){say.value=draftV[0];say.setSelectionRange?.(draftV[1],draftV[2]);draftV=null}
      else say.value=say.value.replace(/v+$/i,'')
      e.preventDefault();swallowV=true;speaking=performance.now();return mic.start()
    }
    const tag=e.target.tagName,control=/^(INPUT|TEXTAREA|SELECT)$/.test(tag),type=e.target.type
    const allowed=!control||['checkbox','radio','range'].includes(type)||tag==='SELECT'
    if(allowed){
      if(e.repeat)return
      e.preventDefault();swallowV=true;speaking=performance.now();return mic.start()
    }
  }
  if(typing(e)||e.target.matches('input,select,textarea,[contenteditable]'))return
  if(hudEvent){
    if(e.code==='Space'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&e.target.tagName!=='BUTTON'){
      e.preventDefault();return room.send('pause',!room.s.paused)
    }
    return
  }
  if(e.target.closest('#tabs,#menu')&&['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    e.preventDefault()
    // The rail keeps its buttons in groups. The arrows cross them in the order they are drawn.
    const a=[...e.target.closest('#tabs,#menu').querySelectorAll('button')]
    return a[arrowTarget(a.length,a.indexOf(e.target.closest('button')),e.key)]?.focus()
  }
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&/^Digit[1-9]$/.test(e.code)){
    const shortcut='Alt+'+e.code.slice(-1),target=navigation?.find(item=>item.shortcut===shortcut)
    if(target){e.preventDefault();return show(target.id)}
  }
  const replay=blockReplayShortcut(e)
  if(replay){e.preventDefault();return prefs.side&&current==='editor'&&app.editorReplay?app.editorReplay(replay):room.send('block',replay)}
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(room?.s&&carKey(e,room,toast))return
  if(room?.s.people?.You?.ride&&['Minus','Equal','PageUp','PageDown'].includes(e.code)){e.preventDefault();held.add(e.code);return}
  if(moveKeys.has(e.code)){if(room.h.inside)seatStatus.key(e);if(e.code.startsWith('Arrow'))e.preventDefault();held.add(e.code);if(room.h.inside)room.send('keys',[...held]);return}
  if(e.repeat)return
  if(e.code==='KeyN'&&room.h.inside){e.preventDefault();return toggleStepView()}
  if(e.code==='Space'){if(e.target.tagName==='BUTTON')return;e.preventDefault();return room.h.inside?room.send('jump'):room.send('pause',!room.s.paused)}
  if(e.key==='Enter'){if(e.target.tagName==='BUTTON')return;e.preventDefault();document.exitPointerLock?.();return $('say').focus()}
  if(/^Digit[1-6]$/.test(e.code))return choose(tools[Number(e.code[5])-1][0])
  if(e.code==='KeyR'){const all=Object.keys(faceWord);app.brush.face=all[(all.indexOf(app.brush.face)+1)%all.length];hint();return refresh()}
  if(e.code==='KeyF')return app.follow(app.who||Object.keys(room.s.minds)[0])
  if(e.code==='KeyH')return clean(!document.body.classList.contains('clean'))
})
let speaking=0,swallowV=false,draftV=null
const releaseKey=e=>{if(e.code==='KeyV'){draftV=null;swallowV=false;if(speaking){speaking=0;mic.stop()}}if(held.delete(e.code)&&room?.h.inside)room.send('keys',[...held])} // dock
addEventListener('keyup',releaseKey,true) // dock: the owner of a held key sees releases before dock handlers
const releaseInputs=()=>{draftV=null;swallowV=false;if(speaking){speaking=0;mic.stop(false)}if(held.size){held.clear();if(room?.h.inside)room.send('keys',[])}} // dock
addEventListener('blur',releaseInputs) // dock
const repeatKeys=setInterval(()=>{if(held.size&&room?.h.inside)room.send('keys',[...held])},180)
let aspect=1,cleanFrame=false
function clean(on){
  layout.clean(on)
  const {width,height}=scene.syncViewport();aspect=width/Math.max(1,height);cleanFrame=true
  observe('clean',on)
  observe('dockPage') // dock
  if(on)toast(msg('Press H to bring the panels back.'))
}
function drive(dt){
  if(!held.size||room.h.inside)return
  const on=(...k)=>k.some(c=>held.has(c)),speed=dt*Math.max(2.5,scene.far*.7)*(on('ShiftLeft')?2.5:1),r=on('KeyD','ArrowRight')-on('KeyA','ArrowLeft'),f=on('KeyW','ArrowUp')-on('KeyS','ArrowDown')
  if(r||f){if(view!=='Orbit'&&view!=='Top')look('Orbit');scene.glide(r*speed,f*speed);cams()}
  const q=on('KeyE')-on('KeyQ');if(q&&view==='Orbit')scene.adjustCamera(q*dt*80,0,1)
}

// ---------- Server ----------
const mindText=t=>text($('mindText'),t)
function meter(id,used,limit){const width=Math.min(100,100*used/limit)+'%',bar=$(id),high=used>limit;if(bar.style.width!==width)bar.style.width=width;text($(id+'Text'),used.toFixed(1)+' / '+limit);const node=bar.closest('.meter');if(node.classList.contains('high')!==high)node.classList.toggle('high',high)}
let lastPanelStatus=''
const panelStatus=s=>JSON.stringify([s?.provider,s?.generation,s?.sees,s?.model,s?.latency?.meanModelMs,(s?.voices||[]).join('|'),s?.voiceSetup?.needed,s?.voiceSetup?.busy,!!s?.voiceSetup?.error,s?.current?.key,s?.current?.name,s?.current?.engine,s?.current?.gpu,s?.ready,s?.detail,s?.label,s?.engine,s?.device,s?.slots,s?.context,s?.minute,s?.speed,s?.busy,s?.memory?.ramLimit,s?.memory?.vramLimit,!!s?.liveUrl,s?.audience?.state,s?.audience?.channel,s?.audience?.active,s?.audience?.requests,s?.audience?.blocked,s?.windows?.stream,s?.stage?.enabled,s?.stage?.current?.id,s?.stage?.poll?.id,s?.stage?.poll?.options?.map(o=>o.votes),s?.stage?.queue?.map(q=>[q.id,q.status]),s?.link])
let polling=null,selection=null,generation=-1
let mindEpoch=0,attachment,hostSnapshot
// Keep the existing status poll as the only background request. Fence off
// replies that were in flight before a switch or a new room connection.
async function switchMind({provider,id}){
  if(mindMode!=='providers'||!room.live||room.role!=='host')return false
  const off=provider==='manual'
  if(off){
    if(selection?.off)return false
    // Aborting the HTTP client alone does not cancel a server-side switch.
    // Explicitly send manual even if the last known status was offline.
    selection?.abort()
  }else if(loading||!status||!['local','vast'].includes(provider)||typeof id!=='string'||!id)return false
  const request=selection=new AbortController(),connection=room.connection
  request.off=off
  let confirmed=false
  const timer=setTimeout(()=>request.abort(),15000)
  loading=true;cancelPoll();holdDraft();chatGuide()
  const active=mindState(status).active
  const action=off?'Disconnecting…':'Switching…'
  mindBadge(active?(active==='local'?'Local':'Vast')+' · '+action:action,action,'')
  refresh()
  try{
    const next=await room.api('select',off?{provider}:{provider,id},request.signal)
    if(request!==selection||request.signal.aborted||!room.live||connection!==room.connection||
      next?.provider!==provider||next.ready!==(!off)||!Number.isSafeInteger(next.generation)||next.generation<=generation)return false
    showStatus(next)
    confirmed=true
    return true
  }catch(error){
    if(request===selection){
      if(request.signal.aborted)throw Error('The room did not confirm the change in time.')
      if(error.message==='Selection expired. Refresh Mind.')throw Error('The model list expired.')
      if(error.message==='Loaded model changed or unavailable. Refresh Mind.')throw Error('The model changed or is unavailable.')
    }
    return false
  }finally{
    clearTimeout(timer)
    if(request===selection){
      selection=null;loading=false;chatGuide();refresh()
      if(!confirmed){unknownStatus();void poll()}
    }
  }
}
function mindBadge(label,title,tone){
  const b=$('mind')
  clearMessage(b,'title')
  b.title=title
  b.setAttribute('aria-label','Mind · '+title)
  b.firstElementChild.className='dot '+tone
  mindText(label)
  for(const control of $('manner').children)control.title=orderHelp(status)
}
function cancelPoll(){
  polling?.abort()
  polling=null
}
function unknownStatus(){
  status=null;lastPanelStatus='';chatGuide()
  if(mindMode==='providers')holdDraft()
  if(mindMode==='providers')mindBadge('Mind unknown','Waiting for room status','')
  else{mindText(msg('Status unknown'));$('mind').firstElementChild.className='dot'}
  refresh()
}
function resetMind(){
  mindEpoch++
  cancelPoll()
  selection?.abort();selection=null;loading=false;generation=-1
  mindMode='pending';pendingManner=null
  unknownStatus();holdDraft()
}
// Passive host status advertises capabilities. Opening Mind never scans models.
async function poll(){
  if(!room?.live||loading||polling)return
  const request=polling=new AbortController(),connection=room.connection
  const timer=setTimeout(()=>request.abort(),5000)
  let next
  try{next=await room.api('status',{},request.signal)}catch{}
  finally{clearTimeout(timer)}
  if(polling!==request)return
  polling=null
  if(!room.live||connection!==room.connection)return
  if(request.signal.aborted||typeof next?.ready!=='boolean')return unknownStatus()
  if(next.generation<generation)return
  showStatus(next)
  return status===next
}
function showStatus(next){
  const isolated=next.isolated===true||next.provider!=null
  if(isolated&&(!Number.isSafeInteger(next.generation)||!['manual','local','vast'].includes(next.provider)||
    next.ready!==(next.provider!=='manual')))return unknownStatus()
  if(!isolated&&mindMode==='providers')return unknownStatus()
  mindMode=isolated?'providers':'legacy'
  status=next;chatGuide();observe('dockPage') // dock
  if(isolated&&generation!==next.generation){generation=next.generation;holdDraft()}
  const key=panelStatus(status),panelsChanged=key!==lastPanelStatus;lastPanelStatus=key
  voiceOffer(status.voiceSetup,room,toast)
  const m=status.memory||{}
  if(m.gpu)meter('vram',m.gpu.used,m.vramLimit);else text($('vramText'),msg('none'))
  if(Number.isFinite(m.ram))meter('ram',m.ram,m.ramLimit)
  if(isolated){
    const state=mindState(status)
    mindBadge(state.badge,[state.title,state.facts,status.detail].filter(Boolean).join(' · '),state.active?'selected':'off')
  }else if(!loading){
    $('mind').removeAttribute('aria-label')
    const title=status.detail,dot=$('mind').firstElementChild,cls='dot '+(status.ready?'on':'off')
    if(title){clearMessage($('mind'),'title');$('mind').title=title}else localize($('mind'),msg('Open model controls'),'title')
    if(dot.className!==cls)dot.className=cls
    mindText(status.ready?msg('{model} · {count} thoughts a minute',{model:status.label,count:status.minute}):status.demo?msg('Demo mode'):msg('Model offline'))
  }else mindText(status.detail||msg('Loading the model…'))
  refresh(panelsChanged)
}
const statusTimer=setInterval(poll,3000)
const refreshGate=createRefreshGate(renderRefresh)
let panelsDue=false
function refresh(updatePanels=true){if(room?.s.minds&&room.h.minds){panelsDue||=updatePanels;refreshGate.request()}}
function renderRefresh(){
  const updatePanels=panelsDue;panelsDue=false
  if(!room?.s.minds||!room.h.minds)return
  const s=room.s;syncRecipients();if(layout.visible('crew'))crew();inside();cams();door();if(layout.visible('crew'))health?.()
  document.querySelector('dialog.sample-picker[open]')?.sync?.()
  if(pendingManner===manner())pendingManner=null
  for(const b of $('manner').children)pressed(b,b.value===(room.h.settings.manner||'order'))
  const clock=$('clock'),sky=room.h.sky||'',sync=String(!!s.sky.sync)
  if(clock.dataset.sky!==sky||clock.dataset.sync!==sync){
    clock.dataset.sky=sky;clock.dataset.sync=sync
    localize(clock,s.sky.sync?msg('{sky} {note}',{sky,note:msg('The clock runs with your PC.')}):sky,'title')
  }
  const day=isDay(s.sky)
  const hour=Math.floor(s.sky.hour),minute=Math.floor(s.sky.hour%1*60),clockKey=`${day}/${hour}/${minute}`
  if(clock.dataset.time!==clockKey){
    clock.dataset.time=clockKey
    localize(clock,msg(day?'Day {time}':'Night {time}',{time:dateMessage(Date.UTC(2000,0,1,hour,minute),{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'})}))
  }
  const screens=status?.windows?.stream||0,program=s.show?.production?.screen||'live'
  if(output.dataset.linked!==String(!!screens))output.dataset.linked=String(!!screens)
  const outputState=`${program}/${screens}`
  if(output.dataset.state!==outputState){output.dataset.state=outputState;text(output.lastChild,screens?msg('{screen} · {count}',{screen:msg(cap(program)),count:screens}):msg('Stream preview'))}
  const speed=room.h.settings.speed||1;for(const b of $('pace').querySelectorAll('button'))pressed(b,b.value==='0'?!!s.paused:!s.paused&&Number(b.value)===Math.round(speed*10)/10)
  const slowed=!!room.h.speechSlow&&speed>1.02&&(room.h.worldSpeed??speed)<speed-.03,world=Math.round(speed*10)/10,paceKey=`${world}/${slowed}`
  if(paceStatus.dataset.rate!==paceKey){paceStatus.dataset.rate=paceKey;text(paceStatus,msg(slowed?'World {speed}× · slowed for speech':'World {speed}×',{speed:world}))}
  for(const b of $('tools').children)pressed(b,b.value==='walk'?!!room.h.inside:b.value===app.tool.kind||b.value==='move'&&app.tool.kind==='carry'||b.value==='build'&&app.tool.kind==='stamp')
  const walk=$('tools').querySelector('[value="walk"] span'),insideNow=String(!!room.h.inside)
  if(walk.dataset.inside!==insideNow){walk.dataset.inside=insideNow;localize(walk,room.h.inside?msg('Step out'):msg('Step in'))}
  if(updatePanels&&layout.visible('side')){
    if(current==='mind')panels.open(current,$('panel'))
    else panels.refresh()
  }
}
window.addEventListener('drawing-error',e=>toast(e.detail))
let phonePanel
room=connect(key,{
  snapshot(s){observe('snapshot',s);observe('dockSync',true)}, // dock
  studio:shown,redraw,
  ready(){
    // Open on the people when they are together. Free restores the wide shot.
    const crew=Object.values(room.s.people).filter(p=>!p.away)
    if(crew.length===2&&crew.every(p=>Math.hypot(p.x,p.z)<2.8)){
      scene.lookAt((crew[0].x+crew[1].x)/2,(crew[0].z+crew[1].z)/2,5.9,-.13)
      scene.adjustCamera(24,-11)
    }
    show(current||prefs.panel,prefs.side);refresh();observe('sync',room.s)},
  change(kind,data){
    if(kind==='host'){observe('host',data);observe('dockSync',true)} // dock
    if(kind==='host'&&data?.heard)line.result(data.heard)
    liveMic.world()
    if(kind==='host'){
      seatStatus.update(!!room.h.inside,room.s.people?.You,room.h.seatPose)
      if(data.stops){
        for(const [n,id] of Object.entries(data.stops))if(id>(seenStops[n]||0))app.cancelDraft(n)
        seenStops={...data.stops}
      }
      showSaveWarning(saveWarning,data)
      if(room.s.paused&&'hud' in data)redraw()
      phonePanel?.update(data)
    }
    if(kind==='host'&&data?.damaged?.length){
      const message='Damaged entries kept aside: '+data.damaged.join(', ')
      console.warn(message);toast(message)
    }
    if(kind==='instrumentChoices')return panels?.instrumentChoices(data)
    if(kind==='consoleChoices')return panels.consoleChoices(data)
    if(kind==='ran')return panels.ran(data)
    if(current&&kind!=='slow')refresh()
  },
  error(message){
    if(closing&&message===closeFailure){
      closing=false;$('cover').className='off';text($('coverText'),'')
    }
    toast(saveMessage(message))
  },
  note:message=>toast(message==='Saved.'?msg('Saved.'):message),
  state(v,why){
    observe('link')
    observe('dockSync') // dock
    closing=false
    // Full snapshots can repeat on one socket. A replacement engine swaps room.h.
    if(v!=='live'||attachment!==room.connection||hostSnapshot!==room.h){
      panels?.resetMeter()
      attachment=v==='live'?room.connection:null
      hostSnapshot=room?.h
      resetMind()
    }
    liveMic.connection(v==='live')
    line.showLive(prefs.liveMic)
    if(room)room.speech=prefs.speech
    $('cover').className=v==='live'?'off':''
    text($('coverText'),v==='denied'?msg('This window belongs to an earlier session. Close it and start AI World again.'):v==='live'?'':why||msg('Reconnecting…'))
    if(v==='live'){if(current)panels?.visible(layout.visible('side'));poll()}
    else panels?.visible(false)
  },
  closed(){panels?.resetMeter();observe('link');observe('dockSync');resetMind();liveMic.connection(false);line.showLive(false);$('cover').className='';text($('coverText'),msg('Everything is saved. You can close this window.'));setTimeout(()=>window.close(),1500)} // dock
})
// His Stop wins, whatever button or word it comes from: an order said before it is shown and not sent.
const originalSend=room.send.bind(room)
function halt(who,options){
  liveMic.halted(who,options)
  const input=$('spoken-live'),words=input.value.trim()
  if(words){input.value='';line.hold(words,msg('You pressed Stop after you said this.'),{live:true,...liveFor})}
}
function spokenTo(mark){
  try{return JSON.parse(mark)?.[3]||$('to').value}catch{return $('to').value}
}
function halting(words,to,{misheard=false,...options}={}){
  const residents=Object.keys(room?.s?.minds||{}),stop=stopping(words,residents,{misheard})
  if(!stop)return
  const said=stopTargets(words,residents,stop)
  const who=said.all||!said.names.length&&(!to||to==='everyone')?undefined:said.names.length?said.names:[to]
  halt(who,options)
}
room.send=(...args)=>{
  const [kind,...rest]=args
  if(kind==='stop')halt(rest[0])
  else if(kind==='chat'&&!rest[3]?.spoken)halting(rest[1],rest[2])
  return originalSend(...args)
}
const stopPageRecorder=watchViewer(room,'studio')
addEventListener('pagehide',stopPageRecorder,{once:true})
import {studioPhone} from './phonepanel.js'
phonePanel=studioPhone(room,key,$('sound'))
const phone=$('sound').previousElementSibling
phone.id='phone'
const actions={show,shut,clean,residentMenu,menuFor,phone:()=>phone.click(),materials:()=>openSamples()}
panels=extendPanels(createPanels(app),app,actions)
panels.visible(false)
panels.make.computers=c=>{
  const computers=computerView(app,key,pc=>app.pickEggPc(pc,false))
  c.onOpen(()=>computers.setOpen(true));c.onClose(()=>computers.setOpen(false));c.bind(computers.sync)
  return [computers.root,hostFilesPanel(c,room)]
}
panels.make.graphics=c=>{
  const root=h('div.graphics')
  const place=graphicsPanel(root,{get:app.graphics.get,set:app.graphics.change,info:()=>scene.picture.info(),toast})
  c.onOpen(place.open)
  c.onClose(place.close)
  c.bind(place.refresh)
  return [root]
}
panels.list.splice(panels.list.findIndex(t=>t[0]==='code'),0,['computers','Computers','screen'])
panels.list.push(['graphics','Graphics','eye'])
health=installStudio(app,panels,actions)
const navigation=navigationMap(panels.list.map(([panel])=>panel),panels.extra.map(([panel])=>panel))
const rail=navigation.filter(item=>item.entry==='rail'),navGroups=new Map()
for(const {id,group,groupLabel,shortcut} of rail){
  let section=navGroups.get(group)
  if(!section){
    // A group of one needs no heading: its button already says the same.
    const alone=rail.filter(item=>item.group===group).length<2
    section=h('div.nav-group',{'data-nav-group':group,role:'group','aria-label':msg(groupLabel)},alone?null:h('span.nav-group-label',null,msg(groupLabel)))
    navGroups.set(group,section);$('tabs').append(section)
  }
  const item=panels.list.find(([panel])=>panel===id),[,label,pic]=item
  const title=msg('Open {panel}',{panel:msg(label)})+(shortcut?' · '+shortcut:'')
  const b=button('',()=>current===id&&prefs.side?shut(true):show(id),'',{value:id,id:'tab-'+id,role:'tab','aria-controls':'panel',title,'aria-keyshortcuts':shortcut||undefined});b.append(glyph(pic),localize(document.createTextNode(''),msg(label)));section.append(b)
}
// The style sheet shares the window height among the buttons, so the rail fits without scrolling.
$('tabs').style.setProperty('--rail-buttons',rail.length)
$('tabs').style.setProperty('--rail-groups',navGroups.size)
$('tabs').style.setProperty('--rail-labels',$('tabs').querySelectorAll('.nav-group-label').length)
// Words differ in length from language to language. Each heading and button shows all of its text.
// A timer and not an animation frame: the labels are also fitted while the window is hidden.
let railFit=0
const fitRail=()=>{
  clearTimeout(railFit)
  railFit=setTimeout(()=>{
    for(const label of $('tabs').querySelectorAll('.nav-group-label'))fitText(label)
    for(const b of $('tabs').querySelectorAll('button'))fitText(b,{tall:true})
  },0)
}
const railWords=new MutationObserver(fitRail),railSize=new ResizeObserver(fitRail)
railWords.observe($('tabs'),{subtree:true,characterData:true,childList:true});railSize.observe($('tabs'))
fitRail()
shown.then(()=>panels.warm(['stream','stage','world','computers',...Object.keys(panels.make)]))
const initialGraphics=app.quality();if(!initialGraphics.ok)tellDetail(initialGraphics.asked,initialGraphics.drawn);hint();cams()

const worldSize=new ResizeObserver(([e])=>{aspect=e.contentRect.width/Math.max(1,e.contentRect.height);redraw()})
worldSize.observe($('world'))
const hud=createHud($('hud'),scene),field_=v=>(v<1?v.toFixed(1):Math.round(v))+'° wide'
const picturePacing={fps:60,maxInputSkips:2} // bench
const pictures=createPictureGate(picturePacing.fps,picturePacing.maxInputSkips)
const paintEvents=new AbortController()
for(const event of ['click','input','change','keydown','keyup','visibilitychange'])
  document.addEventListener(event,e=>{
    if(e.target!==$('say')&&!observe('ownsDock',e.target))redraw() // dock
    if(event==='visibilitychange'&&document.hidden)observe('interrupt')
  },{capture:true,signal:paintEvents.signal})
scene.ready.then(redraw,redraw)
shown.then(redraw)
function resumeHud(){redraw();hud.resume();observe('resume');panels.visible(layout.visible('side')&&room.live);window.addEventListener('pagehide',suspendHud,{once:true})}
function suspendHud(e){
  hud.dispose();observe('dispose');panels.visible(false)
  if(e.persisted){window.addEventListener('pageshow',resumeHud,{once:true});return}
  paintEvents.abort();cancelAnimationFrame(animation)
  selection?.abort();selection=null;cancelPoll();clearInterval(repeatKeys);clearInterval(statusTimer);clearTimeout(toastTimer)
  worldSize.disconnect();railWords.disconnect();railSize.disconnect();clearTimeout(railFit);stopBarFit()
  panels.dispose();refreshGate.dispose();layout.dispose();scene.dispose()
}
window.addEventListener('pagehide',suspendHud,{once:true})
let last=performance.now(),lastPicture=last,looked=0,captionOn=false,animation
function frame(now){
  animation=requestAnimationFrame(frame)
  const dt=Math.min(.1,(now-last)/1000);last=now
  if(document.hidden)return
  if(brakes)pixelController.observe(dt*1000,now)
  if(viewerBuffer(scene,pixelBase[0],pixelBase[1],brakes?pixelController.scale:1))repaint=true
  let s=room.view();if(!s.people)return
  drive(dt)
  if(view==='Walk'&&s.people.You&&!s.people.You.ride&&turn.on){
    // Looking around answers at once. The world hears about it a moment later.
    s={...s,people:{...s.people,You:{...s.people.You,yaw:turn.yaw,pitch:turn.pitch}}}
    if(turn.dirty&&now-turn.sent>40){turn.sent=now;turn.dirty=false;room.send('face',turn.yaw,turn.pitch)}
  }
  if(observerDraw||!prefs.tags&&s.show)s={...s,show:{...s.show,names:false}} // look
  if(app.who&&!s.people[app.who])scene.select(null)
  if(view==='Stage')scene.setShot(stageShot(s,aspect))
  if(view==='Arena'){
    const shot=arenaShot(s,Vector3)
    if(shot)scene.setShot(shot)
    else look('Orbit')
  }
  const lens=view==='Stage'||view==='Arena'||view==='Test'?'Live':lensOf(s,view==='Live'?director.update(s,dt,scene.setShot,Vector3):view,director.subject)
  sound.update(s)
  // Gate only stationary Studio pictures. Keep input, sound, vehicle polling,
  // directed cameras and viewer telemetry on their original frame clocks.
  const asleep=!!scene.asleep,covered=!!scene.picture?.loading
  const idle=s.paused&&!covered&&!held.size&&!s.people.You?.ride&&app.tool.kind==='select'&&
    (view==='Orbit'||view==='Top'||s.minds?.[view])
  const draw=(!idle||repaint)&&(pictures(now,!!navigator.scheduling?.isInputPending?.())||cleanFrame)&&!document.hidden&&!asleep
  cleanFrame=false
  let drawn
  if(draw){
    // Placement previews clear after the draw, so paint the cleared frame too.
    repaint=covered||editing
    editing=app.tool.kind!=='select'
    drawn=scene.render(covered?s:panels.preview(s),carFrame(s,room,scene,lens,toast,now,held),idle?0:Math.min(.1,(now-lastPicture)/1000),view==='Walk'&&!!room.h.inside,covered?null:observerDraw)
    showStepView()
    lastPicture=now
  }
  else if(asleep){scene.render(s,lens,0,view==='Walk'&&!!room.h.inside);lastPicture=now}
  else if(idle&&!repaint)lastPicture=now // Don't count intentional rest as animation time.
  if(draw&&!covered&&(room.h.hud||!$('hud').hidden))hud.update(view,room.h.hud,s)
  const tube=$('tube'),hideTube=lens!=='Scope'||!s.scope;if(tube.hidden!==hideTube)tube.hidden=hideTube;if(!tube.hidden)text(tube.firstChild,s.scope.name?msg('{name}, field {fov}',{name:s.scope.name,fov:field_(s.scope.fov)}):msg('Field {fov}',{fov:field_(s.scope.fov)}))
  if(draw&&!covered)preview()
  if(view==='Walk'&&now-looked>220&&app.tool.kind==='select'){looked=now;const a=aimed(),c=a?.kind==='block'&&room.s.blocks?.[a.cell.join()];hint(!turn.on?'Click to look around':a?.kind==='resident'?a.name:a?.kind==='thing'?room.s.things.find(t=>t.id===a.id)?.name:a?.kind==='item'?nameOf(a.id):c&&kinds[c[0]]?.use?cap(blockLabel(c[0])):'')}
  const c=s.caption,on=!!c&&s.time>=c.at-.1&&s.time<c.until+.3;if(on)text($('caption'),[c,c.other].filter(Boolean).map(r=>r.who+': '+(r.part||r.text)).join('   ·   '));if(on!==captionOn){captionOn=on;$('caption').classList.toggle('on',on)}
  observerFrame?.(now,!!drawn&&!covered,idle,asleep||covered,dt*1000)
}
animation=requestAnimationFrame(frame)
window.egg={room,scene,app,get observer(){return observer},get picturePacing(){return {...picturePacing}}} // bench
