import {isMachine} from './circuits.js'
// What a resident is busy with. Each activity is a small reactive policy: when
// the body is idle it looks at the measured world and proposes the next moves.
// Nothing here teleports an object or marks work as done without the engine.
import {owner,kindOf,penTray} from './engine.js'
import {plot,stations,worldLandmarks,boardSpots,seeds,moods,emotes} from './places.js'
import {settle as settleJob,openPolicies} from './agent.js'
import {refused} from './workFeedback.js'
import {modelBusy,modelTurn} from './modeller.js'
import {startTyping,deskAction,recordScreen,openApp} from './deskedit.js'
import {runComputer} from './deskprogram.js'
import {chairUser,deskDistance,deskLabel,deskPC,deskSpot,pcForStation,pcNames,seatPC,stationForPC,withDesk} from './deskstations.js'
import {workApply} from './workbench.js'
import {makerInput,controlReading} from './makerInput.js'
import {editRefused,sheetRequest} from './workshop.js'
import {isSheet} from './sheet.js'
import {winner,inPlot,edges,near,record,isNight,archiveDrawing,mayWipeDrawing,protectedDrawingReason} from './activities.js'
import {ownerInk,visibleInk} from './strokes.js'
import {drawingPlace,freeDrawingRoom,fitDrawingOps,resumedDrawing,drawingBase,freshSheet} from './board.js'
import {limits} from './own.js'
import {potKeeper,setPotAside,otherDish} from './taskcontext.js'
import {siteKey} from './grid.js'
import {musicTask} from './band.js'
import {roomFor,floor,depart} from './conversation.js'
import {moveReceipt} from './moves.js'
import {describe,settleDesign,program as chipProgram} from './chips.js'
import {startPrint} from './store.js'
import {freeGround,surroundings,pantryText,label as itemName} from './agent.js'
import {skyText,skyTargets,clockStamp,dateText,airTemperature} from './clock.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const catalog={
  draw:{label:'Drawing',icon:'✎',make:'drawing',need:'create'},
  build:{label:'Building',icon:'▦',make:'blueprint',need:'create'},
  site:{label:'Building outside',icon:'▩',need:'create'},
  invent:{label:'Inventing',icon:'⚙',need:'create'},
  football:{label:'Playing football',icon:'⚽',need:'fun'},
  task:{label:'Busy',icon:'➜',need:'fun'},
  outside:{label:'Out for a walk',icon:'❧',need:'energy',light:true},
  music:{label:'Making music',icon:'♪',make:'tune',need:'fun'},
  dance:{label:'Dancing',icon:'✦',need:'fun'},
  hoops:{label:'Shooting hoops',icon:'◍',need:'fun'},
  game:{label:'Tic-tac-toe',icon:'⌗',need:'social',duo:true},
  garden:{label:'Gardening',icon:'❀',need:'create'},
  talk:{label:'Talking',icon:'❝',need:'social',duo:true},
  highfive:{label:'High five',icon:'✋',need:'social',duo:true},
  computer:{label:'At the computer',icon:'⌨',need:'create'},
  cook:{label:'Cooking',icon:'♨',need:'energy'},
  stargaze:{label:'At the telescope',icon:'☾',need:'energy',light:true},
  gallery:{label:'In the gallery',icon:'▣',need:'create',light:true},
  write:{label:'Writing',icon:'✐',make:'note',need:'create',light:true},
  snack:{label:'Having a snack',icon:'●',need:'energy',light:true},
  nap:{label:'Sleeping',icon:'☁',need:'energy',light:true},
  lights:{label:'Changing the lights',icon:'☀',need:'fun'},
  stretch:{label:'Stretching',icon:'↕',need:'energy',light:true},
  emote:{label:'Being themselves',icon:'☺',need:'fun',light:true},
  wander:{label:'Looking around',icon:'◌',need:'energy',light:true},
  rest:{label:'Doing nothing',icon:'–',need:'energy',light:true},
  watch:{label:'Watching',icon:'◉',need:'social',light:true}
}
export const others=(s,n)=>Object.keys(s.minds).filter(k=>k!==n)
const doing=(s,n)=>s.minds[n]?.doing
const busy=(s,n,kind)=>others(s,n).filter(k=>doing(s,k)?.kind===kind)
// Somebody who could be spoken to right now. An order of the host is never interrupted for that.
export const open=(s,n)=>{const p=s.people[n],a=doing(s,n);return !!p&&!p.away&&!p.asleep&&!p.ride&&(!a||catalog[a.kind].light&&a.kind!=='nap'&&!a.under)}
export const around=(s,n)=>{const p=s.people[n];return others(s,n).sort((a,b)=>dist(p,s.people[a])-dist(p,s.people[b]))}
// The one this resident is busy with, otherwise whoever is closest and free.
export function peerOf(s,n){
  const w=doing(s,n)?.with
  if(w&&s.minds[w])return w
  const list=around(s,n);return list.find(k=>open(s,k))||list[0]
}
// How many can use one place at the same time.
const room={music:22,hoops:1,garden:2,stargaze:1,weather:1,computer:2,cook:1,lights:1,gallery:2,snack:2}
const freeDesk=(s,n,pc)=>deskSpot(pc,s)&&!chairUser(s,pc,n)&&!Object.entries(s.minds).some(([who,m])=>
  who!==n&&!s.people[who]?.away&&m.doing?.kind==='computer'&&m.doing.deskPC===pc)
export const boardFor=(s,n,a)=>{
  // With the door locked, a board on the other side of it is no choice.
  const p=s.people[n],near=q=>Math.hypot(q.x,q.z)<7,shut=id=>s.locked&&p&&near(boardSpots.find(b=>b.id===id))!==near(p)
  const taken=id=>shut(id)?[id]:others(s,n).filter(k=>{const d=doing(s,k);return d?.kind==='draw'&&d.owned&&!d.finished&&(d.board||'wall')===id})
  const group=s.drawingOrders?.[a?.sharedOrder]
  if(group?.board)return taken(group.board).every(k=>doing(s,k)?.sharedOrder===a.sharedOrder)?group.board:null
  const mate=a?.mate&&doing(s,a.mate)
  if(mate?.kind==='draw'&&mate.mate===n&&mate.board)return taken(mate.board).every(k=>k===a.mate)?mate.board:null
  if(a?.wish&&!taken(a.wish).length)return a.wish
  return boardSpots.map(b=>b.id).find(id=>!taken(id).length)||null
}
export const growing=s=>s.garden.some(b=>!b||b.grown>=1||b.water<.35)
export const sleeping=p=>!!p&&(p.asleep||p.action?.op==='nap'||p.queue?.some(q=>q.op==='nap'))
// Each drawing place by its own name, and the sheet it belongs to.
export const drawSurfaces={whiteboard:{place:'board',board:'wall'},easel:{place:'easel',board:'wall'},table:{place:'table',board:'wall'},floor:{place:'floor',board:'wall'},tablet:{place:'tablet',board:'wall'},'garden wall':{place:'wall',board:'garden'}}
export function drawTargets(s,n){return Object.keys(drawSurfaces).filter(k=>{const q=drawSurfaces[k];return boardFor(s,n,{wish:q.board})===q.board})}
// Only what this resident carries or saw. Where the pens really are is not told.
function penMemory(s,n){
  const p=s.people[n],m=s.minds[n]
  if(['held','heldLeft','belt','pocket'].some(k=>p[k]&&kindOf(p[k])==='pen'))return 'You carry a pen.'
  const seen=Object.entries(m.map||{}).filter(([id,q])=>kindOf(id)==='pen'&&s.items[id]&&q.at<=s.time).sort((a,b)=>!!a[1].carriedBy-!!b[1].carriedBy||b[1].at-a[1].at)[0]?.[1]
  if(!seen)return 'You have seen no pen in the last 3 minutes.'
  const board=boardSpots.find(b=>dist(b,seen)<2.5)
  const where=seen.carriedBy?'with '+(seen.carriedBy==='You'?'your host':seen.carriedBy):board?'at the '+board.name:Math.hypot(seen.x,seen.z)<7?'inside the Egg':'outside'
  return 'You last saw a pen '+where+', '+Math.max(0,Math.round(s.time-seen.at))+' s ago.'
}
export function drawSurfaceText(s,n){
  const free=drawTargets(s,n),groups={}
  for(const k of Object.keys(drawSurfaces))if(!free.includes(k))(groups[drawSurfaces[k].board]??=[]).push(k)
  const taken=Object.entries(groups).map(([board,keys])=>{
    const users=others(s,n).filter(w=>doing(s,w)?.kind==='draw'&&doing(s,w).board===board)
    return keys.join(', ')+' ('+(users.length?users.join(', ')+' draws there':'the door is locked')+')'
  })
  let text='Draw targets: whiteboard is the big board on the wall. tablet is the pen tablet that lies on the desk of Leo’s computer: you draw on it with start draw, not with start computer and not on the whiteboard. easel, table, floor and garden wall are paper or paint in those places.'
  text+=' Every drawing surface, also the easel, needs a pen from a tray. '+penMemory(s,n)
  if(taken.length)text+=' Not free now: '+taken.join(', ')+'.'
  const who=chairUser(s,'leo',n);if(who)text+=' '+who+' sits at that desk, there is room beside.'
  return text
}
// One of the three places of the bench is free and near enough to walk to.
export function benchFree(s,n){
  const p=s.people[n],rest=Object.entries(s.people).filter(([who,q])=>who!==n&&!q.away).map(([,q])=>q)
  const seat=q=>q.action?.seat?.x??(q.seatAnchor&&!q.seatAnchor.desk?q.seatAnchor.x:Infinity)
  return !!p&&Math.hypot(p.x,p.z)<7&&[-3,-3.64,-2.36].some(x=>rest.every(q=>Math.abs(seat(q)-x)>=.595&&Math.hypot(q.x-x,q.z+1.32)>=.6))
}

// The concrete options belong to the same snapshot as the question. Keep their
// identifiers out of free text so a passing mention never selects a destination.
const pictureKey=g=>String(g.id)+' · '+String(g.title||'Untitled').slice(0,70)
export function targetsByActivity(s,n){
  return {
    snack:['apple','orange'].filter(id=>!s.items[id]?.hidden&&(!owner(s,id)||owner(s,id)===n)),
    computer:pcNames.filter(pc=>freeDesk(s,n,pc)).map(pc=>pc+' computer'),
    lights:[...moods],emote:[...emotes],wander:['garden','telescope','stage','gallery','piano','lamp'],
    watch:others(s,n).filter(k=>!s.people[k].away&&!s.people[k].asleep),
    outside:Object.keys(worldLandmarks(s)),gallery:s.gallery.slice(-16).map(pictureKey),
    // Only what this resident built, and free land for something else.
    site:(own=>own.length?[...own,'new ground']:[])((s.grid?.makes||[]).filter(m=>m.by===n).slice(-6).map(siteKey)),
    nap:[...(down(s.people[n])?['here']:[]),...(benchFree(s,n)?['bench']:[]),'floor'],
    draw:drawTargets(s,n)
  }
}

// Activities that make physical sense right now.
export function possible(s,n){
  const p=s.people[n],free=others(s,n).some(k=>open(s,k)),full=k=>busy(s,n,k).length>=room[k]
  const out=[]
  if(boardFor(s,n))out.push('draw')
  out.push('build')
  if(!full('music'))out.push('music')
  if(!['ball'].some(id=>{const o=owner(s,id);return o&&o!==n})&&!full('hoops'))out.push('hoops')
  if(growing(s)&&!full('garden'))out.push('garden')
  out.push('dance')
  if(free&&!busy(s,n,'game').length)out.push('game')
  if(free)out.push('talk','highfive')
  if(!full('stargaze'))out.push('stargaze')
  if(!s.locked||Math.hypot(p.x,p.z)<7){if(pcNames.some(pc=>freeDesk(s,n,pc)))out.push('computer');if(!full('cook')&&!s.pot)out.push('cook')}
  if(s.gallery.length&&!full('gallery'))out.push('gallery')
  out.push('nap')
  if(['apple','orange'].some(id=>!s.items[id].hidden&&(!owner(s,id)||owner(s,id)===n)))out.push('snack')
  out.push('write','lights','stretch','wander','rest')
  if(others(s,n).some(k=>{const d=doing(s,k);return d&&!s.people[k].away&&!s.people[k].asleep&&!['watch','rest','highfive','talk'].includes(d.kind)}))out.push('watch')
  if(s.open)out.push('invent','task')
  if(s.open&&(!s.locked||Math.hypot(p.x,p.z)>7))out.push('site','football','outside')
  // Doing nothing is always allowed, also twice in a row.
  return out
}
export function begin(s,n,goal){
  const m=s.minds[n],{kind}=goal
  if(!catalog[kind])throw Error('Unknown activity')
  if(goal.mine&&catalog[kind].duo){
    const peer=goal.data?.with
    if(!goal.data?.authorizedPeer||peer===n||!s.minds[peer]||!open(s,peer)||doing(s,peer)?.must)return null
  }
  m.doing={kind,idea:String(goal.idea||'').slice(0,kind==='task'?300:120),ask:goal.ask||null,request:goal.request||null,at:s.time,fails:0,step:0,...(goal.mine?{mine:true,turn:0,looks:0}:{}),...(goal.data||{})}
  if(goal.mine){
    if(m.doing.posture==='sit')m.doing.sit=true
    if(m.doing.pick)m.doing.open=false
    if(kind==='watch'&&m.doing.who)m.doing.pick=m.doing.who
  }
  if(catalog[kind].duo&&!goal.guest){
    const wish=goal.data?.with,peer=wish&&s.minds[wish]&&wish!==n?wish:around(s,n).find(k=>open(s,k)),o=peer&&doing(s,peer)
    if(peer&&(!o||catalog[o.kind].light)&&!s.people[peer].asleep){
      // The body stops at its next idle moment. No grip or position changes here.
      s.minds[peer].doing={kind,idea:goal.secret?'':m.doing.idea,ask:goal.ask||null,at:s.time,fails:0,step:0,guest:true,with:n,...(goal.mine?{mine:true,turn:0,looks:0,secret:!!goal.secret}:{})}
    }else return m.doing=null
    m.doing.with=peer
  }
  return m.doing
}
export function finishDoing(s,n,ok=true){
  const m=s.minds[n],a=m.doing
  if(!a)return
  const group=s.drawingOrders?.[a.sharedOrder]
  if(!ok&&group&&group.consent[n]!=='finished')group.consent[n]='declined'
  const room=roomFor(s,n)
  m.recent.push({kind:a.kind,title:a.title||(a.secret?'':a.idea)||'',ok,at:Math.round(s.time),ask:a.ask||null,secret:!!a.secret});m.recent=m.recent.slice(-14)
  m.doing=null
  // A duo ends together.
  if(room&&room.members.length>2){
    depart(s,n,room)
  }else if(room&&!a.guest){
    for(const k of room.members.slice(1))if(doing(s,k)?.with===n)finishDoing(s,k,ok)
  }else if(a.with&&doing(s,a.with)?.with===n)finishDoing(s,a.with,ok)
  // It was one step of something bigger. That goes on now, and knows how this went.
  if(a.under){
    const u=m.doing=a.under
    u.lastFailed=!ok
    if(ok){
      u.recorded=true
      let t=u;while(t.under)t=t.under
      t.acted=(t.acted||0)+1
    }
    u.sent=undefined;u.at=s.time-Math.max(0,(u.spent||0));u.log.push('- '+catalog[a.kind].label.toLowerCase()+(a.title||a.idea?' “'+(a.title||a.idea)+'”':'')+(ok?': finished'+(a.told?'. '+a.told:''):': did not work out'+(a.why||m.lastFail?'. '+(a.why||m.lastFail):'')))
    if(!ok){u.jobs=[];u.fin=false;u.then=null;
      if(a.left)u.log[u.log.length-1]='- '+a.why+'.'
      else if(u.mine)u.log[u.log.length-1]=refused(u,a.kind,u.log.at(-1))
      if(!u.mine)u.failure=a.why||'The chosen activity did not finish.'}
  }
}

const down=p=>!!(p.seated||p.sitProgress)
const outdoors=p=>Math.hypot(p.x,p.z)>6.9||p.z>6.7
function emptyHand(p,a){
  if(down(p))return [{op:'stand'}]
  if(!p.held)return null
  if(p.held==='ball'||a.fails>1)return [{op:'drop',hand:'right'}]
  // Outside things are simply put down.
  if(outdoors(p)||kindOf(p.held)==='thing'||/\d$/.test(p.held))return [{op:'drop',hand:'right'}]
  const home=['pen','eraser','spray'].includes(kindOf(p.held))?'tray':'table'
  return [{op:'approach',target:home},{op:'place',target:home}]
}
function hold(s,n,id,a){
  const p=s.people[n]
  if(p.held===id)return null
  if(down(p))return [{op:'stand'}]
  if(p.heldLeft===id)return [{op:'swap'}]
  if(p.held)return emptyHand(p,a)
  const who=owner(s,id)
  if(who===n)return [{op:'retrieve',target:p.belt===id?'belt':'pocket'}]
  if(who||s.items[id].hidden)return 'wait'
  const item=s.items[id],take={op:'take',target:id,hand:'right'}
  if(!outdoors(item))return [{op:'approach',target:id},take]
  const tray=penTray(s,id,item)
  if(!tray)return [{op:'go',to:id,near:.7},take]
  const approach={op:'approach',target:id,board:tray.id}
  return dist(p,item)>1.3?[{op:'go',to:id,near:1.3},approach,take]:[approach,take]
}
// The next steps to the dish he cooked himself, and the bite once it is in his hand.
function eatMeal(s,n,a){
  const p=s.people[n],id=a.meal,who=owner(s,id)
  if(!s.things.some(t=>t.id===id)||!s.items[id])return {fail:'The dish I was eating is no longer here'}
  if(who&&who!==n)return {fail:who+' has the dish I was eating'}
  // The body bites into the right hand first, so the dish goes there when both hands are full.
  if(p.held===id||p.heldLeft===id&&!p.held){delete a.mealWaits;return act([{op:'eat'}])}
  const steps=hold(s,n,id,a)
  return Array.isArray(steps)?act(steps):{fail:'I cannot reach the dish I was eating'}
}
const atBoard=(p,id='wall')=>{const b=boardSpots.find(b=>b.id===id),c=Math.cos(b.yaw),q=Math.sin(b.yaw),x=(p.x-b.x)*c+(p.z-b.z)*q,z=-(p.x-b.x)*q+(p.z-b.z)*c;return z>0&&z<.95&&Math.abs(x)<2.3}
const sheet=(s,a)=>a.board&&a.board!=='wall'?s.boards[a.board]:s
const toBoard=a=>a.board&&a.board!=='wall'?{op:'go',to:a.board,power:a.side==='left'?25:a.side==='right'?75:50}:{op:'approach',target:'board'}
const act=actions=>({act:actions}),wait=seconds=>({wait:seconds}),done={done:true}
const okCount=(s,n,op)=>s.skills[n][op]?.ok||0
// Counts engine-confirmed results since this activity began.
function made(s,n,a,op){
  const total=okCount(s,n,op),key='from_'+op
  if(a[key]===undefined||total<a[key])a[key]=total-(a['had_'+op]||0)
  return a['had_'+op]=total-a[key]
}
const idleBeat=['think','stretch']
// Any pen nobody uses, the closest one first.
function pen(s,n,a,kind='pen'){
  const p=s.people[n],mine=['held','heldLeft','belt','pocket'].map(k=>p[k]).find(id=>id&&kindOf(id)===kind)
  if(mine)return mine
  return Object.keys(s.items).filter(id=>kindOf(id)===kind&&!owner(s,id)&&!s.items[id].hidden).sort((x,y)=>far(s,a,x)-far(s,a,y))[0]
}
// Every pen can be in somebody's hand or pocket. After about 20 world seconds the wait is a result
// the resident hears about, and what happens next is their own choice.
const penWaits=13
function fetchPen(s,n,a){
  const ink=pen(s,n,a),h=ink?hold(s,n,ink,a):'wait'
  if(h!=='wait'){
    delete a.penWaits
    if(!h)return null
    a.drawPhase=h.some(op=>op.op==='drop'||op.op==='place')?'Putting something down':'Getting a pen'
    return act(h)
  }
  a.drawPhase='No pen is free'
  a.penWaits=(a.penWaits||0)+1
  if(a.penWaits<=penWaits)return wait(1.5)
  delete a.penWaits
  return {fail:'No free pen is available.',stuck:true}
}
const far=(s,a,id)=>{const b=boardSpots.find(b=>b.id===(a.board||'wall'));return dist(s.items[id],b)}
export function drawingIntent(s,n,a){
  let root=a;while(root.under)root=root.under
  const row=s.minds[n].tasks.find(row=>row.id===root.row)
  const text=[row?.instruction||row?.text,root.idea,a.idea].filter(Boolean).join(' ')
  const wish=a.wish||drawSurfaces[a.pick]?.board||
    (/\bgarden (?:board|wall)\b/i.test(text)?'garden':/\b(?:big board|whiteboard)\b/i.test(text)?'wall':undefined)
  return {...keptBy(row?.sourceKind==='owner'?row.instruction||row.text||'':'',(wish?[wish]:boardSpots.map(b=>b.id)).map(board=>sheet(s,{board})),s),wish}
}
// Does the host's order point at something that is already on the sheet? Only that keeps the sheet:
// "under the sample" or "beside your house", when there is a house. "A cat under a tree" is a new picture.
const plainWords=new Set('the and with for from that this untitled unfinished big small little large long short old new good nice red blue green yellow black white pink orange brown purple grey gray two three'.split(' '))
function keptBy(text,pages,s){
  if(!text||!pages.some(p=>p.lines.length))return {keepSheet:false}
  const words=q=>String(q||'').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]
  const there=new Set(pages.flatMap(p=>[p.boardTitle?.title,p.boardSaved&&[...s.album,...s.gallery].find(g=>g.id===p.boardSaved)?.title,...p.lines.map(l=>l[7]?.part)]).flatMap(words).filter(w=>!plainWords.has(w)))
  const host=pages.some(p=>p.lines.some(ownerInk))
  const made=/\b(?:draw|paint|sketch|make|create)\s+(?:me\s+|us\s+)?(?:an?|some|something|one|two|three|another|\d+)\b/i.exec(text)?.index??Infinity
  const phrase=/\b(?:my|your|our|his|her|their|the|this|that|these|those|\p{L}+['’]s)((?:\s+(?!(?:on|in|at|and|or|with|to|of|by|from|then|together|again|below|under|underneath|above|beside|next|please)\b)[\p{L}\p{N}-]+){1,4})/iu
  // `later` is a verb such as finish. After "draw a house" its picture is the new one.
  const names=(q,at,later)=>words(q).some(w=>there.has(w)||there.has(w.replace(/s$/,''))||
    /^(?:sample|reference|original|example|artwork|mark|ink|stroke)s?$/.test(w)||/^(?:picture|drawing|sketch|painting)s?$/.test(w)&&!(later&&made<at))||
    host&&!(later&&made<at)&&!/\b(?:board|whiteboard|wall|easel|table|floor|tablet|sheet|paper|sea|sky|sun|moon|stars?|water|ground|earth|world|clouds?|rain)\b/i.test(q)
  const mentioned=at=>{for(const m of text.slice(0,at).matchAll(new RegExp(phrase.source,'giu')))if(names(m[1],m.index))return true;return false}
  const points=(at,later)=>{
    const rest=text.slice(at)
    if(/^\s*(?:(?:of|with|drawing|painting|sketching)\s+)*(?:(?:it|them|mine|yours)\b|(?:this|that|these|those)\s*(?:$|[.,;!?]))/i.test(rest))return mentioned(at)
    const m=phrase.exec(rest)
    return !!m&&/^\s*(?:(?:all|of|with|drawing|painting|sketching)\s+)*$/i.test(rest.slice(0,m.index))&&names(m[1],at,later)
  }
  const any=(re,later)=>{for(const m of text.matchAll(re))if(points(m.index+m[0].length,later))return true;return false}
  const direction=any(/\b(?:below|beneath|under(?:neath)?)\b/gi)?'below':any(/\babove\b/gi)?'above':any(/\b(?:beside|next to)\b/gi)?'beside':undefined
  const keepSheet=!!direction||any(/\bon top of\b/gi)||any(/\b(?:cop(?:y|ying|ies)|reproduc(?:e|ing)|continu(?:e|ing)|finish(?:ing)?)\b/gi,true)||
    any(/\badd(?:ing)?\b.{0,50}?\bto\b/gi)||made===Infinity&&/\bcontinue(?:\s+(?:drawing|painting|sketching))?\s*(?:$|[.,;!?])/i.test(text)||
    /\badd\s+(?:some\s+|a (?:few|little|bit)\s+)?more\b|\b(?:draw|paint|sketch)\s+(?:some\s+|a (?:few|little|bit)\s+)?more\s*(?:$|[.,;!?]|(?:on|to|below|under|above|beside)\b)/i.test(text)
  return {keepSheet,...(direction?{direction}:{})}
}
// Who still draws at a shared picture. A paused partner holds nobody up and can come back.
const atShared=(s,a,who)=>s.drawingOrders[a.sharedOrder].consent[who]==='accepted'&&
  !!s.minds[who]?.tasks.some(q=>q.sharedOrder===a.sharedOrder&&q.status==='active')
// Reserve the sheet here. The motor replaces it only at the first ink contact.
function prepare(s,n,a){
  if(Object.hasOwn(drawSurfaces,a.pick)&&!a.surface){a.surface=a.pick;a.place=drawSurfaces[a.pick].place;a.wish=drawSurfaces[a.pick].board}
  if(a.keepSheet===undefined)Object.assign(a,drawingIntent(s,n,a))
  const group=s.drawingOrders?.[a.sharedOrder]
  if(group){
    for(const who of group.members)if(!group.consent[who]&&
      !s.minds[who]?.orders.some(q=>q.sharedOrder===a.sharedOrder)&&
      !s.minds[who]?.tasks.some(q=>q.sharedOrder===a.sharedOrder&&['active','waiting','paused'].includes(q.status)))group.consent[who]='declined'
    if(group.consent[n]==='declined')return {declined:'Declined the shared drawing.'}
    const undecided=who=>!group.consent[who]||group.consent[who]==='asking'
    if(undecided(n))return wait(.25)
    // Whoever agreed starts after a short wait. A later yes joins on the free side.
    const open=group.members.filter(undecided)
    if(open.length&&!group.participants&&s.time-(a.sharedSince??=s.time)<20){a.drawPhase='Waiting for '+open[0];return wait(.25)}
    group.participants??=group.members.filter(who=>group.consent[who]==='accepted')
    if(!group.participants.includes(n))group.participants.push(n)
    const slot=group.participants.indexOf(n)
    const before=slot>=2&&group.participants.slice(0,slot-1).find(who=>atShared(s,a,who))
    if(before){a.drawPhase='Waiting for '+before;return wait(.25)}
    // The sides follow where they stand along the board, until the first of them plans a stroke.
    if(a.ops?.length)group.sided=true
    if(!group.sided){
      const b=boardSpots.find(b=>b.id===(group.board||a.wish||'wall')),[x,y]=group.participants.map(who=>{const p=s.people[who];return (p.x-b.x)*Math.cos(b.yaw)+(p.z-b.z)*Math.sin(b.yaw)})
      group.flip=y===undefined?open.length>0&&x>0:x>y
    }
    if(!group.sided||!a.sidedShare){a.sidedShare=!!group.sided;a.side=group.participants.length>1||open.length?!!(slot%2)===!!group.flip?'left':'right':''}
    a.mate=group.participants.find((who,i)=>i%2!==slot%2&&group.consent[who]==='accepted')
    if(group.board)a.wish=group.board
  }
  if(!a.owned){
    let id=boardFor(s,n,a)
    // The chosen surface or none: a drawing never moves to another board by itself.
    if(id!==a.wish){
      const who=others(s,n).find(k=>doing(s,k)?.kind==='draw'&&doing(s,k).board===a.wish)
      if(who&&(a.clean||a.keepSheet&&a.wish)){a.drawPhase='Waiting for the board';return wait(1.5)}
      if(a.surface||a.keepSheet&&a.wish)return {fail:'The '+(a.surface||boardSpots.find(b=>b.id===a.wish).name)+(who?' is in use by '+who:' is across the locked door')+'.'}
    }
    if(a.mine&&id&&!a.mate&&!a.clean&&!a.wish&&!a.keepSheet&&sheet(s,{board:id}).lines.length&&!sheet(s,{board:id}).boardTitle)
      id=boardSpots.map(b=>b.id).find(k=>!sheet(s,{board:k}).lines.length&&boardFor(s,n,{wish:k})===k)||id
    if(!id)return {fail:s.locked?'Every board you can reach with the locked door is in use':'Both boards are in use'}
    a.board=id;a.owned=true
    if(group)group.board=id
  }
  const page=sheet(s,a),mate=a.mate&&doing(s,a.mate),shared=mate?.kind==='draw'&&mate.mate===n&&mate.board===a.board&&mate.clean
  // A picture of its own beside the host's ink still lives and hangs like every other picture.
  if(!a.keepSheet&&!mayWipeDrawing(s,n)&&page.lines.some(ownerInk))a.keepSheet=a.separate=true
  if(!a.sheetRun){
    a.sheetRun=group?(group.run??=++s.serial):shared&&mate.sheetRun||++s.serial
    if(shared){if(mate.keepSheet){a.keepSheet=true;a.separate=mate.separate};a.direction||=mate.direction;if(a.keepSheet)a.place=mate.place||a.place}
    // A drawing from an older save that already made marks is still on this sheet.
    if(a.clean&&a.had_draw&&a.kept===undefined&&!page.sheetRun)page.sheetRun=a.sheetRun
  }
  a.clean=true
  if(!a.finished&&a.kept!==undefined&&!shared){
    if(!resumedDrawing(s,a,page)){
      if(a.kept!==0&&page.sheetRun!==a.sheetRun){a.log??=[];a.log.push('- Your unfinished sheet is gone.')}
      delete a.kept;delete a.keptBase
    }
  }
  if(a.keepSheet&&!a.separate&&!a.place&&page.lines.length)a.place=drawingPlace(page.lines.at(-1)?.[7]?.place)
}
const drawBatch=(a,ops)=>act(ops.map(o=>({...o,sheetRun:a.sheetRun,keepSheet:a.keepSheet,separate:a.separate,kept:a.kept,keptBase:a.keptBase})))
function finishSheet(s,n,a,title){
  const page=sheet(s,a)
  if(page.sheetRun!==a.sheetRun||!page.lines.slice(page.sheetBase||0).some(visibleInk))return false
  page.boardTitle=title
  const own=!a.keepSheet||a.separate
  page.showOnReplace=own&&a.place==='tablet'
  // life.js tells its makers where this very picture is. A title alone can belong to another one.
  a.picture=archiveDrawing(s,n,page,{hang:own&&a.place!=='tablet'})?.id
  s.heavy++
  return true
}
// The marks of this finished drawing are still on its sheet.
export function drawingStands(s,a){
  const page=sheet(s,a)
  return page.sheetRun===a.sheetRun&&page.lines.slice(page.sheetBase||0).some(visibleInk)
}
export function drawingStatus(s,n,a){
  const {action}=s.people[n]
  if(a.finished)return 'Finishing the drawing'
  if(a.drawPhase?.startsWith('Waiting for '))return a.drawPhase
  if(action?.op==='draw'){
    if(action.put||action.prev)return 'Drawing'
    return action.started||action.reserved?'Positioning the pen':'Walking to the board'
  }
  return a.drawPhase||'Drawing'
}

// Somebody else who is already planning the next building.
const planner=(s,n,a)=>busy(s,n,'build').some(k=>{const m=doing(s,k);return !m.cheered&&!m.on&&(m.cells||m.at<a.at||m.at===a.at&&n>k)})
// Two helpers never carry the same building outside at once.
const builder=(s,n)=>busy(s,n,'build').some(k=>s.people[k].action?.op==='ship')?wait(.8):null
// Sleep: on the seat or floor where it is, on the bench, or lying on the floor. What it holds stays in the hand.
function napPolicy(s,n,a){
  const p=s.people[n]
  if(a.step){
    const r=s.minds?.[n]?.result,slept=r?.op==='nap'?r:null
    if(slept&&!slept.ok&&!a.woken&&!a.told)return {fail:slept.result}
    a.told||=a.woken?'Your sleep ended early: '+a.woken+'.':slept?slept.result:'Your sleep was interrupted.'
    return p.ground?act([{op:'getup'}]):done
  }
  let place=a.pick
  if(!place||place==='here'&&!down(p))place=a.sit?'bench':down(p)?'here':benchFree(s,n)?'bench':'floor'
  if(place==='here'&&down(p)&&!p.seated)return act([{op:'stand'}])
  if(place==='bench'){
    if(p.seated!=='bench'){
      if(down(p))return act([{op:p.ground?'getup':'stand'}])
      if(!a.mine&&p.held)return act(emptyHand(p,a))
      if(a.fails>=1){a.pick='floor';return napPolicy(s,n,a)}
      return act([{op:'sit',target:'bench'}])
    }
  }else if(place==='floor'){
    if(p.seated)return act([{op:'stand'}])
    if(!p.ground)return act([{op:'sitdown'}])
    if(!a.lied&&!p.recline&&!p.held&&!p.heldLeft){a.lied=true;return act([{op:'lie'}])}
  }
  a.step=1
  return act([{op:'nap',amount:a.seconds||24}])
}
const policies={
  draw(s,n,a){
    const p=s.people[n],first=prepare(s,n,a)
    if(first)return first
    if(!a.finished){
      const fetch=fetchPen(s,n,a)
      if(fetch)return fetch
      if(!atBoard(p,a.board)){a.drawPhase='Walking to the board';return act([toBoard(a)])}
      a.drawPhase='Thinking about the next stroke'
      if(!a.strokes)return {need:'drawing'}
      const index=made(s,n,a,'draw')
      a.progress=index/a.strokes.length
      if(index<a.strokes.length){
        let ops=a.strokes.slice(index,index+5).map(t=>({op:'draw',target:'board',board:a.board,...t}))
        if(a.keepSheet){
          if(a.place&&a.place!=='board')return {fail:'This stroke format needs a board. Use named drawing paths on the '+a.place+'.'}
          const page=sheet(s,a),room=freeDrawingRoom(drawingBase(s,a,page),'board',a.side,a.direction||a.below)
          if(!room&&!freshSheet(s,a,page))return {fail:protectedDrawingReason}
          if(room)ops=fitDrawingOps(ops,room,a.side)
        }
        return drawBatch(a,ops)
      }
      a.finished=true
      const label={title:a.secret?'Untitled':a.title||a.idea||'Untitled',by:n,ask:a.ask||null}
      if(!finishSheet(s,n,a,label))return {fail:'There are no new marks left on the sheet.'}
      record(s,n,'draw','finished drawing “'+label.title+'”',{ask:a.ask||null})
      return {act:[{op:'walk',amount:-.6},{op:'emote',target:'think'}],say:'drew'}
    }
    if(p.held)return act(emptyHand(p,a))
    return done
  },
  build(s,n,a){
    const p=s.people[n],q=s.plot
    if(p.held){const h=emptyHand(p,a);if(h)return act(h)}
    if(down(p))return act([{op:'stand'}])
    if(q){
      if(!a.on){a.on=q.at;a.title=q.name;a.join=q.by!==n;if(a.join)return {act:[],say:'join'}}
      if(q.at!==a.on)return done
      a.progress=q.done/q.cells.length
      if(q.done<q.cells.length)return act([{op:'lay'},{op:'lay'}])
      if(q.by===n||doing(s,q.by)?.kind!=='build')return builder(s,n,q)||act([{op:'ship'}])
      return wait(.6)
    }
    if(a.on&&s.modelLibrary?.at(-1)?.name===a.title)return done
    if(a.on)return a.cheered?done:(a.cheered=true,{act:[{op:'emote',target:a.join?'clap':'cheer'}],say:a.join?null:'built'})
    // Both builders can approach while the first prepares the plan.
    if(!a.cells){
      if(dist(p,plot)>2.6)return act([{op:'approach',target:'rug'}])
      if(planner(s,n,a)){
        // The other one lays the plan down only on a free rug. Two waiting builders would stand there for good.
        if(inPlot(p,.25)&&(a.cleared||0)<4){
          const free=edges(p).filter(q=>others(s,n).every(k=>dist(s.people[k],q)>.6)),spot=free[a.cleared||0]
          a.cleared=(a.cleared||0)+1
          if(spot)return act([{op:'go',to:spot,near:.06}])
        }
        return wait(.8)
      }
      return {need:'blueprint'}
    }
    for(const [who,b] of Object.entries(s.people))if(who!==n&&!b.away&&inPlot(b,.25))return wait(1.2)
    return act([{op:'blueprint',text:a.title,ask:a.ask,cells:a.cells}])
  },
  music(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.step)return done
    if(!near(p,'piano',undefined,s))return act([{op:'station',target:'piano'}])
    if(!a.notes)return {need:'tune'}
    if(made(s,n,a,'perform'))return {act:[{op:'emote',target:'bow'}],after:()=>{a.step=1}}
    return act([{op:'perform',text:a.title,ask:a.ask,notes:a.notes}])
  },
  dance(s,n,a){
    const p=s.people[n]
    if(down(p))return act([{op:'stand'}])
    const count=made(s,n,a,'dance')
    if(count>=(a.rounds||2))return done
    const styles=a.style?[a.style,a.style]:a.styles||['groove','wave']
    return act([...(near(p,'stage',1.2)?[]:[{op:'station',target:'stage'}]),{op:'dance',target:styles[count%styles.length],amount:7}])
  },
  hoops(s,n,a){
    const p=s.people[n],count=made(s,n,a,'shoot'),goal=a.shots||5,stats=s.hoops[n]
    a.madeAt??=stats.made
    a.score=stats.made-a.madeAt;a.progress=count/goal
    if(count>(a.told||0)){
      a.told=count
      const hit=/Scored/.test(s.minds[n].result?.result||'')
      if(count>=goal)return {act:[{op:'emote',target:a.score>=3?'cheer':'stretch'}]}
      if(hit&&stats.run>=2)return {act:[{op:'emote',target:'cheer'}],say:'scored'}
    }
    if(count>=goal)return done
    const h=hold(s,n,'ball',a)
    if(h)return h==='wait'?wait(1.2):act(h)
    return act([...(near(p,'hoop',.12)?[]:[{op:'station',target:'hoop'}]),{op:'shoot'}])
  },
  garden(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.step>=(a.max||3)&&!(a.seed&&!a.planted))return done
    const beds=s.garden.map((b,i)=>({b,i:i+1}))
    const empty=beds.find(t=>!t.b),ripe=beds.find(t=>t.b?.grown>=1),dry=beds.find(t=>t.b&&t.b.grown<1&&t.b.water<.4)
    const go=near(p,'garden',.8)?[]:[{op:'station',target:'garden'}]
    a.step++
    if(a.seed&&!a.planted){
      if(empty){a.planted=true;return act([...go,{op:'plant',target:a.seed,amount:empty.i,ask:a.ask},{op:'water',amount:empty.i}])}
      // Make room for a request. The oldest bed gives way.
      const old=ripe||beds.filter(t=>t.b.grown>=1)[0]
      if(!old){a.planted=true;return {act:go,say:null}}
      return act([...go,{op:'harvest',amount:old.i}])
    }
    if(ripe)return act([...go,{op:'harvest',amount:ripe.i}])
    if(dry)return act([...go,{op:'water',amount:dry.i}])
    if(empty)return act([...go,{op:'plant',target:a.pick||'',amount:empty.i},{op:'water',amount:empty.i}])
    return done
  },
  game(s,n,a){
    const p=s.people[n],g=s.game,over=g.over?winner(g.cells):null
    if(p.held||down(p))return act(emptyHand(p,a))
    if(over&&a.played){
      if(a.mine){a.told=over.who==='draw'?'Draw':over.who+' won';return done}
      if(a.step)return done
      a.step=1
      return {act:[{op:'emote',target:over.who===n?'cheer':over.who==='draw'?'think':'facepalm'}],say:over.who===n?'won':over.who==='draw'?null:'lost'}
    }
    if(over)return wait(1)
    if(!near(p,'game',.3))return act([{op:'station',target:'game'}])
    a.played=true
    if(doing(s,a.with)?.kind!=='game')return {fail:'The other player left'}
    // Whoever asked for the game begins, unless these two are in the middle of one.
    const turn=g.pair?.includes(n)&&g.pair.includes(a.with)&&g.cells.some(Boolean)?g.turn:a.guest?a.with:n
    if(turn!==n||!near(s.people[a.with],'game',.5))return wait(.5)
    if(!a.move)return {need:'move'}
    const cell=a.move;a.move=null
    return act([{op:'mark',amount:cell}])
  },
  highfive(s,n,a){
    const p=s.people[n],q=s.people[a.with]
    if(down(p))return act([{op:'stand'}])
    if(p.held)return act(emptyHand(p,a))
    if(made(s,n,a,'highfive')||a.fails>2)return done
    if(q.held||q.seated)return wait(.5)
    if(!a.guest)return act([...(dist(p,q)<1.3?[]:[{op:'go',to:a.with,near:1.05}]),{op:'highfive',target:a.with}])
    if(q.action?.op==='highfive')return act([{op:'highfive',target:a.with}])
    return wait(.2)
  },
  talk(s,n,a){
    const p=s.people[n],host=a.guest?doing(s,a.with):a
    if(!host||host.kind!=='talk')return done
    if(down(p))return act([{op:'stand'}])
    if(!a.guest&&!a.met){a.met=true;return act([{op:'go',to:a.with,near:1.05}])}
    if(a.guest&&!a.faced){if(!host.met||s.people[a.with].action)return wait(.4);a.faced=true;return act([{op:'look',target:a.with}])}
    host.lines??=[]
    if(host.lines.length>=(host.max||4))return s.time-(host.spoke||0)<2.5?wait(.5):done
    const turn=host.lines.length?(host.lines.at(-1).who===n?a.with:n):a.guest?a.with:n
    if(turn!==n||s.time-(host.spoke||0)<(host.pause||0))return wait(.35)
    return {need:'line'}
  },
  stargaze(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    return a.step++?done:act([{op:'station',target:'telescope'},{op:'scope',az:s.scope?.az??112,alt:s.scope?.alt??24,fov:s.scope?.fov??8},{op:'stargaze',amount:4}])
  },
  gallery(s,n,a){
    if(!s.gallery.length)return done
    if(a.step++)return done
    const piece=s.gallery[a.piece%s.gallery.length]||s.gallery.at(-1)
    a.title=piece.title
    return {act:[...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:'gallery',amount:piece.slot%2?2:1},{op:'emote',target:'think'}],later:'gallery'}
  },
  write(s,n,a){
    const p=s.people[n]
    if(a.step)return down(p)?act([{op:'stand'}]):done
    if(p.held)return act(emptyHand(p,a))
    if(!down(p)&&a.fails<(freeWork(s,n,a)?1:2))return act([{op:'sit',target:'bench'}])
    if(!a.text)return {need:'note'}
    a.step=1
    return act([{op:'write',text:a.text}])
  },
  snack(s,n,a){
    const p=s.people[n]
    if(made(s,n,a,'eat'))return done
    if(['apple','orange'].includes(p.held))return act([{op:'eat'}])
    const id=['apple','orange'].sort((x,y)=>(y===a.pick)-(x===a.pick)).find(k=>!s.items[k].hidden&&!owner(s,k))
    if(!id)return done
    const h=hold(s,n,id,a)
    return h==='wait'?wait(1):act(h||[{op:'eat'}])
  },
  rest(s,n,a){return a.step++?done:wait(9)},
  computer(s,n,a){
    // A demo visit can reach the desk. There is no author for a new program.
    const step=own.computer(s,n,a)
    return step.need==='code'?done:step
  },
  watch(){return done},
  nap(s,n,a){
    const r=napPolicy(s,n,a)
    if(a.step&&!a.demoDone&&r.done){a.demoDone=true;return act([...(s.people[n].seated?[{op:'stand'}]:[]),{op:'emote',target:'stretch'}])}
    return r
  },
  lights(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:'lamp'},{op:'lights',target:a.pick||'cozy'}])},
  stretch(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'emote',target:'stretch'}])},
  emote(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'emote',target:a.pick||'cheer'}])},
  wander(s,n,a){
    if(a.step++)return done
    const spots=['garden','telescope','stage','gallery'].filter(k=>stations[k].length)
    return act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:a.pick||spots[Math.floor(s.time)%spots.length]},{op:'emote',target:idleBeat[Math.floor(s.time)%2]}])
  }
}
// The same activities when a mind is awake. Every step waits for a decision: which
// stroke, which block, which notes. Nothing is taken from the library, and each of
// them can end the activity whenever they like.
const stand=p=>down(p)?[{op:'stand'}]:[]
// Go somewhere, do one thing there, and really look before deciding what to say.
function visit(s,n,a,moves,where){
  if(!a.step++)return act(moves)
  if(!a.looks){a.where=where();return {need:'look'}}
  return done
}
const outside=s=>'Outside it is '+(isNight(s)?'night':'day')+', the weather is '+s.sky.weather+(s.world.length?', and in the valley stand '+s.world.slice(-6).map(w=>w.name).join(', '):', and the valley is empty')+'.'
function chosenPosture(p,a){
  if(a.posture==='stand'){
    if(p.ground)return act([{op:'getup'}])
    if(p.ride)return act([{op:'off'}])
    if(down(p))return act([{op:'stand'}])
  }
  if(a.sit&&!down(p)&&!p.ground&&!p.ride){
    if(p.held)return {fail:'Sitting on the bench needs a free right hand.'}
    if(a.fails>=2)return {fail:a.why||'The bench is unavailable.'}
    return act([{op:'sit',target:'bench'}])
  }
}
const own={
  draw(s,n,a){
    const p=s.people[n],first=prepare(s,n,a)
    if(first)return first
    const group=s.drawingOrders?.[a.sharedOrder]
    if(group&&a.half){
      if(group.members.some(who=>atShared(s,a,who))){
        if(group.participants.length>2&&p.held===a.tool&&p.held)return act([{op:'drop',hand:'right'}])
        return wait(.25)
      }
      // Somebody who joined late finishes the same picture. The fuller copy takes the place of the first one.
      const finished=group.members.filter(who=>group.consent[who]==='finished').length
      if(group.saved!==true&&group.saved!==finished){
        const page=sheet(s,a),authors=(page.artists||[]).slice().sort().join(' & '),live=new Set(page.lines.map(l=>JSON.stringify(l)))
        const old=group.piece&&page.boardSaved!==group.piece&&s.album.find(g=>g.id===group.piece)
        if(old?.lines.every(l=>live.has(JSON.stringify(l)))){s.album=s.album.filter(g=>g!==old);s.gallery=s.gallery.filter(g=>g.id!==old.id)}
        if(!finishSheet(s,n,a,{title:group.title,by:authors,ask:a.ask||null}))return {fail:'There are no new marks left on the sheet.'}
        group.saved=finished;group.piece=page.boardSaved
        record(s,n,'draw','finished drawing '+group.title,{ask:a.ask||null})
      }
    }
    if(!a.finished){
      const fetch=fetchPen(s,n,a)
      if(fetch){if(fetch.act?.some(op=>op.op==='take'))a.tool=pen(s,n,a);return fetch}
      if(!atBoard(p,a.board)&&!['table','tablet','floor'].includes(a.place)){a.drawPhase='Walking to the board';return act([toBoard(a)])}
      a.drawPhase='Thinking about the next stroke'
      a.ops??=[]
      const index=made(s,n,a,'draw')
      if(index<a.ops.length){
        const batch=a.ops.slice(index,index+5)
        for(const op of batch)if(op.notice){a.log.push(op.notice);a.told=op.notice;delete op.notice}
        return drawBatch(a,batch)
      }
      if(a.study&&!a.then){const look=a.study;delete a.study;return act([look])}
      if(!a.then){if(group)group.sided=true;return {need:'stroke'}}
      a.finished=true
      if(a.then==='give up'||!a.ops.length){
        // What is on the board stays there until somebody needs the space.
        a.title='';record(s,n,'draw','left a drawing unfinished');return {fail:'Drawing left unfinished'}
      }
      a.title=a.secret?'Untitled':a.name||a.idea||'Untitled'
      if(group){
        group.consent[n]='finished';group.title??=a.title
        a.half=true
        return act([{op:'walk',amount:-.6}])
      }
      const mate=a.mate&&doing(s,a.mate),both=mate?.kind==='draw'&&mate.sheetRun===a.sheetRun
      if(both&&!mate.finished){record(s,n,'draw','finished one half of a drawing with '+a.mate);a.half=true;return act([{op:'walk',amount:-.6}])}
      const crew=[...new Set([n,...(sheet(s,a).artists||[]),...(both?[a.mate]:[])])].sort()
      if(!finishSheet(s,n,a,{title:a.title,series:a.secret?'':a.series||'',by:crew.join(' & '),ask:a.ask||null}))
        return {fail:'There are no new marks left on the sheet.'}
      record(s,n,'draw','finished drawing “'+a.title+'”',{ask:a.ask||null})
      return act([{op:'walk',amount:-.6}])
    }
    if(a.surface==='tablet'){if(p.held)return act(emptyHand(p,a));return done}
    if(p.held===a.tool&&p.held)return act(emptyHand(p,a))
    // Room for the next one at the board, who may wait to go on with a drawing there.
    if(!a.cleared&&!down(p)&&atBoard(p,a.board)){a.cleared=true;return act([{op:'walk',amount:-1}])}
    return done
  },
  build(s,n,a){
    const p=s.people[n],q=s.plot
    if(p.held)return act(emptyHand(p,a))
    if(down(p))return act([{op:'stand'}])
    if(q){
      if(!a.on){
        a.on=q.at;a.join=q.by!==n
        if(a.cells&&!a.join){Object.assign(q,{log:a.log,turn:a.turn,then:a.then,lastBy:n,idea:a.secret?'':a.idea});delete a.cells}
      }
      if(q.at!==a.on)return done
      a.title=q.name
      if(!q.open)a.progress=q.done/q.cells.length
      if(q.done<q.cells.length)return act([{op:'lay'},{op:'lay'}])
      if(q.open&&!q.then){
        // Two builders take turns with ideas. Nobody waits forever for the other.
        const both=busy(s,n,'build').some(k=>doing(s,k).on===q.at)
        q.restAt??=s.time
        if(both&&q.asking&&q.asking!==n&&s.time-q.askedAt<90)return wait(.5)
        if(both&&q.lastBy===n&&q.asking!==n&&s.time-q.restAt<12)return wait(.5)
        return {need:'blocks'}
      }
      // An unfinished building stays on the rug. Either of them can go on later.
      if(q.then==='give up'){a.left=true;delete q.then;return {fail:'Building left unfinished on the rug'}}
      if(q.by===n||doing(s,q.by)?.kind!=='build')return builder(s,n,q)||act([{op:'ship'}])
      return wait(.6)
    }
    if(a.on)return done
    if(!a.cells&&planner(s,n,a))return wait(.8)
    if(dist(p,plot)>2.6)return act([{op:'approach',target:'rug'}])
    if(!a.cells?.length)return a.then?{fail:'No blocks placed'}:{need:'blocks'}
    for(const [who,b] of Object.entries(s.people))if(who!==n&&!b.away&&inPlot(b,.25))return wait(1.2)
    return act([{op:'blueprint',text:a.name||(a.secret?'':a.idea)||'Something new',ask:a.ask,cells:a.cells,open:true}])
  },
  music(s,n,a){
    const p=s.people[n]
    if(a.composing)return musicTask(s,n,a)
    if(p.held||a.next&&down(p))return act(emptyHand(p,a))
    if(a.next){
      if(!near(p,'piano',undefined,s))return act([{op:'station',target:'piano'}])
      const notes=a.next;a.next=null
      // A pianist thinks about the next phrase while the hands still play this one.
      return {act:[{op:'perform',text:a.title||(a.secret?'':a.idea)||'Making it up',ask:a.ask,notes,bpm:a.nextBpm,quiet:!!a.begun}],after:()=>{a.begun=true},ahead:a.then||a.turn>=limits.music?null:'phrase'}
    }
    if(a.then)return a.begun?done:{fail:'No phrase was played.'}
    return {need:'phrase'}
  },
  dance(s,n,a){
    if(a.next?.length){
      const list=a.next,first=list[0];a.next=null
      if(first.move)return act([{op:'dance',moves:list}])
      const {cmd,weight,lean,relax}=first
      a.muscleTurn=cmd==='tense'||cmd==='relax'
      if(a.muscleTurn)return act([{...first,op:'muscle'}])
      if(cmd==='getup')return act([{op:'getup'}])
      if(cmd==='posture'||cmd==='reset posture')
        return act([{op:'posture',posture:cmd==='posture'?{weight,lean,relax}:null}])
      if(cmd==='sync')return act([{op:'move',cmd:'play',name:first.name,sync:true}])
      return act([{...first,op:'move'}])
    }
    if(a.then){a.told=a.muscleTurn&&s.minds[n].result?.op==='muscle'?s.minds[n].result.result:moveReceipt(s,n);return done}
    return {need:'moves'}
  },
  hoops(s,n,a){
    const p=s.people[n],count=made(s,n,a,'shoot'),stats=s.hoops[n]
    a.madeAt??=stats.made;a.score=stats.made-a.madeAt
    if(count>(a.told||0)){
      a.told=count
      const result=s.minds[n].result?.result||'',t=a.thrown
      // What they learned stays with them for the next time.
      if(t)stats.log=[...(stats.log||[]),'- power '+t.power+', arc '+t.arc+', aim '+t.aim+': '+result.replace(/ \d+ of \d+$/,'')].slice(-8)
    }
    if(!a.next&&a.then)return done
    const h=hold(s,n,'ball',a)
    if(h)return h==='wait'?wait(1.2):act(h)
    if(!near(p,'hoop',.12))return act([{op:'station',target:'hoop'}])
    if(!a.next)return {need:'shot'}
    a.thrown=a.next;a.next=null
    return act([{op:'shoot',throw:a.thrown}])
  },
  garden(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(!near(p,'garden',.9))return act([{op:'station',target:'garden'}])
    if(a.next){const step=a.next;a.next=null;return act([step])}
    if(a.then)return done
    a.where='You are at the garden. It has four beds.'
    a.options=[]
    const empty=s.garden.findIndex(b=>!b)
    s.garden.forEach((b,i)=>{
      const bed=' bed '+(i+1),name=b&&b.seed+(b.grown>=1?', ripe':b.water<.4?', thirsty':', growing')
      if(!b){if(i===empty)for(const seed of seeds)a.options.push({label:'plant '+seed+' in'+bed,act:{op:'plant',target:seed,amount:i+1}})}
      else if(b.grown>=1)a.options.push({label:'harvest'+bed+' ('+name+')',act:{op:'harvest',amount:i+1}})
      else a.options.push({label:'water'+bed+' ('+name+')',act:{op:'water',amount:i+1}})
    })
    return {need:'step'}
  },
  talk(s,n,a){
    const p=s.people[n],host=roomFor(s,n)
    if(!host)return done
    if(host.voiceId&&s.lines2?.some(row=>row.id===host.voiceId))return wait(.15)
    if(host.leaving)return host.leaving===n?done:wait(.15)
    if(host.then)return a.guest?wait(.15):done
    const pose=chosenPosture(p,a)
    if(pose)return pose
    if(!a.guest&&!a.met&&dist(p,s.people[a.with])>3.6&&!down(p)&&!p.ground&&!p.ride){a.met=true;return act([{op:'go',to:a.with,near:1.05}])}
    host.lines??=[]
    const available=k=>!(doing(s,k)?.revisit?.due>s.time)
    if(floor(host,s.time,available)!==n||s.time-(host.spoke||0)<(host.pause||0))return wait(.15)
    if(host.members.some(k=>{
      const a=doing(s,k)
      return a?.pending||a?.revisit&&!a.revisit.yielded&&k!==n
    }))return wait(.15)
    return {need:'line'}
  },
  rest(s,n,a){
    const p=s.people[n]
    const pose=chosenPosture(p,a)
    if(pose)return pose
    a.since??=s.time
    if(!a.seconds&&a.stay!==false)return wait(1)
    if(a.seconds&&s.time-a.since<a.seconds)return wait(Math.min(1,a.seconds-(s.time-a.since)))
    a.told=a.over||'You were awake the whole time.'
    return done
  },
  watch(s,n,a){
    const peer=a.pick,p=s.people[n],q=s.people[peer]
    if(!q||q.away)return {fail:'That person is no longer here'}
    if(a.stay===false)return done
    const pose=chosenPosture(p,a)
    if(pose)return pose
    if(dist(p,q)>3.6&&!down(p)&&!p.ground&&!p.ride)return act([{op:'go',to:peer,near:2.4}])
    if(a.lookedAt&&s.time-a.lookedAt<12)return wait(1)
    if(!a.faced){a.faced=true;return act([{op:'look',target:peer}])}
    a.where='You chose to watch '+peer+'.'
    return {need:'look'}
  },
  gallery(s,n,a){
    const piece=s.gallery.find(g=>pictureKey(g)===a.pick)
    if(!piece)return {fail:'That picture is no longer in the gallery'}
    a.title=piece.title;a.show=piece.id
    return visit(s,n,a,[...stand(s.people[n]),{op:'station',target:'gallery',amount:piece.slot%2?2:1}],()=>'You stand in front of the drawing “'+piece.title+'” that '+(piece.by===n?'you made yourself':piece.by+' made')+'.')
  },
  // They point it wherever they like and see what is really there.
  stargaze(s,n,a){
    const p=s.people[n];a.log??=[]
    if(p.held)return act(emptyHand(p,a))
    if(down(p))return act([{op:'stand'}])
    if(!near(p,'telescope',.3)&&!a.turn)return act([{op:'station',target:'telescope'}])
    if(a.aim){const q=a.aim;a.aim=null;a.asked=q.name;return act([{op:'scope',...q}])}
    if(a.asked){const r=s.minds[n].result;a.log.push('- '+a.asked+': '+(r?.result||'nothing'));a.title=a.asked;a.told=(r?.result||'').slice(0,300);a.asked=null;record(s,n,'calm','looked at '+a.title+' through the telescope')}
    if(a.then)return done
    return {need:'sky'}
  },
  cook(s,n,a){
    const p=s.people[n],keep=potKeeper(a),given=a.givenUp?'. '+a.givenUp:'';a.log??=[]
    if(a.served){
      const op=a.ate?'eat':'cook'
      // Back at a meal that something newer stopped: fetch the same dish if need be, then eat it. A refused step counts.
      if(a.mealWaits&&a.mealResult?.ok!==false){
        delete a.mealResult
        const bite=eatMeal(s,n,a)
        if(bite.act)return bite
        a.mealResult={ok:false,tool:op,result:bite.fail}
      }
      const res=a.mealWaits||a.mealResult?.tool===op?a.mealResult:null
      delete a.mealResult
      if(res)a.stepResult=res
      if(res?.ok!==true){
        // A direct order pauses here. On Play it needs a fresh attempt.
        delete a.served;delete a.ate;delete a.givenUp;delete a.meal;delete a.mealWaits
        const waits=keep.pot?.begun?'. The food I had begun to cook waits and goes on when I start cooking again':''
        return {stuck:true,fail:(res?.result||(op==='cook'?'No cooking result':'No eating result'))+given+waits}
      }
      if(a.ate){a.told+='. '+res.result;return done}
      a.told=res.result+given
      record(s,n,'cook','cooked “'+a.title+'”',{ask:a.ask||null})
      if(a.served.then==='eat it'){
        a.ate=true
        // An order may have come between the finished dish and the first bite. Then the dish may lie elsewhere.
        if(!a.meal||[p.held,p.heldLeft].includes(a.meal)&&!p.held!==!p.heldLeft)return act([{op:'eat'}])
        a.mealWaits=true;return wait(.05)
      }
      return done
    }
    if(p.held&&!a.next)return act(emptyHand(p,a))
    if(down(p))return act([{op:'stand'}])
    const another=keep.pot&&otherDish(a,keep.pot)
    if(keep.pot&&!another){
      // Back at the cooking that something newer stopped. Water costs nothing, so no food is taken twice.
      if(p.heldLeft)return {stuck:true,fail:'The left hand is occupied: '+itemName(s,p.heldLeft)+'. Put it down first, then start again.'}
      if(!near(p,'kitchen',.4))return act([{op:'station',target:'kitchen'}])
      const r=a.served=keep.pot.step,put=keep.pot.begun?['water']:r.put
      a.title=a.secret?'a dish':r.dish||'a dish'
      if(!keep.pot.begun)delete keep.pot
      return act([{op:'cook',put,seconds:r.seconds,dish:a.secret?'':r.dish}])
    }
    if(a.next&&another){
      // The engine never gives food back from a pot that was given up. What never went in was never taken.
      const old=a.secret||!keep.pot.step.dish?'dish':keep.pot.step.dish
      a.givenUp=keep.pot.begun?'The '+old+' I had begun before is given up and its food is lost':'The '+old+' I had planned before was not cooked and nothing was taken for it'
      delete keep.pot
    }
    if(a.next){const r=a.next;a.next=null;a.served=r;a.title=a.secret?'a dish':r.dish||'a dish';return act([{op:'cook',put:r.put,seconds:r.seconds,dish:a.secret?'':r.dish}])}
    if(!near(p,'kitchen',.4))return act([{op:'station',target:'kitchen'}])
    if(a.misses>1)return {fail:'Nothing came to mind'}
    return {need:'cook'}
  },
  // A real computer with real programs. The screen is all they get to see.
  computer(s,n,a){
    const p=s.people[n],wanted=deskPC(s,n)
    a.deskPC??=(pcNames.includes(a.pc)?a.pc:pcForStation(a.pick))||[wanted,...pcNames.filter(pc=>pc!==wanted)].find(pc=>freeDesk(s,n,pc))
    if(!a.deskPC)return {fail:'Both computer stations are occupied.'}
    const pc=a.deskPC,target=stationForPC(pc)
    if(!deskSpot(pc,s))return {fail:'No open floor space for '+deskLabel(pc)+'.'}
    a.log??=[]
    return withDesk(s,pc,()=>{
    if(a.next?.do==='workshop'){
      const ops=a.next.workshop?.ops
      if(!ops?.length||ops.length===1&&['refuse','nothing','leave'].includes(ops[0].op)){
        const op=ops?.[0]?.op
        a.next=null
        if(op==='refuse')return {fail:'Declined the workshop edit'}
        return done
      }
    }
    if(a.next?.do==='leave'){
      compute(s,n,a,a.next);a.next=null
      if(a.computerError){
        a.told='Left the computer. Last command failed: '+a.computerError
        if(a.under)return {fail:a.told}
      }
      if(!a.log.length&&!a.told&&!a.linuxSteps){
        a.told='Left the computer without running a command.'
        if(a.under)return {fail:a.told}
      }
    }
    if(a.readControl){
      // The reading of a new machine belongs to the line that tells it was made.
      const now=controlReading(s,a.readControl,a.readFrom),made=a.readBuilt&&a.log.length?a.log.pop()+'\n':''
      const line=(a.readNote?a.readNote+'\n':'')+made+(a.readSaid?'“'+a.readSaid+'”: ':'')+now
      delete a.readControl;delete a.readBuilt;delete a.readNote;delete a.readFrom;delete a.readSaid
      // The next line of the same experiment follows by itself, and all readings arrive together.
      if(a.readMore?.length&&!a.next){a.readNote=line;a.next={do:'run',program:a.readMore.shift(),rest:true};a.typed=true}
      else{a.log.push(line);delete a.readMore}
    }
    if(a.then){
      if(s.screen?.by===n)s.screen.off=s.time
      return seatPC(p)===pc?act([{op:'stand'}]):done
    }
    // Ask before rearranging the maker's hands for more typing.
    if(a.fabricated&&!a.next){a.fabricated=false;return {need:'code'}}
    // Leave the typing hand free while carrying a portable device or printed case.
    if(p.held&&!p.heldLeft&&s.things.some(t=>t.id===p.held&&(isMachine(t)||t.printJob)))return act([{op:'swap'}])
    if(p.held)return act(emptyHand(p,a))
    if(down(p)&&seatPC(p)!==pc)return act([{op:'stand'}])
    const who=!down(p)&&chairUser(s,pc,n)
    if(who)return {fail:(who==='You'?'The host':who)+' occupies the space at '+deskLabel(pc)+'.'}
    if(!down(p)&&deskDistance(p,pc,s)>.12)return act([{op:'station',target}])
    if(['sit','stand','stand up'].includes(a.next?.do)){const op=a.next.do.split(' ')[0];a.next=null;a.upright=op==='stand';return act([op==='sit'?{op,target}:{op}])}
    // Desk work starts on the chair, as it starts with the steps to get there. Whoever prefers to stand says so.
    if(!a.upright&&!a.typed&&!down(p)&&(a.seats||0)<2&&!Object.entries(s.people).some(([who,q])=>who!==n&&!q.away&&dist(q,p)<.5)){
      a.seats=(a.seats||0)+1;return act([{op:'sit',target}])
    }
    if(modelBusy(s,n))return wait(.2)
    if(a.next&&!a.typed){a.typed=true;return act([{op:'type',pc,seconds:startTyping(s,n,a,a.next),standing:!!a.upright}])}
    if(a.next){const r=a.next;a.next=null;a.typed=false;return compute(s,n,a,r)||wait(.4)}
    return {need:'code'}
    })
  },
  wander(s,n,a){
    const go=a.pick==='stage'?{op:'go',to:a.pick}:{op:'station',target:a.pick}
    return visit(s,n,a,[...stand(s.people[n]),go],()=>'You walked over to the '+a.pick+'.')
  },
  snack(s,n,a){
    if(made(s,n,a,'eat'))return done
    if(!targetsByActivity(s,n).snack.includes(a.pick))return {fail:'The selected fruit is no longer available'}
    const h=hold(s,n,a.pick,a)
    return h==='wait'?wait(1):act(h||[{op:'eat'}])
  },
  write(s,n,a){
    if(a.step)return done
    if(!a.text)return {need:'note'}
    a.step=1
    return act([{op:'write',text:a.text}])
  },
  nap(s,n,a){
    return napPolicy(s,n,a)
  }
}
Object.assign(own,openPolicies({act,wait,done,down,stand,emptyHand,doing,others,visit,outside,record}))
// What the screen shows after a command. Errors come back exactly as they are.
export const worldData=(s,n)=>({date:dateText(s),clock:clockStamp(s),hour:Math.round(s.sky.hour*100)/100,weather:s.sky.weather,temperature:airTemperature(s),people:Object.keys(s.people).filter(k=>!s.people[k].away),
  buildings:s.grid.makes.filter(m=>m.name).map(m=>({name:m.name,by:m.by||'',x:m.x,z:m.z,width:m.w,depth:m.d})),blocks:Object.keys(s.grid.cells).length,pantry:{...s.pantry},garden:s.garden.map(b=>b?{plant:b.seed,grown:Math.round(b.grown*100),water:Math.round(b.water*100)}:null),score:{red:s.soccer.red,blue:s.soccer.blue}})
// What was typed at this desk and what came back, in short. Without it every turn looks like the first one.
const brief=(t,n)=>{t=String(t||'').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n-1)+'…':t}
function typedText(r){
  if(r.do==='workshop')return (r.workshop?.ops||[]).map(o=>o.op==='sheet'?'sheet '+o.text:o.op==='control'?'control '+o.thing+'.'+o.part+' '+JSON.stringify(o.value):o.op).join('; ')
  if(r.do==='run')return 'run '+(r.program||'the same program')
  return [r.do,r.name,r.program].filter(Boolean).join(' ')
}
function noteTyped(a,r){
  const did=a.did??=[],prior=did.at(-1),text=brief(typedText(r),110)
  if(prior)prior.told=brief(a.log.at(-1),110)
  const old=did.findIndex(d=>d.text===text),n=old<0?0:did.splice(old,1)[0].n
  did.push({text,n:n+1});a.did=did.slice(-8)
}
export const typedSoFar=(a,last=false)=>(a.did||[]).map((d,k,all)=>d.text+(d.n>1?' ('+d.n+' times)':'')+((last||k<all.length-1)&&d.told?' → '+d.told:''))
// Steps on their own Linux computer. They stay outside the save, like everything typed there.
export function noteSteps(store,a,rows){
  const did=store.get(a)||[]
  for(const {text,told} of rows){
    const old=did.findIndex(d=>d.text===text),n=old<0?0:did.splice(old,1)[0].n
    did.push({text,told,n:n+1})
  }
  store.set(a,did.slice(-8))
}
const spotOf=(s,id)=>{const b=s.items?.[id];return b&&Object.values(s.people).every(p=>p.held!==id&&p.heldLeft!==id)?{x:b.x,z:b.z}:undefined}
function compute(s,n,a,r){
  if(r.do!=='leave'&&!r.rest)noteTyped(a,r)
  const files=s.files??={},say=(head,body='')=>{a.log.push((head+(body?'\n'+body:'')).slice(0,2600));a.log=a.log.slice(-5);recordScreen(s,a,n,head,body,r.do==='run')}
  if(r.do==='leave'){a.then='finished';a.title=a.built||(a.secret?'':a.name)||a.title;return}
  a.computerError=''
  if(r.do?.startsWith('model ')){modelTurn(s,n,a,r);return}
  const input=makerInput(s,n,r)
  if(input?.message){if(input.error)a.computerError=input.message;a.log.push((a.readNote?a.readNote+'\n':'')+input.message);delete a.readNote;delete a.readMore;return}
  if(input?.action||input?.actions){
    const op=input.action||input.actions.at(-1),steps=input.actions||[op]
    const ops=input.walk&&down(s.people[n])?[{op:'stand'},...steps]:steps
    a.job=op.op==='control'?{text:'control '+op.thing+'.'+op.part,ops,control:op.thing,note:input.note,from:spotOf(s,op.thing)}:{text:op.op,ops,control:input.reads,down:!!input.reads}
    if(input.more)a.readMore=input.more
    if(input.said||r.rest)a.job.said=input.said||r.program
    return act(ops)
  }
  if(input?.request)r=input.request
  else if(r.program&&r.do!=='workshop'&&r.do!=='edit lines'&&isSheet(r.program))r=sheetRequest(s,n,r.program,r.do)
  // With the workshop open, a line number means the refused sheet on the screen.
  if(r.do==='edit lines'&&(s.desk?.app==='workshop'||a.lastApp==='workshop')){
    const next=editRefused(s,n,r.name,r.program)
    if(next?.error){a.computerError=next.error;return say(next.error)}
    if(next)r=next
  }
  if(r.do==='open app'&&['code','games'].includes(r.name)&&/^(?:help|tools?|docs?|ops|actions?|commands?|api|\?)$/i.test(r.program?.trim()))r={...r,program:''}
  if(deskAction(s,n,a,r,say))return
  const failed=(message,body)=>{a.computerError=message;say(message,body)}
  if(r.do==='workshop'){
    const result=workApply(s,n,r.workshop)
    const msg=(result.ok?'':'Workshop error: ')+result.text
    if(!result.ok)a.computerError=msg
    a.told=msg
    if(result.job){
      if(result.job.op==='assemble'){
        const ops=[...stand(s.people[n]),{op:'station',target:'chest'},result.job]
        a.job={text:'assemble indicator',workshop:true,ops}
        return act(ops)
      }
      const job=a.secret?{...result.job,thing:{...result.job.thing,name:'Something new',what:''}}:result.job,ops=['hand','table'].includes(job.thing.size)?[{op:'station',target:'fabricator'},job]:[job]
      a.job={text:'build '+job.thing.name,workshop:true,ops}
      // What the check noticed belongs to the finished machine too, not only to a refusal.
      const notes=result.text.split('\n').filter(t=>t.trim()&&!/^(?:Checked|Saved|Requested) |\(optional\)/.test(t))
      if(notes.length)a.log=[...(a.log||[]),'Noted while building '+job.thing.name+': '+notes.join(' ').slice(0,900)].slice(-5)
      return act(ops)
    }
    // A refused sheet leaves the workshop open. Its guide is needed right now.
    if(!result.ok&&!s.screen?.work){openApp(s,n,'workshop');s.desk.summary=msg.slice(0,1100)}
    if(!result.ok||s.screen?.work){a.log=[...a.log,msg].slice(-5);return}
    return say(msg,result.faults?.length?JSON.stringify(result.faults):'')
  }
  if(r.do==='open a file'){
    const id=Object.keys(files).find(k=>k.toLowerCase()===String(r.name||'').toLowerCase())
    if(!id)return failed('No file with that name.')
    a.program=files[id].text;a.name=id;return say('Opened “'+id+'”.')
  }
  if(!['run','put it on the chip','build it'].includes(r.do))return failed('Unknown computer command. Nothing ran.')
  if(r.name)a.name=r.name
  if(r.program?.trim())a.program=r.program
  if(!a.program?.trim())return failed('There is no program yet.')
  if(r.do==='put it on the chip'){
    const part=surroundings(s,n).parts.find(o=>o.name===r.chip)||chipsOf(s).find(o=>o.name===r.chip)
    if(!part)return failed('There is no such chip.')
    const q=chipProgram(s,part.at.join(','),a.name||'Program',a.program,n)
    a.told=q.text
    return q.ok?say(q.text):failed(q.text)
  }
  const res=runComputer(s,n,a.program,{title:a.name,data:worldData(s,n)}),picture=describe(res.design)
  for(const id of res.wrote||[])files[id].at=Math.round(s.time)
  const show=(res.out?res.out+'\n':'')+(res.error?'ERROR '+res.error+'\n':'')+picture
  if(r.do==='build it'){
    if(res.error)return failed('Nothing was built, the program has an error.',show)
    if(!res.design.cells.size&&!res.design.forms.length)return failed('Nothing was built. The program places no blocks and no shapes.',show)
    if(a.sentOut===a.program)return say('Exactly this design is already with the flying printer. It does not need to be sent twice.')
    if((s.prints||[]).length>3)return failed('The printer still has '+s.prints.length+' jobs. Try again later.',show)
    const size=settleDesign(res.design),from=s.flag||s.people[n],g=freeGround(s,from,Math.max(8,size.w+3),Math.max(8,size.d+3),true)
    if(!g)return failed('There is no free ground outside for something that is '+size.w+' by '+size.d+' blocks.',show)
    const name=a.name||a.idea||'Design',site={id:(s.grid.makeId=(s.grid.makeId||0)+1),name:a.secret?'Something new':name.slice(0,40),by:n,at:Math.round(s.time),...g,open:true,printed:true,log:[],turn:0,idea:a.secret?'':a.idea||'',ask:a.ask||null}
    s.grid.makes.push(site);s.heavy++
    const job=startPrint(s,{name:site.name,by:n,site,ask:a.ask,...settleDesign(res.design,site)})
    a.sentOut=a.program;a.built=site.name;a.told='The flying printer is building “'+site.name+'” outside now, '+job.total+' pieces';record(s,n,'site','sent “'+site.name+'” to the flying printer',{ask:a.ask||null})
    return say('The flying printer starts to build “'+site.name+'” outside, '+job.total+' pieces.',show)
  }
  if(res.error)return failed('It stopped with an error.',show)
  // A program made of print("words") alone is a remark. Whoever takes it for a check goes on without one.
  const own=a.program.split('\n').map(t=>t.trim()).filter(t=>t&&!t.startsWith('#')),remark=own.length>0&&own.every(t=>/^print\(\s*(?:"[^"]*"|'[^']*')?\s*\)\s*;?$/.test(t))
  say('It ran.'+(remark?' It only printed your own words. Nothing was measured, moved or built by it.':''),show)
}
export const chipsOf=s=>{const out=[];for(const [k,c] of Object.entries(s.grid.cells))if(c[0]==='chip')out.push({name:'chip '+(out.length+1),at:k.split(',').map(Number)});return out.slice(0,20)}
// Only explicitly selected activities may share these mechanical substeps
// with the demo. A new demo policy can never become a resident default.
for(const kind of ['game','highfive','stretch','lights','emote'])own[kind]=policies[kind]
const needsTarget=new Set(['lights','emote','watch','wander','outside','gallery','snack'])
function selected(s,n,a){
  if(a.then==='give up'||a.then==='stop')return {fail:'Left unfinished'}
  const run=own[a.kind]
  if(!run)return {fail:'Unknown activity: '+a.kind}
  if(needsTarget.has(a.kind)&&!a.targetChecked){
    if(a.then==='finished')return done
    const choices=targetsByActivity(s,n)[a.kind]
    if(!choices.length)return {fail:'No available target for '+a.kind}
    if(!a.pick){
      a.where='Available choices for '+a.kind+'.'
      a.options=choices.map(pick=>({label:pick,pick}));a.open=true
      return {need:'step'}
    }
    if(!choices.includes(a.pick))return {fail:'That target is no longer available'}
    a.targetChecked=true
  }
  // Pen, eraser and spray can belong to the boards. Going on to other work includes putting them back,
  // like standing up before walking.
  const p=s.people[n],kit=['pen','eraser','spray'].includes(kindOf(p.held||''))
  if(kit&&!a.job&&(a.kind==='site'||a.kind==='invent'))return act(emptyHand(p,a))
  const result=run(s,n,a)
  // A free hand may be required to use a tool. Its previous contents are
  // never a license to discard or move another possession.
  if(!kit&&a.kind!=='task'&&!a.job?.down&&result.act?.some(o=>o.op==='drop'||o.op==='place')&&p.held!==a.tool){
    const held=itemName(s,p.held)
    delete a.drawPhase
    return {stuck:true,fail:'The right hand is occupied: '+held+'. Put it down first (choose put down '+held+', or the step drop), then start again.'}
  }
  if(result.need){
    const turns=a.kind==='site'?s.grid.makes.find(m=>m.id===a.make)?.turn:
      a.kind==='build'&&s.plot?.at===a.on?s.plot?.turn:a.kind==='talk'&&a.guest?doing(s,a.with)?.turn:a.turn
    const limit=a.kind==='talk'?60:a.kind==='site'?(a.must?26:18):a.must?30:limits[a.kind]
    if(limit&&turns-(a.windowStart||0)>=limit){
      a.windowStart=turns
      return {pause:'Reached the '+limit+'-turn limit for this session. The work is unfinished.'}
    }
  }
  return result
}

// In free time nothing repeats a failed step for them: the true result goes back to the resident, who
// decides. Only somebody in the way is worth a second and third try. Work the host asked for keeps its tries.
const passingTries=2
const stepKey=o=>o.op+'|'+(o.target??o.to??'')
const sameReason=(a,b)=>String(a).replace(/[\d.]+/g,'#')===String(b).replace(/[\d.]+/g,'#')
export function freeWork(s,n,a){
  let r=a;while(r?.under)r=r.under
  return !!a?.mine&&!r.must&&!r.host&&!s.minds[n].tasks.find(q=>q.id===r.row)?.must
}
const passing=(s,n,why)=>/^(?:interrupted|stopped)\b/i.test(why)||
  /\b(?:blocked by|in the way|occupies|stands? (?:where|in|on)|step aside)\b/i.test(why)&&Object.keys(s.people).some(k=>k!==n&&new RegExp('\\b'+k.replace(/[^\p{L}\p{N}]/gu,'.')+'(?![\\p{L}\\p{N}])','u').test(why))
function noteFailure(s,n,a){
  const m=s.minds[n],why=m.result.result,ops=a.tried||[],i=(m.results||0)-a.sent-1,key=ops[i]??stepKey(m.result)
  const old=a.failed,count=old?.key===key&&sameReason(old.why,why)?old.count+1:1
  a.failed={key,why,before:ops.slice(0,Math.max(0,i)),count,passing:passing(s,n,why)}
  return !!s.people[m.result.blocker]||count>(a.failed.passing?passingTries:1)
}
// The same step again, with nothing new before it.
function repeats(a,ops){
  const f=a.failed,keys=ops.map(stepKey),i=keys.indexOf(f?.key)
  return i>=0&&!f.passing&&keys.slice(0,i).every(k=>f.before.includes(k))
}

// Read a finished batch without dispatching the next step. A host order
// may interrupt after the body finished but before the next life tick.
function readback(s,n){
  const m=s.minds[n],a=m.doing
  if(a.sent!==undefined&&(m.results||0)>a.sent){
    // A failed step changes the plan. Several failures end the activity.
    if(a.kind==='computer'&&a.job?.workshop){
      a.told=m.result?.result||'No fabrication result'
      a.fabricated=!!m.result?.ok
      settleJob(a,m.result,s);a.sent=undefined
      if(!a.fabricated)return {fail:a.told}
      // What it does the moment it stands there is measured, like after a moved lever.
      const made=s.things.find(t=>t.id===/\((t\d+)\)/.exec(a.told)?.[1]&&isMachine(t))
      if(made){a.readControl=made.id;a.readBuilt=true}
      return wait(made?.9:.05)
    }
    if(a.kind==='computer'&&a.job?.control&&m.result?.ok){
      a.readControl=a.job.control;if(a.job.note)a.readNote=(a.readNote?a.readNote+'\n':'')+a.job.note;a.readSaid=a.job.said;if(a.job.from)a.readFrom=a.job.from;settleJob(a,m.result,s);a.sent=undefined
      return wait(.9) // a motor needs about half a second to reach its speed
    }
    if(a.job){if(a.readNote){a.log.push(a.readNote);delete a.readNote;delete a.readMore}settleJob(a,m.result,s);a.sent=undefined;return {wait:m.result?.ok?.05:.4}}
    const step=m.result&&{ok:m.result.ok,tool:m.result.op,result:m.result.result}
    // A pause can run readback before the cook resumes. Report the result once, when consumed.
    if(a.kind==='cook'&&a.served){
      if(step?.ok&&step.tool==='cook')a.meal=s.things.findLast(t=>t.food&&t.by===n)?.id
      a.mealResult=step;a.sent=undefined;return
    }
    if(step&&(a.row||a.under))a.stepResult=step
    if(a.kind==='dance'&&a.mine&&a.then&&m.result?.ok===false)return {fail:m.result.result}
    if(m.result&&!m.result.ok){
      a.fails++;a.why=m.result.result
      if(a.kind==='computer'&&m.result.op==='type')a.typed=false
      if(freeWork(s,n,a)&&noteFailure(s,n,a)){a.sent=undefined;return {fail:a.why}}
    }
    else if(a.fails)a.fails-=.5
    a.sent=undefined
    if(a.fails>5)return {fail:a.why}
    if(m.result&&!m.result.ok)return {wait:.8}
  }
}

export function pauseProgress(s,n,a){
  if(!a)return
  delete a.penWaits
  const m=s.minds[n],p=s.people[n]
  if(a===m.doing&&!m.aside&&a.sent!==undefined){
    const left=p.queue.length+(p.action?1:0)
    if(!left){
      const result=readback(s,n)
      if(result?.fail)a.failure=result.fail
    }else{
      // Keep in-flight operations. Only consume a confirmed prefix when
      // the original plan and the body queue agree on the whole batch.
      const ops=a.job?.ops,count=(m.results||0)-a.sent
      if(count>0&&ops?.length===count+left){
        const receipts=m.practice.slice(-count)
        if(receipts.length===count&&receipts.every((r,i)=>r.ok&&r.op===ops[i].op))
          a.job.ops=ops.slice(count)
      }
      setPotAside(s,n,a)
    }
  }
  // The skill totals belong to the resident. Freeze each activity's own
  // contribution and rebase on first use after a pause. For old paused
  // saves, only had_* is known to have been observed by this activity.
  for(let b=a;b;b=b.under)for(const key of Object.keys(b)){
    if(!key.startsWith('from_'))continue
    if(a===m.doing)made(s,n,b,key.slice(5))
    delete b[key]
  }
}

export function next(s,n){
  const m=s.minds[n],a=m.doing
  const resultSoFar=readback(s,n)
  if(resultSoFar)return resultSoFar
  if(a.with&&doing(s,a.with)?.with!==n&&!(a.guest&&roomFor(s,n)))return {fail:'The other one left'}
  if(!a.mine&&s.time-a.at>(a.kind==='build'?900:420))return {fail:'It took too long'}
  if(!a.mine&&!Object.hasOwn(policies,a.kind))return {fail:'This activity needs a language model.'}
  const result=a.mine?selected(s,n,a):policies[a.kind](s,n,a)
  if(result.need)delete a.failed
  if(result.act?.length){
    if(freeWork(s,n,a)){
      if(repeats(a,result.act))return {fail:a.failed.why}
      a.tried=result.act.map(stepKey)
    }
    a.sent=m.results||0
  }
  return result
}
