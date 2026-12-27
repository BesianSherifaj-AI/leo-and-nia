// The page OBS shows. Options in the address:
//   style=documentary|calm|lively   focus=on|off
//   ui=full|minimal|none   fps=60   quality=high|medium|low   sound=1|0
//   voice, piano, effects, music = 0 to 1          cam=auto|wide|the name of a resident
//   follow=a name: the camera stays with that resident
//   cam=stage follows the host's lens. stage-full, stage-close or stage-orbit pin it.
import {createArenaCast} from './arenaStream.js'
import {showOnStream} from './ink.js'
import {replayBuffer} from './replay.js'
import {production,themes,screens} from './studiowire.js'
import {connect} from './remote.js'
import {createStageCast} from './stagecast.js'
import {createScene} from './scene.js'
import {curtain} from './curtain.js'
import {createDirector,lensOf} from './director.js'
import {protectedAreas} from './framing.js'
import {createSound} from './sound.js'
import {nowPlaying} from './stagebeat.js'
import {Vector3} from './vendor/three.module.min.js'

const $=id=>document.getElementById(id),q=new URLSearchParams(location.search)
// Keep authentication out of the address bar and all subsequent referrers.
let viewer=q.get('view')||''
try{if(viewer)sessionStorage.setItem('egg-viewer',viewer);else viewer=sessionStorage.getItem('egg-viewer')||''}catch{}
q.delete('view')
history.replaceState(null,'',location.pathname+(q.size?'?'+q:''))
const amount=(k,d)=>{const v=parseFloat(q.get(k));return Number.isFinite(v)?Math.max(0,Math.min(1,v)):d}
const ui=q.get('ui')||'full',cam=q.get('cam')||'auto',fps=Math.max(10,Math.min(120,Number(q.get('fps'))||60))
const upright=q.get('shape')==='upright'
if(upright)document.documentElement.dataset.shape='upright'
let width=innerWidth,height=innerHeight
const viewport=()=>width/Math.max(1,height)
new ResizeObserver(([e])=>{width=e.contentRect.width;height=e.contentRect.height}).observe($('world'))
const tiers={high:[1.5,2_600_000,2048],medium:[1,2_100_000,1536],low:[1,950_000,1024]}
let tier=tiers[q.get('quality')]?q.get('quality'):'medium'
const scene=createScene($('world'),()=>{},false,null,{ratio:tiers[tier][0],pixels:tiers[tier][1],bubbles:s=>ui!=='none'&&s.show.captions===false&&s.show.bubbles!==false,tags:ui==='full'})
if(q.get('follow'))scene.track(q.get('follow'))
scene.setQuality(...tiers[tier])
const director=createDirector({aspect:viewport,canBlur:()=>['high','cinema'].includes(scene.picture.info().quality),style:q.get('style'),focus:q.get('focus')!=='off'})
const sound=createSound(viewer,{voice:amount('voice',1),piano:amount('piano',.75),effects:amount('effects',.6),music:amount('music',.18)})
scene.hear(sound.mouth)
curtain(scene,()=>room.s,document.body)
const muted=q.get('sound')==='0'
if(!muted){sound.start();addEventListener('pointerdown',()=>sound.start())}
document.body.className=ui==='minimal'?'minimal':''
const stageCast=createStageCast(ui)
const arenaCast=createArenaCast(ui,cam,Vector3)
// Keep a little air over hair in close shots. The director still chooses
// the subject, camera path and cuts, including reaction shots.
function framed(shot){
  if(shot.kind==='Live'&&shot.subject){
    const margin=viewport()<1?.18:.082
    if(viewport()<1)shot.target.y+=shot.pos.distanceTo(shot.target)*Math.tan(shot.fov*Math.PI/360)*.16
    shot.fov=Math.min(78,shot.fov*(1+margin))
  }
  scene.setShot(shot)
}
framed.prepare=scene.setShot.prepare
let lastSpeaker='',lastCut=-Infinity
function directorView(s,dt,now){
  const c=s.caption
  if(c&&s.people[c.who]&&s.time>=c.at&&s.time<c.until&&lastSpeaker!==c.who){
    lastSpeaker=c.who
    if(now-lastCut>2800&&director.subject!==c.who){director.next();lastCut=now}
  }
  return director.update(s,dt,framed,Vector3)
}

const text=(node,value)=>{if(node.textContent!==value)node.textContent=value}
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n}
const sky={clear:'clear',rain:'rain',snow:'snow',fireflies:'fireflies',aurora:'aurora'}
const hints=[['!draw a fox','Suggest a drawing'],['!build a castle','Suggest a build'],['!make a flying machine','Share an invention'],['!football','Suggest a match'],['!play something calm','Request music'],['!ask anything','Ask a question'],['!weather snow','Change the sky'],['!plant tulips','Suggest a flower'],['!dance','Request a dance'],['!game','Suggest a game']]
// A short feeling fills the second line when an activity has no title.
const feeling=m=>m?.energy<28?'Low energy':''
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
  const root=el('div',null,'plate'),head=el('header'),name=el('b',n),label=el('span'),title=el('p'),mind=el('em'),bar=el('i'),fill=el('u')
  head.append(name,label);bar.append(fill);root.append(head,title,mind,bar);$('cast').append(root)
  return {root,name,label,title,mind,bar,fill}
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
  text($('when'),String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+', '+(sky[s.sky.weather]||s.sky.weather)+(s.paused?', paused':''))
  text($('mind'),nowPlaying(s)||'')
  const g=s.show.goal
  $('goal').hidden=!g?.label||!(g.target>0)||!Number.isFinite(g.now)
  if(!$('goal').hidden){text($('goalName'),g.label);text($('goalCount'),g.now+' / '+g.target);$('goalBar').style.width=Math.min(100,100*g.now/g.target)+'%'}
  const now=choose(s,performance.now())
  for(const n of Object.keys(plates))if(!s.minds[n]){plates[n].root.remove();delete plates[n]}else plates[n].root.hidden=!now.includes(n)
  // A plot has one plan and one completion fraction, even with several makers.
  const workId=n=>{
    const d=s.minds[n].doing
    if(d?.kind==='build'&&s.plot?.name&&(!d.on||d.on===s.plot.at))return 'plot'
    if(d?.kind==='site'&&d.make!=null)return 'site/'+d.make
  }
  now.forEach((n,i)=>{
    const m=s.minds[n],p=plates[n]??=plate(n);p.root.style.order=i;p.root.style.setProperty('--who',tone(s,n))
    const d=m.doing,building=d?.kind==='build'&&s.plot
    const id=workId(n),crew=id?now.filter(k=>workId(k)===id):[n]
    p.root.hidden=n!==crew[0]
    if(p.root.hidden)return
    const shared=crew.length>1
    text(p.name,shared?crew.join(' & '):n)
    text(p.label,m.thinking&&!d?'Thinking':m.label==='Free'?'Free time':m.label)
    text(p.title,(building?s.plot.name:d?.title||'')+(d?.ask?(d.title||building?' ':'')+'for '+d.ask:'')||m.feeling&&m.feeling[0].toUpperCase()+m.feeling.slice(1)||feeling(m.mood))
    // What they think of their own work, in their own words.
    const speaker=shared?crew.find(n=>n===director.subject)||crew[0]:n,voice=s.minds[speaker]
    const thought=voice.doing?.thought||voice.thought||''
    text(p.mind,shared&&thought?speaker+'  '+thought:thought);p.mind.hidden=!p.mind.textContent
    const share=building&&!s.plot.open?s.plot.done/s.plot.cells.length:building?null:d?.progress
    p.bar.hidden=!Number.isFinite(share);p.fill.style.width=100*Math.min(1,share||0)+'%'
  })
  $('next').hidden=!s.requests.length||!!s.poll
  if(s.requests.length&&changedList('queue',s.requests))$('nextList').replaceChildren(...s.requests.slice(0,4).map(r=>{const li=el('li');li.append(el('span',r.idea||r.label),el('small',r.label+(r.user?' for '+r.user:'')));return li}))
  $('fans').hidden=!s.credits.length||!!s.poll;text($('fanList'),s.credits.slice(0,6).map(c=>c[0]).join(', '))
  $('poll').hidden=!s.poll
  if(s.poll){
    const total=Math.max(1,s.poll.options.reduce((t,o)=>t+o.votes,0))
    text($('pollTime'),s.poll.done?'Closed':Math.max(0,Math.ceil(s.poll.ends-s.time))+' s')
    if(changedList('votes',s.poll))$('pollList').replaceChildren(...s.poll.options.map((o,i)=>{const li=el('li');const u=el('u');u.style.width=100*o.votes/total+'%';li.append(u,el('kbd',String(i+1)),el('span',o.label),el('em',String(o.votes)));if(s.poll.done&&s.poll.winner===o.label)li.className='won';return li}))
  }
  const newest=s.events.at(-1)?.id||0
  if(seen!==null)for(const e of s.events)if(e.id>seen){
    if(e.kind==='thanks'){const [who,what]=e.text.split(' · ');alerts.push(['Thank you, '+who+'!',what||''])}
    if(e.kind==='world'||e.kind==='gallery'){
      const item=e.kind==='world'?s.world?.find(w=>w.lot===e.lot):s.gallery?.at(-1)
      const maker=item?.by||e.who,title=item?.title||item?.name
      if(title)alerts.push([title,maker?'By '+maker:''])
    }
  }
  const tray=s.fabrication?.tray
  if(seen!==null&&tray?.name&&tray.id!==trayId)alerts.push([tray.name,tray.by?'By '+tray.by:''])
  trayId=tray?.id;seen=newest
}
function caption(s){
  const c=s.caption,on=s.show.captions!==false&&!!c&&s.time>=c.at-.1&&s.time<c.until+.35,box=$('caption'),was=box.textContent
  if(on){text(box.firstElementChild,c.who);text(box.lastElementChild,subtitle(c,s.time,box)+(c.other?'  ·  '+c.other.who+': '+(c.other.part||c.other.text):''));if(box.dataset.speaker!==c.who){box.dataset.speaker=c.who;box.style.setProperty('--who',tone(s,c.who))}}
  if(box.classList.contains('on')!==on){box.classList.toggle('on',on);layoutAt=0}
  // A longer sentence is wider at once. Measure it before this picture, not after it.
  if(on&&box.textContent!==was){const b=boxes.find(b=>b.id==='caption');b.w=box.offsetWidth;b.h=box.offsetHeight;layoutAt=0}
}
let hint=0
setInterval(()=>{const [a,b]=hints[hint++%hints.length];text($('hint').firstElementChild,a);text($('hint').lastElementChild,b)},9000)
text($('hint').firstElementChild,hints[0][0]);text($('hint').lastElementChild,hints[0][1]);hint=1

const buffer=replayBuffer()
const messages={
  start:['Starting soon','The doors will open in a moment.'],
  break:['On a break','We’ll be right back.'],
  end:['Thanks for watching','See you next time.']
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
    text($('waitText'),v==='denied'?'Copy the stream link again from the studio.':v==='live'?'':'Back in a moment…')
  },
  closed(){$('wait').className='';text($('waitText'),'The Egg is sleeping. See you soon.')}
})
let lastCast,last=performance.now(),slowFrames=0,frames=0,since=last
function frame(now){
  requestAnimationFrame(frame)
  if(now-last<1000/fps-3)return
  const dt=Math.min(.1,(now-last)/1000);last=now
  const source=room.view()
  if(!source.people)return
  const played=buffer.update(source,now,program)
  const silence=program.screen!=='live'||buffer.active
  if(mutedProgram!==silence){mutedProgram=silence;sound.set('master',silence?0:.9)}
  if($('replay').hidden===buffer.active){
    $('replay').hidden=!buffer.active
    document.body.classList.toggle('playing-back',buffer.active);layoutAt=0
  }
  if(program.screen!=='live')return arenaCast.hide()
  // One replay at a time. The studio's replay wins over the arena's slow motion.
  if(buffer.active)arenaCast.hide()
  const {s,view:arenaView}=buffer.active?{s:played}:arenaCast(played,dt,scene.setShot)
  if(buffer.active&&s.minds!==lastCast&&ui!=='none'){lastCast=s.minds;slow(s)}
  if(!buffer.active&&lastCast){lastCast=null;slow(s)}
  const stage=arenaView||stageCast.update(s,dt,scene.setShot,q.get('follow')?'follow':cam)
  const view=stage||(q.get('follow')?'Orbit':cam==='auto'||cam==='arena'?directorView(s,dt,now):cam==='wide'?'Orbit':cam)
  if(!buffer.active)sound.update(source)
  showOnStream(s.featured)
  const lens=stage||lensOf(s,view,director.subject)
  scene.render(ui!=='full'||upright?{...s,show:{...s.show,names:false}}:s,lens,dt)
  if($('tube').hidden!==(lens!=='Scope'))$('tube').hidden=lens!=='Scope'
  if(lens==='Scope')text($('tube').firstChild,s.scope.name||'Through the telescope')
  if(ui!=='none'){
    caption(s);showAlert(now)
    if(!stage&&!upright)placeOverlay(s,now)
  }
  // A steady picture matters more than resolution. Step down once if needed.
  frames++
  if(now-since>8000){
    const rate=frames*1000/(now-since);frames=0;since=now
    slowFrames=rate<fps*.72&&!document.hidden?slowFrames+1:0
    if(slowFrames>=3&&tier!=='low'){tier=tier==='high'?'medium':'low';scene.setQuality(...tiers[tier]);slowFrames=0}
    window.rate=Math.round(rate)
  }
}
requestAnimationFrame(frame)
window.egg={room,scene,director,sound}

// Paginate the current spoken piece at word boundaries. Re-measure only
// when the text or viewport changes. Keep the speaker on both pages.
const ruler=document.createElement('canvas').getContext('2d')
let pageKey,pages
function subtitle(c,time,box){
  const part=c.part||c.text||'',key=[c.who,part,innerWidth,innerHeight,stageCast.active].join('/')
  if(key!==pageKey){
    pageKey=key;pages=[]
    const style=getComputedStyle(box),limit=parseFloat(style.maxWidth)
    const width=(style.maxWidth.endsWith('%')?innerWidth*limit/100:limit)-2*parseFloat(style.paddingLeft)-8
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
  caption:[[.5,1],[.5,0],[.5,.81],[.5,.18],[0,1],[1,1],[.5,.62],[.5,.37]],
  alert:[[.5,0],[1,0],[0,0],[.5,1]],
  side:[[1,0],[1,1],[0,0]],place:[[0,0],[1,0],[0,1]],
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
const overlaps=(a,b)=>a[0]<b[2]+.008&&a[2]>b[0]-.008&&a[1]<b[3]+.012&&a[3]>b[1]-.012
let layoutAt=0
function placeOverlay(s,now){
  if(now<layoutAt)return
  layoutAt=now+100
  const w=width,h=height,portrait=w<h
  if(!w||!h)return
  const used=protectedAreas(s,scene.project,w/h)
  if(buffer.active)used.push([.39,0,.61,.115])
  const score=arenaCast.box()
  if(score)used.push([score.left/w,score.top/h,score.right/w,score.bottom/h])
  for(const b of boxes){
    if(!b.w||!b.h||['caption','alert'].includes(b.id)&&!b.node.classList.contains('on'))continue
    const dx=b.w/w,dy=b.h/h
    const slots=portrait&&phoneSlots[b.id]||b.slots
    let found=false
    for(let i=-1;i<slots.length;i++){
      const slot=i<0?(b.layout===slots?b.last:null):slots[i]
      if(!slot)continue
      const x=.04+slot[0]*((portrait?.835:.92)-dx)
      const y=portrait?.055+slot[1]*(.735-dy):.048+slot[1]*(.904-dy)
      const rect=[x,y,x+dx,y+dy]
      if(used.some(r=>overlaps(rect,r))&&!(b.id==='caption'&&i===slots.length-1))continue
      used.push(rect)
      if(b.x!==x||b.y!==y||b.frameWidth!==w||b.frameHeight!==h){
        b.frameWidth=w;b.frameHeight=h
        b.node.style.setProperty('--x',Math.round(x*w)+'px')
        b.node.style.setProperty('--y',Math.round(y*h)+'px')
        b.x=x;b.y=y
      }
      b.last=slot;b.layout=slots;found=true;break
    }
    if(b.visible!==found){b.node.classList.toggle('yield',!found);b.visible=found}
  }
}
