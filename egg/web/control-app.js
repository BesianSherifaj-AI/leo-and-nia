import {isDay} from './sky-phase.js'
import {createLink,holdWindow,watched} from './screen-link.js'
import {connect} from './remote.js'
import {graphicsPanel} from './graphicspanel.js'
import {readGraphics,stepOf} from './graphics.js'
import {createPanels} from './panels.js'
import {extendPanels} from './inspectorpanel.js'
import {directorPanel} from './director-panel.js'
import {studioPhone} from './phonepanel.js'
import {createMind} from './control-mind.js'
import {createTalk,guardSend} from './control-talk.js'
import {saveMessage} from './save-status.js'
import {voiceOffer} from './voiceoffer.js'
import {carKey} from './vehiclehost.js'
import {computerView} from './computerview.js'
import {kinds} from './grid.js'
import {gadgets,machines} from './kits.js'
import {createRefreshGate} from './layout.js'
import {portrait} from './studiopanel.js'
import {blockReplayShortcut} from './block-history.js'
import {$,h,text,button,group,field} from './ui.js'
import {msg,localize,startLanguage,dateMessage} from './lang.js'
import {activityText,drawingText} from './activitylabels.js'

async function start(){
void startLanguage()

const $box=(storage,name,value)=>{try{return value===undefined?storage.getItem(name):storage.setItem(name,value)}catch{return null}}
const key=location.hash.slice(1)||$box(sessionStorage,'studio')||''
$box(sessionStorage,'studio',key)
history.replaceState(null,'',location.pathname)
const volumeKeys=['master','voice','piano','effects','music']
const defaults={quality:'mid',tags:true,master:.9,voice:1,piano:.8,effects:.7,music:0,speech:'',sayNow:true,liveMic:false,
  liveMicDelay:3000,guiRepair:false,private:false,section:'person',who:null}
let storageFailed=false,store, prefs={...defaults}, room, state={}, panels, talk, mind, phonePanel, app, brush, form, link, lease, refreshGate
let current='person', panelsDue=false, readyOnce=false, firstState=true, leaveStarted=false, roomIsClosed=false, storeWritable=true, quitPressed=false
let toastTimer, placeTimer, notes=[], seenCount=0, cards=new Map(), lastPressed=null, pending=[], keptTexts={}, knownPicture={...prefs}, speaking=false, peerClosed=false, personWaits=false
const restoredCode=new WeakSet(), textValues=new WeakMap()
const listeners=new AbortController()
// Two columns need a panel without a height of its own, so its frame scrolls. Pages that go back to the top reach the frame through this.
Object.defineProperty($('panel'),'scrollTop',{get:()=>$('panel-scroll').scrollTop,set:v=>{$('panel-scroll').scrollTop=v}})
const toast=value=>{
  text($('toast'),value)
  $('toast').classList.add('on')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').classList.remove('on'),4200)
}
const writeStore=()=>{
  if(!storeWritable||!store)return
  store.prefs=Object.fromEntries(Object.entries(prefs).filter(([k])=>!['quality','tags',...volumeKeys,'liveMic'].includes(k)))
  store.seen=Object.fromEntries(['quality','tags',...volumeKeys].map(k=>[k,prefs[k]]))
  store.texts=keptTexts
  // The Stage shares localStorage. Keep words in this window only. A stale
  // copy after a quota failure must always reopen with Private selected.
  const draft=store.draft&&{...store.draft,private:true}
  try{sessionStorage.setItem('egg-control',JSON.stringify({...store,draft}))}
  catch{storageFailed=true;toast(msg('Save failed. Keep the studio open.'))}
}
function saveDraft(draft){
  if(!storeWritable)return
  store.draft=draft
  writeStore()
}
function keep(){writeStore()}
function readKept(){
  let values=[]
  try{values=JSON.parse($box(localStorage,'egg-kept')||'[]')||[];localStorage.removeItem('egg-kept')}catch{}
  for(const item of values)addNote(item.kind||'note',item.text||'',item.at)
  if(values.length)toast(msg({one:'{count} kept message',other:'{count} kept messages'},{count:values.length}))
}
function addNote(kind,value,at=Date.now()){
  notes.push({at,kind,text:String(value)})
  if(notes.length>50){
    const removed=notes.length-50
    notes=notes.slice(-50)
    seenCount=Math.max(0,seenCount-removed)
  }
  updateMessages()
}
function updateMessages(){
  const count=Math.max(0,notes.length-seenCount)
  $('messages').dataset.count=String(count)
  text($('messages'),count?msg('Messages ({count})',{count}):msg('Messages'))
}
function openMessages(){
  seenCount=notes.length
  updateMessages()
  const d=$('messages-box')
  d.replaceChildren(h('h2',null,msg('Messages')),...notes.map(n=>h('p.note',null,h('time',null,new Date(n.at).toLocaleTimeString()),' ',n.text)),button(msg('Close'),()=>d.close()))
  d.showModal()
}
function known(kind,id){
  if(kind==='who')return typeof id==='string'&&(!room?.s?.minds||Object.hasOwn(room.s.minds,id))
  if(kind==='thing')return !!room?.s?.things?.some(t=>t.id===id)
  if(kind==='item')return Object.hasOwn(room?.s?.items||{},id)
  if(kind==='block')return Object.hasOwn(kinds,id)
  if(kind==='gadget')return Object.hasOwn(gadgets,id)
  if(kind==='machine')return Object.hasOwn(machines,id)
  return false
}
function rememberMessage(type,data){
  if(!readyOnce&&['hello','open','talk','state','brush'].includes(type)){
    pending.push([type,data])
    if(type==='state'){pending=pending.filter(([name])=>name!=='state');pending.push([type,data])}
    return
  }
  handlers[type]?.(data)
}
const handlers={
  hello(){if(!readyOnce)return;readKept();refreshGate.request();if(!firstState)shareBrush()},
  brush(data={}){brush.apply(data.brush||{});form.apply(data.form||{})},
  state(data={}){
    state=data
    if(data.tool)app.tool=data.tool
    if(firstState){firstState=false;brush.apply(data.brush||{});form.apply(data.form||{})}
    const picture=data.picture||{}
    if(picture.quality!==undefined)prefs.quality=knownPicture.quality=picture.quality
    if(data.tags!==undefined)prefs.tags=knownPicture.tags=data.tags
    for(const k of volumeKeys)if(data.volumes?.[k]!==undefined)prefs[k]=knownPicture[k]=data.volumes[k]
    room.speech=prefs.speech
    writeStore()
    refresh()
  },
  open(data={}){
    window.focus()
    if(data.who&&known('who',data.who))select(data.who,false)
    if(!data.section)return
    if(data.section==='talk')talk?.focus()
    else if(data.section==='messages')openMessages()
    else show(data.section)
  },
  talk(data={}){talk?.record(!!data.on,false)},
  'bye.newer'(){if(readyOnce)leave(false,true);else pending.push(['bye.newer'])}
}
const on={
  hello:()=>rememberMessage('hello'),
  brush:data=>rememberMessage('brush',data),
  state:data=>rememberMessage('state',data),
  open:data=>rememberMessage('open',data),
  talk:data=>rememberMessage('talk',data),
  'bye.newer':()=>handlers['bye.newer']()
}
link=createLink('director',{known,on,peer})
lease=await holdWindow('director',{link})
if(!lease.held){
  link.close()
  $('cover').className=''
  text($('coverText'),msg('Director could not open. Close this window and try again.'))
  return
}

// store
try{
  const raw=$box(sessionStorage,'egg-control')||$box(localStorage,'egg-control')
  try{localStorage.removeItem('egg-control')}catch{storageFailed=true}
  store=raw?JSON.parse(raw):null
  if(store?.v!==1)store=null
}catch{store=null}
if(!store){
  let old=null
  try{old=JSON.parse($box(localStorage,'egg')||'null')}catch{}
  store={v:1,prefs:{},draft:null,texts:{},place:null,seen:{}}
  for(const k of ['speech','sayNow','liveMicDelay','guiRepair'])if(old?.[k]!==undefined)store.prefs[k]=old[k]
  for(const k of ['quality','tags',...volumeKeys])if(old?.[k]!==undefined)store.seen[k]=old[k]
}
// Only an explicit choice enables the repaired layout, including migrated settings.
prefs={...defaults,...store.prefs,...store.seen,liveMic:false,guiRepair:store.prefs?.guiRepair===true}
knownPicture={...prefs}
keptTexts=store.texts||{}
if(prefs.guiRepair===true)document.documentElement.dataset.gui='2'
if(store.place){try{resizeTo(store.place.w||1100,store.place.h||900);moveTo(store.place.x,store.place.y)}catch{}}
else try{resizeTo(1100,900)}catch{}
let lastPlace=''
function placeNow(){
  try{
    const place={x:screenX,y:screenY,w:outerWidth,h:outerHeight},value=JSON.stringify(place)
    if(value===lastPlace)return
    lastPlace=value;store.place=place;writeStore()
  }catch{}
}

// the line to the Stage
async function ask(type,data={}){
  const answer=await link.ask(type,data)
  if(answer?.ok&&!answer.why)return answer
  const sentences={
    closed:'The game screen is not open',
    nobody:'That resident has left.',
    nothing:'It is not there any more.',
    nostage:'Open the stage first.',
    busy:'The world is still loading.',
    bad:'That did not work.',
    blocked:'No clear angle found. Using the usual view.'
  }
  const sentence=sentences[answer?.why]
  if(sentence){
    const target=lastPressed?.isConnected?lastPressed:null
    if(target){
      document.querySelectorAll('small.beside').forEach(node=>node.remove())
      const note=h('small.beside',{role:'status'},msg(sentence))
      target.after(note)
      setTimeout(()=>note.remove(),6000)
    }
    else toast(msg(sentence))
  }
  return answer
}
function peer(open,why){
  text($('stage-state'),msg(open?'Game screen open':'Game screen not open'))
  $('open-stage').hidden=!!open
  if(open)peerClosed=false
  else if(!peerClosed&&['bye','lock'].includes(why)&&room?.live){
    peerClosed=true
    room.send('releaseControls')
  }
}
brush=watched({block:'red',data:0,face:'away',shape:'one',high:3,corner:null},shareBrush)
form=watched({shape:'box',w:2,h:1,d:1,turn:0,tilt:0,roll:0,color:'cream',mat:'plain'},shareBrush)
function shareBrush(){
  if(!brush||!form)return
  const b=brush.value,f=form.value
  link.tell('brush',{brush:{block:b.block,data:b.data,face:b.face,shape:b.shape,high:b.high},
    form:{shape:f.shape,w:f.w,h:f.h,d:f.d,turn:f.turn,tilt:f.tilt,roll:f.roll,color:f.color,mat:f.mat}})
}
const scene={
  get following(){return state.following},
  get focus(){return state.focus||{x:0,z:0}},
  track:name=>ask('follow',{who:name||null}),
  select(){},setShot(){},setQuality(){},sleep(){},
  async capture(){throw Error()}
}
refreshGate=createRefreshGate(renderRefresh)

// app
app={
  who:null,tool:{kind:'select'},brush:brush.value,form:form.value,prefs,toast,scene,
  guardOrders:true,
  get room(){return room},
  get view(){return state.view||'Orbit'},
  keep,
  get mindMode(){return mind?.mode},
  get mindEpoch(){return mind?.epoch},
  status:()=>mind?.status(),
  loading:()=>mind?.loading(),
  poll:()=>mind?.poll(),
  cancelPoll:()=>mind?.cancelPoll(),
  switchMind:(...args)=>mind?.switchMind(...args),
  load:(...args)=>mind?.load(...args),
  reset:(...args)=>mind?.reset?.(...args),
  pickEggPc(pc,switchInput=true){
    app.eggPc=pc
    if(switchInput)room.send('pcInput',pc,'egg')
    show('code')
  },
  eggPc:'leo',
  voiceClipURL:id=>'/voice/'+encodeURIComponent(id)+'.wav?k='+encodeURIComponent(key),
  tone:n=>{
    const look=room?.s.cast?.[n]?.look
    return n==='You'?'#7d97e0':look?.tag||look?.shirt||'#7d97e0'
  },
  select,
  draft(n){
    if(n&&!known('who',n))return
    select(n,false)
    talk.draft(n)
  },
  canSendChat:()=>talk.canSend(),
  setManner:value=>talk.setManner(value),
  order:words=>talk.order(words),
  focusChat:()=>talk.focus(),
  liveMicrophone:on=>talk.liveMicrophone(on),
  liveMicDelay:value=>talk.liveMicDelay(value),
  arm(tool){
    app.tool=tool
    app.brush.corner=null
    const what=tool.what&&typeof tool.what==='object'?{kind:tool.what.kind,id:tool.what.id}:null
    const payload={kind:tool.kind,name:tool.name??null,who:tool.who??null,what,back:tool.back??null}
    const type=tool.kind==='select'?'disarm':'arm'
    ask(type,tool.kind==='select'?{}:{tool:payload}).then(answer=>{
      if(!answer.ok)app.tool={kind:'select'}
      else if(tool.kind!=='select')toast(msg('Now click a place on the game screen.'))
      refreshGate.request()
    })
    refreshGate.request()
  },
  carry(what){app.arm({kind:'carry',what,back:app.tool.kind==='move'?'move':'select'})},
  look(id){if(id!=='Test')return ask('view',{name:id})},
  follow(name){return ask('follow',{who:state.following===name?null:name})},
  goTo(x,z,far=11,y=0,angle){return ask('goto',{x,z,far,y,...(angle?{angle}:{})})},
  goToLandmark(x,z,far){return ask('landmark',{x,z,far})},
  frameBody(who){return ask('frame.body',{who})},
  clearBodyFrame(){return link.ask('frame.body',{who:null})},
  bring(name){
    const person=room.s.people?.You
    const at=room.h.inside&&person?
      {x:person.x+Math.sin(person.yaw)*1.4,z:person.z-Math.cos(person.yaw)*1.4,y:person.y}:
      state.focus?{x:state.focus.x,z:state.focus.z}:null
    if(!at)return toast(msg('The game screen is not open'))
    room.send('resident','teleport',name,at)
  },
  join:joinBox,
  quality:qualityUpdate,
  volumes:volumeUpdate,
  renamed(old,name){if(app.who===old)setTimeout(()=>select(name),700)},
  copyStream,
  openGraphics(){show('graphics')},
  openVoices(){show('voices')},
  refresh:()=>refresh(),
  layoutRepair(){
    if(prefs.guiRepair===true)document.documentElement.dataset.gui='2'
    else document.documentElement.removeAttribute('data-gui')
    keep()
    refresh()
  }
}
function select(n,open=true){
  app.who=n
  prefs.who=n
  keep()
  link.tell('select',{who:n||null})
  talk?.choose(n)
  if(open&&(n||current==='person'))show('person')
  else if(current==='person')show('person')
  refresh()
}
function show(id){
  if(!panels?.make[id]||id==='phone'||id==='materials')id='chat'
  if(id!==current)$('panel').scrollTop=0
  current=id
  prefs.section=id
  keep()
  for(const tab of $('tabs').querySelectorAll('[role=tab]')){
    const selected=tab.value===id||tab.value==='more'&&
      !['person','mind','chat','world','stream','settings'].includes(id)
    tab.setAttribute('aria-selected',String(selected))
  }
  $('panel').dataset.id=id
  // The world comes before the minds. A resident's page opened in between shows only the list and is opened again.
  personWaits=id==='person'&&!!app.who&&!room?.h?.minds?.[app.who]
  if(room?.live)panels.open(id,$('panel'))
  panels.visible(!!room?.live)
  restoreKept()
  marks()
}
function qualityUpdate(){
  for(const name of ['quality','tags']){
    if(prefs[name]===knownPicture[name])continue
    const type=name==='quality'?'picture':'tags'
    const data=name==='quality'?{key:name,value:prefs[name]}:{on:prefs[name]}
    ask(type,data).then(answer=>{
      if(!answer.ok){prefs[name]=knownPicture[name];refresh()}
      else knownPicture[name]=prefs[name]
    })
  }
  keep()
}
function volumeUpdate(){
  for(const name of volumeKeys){
    if(prefs[name]===knownPicture[name])continue
    ask('volume',{key:name,value:prefs[name]}).then(answer=>{
      if(!answer.ok){prefs[name]=knownPicture[name];refresh()}
      else knownPicture[name]=prefs[name]
    })
  }
  keep()
}
function partnerBox({words,open}){
  const input=Array.from($('panel').querySelectorAll('input,textarea'))
    .find(node=>words&&node.value.trim()===words.trim())
  const dialog=$('join-box')
  const give=()=>{if(input&&!input.value.trim())input.value=words}
  dialog.replaceChildren(
    h('p',null,msg('Two residents cannot share a private order. Viewers may see these words.')),
    button(msg('Send openly'),async()=>{dialog.close();if(await open()===false)give()}),
    button(msg('Cancel'),()=>{dialog.close();give()})
  )
  dialog.oncancel=event=>{event.preventDefault();dialog.close();give()}
  dialog.showModal()
  dialog.querySelector('button:last-child')?.focus()
}
function giveBack(words){
  if(!words)return
  const input=Array.from($('panel').querySelectorAll('input,textarea'))
    .find(node=>node.value.trim()===words.trim())
  queueMicrotask(()=>{if(input&&!input.value)input.value=words})
}
async function copyStream(options={}){
  const liveUrl=mind?.status()?.liveUrl
  if(!liveUrl)return toast(msg('The stream link is not ready yet.'))
  const url=new URL(liveUrl,location.origin)
  if(url.origin!==location.origin||url.pathname!=='/live')return toast(msg('The local viewer address has changed. Reopen this window.'))
  for(const [name,value] of Object.entries(options))url.searchParams.set(name,value)
  try{await navigator.clipboard.writeText(url.href);toast(msg('Link copied. Paste it into a browser source.'))}
  catch{toast(msg('Clipboard unavailable. Allow clipboard access for this local window and try again.'))}
}
function joinBox(){
  const name=h('input',{maxLength:16,placeholder:msg('Leave empty for a surprise')})
  const persona=h('textarea',{rows:3,maxLength:400,
    placeholder:msg('You are curious and a bit clumsy. You love machines.')})
  const many=h('input',{type:'number',min:1,max:28,value:1})
  const where=h('select',null,
    h('option',{value:''},msg('By the door')),
    h('option',{value:'view',disabled:!state.focus},msg('Where I am looking')))
  const form_=h('form',{method:'dialog'},
    h('h2',null,msg('Who moves in?')),
    h('div.two',null,field(msg('Name'),name),field(msg('How many'),many)),
    field(msg('Personality'),persona,
      msg('Empty means one of the ready characters. Looks and voice can be changed afterwards.')),
    field(msg('Where'),where),
    h('div.row',null,h('span.grow'),button(msg('Cancel'),()=>$('join-box').close(),'quiet'),
      h('button.main',null,msg('Add'))))
  form_.onsubmit=event=>{
    event.preventDefault()
    const at=where.value&&state.focus?{x:state.focus.x,z:state.focus.z}:undefined
    room.send('resident','add',{
      name:name.value.trim()||undefined,
      persona:persona.value.trim()||undefined,
      count:Number(many.value)||1,
      at
    })
    $('join-box').close()
  }
  $('join-box').replaceChildren(form_)
  $('join-box').showModal()
  name.focus()
}

// messages
function addTab(id,label){
  $('tabs').append(button(msg(label),()=>show(id),'',
    {value:id,role:'tab','aria-selected':'false'}))
}
function openOld(){window.open('/?screen=old#'+key,'egg-old','noopener,width=1500,height=940')}

// room
function ready(){
  readyOnce=true
  // The panels of a resident need somebody chosen: the last one, else the first.
  select(prefs.who&&known('who',prefs.who)?prefs.who:Object.keys(room.s.minds)[0]||null,false)
  for(const [type,data] of pending.splice(0))handlers[type]?.(data)
  show(prefs.section||'person')
  panels.visible(true)
  refresh()
}
function change(kind,data){
  if(kind==='host')phonePanel?.update(data)
  if(kind==='host'&&data?.damaged?.length){
    toast(msg('Damaged entries kept aside: {items}',{items:data.damaged.join(', ')}))
  }
  if(kind==='ran')panels?.ran(data)
  else if(kind!=='slow')refresh()
}
function roomState(value,why){
  if(value!=='live')quitPressed=false
  mind?.state(value)
  talk?.connection(value==='live')
  if(room)room.speech=prefs.speech
  $('cover').className=value==='live'?'off':''
  const coverText=value==='denied'?
    msg('This window belongs to an earlier session. Close it and start AI World again.'):
    value==='live'?'':why||msg('Reconnecting…')
  text($('coverText'),coverText)
  if(value==='live'){
    if(readyOnce&&$('panel').dataset.id!==current)show(current)
    panels?.visible(true)
    refresh()
  }
  else panels?.visible(false)
}
function roomClosed(){
  roomIsClosed=true
  mind?.state('closed')
  talk?.connection(false)
  $('cover').className=''
  text($('coverText'),msg('Everything is saved. You can close this window.'))
  setTimeout(()=>window.close(),1500)
}
room=connect(key,{feed:'D',
  ready,change,
  error(message){
    const notice=saveMessage(message)
    addNote('error',notice)
    toast(notice)
    if(quitPressed||leaveStarted)$('cover').className='off'
    quitPressed=false
  },
  note(message){addNote('note',message);toast(message)},
  state:roomState,
  closed:roomClosed
})
guardSend(room,{isPrivate:()=>$('private').checked,ask:partnerBox,giveBack,cancelDraft:n=>talk?.cancelDraft(n)})
mind=createMind({room:()=>room,toast,refresh,hold:()=>talk.hold(),guide:()=>talk.guide(),voices:info=>voiceOffer(info,room,toast)})
talk=createTalk({room:()=>room,mind:()=>mind,prefs,keep,toast,refresh,show,key,chosen:()=>app.who,kept:store.draft,saveDraft})

// panels
panels=extendPanels(createPanels(app),app,{show,shut(){},clean(){},residentMenu:null,menuFor:null,editorHistory:true,phone:()=>$('phone-place').previousElementSibling?.click(),materials:openOld})
const morePanel=panels.make.more,worldPanel=panels.make.world,streamPanel=panels.make.stream
panels.make.stream=c=>{const parts=streamPanel(c);parts.splice(2,0,...directorPanel(c,app));return parts}
panels.make.more=c=>[
  ...morePanel(c),
  // The list above leaves these two out; in today's screen they have a button of their own.
  group(msg('Also here'),h('div.chips',null,button(msg('Stage'),()=>show('stage')),button(msg('Animals'),()=>show('animals')))),
  group(msg('Only in the old screen for now'),
    button(msg('Open the old screen'),openOld),
    h('p.note',null,msg('The old screen shows everything and draws the world a second time.')))
]
panels.make.world=c=>{
  const parts=worldPanel(c)
  const names=()=>Object.keys(room.s.minds||{})
  const residents=c.list(()=>names().flatMap(name=>[button(msg('{name}’s eyes',{name}),()=>app.look(name)),button(msg('Follow {name}',{name}),()=>app.follow(name))]),()=>JSON.stringify(names()),'div.chips')
  const directing=group(msg('Directing'),residents)
  directing.setAttribute('data-directing','')
  const camera=group(msg('Camera on the game screen'),
    c.segments([
      ['Orbit',msg('Orbit')],['Live',msg('Director')],
      ['Top',msg('Overhead')],['Scope',msg('Telescope')]
    ],()=>app.view,value=>app.look(value)),
    button(msg('Reset'),()=>ask('view.reset',{})),
    c.toggle(msg('Hide the buttons on the game screen'),
      ()=>!!state.hidden,on=>ask('clean',{on})))
  return [directing,parts[0],camera,...parts.slice(1)]
}
panels.make.graphics=c=>{
  const root=h('div')
  const place=graphicsPanel(root,{
    get(name){
      if(state.picture?.graphics)return state.picture.graphics[name]
      const initial=readGraphics({quality:prefs.quality})
      return name==='step'?stepOf(initial):initial[name]
    },
    async set(key,value){
      const result=await ask('picture',{key,value})
      if(result.why==='detail')return {ok:false,asked:key==='step'?2:value,now:state.picture?.info?.drawn}
      return {...result,invalid:!result.ok}
    },
    info(){
      const i=state.picture?.info
      return i?{pictures:i.pictures,detail:i,gpuMs:{total:i.ms}}:{}
    },
    toast
  })
  c.onOpen(place.open);c.onClose(place.close);c.bind(place.refresh)
  return [root]
}
panels.make.computers=c=>{
  const view=computerView(app,key,pc=>app.pickEggPc(pc,false))
  c.onOpen(()=>view.setOpen(true))
  c.onClose(()=>view.setOpen(false))
  c.bind(view.sync)
  return [h('p.note',null,msg('Egg workshop screen'),' · ',msg('Viewers see this screen.')),view.root]
}
for(const [id,label] of [['person','Leo and Nia'],['mind','Mind'],['chat','Chat'],['world','World'],['stream','Stream'],['settings','Settings'],['more','More']])addTab(id,label)
phonePanel=studioPhone(room,key,$('phone-place'),{note:msg('Viewers hear what residents say on a call.')})

function renderRefresh(updatePanels=true){
  if(!room?.s?.minds||!room.h?.minds)return
  talk?.recipients()
  if(app.who&&!Object.hasOwn(room.s.minds,app.who))select(null,false)
  renderCards()
  renderClock()
  $('pause').setAttribute('aria-pressed',String(!!room.s.paused))
  text($('pause'),msg(room.s.paused?'Go on':'Pause'))
  talk?.update()
  renderAlert()
  if(personWaits&&current==='person'&&room.h.minds[app.who])show('person')
  if(updatePanels&&panelsDue){
    panelsDue=false
    if(current==='mind')panels.open(current,$('panel'))
    else panels.refresh()
  }
  restoreKept()
  marks()
}
function refresh(updatePanels=true){
  if(!room?.s?.minds||!room.h?.minds)return
  panelsDue||=updatePanels
  refreshGate.request()
}
// cards
function renderCards(){
  const root=$('cards'),names=Object.keys(room.s.minds||{})
  for(const [name,card] of cards){
    if(names.includes(name))continue
    card.root.remove()
    cards.delete(name)
  }
  names.forEach((name,index)=>{
    let card=cards.get(name)
    if(!card){
      const pick=button('',()=>select(name),'resident-pick')
      const face=portrait(name),label=h('b'),doing=h('span.resident-status'),mood=h('small.resident-status'),tasks=h('small')
      pick.append(face,label,doing,mood,tasks)
      const stop=button(msg('Stop {name}',{name}),()=>room.send('stop',name))
      const free=button(msg('Set {name} free',{name}),()=>room.send('free',name))
      const follow=button(msg('Follow {name}',{name}),()=>app.follow(name))
      const eyes=button(msg('{name}’s eyes',{name}),()=>app.look(app.view===name?'Orbit':name))
      const node=h('article.resident-card',null,pick,stop,free,follow,eyes)
      card={root:node,pick,label,doing,mood,tasks,follow,eyes}
      cards.set(name,card)
    }
    if(root.children[index]!==card.root){
      root.insertBefore(card.root,root.children[index]||$('join'))
    }
    const mindState=room.s.minds[name],host=room.h.minds?.[name]||{}
    const active=(host.tasks||[]).filter(task=>
      ['waiting','active','paused'].includes(task.status)).length
    const energy=Number.isFinite(mindState.mood?.energy)?Math.round(mindState.mood.energy):null
    const focus=Number.isFinite(mindState.mood?.focus)?Math.round(mindState.mood.focus):null
    const feeling=host.feeling||mindState.feeling||msg('Mood unknown')
    const fields=[feeling,
      energy===null?'':msg('{label} {count}',{label:msg('Energy'),count:energy}),
      focus===null?'':msg('{label} {count}',{label:msg('Focus'),count:focus})
    ].filter(Boolean),mood={toString:()=>fields.join(' · ')}
    const activity=(mindState.doing?.kind==='draw'&&drawingText(mindState.label))||mindState.doing?.title||activityText(mindState.label)||msg('Free')
    text(card.label,name)
    text(card.doing,activity);localize(card.doing,activity,'title')
    localize(card.mood,mood);localize(card.mood,mood,'title')
    text(card.tasks,msg('{count} tasks',{count:active}))
    card.pick.setAttribute('aria-pressed',String(app.who===name))
    card.follow.setAttribute('aria-pressed',String(state.following===name))
    card.eyes.setAttribute('aria-pressed',String(app.view===name))
  })
}
function renderClock(){
  const sky=room.s.sky||{}
  const hour=Math.floor(sky.hour||0),minute=Math.floor((sky.hour||0)%1*60)
  const day=isDay(sky)
  const key_=String(!!sky.sync)+'/'+day+'/'+hour+'/'+minute
  if($('clock').dataset.key===key_)return
  $('clock').dataset.key=key_
  const time=dateMessage(Date.UTC(2000,0,1,hour,minute),
    {hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'})
  localize($('clock'),msg(day?'Day {time}':'Night {time}',{time}))
  const skyName=room.h.sky||''
  const title=sky.sync?msg('{sky} {note}',{sky:skyName,note:msg('The clock runs with your PC.')}):skyName
  localize($('clock'),title,'title')
}
function renderAlert(){
  const alert=$('alert')
  if(room.h.saved==='Save failed'){
    const reason=saveMessage(room.h.saveError)||msg('Save failed. Keep the studio open.')
    if(!alert.querySelector('button'))alert.replaceChildren(h('span'),button(msg('Try saving again'),()=>room.send('save')))
    localize(alert.firstChild,reason)
    alert.hidden=false
  }else{
    alert.hidden=true
    if(alert.firstChild)alert.replaceChildren()
  }
}
// marks
function marks(){
  const root=$('panel')
  const labelOf=node=>[...node.childNodes].filter(child=>!child.matches?.('.old-only'))
    .map(child=>child.textContent||'').join('').trim()
  const oldLabels=['Enable controls','Take a fresh look','Frame face',
    'Materials','Open materials'].map(label=>String(msg(label)))
  for(const node of root.querySelectorAll('button')){
    const oldOnly=oldLabels.includes(labelOf(node))||node.value==='materials'
    if(oldOnly&&!node.querySelector('.old-only')){
      node.append(h('small.old-only',null,msg('Only in the old screen for now')))
    }
  }
  for(const input of root.querySelectorAll('input[aria-label],textarea[aria-label]')){
    const label=input.getAttribute('aria-label'),form_=input.closest('form')
    if([String(msg('New task')),String(msg('Idea')),String(msg('Invent'))].includes(label)&&form_){
      form_.classList.add('director-order')
      if(!form_.querySelector('.order-mark'))form_.append(h('small.order-mark',null,msg('PRIVATE')))
    }
    if(label===String(msg('Words to say'))&&form_&&!form_.querySelector('.viewer-note')){
      form_.append(h('small.viewer-note',null,msg('Viewers hear this.')))
    }
  }
  const activity=[...root.querySelectorAll('select')].find(node=>node.getAttribute('aria-label')===String(msg('Activity')))
  if(activity){
    // Their own words on a note or a screen stay in the world, also after a private order.
    const form_=activity.closest('form'),note=form_.querySelector('.viewer-note'),public_=['write','computer'].includes(activity.value)
    if(public_&&!note)form_.append(h('small.viewer-note',null,msg('Viewers can read what they write.')))
    else if(!public_)note?.remove()
  }
  const fresh=[...root.querySelectorAll('button')].find(node=>{
    return labelOf(node)===String(msg('Take a fresh look'))
  })
  const light=String(msg('The eye view could not be drawn. Try light graphics in Settings.'))
  const note=fresh?.closest('.group')?.querySelector('.note')
  if(note&&note.textContent.trim()===light)note.hidden=true
  const sound=[...root.querySelectorAll('h3')].find(node=>node.dataset.enLabel==='Sound in this window')
  if(sound)localize(sound,msg('Sound on the game screen'))
}
// kept texts
function textKey(node){
  if(node.tagName!=='TEXTAREA')return null
  if(node.classList.contains('code'))return ['program',app.eggPc]
  const id=room.s.minds?.[app.who]?.residentId
  if(!id)return null
  if(node.maxLength===400)return ['persona',id]
  if(node.maxLength===800)return ['guidance',id]
  return null
}
function textAt(path){
  let value=keptTexts
  for(const part of path||[])value=value?.[part]
  return value
}
function setText(path,value){
  let target=keptTexts
  for(const part of path.slice(0,-1))target=target[part]??={}
  if(value===null)delete target[path.at(-1)]
  else target[path.at(-1)]=value
  writeStore()
}
function restoreKept(){
  for(const node of $('panel').querySelectorAll('textarea')){
    const path=textKey(node),value=path&&textAt(path)
    if(!path)continue
    if(node.classList.contains('code')){
      if(value!==undefined&&!restoredCode.has(node)&&!node.value){
        node.value=value
        node.oninput?.()
        restoredCode.add(node)
      }
      if(!textValues.has(node))textValues.set(node,node.value)
      else if(node.value!==textValues.get(node))setText(path,node.value)
      textValues.set(node,node.value)
    }else if(path[0]==='persona'||path[0]==='guidance'){
      let row=node.nextElementSibling?.matches('.kept-row')?node.nextElementSibling:null
      // The panel writes the server's text back at each refresh, so the kept one goes in again and its row stays.
      if(value===undefined||node===document.activeElement){row?.remove();continue}
      if(node.value!==value)node.value=value
      if(!row){
        const use=button(msg('Use it'),()=>{
          node.onchange?.({target:node})
          setText(path,null)
          row.remove()
        })
        row=h('small.kept-row',null,msg('Not taken over yet.'),' ',use)
        node.after(row)
      }
    }
  }
}

document.addEventListener('click',event=>{
  lastPressed=event.target.closest('button')
},{capture:true,signal:listeners.signal})
document.addEventListener('click',event=>{
  const target=event.target.closest('#panel button')
  if(!target?.querySelector('.old-only'))return
  event.preventDefault()
  event.stopImmediatePropagation()
  openOld()
},{capture:true,signal:listeners.signal})
document.addEventListener('input',event=>{
  if(!$('panel').contains(event.target))return
  const path=textKey(event.target)
  if(!path)return
  setText(path,event.target.value)
  textValues.set(event.target,event.target.value)
},{signal:listeners.signal})
document.addEventListener('change',event=>{
  if(!$('panel').contains(event.target))return
  if(event.target.matches?.('select[aria-label]')&&event.target.getAttribute('aria-label')===String(msg('Activity')))marks()
  const path=textKey(event.target)
  if(path&&['persona','guidance'].includes(path[0]))setText(path,null)
},{signal:listeners.signal})

// keys
function keys(event){
  lastPressed=null
  const typing=/INPUT|TEXTAREA|SELECT/.test(event.target?.tagName)
  const dialog=!!document.querySelector('dialog[open]')
  if(event.key==='Escape'){
    if(dialog)return
    if(talk?.escape())return
    if(!$('menu').hidden){$('menu').hidden=true;return}
    if(typing){event.target.blur();return}
    if(app.tool.kind!=='select')ask('disarm',{})
    return
  }
  if(event.defaultPrevented||dialog||event.target?.shadowRoot||!room?.live||typing)return
  if(event.ctrlKey&&event.code==='KeyK'){event.preventDefault();show('more');return}
  const replay=blockReplayShortcut(event)
  if(replay&&current==='editor'&&app.editorReplay){
    event.preventDefault()
    return app.editorReplay(replay)
  }
  if(event.altKey&&!event.ctrlKey&&!event.metaKey&&/^Digit[1-7]$/.test(event.code)){
    event.preventDefault()
    show(['person','mind','chat','world','stream','settings','more'][Number(event.code.slice(-1))-1])
    return
  }
  if(event.code==='KeyV'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.repeat){
    event.preventDefault()
    speaking=true
    talk.record(true)
    return
  }
  if(event.code==='Space'&&!event.target.closest('button,summary')){
    event.preventDefault()
    room.send('pause',!room.s.paused)
    return
  }
  if(event.key==='Enter'&&!event.target.closest('button,summary')){
    event.preventDefault()
    $('say').focus()
    return
  }
  if(event.code==='KeyF'&&!event.ctrlKey&&!event.altKey&&!event.metaKey){
    app.follow(app.who||Object.keys(room.s.minds)[0])
    return
  }
  if(event.code==='KeyG'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&
    (current==='world'||current==='vehicles'))carKey({code:'KeyG'},room,toast)
  if(event.key==='?'&&!event.ctrlKey&&!event.altKey&&!event.metaKey)openHelp()
}
function openHelp(){
  const d=$('help-box')
  const shortcuts=[
    ['Alt 1–7','Open a panel'],['Enter','Write a message'],['V','Hold to talk'],
    ['Space','Pause or go on'],['F','Follow a resident'],['G','Open vehicles'],
    ['Ctrl Z','Undo in World editor'],['Ctrl Y',msg('Redo in World editor').english],['Ctrl K','Open More'],['Escape','Close or disarm']
  ]
  const rows=shortcuts.map(([key,label])=>
    h('tr',null,h('th',null,key),h('td',null,msg(label))))
  d.replaceChildren(h('h2',null,msg('Keyboard shortcuts')),h('table',null,...rows),
    button(msg('Close'),()=>d.close()))
  d.showModal()
}

$('open-stage').onclick=()=>window.open('/screen.html#'+key,'egg-stage','noopener,width=1500,height=940')
$('quit').onclick=()=>{
  if(quitPressed||roomIsClosed||room.send('quit')===false)return
  quitPressed=true
  $('cover').className=''
  text($('coverText'),msg('Saving…'))
}
$('stopAll').onclick=()=>room.send('stop','everyone')
$('freeAll').onclick=()=>room.send('free','everyone')
$('pause').onclick=()=>room.send('pause',!room.s.paused)
$('mind').onclick=()=>show('mind')
$('messages').onclick=openMessages
$('join').onclick=joinBox
window.addEventListener('keydown',keys,{signal:listeners.signal})
window.addEventListener('keyup',e=>{if(e.code==='KeyV'&&speaking){speaking=false;talk?.record(false)}},{signal:listeners.signal})
window.addEventListener('blur',()=>{if(speaking){speaking=false;talk?.record(false,false)}},{signal:listeners.signal})
window.addEventListener('pagehide',pageHide)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('beforeunload',e=>{if(!leaveStarted&&!roomIsClosed&&(storageFailed||document.querySelector('.stage-console ol.rows li'))){e.preventDefault();e.returnValue=''}})
placeTimer=setInterval(placeNow,5000)
lease.lost.then(()=>{storeWritable=false;leave(true)})
window.egg={room,app}
readKept()

// closing
function pageHide(e){
  if(e.persisted){talk?.save();placeNow();link.close();return}
  talk?.save()
  placeNow()
  writeStore()
  clearInterval(placeTimer)
  clearTimeout(toastTimer)
  listeners.abort()
  link.close()
  mind?.dispose()
  refreshGate.dispose()
}
function leave(lost=false,newer=false){
  if(leaveStarted)return
  leaveStarted=true
  if(lost)storeWritable=false
  talk?.save()
  writeStore()
  if(newer)storeWritable=false
  clearInterval(placeTimer)
  clearTimeout(toastTimer)
  listeners.abort()
  lease.release()
  link.close()
  mind?.dispose()
  refreshGate.dispose()
  room?.dispose?.()
  panels?.dispose?.()
  setTimeout(()=>{
    try{
      window.close()
      setTimeout(()=>{
        if(!window.closed){
          $('cover').className=''
          text($('coverText'),msg('This window is closed. Use the newer one.'))
        }
      },300)
    }catch{}
  },0)
}
}
await start()
