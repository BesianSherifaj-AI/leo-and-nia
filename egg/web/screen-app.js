import {createSeatStatus} from './seat-status.js'
import {stepPreference} from './step-camera.js'
import {isDay} from './sky-phase.js'
import {publicView} from './public-view.js'
// The Stage: the one game screen, also the one that viewers see. The world and harmless controls.
// The words of the server end in screen-gate.js. Everything private is in the Director window.
import {createLink,holdWindow,watched} from './screen-link.js'
import {createGate} from './screen-gate.js'
import {createSceneAsync} from './scene.js'
import {people} from './picture-entry.js'
import {createSound} from './sound.js'
import {createFloor} from './voicefloor.js'
import {curtain} from './curtain.js'
import {createPictureGate} from './picture-gate.js'
import {resolveGraphics,startQuality,createGraphics,adopt,sizes as qualities} from './graphics.js'
import {createPixelController,viewerBuffer} from './render29/pixel-controller.js'
import {carKey,carFrame} from './vehiclehost.js'
import {createDirector,lensOf} from './director.js'
import {stageShot} from './stagecast.js'
import {arenaShot} from './arenaStream.js'
import {kinds,dirs,B} from './grid.js'
import {spawnable,machines,machineSize,standsOnTop} from './kits.js'
import {blockLabel} from './blockkit.js'
import {blockReplayShortcut} from './block-history.js'
import {carrySpot} from './item-placement.js'
import {checkForm,frameOf} from './forms.js'
import {Vector3} from './vendor/three.module.min.js'
import {$,h,text,button,icon,cube,cap} from './ui.js'
import {clearMessage,dateMessage,languagePicker,localize,msg,startLanguage} from './lang.js'

void startLanguage()
const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o||{},k)
// One write per change: the page is refreshed five times a second.
const once=new WeakMap()
function when(node,key,run){if(once.get(node)===key)return;once.set(node,key);run()}
const press=(b,on)=>{on=String(!!on);if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)}
const show=(node,on)=>{if(node.hidden===!!on)node.hidden=!on}

// ---------- What the host has chosen before (shared with today's page) ----------
const volumes=['master','voice','piano','effects','music']
const prefs={thirdPerson:false,quality:'mid',tags:true,master:.9,voice:1,piano:.8,effects:.7,music:0}
const stored=()=>{try{const v=JSON.parse(localStorage.getItem('egg')||'{}');return publicView('preferences',v)||{}}catch{return {}}}
{
  const old=stored()
  if(own(qualities,old.quality))prefs.quality=old.quality
  if(old.graphics)prefs.graphics=old.graphics
  if(typeof old.tags==='boolean')prefs.tags=old.tags
  try{prefs.thirdPerson=localStorage.getItem(stepPreference('screen'))==='true'}catch{}
  for(const k of volumes)if(old[k]>=0&&old[k]<=1)prefs[k]=Number(old[k])
}
function saveGraphics(){
  const next={...stored(),quality:prefs.quality}
  if(prefs.graphics)next.graphics=prefs.graphics
  else delete next.graphics
  try{localStorage.setItem('egg',JSON.stringify(publicView('preferences',next)))}catch{}
}
function keep(key,value){prefs[key]=value;try{localStorage.setItem('egg',JSON.stringify(publicView('preferences',{...stored(),[key]:value})))}catch{}}

// ---------- State of this window ----------
let link,gate,scene,sound,brakes=true,pixelBase=qualities[prefs.quality]
let view='Orbit',who=null,theirs=null,corner=null,mouse=null,hidden=false,soundOn=false,wasInside=false,quitting=false
let repaint=true,editing=false,aspect=1
const redraw=()=>{repaint=true}
const pixels=createPixelController(),director=createDirector()
const noTool={kind:'select',name:null,who:null,what:null,back:null}
let tool=noTool
const brush=watched({block:'red',data:0,face:'away',shape:'one',high:3},()=>choiceChanged())
const form=watched({shape:'box',w:2,h:1,d:1,turn:0,tilt:0,roll:0,color:'cream',mat:'plain'},()=>choiceChanged())
const choice=()=>({brush:{...brush.value},form:{...form.value}})
function choiceChanged(){link?.tell('brush',choice());refresh()}
const ready=()=>!!(scene&&gate?.s.people&&gate.s.minds)
// F and Their eyes: chosen here, else in the Director, else the first.
const target=()=>[who,theirs,Object.keys(gate.s.minds||{})[0]].find(n=>own(gate.s.minds,n))||null
function known(kind,id){
  const s=gate?.s
  if(!s?.minds)return true
  if(kind==='who')return own(s.minds,id)
  if(kind==='thing')return !!s.things?.some(t=>t.id===id)
  return own({item:s.items,block:kinds,gadget:spawnable,machine:machines}[kind],id)
}

// ---------- Short sentences ----------
let popupTimer
function popup(m){text($('popup'),m);show($('popup'),true);clearTimeout(popupTimer);popupTimer=setTimeout(()=>show($('popup'),false),4000)}
function cover(m){if(m)text($('coverText'),m);show($('cover'),!!m)}
// Cars speak through this. Some of their sentences name a person: only fixed ones pass.
const carWords=['Chase camera','Driver view','Free orbit · Q/E, Page Up/Down, −/+','Drive with WASD or gamepad. C camera, X exit, B horn, L lights, I wipers, J/K signals, U cancel, O boot, P repair.']
const carNote=m=>{if(carWords.includes(m?.english)&&!hidden)popup(m)}
function hint(){
  const boxed=brush.value.shape==='box'
  const line=gate.h.inside&&tool.kind==='select'?(document.pointerLockElement===$('world')?null:msg('Click to look around')):
    tool.kind==='build'?boxed&&corner?msg('Click the opposite corner'):msg('Click a place'):
    tool.kind==='dig'?boxed&&corner?msg('Click the opposite corner'):msg('Click what should go'):
    tool.kind==='move'?msg('Click what you want to move'):
    ['stamp','spawn','carry','send','flag','form'].includes(tool.kind)?msg('Click a place'):null
  when($('hint'),line?.english||'',()=>{if(line)text($('hint'),line);show($('hint'),!!line)})
}

// ---------- Cameras ----------
const cameras=[['Orbit','move',msg('Free')],['Live','stream',msg('Films by itself')],['Top','down',msg('Above')],['follow','person',msg('Follow')],['eyes','eye',msg('Their eyes')],['Scope','world',msg('Telescope')]]
function look(id){
  if(!scene)return
  if(id!=='Orbit')scene.track(null)
  view=id;gate.send('peek',own(gate.s.minds,id)?id:null)
  if(id!=='Walk')document.exitPointerLock?.()
  redraw();refresh()
}
function follow(n){look('Orbit');scene.track(n);refresh()}
function camera(id){
  const n=target()
  if(id==='follow')return n&&follow(scene.following===n?null:n)
  if(id==='eyes')return n&&look(view===n?'Orbit':n)
  if(id==='Orbit'&&view==='Orbit')scene.resetCamera()
  look(id)
}
function goTo(x,z,far=10,y=0,...angle){look('Orbit');scene.lookAt(x,z,far,y,...angle);refresh()}

// ---------- Tools ----------
const tools=[['select',msg('Select')],['move',msg('Move')],['build',msg('Build')],['dig',msg('Remove')],['use',msg('Use')],['walk',msg('Step in')]]
function arm(next){tool={...noTool,...next};corner=null;redraw();refresh()}
const disarm=()=>arm(noTool)
function choose(id){
  if(id==='walk')return gate.send('inside',!gate.h.inside)
  arm({kind:tool.kind===id?'select':id})
}
const pickUp=(kind,id)=>arm({kind:'carry',what:{kind,id},back:tool.kind==='move'?'move':'select'})
const faces={away:['up',msg('away from you')],right:['play',msg('to the right')],towards:['down',msg('towards you')],left:['undo',msg('to the left')],up:['up',msg('up')],down:['down',msg('down')]}
function turnBlock(){const all=Object.keys(faces);brush.value.face=all[(all.indexOf(brush.value.face)+1)%all.length]}
function facing(){
  const f=brush.value.face;if(f==='up')return 4;if(f==='down')return 5
  const you=gate.s.people?.You,a=view==='Walk'?you.yaw:-scene.heading,x=Math.sin(a),z=-Math.cos(a),v=f==='away'?[x,z]:f==='towards'?[-x,-z]:f==='right'?[-z,x]:[z,-x]
  return [0,1,2,3].sort((p,q)=>(dirs[q][0]*v[0]+dirs[q][2]*v[1])-(dirs[p][0]*v[0]+dirs[p][2]*v[1]))[0]
}
const spot=hit=>{const [x,y,z]=hit.next||[0,0,0];return hit.kind==='block'?{x:(x+.5)*B,y:y*B,z:(z+.5)*B}:{x:hit.point.x,y:hit.kind==='ground'||hit.kind==='scenery'?0:hit.point.y>.2?hit.point.y:0,z:hit.point.z}}
const boxOf=(a,b,high)=>[a,[b[0],Math.max(a[1],b[1])+high-1,b[2]]]
// The free shape at the place under the mouse, resting on whatever is there.
function planned(hit,exact){
  const f=checkForm({...form.value,x:0,y:0,z:0}),{lo,hi}=frameOf(f),snap=v=>exact?v:Math.round(v*4)/4,p=hit.point,q=[p.x,p.y,p.z]
  if(hit.kind==='block'&&hit.next&&hit.cell){
    const i=hit.next.findIndex((v,k)=>v!==hit.cell[k])
    if(i>=0&&i!==1){
      q[i]+=Math.sign(hit.next[i]-hit.cell[i])*(hi[i]-lo[i])/2
      return {...f,x:i===0?q[0]:snap(q[0]),y:exact?q[1]:Math.max(-lo[1],snap(q[1])),z:i===2?q[2]:snap(q[2])}
    }
  }
  return {...f,x:snap(q[0]),y:q[1]-lo[1],z:snap(q[2])}
}
const middle=()=>{const b=$('world').getBoundingClientRect();return {clientX:b.left+b.width/2,clientY:b.top+b.height/2}}
const aimed=()=>{const hit=scene.pick(middle());return hit?.name==='You'?scene.ground(middle()):hit}
// The box or block under the mouse, drawn before anything is placed.
function preview(){
  const t=tool,b=brush.value,walk=view==='Walk',at=walk?middle():mouse,places=['build','dig','stamp','form'].includes(t.kind)&&at&&!hidden
  const hit=places?scene.ground(at):null
  scene.sketch(hit&&t.kind==='form'?planned(hit,held.has('ShiftLeft')):null)
  if(!hit||t.kind==='form')return scene.mark(null)
  if(t.kind==='stamp'){const [w,d]=machineSize(t.name),[x,y,z]=hit.next;return scene.mark([x,y,z],[x+w-1,y,z+d-1],'#f4b942')}
  if(t.kind==='dig')return hit.cell?scene.mark(corner||hit.cell,hit.cell,'#ff7a5c'):scene.mark(null)
  if(b.shape==='box'&&corner)return scene.mark(...boxOf(corner,hit.next,b.high),kinds[b.block].color)
  scene.mark(hit.next,hit.next,kinds[b.block].color)
}

// ---------- Clicks in the world ----------
function picked(hit,{button:which,x,y,shift}){
  closeMenu()
  if(view==='Walk'){
    if(document.pointerLockElement!==$('world')){void grab();return}
    hit=aimed()
  }
  if(hit?.kind==='resident'&&hit.name==='You')hit=scene.ground({clientX:x,clientY:y})
  // With the controls away, nothing may open on the stream.
  if(!hit||hidden&&view!=='Walk'&&tool.kind==='select'||hit.kind==='material')return
  const t=tool,b=brush.value,send=gate.send,cell=hit.kind==='block'?hit.cell:null,switchable=cell&&kinds[gate.s.blocks?.[cell.join()]?.[0]]?.use
  if(t.kind==='form')return which!==2?send('form','add',planned(hit,shift)):hit.kind==='form'&&send('form','drop',hit.id)
  if(hit.kind==='form'&&t.kind==='dig')return send('form','drop',hit.id)
  if(t.kind==='build'||t.kind==='dig'){
    if(t.kind==='dig'||which===2){
      if(hit.kind==='thing')return send('thing','drop',hit.id)
      if(!cell)return which===2&&menu(x,y,...groundMenu(hit))
      if(b.shape!=='box'||which===2)return send('block','dig',cell)
      if(!corner)corner=cell
      else{send('block','fill',corner,cell,'air');corner=null}
      return refresh()
    }
    if(!hit.next)return
    // Clicking a switch while building on foot uses it. Shift builds against it.
    if(switchable&&!shift&&view==='Walk')return send('block','press',cell)
    if(b.shape!=='box')return send('block','place',hit.next,b.block,facing(),b.data)
    if(!corner)corner=hit.next
    else{send('block','fill',...boxOf(corner,hit.next,b.high),b.block,facing());corner=null}
    return refresh()
  }
  if(which===2)return chosen(hit,x,y)
  const at=hit.point?spot(hit):null
  if(t.kind==='stamp')return send('stamp',t.name,at)
  if(t.kind==='spawn')return send('thing','spawn',t.name,standsOnTop(t.name)?carrySpot(hit,at):at)
  if(t.kind==='flag'){send('flag',at);return disarm()}
  if(t.kind==='send'){send('walk',t.who,at,!!shift);return disarm()}
  if(t.kind==='carry'){
    const {kind,id}=t.what,place=kind==='resident'?at:carrySpot(hit,at)
    if(kind==='resident')send('resident','teleport',id,at);else if(kind==='thing')send('thing','move',id,place);else send('item',id,place)
    return arm({kind:t.back||'select'})
  }
  if(t.kind==='move')return hit.kind==='resident'?pickUp('resident',hit.name):['thing','item'].includes(hit.kind)&&pickUp(hit.kind,hit.id)
  if(switchable)return send('block','press',cell)
  if(view==='Walk')return touch(hit)
  if(t.kind==='use')return hit.kind==='thing'&&send('thing','use',hit.id)
  if(['resident','board','form','thing','item'].includes(hit.kind))return chosen(hit,x,y)
  if(hit.kind!=='block')select(null)
}
// On foot a click does the obvious thing.
function touch(hit){
  const you=gate.s.people.You,t=hit.id&&gate.s.things?.find(q=>q.id===hit.id),send=gate.send
  if(hit.kind==='resident')return hidden||select(hit.name)
  if(t){const drive=t.does.some(d=>d==='drive'||d==='fly');send('body',drive&&t.big?'ride':t.big?'stop':'take',hit.id);if(t.big&&!drive)send('thing','use',hit.id);return}
  if(hit.kind==='item')return send('body',hit.id==='football'?'kick':'take',hit.id==='football'?'blue goal':hit.id,you.held?'left':'right')
  if(you.held&&gate.s.things?.some(q=>q.id===you.held))return send('body','fire',you.held)
}
function chosen(hit,x,y){
  if(hidden)return
  if(hit.kind==='resident')return select(hit.name)
  if(hit.kind==='board')return boardCard(x,y)
  menu(x,y,...menuFor(hit))
}
const groundMenu=hit=>{const at=spot(hit);return [msg('Here'),[[msg('Step in here'),()=>gate.send('inside',true,at)],[msg('Build here'),()=>arm({kind:'build'})],[msg('Put the flag here'),()=>gate.send('flag',at)],[msg('Look here'),()=>goTo(at.x,at.z)]]]}
function menuFor(hit){
  const send=gate.send
  if(hit.kind==='form')return [msg('Shape'),[[msg('Take away'),()=>send('form','drop',hit.id)],[msg('Build with this one'),()=>{for(const k of Object.keys(form.value))if(own(hit.form,k))form.value[k]=hit.form[k];arm({kind:'form'})}]]]
  if(hit.kind==='thing'){
    const t=gate.s.things?.find(q=>q.id===hit.id)
    return [t?.name||msg('Gadget'),[[msg('Use'),()=>send('thing','use',hit.id)],[msg('Pick up'),()=>pickUp('thing',hit.id)],[t?.keep?msg('Do not keep'):msg('Always keep'),()=>send('thing','keep',hit.id,!t?.keep)],...(t?.benchKind==='wood'?[[t.clamped?msg('Release the clamp'):msg('Clamp'),()=>send('thing',t.clamped?'unclamp':'clamp',hit.id)]]:[]),[msg('Remove'),()=>send('thing','drop',hit.id)]]]
  }
  if(hit.kind==='item')return [cap(hit.id.replace(/\d+$/,'')),[[msg('Pick up'),()=>pickUp('item',hit.id)],[msg('Put back'),()=>send('item',hit.id,'home')]]]
  const c=hit.kind==='block'&&gate.s.blocks?.[hit.cell.join()]
  if(!c)return groundMenu(hit)
  const k=kinds[c[0]],tune=(d,v)=>()=>send('block','tune',hit.cell,null,d,v),range={repeater:[1,4],clock:[1,100],note:[0,24],motor:[1,20]}[c[0]],step=c[0]==='clock'?2:1,now=c[3]||{repeater:1,clock:5,note:12,motor:5}[c[0]]
  return [cap(blockLabel(c[0])),[
    ...(k.use?[[msg('Use'),()=>send('block','press',hit.cell)]]:[]),
    ...(range?[[msg('More'),tune(null,Math.min(range[1],now+step))],[msg('Less'),tune(null,Math.max(range[0],now-step))]]:[]),
    ...(k.dir?[[msg('Turn'),tune((c[1]+1)%6,null)]]:[]),
    [msg('Build with this one'),()=>{brush.value.block=c[0];brush.value.data=c[3]||0;arm({kind:'build'})}],
    [msg('Take away'),()=>send('block','dig',hit.cell)],
    ...(k.use?[]:groundMenu(hit)[1])]]
}

// ---------- The small menu and the small card ----------
function place(node,x,y){node.style.left=Math.max(12,Math.min(innerWidth-node.offsetWidth-12,x))+'px';node.style.top=Math.max(12,Math.min(innerHeight-node.offsetHeight-12,y))+'px'}
function closeMenu(){show($('menu'),false)}
function menu(x,y,title,rows){
  if(hidden)return
  document.exitPointerLock?.();closeCard()
  const m=$('menu')
  m.replaceChildren(h('b',null,title),...rows.map(row=>Array.isArray(row)?button(row[0],()=>{closeMenu();row[1]()},'',{role:'menuitem'}):row))
  show(m,true);place(m,x,y);m.querySelector('button')?.focus({preventScroll:true})
}
const under=b=>{const r=b.getBoundingClientRect();return [r.left,r.bottom+8]}
function eggMenu(){
  menu(...under($('left')),msg('AI World'),[
    [msg('Save now'),()=>gate.send('save')],
    [msg('Save and close'),()=>{if(gate.send('quit')){quitting=true;cover(msg('Saving…'))}}],
    h('hr'),languagePicker(),h('hr'),
    [msg('Today’s screen'),()=>menu(...under($('left')),msg('Viewers will see everything. Go back?'),[[msg('Go back'),goBack],[msg('Cancel'),()=>{}]])]])
}
function goBack(){try{localStorage.setItem('egg-choice','today')}catch{}link.close();location.replace('/')}
let cardOf=null
function closeCard(){cardOf=null;show($('card'),false)}
function select(n){
  who=n;scene.select(n);refresh()
  if(!n)return closeCard()
  if(hidden)return
  closeMenu();document.exitPointerLock?.();cardOf=n
  const card=$('card'),foot=gate.h.inside,row=(label,run,cls)=>button(label,run,cls)
  card.className='island'
  card.replaceChildren(
    h('header',null,face(n),h('b.name',null,n),h('span.doing'),button(icon('close'),closeCard,'',{'aria-label':msg('Close')})),
    h('nav',null,row(msg('Follow'),()=>follow(n)),row(msg('Their eyes'),()=>{closeCard();look(n)}),
      foot&&[row(msg('Shake hands'),()=>gate.send('body','greet',n,'handshake')),row(msg('High five'),()=>gate.send('body','greet',n,'high five')),row(msg('Point at {name}',{name:n}),()=>gate.send('body','point',n),'wide')],
      row(msg('Open in Director'),()=>openDirector('person',n),'wide')))
  show(card,true)
  // Beside the head, on the side with more room. It stays there while it is open.
  const p=gate.s.people[n],q=p&&scene.project(p.x,(p.y||0)+1.6,p.z),x=(q?q.x:.5)*innerWidth,y=(q?q.y:.4)*innerHeight
  place(card,x>innerWidth/2?x-card.offsetWidth-56:x+56,Math.max(72,y-40))
  refresh()
}
function boardCard(x,y){
  closeMenu();document.exitPointerLock?.();cardOf=null
  const card=$('card');card.className='island small'
  card.replaceChildren(button(msg('Open in Director'),()=>{closeCard();openDirector('boards')}))
  show(card,true);place(card,x+12,y+12)
}
function face(n){
  const looks=gate.s.cast?.[n]?.look
  return h('span.face',{'data-face':n,style:{'--who':n==='You'?'#7d97e0':looks?.tag||looks?.shirt||'#64818b'}},['Leo','Nia'].includes(n)?'':n[0].toUpperCase())
}

// ---------- The Director window ----------
// A handle to the other window would freeze this picture (measured), so it is opened without one.
let asked=null,askedTimer,broughtAt=0
function openWindow(want){
  asked={...want,at:Date.now()}
  window.open(gate.address('director'),'_blank','noopener,popup,width=1100,height=900')
  clearTimeout(askedTimer)
  askedTimer=setTimeout(()=>{if(asked){asked=null;popup(msg('The window did not open. Press the button again.'))}},3000)
}
function openDirector(section='',person=null){
  const want={section,who:person}
  if(asked&&Date.now()-asked.at<1000)return
  if(!link.open||Date.now()-broughtAt<6000){broughtAt=0;return openWindow(want)}
  link.tell('open',want);broughtAt=Date.now()
  setTimeout(()=>{if(broughtAt&&document.hasFocus())popup(msg('Director is open. Press again to bring it here.'));else broughtAt=0},600)
}
let speaking=false
function talk(on){
  if(on===speaking)return
  if(on&&!link.open)return popup(msg('Open Director first.'))
  speaking=on;link.tell('talk',{on})
}
const loaded=run=>data=>ready()?run(data):'busy'
const handlers={
  hello(){
    clearTimeout(askedTimer);show($('popup'),false)
    if(asked)link.tell('open',{section:asked.section,who:asked.who})
    asked=null;sentState='';tellState()
  },
  select(d){theirs=d.who},
  brush(d){brush.apply(d.brush);form.apply(d.form);refresh()},
  view:loaded(({name})=>{
    if(name==='Stage'&&!gate.s.stage?.active||name==='Arena'&&!arenaShot(gate.s,Vector3))return 'nostage'
    look(name);return true
  }),
  'view.reset':loaded(()=>{scene.resetCamera();look('Orbit');return true}),
  follow:loaded(d=>{follow(d.who);return true}),
  goto:loaded(d=>{goTo(d.x,d.z,d.far,d.y,...(d.angle?[d.angle]:[]));return true}),
  landmark:loaded(({x,z,far})=>{const result=scene.goToLandmark(x,z,far);if(result!=='busy'){look('Orbit');refresh()}return result}),
  'frame.body':loaded(({who})=>{
    if(who===null){if(view==='Test')look('Orbit');return true}
    const result=scene.frameBody(who);if(result===true||result==='blocked')look('Test');return result
  }),
  arm:loaded(d=>{arm(d.tool);return true}),
  disarm:loaded(()=>{disarm();return true}),
  picture:loaded(({key,value})=>{
    if(key==='quality'){
      prefs.quality=value;adopt(prefs);applyQuality();saveGraphics()
    }else if(!graphics.change(key,value).ok){
      tellState(true);return 'detail'
    }
    tellState(true);return true
  }),
  tags:loaded(d=>{keep('tags',d.on);redraw();return true}),
  volume:loaded(d=>{keep(d.key,d.value);applyVolumes();return true}),
  clean:loaded(d=>{clean(d.on);return true})
}
let sentAt=0,sentState=''
function tellState(force=false){
  if(!link?.open||!ready())return
  const at=v=>Math.round((v||0)*10)/10,f=scene.focus||{}
  const state={who:own(gate.s.minds,who)?who:null,view,following:own(gate.s.minds,scene.following)?scene.following:null,tool,focus:{x:at(f.x),y:at(f.y),z:at(f.z)},far:at(scene.far),inside:!!gate.h.inside,
    picture:pictureState(force),volumes:Object.fromEntries(volumes.map(k=>[k,prefs[k]])),sound:soundOn,tags:prefs.tags,hidden,...choice()}
  const now=Date.now(),line=JSON.stringify(state)
  if(!force&&now-sentAt<(line===sentState?2000:200))return
  sentAt=now;sentState=line;link.tell('state',state)
}

// ---------- Picture and sound ----------
const graphics=createGraphics({prefs,save:saveGraphics,apply:applyQuality})
function applyQuality(){
  const g=resolveGraphics(prefs)
  pixelBase=g.base;brakes=g.auto;pixels.reset()
  scene.setQuality(...pixelBase,g.surfaces)
  viewerBuffer(scene,pixelBase[0],pixelBase[1],1);redraw()
  return scene.picture?.choose?.(g.picture,tellDetail)??{ok:true}
}
function tellDetail(asked,drawn){
  if(!hidden)popup(msg('Picture detail ×{asked} does not fit this window. Drawn at ×{drawn}.',{asked,drawn}))
}
// Only these counters go to Director. Keep the normal status heartbeat between samples.
let counters,counterAt=0
function pictureState(force){
  const now=Date.now()
  if(force||!counters||now-counterAt>=1000){
    const {pictures=0,detail,gpuMs}=scene.picture?.info?.()||{}
    counters={pictures,ms:gpuMs?.total??null,asked:detail?.asked??1,drawn:detail?.drawn??1,points:detail?.points??0}
    counterAt=now
  }
  return {quality:prefs.quality,graphics:graphics.view(),info:counters}
}
function applyVolumes(){for(const k of volumes.slice(1))sound.set(k,prefs[k]);sound.set('master',soundOn?prefs.master:0)}
function speaker(on){soundOn=on;if(on)sound.start();applyVolumes();refresh()}

// ---------- Bars ----------
const word=m=>h('span.word',null,m)
$('left').append(
  button([h('img',{src:'/icon.svg',alt:''}),word(msg('AI World'))],eggMenu,'',{id:'egg',title:msg('AI World')}),
  button([icon('pause'),word(msg('Pause'))],()=>gate.send('pause',!gate.s.paused),'',{id:'pause',title:msg('Pause or resume time (Space)')}),
  ...[[1,msg('Normal time')],[3,msg('Three times as fast')],[10,msg('Ten times as fast')]].map(([n,title])=>button(n+'×',()=>{if(gate.s.paused)gate.send('pause',false);gate.send('setting','speed',n)},'pace',{value:n,title})),
  h('span',{id:'clock'}))
$('middle').append(
  button([h('i'),h('span',null,msg('Stop everyone'))],()=>gate.send('stop','everyone'),'',{id:'stopAll'}),
  button(msg('Set everyone free'),()=>gate.send('free','everyone'),'',{id:'freeAll',title:msg('Everybody goes back to their own plans')}))
$('right').append(
  button([icon('board'),word(msg('Director')),h('i',{hidden:true})],()=>openDirector(),'',{id:'director',title:msg('Director')}),
  button([icon('lock'),word(msg('Door open'))],doorMenu,'',{id:'door',title:msg('Lock or open the door of the Egg')}),
  button(icon('mute'),()=>speaker(!soundOn),'',{id:'sound'}),
  button([icon('eye'),word(msg('Hide all'))],()=>clean(true),'',{id:'hideAll',title:msg('Hide all')}))
for(const [id,sign,label] of cameras)$('cams').append(button([icon(sign),h('span',null,label)],()=>camera(id),'',{value:id,title:label}))
tools.forEach(([id,label],i)=>$('tools').append(button([icon(id),h('span',null,label),h('kbd',null,i+1)],()=>choose(id),'',{value:id,title:label})))
for(const k of ['red','wood','glass','stone','grass','light','door','button'].filter(k=>kinds[k]))$('brush').append(button(cube(kinds[k].color),()=>{brush.value.block=k;brush.value.data=0;arm({kind:'build'})},'',{value:k,title:cap(blockLabel(k))}))
$('brush').append(h('hr'),
  button(msg('One block'),()=>{corner=null;brush.value.shape='one'},'',{value:'one'}),button(msg('Box'),()=>{brush.value.shape='box'},'',{value:'box'}),
  button(icon('up'),turnBlock,'',{id:'facing'}),button([icon('undo'),h('span',null,msg('Undo'))],()=>gate.send('block','undo')),button(msg('Redo'),()=>gate.send('block','redo')))
let standButton
for(const [label,run] of [[msg('Put down'),()=>gate.send('body','drop',undefined,'right')],[msg('Use what I hold'),()=>gate.send('body','fire')],
  [msg('Take what is offered'),()=>{const n=Object.keys(gate.s.minds).find(n=>gate.s.people[n]?.offer==='You');return n?gate.send('body','accept',n):popup(msg('Nobody is offering you anything.'))}],
  [msg('Sit'),()=>gate.send('body','sit')],[msg('Stand up'),()=>gate.send('body','stand')],[msg('Get off'),()=>gate.send('body','off')],[msg('Jump'),()=>gate.send('jump')],[msg('Leave'),()=>gate.send('inside',false)]]){const b=button(label,run);$('body').append(b);if(label.english==='Stand up')standButton=b}
const seatStatus=createSeatStatus($('body'),standButton)
const stepView=button('',toggleStepView,'',{title:msg('Switch player camera (N)')});$('body').append(stepView)
function showStepView(){
  const third=scene?.stepThirdPerson??false
  when(stepView,third,()=>{localize(stepView,third?msg('Third person (N)'):msg('First person (N)'));press(stepView,third)})
}
function updateStepView(){scene?.stepCamera?.(prefs.thirdPerson);showStepView()}
function toggleStepView(){prefs.thirdPerson=!prefs.thirdPerson;try{localStorage.setItem(stepPreference('screen'),String(prefs.thirdPerson))}catch{}updateStepView();redraw()}
function doorMenu(){
  const locked=!!gate.s.locked
  menu(...under($('door')),locked?msg('The door is locked'):msg('The door is open'),locked?[[msg('Open the door'),()=>gate.send('lock',false)]]:[[msg('Call everybody in, then lock'),()=>gate.send('lock',true,true)],[msg('Lock it now'),()=>gate.send('lock',true)]])
}
function clean(on){
  hidden=on;$('stage').classList.toggle('clean',on)
  if(on){closeMenu();closeCard();disarm();popup(msg('Press H to bring the panels back.'))}
  else show($('popup'),false)
  refresh()
}

// ---------- Keeping the page true ----------
function crew(s){
  const root=$('cards'),names=Object.keys(s.minds)
  when(root,names.join('\n'),()=>{
    root.classList.toggle('many',names.length>4)
    root.replaceChildren(...names.map(n=>button([face(n),h('b.name',null,n),h('span.doing')],()=>select(n),'',{value:n})))
  })
  for(const b of root.children){
    const m=s.minds[b.value],[,name,doing]=b.children
    press(b,who===b.value||view==='Orbit'&&scene.following===b.value)
    b.classList.toggle('away',!!s.people[b.value]?.away)
    when(name,m.thinking,()=>name.replaceChildren(b.value,...(m.thinking?[h('i',{title:msg('Thinking')})]:[])))
    when(doing,m.plain,()=>text(doing,msg(m.plain)))
  }
  if(!cardOf)return
  if(!s.minds[cardOf]||s.people[cardOf]?.away)return closeCard()
  const doing=$('card').querySelector('.doing');when(doing,s.minds[cardOf].plain,()=>text(doing,msg(s.minds[cardOf].plain)))
}
function inside(s,on){
  seatStatus.update(on,s.people.You,gate.h.seatPose)
  if(on===wasInside)return
  wasInside=on;closeCard();show($('body'),on);look(on?'Walk':'Orbit')
  if(on){turn.yaw=s.people.You.yaw;turn.pitch=s.people.You.pitch||0;popup(msg('Click into the world to look around with the mouse. W A S D walks, Shift runs, Space jumps, Esc lets the mouse go.'))}
}
function refresh(){
  if(!ready())return
  const s=gate.s,host=gate.h,n=target()
  if(who&&!own(s.minds,who)){who=null;scene.select(null)}
  if(!['Orbit','Live','Top','Scope','Stage','Arena','Walk','Test'].includes(view)&&!own(s.minds,view))look('Orbit')
  inside(s,!!host.inside);crew(s)
  for(const b of $('cams').children)press(b,b.value==='follow'?view==='Orbit'&&!!n&&scene.following===n:b.value==='eyes'?!!n&&view===n:b.value===view&&!(view==='Orbit'&&scene.following))
  for(const b of $('tools').children)press(b,b.value==='walk'?host.inside:b.value===tool.kind||b.value==='move'&&tool.kind==='carry'||b.value==='build'&&['stamp','form'].includes(tool.kind))
  const walk=$('tools').lastElementChild.children[1];when(walk,!!host.inside,()=>localize(walk,host.inside?msg('Step out'):msg('Step in')))
  const building=['build','dig'].includes(tool.kind),b=brush.value
  show($('brush'),building);$('stage').classList.toggle('tooled',building||!!host.inside)
  for(const q of $('brush').querySelectorAll('button[value]'))if(q.value)press(q,q.value===b.block&&tool.kind==='build'||q.value===b.shape)
  when($('facing'),b.face,()=>{$('facing').replaceChildren(h('span',null,faces[b.face][1]));localize($('facing'),faces[b.face][1],'title')})
  // Time, clock, door, sound and the dot.
  const speed=host.settings.speed,slow=host.speechSlow&&speed>1.02&&(host.worldSpeed??speed)<speed-.03
  press($('pause'),s.paused)
  when($('pause'),!!s.paused,()=>$('pause').replaceChildren(icon(s.paused?'play':'pause'),word(s.paused?msg('Resume'):msg('Pause'))))
  for(const q of $('left').querySelectorAll('.pace'))press(q,!s.paused&&Number(q.value)===Math.round(speed*10)/10)
  when($('left'),slow&&speed,()=>{if(slow)localize($('left'),msg('World {speed}× · slowed for speech',{speed:Math.round(speed*10)/10}),'title');else{clearMessage($('left'),'title');$('left').removeAttribute('title')}})
  const day=isDay(s.sky),hour=Math.floor(s.sky.hour),minute=Math.floor(s.sky.hour%1*60)
  when($('clock'),day+'/'+hour+'/'+minute,()=>{const time=dateMessage(Date.UTC(2000,0,1,hour,minute),{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'});text($('clock'),day?msg('Day {time}',{time}):msg('Night {time}',{time}))})
  when($('door'),!!s.locked,()=>$('door').replaceChildren(icon(s.locked?'lock':'unlock'),word(s.locked?msg('Door locked'):msg('Door open'))))
  press($('sound'),soundOn)
  when($('sound'),soundOn,()=>{$('sound').replaceChildren(icon(soundOn?'sound':'mute'));for(const a of ['aria-label','title'])localize($('sound'),soundOn?msg('Sound on'):msg('Sound off'),a)})
  show($('director').lastElementChild,gate.dot)
  show($('cross'),view==='Walk');hint();eyes(host.hud);tellState()
}

// ---------- Through their eyes ----------
const words=v=>Array.isArray(v)?v.join(', '):v||''
const labels=Array.from({length:12},()=>h('span',{hidden:true}));$('near').append(...labels)
let near=[]
function eyes(hud){
  const on=!!hud&&hud.n===view,smell=on&&words(hud.smell),touch=on&&words(hud.touch)
  near=on?hud.near.slice(0,12):[];show($('eyes'),on)
  if(on)when($('eyes'),[hud.n,hud.clock,smell,touch].join('\n'),()=>$('eyes').replaceChildren(h('b',null,hud.n),h('span',null,hud.clock),...(smell?[h('small',null,msg('Smells')),h('span',null,smell)]:[]),...(touch?[h('small',null,msg('Feels')),h('span',null,touch)]:[])))
}
// Names stay on what they belong to, also while the head turns between two reports.
function nameNear(s){
  labels.forEach((node,i)=>{
    const q=near[i],live=q?.kind==='person'?s.people[q.name==='Host'?'You':q.name]:null,p=q&&scene.project(live?.x??q.x,live?(live.y||0)+1.95:q.y,live?.z??q.z)
    const on=!!p&&p.x>.02&&p.x<.98&&p.y>.08&&p.y<.9
    show(node,on);if(!on)return
    when(node,q.name,()=>text(node,q.name==='Host'?msg('Host'):q.name))
    node.style.transform=`translate(${(p.x*innerWidth).toFixed(1)}px,${(p.y*innerHeight).toFixed(1)}px) translate(-50%,-100%)`
  })
}

// ---------- Walking through the world yourself ----------
const turn={yaw:0,pitch:0,on:false,sent:0,dirty:false}
async function grab(){try{await $('world').requestPointerLock()}catch{popup(msg('Click into the world once more to look around with the mouse.'))}}
document.addEventListener('pointerlockchange',()=>{const p=gate?.s.people?.You;turn.on=document.pointerLockElement===$('world');if(turn.on&&p){turn.yaw=p.yaw;turn.pitch=p.pitch||0}refresh()})
document.addEventListener('mousemove',e=>{if(!turn.on)return;turn.yaw+=e.movementX*.0023;turn.pitch=Math.max(-1.4,Math.min(1.4,turn.pitch-e.movementY*.0023));turn.dirty=true})
document.addEventListener('pointerdown',e=>{if(!$('menu').contains(e.target))closeMenu()},true)

// ---------- Keys ----------
const held=new Set(),moveKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','KeyQ','KeyE'])
function escape(){
  if(!$('menu').hidden)return closeMenu()
  if(!$('card').hidden)return closeCard()
  if(hidden)return clean(false)
  if(corner){corner=null;return refresh()}
  disarm()
}
addEventListener('keydown',e=>{
  if(e.defaultPrevented||!ready()||!gate.live||quitting)return
  if(e.key==='Escape')return escape()
  if(e.target.tagName==='SELECT')return
  const replay=blockReplayShortcut(e)
  if(replay){e.preventDefault();return gate.send('block',replay)}
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(e.code==='F2'){e.preventDefault();return e.repeat||openDirector()}
  const onButton=e.target.tagName==='BUTTON',inMenu=$('menu').contains(e.target)
  if(inMenu&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();const all=[...$('menu').querySelectorAll('button')]
    return all[(all.indexOf(e.target)+(e.key==='ArrowUp'?-1:1)+all.length)%all.length]?.focus()
  }
  // G opens a box with text fields on today's page. Never here.
  if(e.code==='KeyG')return
  if(carKey(e,gate,carNote))return
  if(gate.s.people.You?.ride&&['Minus','Equal','PageUp','PageDown'].includes(e.code)){e.preventDefault();held.add(e.code);return}
  if(moveKeys.has(e.code)){if(gate.h.inside)seatStatus.key(e);if(e.code.startsWith('Arrow'))e.preventDefault();held.add(e.code);if(gate.h.inside)gate.send('keys',[...held]);return}
  if(e.repeat)return
  if(e.code==='KeyN'&&gate.h.inside){e.preventDefault();return toggleStepView()}
  if(e.code==='KeyV'){e.preventDefault();return talk(true)}
  if(e.code==='Space'){if(onButton)return;e.preventDefault();return gate.h.inside?gate.send('jump'):gate.send('pause',!gate.s.paused)}
  if(e.key==='Enter'){if(onButton)return;e.preventDefault();return link.open?openDirector('talk'):popup(msg('Open Director first.'))}
  if(/^Digit[1-6]$/.test(e.code))return hidden||choose(tools[Number(e.code[5])-1][0])
  if(e.code==='KeyR')return turnBlock()
  if(e.code==='KeyF')return camera('follow')
  if(e.code==='KeyH')return clean(!hidden)
})
addEventListener('keyup',e=>{if(e.code==='KeyV'&&speaking)talk(false);if(held.delete(e.code)&&gate?.h.inside)gate.send('keys',[...held])})
addEventListener('blur',()=>{if(speaking)talk(false);if(held.size){held.clear();if(gate?.h.inside)gate.send('keys',[])}})
function drive(dt){
  if(!held.size||gate.h.inside)return
  const on=(...k)=>k.some(c=>held.has(c)),speed=dt*Math.max(2.5,scene.far*.7)*(on('ShiftLeft')?2.5:1),r=on('KeyD','ArrowRight')-on('KeyA','ArrowLeft'),f=on('KeyW','ArrowUp')-on('KeyS','ArrowDown')
  if(r||f){if(view!=='Orbit'&&view!=='Top')look('Orbit');scene.glide(r*speed,f*speed)}
  const q=on('KeyE')-on('KeyQ');if(q&&view==='Orbit')scene.adjustCamera(q*dt*80,0,1)
}

// ---------- The picture ----------
const pictures=createPictureGate()
let last=0,lastPicture=0,animation,captionOf='',edgeSpeechOf='',edgeSpeechTop
function speechTop(){return hidden?0:$('top').getBoundingClientRect().bottom-$('world').getBoundingClientRect().top}
function edgeSpeech(line){
  if(line){const top=speechTop()+12;if(top!==edgeSpeechTop){edgeSpeechTop=top;$('notes').style.setProperty('--speech-top',top+'px')}}
  if(line===edgeSpeechOf)return
  edgeSpeechOf=line;text($('edgeSpeech'),line);show($('edgeSpeech'),!!line)
}
function frame(now){
  animation=requestAnimationFrame(frame)
  const dt=Math.min(.1,Math.max(0,(now-last)/1000));last=now
  if(document.hidden)return
  if(brakes)pixels.observe(dt*1000,now)
  if(viewerBuffer(scene,pixelBase[0],pixelBase[1],brakes?pixels.scale:1))repaint=true
  let s=gate.view();if(!s.people)return
  drive(dt)
  if(view==='Walk'&&s.people.You&&!s.people.You.ride&&turn.on){
    // Looking around answers at once. The world hears about it a moment later.
    s={...s,people:{...s.people,You:{...s.people.You,yaw:turn.yaw,pitch:turn.pitch}}}
    if(turn.dirty&&now-turn.sent>40){turn.sent=now;turn.dirty=false;gate.send('face',turn.yaw,turn.pitch)}
  }
  if(!prefs.tags&&s.show)s={...s,show:{...s.show,names:false}}
  if(view==='Stage'){if(s.stage?.active)scene.setShot(stageShot(s,aspect));else look('Orbit')}
  if(view==='Arena'){const shot=arenaShot(s,Vector3);if(shot)scene.setShot(shot);else look('Orbit')}
  const lens=view==='Stage'||view==='Arena'||view==='Test'?'Live':lensOf(s,view==='Live'?director.update(s,dt,scene.setShot,Vector3):view,director.subject)
  sound.update(s)
  // The same rest rule as today's page: only a still picture is not drawn again.
  const asleep=!!scene.asleep,covered=!!scene.picture?.loading
  const idle=s.paused&&!covered&&!held.size&&!s.people.You?.ride&&tool.kind==='select'&&(view==='Orbit'||view==='Top'||own(s.minds,view))
  const draw=(!idle||repaint)&&pictures(now,!!navigator.scheduling?.isInputPending?.())&&!asleep
  if(draw){
    repaint=covered||editing;editing=tool.kind!=='select'
    scene.render(s,carFrame(s,gate,scene,lens,carNote,now,held),idle?0:Math.min(.1,(now-lastPicture)/1000),view==='Walk'&&!!gate.h.inside)
    showStepView()
    lastPicture=now
    if(!covered){preview();nameNear(s)}
  }
  else if(asleep){scene.render(s,lens,0,view==='Walk'&&!!gate.h.inside);lastPicture=now}
  else if(idle&&!repaint)lastPicture=now
  const tube=lens==='Scope'&&!!s.scope,degrees=v=>(v<1?v.toFixed(1):Math.round(v))+'°'
  show($('tube'),tube)
  if(tube)when($('tube'),s.scope.name+'/'+s.scope.fov,()=>text($('tube').firstChild,s.scope.name?msg('{name}, field {fov}',{name:s.scope.name,fov:degrees(s.scope.fov)}):msg('Field {fov}',{fov:degrees(s.scope.fov)})))
  const c=s.caption,said=c&&s.show?.captions!==false&&s.time>=c.at-.1&&s.time<c.until+.3?[c,c.other].filter(Boolean).map(r=>r.who+': '+(r.part||r.text)).join('   ·   '):''
  if(said!==captionOf){captionOf=said;if(said)text($('caption'),said);show($('caption'),!!said)}
}

// ---------- Start: the window's lock, the line, the gate, then the world ----------
const taken=msg('The game is open in another window')
async function start(){
  const hold=await holdWindow('stage')
  if(!hold.held)return cover(taken)
  link=createLink('stage',{known,on:handlers,peer:()=>refresh()})
  let opened;const shown=new Promise(resolve=>{opened=resolve})
  let over=false,first=true,ticking,floor,captionSpace,worldSize
  const loading=new AbortController(),redrawEvents=['click','input','change','keydown','keyup','visibilitychange']
  function dispose(){
    if(over)return
    over=true
    cancelAnimationFrame(animation);clearInterval(ticking);clearTimeout(popupTimer)
    loading.abort();captionSpace?.disconnect();worldSize?.disconnect()
    for(const event of redrawEvents)document.removeEventListener(event,redraw,true)
    link.close();gate?.dispose();floor?.dispose();hold.release()
    if(scene){scene.dispose();if(window.egg?.scene===scene)window.egg.scene=null;scene=null}
  }
  gate=createGate({link,tool:()=>tool,shown,redraw,on:{
    ready:()=>refresh(),change:()=>refresh(),
    word(w){
      if(over)return
      if(w!=='live')quitting=false
      cover(w==='live'?null:w==='denied'?msg('This window belongs to an earlier session. Close it and start AI World again.'):msg('Reconnecting…'))
    },
    failed:()=>popup(msg('That did not work. See Director.')),
    notSaved:()=>popup(msg('The world is not saved. See Director.')),
    quitFailed(){quitting=false;cover(null);popup(msg('The world is not saved. See Director.'))},
    stopFirst:()=>popup(msg('Stop first.')),
    driveOff:()=>popup(msg('This ride is off.')),
    blockResult:text=>popup(msg(text)),
    closed(){if(over)return;cover(msg('Everything is saved. You can close this window.'));dispose();setTimeout(()=>window.close(),1500)}
  }})
  void hold.lost.then(()=>{if(!over){cover(taken);dispose()}})
  addEventListener('pagehide',dispose,{once:true})
  // A page that comes back from the browser's memory has let go of everything.
  addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  ticking=setInterval(()=>{
    if(!ready())return
    if(first){
      // Open on the people when they are together. Free restores the wide shot.
      first=false;const crew=Object.values(gate.s.people).filter(p=>!p.away)
      if(crew.length===2&&crew.every(p=>Math.hypot(p.x,p.z)<2.8)){scene.lookAt((crew[0].x+crew[1].x)/2,(crew[0].z+crew[1].z)/2,5.9,-.13);scene.adjustCamera(24,-11)}
    }
    refresh();if(held.size&&gate.h.inside)gate.send('keys',[...held])
  },180)
  floor=createFloor('studio');sound=createSound(gate.soundKey,{music:0},floor)
  const building=createSceneAsync($('world'),picked,false,null,{quality:startQuality(prefs),people,studioBodies:true,fitSpeech:()=>view==='Live'||view==='Stage',speechTop,edgeSpeech,ratio:1.5,pixels:2_600_000,redraw,assetHeaders:gate.assetHeaders,hover:e=>{mouse=e}})
  void curtain(building,()=>gate.s,$('stage'),undefined,loading.signal).then(opened)
  const built=await building
  if(over){built.dispose();return}
  scene=built
  // The lips of the bodies follow the voice that is really playing.
  scene.hear(sound.mouth)
  if(adopt(prefs))saveGraphics()
  const initial=applyQuality()
  if(!initial.ok)tellDetail(initial.asked,initial.drawn)
  applyVolumes()
  updateStepView();scene.ready.then(redraw,redraw);shown.then(redraw)
  const stage=$('stage'),bar=$('body'),bottom=$('bottom')
  captionSpace=new ResizeObserver(()=>{
    const {top,height}=bar.getBoundingClientRect()
    stage.style.setProperty('--step-caption-bottom',height?`${stage.getBoundingClientRect().bottom-top+8}px`:'')
  })
  for(const node of [stage,bar,bottom])captionSpace.observe(node)
  worldSize=new ResizeObserver(([e])=>{aspect=e.contentRect.width/Math.max(1,e.contentRect.height);redraw()});worldSize.observe($('world'))
  for(const event of redrawEvents)document.addEventListener(event,redraw,true)
  window.egg={room:gate,scene,app:{select,look,arm,camera,get view(){return view},get tool(){return tool}}}
  last=lastPicture=performance.now();animation=requestAnimationFrame(frame);refresh()
}
void start()
