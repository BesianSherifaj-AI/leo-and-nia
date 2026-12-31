// The page OBS shows. Options in the address:
//   style=documentary|calm|lively   focus=on|off
//   ui=full|minimal|none   fps=30   quality=high|medium|low   sound=1|0
//   voice, piano, effects, music = 0 to 1          cam=auto|wide|the name of a resident
//   follow=a name: the camera stays with that resident
//   cam=stage follows the host's lens. stage-full, stage-close or stage-orbit pin it.
import {createArenaCast} from './arenaStream.js'
import {showOnStream} from './ink.js'
import {replayBuffer} from './replay.js'
import {production,themes,screens} from './studiowire.js'
import {connect} from './remote.js'
import {watchViewer} from './recorder.js'
import {createStageCast} from './stagecast.js'
import {createSceneAsync} from './scene.js'
import {people} from './picture-entry.js'
import {curtain} from './curtain.js'
import {createDirector,lensOf} from './director.js'
import {createManualDirector} from './director-manual.js'
import {usesHostCamera} from './director-settings.js'
import {protectedAreas,tagAreas,fov} from './framing.js'
import {createSound} from './sound.js'
import {createFloor} from './voicefloor.js'
import {nowPlaying} from './stagebeat.js'
import {Vector3} from './vendor/three.module.min.js'
import {createPixelController,viewerBuffer} from './render29/pixel-controller.js'
import {clearMessage,isMessage,localize,msg,startLanguage} from './lang.js'
import {activityText,drawingText} from './activitylabels.js'
import {hints} from './chathints.js'

void startLanguage()

const $=id=>document.getElementById(id),q=new URLSearchParams(location.search)
// Keep authentication out of the address bar and all subsequent referrers.
let viewer=q.get('view')||''
try{if(viewer)sessionStorage.setItem('egg-viewer',viewer);else viewer=sessionStorage.getItem('egg-viewer')||''}catch{}
q.delete('view')
history.replaceState(null,'',location.pathname+(q.size?'?'+q:''))
const amount=(k,d)=>{const v=parseFloat(q.get(k));return Number.isFinite(v)?Math.max(0,Math.min(1,v)):d}
const ui=q.get('ui')||'full',cam=q.get('cam')||'auto',fps=Math.max(10,Math.min(120,Number(q.get('fps'))||30))
const upright=q.get('shape')==='upright'
if(upright)document.documentElement.dataset.shape='upright'
let width=innerWidth,height=innerHeight
const viewport=()=>width/Math.max(1,height)
const worldSize=new ResizeObserver(([e])=>{width=e.contentRect.width;height=e.contentRect.height})
worldSize.observe($('world'))
const tiers={high:[1.5,2_600_000,2048],medium:[1,2_100_000,1536],low:[1,950_000,1024]}
let tier=Object.hasOwn(tiers,q.get('quality'))?q.get('quality'):'medium'
const building=createSceneAsync($('world'),()=>{},false,null,{quality:tier,fps,people,studioBodies:true,assetHeaders:{'X-Room-Key':viewer},ratio:tiers[tier][0],pixels:tiers[tier][1],bubbles:s=>ui!=='none'&&s.show.captions===false&&s.show.bubbles!==false,fitSpeech:mode=>mode==='Live'||!q.get('follow')&&(cam==='auto'||cam==='arena'),edgeSpeech,tags:ui==='full'})
let measureAfter=Infinity
curtain(building,()=>room.s,document.body,fps).then(()=>{measureAfter=performance.now()+3000})
const scene=await building
if(q.get('follow'))scene.track(q.get('follow'))
scene.setQuality(...tiers[tier])
const pixelController=createPixelController({targetMs:1000/Math.min(fps,60)})
const focusEnabled=q.get('focus')!=='off'
const canBlur=()=>focusEnabled&&(scene.picture.quality==='high'||scene.picture.quality==='cinema')
const director=createDirector({aspect:viewport,canBlur,style:q.get('style')})
const manualDirector=createManualDirector({aspect:viewport,canBlur})
const muted=q.get('sound')==='0'
// A muted page never speaks, so it need not ask who else does.
const sound=createSound(viewer,{voice:amount('voice',1),piano:amount('piano',.75),effects:amount('effects',.6),music:amount('music',.18)},muted||q.get('sound')==='1'?null:createFloor('guest'))
scene.hear(sound.mouth)
if(!muted){sound.start();addEventListener('pointerdown',()=>sound.start())}
document.body.className=ui==='minimal'?'minimal':''
const stageCast=createStageCast(ui)
const arenaCast=createArenaCast(ui,cam,Vector3)
// Keep a little air over hair in close shots. The director still chooses
// the subject, camera path and cuts, including reaction shots.
let onCamera=[],cut
function framed(shot){
  onCamera=shot.cast||[];cut=shot.cut
  if(!shot.manual&&shot.kind==='Live'&&shot.subject){
    const margin=viewport()<1?.18:.082
    shot.fov=Math.min(viewport()>=1&&shot.mm>=35?fov(35):78,shot.fov*(1+margin))
  }
  scene.setShot(shot)
}
framed.prepare=scene.setShot.prepare
function directorView(s,dt){
  return director.update(s,dt,framed,Vector3)
}

const text=(node,value)=>{if(isMessage(value))localize(node,value);else{clearMessage(node);if(node.textContent!==value)node.textContent=value}}
function edgeSpeech(line){
  const node=$('edgeSpeech')
  if(node.textContent!==line)text(node,line)
  if(node.hidden===!!line)node.hidden=!line
}
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)text(n,value);if(cls)n.className=cls;return n}
const sky={clear:'Clear',rain:'Rain',snow:'Snow',fireflies:'Fireflies',aurora:'Aurora'}
const plates=Object.create(null)
let shown=[],chosenAt=-99
// With a big crew only four of them fit. The camera's subject and whoever speaks come first.
function choose(s,now){
  const names=Object.keys(s.minds)
  const small=upright||innerWidth<=950||innerWidth<=innerHeight
  if(names.length<=(small?2:4))return names
  const must=[director.subject,s.caption&&s.time<s.caption.until&&s.caption.who].filter(n=>names.includes(n)),miss=must.some(n=>!shown.includes(n))
  if(small)return [...new Set([...must,...names])].slice(0,2)
  shown=shown.filter(n=>names.includes(n))
  if(now-chosenAt<9000&&!miss&&shown.length===4)return shown
  if(now-chosenAt<9000&&shown.length){for(const n of must)if(!shown.includes(n)){const i=shown.findLastIndex(k=>!must.includes(k));if(shown.length<4)shown.push(n);else if(i>=0)shown[i]=n}return shown}
  chosenAt=now
  const rest=names.filter(n=>!must.includes(n)).sort((a,b)=>(s.minds[b].doing?.at||0)-(s.minds[a].doing?.at||0))
  const next=[...new Set([...must,...rest])].slice(0,4);return shown=[...shown.filter(n=>next.includes(n)),...next.filter(n=>!shown.includes(n))]
}
const tone=(s,n)=>{const l=s.cast?.[n]?.look;return l?.tag||l?.shirt||'#4e6db6'}
function plate(n){
  const root=el('div',null,'plate'),head=el('header'),name=el('b',n),label=el('span'),title=el('p'),bar=el('i'),fill=el('u')
  head.append(name,label);bar.append(fill);root.append(head,title,bar);$('cast').append(root)
  return {root,name,label,title,bar,fill}
}
const alerts=[];let alertUntil=0,seen=null,trayId
function showAlert(now){
  if(now<alertUntil)return
  if(!alerts.length){if(alertUntil){$('alert').classList.remove('on');alertUntil=0}return}
  layoutAt=0;const [big,small]=alerts.shift();$('alert').replaceChildren(el('b',big),document.createTextNode(small));$('alert').classList.add('on');alertUntil=now+5600
}
const signatures={}
function changedList(id,data){
  const next=JSON.stringify(data)
  if(next===signatures[id])return false
  signatures[id]=next;return true
}
function slow(s){
  text($('title'),s.show.title)
  const h=Math.floor(s.sky.hour),m=Math.floor(s.sky.hour%1*60)
  text($('when'),msg('{time}, {weather}{paused}',{time:String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'),weather:msg(sky[s.sky.weather]||s.sky.weather),paused:s.paused?String(msg(' · paused')):''}))
  text($('mind'),nowPlaying(s)||'')
  // A command is only worth reading while somebody listens to the chat.
  $('hint').hidden=s.show.chatLive!==true
  const g=s.show.goal
  $('goal').hidden=!g?.label||!(g.target>0)||!Number.isFinite(g.now)
  if(!$('goal').hidden){text($('goalName'),g.label);text($('goalCount'),g.now+' / '+g.target);$('goalBar').style.width=Math.min(100,100*g.now/g.target)+'%'}
  const now=choose(s,performance.now())
  for(const n of Object.keys(plates))if(!s.minds[n]){plates[n].root.remove();delete plates[n]}else plates[n].root.hidden=!now.includes(n)
  // A plot has one plan and one completion fraction, even with several makers.
  const workId=n=>{
    const d=s.minds[n].doing
    if(d?.kind==='build'&&s.plot?.name&&d.on===s.plot.at)return 'plot'
    if(d?.kind==='site'&&Number.isFinite(d.make))return 'site/'+d.make
  }
  now.forEach((n,i)=>{
    const m=s.minds[n],p=plates[n]??=plate(n);p.root.style.order=i;p.root.style.setProperty('--who',tone(s,n))
    const d=m.doing,id=workId(n),building=id==='plot'
    const crew=id?now.filter(k=>workId(k)===id):[n]
    p.root.hidden=n!==crew[0]
    if(p.root.hidden)return
    const shared=crew.length>1
    text(p.name,shared?crew.join(' & '):n)
    text(p.label,m.thinking&&!d?msg('Thinking'):m.label==='Free'?msg('Free time'):(d?.kind==='draw'?drawingText(m.label):activityText(m.label))||(d?activityText('Busy'):msg('Free time')))
    text(p.title,d?.ask?msg('{activity} for {request}',{activity:building?s.plot.name:d?.title||'',request:d.ask}):(building?s.plot.name:d?.title||'')||'')
    const share=building&&!s.plot.open?s.plot.done/s.plot.cells.length:building?null:d?.progress
    p.bar.hidden=!Number.isFinite(share);p.fill.style.width=100*Math.min(1,share||0)+'%'
  })
  $('next').hidden=!s.requests.length||!!s.poll
  if(s.requests.length&&changedList('queue',s.requests))$('nextList').replaceChildren(...s.requests.slice(0,4).map(r=>{const li=el('li');li.append(el('span',r.idea||activityText(r.label)),el('small',r.user?msg('{activity} for {request}',{activity:activityText(r.label),request:r.user}):activityText(r.label)));return li}))
  $('fans').hidden=!s.credits.length||!!s.poll;text($('fanList'),s.credits.slice(0,6).map(c=>c[0]).join(', '))
  $('poll').hidden=!s.poll
  if(s.poll){
    const total=Math.max(1,s.poll.options.reduce((t,o)=>t+o.votes,0))
    const time=$('pollTime'),seconds=s.poll.done?'closed':String(Math.max(0,Math.ceil(s.poll.ends-s.time)))
    if(time.dataset.seconds!==seconds){
      time.dataset.seconds=seconds
      localize(time,s.poll.done?msg('Closed'):msg('{count} s',{count:Number(seconds)}))
    }
    if(changedList('votes',s.poll))$('pollList').replaceChildren(...s.poll.options.map((o,i)=>{const li=el('li');const u=el('u');u.style.width=100*o.votes/total+'%';li.append(u,el('kbd',String(i+1)),el('span',activityText(o.label)),el('em',String(o.votes)));if(s.poll.done&&s.poll.winner===o.label)li.className='won';return li}))
  }
  const newest=s.events.at(-1)?.id||0
  if(seen!==null)for(const e of s.events)if(e.id>seen){
    if(e.kind==='thanks'){const [who,what]=(e.text||'').split(' · ');alerts.push([msg('Thank you, {name}!',{name:who}),what||''])}
    if(e.kind==='world'||e.kind==='gallery'){
      const item=e.kind==='world'?s.world?.find(w=>w.lot===e.lot):s.gallery?.at(-1)
      const maker=item?.by||e.who,title=item?.title||item?.name
      if(title)alerts.push([title,maker?msg('By {name}',{name:maker}):''])
    }
  }
  const tray=s.fabrication?.tray
  if(seen!==null&&tray?.name&&tray.id!==trayId)alerts.push([tray.name,tray.by?msg('By {name}',{name:tray.by}):''])
  trayId=tray?.id;seen=newest
}
function caption(s){
  const c=s.caption
  // When a speaker change lands on the five-second boundary the new
  // angle can arrive a frame later. Measure the line against that angle.
  const delay=c&&cam==='auto'&&!onCamera.includes(c.who)?.075:0
  const on=s.show.captions!==false&&!!c&&s.time+1e-6>=c.at+delay&&s.time<c.until+.35
  const box=$('caption'),card=boxes[0],was=box.textContent
  let changed=false
  if(on){
    const key=c.who+'/'+(c.id??c.at)+'/'+width+'/'+height
    if(card.sentence!==key){
      card.sentence=key;card.last=null;card.narrow=false
      box.style.maxWidth='';box.classList.remove('compact');changed=true
    }
    text(box.firstElementChild,c.who)
    text(box.lastElementChild,subtitle(c,s.time,box))
    if(box.dataset.speaker!==c.who){
      box.dataset.speaker=c.who;box.style.setProperty('--who',tone(s,c.who))
    }
  }
  if(box.classList.contains('on')!==on){box.classList.toggle('on',on);layoutAt=0}
  // Measure the actual line in this picture, including the speaker.
  if(on&&(changed||box.textContent!==was)){
    card.w=box.offsetWidth;card.h=box.offsetHeight;layoutAt=0
  }
}
let hint=0
const hintTimer=setInterval(()=>{const [a,b]=hints[hint++%hints.length];text($('hint').firstElementChild,a);text($('hint').lastElementChild,b)},9000)
text($('hint').firstElementChild,hints[0][0]);text($('hint').lastElementChild,hints[0][1]);hint=1

const buffer=replayBuffer()
const messages={
  start:[msg('Starting soon'),msg('The doors will open in a moment.')],
  break:[msg('On a break'),msg('We’ll be right back.')],
  end:[msg('Thanks for watching'),msg('See you next time.')]
}
let program=production(),mutedProgram=false
function direct(s){
  const p=production({},s.show.production)
  p.replay=s.show.production?.replay||0
  if(screens.includes(q.get('screen')))p.screen=q.get('screen')
  if(themes.includes(q.get('theme')))p.theme=q.get('theme')
  if(document.documentElement.dataset.theme!==p.theme)document.documentElement.dataset.theme=p.theme
  if(program.screen!==p.screen){
    const card=messages[p.screen]
    $('sceneCard').hidden=!card
    $('ui').hidden=!!card||ui==='none'
    if(card){
      text($('slate'),card[0]);text($('description'),card[1])
      alerts.length=0;alertUntil=0;$('alert').classList.remove('on')
      buffer.clear()
    }
  }
  text($('showName'),s.show.title)
  program=p
}
const room=connect(viewer,{
  ready(c){$('ui').hidden=ui==='none';direct(c.s);if(ui!=='none')slow(c.s)},
  change(kind){if(kind==='host')return;direct(room.s);if(ui!=='none'&&!buffer.active&&program.screen==='live')slow(room.s)},
  state(v){
    $('wait').className=v==='live'?'off':room?.s.people?'soft':''
    const notice=$('waitText')
    if(v==='live'){clearMessage(notice);text(notice,'')}
    else localize(notice,v==='denied'?msg('Copy the stream link again from the studio.'):msg('Back in a moment…'))
  },
  closed(){$('wait').className='';localize($('waitText'),msg('AI World is sleeping. See you soon.'))}
})
const stopPageRecorder=watchViewer(room,'stream')
addEventListener('pagehide',stopPageRecorder,{once:true})
let lastCast,last=performance.now(),frames=0,since=last,animation
function frame(now){
  // Nobody sees a hidden page. visibility() starts the loop again.
  if(document.hidden)return
  animation=requestAnimationFrame(frame)
  const interval=1000/fps
  frame.deadline??=last
  if(now<frame.deadline+interval)return
  frame.deadline+=interval
  if(now-frame.deadline>1000/60)frame.deadline=now
  const elapsed=now-last,dt=Math.min(.1,elapsed/1000);last=now
  pixelController.observe(elapsed,now)
  viewerBuffer(scene,tiers[tier][0],tiers[tier][1],pixelController.scale)
  const source=room.view()
  if(!source.people)return
  const played=buffer.update(source,now,program)
  const silence=program.screen!=='live'||buffer.active
  if(mutedProgram!==silence){mutedProgram=silence;sound.set('master',silence?0:.9)}
  if($('replay').hidden===buffer.active){
    $('replay').hidden=!buffer.active
    document.body.classList.toggle('playing-back',buffer.active);layoutAt=0
  }
  if(program.screen!=='live'){
    arenaCast.hide()
    stageCast.update(source,dt,scene.setShot,'follow')
    if(scene.picture.loading)scene.render(source,'Orbit',dt)
    return
  }
  // One replay at a time. The studio's replay wins over the arena's slow motion.
  if(buffer.active)arenaCast.hide()
  onCamera=[]
  const {s,view:arenaView}=buffer.active?{s:played}:arenaCast(played,dt,framed)
  if(buffer.active&&s.minds!==lastCast&&ui!=='none'){lastCast=s.minds;slow(s)}
  if(!buffer.active&&lastCast){lastCast=null;slow(s)}
  const manual=!arenaView&&usesHostCamera(cam,q.get('follow'),buffer.active)&&manualDirector.update(s,dt,framed,Vector3,s.show.streamCamera)
  const stage=stageCast.update(s,dt,framed,arenaView||manual||q.get('follow')?'follow':cam)
  const view=arenaView||stage||(manual?'Live':q.get('follow')?'Orbit':cam==='auto'||cam==='arena'?directorView(s,dt):cam==='wide'||cam.startsWith('stage')?'Orbit':cam)
  if(!buffer.active)sound.update(source)
  showOnStream(s.featured)
  const lens=arenaView||stage||(manual?'Live':lensOf(s,view,director.subject))
  // The caption identifies the speaker. Floating labels would compete
  // with that line and can sit directly underneath the goal at a cut.
  const labelled=cam==='auto'&&s.caption&&s.show.captions!==false&&s.time+1e-6>=s.caption.at&&s.time<s.caption.until
  scene.render(ui!=='full'||upright||labelled?{...s,show:{...s.show,names:false}}:s,lens,dt)
  if($('tube').hidden!==(lens!=='Scope'))$('tube').hidden=lens!=='Scope'
  if(lens==='Scope')text($('tube').firstChild,s.scope.name||msg('Through the telescope'))
  if(ui!=='none'){
    caption(s);showAlert(now)
    // The stage has a layout of its own. The arena view needs its captions placed like any other.
    if(!stage)placeOverlay(s,now)
  }
  // The same governor as the studio owns quality and recovery.
  if(now<measureAfter||document.hidden){since=now;frames=0;return}
  frames++
  if(now-since>8000){
    const rate=frames*1000/(now-since);frames=0;since=now
    window.rate=Math.round(rate)
  }
}
animation=requestAnimationFrame(frame)
function visibility(){
  cancelAnimationFrame(animation)
  if(document.hidden)return
  // The hidden time is no slow frame: start the clock and the rate afresh.
  last=since=performance.now();frames=0;frame.deadline=null
  animation=requestAnimationFrame(frame)
}
document.addEventListener('visibilitychange',visibility)
window.egg={room,scene,director,sound}

// Paginate the current spoken piece at word boundaries. Re-measure only
// when the text or viewport changes. Keep the speaker on both pages.
const ruler=document.createElement('canvas').getContext('2d')
let pageKey,pages
function subtitle(c,time,box){
  const part=(c.part||c.text||'')+(c.other?'  ·  '+c.other.who+': '+(c.other.part||c.other.text):'')
  const key=[c.who,part,innerWidth,innerHeight,box.style.maxWidth,box.classList.contains('compact'),stageCast.active].join('/')
  if(key!==pageKey){
    pageKey=key;pages=[]
    const style=getComputedStyle(box),limit=parseFloat(style.maxWidth)
    const width=(style.maxWidth.endsWith('%')?innerWidth*limit/100:limit)-2*parseFloat(style.paddingLeft)-12
    ruler.font=getComputedStyle(box.firstElementChild).font
    const name=ruler.measureText(c.who+'  ').width
    ruler.font=getComputedStyle(box.lastElementChild).font
    let line=1,x=name,chunk=''
    for(const token of part.split(/(?<=\s)/u)){
      const parts=ruler.measureText(token).width>width?[...token]:[token]
      for(const word of parts){
        const w=ruler.measureText(word).width
        if(x+w>width){
          if(line===2){pages.push(chunk);chunk='';x=name;line=1}
          else{x=0;line=2}
        }
        chunk+=word;x+=w
      }
    }
    pages.push(chunk)
    // Do not strand a short closing word on a page of its own. Keep
    // offsets in the original utterance so word timing still applies.
    if(pages.length>1){
      const i=pages.length-1
      while(pages[i].trim().length<20){
        const tail=pages[i-1].match(/\S+\s*$/u)?.[0]
        if(!tail||tail.length>=pages[i-1].length||ruler.measureText(tail+pages[i]).width+name>width)break
        pages[i-1]=pages[i-1].slice(0,-tail.length);pages[i]=tail+pages[i]
      }
    }
    box.classList.toggle('pages',pages.length>1||!!c.part&&c.part!==c.text)
  }
  if(pages.length===1)return part
  const elapsed=c.elapsed??time-c.at,total=c.seconds||Math.max(.1,c.until-c.at-(c.key?.9:0))
  const current=c.words?.findLast(w=>(w.start??w[0])<=elapsed)
  let offset=(current?.[1]??(c.text||part).length*elapsed/total)-Math.max(0,c.text?.indexOf(part)||0)
  for(const page of pages){if(offset<page.length)return page.trim();offset-=page.length}
  return pages.at(-1).trim()
}

// Normalised slots, in priority order. A card can stay in its previous
// corner until the next cut. Secondary furniture yields to the picture.
const positions={
  caption:[[.5,1],[0,1],[1,1],[.5,.87],[0,.87],[1,.87]],
  alert:[[.5,0],[1,0],[0,0],[.5,1]],
  side:[[1,0],[1,1],[0,0],[0,1],[1,.48],[0,.48]],place:[[0,0],[1,0],[0,1]],
  cast:[[0,1],[0,.84],[0,0],[1,1],[1,.8]],hint:[[1,1],[1,.88],[1,0],[0,1]]
}
const phoneSlots={
  caption:[[.5,1],[.5,.89],[.5,.78],[.5,.66]],
  cast:[[0,.84],[0,.76],[0,.68],[0,.57],[0,.47]],
  side:[[0,.33],[1,.38],[0,.46],[1,.51],[0,.58],[1,.67],[0,.73],[0,.86],[1,1]],
  place:[[0,0],[0,.16],[1,.23],[0,.4],[0,.52],[0,.6],[0,.74],[0,1]],
  alert:[[.5,.4],[.5,.5],[.5,.63],[.5,.72],[.5,.82],[.5,1]]
}
const boxes=Object.entries(positions).map(([id,slots])=>({id,slots,node:$(id)}))
const observe=new ResizeObserver(entries=>{
  for(const e of entries){
    const b=boxes.find(b=>b.node===e.target),r=e.borderBoxSize[0]
    b.w=r.inlineSize;b.h=r.blockSize;layoutAt=0
  }
})
for(const b of boxes)observe.observe(b.node)
function closeView(e){
  if(e.persisted)return
  removeEventListener('pagehide',closeView)
  document.removeEventListener('visibilitychange',visibility)
  cancelAnimationFrame(animation);clearInterval(hintTimer)
  worldSize.disconnect();observe.disconnect();scene.dispose()
}
addEventListener('pagehide',closeView)
const overlaps=(a,b)=>a[0]<b[2]+.008&&a[2]>b[0]-.008&&a[1]<b[3]+.012&&a[3]>b[1]-.012
let layoutAt=0
function placeOverlay(s,now){
  const refresh=now>=layoutAt
  if(refresh)layoutAt=now+100
  const w=width,h=height,portrait=w<h
  if(!w||!h)return
  const used=protectedAreas(s,scene.project,w/h)
  // A near shoulder can move a long way on screen with a small weight
  // shift. Leave room for the listener before pinning a new sentence.
  const close=used.filter(r=>r[3]-r[1]>.75||r[2]-r[0]>.6)
  if(!$('edgeSpeech').hidden){
    const frame=$('world').getBoundingClientRect(),r=$('edgeSpeech').getBoundingClientRect()
    used.push([(r.left-frame.left)/w,(r.top-frame.top)/h,(r.right-frame.left)/w,(r.bottom-frame.top)/h])
  }
  // A name above a head is not covered by a panel either.
  used.push(...tagAreas(scene.tags?.(),scene.project,w/h))
  if(upright){
    const frame=$('world').getBoundingClientRect()
    for(const id of ['place','cast','alert']){
      if(id==='alert'&&!$('alert').classList.contains('on'))continue
      const r=$(id).getBoundingClientRect()
      if(r.width&&r.height)used.push([(r.left-frame.left)/w,(r.top-frame.top)/h,(r.right-frame.left)/w,(r.bottom-frame.top)/h])
    }
  }
  if(buffer.active)used.push([.39,0,.61,.115])
  const score=arenaCast.box()
  if(score)used.push([score.left/w,score.top/h,score.right/w,score.bottom/h])
  for(const b of boxes){
    if(upright&&b.id!=='caption'&&b.id!=='side')continue
    if(!b.w||!b.h||['caption','alert'].includes(b.id)&&!b.node.classList.contains('on'))continue
    const caption=b.id==='caption'
    // A resize notification can arrive one paint too late for a new goal.
    if(refresh&&b.id==='side'){b.w=b.node.offsetWidth;b.h=b.node.offsetHeight}
    if(!caption&&cut!==b.cut){b.cut=cut;b.last=null}
    const slots=portrait&&phoneSlots[b.id]||b.slots
    const stirring=caption&&s.people[s.caption.who]?.action?.spoon
    let found=false
    function fit(slot,pinned=false){
      if(!slot)return false
      const dx=b.w/w,dy=b.h/h
      const inset=stirring&&b.narrow&&!portrait?.025:.04
      const x=slot[2]??(inset+slot[0]*((portrait?.835:1-2*inset)-dx))
      const y=slot[3]??(portrait?.055+slot[1]*(.735-dy):.048+slot[1]*(.904-dy))
      const rect=[x,y,x+dx,y+dy]
      const margin=caption&&!pinned?(stirring?.008:.043):0
      const check=margin?[x-margin,y-.025,x+dx+margin,y+dy+.025]:rect
      if(used.some(r=>overlaps(check,r)))return false
      if(margin&&close.length&&close.some(r=>overlaps([x-.26,y-.20,x+dx+.26,y+dy+.20],r)))return false
      used.push(rect)
      if(b.x!==x||b.y!==y||b.frameWidth!==w||b.frameHeight!==h){
        b.frameWidth=w;b.frameHeight=h
        b.node.style.setProperty('--x',Math.round(x*w)+'px')
        b.node.style.setProperty('--y',Math.round(y*h)+'px')
        b.x=x;b.y=y
      }
      b.last=slot;b.layout=slots
      return true
    }
    // Hold the same rectangle for the sentence. Beside a foreground
    // shoulder, wrap into two shorter lines before leaving the lower third.
    // A portrait cut can move from a listener to hands filling the lower
    // half. Measure a fixed two-line space beside the title before the cut.
    if(upright&&portrait&&caption&&!b.last&&!b.narrow&&
        (stirring||!onCamera.includes(s.caption.who))){
      b.node.style.maxWidth=Math.floor(w*.53)+'px'
      text(b.node.lastElementChild,subtitle(s.caption,s.time,b.node))
      b.w=b.node.offsetWidth;b.h=b.node.offsetHeight
      found=fit([0,0,.30,.023],true)
    }
    found=found||b.layout===slots&&fit(b.last,true)||slots.some(slot=>fit(slot))
    if(caption&&!found&&!b.narrow){
      b.narrow=true
      for(const width of portrait?[.65,.5]:stirring?[.228,.21]:[.40,.30,.235]){
        if(found||b.w<=w*width)continue
        b.node.classList.toggle('compact',width<.4)
        b.node.style.maxWidth=Math.floor(w*width)+'px'
        text(b.node.lastElementChild,subtitle(s.caption,s.time,b.node))
        b.w=b.node.offsetWidth;b.h=b.node.offsetHeight
        found=slots.some(slot=>fit(slot))
      }
    }
    if(!found&&(caption||b.id==='side')){
      for(const pinned of [false,true]){
        for(let j=0;j<72&&!found;j++)found=fit([(j%9)/8,1-Math.floor(j/9)/7],pinned)
        // On a phone the upper controls and a close-up can fill the safe
        // area. Use the remaining picture above the player controls.
        if(portrait&&caption&&!found)found=fit([.5,1.14],pinned)
      }
    }
    if(b.visible!==found){b.node.classList.toggle('yield',!found);b.visible=found}
  }
}
