import {isBenchPiece,isBenchTool} from './world/bench.js'
import {connections,frame as consoleFrame,plug as fitsSocket} from './world/console-link.js'
import {consoleLink} from './world/console-world.js'
import {planConsoleApproach} from './world/console-approach.js'
import {residentConsoleEvent} from './world/console-resident.js'
import {homeTrip} from './nav.js'
import {isMachine,handled} from './circuits.js'
// From a decision to a moving body, and back to plain facts. A mind names small steps
// ("circle the table three times"). This file turns each one into engine work, writes down
// what was measured, and describes the surroundings for the next decision.
import {land,worldLandmarks,landmarks,pitch,boardSpots,stations,trees,campfire,pond,makers,lots,liesOn,treeHidden,onArena} from './places.js'
import {zone} from './nav.js'
import {blockLabel} from './blockkit.js'
import {siteKey,mapLetter,B,cell,index,spot,kinds,palette,buildings,powered,dirs,dirNames,middle,reserved,isSolid} from './grid.js'
import {cutOff} from './power.js'
import {arenaInfo} from './arena.js'
import {placeOf,byId,whereIs,posture,handsText} from './open.js'
import {solidAt} from './grid.js'
import {survey,placements,missingText,programView} from './siteSurvey.js'
import {formsIn,frameOf} from './forms.js'
import {availableControls,controlOf,gear} from './workshop.js'
import {spec} from './vehicle.js'
import {senses,heldReading,feelIt,sightLine,eyePoint} from './senses.js'
import {partFact} from './machineFacts.js'
import {seenArms,seenText,selfText,faceMemory,expressionStep} from './express.js'
import {outfits} from './cast.js'
import {wardrobeView,wardrobeAction,outfitRefusal} from './garmentState.js'
import {hairHelp} from './hair-choice.js'
import {hairJob} from './hair-mirror.js'
import {clockStamp,dateText,season,skyText,moment} from './clock.js'
import {bagText,storeAt,contents} from './store.js'
import {chairUser,deskLabel,deskSolid,eggDesk,pcForStation,seatPC} from './deskstations.js'
import {scheduleStep,stillScheduled,timedStep} from './together.js'
import {animalFacts,animalNames,animalsElsewhere,animalsNear,findAnimal} from './animals.js'
import {armsText,armUse} from './heldarms.js'
import {bodyNow,restNow} from './bodynow.js'
import {isFountain,fountainProblem,fountainActions} from './fountain.js'
import {contactPeers,carryMate,carryActive,borne} from './resident-contact.js'
import {atPrinter,printerStatus} from './printer.js'
import {msg} from './lang.js'
import {receipt} from './taskcontext.js'

const PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const kindOf=id=>/^t\d+$/.test(id)?'thing':String(id).replace(/\d+$/,'')
const slots=['held','heldLeft','belt','pocket']
const carrier=(s,id)=>Object.keys(s.people).find(n=>slots.some(k=>s.people[n][k]===id))||null
const edible=(s,id)=>!!id&&(['apple','orange'].includes(id)||!!byId(s,id)?.food)

// ---------- The body ----------
// Shoulder forwards, shoulder sideways, elbow. Everything else is a mix of these.
const arms={rest:[5,8,10],forward:[88,0,4],side:[8,88,5],up:[168,8,4],bent:[20,10,92],'on hip':[-22,48,95],'to face':[72,8,100],'to head':[112,28,68],'behind back':[-42,14,12],'point ahead':[88,2,2],wave:[96,62,58]}
const fingers={open:{},fist:{Hand:90,Thumb:80,Index:90,Middle:90,Ring:90,Pinky:90},'thumb up':{Index:90,Middle:90,Ring:90,Pinky:90},peace:{Thumb:75,Ring:90,Pinky:90},point:{Thumb:62,Middle:90,Ring:90,Pinky:90}}
const heads={straight:[0,0],down:[0,-28],up:[0,26],left:[-46,0],right:[46,0],nod:[0,-22],shake:[34,0]}
const leans={none:[0,0],forward:[-32,0],back:[16,0],'twist left':[0,-34],'twist right':[0,34]}
const legs=new Set(['stand','crouch','jump','lift left','lift right','step forward','step back','step left','step right'])
export function pose(p){
  if(p.both_arms!=null)p={...p,right_arm:p.right_arm??p.both_arms,left_arm:p.left_arm??p.both_arms}
  const j={},named={};let keep=[]
  for(const side of ['right','left']){
    const field=side+'_arm',provided=p[field]!=null,name=arms[p[field]]?p[field]:'rest'
    if(provided)named[side]=name;else keep.push(side,side+'Hand')
    if(!provided)continue
    const [lift,out,elbow]=arms[name]
    Object.assign(j,{[side+'Shoulder']:lift,[side+'ShoulderOut']:out,[side+'Elbow']:elbow})
    const hand=name==='point ahead'?'point':name==='wave'||name==='rest'?'open':p.fingers
    if(hand==null){keep.push(side+'Hand');continue}
    for(const [k,v] of Object.entries(fingers[hand]||{}))j[side+k]=v
  }
  if(p.fingers!=null&&!named.right&&!named.left){for(const side of ['right','left'])for(const [k,v] of Object.entries(fingers[p.fingers]||{}))j[side+k]=v;keep=keep.filter(x=>!x.endsWith('Hand'))}
  if(p.head==null)keep.push('head');else{const head=heads[p.head]||heads.straight;Object.assign(j,{headYaw:head[0],headPitch:head[1]})}
  if(p.lean==null)keep.push('lean');else{const lean=leans[p.lean]||leans.none;Object.assign(j,{torsoPitch:lean[0],torsoYaw:lean[1]})}
  const time=clamp((p.tenths||6)/10,.15,3),legs=p.legs
  const body={joints:j,time,...(legs==null?{}:{crouch:legs==='crouch'?.42:0}),jump:legs==='jump',named,keep}
  if(legs==null)keep.push('legs')
  if(legs==='lift left')Object.assign(j,{leftHip:68,leftKnee:76})
  if(legs==='lift right')Object.assign(j,{rightHip:68,rightKnee:76})
  const step={'step forward':['step',.45],'step back':['step',-.45],'step left':['side',-.45],'step right':['side',.45]}[legs]
  if(step)body[step[0]]=step[1]
  // A nod, a shake and a wave are movements, so they need more than one pose.
  const again=(n,change)=>Array.from({length:n},(_,i)=>({...body,jump:body.jump&&!i,...(body.step?{step:body.step/n}:{}),...(body.side?{side:body.side/n}:{}),time:time/n<.16?.16:time/n,joints:{...j,...change(i)}}))
  const waving=['right','left'].filter(side=>p[side+'_arm']==='wave')
  if(waving.length)return again(4,i=>Object.assign({},...waving.map(side=>({[side+'Elbow']:i%2?22:78,[side+'ShoulderOut']:i%2?70:52}))))
  if(p.head==='nod')return again(4,i=>({headPitch:i%2?6:-24}))
  if(p.head==='shake')return again(4,i=>({headYaw:i%2?-34:34}))
  return [body]
}
export const movement=poses=>poses.flatMap(pose).slice(0,24)

// ---------- What is around ----------
const side=(p,q)=>{
  const a=wrap(Math.atan2(q.x-p.x,p.z-q.z)-p.yaw)/PI*180
  return Math.abs(a)<28?'ahead':Math.abs(a)>150?'behind you':(Math.abs(a)>100?'behind you to the ':Math.abs(a)<62?'ahead to the ':'to the ')+(a>0?'right':'left')
}
const metres=d=>d<1?'right next to you':(d<10?d.toFixed(1):Math.round(d))+' m away'
export const indoors={table:[3.45,1.05],bench:[-3,-1.5],'big board':[0,-4.1],piano:[-5.45,.9],garden:[4.3,3.4],'game table':[.9,3.1],lamp:[-5.05,-2.75],telescope:[5.6,-.75],computer:[-5.92,-1.15],'nia computer':[-4,1],machine:[5.95,1.25],kitchen:[3.2,5.2],chest:[-3.4,5.3],hoop:[4.95,-3.05],gallery:[-4.3,-5.4],rug:[-3.1,3.1]}
const official={'game table':'game',machine:'fabricator',oven:'kitchen',stove:'kitchen',pc:'computer'}
export const thingName=(s,t)=>s.things.filter(o=>o.name===t.name).length>1?t.name+' '+t.id:t.name
// Machines with instructions in knowledge.sql. What one shows is read only by somebody who stands at it.
const stationsOf=(s,p)=>{
  if(s.practiceRoom||p.ride)return {}
  const near=atPrinter(p)
  return {stations:[{id:'printer',near,...(near?{state:printerStatus(s)}:{})}]}
}
const partNames=new Set(['lever','button','door','note','dial','counter','toggle','chip','chest','sign'])
export function nearParts(s,p,far=16,limit=12){
  const out=[]
  for(const [key,c] of Object.entries(s.grid.cells)){
    if(!partNames.has(c[0]))continue
    const [x,y,z]=key.split(',').map(Number),q=middle(x,y,z),d=dist(p,q)
    if(d<far&&!(c[0]==='door'&&cell(s,x,y-1,z)?.[0]==='door'))out.push({kind:c[0],at:[x,y,z],d,q,on:!!c[2],n:c[0]==='counter'?c[5]||0:c[3]||0})
  }
  out.sort((a,b)=>a.d-b.d);const count={}
  for(const o of out)o.name=o.kind+' '+(count[o.kind]=(count[o.kind]||0)+1)
  return out.slice(0,limit)
}
// Really in view: not behind the back, and nothing solid in between.
export function inView(s,p,q){
  if(!q||p.asleep||p.face?.lids>=.98)return false
  const d=dist(p,q),j=p.joints||{},head=p.face?.head
  const yaw=p.yaw+((j.torsoYaw||0)+(j.headYaw||0)+(j.eyeYaw||0)+(head?.turn||0))*PI/180
  const a=wrap(Math.atan2(q.x-p.x,p.z-q.z)-yaw);if(d>.25&&Math.abs(a)>PI*.53)return false
  if((zone(p)==='in')!==(zone(q)==='in')&&Math.abs(q.x)>1.6)return false
  const y=p.y+1.60-(p.crouch||0),end=q.y??.8,steps=Math.min(200,Math.ceil(d/.2))
  for(let i=1;i<steps;i++){
    const f=i/steps,x=p.x+(q.x-p.x)*f,z=p.z+(q.z-p.z)*f,h=y+(end-y)*f
    if(Math.floor(x/B)===Math.floor(q.x/B)&&Math.floor(h/B)===Math.floor(end/B)&&Math.floor(z/B)===Math.floor(q.z/B))continue
    if(solidAt(s,x,h,z))return false
  }
  return true
}

// Stable world IDs survive sorting, repeated names and a moving observer. Only the
// chosen entry's facts cross the mind boundary. Never expose another mind's task text.
export function candidates(s,n){
  const p=s.people[n],out=[]
  if(!p)return out
  const lens=sightLine(s,n)
  if(!lens.open)return out
  const add=(id,name,q,extra,on)=>{
    if(!q)return
    const at={x:q.x,y:q.y??.85,z:q.z}
    if(!lens.sees(at,id.startsWith('person:')?name:null,id.startsWith('thing:part:')))return
    const d=dist(p,q)
    out.push({id,label:name,d,atPoint:at,facts:[name+' is '+metres(d)+', '+side(p,q),...extra(d)].filter(Boolean),...(on?{on}:{})})
  }
  for(const [who,b] of Object.entries(s.people)){
    if(who===n||b.away)continue
    const rest=restNow(b)
    add('person:'+who,who,eyePoint(s,who),d=>[
      rest.kind==='lying'?rest.text[0].toUpperCase()+rest.text.slice(1):b.seated?'Seated':b.ground?'Sitting on the ground':b.ride?'Riding':b.air?'In the air':'',
      d<10&&[b.held,b.heldLeft].filter(Boolean).map(id=>'Holding '+label(s,id)).join(', '),
      who==='You'?'':seenText(s,n,who)])
  }
  for(const [id,b] of Object.entries(s.items)){
    if(b.hidden||carrier(s,id))continue
    const t=kindOf(id)==='thing'&&byId(s,id)
    if(t?.big)continue
    add('thing:'+id,t?thingName(s,t):label(s,id),b,()=>[
      liesOn(b,s)?'On '+liesOn(b,s):'',t&&text(t.what,120),t?.on?'Switched on':''],liesOn(b,s)?'On '+liesOn(b,s):b.y>.35?'Elsewhere':zone(b)==='in'?'On the floor':'On the ground')
  }
  for(const t of s.things)if(t.big)add('thing:'+t.id,thingName(s,t),t,()=>[text(t.what,120),t.rider&&'Rider: '+t.rider,t.on?'Switched on':isFountain(t)?'Switched off':''])
  for(const [name,[x,z]] of Object.entries(indoors)){
    const pc=pcForStation(name),desk=pc&&deskSolid(pc,s)
    if(pc&&!desk)continue
    add('thing:place:'+name,name,{x:desk?.x??x,z:desk?.z??z,y:name==='big board'?1.65:pc?1.15:undefined},()=>pc?[s.pcs?.[pc]?.input==='linux'?'Arch Linux display':'Egg tools display']:[])
  }
  if(!s.practiceRoom)add('thing:place:clock','clock',{x:0,y:3.72,z:6.55},()=>[])
  for(const [name,q] of Object.entries(worldLandmarks(s)))add('thing:place:'+name,name,q,()=>[q.about])
  if(s.flag)add('thing:flag','flag',s.flag,()=>['The host’s flag'])
  for(const b of boardSpots)if(b.id!=='wall')add('thing:board:'+b.id,b.id+' board',b,()=>[])
  for(const m of s.grid.makes)if(m.name)add('thing:site:'+m.id,m.name,{x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},()=>[m.by&&'Built by '+m.by])
  for(const o of nearParts(s,p,16,Infinity)){
    const key=o.at.join(',')
    add('thing:part:'+key,o.name,o.q,d=>{
      if(o.kind==='sign')return d<=4?[text(s.grid.notes?.[key],120)||'Blank sign']:['Too far to read']
      if(o.kind==='chest')return ['Closed contents require examination']
      if(o.kind==='chip')return [s.grid.code?.[key]?.error?'The chip reports an error':'']
      return [o.kind==='dial'||o.kind==='counter'?'Reading '+o.n:o.on?'On':'Off']
    })
  }
  return out.sort((a,b)=>a.d-b.d).map(({d,...row})=>row)
}
export function doingText(s,n){
  const p=s.people[n],a=s.minds[n]?.doing
  if(p.asleep)return 'asleep'
  const ride=p.ride&&byId(s,p.ride);if(ride&&!a)return 'sitting on '+ride.name
  if(!a)return p.seated?'sitting':'doing nothing special'
  const names={draw:'drawing',build:'building on the rug',site:'building outside',invent:'making a gadget',football:'playing football',task:'',music:'at the piano',computer:'at the computer',cook:'cooking',stargaze:'at the telescope',dance:'dancing',hoops:'throwing at the hoop',game:'playing tic-tac-toe',garden:'gardening',talk:'talking',rest:'doing nothing',nap:'sleeping',outside:'out for a walk',watch:'watching'}
  const idea=a.secret?'':a.title||a.idea||'',label=names[a.kind]??a.kind
  return a.kind==='task'?(idea?'busy: '+idea:'busy'):label+(idea?' “'+text(idea,60)+'”':'')
}
// The names a decision may use, and the lines that describe them.
const toolName=(s,id)=>{const t=byId(s,id);return t?thingName(s,t):id}
const toolNames=(s,id,b)=>{const name=toolName(s,id);return b.benchKind==='driver'?[name,'reverse '+name]:[name]}
// What of the bench is here, for the guide of that subject. A turn without bench pieces has no such field.
function benchFacts(s,here){
  const out={tools:[],seated:[],blocks:[]}
  for(const [id,b] of Object.entries(s.items)){
    if(!isBenchPiece(b)||b.hidden||!here(id,b))continue
    const name=toolName(s,id)
    if(b.benchKind==='wood')out.blocks.push({name,clamped:b.fixed>s.time})
    else{
      const row=s.fasteners&&Object.hasOwn(s.fasteners,id)?s.fasteners[id]:null
      ;(row?out.seated:out.tools).push({name,kind:b.benchKind,...(row?.depthM>=row?.lengthM?{full:true}:{})})
    }
  }
  return out.tools.length||out.seated.length||out.blocks.length?{bench:out}:{}
}
const sockets={supply:['1','2'],console:['power','pad','video'],tv:['power','video'],controller:['out']}
// The installed game console a few steps away, with its live ids. A turn without a ready one has no such field.
function consoleFacts(s,n,seen){
  const links=s.worldSim?.version===1&&s.worldSim.consoleLinks,p=s.people[n]
  if(!links||typeof links!=='object'||s.practiceRoom||p.ride)return {}
  let best
  for(const rig of Object.keys(links)){
    const link=consoleLink(s,rig)
    if(link?.ready!==true)continue
    const ids=Object.values(link.devices),spots=ids.filter(id=>s.items[id]&&!s.items[id].hidden&&zone(s.items[id])===zone(p))
    const mine=ids.some(id=>p.held===id||p.heldLeft===id),far=Math.min(...spots.map(id=>dist(p,s.items[id])))
    if(!(far<8)||!(mine||far<1.5||spots.some(id=>seen(s.items[id]))))continue
    const rank=mine?-1:far
    if(!best||rank<best.rank)best={rank,rig,link}
  }
  if(!best)return {}
  const {rig,link}=best,{kit}=link,at=role=>({role,id:link.devices[role],name:toolName(s,link.devices[role])})
  const fits=(id,end)=>Object.entries(sockets).flatMap(([role,ports])=>ports.filter(port=>
    fitsSocket({...link,kit:{...kit,cables:structuredClone(kit.cables)}},id,end,link.devices[role],port)).map(port=>({deviceId:link.devices[role],port})))
  return {console:{rig,input:link.tvInput,
    ...(seen(s.items[link.devices.tv]||null)?{picture:consoleFrame(link,link.devices.tv).mode}:{}),
    devices:['supply','console','tv','controller'].map(role=>({...at(role),...(role==='controller'?{}:{on:kit[role]===true})})),
    leads:['powerLead1','powerLead2','controllerCable','videoCable'].map(role=>{
      const lead=at(role),ends=connections(link,lead.id),open=ends.indexOf(null),who=carrier(s,lead.id)
      return {...lead,ends,fits:open<0?[]:fits(lead.id,open),
        ...(who===n?{hand:p.held===lead.id?'right':'left'}:who?{by:who}:!s.items[lead.id]||s.items[lead.id].hidden?{gone:true}:{})}
    }),
    pressed:(link.contacts||[]).filter(c=>c.who===n).map(c=>c.key)}}
}
// One contact with the installed console: the hand is the one that holds the lead, pressed the button, or is free.
function consoleStep(s,n,step){
  const p=s.people[n],{rig,op,deviceId,cableId,end,port,on,input,key,down}=step,about='console '+text(op,12)
  const no=result=>({text:about,ops:[],result,bad:true})
  const link=typeof rig==='string'?consoleLink(s,rig):null
  if(!link)return no('There is no such game console here')
  if(link.ready!==true)return no('The game console is not ready. Every device and connected lead has to be in place')
  if(p.ride)return no('Get off first')
  const release=op==='button'&&down===false,lead=op==='plug'||op==='unplug'
  if(!release&&(p.seated||p.sitProgress||p.ground))return no('Stand up first')
  let hand
  if(release)hand=link.contacts?.find(c=>c.who===n&&c.key===key)?.side
  else if(lead)hand=p.held===cableId?'right':p.heldLeft===cableId?'left':''
  else hand=!p.held?'right':!p.heldLeft?'left':''
  if(release&&!hand)return no('You are not pressing that button')
  if(lead&&!hand)return no(Object.values(link.devices).includes(cableId)?'Take '+toolName(s,cableId)+' first':'That lead does not belong to this game console')
  if(!hand)return no('Free a hand first')
  const event=residentConsoleEvent(s,n,rig,{op,deviceId,cableId,end,port,on,input,key,down,hand})
  if(!event)return no(op==='plug'?'That lead end does not go in there, or the end or the socket is in use':
    op==='unplug'?'That lead end is not in that socket':'This game console has no such control')
  const ops=planConsoleApproach(s,n,rig,event)
  return ops?{text:about,ops}:no('There is no free place to stand in front of it')
}
export function surroundings(s,n){
  const p=s.people[n],place=zone(p),near=[],names={people:[],places:[],small:[],rides:[],usable:[],animals:[]},parts=nearParts(s,p)
  const behind=[]
  const add=(label,q,more='')=>(inView(s,p,q)?near:behind).push([dist(p,q),label+': '+metres(dist(p,q))+', '+side(p,q)+more])
  const holding=id=>[p.held,p.heldLeft].includes(id)
  const items={}
  for(const [id,b] of Object.entries(s.items)){
    const kind=kindOf(id),who=carrier(s,id)
    if(!b.hidden&&isBenchTool(b)&&!(s.fasteners&&Object.hasOwn(s.fasteners,id))&&(holding(id)||!who&&dist(p,b)<2))names.usable.push(...toolNames(s,id,b))
    if(b.hidden||who===n)continue
    if((b.benchKind==='wood'||isBenchTool(b))&&who&&!s.people[who].away){if(dist(p,b)<14)near.push([dist(p,b)+1,toolName(s,id)+': '+who+' has it']);continue}
    if(b.benchKind==='wood'||s.fasteners&&Object.hasOwn(s.fasteners,id)){
      const name=toolName(s,id),loose=b.benchKind==='wood'&&!(b.fixed>s.time)
      names.places.push(name);if(loose)names.small.push(name)
      add(name,b,b.benchKind==='wood'?loose?', not clamped':', clamped':', in the wood');continue
    }
    if(isBenchTool(b)){const name=toolName(s,id);names.small.push(name);add(name,b,liesOn(b,s)?', on '+liesOn(b,s):'');continue}
    const label=kind==='thing'?thingName(s,byId(s,id)||{name:id,id}):kind==='ball'?'basketball':kind
    if(who&&!s.people[who].away){if(dist(p,b)<14)near.push([dist(p,b)+1,label+': '+who+' has it']);continue}
    if(!items[label]||dist(p,b)<dist(p,items[label]))items[label]=b
  }
  for(const [label,b] of Object.entries(items)){names.small.push(label);if(dist(p,b)<16||zone(b)===place)add(label,b,liesOn(b,s)?', on '+liesOn(b,s):'')}
  for(const a of animalsNear(s,n,12)){names.animals.push(a.name);if(a.distance<20)add(a.name,a,', '+a.mode+', hunger '+Math.round(a.hunger)+'/100')}
  // What lies in the chest of the Egg, and fruit that was eaten and is growing back.
  for(const t of storeAt(s,'egg').things){names.small.push(t.name);near.push([6,t.name+': in the chest in the Egg'])}
  for(const [id,b] of Object.entries(s.items))if(b.hidden&&b.hidden<1e12&&b.hidden>s.time&&['apple','orange'].includes(id))near.push([6,id+': eaten, there is a new one on the table in '+Math.ceil(b.hidden-s.time)+' seconds'])
  for(const t of s.things)if(t.big){const label=thingName(s,t);names[t.does?.some(d=>d==='drive'||d==='fly')?'rides':'places'].push(label);if(dist(p,t)<40)add(label+(t.rider&&t.rider!==n?' with '+t.rider+' on it':''),t,isFountain(t)?(t.on?', on':', off'):'')}
  names.usable.push(...modelActions(s,n))
  for(const t of s.things)if(!isBenchPiece(t)&&(t.big||holding(t.id)||dist(p,placeOf(s,t))<16))names.usable.push(thingName(s,t),...fountainActions(s,p,t))
  for(const [label,[x,z]] of Object.entries(indoors)){
    const pc=pcForStation(label),desk=pc&&deskSolid(pc,s)
    if(pc&&!desk)continue
    names.places.push(official[label]||label)
    if(place!=='out')add(label,desk||{x,z})
  }
  names.places.push('home')
  for(const [label,t] of Object.entries(worldLandmarks(s))){names.places.push(label);if(place!=='in'||label==='door')add(label,t)}
  if(s.flag){names.places.push('flag');add('the flag your host has put up',s.flag)}
  const garden=boardSpots.find(b=>b.id==='garden');names.places.push('garden board');if(place!=='in')add('garden board',garden)
  for(const m of s.grid.makes)if(m.name&&!names.places.includes(m.name)){names.places.push(m.name);if(place!=='in')add(m.name,{x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},m.by?', built by '+m.by:'')}
  for(const w of s.world.slice(-5))if(!names.places.includes(w.name)){names.places.push(w.name);if(place==='out')add(w.name,lots[w.lot])}
  for(const o of parts){names.usable.push(o.name);const id=o.at.join(','),words=s.grid.notes?.[id];add(o.name,o.q,o.kind==='sign'?(words?', it says “'+text(words,80)+'”':', empty'):o.kind==='chest'?', with '+contents(storeAt(s,id)):o.kind==='chip'?(s.grid.code?.[id]?', runs “'+s.grid.code[id].name+'”'+(s.grid.code[id].error?', but it has an error':''):', without a program'):o.kind==='dial'||o.kind==='counter'?', at '+(o.n||0):o.on?', on':', off')}
  const rest=Object.keys(s.people).filter(o=>o!==n&&!s.people[o].away).sort((a,b)=>dist(p,s.people[a])-dist(p,s.people[b]))
  names.people=rest
  const others=rest.slice(0,14).map(o=>(o==='You'?'Your host (You)':o)+' is '+metres(dist(p,s.people[o]))+', '+side(p,s.people[o])+(o==='You'?'':', '+doingText(s,o))+(s.people[o].held?', holding '+label(s,s.people[o].held):'')+(o==='You'?'':(t=>t?'. '+t:'')(seenText(s,n,o))))
  near.sort((a,b)=>a[0]-b[0]);behind.sort((a,b)=>a[0]-b[0])
  // What the made things are, not only what they are called. Their own come first.
  const things=[...s.things].sort((a,b)=>(b.by===n)-(a.by===n)||dist(p,placeOf(s,a))-dist(p,placeOf(s,b))).slice(0,8).map(t=>thingName(s,t)+(t.what?' = '+text(t.what,70):'')+', '+(t.by===n?'yours':t.by?'made by '+t.by:'nobody made it')+(t.does?.length?', can '+t.does.join(', '):'')+(p.ride===t.id?', you sit on it':', '+metres(dist(p,placeOf(s,t))))+(t.does?.includes('drive')?' (legacy drive)':''))
   const labels=parts.filter(o=>['sign','chip','display'].includes(o.kind)).map(o=>o.name);return {near:near.slice(0,18).map(r=>r[1]),behind:behind.slice(0,14).map(r=>r[1]),labels,others,things,animalFacts:animalFacts(s,n),animalNames:animalNames(s),animalsElsewhere:animalsElsewhere(s,n),...names,parts}
}
// Why a lamp is dark, measured: no power, no signal wire, or a signal that is still 0.
export function darkness(t,id,pin){
  if(!pin?.powered)return 'no power'
  const wire=(t.links||[]).find(l=>l.a===id+'.in'||l.b===id+'.in')
  return wire?'it has power, '+(wire.a===id+'.in'?wire.b:wire.a)+' gives 0':'it has power but no wire to '+id+'.in'
}
export const label=(s,id)=>kindOf(id)==='thing'?byId(s,id)?.name||'a gadget':id==='ball'?'basketball':kindOf(id)
// The other bodies in one line each. A body out of sight gives its rough place and nothing more.
export function peopleLines(s,n){
  const p=s.people[n],lens=sightLine(s,n)
  return Object.keys(s.people).filter(k=>k!==n&&!s.people[k].away).sort((a,b)=>dist(p,s.people[a])-dist(p,s.people[b])).slice(0,12).map(k=>{
    const q=s.people[k],d=dist(p,q),name=k==='You'?'Your host (You)':k
    if(!lens.sees(eyePoint(s,k),k))return name+': '+(s.practiceRoom?'':zone(q)==='in'?'in the Egg, ':'outside, ')+'not in view'
    return name+': in view, '+metres(d)+', '+side(p,q)+', '+posture(s,q)+(d<10?', '+handsText(s,q)+seenArms(q):'')
  })
}
function besideText(s,p){
  if(s.practiceRoom||p.seated)return ''
  const [d,name]=Object.entries(indoors).map(([name,[x,z]])=>{
    const pc=pcForStation(name),q=pc?deskSolid(pc,s):{x,z}
    return [q?dist(p,q):Infinity,pc?deskLabel(pc):'the '+name]
  }).sort((a,b)=>a[0]-b[0])[0]
  return d<=1.5?', '+(name==='the rug'?'on ':'by ')+name:''
}
export function whereText(s,n){
  const p=s.people[n],place=zone(p),t=s.sky.hour,hold=['held','heldLeft'].filter(k=>p[k]).map(k=>'the '+label(s,p[k])+' in your '+(k==='held'?'right':'left')+' hand'),away=['belt','pocket'].filter(k=>p[k]).map(k=>label(s,p[k])+' in your '+k)
  const rest=restNow(p,{carrier:borne(p)?.name,ride:p.ride&&byId(s,p.ride)?.name})
  let spot=place==='in'?'inside the Egg'+besideText(s,p):place==='deck'?'on the terrace in front of the door':'outside in the open land'
  if(place==='out'){const l=Object.entries(worldLandmarks(s)).sort((a,b)=>dist(p,a[1])-dist(p,b[1]))[0];if(dist(p,l[1])<9)spot='outside, by the '+l[0]}
  if(place==='out'&&Math.hypot(p.x,p.z)>30){
    const {metres,seconds}=homeTrip(p)
    spot+=' (home about '+metres+' m, '+seconds+' s on foot'+(s.locked?', door locked':'')+')'
  }
  return 'You are '+(p.ride?rest.text+', ':p.seated==='computer'?'sitting at '+deskLabel(seatPC(p))+', ':p.seated?'sitting on the bench, ':rest.text+(['standing','crouching'].includes(rest.kind)?' ':', '))+spot+(p.y>.6?', '+p.y.toFixed(1)+' m above the ground':'')+'. It is '+dateText(s)+', '+clockStamp(s)+' o’clock, '+season(s)+'. '+skyText(s)+' Weather outside: '+s.sky.weather+'. '+
    (hold.length?'You hold '+hold.join(' and ')+'.':'Your hands are empty.')+(away.length?' You carry '+away.join(', ')+'.':'')+((t=>t?' '+t:'')(bodyNow(p,{held:armsText(s,n),use:side=>armUse(p,side)})))
}
function helpState(s,n,id,around){
  const p=s.people[n],name=String(id).toLowerCase()
  if(name==='wear')return hairHelp
  const obj=Object.entries(s.items).find(([k,b])=>!b.hidden&&('thing:'+k===name||k===name||label(s,k).toLowerCase()===name))
  if(obj){
    const [key,b]=obj,who=carrier(s,key),shown=!Object.values(s.people).some(q=>q.pocket===key)&&sightLine(s,n).sees(b)
    if(who===n)return label(s,key)+' is in your '+({held:'right hand',heldLeft:'left hand',pocket:'pocket',belt:'belt'})[slots.find(k=>p[k]===key)]+'.'
    if(!shown)return 'Current location unconfirmed.'
    return who?'Held by '+who+'. It must be released or offered first.':p.held&&p.heldLeft?'Both hands are full.':'Visible, at '+metres(dist(p,b))+'.'
  }
  const station=name.replace(/^thing:place:/,''),pc=pcForStation(station),kind={piano:'music',kitchen:'cook',telescope:'stargaze',hoop:'hoops'}[station]
  if(pc){
    const who=chairUser(s,pc,n),linux=s.pcs?.[pc]?.input==='linux',screen=eggDesk(s,pc).screen
    if(!deskSolid(pc,s))return 'No open floor space for '+deskLabel(pc)+'.'
    return deskLabel(pc)+(who?' is occupied by '+(who==='You'?'the host':who):' is available to you')+'. Display: '+(linux?'Arch Linux.':'Egg tools.')+(!linux&&screen?.by===n?' Last screen: '+text(screen.text,250):'')
  }
  if(kind){
    const busy=Object.keys(s.minds).some(k=>k!==n&&s.minds[k].doing?.kind===kind)
    return station+(busy?' is in use.':' is available.')
  }
  const part=around.parts.find(o=>o.name===name||'thing:part:'+o.at.join(',')===name)
  if(part&&sightLine(s,n).sees(part.q,null,true))return part.name+' is '+(part.on?'on':'off')+'.'
  const site=s.grid.makes.find(m=>m.by===n&&('thing:site:'+m.id===name||m.name?.toLowerCase()===name))
  return site?powerText(s,site):''
}
// What the host calls by its name can be named in the answer, also out of view. Only the name is
// given, no place and no state. A thing that does not exist adds nothing.
export function hostNamed(s,n,words){
  const said=String(words||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(),out={small:[],places:[],rides:[],foodNames:[],objects:[]}
  const names=(...list)=>list.some(v=>{const key=String(v||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();return key&&(' '+said+' ').includes(' '+key+' ')})
  if(!said)return out
  for(const [id,b] of Object.entries(s.items)){
    if(b.hidden||carrier(s,id))continue
    const t=kindOf(id)==='thing'&&byId(s,id),name=t?thingName(s,t):label(s,id)
    if(t?.big||!names(name,...(t?[t.name,t.id]:[kindOf(id)])))continue
    out.small.push(name)
    if(edible(s,id))out.foodNames.push(name)
    if(t)out.objects.push({id:t.id,name:t.name,label:name})
  }
  for(const t of storeAt(s,'egg').things)if(names(t.name))out.small.push(t.name)
  for(const t of s.things)if(t.big&&names(t.name,t.id)){
    out[t.does?.some(d=>d==='drive'||d==='fly')?'rides':'places'].push(thingName(s,t))
    out.objects.push({id:t.id,name:t.name,label:thingName(s,t)})
  }
  for(const q of [...s.grid.makes,...s.world])if(q.name&&names(q.name))out.places.push(q.name)
  return out
}
// Every vehicle there is, nearest first, with who sits where. Residents know a vehicle by name also out of view,
// as they know the animals. Where it stands is not said.
function seating(s,n){
  const p=s.people[n],all=s.things.filter(t=>t.big&&t.does?.some(d=>d==='drive'||d==='fly')).sort((a,b)=>dist(p,a)-dist(p,b))
  const mine=p.ride&&all.find(t=>t.id===p.ride)
  return {vehicles:all.map(t=>({name:thingName(s,t),kind:t.vehicle||'gadget',driver:t.rider||'',passenger:t.passenger||'',seats:t.vehicle&&!spec(t).single?2:1})),
    ...(mine?{seat:mine.passenger===n?'passenger':'driver',wheel:mine.rider||''}:{})}
}
export function scene(s,n,attention,helpId){
  const p=s.people[n],m=s.minds[n]
  if(attention){
    // A roster and fixed destinations are known even in the dark. Don't read
    // the unrestricted HUD or reveal the names of unseen new constructions.
    const lens=sightLine(s,n),visible=q=>q&&lens.sees({x:q.x,y:q.y??.85,z:q.z})
    // Somebody at work knows where the bench pieces lie that they saw there a moment ago, also while looking up.
    const onBench=(id,b)=>visible(b)||isBenchPiece(b)&&dist(p,b)<3&&!!m.map?.[id]&&dist(m.map[id],b)<.3
    const held=[p.held,p.heldLeft].filter(Boolean),parts=nearParts(s,p,16,Infinity).filter(o=>lens.sees(o.q,null,true))
    const help=helpId&&helpState(s,n,helpId,{parts}),reading=heldReading(s,n)
    const people=Object.keys(s.people).filter(k=>k!==n&&!s.people[k].away),animals=animalsNear(s,n,12).filter(visible)
    const places=new Set([...Object.keys(indoors).map(k=>official[k]||k),...Object.keys(worldLandmarks(s)),'home','garden board'])
    if(!deskSolid('nia',s))places.delete('nia computer')
    if(s.flag)places.add('flag')
    for(const site of s.grid.makes)if(site.name&&(site.by===n||visible({x:(site.x+site.w/2)*B,z:(site.z+site.d/2)*B})))places.add(site.name)
    for(const w of s.world.slice(-5))if(w.by===n||visible(lots[w.lot]))places.add(w.name)
    const things=s.things.filter(t=>held.includes(t.id)||t.by===n||visible(placeOf(s,t)))
    const rides=[]
    for(const t of things)if(t.big){
      if(t.does?.some(d=>d==='drive'||d==='fly'))rides.push(thingName(s,t))
      else places.add(thingName(s,t))
    }
    const known=seating(s,n)
    for(const v of known.vehicles)if(!rides.includes(v.name))rides.push(v.name)
    const controls=availableControls(s,n)
    const machines=things.filter(t=>isMachine(t)&&t.done===t.parts.length).slice(-5).map(t=>{
      const known=t.name+' ('+t.id+')'
      if(!held.includes(t.id)&&!visible(placeOf(s,t))){
        // They know where their own machine is and what they could move there, not how it stands now.
        if(t.by===n&&!s.items?.[t.id]?.hidden&&!carrier(s,t.id))for(const p of t.parts)
          if(handled(t,p)&&!controls.some(c=>c.thing===t.id&&c.part===p.id))
            controls.push({thing:t.id,name:t.name,part:p.id,kind:p.kind,approach:true})
        return known+' (out of sight, you can still walk there)'
      }
      const g=gear(s,t.id),readings=[]
      for(const p of t.parts){
        const pin=g.signals?.[p.id]
        const fact=g.signals?partFact(p,pin,s.work?.devices?.[t.id]?.chargeJ?.[p.id]):''
        if(fact)readings.push(fact)
        if(p.kind==='lamp')readings.push(p.id+(pin?.lit>.005?' lit, brightness '+pin.lit.toFixed(2):' dark, '+darkness(t,p.id,pin)))
        if(p.kind==='chip')readings.push(p.id+(s.work?.devices?.[t.id]?.firmware?.[p.id]?' programmed':' needs a program'))
        if(handled(t,p)){
          const at=s.work?.devices?.[t.id]?.controls?.[p.id]
          if(!['valve','tap'].includes(p.kind))readings.push(p.id+' '+p.kind+(at==null?' never moved yet, at 0':' at '+(typeof at==='object'?at.x+','+at.y:Number(at))))
          if(!s.items?.[t.id]?.hidden&&!carrier(s,t.id)&&!controls.some(c=>c.thing===t.id&&c.part===p.id))
            controls.push({...controlOf(s,t,p),approach:true})
        }
      }
      const spot=placeOf(s,t)
      return [known,held.includes(t.id)?'held':metres(dist(p,spot))+' '+side(p,spot),g.physics==='running'?(g.v||0).toFixed(2)+' m/s':'',
        ...readings,...(g.faults||[]).slice(0,2).map(f=>f.text)].filter(Boolean).join(', ')
    })
    const names=things.filter(t=>t.v!==2&&!isBenchPiece(t)).map(t=>thingName(s,t))
    for(const id of held)if(isBenchTool(s.items[id]))names.push(...toolNames(s,id,s.items[id]))
    const small=new Set(),foodNames=[]
    // A maker can try to retrieve a device by its known name, including one
    // just set down at their feet. This supplies no current location or state.
    for(const t of things)if(t.by===n&&!t.big&&!held.includes(t.id))small.add(thingName(s,t))
    for(const [id,b] of Object.entries(s.items))if(!b.hidden&&!carrier(s,id)&&onBench(id,b)){
      if(b.benchKind==='wood'||s.fasteners&&Object.hasOwn(s.fasteners,id)){places.add(toolName(s,id));if(b.benchKind==='wood'&&!(b.fixed>s.time))small.add(toolName(s,id));continue}
      if(isBenchTool(b)){names.push(...toolNames(s,id,b));small.add(toolName(s,id));continue}
      const name=kindOf(id)==='thing'&&byId(s,id)?thingName(s,byId(s,id)):label(s,id)
      small.add(name)
      if(edible(s,id))foodNames.push(name)
    }
    const game=consoleFacts(s,n,visible)
    for(const lead of game.console?.leads||[])if(!lead.by&&!lead.gone)small.add(lead.name)
    return {...wardrobeView(s,n),...stationsOf(s,p),...benchFacts(s,(id,b)=>held.includes(id)||!carrier(s,id)&&onBench(id,b)),...game,controls,attention,arena:arenaInfo(s,n),where:whereText(s,n)+(bagText(p)?' In your bag: '+text(bagText(p),240)+'.':''),shows:selfText(s,n,false),faceMemory:faceMemory(s,n),outfit:s.cast?.[n]?.look?.outfit||'casual',
      feeling:m.feeling||'',goal:m.goal||'',thought:attention.focus?'':m.thought||'',book:(m.book||[]).map(r=>r.text),
      heldNames:held.map(id=>label(s,id)),helpName:attention.targets?.find(t=>t.id===helpId)?.label||helpId,
       people,contactPeers:contactPeers(s,n),...(m.vision===false?{}:{others:peopleLines(s,n)}),places:[...places],small:[...small],rides,machines,animals:animals.map(a=>a.name),animalFacts:animalFacts(s,n),animalNames:animalNames(s),animalsElsewhere:animalsElsewhere(s,n),
      objects:things.map(t=>({id:t.id,name:t.name,label:thingName(s,t)})),
      labels:parts.filter(o=>['sign','chip','display'].includes(o.kind)).map(o=>o.name),usable:[...modelActions(s,n),...names,...things.flatMap(t=>fountainActions(s,p,t)),...parts.map(o=>o.name)],
      foodNames,food:held.some(id=>edible(s,id)),holding:!!held.length,full:held.length===2,
      atVehicle:!!p.ride||things.some(t=>t.vehicle&&dist(p,t)<4),riding:!!p.ride,...known,ball:!!s.items.football&&zone(p)!=='in',...(reading?{reading}:{}),...(help?{helpByTarget:{[helpId]:help}}:{})}
  }
  const around=surroundings(s,n)
  return {...wardrobeView(s,n),...stationsOf(s,p),...benchFacts(s,(id,b)=>[p.held,p.heldLeft].includes(id)||!carrier(s,id)&&dist(p,b)<16),...consoleFacts(s,n,q=>!!q),arena:arenaInfo(s,n),controls:availableControls(s,n),where:whereText(s,n)+(bagText(p)?' In your bag: '+text(bagText(p),240)+'.':''),senses:senses(s,n),shows:selfText(s,n,false),faceMemory:faceMemory(s,n),outfit:s.cast?.[n]?.look?.outfit||'casual',made:madeText(s,n),near:around.near,behind:around.behind,labels:around.labels,food:[p.held,p.heldLeft].some(id=>edible(s,id)),
     feeling:m.feeling||'',goal:m.goal||'',thought:m.thought||'',others:around.others,things:around.things,people:around.people,contactPeers:contactPeers(s,n),places:around.places,small:around.small,rides:around.rides,usable:around.usable,animals:around.animals,animalFacts:around.animalFacts,animalNames:around.animalNames,animalsElsewhere:around.animalsElsewhere,
    heard:m.hearing===false?[]:m.heard.filter(h=>s.time-h.at<25&&!/^picked up/.test(h.what)).slice(-5).map(h=>h.what),
    holding:!!(p.held||p.heldLeft),full:!!(p.held&&p.heldLeft),atVehicle:!!p.ride||s.things.some(t=>t.vehicle&&dist(p,t)<4),riding:!!p.ride,...seating(s,n),ball:!!s.items.football&&zone(p)!=='in',
    book:(m.book||[]).map(r=>r.text)}
}

// What there is because somebody made it, in a few lines.
function modelActions(s,n){
  const imported=Object.values(s.madeAssets||{}).filter(a=>a.by===n).slice(-5).map(a=>'made '+a.hash.slice(0,12))
  if(!s.modelLibrary?.length)return imported
  const mine=w=>w.by?.split(' & ').includes(n)
  return [...imported,...s.modelLibrary.filter(mine).slice(-8).map(w=>'display '+w.id),...s.world.filter(mine).slice(-6).map(w=>'shelve '+w.id)]
}
export function madeText(s,n){
  const out=[],by=q=>q.by===n?'yours':q.by?'by '+q.by:'',row=(head,list)=>list.length&&out.push(head+': '+list.join(', '))
  row('Buildings outside',s.grid.makes.filter(m=>m.name).slice(-14).map(m=>'“'+m.name+'” '+by(m)+(m.open?' (not finished)':'')))
  row('Small models in the valley',s.world.slice(-6).map(w=>'“'+w.name+'”'))
  if(s.modelLibrary?.length){
    const mine=w=>w.by?.split(' & ').includes(n)
    row('Waiting in the library, use display and the number when a lot opens',s.modelLibrary.filter(mine).slice(-8).map(w=>w.id+' '+w.name))
    row('To free a lot, use shelve and the number of your model',s.world.filter(mine).slice(-6).map(w=>w.id+' '+w.name))
  }
  row('Pictures in the gallery',s.gallery.slice(-8).map(g=>'“'+g.title+'” '+by(g)))
  const beds=s.garden.map(b=>b?b.seed+(b.grown>=1?' (ripe)':b.water<.35?' (thirsty)':''):'empty bed');out.push('Garden: '+beds.join(', ')+'. In the pantry: '+(pantryText(s)||'nothing'))
  const files=Object.keys(s.files||{});row('Files on the computer',files.slice(-12))
  if(s.prints?.length)out.push('The flying printer is building “'+s.prints[0].name+'” outside, '+Math.round(100*s.prints[0].i/s.prints[0].total)+'% done')
  return out
}
export const pantryText=s=>Object.entries(s.pantry||{}).filter(([,n])=>n>0).map(([k,n])=>n+' '+k).join(', ')
// ---------- From a step to engine work ----------
// Returns a job: {text, ops} for the body, or one of {say, ask, write, wait, begin}.
import {phoneSteps} from './phone.js'
import {refused} from './workFeedback.js'
export function compile(s,n,step){
  if(step.do==='phone')return {text:'phone',ops:phoneSteps(s,n,step.command)}
  const p=s.people[n],pre=[],named=v=>text(v,40),up=()=>{if(p.seated||p.sitProgress)pre.push({op:'stand'});if(p.ground)pre.push({op:'getup'});if(p.ride)pre.push({op:'off'})}
  const find=v=>{
    const t=named(v).toLowerCase(),part=nearParts(s,p,30).find(o=>o.name===t);if(part)return {part}
    const thing=s.things.find(o=>o.id===t||thingName(s,o).toLowerCase()===t||(o.name+' ('+o.id+')').toLowerCase()===t)
    if(thing)return {thing,id:thing.id}
    const kind=t==='basketball'?'ball':t,list=Object.keys(s.items).filter(id=>(id===kind||kindOf(id)===kind)&&!s.items[id].hidden).sort((a,b)=>(carrier(s,a)===n?-9:0)-(carrier(s,b)===n?-9:0)||dist(p,s.items[a])-dist(p,s.items[b]))
    return list.length?{id:list.find(id=>!carrier(s,id)||carrier(s,id)===n)||list[0]}:{}
  }
  const ref=v=>{const f=find(v);return f.part?{x:f.part.q.x,z:f.part.q.z}:f.thing?f.thing.id:f.id||(named(v)==='game table'?'game':named(v))}
  // Taking something works the same inside and outside. A full right hand uses the left one.
  const full=()=>({text:step.do+' '+step.what,ops:[],result:'Both hands are occupied. Choose what to put down or store first.',bad:true})
  const take=id=>{
    const who=carrier(s,id)
    if(who===n){const at=slots.find(k=>p[k]===id);return at==='held'||at==='heldLeft'?[]:[{op:'retrieve',target:at}]}
    if(id==='cube')return [{op:'approach',target:id},{op:'take',target:id}]
    const hand=p.held&&!p.heldLeft?'left':'right',b=s.items[id],room=zone(b)==='in'&&(kindOf(id)!=='thing'||isBenchPiece(b))
    // From far away they walk around whoever stands in between. The last step to it goes by eye.
    return [...(room?[...(dist(p,b)>1.3?[{op:'go',to:id}]:[]),{op:'approach',target:id}]:[{op:'go',to:id,near:.7}]),{op:'take',target:id,hand}]
  }
  const job=(about,ops)=>({text:about,ops:[...pre,...ops]})
  switch(step.do){
    case 'animal':{
      const target=findAnimal(s,n,step.animal)
      if(!target)return {text:'animal '+step.animal,ops:[],result:'That animal is not here.',bad:true}
      up();return job(step.action+' '+target.name,[{op:'animal',animal:target.id,action:step.action,word:step.word||''}])
    }
    case 'control':{
      const thing=find(step.thing).thing?.id||step.thing
      if(!availableControls(s,n).some(c=>c.thing===thing&&c.part===step.part))up()
      return job('control '+thing+'.'+step.part,[{op:'control',thing,part:step.part,value:step.value}])
    }
    case 'console':return consoleStep(s,n,step)
    case 'go':{
      // On a vehicle, going somewhere means driving there, except into the Egg.
      const t=p.ride&&byId(s,p.ride),to=t&&t.does?.some(d=>d==='drive'||d==='fly')&&whereIs(s,n,ref(step.to))
      if(to&&zone(to)==='out')return job('drive to '+step.to,[{op:'drive',to:ref(step.to)}])
      up()}return job('go to '+step.to,[{op:'go',to:ref(step.to),run:!!step.run}])
    case 'follow':up();return {...job('follow '+step.who,[{op:'follow',to:named(step.who),seconds:step.seconds||0}]),endless:!step.seconds}
    case 'circle':up();return job('walk around '+step.around+' '+(step.times||1)+' times',[{op:'circle',to:ref(step.around),times:step.times||1,run:!!step.run}])
    case 'walk':up();return job('walk '+(step.forward||0)+' m forward, '+(step.right||0)+' m right',[step.forward&&{op:'walk',amount:step.forward},step.right&&{op:'sidestep',amount:step.right}].filter(Boolean))
    case 'turn':up();return job('turn '+step.degrees+'°',[{op:'turn',amount:step.degrees}])
    case 'jump':up();return job('jump '+(step.times||1)+' times',Array.from({length:clamp(step.times||1,1,10)},()=>({op:'jump'})))
    case 'sit':if(p.seated&&p.seated!=='computer')return {text:'sit',ops:[],result:'Already sitting'};up();return job('sit on the bench',[{op:'sit',target:'bench'}])
    case 'stand':if(!p.seated&&!p.sitProgress&&!p.ground&&!p.ride)return {text:'stand',ops:[],result:'Standing'};up();return job('stand up',[])
    case 'sit on the ground':up();return job('sit down on the ground',[{op:'sitdown'}])
    case 'lie down':
      if(!p.ground)up()
      return job('lie down on the floor',p.ground?[{op:'lie'}]:[{op:'sitdown'},{op:'lie'}])
    case 'catch':up();return job('catch '+step.what,[{op:'catch',target:ref(step.what),amount:2}])
    case 'greet':up();return job('offer '+step.who+' a '+step.how,[{op:'greet',to:named(step.who),kind:step.how,seconds:14,...(step.how==='shoulder touch'&&step.hand?{hand:step.hand}:{})}])
    case 'contact stance':return job(String(msg('set contact stance')),[{op:'contact-stance',to:named(step.who),mode:step.mode,tension:step.tension}])
    case 'push resident':up();return job(String(msg('push {name}',{name:step.who})),[{op:'resident-push',to:named(step.who),part:step.part,direction:step.direction,strength:step.strength,...(step.hand!=null?{side:step.hand}:{})}])
    case 'guide resident':up();return job(String(msg('guide {name}',{name:step.who})),[{op:'resident-guide',to:named(step.who),part:step.part,angle:step.angle,secondary:step.secondary}])
    case 'lift resident':up();return job(String(msg('lift {name}',{name:step.who})),[{op:'resident-lift',to:named(step.who)}])
    case 'set down resident':{
      const to=named(step.who),about=String(msg('set down {name}',{name:to}))
      if(!carryActive(p)||carryMate(p)!==s.people[to])return {text:about,ops:[],result:String(msg('You are not carrying {name}.',{name:to})),bad:true}
      return job(about,[...(step.where==='here'?[]:[{op:'go',to:ref(step.where),near:.8}]),{op:'resident-down',to}])
    }
    case 'body':{
      const valid=p=>[
        Object.hasOwn(arms,p.both_arms),Object.hasOwn(arms,p.right_arm),Object.hasOwn(arms,p.left_arm),
        Object.hasOwn(heads,p.head),Object.hasOwn(leans,p.lean),legs.has(p.legs),Object.hasOwn(fingers,p.fingers)
      ].some(Boolean)
      if(!Array.isArray(step.poses)||!step.poses.length||step.poses.some(p=>!p||!valid(p)))
        return {text:'move the body',ops:[],result:'That pose names no part of the body. Name both_arms, right_arm, left_arm, head, lean, legs or fingers.',bad:true}
      return job('move the body, '+step.poses.length+' poses',[{op:'body',frames:movement(step.poses),relax:step.relax===true,hold:step.relax!==true,host:step.host===true}])
    }
    case 'clap':return job('clap once',[{op:'emote',target:'clap',amount:1}])
    case 'raise hand': // the old name, in plans of older saves
    case 'hold hand at exact height':return job('raise the '+step.hand+' hand',[{op:'raise',target:step.hand,amount:step.centimetres/100}])
    case 'look':{const to=ref(step.at);return {...job('look at '+step.at,[{op:'face',to,seconds:1.2}]),look:{name:named(step.at),to}}}
    case 'point':return job('point at '+step.at,[{op:'point',to:ref(step.at),seconds:clamp(step.seconds||2,1,20)}])
    case 'take':{up();const f=find(step.what),kept=!f.id&&storeAt(s,'egg').things.find(t=>t.name.toLowerCase()===named(step.what).toLowerCase())
      if(p.held&&p.heldLeft&&p.held!==f.id&&p.heldLeft!==f.id)return full()
      if(kept)return job('take the '+step.what+' out of the chest',[...(zone(p)==='in'?[]:[{op:'go',to:'chest'}]),{op:'fetch',what:kept.name,count:1}])
      if(!f.id)return {text:'take '+step.what,ops:[],result:'There is no '+step.what+' to take',bad:true};if(f.thing?.big)return {text:'take '+step.what,ops:[],result:'It is too big to carry',bad:true};const ops=take(f.id);return ops.length?job('take the '+step.what,ops):{text:'take the '+step.what,ops:[],result:'Already in the hand'}}
    case 'drop':{
      // A machine is set down on its wheels or its base. A fall from the hand would turn it over.
      const made=id=>!!id&&s.things.some(t=>t.id===id&&isMachine(t)),both=[p.held,p.heldLeft].filter(Boolean)
      if(both.length===1&&made(both[0]))return job('put it down',[...(p.held?[]:[{op:'swap'}]),{op:'place',target:'floor'}])
      return job('put it down',[...(p.held?[{op:'drop',hand:'right'}]:[]),...(p.heldLeft?[{op:'drop',hand:'left'}]:[])])
    }
    case 'put on':{
      up();const to={'game table':'game','big board':'tray',ground:'floor'}[named(step.where)]||named(step.where)
      if(!p.held&&!p.heldLeft)return {text:'put something on the '+step.where,ops:[],result:'My hands are empty. Take it first',bad:true}
      return job('put the '+label(s,p.held||p.heldLeft)+' on the '+step.where,[...(p.held?[]:[{op:'swap'}]),...(to==='floor'?[]:[{op:'approach',target:to}]),{op:'place',target:to}])
    }
    case 'give':{
      up();if(!p.held&&!p.heldLeft)return {text:'give',ops:[],result:'My hands are empty',bad:true}
      return job('give the '+label(s,p.held||p.heldLeft)+' to '+step.who,[...(p.held?[]:[{op:'swap'}]),{op:'go',to:named(step.who),near:.95},{op:'give',target:named(step.who)},{op:'handover',to:named(step.who)}])
    }
    case 'throw':up();return job('throw at '+step.at,[{op:'toss',to:ref(step.at),power:step.power??50}])
    case 'kick':up();return job('kick the football to '+step.to,[{op:'kick',to:ref(step.to),power:step.power??50,lift:step.power>70?14:4}])
    case 'use':{
      const water=/^water bed ([1-4]) from fountain (t\d+)$/i.exec(step.what),drink=/^drink from fountain (t\d+)$/i.exec(step.what)
      if(water||drink){const id=(water||drink).at(-1).toLowerCase(),t=s.things.find(t=>t.id===id&&isFountain(t));if(!t)return {text:'use fountain',ops:[],result:'The fountain is gone',bad:true};const why=fountainProblem(t,!!water);if(why&&t.on)return {text:'use fountain',ops:[],result:why,bad:true};if(!why)up();return water?job('water bed '+water[1]+' from fountain',[{op:'go',to:id,source:id},{op:'go',to:stations.garden[water[1]-1],source:id},{op:'water',amount:Number(water[1]),target:id}]):job('drink from fountain',[{op:'drink',id}])}
      if(/^(display|shelve) [0-9]+$/.test(step.what))return job(step.what,[{op:'ship',target:step.what}])
      if(/^made [0-9a-f]{12}$/i.test(step.what))return job(step.what,[{op:'fire',to:step.what}])
      const turned=typeof step.what==='string'&&/^reverse /i.test(step.what)?find(step.what.slice(8)):{},backward=s.items[turned.id]?.benchKind==='driver'
      const f=backward?turned:find(step.what),aim=step.at&&step.at!=='nothing'?ref(step.at):'',at=aim===f.id?'':aim
      if(f.id&&isBenchTool(s.items[f.id])&&typeof at==='string'&&at){
        up()
        const hand=p.heldLeft===f.id?'left':p.held===f.id?'right':p.held?'left':'right'
        // The block may lie out of reach from where the tool is, such as on the other side of a table.
        const wood=s.fasteners?.[at]?.woodId||at,b=s.items[wood]
        const walk=b?.benchKind==='wood'&&byId(s,wood)&&(carrier(s,f.id)!==n||dist(p,b)>.7)
        return job('use '+(backward?'reverse ':'')+toolName(s,f.id)+' on '+toolName(s,at),[...take(f.id),...(walk?[{op:'approach',target:wood}]:[]),{op:'bench-use',tool:f.id,target:at,hand,reverse:backward||step.reverse===true}])
      }
      if(f.part){up();return job('use '+step.what,[{op:'press',at:f.part.at}])}
      if(!f.thing)return {text:'use '+step.what,ops:[],result:'There is nothing like that here',bad:true}
      const small=!f.thing.big&&at&&![p.held,p.heldLeft].includes(f.id);if(!p.ride)up()
      if(small&&p.held&&p.heldLeft)return full()
      return job('use '+f.thing.name+(at?' at '+step.at:''),[...(small?take(f.id):[]),{op:'fire',id:f.id,to:at}])
    }
    case 'ride':{const f=find(step.what);if(!f.thing)return {text:'ride',ops:[],result:'There is nothing like that to ride',bad:true};if(p.ride===f.id)return {text:'ride '+step.what,ops:[],result:'Already on it'};up();return job('get on '+f.thing.name,[{op:'ride',id:f.id}])}
    case 'arena':return job('arena '+step.command.split(' ')[0],[{op:'arena',command:step.command}])
    case 'garage':case 'road':return job(step.do+' '+step.kind,[{...step,op:step.do}])
    case 'passenger':return job('ride beside driver',[{op:'ride',id:find(step.what).thing?.id,to:step.what,passenger:true}])
    case 'drive':return job(step.command||'drive to '+(step.to||[step.x,step.z].join(', ')),[{...step,op:'drive',to:step.to?ref(step.to):''}])
    case 'get off':return p.ride?{text:'get off',ops:[{op:'off'}]}:{text:'get off',ops:[],result:'Not on anything'}
    case 'eat':return job('eat',[{op:'eat'}])
    case 'material':return job('material',[{op:'material',recipe:step.recipe}])
    case 'operate':{
      const {do:_,what,...cmd}=step
      if(what!=='printer')return {text:'operate '+what,ops:[],result:'There is no machine like that here',bad:true}
      up();return job(cmd.op==='print'?'print '+cmd.name:cmd.op+' at the printer',[{op:'station',target:'fabricator'},
        cmd.op==='take'?{op:'collect',id:cmd.id}:{op:'operate',machine:what,cmd}])
    }
    case 'examine':{if(!p.ride)up();return job('examine '+step.what,[{op:'examine',to:ref(step.what),name:named(step.what)}])}
    case 'put in chest':case 'take from chest':up();return job(step.do+': '+(step.count||'all')+' '+step.what,[{op:step.do==='put in chest'?'store':'fetch',what:named(step.what),count:step.count||0}])
    case 'set text':{up();const f=find(step.what);return f.part?job('write on '+step.what,[{op:'label',at:f.part.at,text:String(step.text||'').slice(0,4000),name:'Program'}]):{text:'write on '+step.what,ops:[],result:'There is no '+step.what+' here',bad:true}}
    case 'express':return {expression:expressionStep(step)}
    case 'say':return {say:text(step.text,300),show:{express:step.express,tone:step.tone,unknown:step.unknown}}
    case 'ask':return {ask:text(step.text,200),who:named(step.who),show:{express:step.express,tone:step.tone,unknown:step.unknown}}
    case 'wardrobe':
      if(step.command==='open'){up();return {...job('go to the wardrobe mirror',[{op:'station',target:'wardrobe'}]),mirror:true}}
      return {text:'wardrobe',wardrobe:step.command||'look',ops:[]}
    case 'wear':
      if(['style','hair','roots'].some(key=>Object.hasOwn(step,key)))return hairJob(s,n,step,up,job)
      if(outfits.includes(step.outfit)&&s.cast?.[n]?.look){
        const reason=outfitRefusal(n,s.cast[n].look,step.outfit)
        if(reason)return {text:'change outfit',ops:[],bad:true,result:reason}
      }
      return outfits.includes(step.outfit)&&s.cast?.[n]?.look
      ?{text:'change outfit',wear:step.outfit,ops:[],result:'Wearing '+step.outfit}
      :{text:'change outfit',ops:[],bad:true,result:'Unavailable outfit. Choices: '+outfits.join(', ')}
    case 'write':return {write:text(step.text,260)}
    case 'wait':return {wait:clamp(step.seconds||1,.5,60)}
    case 'start':{
      const kind=begins[step.activity],peer=step.together??step.with
      return kind?{begin:{kind,idea:text(step.idea,240),with:peer==='alone'?null:peer&&named(peer),target:text(step.target,96),posture:step.posture||'keep',minutes:step.minutes}}:{text:'start '+step.activity,ops:[],result:'Unknown activity',bad:true}
    }
  }
  return {text:text(step.do,20),ops:[],result:'I do not know how to do that',bad:true}
}
export const begins={draw:'draw',build:'build','outside build':'site',invent:'invent',football:'football',music:'music',dance:'dance',hoops:'hoops','tic-tac-toe':'game',garden:'garden',talk:'talk',nap:'nap',sleep:'nap',snack:'snack',telescope:'stargaze',stargaze:'stargaze',computer:'computer',cook:'cook',lights:'lights',walk:'outside',gallery:'gallery',rest:'rest','rest awake':'rest',watch:'watch'}

// ---------- Jobs: one step after another, each with its measured result ----------
// Everything that happened in an activity, for its owner to read. The number only grows, the list stays short.
const note=(a,line)=>{a.log=[...a.log,line].slice(-40);a.lines=(a.lines||0)+1}
// What a whole order has delivered so far: words that were spoken, and work other than
// looking. Steps inside a started activity count for the order they belong to.
const orderOf=a=>{while(a.under)a=a.under;return a}
const watching=new Set(['look','examine','wait'])
export function settle(a,r,s){
  const j=a.job;a.job=null;a.fails=0
  const op=j.ops?.at(-1),tool=op?.op==='phone'&&/^(select|move|copy|turn|size|delete|world)\b/i.test(op.script)?'world':op?.op||j.tool||a.kind
  const ground=s&&a.kind==='site'&&s.grid.makes.find(m=>m.id===a.make)
  // The hand counts cells of the whole land, the builder those of this ground.
  const here=t=>ground?String(t??'').replace(/\bAt (-?\d+),(\d+),(-?\d+)(?= )/g,(_,x,y,z)=>'At ['+[x-ground.x,y,z-ground.z]+']'):t
  note(a,'- '+j.text+': '+(r?.ok?text(here(r.result)||'done',360):'did not work. '+refused(a,tool,here(r?.result))))
  if(s&&a.kind==='site'){
    // The engine can succeed on only part of a batch. Read the actual cells,
    // never the wording of the error or the resident's description.
    const misses=placements(a,s,j,r)
    if(misses.length){
      if(ground)note(a,'- '+missingText(ground,misses,s))
    }
  }
  receipt(a,j.step,r)
  a.good=r?.ok?(a.good||0)+1:a.good||0
  a.lastFailed=!r?.ok
  if(a.row||a.under)a.stepResult={ok:!!r?.ok,tool:op?.op||j.tool,to:op?.op==='go'&&typeof op.to==='string'?op.to:undefined,result:r?.result}
  if(r?.ok&&!watching.has(j.tool)){const t=orderOf(a);t.acted=(t.acted||0)+1}
  // The body has turned to it. Life lets the eyes settle there before the next question.
  if(j.look&&r?.ok)a.looked=j.look
  if(!r?.ok){a.trouble=(a.trouble||0)+1;if(!j.keep){a.jobs=[];a.fin=false;a.then=null}}
}
function work(s,n,a,k){
  if(a.job){
    if(a.job.ops?.some(o=>o.op==='hair')){settle(a,{ok:false,result:'Mirror step interrupted. Hair unchanged.'});return null}
    // It was interrupted, by a handshake for example. The same step goes on.
    if((a.job.again=(a.job.again||0)+1)>4){settle(a,{ok:false,result:'It was interrupted too often'});return null}
    return k.act(a.job.ops)
  }
  // A timed step whose moment came while the body was busy goes first.
  const step=a.due?.shift()??a.jobs?.shift()
  if(!step)return null
  if(step.do){
    let root=a;while(root.under)root=root.under
    // Work on the list stays open until its timed steps have really run.
    const id=a.kind==='task'&&a.row?'timed'+(s.jobId=(s.jobId||0)+1):undefined
    const scheduled=scheduleStep(s,n,step,{priority:!!root.must,channel:root.secret?n:'Room',id})
    if(scheduled!==undefined)a.unkept=true  // Its moment belongs to this order, not to the next one.
    if(scheduled===null&&id){
      const {timing}=timedStep(step),when=timing.at?'at '+timing.at:timing.when?'when '+timing.when:'in '+timing.in+' seconds'
      ;(a.timed??=[]).push({id,do:step.do})
      note(a,'- '+step.do+': set for later, '+text(when,80)+'. Not done yet.')
      return k.wait(.02)
    }
    if(scheduled!==undefined){
      a.job={text:step.do,tool:step.do,ops:[]}
      settle(a,{ok:!scheduled,result:scheduled||'Timed step registered.'},s)
      return k.wait(.02)
    }
  }
  const j=step.do?compile(s,n,step):step
  if(step.do)j.tool=step.do
  if(step.do)j.step=step
  const open={cook:'cooking',computer:'building',garden:'gardening',draw:'sketching'}[j.begin?.kind]
  if(j.write||j.ask||j.begin&&!open)a.unkept=true
  else if(open)a[open]=true  // Until the engine's own result of the pot, the machine, the bed or the picture is in.
  if(j.expression)return {expression:j.expression,wait:.6}
  if(j.show&&!j.say&&!j.ask)return note(a,j.show.express?.length?'- answered with face or hands, without words':'- said nothing'),{show:j.show,wait:.6}
  if(j.say){
    const t=orderOf(a);t.voiced=(t.voiced||0)+1;t.voicedLast=j.say
    return note(a,'- said: “'+j.say+'”'),{tell:j.say,show:j.show,wait:.9}
  }
  if(j.write){a.recorded=true;return note(a,'- wrote in the notebook: '+j.write),{write:j.write,wait:1.2}}
  if(j.wait){a.recorded=true;receipt(a,step,{ok:true,result:'waited'});return note(a,'- waited '+j.wait+' seconds'),{wait:j.wait}}
  if(j.ask)return note(a,'- asked '+j.who+': “'+j.ask+'”'),{ask:j.ask,who:j.who,show:j.show,wait:1}
  if(j.begin)return {begin:j.begin}
  if(j.mirror)s.cast[n].rackOpen=true
  if(j.wardrobe){const r=wardrobeAction(s,n,j.wardrobe);j.bad=!r.ok;j.result=r.text}
  if(j.wear&&outfits.includes(j.wear)){
    j.tool??='wear'
    const c=s.cast[n]
    const reason=outfitRefusal(n,c.look,j.wear)
    if(reason){j.bad=true;j.result=reason}
    else{
      c.look={...c.look,outfit:j.wear,wear:null}
      s.castRev=(s.castRev||0)+1
    }
  }
  if(!j.ops.length){a.job=j;settle(a,{ok:!j.bad,result:j.result||'done'});return k.wait(.2)}
  if(j.endless)a.endless=true
  a.job=j
  return k.act(j.ops)
}

// ---------- Building outside ----------
export const SITE=24,SIZES=[40,32,24]
// Free ground for a new project, close to where the resident is.
export function siteFor(s,p,sizes=[SITE],keepTrees=false){
  for(const n of sizes){const r=freeGround(s,p,n,n,keepTrees);if(r)return r}
  return null
}
export function freeGround(s,p,W,D,keepTrees=false){
  const from=zone(p)==='out'?p:makers,near=(x,z)=>Math.hypot((x+W/2)*B-from.x,(z+D/2)*B-from.z)
  // Search neighbouring ground first. Far plots cost nothing on a typical request.
  function* spots(){
    const edge=Math.floor((land.edge-1)/B),cx=Math.round((from.x/B-W/2)/4)*4,cz=Math.round((from.z/B-D/2)/4)*4
    for(let r=16;r<=edge*2+32;r+=32){
      const band=[]
      for(let x=Math.max(-edge+edge%4,cx-r);x<=Math.min(edge-W,cx+r);x+=4)
        for(let z=Math.max(-edge+edge%4,cz-r);z<=Math.min(edge-D,cz+r);z+=4){
          if(Math.max(Math.abs(x-cx),Math.abs(z-cz))<=r-32)continue
          band.push([near(x,z),x,z])
        }
      yield* band.sort((a,b)=>a[0]-b[0])
    }
  }
  // The flag stays reachable, so a building goes next to it and never around it.
  const fx=s.flag?s.flag.x/B:1e9,fz=s.flag?s.flag.z/B:1e9
  const wall=(x,z)=>{const why=reserved(s,x,z);return why&&why!=='a tree'}
  for(const [,x,z] of spots()){
    if(onArena(s,(x+W/2)*B,(z+D/2)*B,W*B/2,D*B/2))continue
    if(fx>x-3&&fx<x+W+3&&fz>z-3&&fz<z+D+3)continue
    if(s.grid.makes.some(m=>x<m.x+m.w+2&&x+W+2>m.x&&z<m.z+m.d+2&&z+D+2>m.z))continue
    let bad=false
    for(let i=0;i<=W&&!bad;i+=3)for(let j=0;j<=D&&!bad;j+=3)bad=!!wall(x+i,z+j)||!!cell(s,x+i,0,z+j)
    if(!bad&&formsIn(s,{x0:x*B,x1:(x+W)*B,y0:-1,y1:40,z0:z*B,z1:(z+D)*B}).length)bad=true
    if(!bad&&(!keepTrees||!clearing(s,{x,z,w:W,d:D}).length))return {x,z,w:W,d:D}
  }
  return null
}
// Trees on the building ground are cut down first.
export function clearing(s,m){
  const out=[]
  trees.forEach((t,i)=>{if(!treeHidden(s,i)&&t.x>m.x*B-.8&&t.x<(m.x+m.w)*B+.8&&t.z>m.z*B-.8&&t.z<(m.z+m.d)*B+.8)out.push(i)})
  return out
}
const facing=v=>Math.max(0,dirNames.indexOf(v))
// One decided placement becomes a list of cells, lowest first.
// site-turn asks for the 701st cell to detect a refused range. Remember the
// range so later, smaller batches can satisfy it before the closing reading.
const refusedAreas=new WeakMap()
export function spread(m,r,limit=700){
  const lo=[0,1,2].map(i=>Math.min(r.from[i],r.to[i])),hi=[0,1,2].map(i=>Math.max(r.from[i],r.to[i])),out=[],top=[m.w-1,39,m.d-1]
  for(let y=Math.max(0,lo[1]);y<=Math.min(top[1],hi[1]);y++)for(let z=Math.max(0,lo[2]);z<=Math.min(top[2],hi[2]);z++)for(let i=Math.max(0,lo[0]);i<=Math.min(top[0],hi[0]);i++){
    const x=z%2?Math.min(top[0],hi[0])+Math.max(0,lo[0])-i:i
    // Hollow means walls all around, without floor and roof when it is taller than two.
    if(r.hollow&&x>lo[0]&&x<hi[0]&&z>lo[2]&&z<hi[2]&&!(hi[1]-lo[1]<2))continue
    out.push([m.x+x,y,m.z+z,r.kind||'',facing(r.facing),r.data|0])
    if(out.length===limit){
      if(limit===701){
        const ranges=refusedAreas.get(m)||[]
        if(!ranges.some(t=>String(t.from)===String(r.from)&&String(t.to)===String(r.to)&&t.kind===r.kind))
          refusedAreas.set(m,[...ranges.slice(-7),r])
      }
      return out
    }
  }
  return out.slice(0,limit)
}
// Plans often start one layer too high. A piece that touches nothing sinks until it rests on something.
export function ground(s,m,list,taken){
  const holds=(x,y,z)=>y<=0||[[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[0,-1,0],[0,1,0]].some(([a,b,c])=>taken.has((x+a)+','+(y+b)+','+(z+c)))
  let down=0;const low=Math.min(...list.map(c=>c[1]))
  while(down<low&&!list.some(([x,y,z])=>holds(x,y-down,z)))down++
  const out=down?list.map(([x,y,...r])=>[x,y-down,...r]):list
  for(const [x,y,z] of out)taken.add(x+','+y+','+z)
  return {list:out,down}
}
// What stands on the site, cut to the part that is in use, with rulers.
// A project title can describe an intention. Count the actual blockwork
// separately, without deciding what the builder meant to make.
function siteMetrics(s,m){
  let count=0,doors=0,glass=0,x0=m.w,x1=-1,z0=m.d,z1=-1,top=-1
  const overhead=new Set(),first=new Map(),blocks=[]
  index(s) // Bind the resident's own materials before testing their properties.
  for(const [key,[kind]] of Object.entries(s.grid.cells)){
    const [x,y,z]=key.split(',').map(Number)
    if(x<m.x||x>=m.x+m.w||z<m.z||z>=m.z+m.d)continue
    // Keep the same y, z, x legend order even if the wall was built backwards.
    const i=x-m.x,j=z-m.z,rank=(y*m.d+j)*m.w+i
    if(rank<(first.get(kind)??Infinity))first.set(kind,rank)
    x0=Math.min(x0,i);x1=Math.max(x1,i);z0=Math.min(z0,j);z1=Math.max(z1,j);top=Math.max(top,y)
    count++
    blocks.push([i,y,j,s.grid.cells[key]])
    if(kind==='door'||kind==='gate')doors++
    if(kinds[kind]?.clear||kind==='window'||kind==='pane')glass++
    if(y<4||!kinds[kind]?.solid)continue
    let gap=0
    while(gap<4&&!cell(s,x,y-gap-1,z))gap++
    if(gap===4)overhead.add(x+','+z)
  }
  const cells=(n,label)=>n+' '+label+'cell'+(n===1?'':'s')
  const measured=survey(s,m,blocks)
  const text=(measured?measured+' ':'')+'Block count '+count+(doors?', including '+cells(doors,'door or gate ')+' and '+cells(glass,'clear or window '):'')+
    '. Standing height of 4 blocks under cover in '+overhead.size+' column'+(overhead.size===1?'.':'s.')
  return {text,x0,x1,z0,z1,top,first}
}
export const siteReading=(s,m)=>siteMetrics(s,m).text

export function siteView(s,m){
  const {text,x0,x1,z0,z1,top,first}=siteMetrics(s,m)
  const view=programView.get(m)||''
  if(top<0)return view+(text.startsWith('Block count')?'':text)
  const used=[...first.keys()].sort((a,b)=>first.get(a)-first.get(b))
  const letters=Object.fromEntries([...used].map((k,i)=>[k,mapLetter(i)]))
  const rows=[];let last='',from=0
  const flush=y=>{if(last)rows.push('y '+(from===y-1?from:from+' to '+(y-1))+':\n'+last)}
  for(let y=0;y<=top;y++){
    const layer=[]
    for(let z=z0;z<=z1;z++){let t='';for(let x=x0;x<=x1;x++){const c=cell(s,m.x+x,y,m.z+z);t+=c?letters[c[0]]:'.'}layer.push('z'+z+' '+t)}
    const now=layer.join('\n')
    if(now!==last){flush(y);last=now;from=y}
  }
  flush(top+1)
  return view+text+'\nEach row runs from x '+x0+' to x '+x1+'.\n'+rows.join('\n')+'\n'+used.map(k=>letters[k]+' '+blockLabel(k)).join(', ')
}
// The free shapes on a site, in the same block units that place them.
export function shapesText(s,m){
  const list=formsIn(s,{x0:m.x*B,x1:(m.x+m.w)*B,y0:-1,y1:60,z0:m.z*B,z1:(m.z+m.d)*B});if(!list.length)return ''
  const n=v=>Math.round(v*10)/10
  return 'Free shapes that stand there: '+list.slice(-26).map(f=>{
    const pos=[n(f.x/B-m.x),n((f.y-f.h/2)/B),n(f.z/B-m.z)]
    const size=[n(f.w/B),n(f.h/B),n(f.d/B)]
    let turn=''
    if(f.turn||f.tilt||f.roll){
      // Source dimensions alone can conceal a short side after a quarter turn.
      const {lo,hi}=frameOf(f)
      turn=' turned '+[f.turn||0,f.tilt||0,f.roll||0].map(Math.round)+
        ' bounds x '+n(lo[0]/B-m.x)+'..'+n(hi[0]/B-m.x)+' z '+n(lo[2]/B-m.z)+'..'+n(hi[2]/B-m.z)
    }
    return f.id+' '+f.shape+' at ['+pos+'] size ['+size+']'+turn+' '+f.color+' '+f.mat
  }).join('; ')+'.'
}
export function powerText(s,m){
  const out=[]
  const parts=[]
  for(const key of index(s).parts){
    const [i,y,j]=spot(key),x=i-m.x,z=j-m.z
    if(x>=0&&x<m.w&&z>=0&&z<m.d&&y>=0&&y<40)parts.push([x,y,z])
  }
  for(const [x,y,z] of parts.sort((a,b)=>a[1]-b[1]||a[2]-b[2]||a[0]-b[0])){
    if(out.length===16)break
    const c=cell(s,m.x+x,y,m.z+z)
    if(c&&!['wire','battery'].includes(c[0]))out.push(c[0]+' ['+[x,y,z]+'] '+(c[0]==='door'?(c[2]?'open':'closed'):c[2]?'on':'off'))
  }
  if(!out.length)return !parts.length&&Object.keys(s.grid.cells).some(key=>{const [x,,z]=key.split(',').map(Number);return x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d})?'Working parts: none, no lever, motor or lamp.':''
  const dead=cutOff(s,m);return 'Working parts right now: '+out.join(', ')+'.'+(dead.length?' Without any power source: '+dead.slice(0,6).map(([k,...at])=>k+' ['+at+']').join(', ')+'.':'')
}
export const siteKinds={plain:buildings,all:palette,parts:new Set(palette.filter(k=>kinds[k].part))}

// ---------- Policies ----------
export function openPolicies(k){
  const {act,wait,done,down,stand,emptyHand,doing,others,visit,outside,record}=k
  const loose=p=>[...(down(p)?[{op:'stand'}]:[]),...(p.ground?[{op:'getup'}]:[]),...(p.ride?[{op:'off'}]:[])]
  return {
    // Anything at all: small steps, look at the result, next steps.
    task(s,n,a){
      a.jobs??=[];a.log??=[]
      const job=work(s,n,a,k)
      if(job)return job
      const lost=a.timed?.find(q=>!stillScheduled(s,q.id))
      if(lost){
        a.timed=a.timed.filter(q=>q!==lost)
        a.job={text:lost.do,tool:lost.do,ops:[]}
        settle(a,{ok:false,result:lost.why||'It was cancelled before its time came.'},s)
        return wait(.02)
      }
      if(a.then==='cannot')return {fail:a.reason||'It is not possible here'}
      if(a.timed?.length&&(a.then==='finished'||a.fin))return wait(.1)
      if(a.then||a.fin)return done
      return {need:'act'}
    },
    site(s,n,a){
      const p=s.people[n];a.jobs??=[];a.log??=[]
      if(p.held&&!a.job)return {fail:'Building needs a free right hand, and it holds the '+label(s,p.held)+'. Put it down first, then start again.'}
      let m=s.grid.makes.find(q=>q.id===a.make)
      if(!m){
        if(a.make)return {fail:'The building ground is gone'}
        const with_=a.mate&&doing(s,a.mate)
        if(a.guest&&with_?.kind==='site'){if(!with_.make)return wait(.6);a.make=with_.make;return wait(.1)}
        const old=a.join&&s.grid.makes.find(q=>q.id===a.join||q.name===a.join)
        if(old?.open){a.make=old.id;a.windowStart=old.turn;return wait(.1)}
        // A building of one's own, chosen by its name, is opened again as it stands.
        // Without a target the building of the same order is meant, unless new ground is asked for.
        let top=a;while(top.under)top=top.under
        const own=a.pick?s.grid.makes.find(q=>q.by===n&&siteKey(q)===a.pick):top!==a&&s.grid.makes.findLast(q=>q.by===n&&q.order===top.at&&Object.keys(s.grid.cells).some(key=>{const [x,,z]=key.split(',').map(Number);return x>=q.x&&x<q.x+q.w&&z>=q.z&&z<q.z+q.d}))
        if(own){
          if(!own.open){own.open=true;own.done=false;own.log.push('- Opened again.'+(a.pick?'':' It is your building for this task. Target new ground starts another one.'));s.heavy++}
          a.make=own.id;a.windowStart=own.turn
          return wait(.1)
        }
        if(a.join)return {fail:'That project is no longer open'}
        const spot=siteFor(s,s.flag&&(a.pick==='flag'||a.host)?s.flag:p,a.roomy?SIZES:[SITE],true)
        if(!spot)return {fail:'There is no free building ground left'}
        const id=(s.grid.makeId=(s.grid.makeId||0)+1);a.make=id
        s.grid.makes.push(m={id,name:'',by:n,at:Math.round(s.time),...spot,open:true,log:[],turn:0,idea:a.secret?'':a.idea||'',ask:a.ask||null,order:top.at});s.heavy++
        const earlier=s.grid.makes.filter(q=>q.by===n&&q!==m&&!q.open).slice(-3).map(siteKey)
        if(earlier.length)m.log.push('- This is new empty ground. '+earlier.join(', ')+' stand'+(earlier.length>1?'':'s')+' elsewhere and '+(earlier.length>1?'open':'opens')+' again with start outside build and that target.')
      }
      const middle_={x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},edge={x:middle_.x+(p.x>middle_.x?1:-1)*(m.w*B/2+.8),z:clamp(p.z,m.z*B,(m.z+m.d)*B)}
      if(!a.here){a.here=true;return act([...loose(p),{op:'go',to:edge,near:1.2,run:true}])}
      if(m.planBuild&&s.prints?.some(job=>job.make===m.planBuild))return wait(1)
      if(a.print){if((s.prints||[]).some(q=>q.id===a.print))return wait(1);a.print=null}
      const job=work(s,n,a,k),fresh=(a.lines||0)-(a.copied||0)
      if(fresh>0){m.log=[...m.log,...a.log.slice(-fresh)].slice(-24);a.copied=a.lines}
      if(job)return job
      // A failed placement or a disconnected circuit is evidence. Only work
      // ordered by the host must stay open for another decision about a fault.
      const closing=a.then==='finished'&&!m.done,dead=closing?cutOff(s,m):[]
      const empty=closing&&!(m.planBuild&&s.forms?.some(f=>f.make===m.planBuild))&&!Object.keys(s.grid.cells).some(key=>{
        const [x,,z]=key.split(',').map(Number)
        return x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d
      })&&!shapesText(s,m)
      const misses=closing?placements(a,s):[]
      if(closing&&a.incomplete){
        for(const range of refusedAreas.get(m)||[]){
          const gap=spread(m,range,Infinity).find(([x,y,z,k])=>(s.grid.cells[[x,y,z]]?.[0]||'')!==k)
          if(gap){
            const [x,y,z,k]=gap
            misses.push({x,y,z,k})
          }
        }
        refusedAreas.delete(m)
        a.incomplete=false
      }
      // An empty ground holds nobody. The task goes on, for example at the computer.
      if(closing&&empty&&a.under?.mine){
        a.left=true
        if(!others(s,n).some(k=>doing(s,k)?.make===m.id)){s.grid.makes=s.grid.makes.filter(q=>q!==m);s.heavy++}
        return {fail:'You left the ground empty, nothing was built there. The task is still open'}
      }
      if(closing&&(empty||dead.length||misses.length)){
        const reason=empty?'The site is empty.':dead.length?dead.slice(0,4).map(([k,...at])=>k+' ['+at+']').join(', ')+' can never work on the present circuit, no power source is connected.':missingText(m,misses,s)+' The site is not finished yet.'
        m.log.push('- '+reason)
        if(!a.must)return {fail:reason}
        a.then=null;a.incomplete=false;delete a.missing
      }
      a.title=m.name
      if(a.then==='finished'||m.done){
        if(!m.done){
          m.done=true;m.open=false;m.name||=text(a.name||(a.secret?'':a.idea),40)||'Something new'
          a.title=m.name;a.told='Closed “'+m.name+'”. '+siteReading(s,m)+' It can be changed later: start outside build with target '+siteKey(m)+'.';s.heavy++
          record(s,n,'site','finished “'+m.name+'” outside',{ask:a.ask||null})
        }
        return done
      }
      return {need:'site'}
    },
    invent(s,n,a){
      const p=s.people[n];a.jobs??=[];a.log??=[]
      const job=work(s,n,a,k)
      if(job)return job
      if(a.good){
        const t=s.things.find(t=>t.by===n&&t.at>=a.at-1&&t.name===a.title)
        a.told='Made “'+a.title+'”. '+(t&&[p.held,p.heldLeft].includes(t.id)?'In your hand. ':'')+(t?.does||[]).join(', ')
        record(s,n,'invent','made “'+a.title+'”',{ask:a.ask||null});return done
      }
      if(p.held)return {fail:'The right hand is occupied: '+label(s,p.held)+'. Put it down first, then start again.'}
      if(a.then==='give up')return {fail:'No working design'}
      if(!a.moved&&(p.seated||p.ride||p.ground)){a.moved=true;return act(loose(p))}
      // Small things come out of the machine in the Egg.
      if(!a.moved2&&dist(p,{x:0,z:0})<7&&dist(p,stations.fabricator[0])>.35){a.moved2=true;return act([{op:'station',target:'fabricator'}])}
      return {need:'invent'}
    },
    football(s,n,a){
      const p=s.people[n];a.jobs??=[];a.log??=[]
      const t=s.soccer.teams
      if(!t[n]){const c=v=>Object.entries(t).filter(([o,x])=>x===v&&doing(s,o)?.kind==='football').length;t[n]=c('red')<=c('blue')?'red':'blue'}
      a.title='';a.team=t[n]
      if(p.held&&!a.job)return act([...loose(p),...emptyHand(p,a)])
      const job=work(s,n,a,k)
      if(job)return job
      if(a.then)return done
      if(dist(p,{x:pitch.x,z:pitch.z})>pitch.rx+6)return act([...loose(p),{op:'go',to:'pitch',near:4,run:true}])
      return {need:'play'}
    },
    outside(s,n,a){
      const to=a.pick
      return visit(s,n,a,[...loose(s.people[n]),{op:'go',to}],()=>whereText(s,n)+' Your destination was '+to+'.')
    }
  }
}
// Football as one player sees it: distances and sides, nothing else.
export function playText(s,n){
  const p=s.people[n],b=s.items.football,team=s.soccer.teams[n]||'red',mine=landmarks[team+' goal'],theirs=landmarks[(team==='red'?'blue':'red')+' goal']
  const mates=[],rest=[]
  for(const o of Object.keys(s.people))if(o!==n&&!s.people[o].away&&s.minds[o]?.doing?.kind==='football')(s.soccer.teams[o]===team?mates:rest).push(o)
  if(!s.people.You.away&&dist(s.people.You,pitch)<14)mates.push('You')
  const row=(o,q)=>o+' '+metres(dist(p,q))+' '+side(p,q)
  const first=Object.keys(s.people).filter(o=>!s.people[o].away&&(o===n||mates.includes(o)||rest.includes(o))).sort((x,y)=>dist(s.people[x],b)-dist(s.people[y],b))[0]
  return {side:team,goal:team==='red'?'blue':'red',mates,where:'Score: red '+s.soccer.red+', blue '+s.soccer.blue+'. The ball is '+metres(dist(p,b))+' '+side(p,b)+', '+dist(b,theirs).toFixed(1)+' m from the goal you attack and '+dist(b,mine).toFixed(1)+' m from your own goal. Closest to the ball: '+(first===n?'you':first)+
    '. You are '+dist(p,theirs).toFixed(1)+' m from their goal. '+(mates.length?'In your team: '+mates.map(o=>row(o,s.people[o])).join(', ')+'. ':'You play alone in your team. ')+(rest.length?'Against you: '+rest.map(o=>row(o,s.people[o])).join(', ')+'.':'Nobody plays against you.')}
}
export function playJob(s,n,move){
  const team=s.soccer.teams[n]||'red',mine=team+' goal',theirs=(team==='red'?'blue':'red')+' goal'
  if(move.do==='shoot')return {text:'shot with power '+move.power,ops:[{op:'kick',to:theirs,power:move.power,lift:move.lift}],keep:true}
  if(move.do==='pass')return {text:'pass to '+move.to,ops:[{op:'kick',to:move.to,power:move.power,lift:2}],keep:true}
  if(move.do==='dribble')return {text:'dribble to '+move.towards,ops:[{op:'dribble',to:move.towards==='their goal'?theirs:move.towards==='our goal'?mine:'pitch',near:2.6}],keep:true}
  if(move.do==='defend')return {text:'guard the '+mine,ops:[{op:'guard',to:mine,seconds:move.seconds}],keep:true}
  const p=s.people[n],x=p.x+Math.sin(p.yaw)*move.forward+Math.cos(p.yaw)*move.right,z=p.z-Math.cos(p.yaw)*move.forward+Math.sin(p.yaw)*move.right
  return {text:'run to a free place',ops:[{op:'go',to:{x:clamp(x,pitch.x-pitch.rx,pitch.x+pitch.rx),z:clamp(z,pitch.z-pitch.rz,pitch.z+pitch.rz)},near:.4,run:true}],keep:true}
}
