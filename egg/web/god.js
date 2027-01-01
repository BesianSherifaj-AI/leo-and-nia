import {undoSession} from './block-history.js'
import {retireAddresses} from './messages.js'
import {furnitureHit,furnitureTop,handPlacement} from './item-placement.js'
import {itemDepth,itemHeight,itemWidth} from './item-spec.js'
import {clampWood,freePiece,releaseWood} from './world/bench.js'
import {arenaSpace} from './arenaSite.js'
import {isMachine} from './circuits.js'
import {printLines} from './garmentState.js'
// Everything the host may do to the world. One function per command, all plain state changes,
// so the panel, a test and a future remote control use the same way in.
import {halt,housing,owner,snapPose,ungrip} from './engine.js'
import {addResident,removeResident,look,voice,checkName} from './cast.js'
import {catalog} from './agenda.js'
import {goalFor,activityRequest} from './life.js'
import {quick} from './orders.js'
import {hostStop} from './orderbook.js'
import {bounds,denied,bump} from './locks.js'
import {recordCells,cellLock,kinds,place,dig,digCells,press,put,cell,floorAt,canPlace,freshGrid,B,middle} from './grid.js'
import {gadgets,sets,machines,stamp,spawnSet,spawnThing,characters} from './kits.js'
import {consoleTableLayout} from './world/console-props.js'
import {removeThing,useThing,whereIs} from './open.js'
import {landmarks,land,weathers,moods,homes,onArena,surfaces} from './places.js'
import {addForm,dropForm,checkForm} from './forms.js'
import {formTools,clearSite,startPrint,storeAt} from './store.js'
import {hostDesk} from './deskedit.js'
import {runComputer,showProgram} from './deskprogram.js'
import {program as chipProgram,describe,settleDesign} from './chips.js'
import {freeGround} from './agent.js'
import {zone} from './nav.js'
import {worldData} from './agenda.js'
import {motionSettings} from './eye-memory.js'
import {paceValue} from './pace.js'
import {clockStamp,timeStep} from './clock.js'
import {settingsObject} from './settings-transaction.js'
import {powerKeys,validateSettingsPatch} from './settings-validation.js'
import {archiveDrawing,clearDrawing,showDrawing} from './activities.js'
import {boardSegment} from './board.js'
import {layers,ownerInk,visibleInk} from './strokes.js'
import {msg} from './lang.js'

import {addressed,called,calledLater,doubtfulAddress,withoutAddress,stopping,stopTargets,calledOnOwnLine,spokenTarget,haltNames,groupCalls,laterCalls} from './spoken.js'

const num=(v,a,b,d)=>Number.isFinite(Number(v))&&v!==null&&v!==''?Math.max(a,Math.min(b,Number(v))):d
const line=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const halting=/^\W*(?:(?:please|hey|ok(?:ay)?|now|both|everyone|everybody|all|you|guys|of|two)\W+)*(?:stop|wait|freeze|pause|halt|hold on|enough|ndalo?|ndaluni|prit|mjaft)\b\W*(?:please|now|right now)?[.!\s]*$/i
export const settings={
  motion:v=>motionSettings({settings:{motion:v}}),
  auto:Boolean,approve:Boolean,voice:Boolean,names:Boolean,bubbles:Boolean,captions:Boolean,
  bodies:v=>v==='simple'?'simple':'real',
  hidePlace:Boolean,gather:Boolean,figures:Boolean,thoughts:Boolean,freeEnergy:Boolean,
  powers:v=>Object.fromEntries(powerKeys.map(k=>[k,typeof v?.[k]==='boolean'?v[k]:true])),
  manner:v=>v==='ask'?'ask':'order',wishes:v=>v==='always'?'always':'free',printer:v=>num(v,.2,12,1),memory:v=>Math.round(num(v,0,100,0)),
  chatty:v=>num(v,0,3,1),poll:v=>Math.round(num(v,0,60,0)),speed:v=>num(v,.1,10,1),book:v=>Math.round(num(v,300,12000,2400)),heat:v=>num(v,.3,2,1),
  language:v=>line(v,24),title:v=>line(v,60),
  goal:v=>({label:line(v?.label,60),target:num(v?.target,1,1e6,1),now:num(v?.now,0,1e6,0),mode:v?.mode==='manual'?'manual':'builds'})
}

const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const worldKeys=Object.keys(settings).filter(k=>k!=='speed')
const skyDerived=['seenHour','sun','moon','lst','rise','set','lat','planets','light']

function settingValue(s,k){
  return settings[k](s.settings[k]??(k==='captions'?true:undefined))
}
export function worldSettings(s){
  return Object.fromEntries(worldKeys.map(k=>[k,settingValue(s,k)]))
}
export function skySettings(sky,time,scope){
  const result={hour:sky.hour,rate:sky.rate??1,sync:!!sky.sync,weather:sky.weather??'clear',
    stay:(sky.until||0)-time>1e8,until:sky.until||0,lights:sky.lights??'day'}
  for(const key of skyDerived)if(Object.hasOwn(sky,key))result[key]=sky[key]
  if(scope)result.telescope={az:scope.az,alt:scope.alt}
  return result
}

// Both paths use the same coercion. The legacy command retains its original
// handling of missing, invalid and out-of-range fields.
function skyPatch(s,a){
  const patch={}
  if(weathers.includes(a.weather)){
    patch.weather=a.weather;patch.until=s.time+(a.stay?1e9:240)
  }
  if(moods.includes(a.lights))patch.lights=a.lights
  if(a.sync!==undefined){patch.sync=!!a.sync;patch.seen=-99}
  if(Number.isFinite(a.hour)||Number.isFinite(a.rate))patch.sync=false
  if(Number.isFinite(a.hour))patch.hour=(a.hour+24)%24
  if(Number.isFinite(a.rate))patch.rate=num(a.rate,0,40,1)
  return patch
}

function prepareSky(s,patch){
  if(patch.sync===true&&('hour' in patch||'rate' in patch)||
    'stay' in patch&&!('weather' in patch)||patch.weather&&patch.weather!=='clear'&&!('stay' in patch))
    return {code:'dependency_conflict'}
  const before=skySettings(s.sky,s.time,s.scope),updates=skyPatch(s,patch)
  if('hour' in updates&&updates.hour<0)updates.hour+=24
  const sky={...s.sky,...updates},scope=s.scope&&{...s.scope}
  const refresh='hour' in updates||'rate' in updates||'sync' in updates
  if(refresh){
    sky.seen=-Infinity
    timeStep({...s,sky,scope},0)
  }
  const after=skySettings(sky,s.time,scope)
  const keys=new Set([...Object.keys(patch),...Object.keys(after).filter(k=>!equal(after[k],before[k]))])
  if('weather' in patch){keys.add('until');keys.add('stay')}
  if(refresh)for(const key of ['hour','sync',...skyDerived])keys.add(key)
  if(equal(before,after))return {keys:[...keys]}
  return {keys:[...keys],commit(){
    s.sky=sky
    if(scope&&s.scope)Object.assign(s.scope,scope)
    if(after.lights!==before.lights)s.heavy++
  }}
}

const literalName=name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')

export function god(s,life){
  const crew=()=>Object.keys(s.minds),is=n=>Object.hasOwn(s.minds,n),need=n=>{if(!is(n))throw Error('Choose a resident first.');return n}
  const cast=()=>{s.castRev=(s.castRev||0)+1}
  const spotIn=v=>{
    if(typeof v==='string'){const n=whereIs(s,'You',v);if(!n)throw Error('I do not know where “'+v+'” is.');v={x:n.x,z:n.z}}
    const x=num(v?.x,-Infinity,Infinity,NaN),z=num(v?.z,-Infinity,Infinity,NaN)
    if(!Number.isFinite(x+z))throw Error('Choose a place first.')
    if(Math.hypot(x,z)>land.edge)throw Error('Choose a spot within '+land.edge+' m of the Egg.')
    return {x,z,y:num(v?.y,0,30,0)}
  }
  // ---------- Talking ----------
  const named=text=>addressed(text,crew()).names
  // Room words that open by naming nobody: "Sit down. Nia, come here." Nia hears them, and so does the resident
  // chosen in the list, who the first sentence may be for.
  const laterNamed=(text,to)=>{const later=to==='everyone'?[]:calledLater(text,crew());return later.length&&is(to)?[to,...later.filter(n=>n!==to)]:later}
  // A Stop must be a complete instruction. Skip leading addresses before
  // splitting, so the "and" in "Leo and Nia" belongs to the address.
  function stopOrder(text){
    const pure=stopping(text,crew())
    if(pure?.only&&!text.includes('?'))return {address:text,names:stopTargets(text,crew(),pure).names}
    const people=crew(),body=withoutAddress(text,people)
    // A trailing list also owns its "and". Match only actual residents,
    // before considering the next instruction, never names across sentences.
    if(people.length>1&&/(?:\band\b|\bdhe\b|&|,)/i.test(body)){
      const name='(?:'+people.map(literalName).join('|')+')'
      const group=new RegExp('^([^.!?;]+?)[,\\s]+('+name+'(?:\\s*(?:,|&|\\band\\b|\\bdhe\\b)\\s*'+name+')+)(?:,? please)?(?=[.!;]|$|,?\\s+(?:and|then)\\s+)','iu').exec(body)
      if(group&&(hostStop('',group[1])||halting.test(group[1]))&&!named(text.slice(0,text.length-body.length)).length){
        const after=body.slice(group[0].length).replace(/^(?:[.!;]+\s*|,?\s+(?:and(?: then)?|then)\s+)/i,'')
        return {address:group[0],names:named(group[2]),after:after||undefined}
      }
    }
    const pair=/^([^.!?;]+?)(?:[.!;]+\s*|,?\s+(?:and(?: then)?|then)\s+)([^.!?;\s].*)$/i.exec(body)
    const address=pair?text.slice(0,text.length-body.length+pair[1].length):text
    if(address.includes('?'))return
    const names=named(address)
    let command=withoutAddress(address,names)
    // "Stop, Nia!" addresses Nia just as "Nia, stop!" does.
    if(names.length===1)command=command.replace(new RegExp('[,\\s]+'+literalName(names[0])+'(?:,? please)?[.!]*$','iu'),'')
    if(hostStop('',command)||halting.test(command))return {address,names,after:pair?.[2]}
  }
  let spoke=null
  // Who should answer when nobody is named: the one the host is talking with, then somebody free.
  function listener(){
    if(spoke&&is(spoke.n)&&s.time-spoke.at<75)return spoke.n
    const cost=n=>{const a=s.minds[n].doing;return (s.people[n].asleep?50:0)+(a?catalog[a.kind].light?3:12:0)+(s.minds[n].tasks.some(t=>t.must&&t.status==='active')?30:0)+Math.max(0,20-(s.time-(s.people[n].quiet||0)))/10}
    return crew().sort((a,b)=>cost(a)-cost(b))[0]
  }
  const hostLine=(channel,text,to)=>({id:s.session+'-'+(++s.serial),channel,from:'You',text,to,at:Math.round(s.time*100)/100,displayClock:clockStamp(s),date:new Date().toISOString()})
  function sharedPicture(members,instruction){
    if(members.length<2||!/\b(?:together|joint(?:ly)?|shared|same picture|one picture)\b/i.test(instruction)||!/\b(?:draw\w*|paint\w*|sketch\w*|picture|reproduce|copy|chart|easel)\b/i.test(instruction))return
    const id=++s.serial
    s.drawingOrders??={}
    s.drawingOrders[id]={members:[...members].sort(),consent:{}}
    return id
  }
  function chat(channel,raw,to,awake,manual=false,manner=s.settings.manner){
    if(manner?.spoken)return heard(channel,raw,to,awake,manner)
    if(typeof manner!=='string')manner=s.settings.manner
    const text=line(raw,1800)
    if(!text||channel!=='Room'&&!is(channel)||channel==='Room'&&to&&!['everyone','anyone'].includes(to)&&!is(to))
      return 'Message not sent. Check the text and recipient.'
    const asking=manner==='ask',stop=!asking&&stopOrder(text),afterStop=stop?.after
    const address=stop?.address||text
    let names=stop?.names||(channel==='Room'||manual?named(text):[])
    if(channel==='Room'&&!manual&&!stop&&!names.length)names=laterNamed(text,to)
    const all=channel==='Room'&&(to==='everyone'&&(!manual&&!stop||!names.length)||addressed(address,crew()).all)
    const selected=channel!=='Room'?channel:(manual||stop)&&is(to)?to:null
    const targets=selected?[selected]:all?crew():names.length?names:is(to)?[to]:null
    s.drafts[channel]=''
    if(!crew().length){s.chat.push(hostLine(channel,text));return manual?'Chat only. No residents are here.':undefined}
    const list=targets||(stop?crew():[listener()])
    s.chat.push(hostLine(channel,text,channel!=='Room'||all&&!selected?undefined:list.length===crew().length&&list.length>1?undefined:list.join(', ')))
    if(s.chat.length>900)s.chat.splice(0,100)
    if(manual&&asking)return 'Ask recorded in chat only. Mind is offline. Connect a model and send again for a reply.'
    if((manual||stop)&&selected&&names.length&&(!addressed(address,crew()).all||channel==='Room')&&(names.length!==1||names[0]!==selected))
      return 'Chat only. The recipient and the address disagree. Check both before sending an order.'
    if(!manual&&list.length===1)spoke={n:list[0],at:s.time}
    if(stop){
      const nextNames=afterStop?named(afterStop):[]
      const mismatch=nextNames.length&&(nextNames.length!==list.length||nextNames.some(n=>!list.includes(n)))
      list.forEach((n,i)=>{
        life.stop(n,afterStop&&!mismatch&&!manual?4:45)
        if(!manual&&!afterStop&&i<2)life.express(n,'paused',{},null,channel)
      })
      if(!afterStop)return manual?'Stopped · '+list.join(', '):undefined
      if(mismatch)return 'Stopped · '+list.join(', ')+'. Check the recipient of the next order.'
    }
    // Without a model only complete built-in orders may run.
    if(manual){
      const command=afterStop||withoutAddress(text,channel!=='Room'?[channel]:names)
      const orders=list.map(n=>quick(s,n,command))
      if(afterStop&&orders.some(o=>!o))return 'Stopped · '+list.join(', ')+'. The next order needs a connected model.'
      if(orders.some(o=>!o))return 'Chat only. Try “walk two steps forward”, “turn right” or “jump”. Ask needs a connected model.'
      const accepted=list.filter((n,i)=>life.act(n,orders[i].steps)!==false)
      if(!accepted.length)return 'Order could not start. Check the resident panel.'
      if(accepted.length<list.length)return 'Only accepted by '+accepted.join(', ')+'. Check the other resident panels.'
      if(accepted.length===1&&channel==='Room')spoke={n:accepted[0],at:s.time}
      return 'Order sent · '+accepted.join(', ')
    }
    const instruction=afterStop||text
    const sharedOrder=awake&&channel==='Room'&&!asking?sharedPicture(list,instruction):undefined
    list.forEach((n,i)=>{
      if(awake)return life.hear(n,channel,instruction,all?'everyone':list.length>1?list.join(' and '):undefined,undefined,undefined,sharedOrder?{manner,sharedOrder}:manner)
      if(asking)return life.converse(n,channel,instruction)
      // Without a model only plain orders are understood, and the answers are ready-made lines.
      const fast=quick(s,n,instruction),wish=fast?null:activityRequest(instruction)
      if(fast){life.act(n,fast.steps);if(i<2)life.express(n,'okay',{},null,channel)}
      else if(wish)life.direct(n,goalFor(wish.kind,wish.idea,{host:true,secret:channel!=='Room'}))
      else life.converse(n,channel,instruction)
    })
  }

  function heard(channel,raw,to,awake,extra){
    const text=line(raw,1800)
    if(!text||channel!=='Room'&&!is(channel)||channel==='Room'&&to&&!['everyone','anyone'].includes(to)&&!is(to))return undefined
    const names=crew(),stop=stopping(text,names,{misheard:true})
    const pair=stop&&!stop.only&&stopOrder(text)
    const address=stop?.only?stopTargets(text,names,stop):pair?.names.length?{names:pair.names,all:addressed(pair.address,names).all}:
      called(text,names,!!extra.unsure,channel==='Room'&&is(to)?to:undefined)
    // Doubtful words add no audience to the chosen resident.
    if(channel==='Room'&&!stop&&!address.names.length&&!(extra.unsure&&is(to)))address.names=laterNamed(text,to)
    const result=(did,who,stopped)=>({ref:extra.ref,did,who,unsure:!!extra.unsure,...(stopped?.length?{stopped}:{})})
    const who=channel!=='Room'?[channel]:address.names.length?address.names:is(to)?[to]:stop||to==='everyone'?names:[listener()]
    const pushLine=(lineTo)=>{s.chat.push({...hostLine(channel,text,lineTo),spoken:true,...(extra.unsure?{unsure:true}:{})});if(s.chat.length>900)s.chat.splice(0,100)}
    if(!names.length)return result('empty',[])
    if(stop?.only){
      const stopped=address.names.length?address.names:channel!=='Room'?[channel]:is(to)?[to]:names
      for(const n of stopped)life.stop(n,45)
      if(awake)for(const n of stopped.slice(0,2))life.express(n,'paused',{},null,channel)
      pushLine(channel!=='Room'||address.all?undefined:stopped.length===names.length&&stopped.length>1?undefined:stopped.join(', '))
      if(stopped.length===1&&channel==='Room')spoke={n:stopped[0],at:s.time}
      return result('stopped',stopped)
    }
    // Recheck the address here even if a client missed it. A Stop still takes effect.
    // In a private box, words that begin with somebody else's name and call nobody are not sent either.
    const about=channel!=='Room'&&!extra.group&&!address.names.length&&address.opened&&address.opened!==channel?[address.opened]:[]
    // One private message is for its resident alone: calling anybody besides refuses it, as the client does. Only a
    // leg of "Private to everyone", marked as such by the client, may call several and must still call its own.
    // The one exception: the chosen resident alone is called, whole name, at the start of a later line of words that
    // were heard clearly and fit the limit uncut. Never for a Stop.
    const recovered=about.length>0&&!stop&&!extra.unsure&&calledOnOwnLine(raw,names,1800,channel)
    // The words as they came: a line of its own is a sentence of its own.
    const lines=String(raw).replace(/\s+/g,gap=>gap.includes('\n')?'\n':' ')
    // Whom the Stop in front names, not whom a later sentence calls. Naming nobody, it halts the owner of the box.
    const halts=!stop?[]:channel==='Room'?address.names:pair?.names.length?pair.names:haltNames(text,names)
    const leg=extra.group&&channel!=='Room'?[...new Set([...halts,...groupCalls(lines,names,!!extra.unsure)])]:null
    const conflict=channel==='Room'?doubtfulAddress(names,to,extra.unsure,address.names):
      leg?leg.length>0&&!leg.includes(channel):address.names.length?address.names.length!==1||address.names[0]!==channel:about.length>0&&!recovered
    if(conflict){
      const stopped=stop?halts.length||channel==='Room'?halts:[channel]:[]
      // The leg of somebody who is not called must not take back the order that his own leg has just given to one who
      // is. That one is already halted.
      for(const n of stopped)if(!extra.group||!(s.minds[n].stoppedUntil>s.time))life.stop(n,4)
      // Without a Stop a single private message names everybody it calls, also in a later sentence.
      const calls=channel!=='Room'&&!extra.group&&!stop?spokenTarget(lines,{names,to:channel,secret:true,unsure:!!extra.unsure}):{}
      return result('refused',calls.refused==='private'?calls.said:leg||(address.names.length?address.names:about),stopped)
    }
    if(pair?.after&&pair.names.length){
      const next=named(pair.after)
      if(leg&&next.length)for(const n of laterCalls(pair.after,names))if(!next.includes(n))next.push(n)
      if(next.length&&(extra.group&&channel!=='Room'?!next.includes(channel):next.length!==who.length||next.some(n=>!who.includes(n)))){
        const stopped=leg?who.filter(n=>halts.includes(n)):who
        for(const n of stopped)life.stop(n,45)
        return result('refused',next,stopped)
      }
    }
    // A leg of somebody called only behind the Stop is not halted by it.
    const stopped=!stop?[]:leg&&halts.length?who.filter(n=>halts.includes(n)):who
    // The client's own rule on the words as they came: somebody else called on a line of his own, or after the order
    // that follows a Stop. The Stop still takes effect.
    if(channel!=='Room'&&!extra.group){
      const {refused,said}=spokenTarget(lines,{names,to:channel,secret:true,unsure:!!extra.unsure})
      if(refused==='private'){for(const n of stopped)life.stop(n,45);return result('refused',said,stopped)}
    }
    for(const n of stopped)life.stop(n,4)
    const all=address.all||channel==='Room'&&!address.names.length&&to==='everyone'
    if(!awake)return result('offline',[],stopped)
    const lineTo=channel!=='Room'||all?undefined:who.length===names.length&&who.length>1?undefined:who.join(', ')
    pushLine(lineTo)
    if(who.length===1&&channel==='Room')spoke={n:who[0],at:s.time}
    const label=all?'everyone':who.length>1?who.join(' and '):undefined
    // The note stands beside the words, not in them: the words become the name of the task.
    const manner=extra.manner??s.settings.manner,sharedOrder=channel==='Room'&&manner!=='ask'?sharedPicture(who,pair?.after||text):undefined
    for(const n of who)life.hear(n,channel,text,extra.unsure?(label||'you')+' (spoken, not heard clearly)':label,undefined,undefined,{spoken:true,manner,sharedOrder})
    return result('sent',who,stopped)
  }

  // ---------- Residents ----------
  function add(o={}){
    const many=Math.round(num(o.count,1,29,1)),made=[]
    for(let i=0;i<many;i++){
      let {name,persona}=o
      if(!name||many>1){const free=characters.filter(c=>!s.people[c[0]]);const c=free[Math.floor(Math.random()*free.length)];if(!c)throw Error('No more names are ready. Type one.');[name,persona]=[c[0],many>1||!persona?c[1]:persona]}
      const n=addResident(s,name,{look:o.look,voice:o.voice,persona,at:o.at?spotIn(o.at):undefined},housing(s));life.welcome(n);made.push(n)
    }
    cast();return made
  }
  function drop(n){
    need(n)
    if(crew().length<2)throw Error('Somebody has to live here.')
    life.cancel(n)
    removeResident(s,n,housing(s))
    retireAddresses(s)
    life.forget(n)
    cast()
  }
  function rename(old,raw){
    need(old);const name=checkName(s,raw);life.cancel(old);halt(s,old)
    // Change addresses and ownership, never the text of a message or note.
    const swap=v=>v===old?name:Array.isArray(v)?(typeof v[0]==='number'?v:v.map(swap)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k===old?name:k,k==='text'&&typeof x==='string'?x:swap(x)])):v
    for(const k of ['people','minds','cast','skills','drafts','hoops','game','chat','messages','calls','phones','gallery','album','world','history','events','credits','bonds','things','notes2','soccer','requests','forms','locks','plans','bin','preview'])if(s[k])s[k]=swap(s[k])
    s.grid.makes=swap(s.grid.makes)
    life.forget(old);life.welcome(name);bump(s);s.formRev=(s.formRev||0)+1;s.heavy++;s.thingRev=(s.thingRev||0)+1;cast();return name
  }
  function edit(n,o={}){
    need(n);const c=s.cast[n]
    if(o.look){
      c.look=look({...c.look,...o.look,...('outfit' in o.look&&!('wear' in o.look)?{wear:null}:{})})
      printLines(s,c.look)
    }
    if(o.voice)c.voice=voice({...c.voice,...o.voice})
    for(const k of ['feeling','goal'])if(o[k]!==undefined)s.minds[n][k]=line(o[k],k==='goal'?160:60)
    if(o.feeling!==undefined){const m=s.minds[n];if(m.feeling)m.hostFeeling=m.feeling;else delete m.hostFeeling}
    if(o.food!==undefined&&s.people[n].sense)s.people[n].sense.food=num(o.food,0,100,80)
    if(o.persona!==undefined)c.persona=line(o.persona,400)
    const m=s.minds[n]
    if(o.pace!==undefined)m.pace=paceValue(o.pace)
    if(o.guidance!==undefined)m.guidance=String(o.guidance).slice(0,800)
    for(const k of ['initiative','vision','hearing'])if(o[k]!==undefined)m[k]=!!o[k]
    if(o.heat!==undefined)m.heat=num(o.heat,.3,2,1)
    if(o.mood)for(const k of Object.keys(m.mood))if(o.mood[k]!==undefined)m.mood[k]=num(o.mood[k],0,100,m.mood[k])
    cast()
  }
  // Pick somebody up and put them down somewhere else.
  function teleport(n,to){
    if(n!=='You')need(n)
    const at=spotIn(to),p=s.people[n];halt(s,n)
    const free=housing(s).free(at)
    const t=s.things.find(t=>t.rider===n);if(t)t.rider=null
    Object.assign(p,{x:free.x,z:free.z,y:floorAt(s,free.x,free.z,num(to?.y,0,30,0)),ride:null,ground:false,asleep:false,crouch:0,seated:false,sitProgress:0,seatAnchor:null,seatContact:null,air:false,vy:0,away:false})
    delete p.feet;delete p.lower
    // Hands and whatever they hold come along.
    snapPose(s,n)
    if(n!=='You'&&s.minds[n].doing){s.minds[n].doing.sent=undefined;s.minds[n].doing.here=false}
  }
  function releaseItem(id){
    const o=owner(s,id);if(!o)return
    const p=s.people[o]
    for(const k of ['held','heldLeft','belt','pocket'])if(p[k]===id)ungrip(s,p,k)
    snapPose(s,o)
  }
  function give(n,id){
    const p=s.people[n==='You'?n:need(n)],b=s.items[id];if(!b)throw Error('That cannot be held.')
    if(id==='cube'&&p.heldLeft&&p.heldLeft!==id)throw Error('The cube needs both hands free.')
    releaseItem(id);freePiece(s,id)
    if(p.held){const old=ungrip(s,p);if(old)Object.assign(old,{vx:0,vy:0,vz:0})}
    p.held=id
    if(id==='cube')p.brace='left'
    snapPose(s,n)
  }

  // ---------- The world ----------
  const cube=v=>{const c=[0,1,2].map(i=>Math.round(Number(v?.[i])));if(!c.every(Number.isInteger))throw Error('Choose a cell first.');return c}
  // Every change by hand can be taken back, as long as nobody else changed the same cell since.
  const journal=[],future=[],copy=c=>c?[...c]:null,same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null)
  const changedBuilding='The building has changed since it was stamped.'
  function track(work,make=false){
    const {result,before}=recordCells(s,work,make),rows=[]
    for(const [k,c] of before)if(make||!same(c,s.grid.cells[k]))rows.push([k,make?c:copy(c),copy(s.grid.cells[k])])
    if(rows.length){if(make&&result&&typeof result==='object'){rows.make=result;rows.stamped=rows.map(([k])=>s.grid.cells[k])}journal.push(rows);future.length=0}
    return result
  }
  function undo(redo=false){
    const from=redo?future:journal,to=redo?journal:future,rows=from.at(-1)
    if(!rows)throw Error(redo?'There is nothing to redo.':'There is nothing to undo. '+undoSession)
    if(rows.form){if(!dropForm(s,rows.form))throw Error('That form is missing or locked.');from.pop();return 1}
    if(rows.make||rows.removedMake){
      const stale=rows.make&&!redo&&(!s.grid.makes.includes(rows.make)||rows.some(([k],i)=>s.grid.cells[k]!==rows.stamped[i]))
      const removed=rows.removedMake
      if(stale||removed&&redo&&(!s.grid.makes.includes(removed)||rows.some(([k,was])=>s.grid.cells[k]!==was))){
        from.pop();throw Error(changedBuilding)
      }
      if(removed)replayRemoval(rows,redo)
      else replayStamp(rows,redo)
      to.push(from.pop());return rows.length
    }
    for(const [k] of rows){const why=cellLock(s,'You',...k.split(',').map(Number));if(why)throw Error(why)}
    for(const [k,was,then] of rows)if(redo?then:was){
      const [x,,z]=k.split(',').map(Number)
      if(onArena(s,x*.5+.25,z*.5+.25,.25))throw Error(arenaSpace(s))
    }
    for(const [k,was,then] of rows)if(same(s.grid.cells[k]?.[0],(redo?was:then)?.[0]))put(s,...k.split(',').map(Number),copy(redo?then:was))
    to.push(from.pop());return rows.length
  }
  function checkRemovalCell(x,y,z){
    const why=cellLock(s,'You',x,y,z);if(why)throw Error(why)
    const q=middle(x,y,z)
    for(const [n,p] of Object.entries(s.people))if(!p.away&&Math.abs(p.x-q.x)<B/2+.2&&Math.abs(p.z-q.z)<B/2+.2&&p.y<=q.y+B/2+.02&&p.y+1.7>q.y-B/2)throw Error(n==='You'?'You are standing there.':n+' is standing there.')
  }
  function replayRemoval(rows,redo){
    const m=rows.removedMake,at=rows.map(([k])=>k.split(',').map(Number))
    if(redo){
      for(const pos of at)checkRemovalCell(...pos)
      for(const pos of at)put(s,...pos,null)
      s.grid.makes=s.grid.makes.filter(row=>row!==m)
    }else{
      if(s.grid.makes.some(row=>row.id===m.id))throw Error('That building already exists.')
      const planned=new Map(rows),lookup=(x,y,z)=>cell(s,x,y,z)||planned.get([x,y,z].join(','))
      for(const [i,[,was]] of rows.entries()){
        // Piston heads are internal solid cells. Give them the same space check as a solid block.
        const why=canPlace(s,...at[i],was[0]==='head'?'wood':was[0],false,false,lookup)
        if(why)throw Error(why)
      }
      // Restoring the original cells also restores the identity used by the earlier stamp entry.
      for(const [i,[,was]] of rows.entries())put(s,...at[i],was)
      s.grid.makes.splice(rows.makeIndex,0,m)
    }
    s.heavy++
  }
  function replayStamp(rows,redo){
    const at=rows.map(([k])=>k.split(',').map(Number))
    if(redo){
      if(s.grid.makes.some(m=>m.id===rows.make.id))throw Error('That building already exists.')
      const planned=new Map(rows.map(([k,,then])=>[k,then]))
      const lookup=(x,y,z)=>cell(s,x,y,z)||planned.get([x,y,z].join(','))
      for(const [i,[,,then]] of rows.entries()){
        const why=canPlace(s,...at[i],then[0],false,false,lookup)
        if(why)throw Error(why)
      }
      for(const [i,[,,then]] of rows.entries())put(s,...at[i],copy(then))
      rows.stamped=rows.map(([k])=>s.grid.cells[k]);s.grid.makes.push(rows.make)
    }else{
      const removing=new Set(),previous=new Map(rows.filter(([,was])=>was).map(([k,was])=>[k,was]))
      for(const pos of at)for(const [x,y,z] of digCells(s,...pos)){
        removing.add([x,y,z].join(','))
        checkRemovalCell(x,y,z)
      }
      if(previous.size){
        const lookup=(x,y,z)=>{const k=[x,y,z].join(',');return previous.get(k)||(!removing.has(k)&&cell(s,x,y,z))}
        for(const [i,[,was]] of rows.entries())if(was){const why=canPlace(s,...at[i],was[0],false,true,lookup);if(why)throw Error(why)}
      }
      for(const pos of at.slice().reverse())dig(s,...pos)
      for(const [i,[,was]] of rows.entries())if(was)put(s,...at[i],was)
      s.grid.makes=s.grid.makes.filter(m=>m!==rows.make)
    }
    s.heavy++
  }
  const block=(what,...a)=>what==='press'||what==='make'?change(what,...a):['undo','redo'].includes(what)?void undo(what==='redo'):track(()=>change(what,...a))
  function checkLock(t){
    const why=denied(s,'You',bounds(s,t),t.id)
    if(why)throw Error(why)
  }
  function change(what,at,kind,dir,data){
    if(['clear','make'].includes(what)&&s.locks){
      if(s.locks.areas.length)throw Error('Unlock protected areas before clearing sites.')
      for(const f of s.forms||[])checkLock(f)
    }
    if(what==='clear'){future.length=0;s.grid={...freshGrid(),types:s.grid.types,fabricator:s.grid.fabricator};s.prints=[];if(s.forms?.length){s.forms=[];s.formRev=(s.formRev||0)+1}s.noteRev=(s.noteRev||0)+1;s.heavy++;s.blockRev=(s.blockRev||0)+1;return}
    if(what==='make'){
      const i=s.grid.makes.findIndex(m=>m.id===at);if(i<0)return
      const m=s.grid.makes[i],{before}=recordCells(s,()=>clearSite(s,m),true)
      if(!m.plan){const rows=[...before];rows.removedMake=m;rows.makeIndex=i;journal.push(rows)}
      future.length=0;s.prints=(s.prints||[]).filter(q=>q.make!==m.id);s.grid.makes.splice(i,1);s.heavy++;return
    }
    const [x,y,z]=cube(at)
    if(what==='tune'&&cellLock(s,'You',x,y,z))throw Error('This area is locked.')
    if(what==='place'){const why=place(s,x,y,z,kind,num(dir,0,5,0),num(data,0,99,0));if(why)throw Error(why)}
    else if(what==='fill'){
      // `kind` is the other corner here, `dir` the kind of block. The host may fill a lot at once.
      const [a,b,c]=cube(kind),lo=[Math.min(x,a),Math.min(y,b),Math.min(z,c)],hi=[Math.max(x,a),Math.max(y,b),Math.max(z,c)]
      if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>4000)throw Error('That is more than 4000 blocks at once.')
      let done=0;for(let j=lo[1];j<=hi[1];j++)for(let k=lo[2];k<=hi[2];k++)for(let i=lo[0];i<=hi[0];i++){if(dir==='air'){if(dig(s,i,j,k))done++}else if(!canPlace(s,i,j,k,dir)){place(s,i,j,k,dir,num(data,0,5,0));done++}}
      return done
    }
    else if(what==='dig')dig(s,x,y,z)
    else if(what==='press')return press(s,x,y,z)
    else if(what==='tune'){const c=cell(s,x,y,z);if(c){const next=[...c];if(dir!==undefined&&dir!==null)next[1]=num(dir,0,5,c[1]);if(data!==undefined&&data!==null)next[3]=num(data,0,99,c[3]);put(s,x,y,z,next)}}
  }
  // Lays a small thing on the furniture top under `p`, at the free spot nearest to where it was wanted.
  function layOn(t,p,dx,dz){
    const {box}=furnitureTop(s,p,.014),b=s.items[t.id],w=box.rx-itemWidth(t.id,b),d=box.rz-itemDepth(t.id,b),spots=[],gap=.04
    const nx=Math.floor(w/gap),nz=Math.floor(d/gap),inside=(v,m,r)=>Math.max(m-r,Math.min(m+r,v))
    if(w>=0&&d>=0){
      spots.push([inside(p.x+dx,box.x,w),inside(p.z+dz,box.z,d)])
      for(let i=-nx;i<=nx;i++)for(let k=-nz;k<=nz;k++)spots.push([box.x+i*gap,box.z+k*gap])
    }
    // Tall things that stand close together hide each other from the eyes of a resident.
    const crowded=(x,z)=>Object.entries(s.items).some(([id,q])=>id!==t.id&&!q.hidden&&Math.abs(q.y-box.top)<.4&&
      Math.hypot(q.x-x,q.z-z)<.05+.87*Math.max(itemHeight(id,q)??.12,itemHeight(t.id,b)))
    const far=([x,z])=>Math.hypot(x-p.x-dx,z-p.z-dz)
    for(const [x,z] of spots.sort((a,b)=>far(a)-far(b))){
      if(crowded(x,z))continue
      try{handPlacement(s,t.id,b,{x,y:box.top,z},true)}catch{continue}
      Object.assign(t,{x,y:box.top,z});return t
    }
    throw Error('There is not enough free room on top for the '+t.name+'. Clear some space or choose a bigger table.')
  }
  // The console stands exactly as its layout says, so that every socket and key can be reached. Without a
  // chosen place the bench is tried before the table: from its low top everything can be reached on foot.
  function spawnConsole(design,at){
    const p=at==null?null:spotIn(at),hit=p&&at.support&&furnitureTop(s,p,.014)
    if(p&&!hit)throw Error('Click the top of a table for the '+design.name.toLowerCase()+'.')
    let lock=''
    const tops=hit?[hit.box]:[surfaces.bench,surfaces.table]
    for(const top of tops){
      try{
        const set=top===surfaces.table?{...design,pieces:consoleTableLayout}:design
        return spawnSet(s,set,(t,dx,dz)=>{
          const x=top.x+dx,z=top.z+dz,b=s.items[t.id]
          if(Math.abs(dx)+b.half[0]>top.rx||Math.abs(dz)+b.half[2]>top.rz)throw Error('No room.')
          lock=denied(s,'You',bounds({},{...gadgets.block,x,y:top.top,z}));if(lock)throw Error(lock)
          handPlacement(s,t.id,b,{x,y:top.top,z},true)
          Object.assign(t,{x,y:top.top,z})
        },id=>removeThing(s,id))
      }catch{}
    }
    throw Error(hit&&lock||(hit?'The '+design.name.toLowerCase()+' does not fit here. Clear this table or choose a bigger one.':'No table or bench has room for the '+design.name.toLowerCase()+'. Clear one first.'))
  }
  function spawnOnTop(design,at){
    if(design.console)return spawnConsole(design,at)
    const p=spotIn(at),top=at?.support&&furnitureHit(s,p,{y:1})
    if(!top&&design.pieces)throw Error('Click the top of a table for the '+design.name.toLowerCase()+'.')
    if(!top)return null
    const lock=denied(s,'You',bounds({},{...gadgets.block,...p}));if(lock)throw Error(lock)
    const drop=id=>removeThing(s,id)
    if(!design.pieces){
      const t=spawnThing(s,design,p)
      try{return layOn(t,top,0,0)}catch(e){drop(t.id);throw e}
    }
    // The block first, then the tools beside where it really lies.
    let base
    return spawnSet(s,design,(t,dx,dz)=>{layOn(t,base||top,dx,dz);base??={x:t.x,y:t.y,z:t.z}},drop)
  }
  function thing(what,a,at){
    if(what==='spawn'){
      const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k)?o[k]:null,piece=own(sets,a)||own(gadgets,a)||s.things.find(t=>t.id===a)
      if(piece?.pieces||piece?.benchKind){const done=spawnOnTop(piece,at);if(done)return done}
      const design=typeof a==='string'?gadgets[a]||s.things.find(t=>t.id===a):a
      if(!design)throw Error('There is no such gadget.')
      const lock=denied(s,'You',bounds({},{...design,...spotIn(at)}));if(lock)throw Error(lock)
      const p=spotIn(at),big=design.size==='big'||design.size==='ride',free=housing(s).free(p)
      if(big&&Math.hypot(free.x,free.z)<land.shell+1.2)throw Error('That is too big for the room. Choose a place outside.')
      return spawnThing(s,design,{...free,y:floorAt(s,free.x,free.z,p.y||0)},0)
    }
    const t=s.things.find(t=>t.id===a);if(!t)throw Error('That gadget is gone.')
    if(['move','drop'].includes(what))checkLock(t)
    if(what==='clamp'||what==='unclamp'){const why=(what==='clamp'?clampWood:releaseWood)(s,a);if(why)throw Error(why)}
    else if(what==='drop'){for(const n of Object.keys(s.people))if(s.people[n].ride===a)halt(s,n);removeThing(s,a)}
    else if(what==='use')return useThing(s,t,'You',null,{random:()=>Math.random()})
    else if(what==='move'){
      const p=spotIn(at),machine=isMachine(t)
      const why=denied(s,'You',bounds({},{...t,...p}));if(why)throw Error(why)
      const support=at?.support&&!t.big&&!machine&&furnitureHit(s,p,{y:1})
      const y=support?support.y:floorAt(s,p.x,p.z,p.y||0)
      if(s.items[a])handPlacement(s,a,s.items[a],{...p,y},!!support,.25,()=>releaseItem(a))
      else releaseItem(a)
      freePiece(s,a)
      Object.assign(t,{x:p.x,z:p.z,y,...(machine?{v:2,speedMps:0}:{v:0})})
      resetPose(a)
      s.thingRev=(s.thingRev||0)+1
    }
    else if(what==='keep')t.keep=!!at
  }
  // Mechanics caches rigid bodies by device identity. A move invalidates only the pose.
  function resetPose(id){
    const devices=s.work?.devices,d=devices?.[id]
    if(d)devices[id]={...d,body:{},pose:{}}
  }
  function item(id,at){
    const b=s.items[id];if(!b)throw Error('There is no such thing.')
    const home=at==='home'
    if(home){const h=homes[id];if(!h)return;at={x:h[0],y:h[1],z:h[2]}}
    handPlacement(s,id,b,spotIn(at),at?.support,home?0:.3,()=>releaseItem(id))
    freePiece(s,id)
    if(home)delete b.handPlaced
    resetPose(id)
  }
  const page=id=>id==='garden'?s.boards.garden:s
  function board(what,id,a,b){
    const q=page(id)
    if(what==='speed'){s.drawSpeed=num(a,.25,3,1);return}
    if(what==='feature'){s.artShow=s.album.some(g=>g.id===a)?a:0;return}
    if(what==='wipe'){clearDrawing(q);s.heavy++}
    else if(what==='ink'){
      // The host draws as well. Points arrive as x, y pairs from 0 to 1.
      const pts=(Array.isArray(a)?a:[]).slice(0,400).map(p=>[num(p?.[0],0,1,0),num(p?.[1],0,1,0)]),color=/^#[0-9a-f]{6}$/i.test(b?.color)?b.color:'#2b2f36',width=num(b?.width,.002,.08,.01)
      const style=b?.style?String(b.style).slice(0,10):undefined
      const opacity=b?.opacity===undefined?undefined:num(b.opacity,0,1,1);if(opacity===0)throw Error(String(msg('Ink at 0 % cannot be seen. Raise the brush opacity.')))
      const layer=b?.layer===undefined?undefined:layers.includes(b.layer)?b.layer:'main'
      const row=[];for(let i=1;i<pts.length;i++)row.push(boardSegment(pts[i-1],pts[i],{color,width,style,opacity,layer,by:'You'}))
      if(q.lines.length+row.length>6000)throw Error('This board is full. Save or wipe it before adding ink.')
      // The residents' picture beneath keeps its name and its copy: a mark of the host is not part of it.
      if(row.length){if(!q.lines.some(l=>visibleInk(l)&&!ownerInk(l))){q.boardTitle=null;delete q.boardSaved;delete q.showOnReplace}q.lines=q.lines.concat(row);s.heavy++}
    }else if(what==='keep'){
      if(!q.lines.length)throw Error('This board is empty.')
      archiveDrawing(s,(q.artists||[])[0]||'You',q,{title:line(a,60),includeOwner:true})
    }else if(what==='show'){
      const g=[...s.album,...s.gallery].find(g=>g.id===a)
      if(!g||q.boardSaved===g.id&&q.lines.filter(ownerInk).length<=g.lines.filter(ownerInk).length)return
      showDrawing(s,q,g,id==='garden'?'garden':'wall')
    }
  }
  function flag(at){s.flag=at?(({x,z})=>({x,z}))(spotIn(at)):null}
  // A click on the ground is an order as well.
  function walk(n,at,run){
    const p=spotIn(at);for(const k of n==='everyone'?crew():[need(n)]){const a=n==='everyone'?Math.random()*6.28:0,r=n==='everyone'?.7+Math.random()*1.4:0;life.act(k,[{do:'go',to:(p.x+Math.sin(a)*r).toFixed(1)+', '+(p.z+Math.cos(a)*r).toFixed(1),run:!!run}])}
  }
  function album(what,id){
    const g=s.album.find(g=>g.id===id)||s.gallery.find(g=>g.id===id)
    if(what==='clear'||what==='drop'&&s.artShow===id)s.artShow=0
    if(what==='clear'){s.album=[];s.heavy++;return}
    if(!g)return
    if(what==='drop'){s.album=s.album.filter(x=>x.id!==id);s.gallery=s.gallery.filter(x=>x.id!==id)}
    else if(what==='unhang')s.gallery=s.gallery.filter(x=>x.id!==id)
    else if(what==='hang'&&!s.gallery.some(x=>x.id===id)){
      const taken=new Set(s.gallery.map(x=>x.slot));let slot=[0,1,2,3,4,5].find(i=>!taken.has(i))
      if(slot===undefined){slot=s.gallery[0].slot;s.gallery.shift()}
      s.gallery.push({...g,slot})
    }
    s.heavy++
  }
  function sky(a={}){
    const patch=skyPatch(s,a)
    Object.assign(s.sky,patch)
    if(Object.hasOwn(patch,'lights'))s.heavy++
    if(a.trees==='back'){s.grid.felled=[];s.heavy++}
  }
  // ---------- Door, place, shapes and programs ----------
  // The host locks the door at once, or first calls everybody inside.
  function lock(on,call){
    if(!on){s.locked=false;s.calling=null;return}
    if(!call){s.locked=true;s.calling=null;return}
    s.calling={at:s.time}
    for(const n of crew())if(zone(s.people[n])!=='in'){const a=Math.random()*6.28,r=1+Math.random()*2;life.resume(n);life.act(n,[{do:'go',to:(Math.sin(a)*r).toFixed(1)+', '+(1+Math.cos(a)*r).toFixed(1),run:true}])}
  }
  function step(){
    const q=s.calling;if(!q)return
    if(crew().every(n=>zone(s.people[n])==='in')||s.time-q.at>90){s.calling=null;s.locked=true}
  }
  function place_(a={}){
    const lat=num(a.lat,-89,89,s.place.lat),lon=num(a.lon,-180,180,s.place.lon)
    s.place={name:a.name===undefined?s.place.name:line(a.name,60),lat,lon};s.sky.seen=-99
  }
  function form(what,a,b){
    if(what==='clear')for(const f of s.forms||[])checkLock(f)
    if(what==='add'){const r=addForm(s,{...checkForm(a),by:'You'},formTools(s),true);if(typeof r==='string')throw Error(r);journal.push({form:r.id});future.length=0;return}
    if(what==='drop'){if(!dropForm(s,a))throw Error('That form is missing or locked.');future.length=0;return}
    if(what==='clear'){if(s.forms?.length)future.length=0;s.forms=[];s.formRev=(s.formRev||0)+1}
  }
  // The host uses the same computer as the residents: run a program, let the printer build it, put it on a chip.
  function program(what,src,name,at){
    const text=String(src||''),title=line(name,40)||'My program';s.files??={}
    if(['input','app','stop','display','undo','save','open','page'].includes(what))return hostDesk(s,what,src,title)
    if(what==='forget'){delete s.files[title];s.fileRev=(s.fileRev||0)+1;return {text:'Deleted “'+title+'”.'}}
    if(what==='chip'){const q=chipProgram(s,cube(at).join(','),title,text,'You');return {text:q.text,bad:!q.ok}}
    const r=runComputer(s,'You',text,{title,data:worldData(s,'You')}),out=[r.out,r.error&&'ERROR '+r.error].filter(Boolean).join('\n')
    // It is the computer in the room, so everybody can read it there too.
    showProgram(s,'You',title,text,(r.error?'It stopped with an error.':'It ran.')+'\n'+out)
    if(what==='build'&&!r.error&&(r.design.cells.size||r.design.forms.length)){
      const size=settleDesign(r.design),p=s.people.You,from=at||s.flag||(!p.away&&Math.hypot(p.x,p.z)>9?p:{x:0,z:22}),g=freeGround(s,from,Math.max(8,size.w+3),Math.max(8,size.d+3));if(!g)return {text:'There is no free ground for something that big.',bad:true}
      const site={id:(s.grid.makeId=(s.grid.makeId||0)+1),name:title,by:'You',at:Math.round(s.time),...g,open:true,printed:true,log:[],turn:0,idea:'',ask:null};s.grid.makes.push(site);s.heavy++
      const job=startPrint(s,{name:title,by:'You',site,...settleDesign(r.design,site)});return {text:(out?out+'\n':'')+'The flying printer builds “'+title+'” now, '+job.total+' pieces.',at:{x:(site.x+site.w/2)/2,z:(site.z+site.d/2)/2}}
    }
    return {text:(out?out+'\n':'')+(r.design.cells.size||r.design.forms.length?describe(r.design):''),bad:!!r.error}
  }
  // What lies in a chest, or in the pantry of the kitchen.
  function store(what,k,name,count){
    if(what==='pantry'){(s.pantry??={})[line(name,20)]=Math.round(num(count,0,99,0));s.storeRev=(s.storeRev||0)+1;return}
    const q=storeAt(s,k);if(kinds[name])q.blocks[name]=Math.round(num(count,0,4000,0));if(!q.blocks[name])delete q.blocks[name];s.storeRev=(s.storeRev||0)+1
  }
  function book(n,what,i,text){
    const b=s.minds[need(n)].book,t=line(text,300)
    if(what==='add'&&t)b.push({text:t,at:Math.round(s.time),host:true})
    else if(what==='edit'&&b[i]&&t)b[i]={...b[i],text:t}
    else if(what==='drop')b.splice(i,1)
    else if(what==='clear')b.length=0
  }
  const set=(k,v)=>{
    if(!Object.hasOwn(settings,k))throw Error('Unknown setting.')
    if(k==='approve'&&s.settings.approve&&!v)life.keepHeld?.()
    s.settings[k]=settings[k](v)
  }
  function prepareSettings(scope,patch){
    const code=validateSettingsPatch(scope,patch)
    if(code)return {code}
    if(Object.hasOwn(patch,'wishes'))return {code:'no_effect'}
    if(scope==='world.sky')return prepareSky(s,patch)
    const keys=Object.keys(patch),changes={}
    for(const [key,value] of Object.entries(patch)){
      const before=settingValue(s,key)
      const next=settings[key](settingsObject(value)?{...before,...value}:value)
      if(!equal(before,next))changes[key]=next
    }
    if(!Object.keys(changes).length)return {keys}
    const approval=Object.hasOwn(changes,'approve')
    return {keys,motion:Object.hasOwn(changes,'motion'),approval,commit(){
      if(approval&&s.settings.approve&&!changes.approve)life.keepHeld?.()
      Object.assign(s.settings,changes)
    }}
  }
  return {lock,step,place:place_,form,program,store,chat,add,drop,rename,edit,teleport,give,block,thing,item,board,album,sky,book,set,prepareSettings,named,listener,flag,walk,stamp:(name,at)=>{const r=track(()=>stamp(s,name,spotIn(at)),true);if(typeof r==='string')throw Error(r);return r}}
}
export const places=Object.keys(landmarks)
export {gadgets,machines}
