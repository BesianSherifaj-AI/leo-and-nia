import {land,pond,ponds,inside,trees,treeHidden} from './places.js'
import {count,solidAt} from './grid.js'
import {feelIt,roofed,surroundingHeat} from './senses.js'
import {liveAir} from './world/air.js'
import * as needs from './world/animal-ai.js'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const kinds=new Set(['hen','cock','dog','cat','bird','fish','beetle','worm','butterfly'])
const groundKinds=new Set(['hen','cock','dog','cat','bird'])
const fetchItems=new Set(['ball','football','apple','orange']),catItems=new Set(['ball','football','apple','orange']),playItems=new Set(['ball','football'])
const seedItems=new Set(['seed','grain','apple','orange']),fishItems=new Set(['crumb','grain','apple','orange'])
const pantryItems=new Set(['apple','orange','egg','grain','seed','crumb','fishfood'])
const touchActions=new Set(['pet','feed','praise','play','lead'])
const foodFor={hen:['grain','corn','beetle','worm','butterfly'],cock:['grain','corn','beetle','worm','butterfly'],dog:['apple','orange','egg'],cat:['fishfood','fish','apple','egg'],bird:['seed','grain','butterfly'],fish:['crumb','grain']}
const speciesLimit={hen:4,cock:1,dog:1,cat:1,bird:10,fish:5}
const starts=[
  ...Array.from({length:4},(_,i)=>['hen','Henny '+(i+1),9.2+(i%2)*.55,3.3+Math.floor(i/2)*.6]),
  ['cock','Clover',10.1,3.05],['dog','Milo',8.9,4.9],['cat','Juniper',10.8,4.9],
  ...Array.from({length:10},(_,i)=>['bird','Songbird '+(i+1),11+(i%5)*.42,2.6+Math.floor(i/5)*.55]),
  ...Array.from({length:5},(_,i)=>['fish','Minnow '+(i+1),pond.x-1.1+(i%3)*1.05,pond.z-1+(Math.floor(i/3))*1.4])
]
const foodStarts=[
  ...Array.from({length:6},(_,i)=>['beetle',9+(i%3)*.55,2.8+Math.floor(i/3)*.5]),
  ...Array.from({length:6},(_,i)=>['worm',9.3+(i%3)*.5,4.1+Math.floor(i/3)*.5]),
  ...Array.from({length:6},(_,i)=>['butterfly',11+(i%3)*.5,3.1+Math.floor(i/3)*.5])
]
const key=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ')
const alive=a=>a&&a.kind&&!a.released
const kindWords={hen:'hen',hens:'hen',chicken:'hen',chickens:'hen',cock:'cock',rooster:'cock',cockerel:'cock',dog:'dog',dogs:'dog',cat:'cat',cats:'cat',bird:'bird',birds:'bird',fish:'fish',fishes:'fish'}
const nameOf=(s,id)=>s.wildlife?.list?.find(a=>a.id===id||key(a.name)===key(id))
const dayOf=s=>Math.floor((s.time*(s.sky?.rate||1)+(s.sky?.hour||0)*60)/1440)
const visibleLine=(s,a,b)=>{
  const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),steps=Math.ceil(d/.4)
  for(let i=1;i<steps;i++)if(solidAt(s,a.x+dx*i/steps,.7,a.z+dz*i/steps))return false
  if(Math.hypot(a.x,a.z)<land.shell!==(Math.hypot(b.x,b.z)<land.shell))return false
  if(Math.hypot(a.x,a.z)>land.shell||Math.hypot(b.x,b.z)>land.shell){
    for(let i=0;i<trees.length;i++){
      const t=trees[i];if(treeHidden(s,i))continue
      const u=((t.x-a.x)*dx+(t.z-a.z)*dz)/(d*d||1)
      if(u>0&&u<1&&Math.hypot(a.x+dx*u-t.x,a.z+dz*u-t.z)<.36)return false
    }
  }
  return true
}
const posClear=(s,x,z,who,skip)=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.hypot(x,z)>land.edge-2)return false
  if(solidAt(s,x,.25,z))return false
  if(Math.hypot(x,z)<land.shell+.25)return false
  for(const n in s.people)if(n!==who){const p=s.people[n];if(!p.away&&Math.hypot(x-p.x,z-p.z)<.72)return false}
  for(const a of s.wildlife?.list||[])if(a.id!==skip&&alive(a)&&groundKinds.has(a.kind)&&Math.hypot(x-a.x,z-a.z)<.42)return false
  if(Math.hypot(x-pond.x,z-pond.z)<pond.r&&Math.hypot(x-pond.x,z-pond.z)>pond.r-.45)return false
  return true
}
const ringPos=(cx,cz,i,r=.8)=>({x:cx+Math.sin(i*2.399)*r,z:cz+Math.cos(i*2.399)*r})
function cleanAnimal(id,kind,name,x,z,phase=0){
  return {id,kind,name,x,y:kind==='fish'?.18:0,z,yaw:phase,phase,hunger:kind==='fish'?18:24,sleep:0,curiosity:28,
    mode:kind==='fish'?'swim':'stand',target:null,headYaw:0,trust:{},learned:kind==='dog'?[...knownWords]:[],
    laidDay:-1,at:0,lastActionAt:-999,lastAction:'',cue:'',calling:null,fetching:null,carrying:null,walk:0,rest:0}
}
export function initAnimals(s){
  s.animals??={}
  if(!s.wildlife||typeof s.wildlife!=='object'){
    if(s.practiceRoom){s.wildlife={version:1,enabled:false,list:[],food:[],feed:[],safe:[],relocated:0,events:[],nextEvent:0,heard:[],eggs:0,rev:0};return s.wildlife}
    const day=dayOf(s),list=[]
    starts.forEach(([kind,name,x,z],i)=>{const id=kind==='hen'?'hen'+(i+1):kind==='cock'?'cock':kind==='dog'?'dog':kind==='cat'?'cat':kind==='bird'?'bird'+(i-6):'fish'+(i-16);const a=cleanAnimal(id,kind,name,x,z,i*.7);a.laidDay=kind==='hen'?day:-1;if(kind==='dog'){a.trust.You=1.25;a.handled={}}list.push(a)})
    const food=foodStarts.map(([kind,x,z],i)=>({id:'wild'+(i+1),kind,x,y:kind==='butterfly'?.45:0,z,home:{x,z},available:true,regrowAt:0}))
    s.wildlife={version:1,enabled:true,list,food,feed:[],safe:[],relocated:0,events:[],nextEvent:0,heard:[],eggs:0,updated:s.time||0,rev:0}
  }
  trimAnimals(s.wildlife);oldFowl(s);s.wildlife.list.forEach(dogWords);s.wildlife.list=s.wildlife.list.slice(0,40)
  return s.wildlife
}
// A hold has no end by time, so a cue that is no word he knows would keep him for good: it is skipped.
const knownWords=['sit','down','stay','come','fetch','drop','paw','speak']
function dogWords(a){
  if(a.kind!=='dog')return
  if(!Array.isArray(a.learned))a.learned=[...knownWords]
  else if(a.learned.some(v=>typeof v!=='string'||!key(v)))a.learned=a.learned.filter(v=>typeof v==='string'&&key(v))
  if(a.cue!==undefined&&a.cue!==''&&(typeof a.cue!=='string'||key(a.cue)!=='come'&&!a.learned.some(v=>key(v)===key(a.cue))))a.cue=''
}
// Hens and cocks from any older save: one animal per id, and whatever a jointed bird needs is filled in.
// A value the save holds is never replaced. Doing this again changes nothing.
function oldFowl(s){
  const data=s.wildlife,isFowl=a=>a.kind==='hen'||a.kind==='cock',one=new Map()
  for(const a of data.list)if(isFowl(a)&&a.id){const had=one.get(a.id);if(!had||!alive(had)&&alive(a))one.set(a.id,a)}
  if(data.list.some(a=>isFowl(a)&&a.id&&one.get(a.id)!==a))data.list=data.list.filter(a=>!isFowl(a)||!a.id||one.get(a.id)===a)
  data.list.forEach((a,i)=>{
    if(!isFowl(a))return
    if(!a.id){a.id=nextId(s,a.kind);for(let n=2;!a.id;n++)if(!data.list.some(b=>b.id===a.kind+n))a.id=a.kind+n}
    const at=areaFor(a.kind),spot=ringPos(at.x,at.z,i+.3,.8),full=cleanAnimal(a.id,a.kind,a.kind,spot.x,spot.z,i*.7)
    full.laidDay=a.kind==='hen'?dayOf(s):-1
    for(const k in full){
      const v=a[k],want=full[k]
      if(typeof want==='number'?!Number.isFinite(v):typeof want==='string'?typeof v!=='string'||k==='mode'&&!v:v===undefined||want&&v===null)a[k]=want
    }
  })
}
function trimAnimals(a){
  if(!Array.isArray(a.list))a.list=[]
  if(!Array.isArray(a.food))a.food=[]
  if(!Array.isArray(a.feed))a.feed=[]
  if(!Array.isArray(a.safe))a.safe=[]
  a.list=a.list.filter(q=>q&&kinds.has(q.kind))
  a.food=a.food.filter(q=>q&&['beetle','worm','butterfly'].includes(q.kind)).slice(0,18)
  a.feed=a.feed.filter(q=>q&&/^wildfood\d+$/.test(q.id)).slice(0,16)
  a.safe=a.safe.filter(q=>q&&typeof q.name==='string').slice(-64)
  a.relocated=Number.isFinite(a.relocated)?Math.max(0,a.relocated):a.safe.length
  a.events=Array.isArray(a.events)?a.events.slice(-24):[]
  a.heard=Array.isArray(a.heard)?a.heard.slice(-48):[]
  a.nextEvent=Number.isFinite(a.nextEvent)?a.nextEvent:0
  a.eggs=Number.isFinite(a.eggs)?Math.max(0,Math.floor(a.eggs)):0
  a.rev=Number.isFinite(a.rev)?a.rev:0
  return a
}
function event(s,kind,a,extra={}){
  const data=s.wildlife,e={id:++data.nextEvent,kind,animal:a?.id||'',x:a?.x||0,y:a?.y||0,z:a?.z||0,at:s.time,...extra}
  data.events.push(e);if(data.events.length>24)data.events.splice(0,data.events.length-24)
  return e
}
function speciesCount(s,kind){return s.wildlife.list.filter(a=>alive(a)&&a.kind===kind).length}
function nextId(s,kind){
  const base=kind==='hen'?'hen':kind==='bird'?'bird':kind==='fish'?'fish':kind
  for(let i=1;i<=speciesLimit[kind]||i<=40;i++){const id=kind==='dog'||kind==='cat'||kind==='cock'?kind:base+i;if(!s.wildlife.list.some(a=>a.id===id))return id}
  return null
}
function areaFor(kind){if(kind==='fish')return {x:pond.x,z:pond.z,y:.18};return {x:9.4,z:3.8,y:0}}
export function animalCommand(s,by,command={}){
  initAnimals(s);const data=s.wildlife
  const action=key(command.action||command.do),kind=key(command.kind||command.species),target=nameOf(s,command.animal||command.id)
  if(action==='toggle'||action==='on'||action==='off'){
    data.enabled=action==='on'?true:action==='off'?false:!!command.enabled
    return {ok:true,text:'Animal simulation '+(data.enabled?'on':'off')}
  }
  if(action==='add'){
    if(!speciesLimit[kind]||speciesCount(s,kind)>=speciesLimit[kind])return {ok:false,text:'Cannot add '+(kind||'that animal')+': the limit is '+(speciesLimit[kind]||0)}
    const id=nextId(s,kind);if(!id||data.list.length>=40)return {ok:false,text:'The animal list is full (40).'}
    const at=areaFor(kind),spot=ringPos(at.x,at.z,data.list.length+.3,.8),name=String(command.name||kind).trim().replace(/\s+/g,' ').slice(0,24)||kind
    if(data.list.some(a=>key(a.name)===key(name)))return {ok:false,text:'An animal is already named “'+name+'”.'}
    if(!posClear(s,spot.x,spot.z,by))return {ok:false,text:'No free ground is open near the habitat.'}
    const a=cleanAnimal(id,kind,name,spot.x,spot.z,data.list.length*.6);if(kind==='dog')a.trust[by]=1
    data.list.push(a);return {ok:true,text:name+' joined the habitat.'}
  }
  if(action==='remove'){
    if(!target)return {ok:false,text:'Choose an animal that is here.'}
    if(target.kind==='beetle'||target.kind==='worm'||target.kind==='butterfly')return {ok:false,text:'Food insects return on their own; they cannot be removed.'}
    data.list=data.list.filter(a=>a!==target);data.relocated++;data.safe.push({id:target.id,kind:target.kind,name:target.name,at:s.time});if(data.safe.length>64)data.safe.shift()
    return {ok:true,text:target.name+' moved to a safe habitat.'}
  }
  if(action==='name'){
    if(!target)return {ok:false,text:'Choose an animal that is here.'}
    const name=String(command.name||'').trim().replace(/\s+/g,' ').slice(0,24)
    if(!name)return {ok:false,text:'Enter a name up to 24 characters.'}
    if(data.list.some(a=>a!==target&&key(a.name)===key(name)))return {ok:false,text:'An animal is already named “'+name+'”.'}
    const old=target.name;target.name=name;return {ok:true,text:old+' is now called '+name+'.'}
  }
  if(!target)return {ok:false,text:'Choose an animal that is here.'}
  if(!data.enabled)return {ok:false,text:'The animal simulation is off.'}
  const person=s.people?.[by],range=action==='call'||action==='tell'?12:1.45
  if(!person||person.away)return {ok:false,text:by+' is not here to reach '+target.name+'.'}
  const distance=dist(person,target)
  if(distance>range)return {ok:false,text:target.name+' is '+distance.toFixed(1)+' m away; '+action+' reaches '+range.toFixed(1)+' m, missing '+(distance-range).toFixed(1)+' m.'}
  if(!visibleLine(s,person,target))return {ok:false,text:'A wall or closed doorway blocks the sound or touch.'}
  target.trust??={};const trust=target.trust[by]||0,addTrust=amount=>target.trust[by]=clamp(trust+amount,0,10)
  if(target.calling?.by===by&&['pet','feed','praise'].includes(action))target.calling.kept=s.time
  const word=String(command.word||command.text||'').trim().replace(/\s+/g,' ').slice(0,32)
  if(action==='call'){
    addTrust(.06)
    target.calling={by,at:s.time,word:word||target.name,from:{x:person.x,z:person.z}}
    // A call with a word is "come", unless he was told not to move.
    if(target.trust[by]>=1&&releases(target,word))target.cue=comeWords.has(key(word))?'come':''
    else if(target.kind==='dog'&&word&&key(word)!==key(target.name)&&target.trust[by]>=1&&!posture(target.cue))target.cue='come'
    if(target.kind==='dog')event(s,'bark',target)
    return {ok:true,text:target.name+' heard '+by+' at '+distance.toFixed(1)+' m; trust '+target.trust[by].toFixed(1)+'/10.'}
  }
  if(action==='tell'){
    if(target.kind!=='dog')return {ok:false,text:target.name+' is not a dog.'}
    if(!word)return {ok:false,text:'Say one word to '+target.name+'.'}
    if(trust>=1&&releases(target,word)){addTrust(.06);release(s,target,by,word);return {ok:true,text:target.name+' heard “'+word+'” and '+(target.cue?'comes':'is free')+'; trust '+target.trust[by].toFixed(1)+'/10.'}}
    const cue=target.learned?.find(v=>key(v)===key(word))
    if(cue&&trust>=1){addTrust(.06);target.cue=cue;target.calling={by,at:s.time,word:cue,from:{x:person.x,z:person.z}};if(cue==='speak')event(s,'bark',target);return {ok:true,text:target.name+' heard “'+cue+'”; trust '+target.trust[by].toFixed(1)+'/10.'}}
    return {ok:false,text:cue?'Trust '+trust.toFixed(1)+'/10; 1.0 is needed to respond.':'“'+word+'” is not learned; praise or food within 3 s after an action teaches a word.'}
  }
  if(action==='pet'){
    addTrust(.28)
    target.curiosity=clamp(target.curiosity+8,0,100);target.lastAction='being petted';target.lastActionAt=s.time
    feelIt(s,by,target.kind==='fish'?'Cool smooth scales from '+target.name:'Warm fur or feathers from '+target.name+' under your fingers')
    event(s,target.kind==='cat'?'purr':'soft',target);return {ok:true,text:'You touched '+target.name+' at '+distance.toFixed(1)+' m; trust '+target.trust[by].toFixed(1)+'/10.'}
  }
  if(action==='feed'){
    const prior=target.lastAction,priorAt=target.lastActionAt
    const item=command.item&&s.items?.[command.item],held=!!item&&['held','heldLeft'].some(slot=>s.people[by]?.[slot]===command.item)
    if(by!=='You'&&!held)return {ok:false,text:'Hold suitable food to feed '+target.name+'.'}
    const food=held?itemFood(s,command.item):key(command.food),foods=foodFor[target.kind]||[]
    if(!foods.includes(food))return {ok:false,text:target.name+' does not eat '+(food||'that food')+'.'}
    if(held){item.hidden=s.time+240;for(const slot of ['held','heldLeft'])if(s.people[by][slot]===command.item)s.people[by][slot]=null}
    else{
      const stock=['grain','seed','crumb','fishfood'].includes(food)?(s.pantry?.corn?'corn':s.pantry?.grain?'grain':''):s.pantry?.[food]>0?food:''
      if(!stock)return {ok:false,text:'There is no '+food+' available in the kitchen.'}
      const slot=dropFeed(s,target,food,word);if(slot)slot.for=target.id;if(!slot)return {ok:false,text:'The 16 food places are full; an animal must eat one before another is set down.'}
      s.pantry[stock]--
      return {ok:true,text:'Placed 1 '+food+' at '+target.name+'; kitchen '+stock+' '+s.pantry[stock]+' remains.'}
    }
    addTrust(.55);target.hunger=clamp(target.hunger-32,0,100);target.lastAction='eating';target.lastActionAt=s.time
    let learned='';if(target.kind==='dog'&&word&&s.time-priorAt<=3&&prior&&!target.learned.some(v=>key(v)===key(word))){target.learned=[...new Set([...target.learned,word])].slice(0,16);learned=' and learned “'+word+'” after '+prior}
    event(s,'feed',target,{food});return {ok:true,text:target.name+' ate 1 '+food+'; hunger '+Math.round(target.hunger)+'/100'+learned+'.'}
  }
  if(action==='praise'){
    addTrust(.15)
    if(s.time-target.lastActionAt<=3&&target.kind==='dog'&&word&&!target.learned.some(v=>key(v)===key(word))){target.learned=[...new Set([...target.learned,word])].slice(0,16);event(s,'bark',target);return {ok:true,text:target.name+' learned “'+word+'” after '+target.lastAction+' and praise '+(s.time-target.lastActionAt).toFixed(1)+' s later.'}}
    event(s,'soft',target);return {ok:true,text:'You praised '+target.name+'; trust '+target.trust[by].toFixed(1)+'/10.'}
  }
  if(action==='lead'||action==='play'){
    addTrust(action==='play'?.2:.12)
    target.calling={by,at:s.time,word:action,from:{x:person.x,z:person.z}}
    target.curiosity=clamp(target.curiosity+(action==='play'?16:5),0,100)
    target.lastAction=action==='play'?'playing':'being led';target.lastActionAt=s.time
    event(s,action==='play'?'soft':'step',target);return {ok:true,text:target.name+' '+(action==='play'?'played':'is following the lead at')+' '+distance.toFixed(1)+' m; trust '+target.trust[by].toFixed(1)+'/10.'}
  }
  return {ok:false,text:'Animal action must be pet, feed, call, tell, lead, play or praise.'}
}
function visibleAnimal(s,n,a){
  const p=s.people?.[n];if(!p||p.away||!alive(a))return false
  const d=Math.hypot(p.x-a.x,p.y-(a.y||0),p.z-a.z)
  return d<=24&&visibleLine(s,p,a)
}
export function animalsNear(s,n,limit=12){
  initAnimals(s);const p=s.people?.[n];if(!p)return []
  return s.wildlife.list.filter(a=>visibleAnimal(s,n,a)).map(a=>({...a,distance:Math.hypot(p.x-a.x,p.z-a.z)})).sort((a,b)=>a.distance-b.distance).slice(0,limit)
}
// Whoever lives here knows the animals by name and kind and where they usually are.
export function findAnimal(s,n,ref){
  const p=s.people?.[n],t=key(ref).replace(/^(?:the|a|an|my|our) /,''),live=(s.wildlife?.list||[]).filter(alive)
  if(!p||!t)return null
  const named=live.find(a=>a.id===t||key(a.name)===t);if(named)return named
  const kind=kindWords[t],rank=a=>(visibleAnimal(s,n,a)?0:1e6)+dist(p,a)
  return live.filter(a=>a.kind===kind).sort((a,b)=>rank(a)-rank(b))[0]||null
}
// The exact spot belongs to the eyes. Out of view only the usual place is known.
export function animalSpot(s,n,a){
  if(visibleAnimal(s,n,a))return {x:a.x,y:(a.y||0)+.3,z:a.z,near:a.kind==='fish'?pond.r+.6:1.1,name:a.name,kind:'animal',id:a.id}
  const home=a.kind==='fish'?{x:pond.x,z:pond.z,near:pond.r+.6,name:'the pond'}:{...areaFor(a.kind),near:1.6,name:'the yard'}
  return {...home,y:.4,name:home.name+' where '+a.name+' usually is',kind:'spot'}
}
// The names an answer may use, and one short line about those who are not in view.
export function animalNames(s){
  const live=(s.wildlife?.list||[]).filter(alive)
  return [...new Set([...live.map(a=>a.name),...live.map(a=>a.kind)])].slice(0,48)
}
export function animalsElsewhere(s,n){
  if(!s.wildlife?.enabled)return ''
  const live=(s.wildlife.list||[]).filter(a=>alive(a)&&!visibleAnimal(s,n,a)),rows=[]
  for(const kind of ['dog','cat','cock','hen','bird','fish']){
    const all=live.filter(a=>a.kind===kind);if(!all.length)continue
    rows.push((all.length===1?all[0].name+' ('+kind+')':all.length+' '+(kind==='fish'?kind:kind+'s'))+(kind==='fish'?' in the pond':''))
  }
  return rows.length?rows.join(', '):''
}
export function animalFacts(s,n){
  const rows=animalsNear(s,n,8).map(a=>a.name+' ('+a.kind+') '+a.distance.toFixed(1)+' m away, '+a.mode+', hunger '+Math.round(a.hunger)+'/100, sleep '+Math.round(a.sleep)+'/100'+(a.kind==='dog'?'; trust '+Math.round(a.trust?.[n]||0)+'/10, words '+(a.learned||[]).join(', '):''))
  const insects=(s.wildlife?.food||[]).filter(f=>f.available&&Math.hypot((s.people?.[n]?.x||0)-f.x,(s.people?.[n]?.z||0)-f.z)<18).length
  if(insects)rows.push(insects+' food insects are available nearby')
  return rows.slice(0,9)
}
function itemFood(s,id){
  if(id==='apple'||id==='orange'||id==='egg'||id==='grain'||id==='seed'||id==='crumb'||id==='fishfood')return id
  if(/^wildfood\d+$/.test(id))return s.wildlife.feed.find(f=>f.id===id)?.kind||''
  if(/^wild\d+$/.test(id))return s.wildlife.food.find(f=>f.id===id)?.kind||''
  return ''
}
function eatItem(s,a,id){
  const food=itemFood(s,id),allowed=foodFor[a.kind]||[]
  if(!food||!allowed.includes(food))return false
  const item=s.items?.[id];if(item)item.hidden=s.time+240
  const bug=s.wildlife.food.find(f=>f.id===id);if(bug){bug.available=false;bug.regrowAt=s.time+180}
  const bait=s.wildlife.feed.find(f=>f.id===id);if(bait){bait.available=false;bait.regrowAt=s.time+240;if(a.kind==='dog'&&bait.word&&s.time-a.lastActionAt<=3&&!a.learned.some(v=>key(v)===key(bait.word))){a.learned=[...a.learned,bait.word].slice(-16);event(s,'bark',a)}}
  if(s.people)for(const p of Object.values(s.people))for(const slot of ['held','heldLeft','belt','pocket'])if(p[slot]===id)p[slot]=null
  a.hunger=clamp(a.hunger-28,0,100);a.lastAction='eating';a.lastActionAt=s.time
  return true
}
function dropFeed(s,a,kind,word=''){
  const data=s.wildlife
  let slot=data.feed.find(q=>!q.available&&s.time>=(q.regrowAt||0))
  if(!slot){if(data.feed.length>=16)return null;const i=data.feed.length+1;slot={id:'wildfood'+i,kind,available:false,regrowAt:0};data.feed.push(slot)}
  const q=ringPos(a.x,a.z,data.feed.indexOf(slot)+s.time*.003,.42)
  Object.assign(slot,{kind,word:String(word||'').slice(0,32),available:true,regrowAt:0})
  s.items??={};s.items[slot.id]={x:q.x,y:.05,z:q.z,vx:0,vy:0,vz:0}
  return slot
}
function nearbyFood(s,a,range=2){
  let id=null,best=range
  for(const f of s.wildlife.food)if(f.available&&foodFor[a.kind]?.includes(f.kind)){const d=Math.hypot(a.x-f.x,a.z-f.z);if(d<=best&&(id===null||d<best)){id=f.id;best=d}}
  const items=s.items||{},foods=foodFor[a.kind]||[]
  for(const key of pantryItems){const b=items[key];if(!b||b.hidden||!foods.includes(key))continue;const d=Math.hypot(a.x-b.x,a.z-b.z);if(d<=best&&(id===null||d<best)){id=key;best=d}}
  for(const f of s.wildlife.feed)if(f.available&&foods.includes(f.kind)){const b=items[f.id];if(!b||b.hidden)continue;const d=Math.hypot(a.x-b.x,a.z-b.z);if(d<=best&&(id===null||d<best)){id=f.id;best=d}}
  return id
}
function runningPerson(s,a){
  let name='',person=null,best=8
  for(const n in s.people){const p=s.people[n];if(p.away||(p.walk||0)<=.3)continue;const d=dist(a,p);if(d<best){name=n;person=p;best=d}}
  return person?[name,person]:null
}
function trusted(a){for(const n in a.trust)if(a.trust[n]>=1)return true;return false}
function trustedHandler(s,a,range=20){
  let name='',person=null,best=range
  for(const n in s.people){const p=s.people[n];if(p.away||(a.trust?.[n]||0)<1)continue;const d=dist(a,p);if(d<best){name=n;person=p;best=d}}
  return person?[name,person]:null
}
// A walking shoe may roll a thing along the ground a little. That is not a throw.
const nudged=(s,b)=>(b.y||0)<.12&&Math.hypot(b.vx||0,b.vz||0)<1.1&&Object.values(s.people||{}).some(p=>!p.away&&p.action&&Math.abs(p.y||0)<.3&&Math.hypot(p.x-b.x,p.z-b.z)<.6)
function movingItem(s,a){
  let id='',item=null,best=16
  const items=s.items||{}
  for(const key of fetchItems){const b=items[key];if(!b||b.hidden||Math.hypot(b.vx||0,b.vz||0)<=.8||nudged(s,b))continue;const d=dist(a,b);if(d<best){id=key;item=b;best=d}}
  return item?[id,item]:null
}
function nearestItem(s,a,ids,range,pondOnly=false){
  let id='',item=null,best=range
  const items=s.items||{}
  for(const key of ids){const b=items[key];if(!b||b.hidden)continue;const d=dist(a,b);if(d>=best||pondOnly&&Math.hypot(b.x-pond.x,b.z-pond.z)>=pond.r)continue;id=key;item=b;best=d}
  return item?[id,item]:null
}
function moveToward(s,a,target,dt,dry=false,pace=0){
  if(!target||a.cue==='stay'){a.walk=0;return false}
  const d=dist(a,target);if(d<.12){a.walk=0;return true}
  const speed=pace||(a.kind==='dog'?2.25:a.kind==='cat'?1.35:a.kind==='bird'?3.2:a.kind==='fish'?.55:a.kind==='hen'||a.kind==='cock'?.68:.25)
  const distance=Math.min(d,speed*dt),yaw=Math.atan2(target.x-a.x,target.z-a.z)
  const tries=[yaw,yaw+.66,yaw-.66,yaw+1.4,yaw-1.4,yaw+Math.PI]
  for(const dir of tries){const x=a.x+Math.sin(dir)*distance,z=a.z+Math.cos(dir)*distance
    if(a.kind==='fish'){if(Math.hypot(x-pond.x,z-pond.z)>pond.r-.25)continue}
    else if(dry&&inWater(x,z)||!posClear(s,x,z,null,a.id))continue
    a.yaw=dir;a.x=x;a.z=z;a.walk=distance/Math.max(dt,.001);a.headYaw=clamp((yaw-dir)*.5,-.45,.45);return false
  }
  a.walk=0;a.rest=(a.rest||0)+dt;return false
}
// ---------- What a free animal wants ----------
// world/animal-ai.js chooses; here its choice gets a place to walk to. Foraging, roosting and idling are
// what the animals below do anyway. Shelter is outdoors only: a built roof, or the leaves of a tree.
const SHORE=.2,THERE=.12,FAR=20,LOOKS=3
// How long a word holds, in seconds. Words that mean "do not move" and "fetch" have no end by time. He turns to
// whoever calls for CALLED seconds; a trick then keeps him TRICK seconds more. COME counts from the last thing
// the caller did with him. A word he was taught counts as a trick unless it is listed here.
const CALLED=10,TRICK=60,COME=180
const holdWords=new Set(['sit','down','stay','wait','hold','still','freeze','halt','lie down','stand still','sitz','platz','bleib','warte'])
const comeWords=new Set(['come','here','come here','heel','follow','komm','hier','ven','eja'])
const posture=cue=>cue==='fetch'||holdWords.has(key(cue))
// A hold has no end by time, so these words end it. After them he is free; after a word for "come" he comes.
const freeWords=new Set(['okay','ok','go','go on','go ahead','go play','off you go','free','release','break','at ease','all done','lauf','los','frei'])
const freeTalk=new RegExp('^(?: (?:'+[...freeWords].join('|')+')(?= ))+ $')
const releases=(a,word)=>a.kind==='dog'&&a.cue!=='fetch'&&posture(a.cue)&&(freeWords.has(key(word))||comeWords.has(key(word)))
function release(s,a,by,word){
  const p=s.people[by],come=comeWords.has(key(word))
  a.cue=come?'come':''
  // What he is fetching still goes to whoever it was for.
  if(come)a.calling={by,at:s.time,word:'come',from:{x:p.x,z:p.z}}
  else if(!a.fetching&&!a.carrying)a.calling=null
}
// The release in a spoken line, if the line is nothing else. People say "okay" to each other all the time, so without
// his name it counts only from whoever gave the hold.
function spokenRelease(a,who,text){
  const plain=v=>' '+key(v).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ',line=plain(text),name=plain(a.name)
  if(!line.includes(name))return a.calling?.by===who&&freeTalk.test(line)?'okay':''
  const rest=line.replace(name,' ').replace(/ (?:good (?:boy|dog)|you (?:re|are|can)|now)(?= )/g,'')
  return freeTalk.test(rest)?'okay':comeWords.has(rest.trim())?'come':''
}
function endCue(s,a){
  if(a.kind!=='dog'||!a.cue||posture(a.cue))return
  const age=t=>Number.isFinite(t)?Math.abs(s.time-t):Infinity,c=a.calling
  if(comeWords.has(key(a.cue))?Math.min(age(c?.at),age(c?.kept))>=COME:age(c?.at)>=CALLED+TRICK)a.cue=''
}
const free=(s,a)=>!a.fetching&&!a.carrying&&!a.cue&&!(a.calling&&Math.abs(s.time-a.calling.at)<CALLED)
const inWater=(x,z)=>ponds.some(q=>Math.hypot(x-q.x,z-q.z)<q.r)
// How far the leaves reach. The third kind of orchard.js is the slender cypress.
const leaves=t=>t.k*7.31%1<.73?1.45:.75
const underTree=(s,a)=>trees.some((t,i)=>dist(a,t)<leaves(t)&&!treeHidden(s,i))
const covered=(s,a)=>roofed(s,a)||underTree(s,a)
// Animals walk straight at a thing, so only what a straight dry walk reaches counts as reachable.
function openWay(s,a,b){
  const n=Math.ceil(dist(a,b)/.35)
  for(let i=1;i<=n;i++){
    const x=a.x+(b.x-a.x)*i/n,z=a.z+(b.z-a.z)*i/n
    if(Math.hypot(x,z)<land.shell+.25||inWater(x,z)||solidAt(s,x,.25,z))return false
  }
  return true
}
// Milo keeps two things in mind about food. What flies or is fetched was thrown for somebody: no food, until it is gone.
// And when it was last in a hand or moved, so that what somebody put down stays theirs for LAIN seconds.
const LAIN=600
function noteFood(s,a){
  const toys=(Array.isArray(a.toys)?a.toys:[]).filter(id=>s.items?.[id]&&!s.items[id].hidden)
  // A save from before this was kept does not say who put its food down, so all of it counts as just put down.
  const was=a.handled&&typeof a.handled==='object'?a.handled:null,handled={},inHand=new Set(Object.values(s.people||{}).flatMap(p=>[p.held,p.heldLeft,p.belt,p.pocket]))
  for(const id of [...foodFor.dog,...s.wildlife.feed.filter(f=>f.available).map(f=>f.id)]){
    const b=s.items?.[id];if(!b||b.hidden)continue
    if(foodFor.dog.includes(id)&&!toys.includes(id)&&(a.fetching===id||a.carrying===id||Math.hypot(b.vx||0,b.vz||0)>.8&&!nudged(s,b)))toys.push(id)
    const q=was?.[id],known=[q?.x,q?.z].every(Number.isFinite),moved=known&&Math.hypot(b.x-q.x,b.z-q.z)>.05
    handled[id]={x:b.x,z:b.z,at:!was&&!/^wildfood/.test(id)||inHand.has(id)||moved?s.time:known&&Number.isFinite(q.at)?q.at:null}
  }
  a.handled=handled;if(toys.length)a.toys=toys;else delete a.toys
}
// Somebody is near, walks to it, has it in the next motions, put it down not long ago, or has an order about it that is not over.
const FEET=1.2,NEAR=2.5,over=new Set(['done','failed','stopped','noted'])
function claimed(s,a,id,b,laid){
  const at=a.handled?.[id]?.at,within=(p,m)=>p&&Math.hypot(p.x-b.x,p.z-b.z)<m,name=new RegExp('\\b(?:'+id+'s?|food|fruits?|snacks?|(?:some|any)thing to eat)\\b','i')
  if(Number.isFinite(at)&&Math.abs(s.time-at)<LAIN)return true
  for(const [n,p] of Object.entries(s.people||{})){
    if(p.away)continue
    if(!laid&&within(p,Number.isFinite(at)?NEAR:FEET)||[p.action,...p.queue||[]].some(q=>q&&(Object.values(q).includes(id)||within(q.to,FEET))))return true
    const m=s.minds?.[n],rows=(Array.isArray(m?.tasks)?m.tasks:[]).filter(q=>q&&!over.has(q.status))
    if(rows.some(q=>name.test(q.text||'')))return true
    for(let w of [m?.doing,...rows.map(q=>q.state)])for(;w;w=w.under)if(name.test(JSON.stringify([w.idea,w.jobs,w.due,w.timed])))return true
  }
  return false
}
// He reaches what lies on bare ground, not on a board, a table, a block or a roof.
const REACH=.3
const onGround=(s,b)=>(b.y||0)<=REACH&&![.02,.1,.2].some(y=>y<(b.y||0)&&solidAt(s,b.x,y,b.z))
// The nearest food a dog can have: nobody has a claim on it, and there is a straight way and room to stand before it.
function dogFood(s,a,range,laidOnly=false){
  const held=new Set(Object.values(s.people||{}).flatMap(p=>[p.held,p.heldLeft,p.belt,p.pocket])),laid=s.wildlife.feed.filter(f=>f.available&&foodFor.dog.includes(f.kind)&&(!f.for||f.for===a.id)).map(f=>f.id)
  let best=null
  for(const id of laidOnly?laid:[...foodFor.dog,...laid]){
    const b=s.items?.[id],d=b&&!b.hidden&&!held.has(id)&&!a.toys?.includes(id)?dist(a,b):Infinity;if(d>range||best&&d>=best.d)continue
    if(!onGround(s,b)||claimed(s,a,id,b,laid.includes(id)))continue
    const k=Math.min(1,.25/(d||1)),to=d<.37?{x:a.x,z:a.z}:{x:b.x+(a.x-b.x)*k,z:b.z+(a.z-b.z)*k}
    if((d<.37||posClear(s,to.x,to.z,null,a.id))&&openWay(s,a,b))best={id,d,to}
  }
  return best
}
const dogMeal=(s,a)=>a.hunger>38?dogFood(s,a,a.hunger>58?8:7):null
// What is set down right beside a dog that was told to come is a later kindness than the word.
const dogTreat=(s,a)=>a.cue&&!posture(a.cue)&&a.hunger>38?dogFood(s,a,1.5,true):null
// The free place on a ring that is nearest to the animal's own side.
function placeAround(s,a,c,r){
  const side=Math.atan2(a.x-c.x,a.z-c.z),gap=.45/r,n=Math.min(19,Math.floor(2*Math.PI/gap));let looks=LOOKS
  for(let i=0;i<n;i++){
    const turn=side+(i%2?1:-1)*Math.ceil(i/2)*gap,p={x:c.x+Math.sin(turn)*r,z:c.z+Math.cos(turn)*r}
    if(!posClear(s,p.x,p.z,null,a.id))continue
    if(openWay(s,a,p))return p
    if(!--looks)return null
  }
  return null
}
const nearestOf=(a,list)=>list.map(p=>({p,d:dist(a,p)})).filter(q=>q.d<FAR).sort((x,y)=>x.d-y.d).map(q=>q.p)
function waterFor(s,a){
  for(const q of ponds)if(dist(a,q)<q.r+FAR){const p=placeAround(s,a,q,q.r+SHORE);if(p)return {...p,from:q}}
  return null
}
// Built roofs around the yard, where the animals live. To look at every place at once takes too long under
// many shapes, so each step in rough weather looks at a few, nearest first, and remembers.
// Until the nearer places are known, some two seconds, it is null and nobody sets out yet.
const SPOTS=[];for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
  const p={x:areaFor('hen').x+i,y:0,z:areaFor('hen').z+j};if(i*i+j*j<=81&&Math.hypot(p.x,p.z)>land.shell+.25)SPOTS.push([i*i+j*j,p])
}
const yard=SPOTS.sort((a,b)=>a[0]-b[0]).map(q=>q[1]),GLANCES=6,FIRST=15,NEARER=60
function roofsNear(s,sim){
  if(!s.forms?.length&&!count(s)){delete sim.roofs;return []}
  const was=sim.roofs,found=new Set((Array.isArray(was?.found)?was.found:[]).filter(i=>yard[i]));let next=yard[was?.next]?was.next:0
  let known=!!was?.known
  for(let k=known?GLANCES:FIRST;k--;){
    const p=yard[next];if(!solidAt(s,p.x,.25,p.z)&&roofed(s,p))found.add(next);else found.delete(next)
    if(++next===NEARER)known=true
    next%=yard.length
  }
  sim.roofs={next,known,found:[...found]};return known?sim.roofs.found.map(i=>yard[i]):null
}
function coverFor(s,a,roofs){
  // Whoever stands dry stays there.
  if(!a.walk&&underTree(s,a)||roofed(s,a))return {x:a.x,z:a.z}
  // The quick songbirds go in to the trunk first, so that the ring of the larger ones has room.
  const under=t=>a.kind==='bird'&&placeAround(s,a,t,.65)||placeAround(s,a,t,leaves(t)-.15)
  const spots=nearestOf(a,trees.filter((t,i)=>dist(a,t)<FAR&&!treeHidden(s,i))).slice(0,2).map(under)
  let looks=LOOKS
  for(const p of nearestOf(a,roofs)){
    if(!posClear(s,p.x,p.z,null,a.id))continue
    if(openWay(s,a,p)){spots.push(p);break}
    if(!--looks)break
  }
  return nearestOf(a,spots.filter(Boolean))[0]||null
}
// One choice for every animal but the fish, as {choice,to}. Animals under an order only grow thirsty.
function wishes(s,dt,night){
  const out=new Map();let sim=s.worldSim,air,roofs
  if(sim!=null&&(typeof sim!=='object'||Array.isArray(sim)))return out
  try{air=liveAir(s)}catch{return out}
  sim??=s.worldSim={version:1}
  const state=needs.mend(sim.animalAi),animals=[],before=sim.looks&&typeof sim.looks==='object'?sim.looks:{},looks={},every=clamp(Math.ceil(s.wildlife.list.length/2),1,12);let turn=s.wildlife.rev||0,warmth
  for(const a of s.wildlife.list){
    if(!alive(a)||!groundKinds.has(a.kind)||![a.x,a.z,a.hunger,a.sleep].every(Number.isFinite))continue
    // Warmth and cover change slowly, and asking is dear under many shapes: one or two animals in turn look anew.
    const had=before[a.id],due=!(turn++%every),look=looks[a.id]={tempC:due?surroundingHeat(s,a):Number.isFinite(had?.tempC)?had.tempC:warmth??=surroundingHeat(s,a)},tempC=look.tempC,was=needs.read(state,a.id),trustMax=Math.max(0,...Object.values(a.trust||{}).filter(Number.isFinite))
    if(!Number.isFinite(tempC))continue
    const env={night,rainMmH:air.rainMmH,windMps:air.windMps,tempC,nearFoodM:null,nearWaterM:null,nearShelterM:null},places={}
    if(free(s,a)){
      const id=a.kind==='bird'||a.kind==='dog'?null:nearbyFood(s,a,8),food=a.kind==='bird'?nearestItem(s,a,seedItems,14)?.[1]:a.kind==='dog'?dogMeal(s,a)?.to:s.wildlife.food.find(f=>f.id===id)||s.items?.[id]
      if(food)env.nearFoodM=dist(a,food)
      if(was&&(was.thirst>=needs.THIRSTY||was.lastChoice==='drink')&&(places.drink=waterFor(s,a))){
        // Nobody drinks before standing there.
        const d=dist(a,places.drink);env.nearWaterM=d<THERE?SHORE:d+.5
      }
      if(needs.exposure(env,trustMax)>0){
        if(roofs===undefined)roofs=roofsNear(s,sim);look.cover=due?roofs&&coverFor(s,a,roofs):[had?.cover?.x,had?.cover?.z].every(Number.isFinite)?had.cover:null
        if(places.shelter=look.cover)env.nearShelterM=dist(a,places.shelter)
      }
      out.set(a.id,places)
    }
    animals.push({id:a.id,kind:a.kind,hunger:a.hunger,sleep:a.sleep,trustMax,env})
  }
  const next=needs.step(state,{animals},dt);sim.animalAi=next.state;sim.looks=looks
  const wish=new Map(next.decisions.map(d=>[d.id,d.choice]))
  for(const [id,places] of out){const choice=wish.get(id);out.set(id,{choice,to:places[choice]})}
  return out
}
// On the way or there. The modes are the ones the bodies already show: a beak or a nose goes down to drink.
function followWish(a,{choice,to},night){
  const fowl=a.kind==='hen'||a.kind==='cock',drink=choice==='drink'
  if(fowl){a.spot=null;a.until=0}
  if(dist(a,to)>=THERE){a.mode='walk';return to}
  if(drink)a.yaw=Math.atan2(to.from.x-a.x,to.from.z-a.z)
  a.mode=fowl?drink?'peck':'idle':a.kind==='cat'?drink?'sniff':night?'sleep':'rest':drink?'drink':a.kind==='bird'?'perch':'rest'
  return null
}
// ---------- A free Milo ----------
// He rests, strolls through the yard, and plays once he is curious enough, until he has had enough. Each spell
// has an end, and a rest always lies between two others.
const ROAM=4.5,STROLL=.9
function dogDay(s,a,night){
  const chance=()=>{a.bout=((a.bout||0)+1)%1e6;const v=Math.sin((a.phase+1)*12.9898+a.bout*78.233)*43758.5453;return v-Math.floor(v)}
  const begin=(spell,seconds)=>{a.spell=spell;a.until=s.time+seconds;a.spot=null}
  // Whoever is on the way to pet or feed him finds him where he is.
  const wanted=Object.values(s.people||{}).some(p=>!p.away&&[p.action,...p.queue||[]].some(q=>q?.op==='animal'&&[a.id,key(a.name)].includes(key(q.animal))))
  if(wanted)begin('rest',5)
  else if(!a.spell||!(Math.abs(a.until-s.time)<=300)||a.spell!=='rest'&&(night||a.spell==='play'&&a.curiosity<29))begin('rest',35+chance()*60)
  else if(s.time>=a.until){
    if(a.spell!=='rest'||night||a.sleep>10)begin('rest',35+chance()*60)
    else if(a.curiosity>35)begin('play',40+chance()*40)
    else begin('walk',20+chance()*20)
  }
  a.mode=a.spell
  if(a.spell==='rest')return null
  if(a.spot&&![a.spot.x,a.spot.z,a.spot.by].every(Number.isFinite))a.spot=null
  const play=a.spell==='play',toy=play&&nearestItem(s,a,playItems,4)?.[1]
  // At a place he stops for a moment; at play only for a breath.
  if(a.spot&&a.spot.stay===undefined&&(dist(a,a.spot)<.3||s.time>=a.spot.by))a.spot.stay=s.time+(play?.5+chance():2+chance()*5)
  if(!a.spot||s.time>=a.spot.stay){
    const home=areaFor('dog');a.spot=null
    for(let i=0;i<6&&!a.spot;i++){
      // With a ball he runs to it and around it, without one he romps about.
      const turn=chance()*2*Math.PI,far=play?1+chance()*2:1.5+chance()*3,from=toy||a,atToy=toy&&!i&&dist(a,toy)>.6
      const p=atToy?{x:toy.x,z:toy.z}:{x:from.x+Math.sin(turn)*far,z:from.z+Math.cos(turn)*far}
      if((atToy||dist(p,home)<ROAM)&&posClear(s,p.x,p.z,null,a.id)&&openWay(s,a,p))a.spot={...p,by:s.time+8}
    }
    // Led far away or with no room around him, he first goes home.
    if(!a.spot)a.spot=posClear(s,home.x,home.z,null,a.id)&&openWay(s,a,home)?{x:home.x,z:home.z,by:s.time+12}:{x:a.x,z:a.z,by:s.time}
  }
  if(a.spot.stay===undefined)return a.spot
  if(!play)a.mode='stand'
  return null
}
// The released game leaves a trusting dog in the mode of the save, so what only this version ends is saved as standing.
function saveable(a){
  if(a.kind==='dog'&&!Object.hasOwn(a,'toJSON'))Object.defineProperty(a,'toJSON',{configurable:true,value(){return {...this,mode:['walk','drink','sniff','play'].includes(this.mode)?'stand':this.mode}}})
}
function doSpeech(s){
  const data=s.wildlife,rows=s.lines2||[]
  for(const row of rows){if(!row?.id||data.heard.includes(row.id))continue
    const spoken=key(row.text);if(!spoken)continue
    for(const a of data.list){if(a.kind!=='dog'||!alive(a))continue
      const p=s.people?.[row.who],word=(a.learned||[]).find(v=>spoken===key(v)||new RegExp('(^|[^\\p{L}])'+key(v).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'([^\\p{L}]|$)','iu').test(spoken))
      const ends=a.cue&&!word?spokenRelease(a,row.who,row.text):''
      if(!p||p.away||!word&&!releases(a,ends)||dist(p,a)>12||!visibleLine(s,p,a)||((a.trust?.[row.who]||0)<1))continue
      if(!word){release(s,a,row.who,ends);continue}
      a.cue=word;a.calling={by:row.who,at:s.time,word,from:{x:p.x,z:p.z}}
      if(word==='speak')event(s,'bark',a)
    }
    data.heard.push(row.id);if(data.heard.length>48)data.heard.shift()
  }
}
function laying(s,a,day){
  if(a.kind!=='hen'||a.laidDay>=day)return
  a.laidDay=day;s.wildlife.eggs++;s.pantry??={};s.pantry.egg=(s.pantry.egg||0)+1
  event(s,'cluck',a,{egg:s.pantry.egg})
}
// What a hen or the cock does next. Every spell has an end, so a saved bird simply goes on.
// Pecking at bare ground finds nothing; only a real food within reach is eaten, when its peck ends.
const beakReach=.3
function fowlStep(s,a,night){
  const stand=(mode,seconds)=>{a.mode=mode;a.until=s.time+seconds;a.spot=null;a.walk=0;return null}
  const chance=()=>{a.bout=((a.bout||0)+1)%1e6;const v=Math.sin((a.phase+1)*12.9898+a.bout*78.233)*43758.5453;return v-Math.floor(v)}
  if(!(a.until-s.time<20))a.until=0
  if(night){
    a.bite=a.spot=null;a.until=0;a.mode='roost'
    const perch={x:9.6+(a.phase%2)*.3,z:3.3}
    if(dist(a,perch)<1.3||covered(s,a)){a.walk=0;return null}
    return perch
  }
  if(a.bite){
    if(a.mode==='peck'&&s.time<a.until)return null
    const id=a.bite,near=nearbyFood(s,a,beakReach+.08);a.bite=null
    if(a.mode==='peck'&&near===id)eatItem(s,a,id)
  }
  if(a.hunger>34){
    const id=nearbyFood(s,a,8),food=s.wildlife.food.find(f=>f.id===id)||(id?s.items[id]:null)
    if(food){
      const d=dist(a,food)
      if(d<=beakReach+.06){stand('peck',1.2);a.bite=id;if(d>.02)a.yaw=Math.atan2(food.x-a.x,food.z-a.z);a.headYaw=0;return null}
      a.mode='forage';a.until=0;a.spot=null
      return {x:food.x+(a.x-food.x)/d*beakReach,z:food.z+(a.z-food.z)/d*beakReach}
    }
  }else if(a.curiosity>72&&Math.floor(s.time/90+a.phase)%5===0){a.mode='dust-bathe';a.until=0;a.spot=null;return {x:9.8,z:4.2}}
  if(a.mode==='walk'&&a.spot){
    if(s.time<a.until&&dist(a,a.spot)>.15)return a.spot
    return chance()<.7?stand('peck',2+chance()*3):stand('idle',1.5+chance()*3)
  }
  if((a.mode==='peck'||a.mode==='idle')&&s.time<a.until){a.walk=0;return null}
  if(chance()<.6)for(let i=0;i<4;i++){
    const spot=ringPos(9.6,3.7,chance()*40,.5+chance()*1.7)
    if(dist(a,spot)>.5&&posClear(s,spot.x,spot.z,null,a.id)){a.mode='walk';a.spot=spot;a.until=s.time+9;return spot}
  }
  return a.mode==='peck'?stand('idle',1.5+chance()*3):stand('peck',2+chance()*3)
}
function updateAnimal(s,a,dt,day,wish){
  if(!alive(a))return
  if(a.kind==='hen')laying(s,a,day)
  const hour=s.sky?.hour??12,night=hour<5.5||hour>20.5
  a.hunger=clamp(a.hunger+dt*(a.kind==='fish'?.012:.018),0,100)
  // A cat that has come to its toy or its tree soon has enough of it, and so has a dog that plays.
  const busy=a.kind==='cat'&&['play','climb'].includes(a.mode)
  a.curiosity=clamp(a.curiosity+dt*(busy&&!a.walk||a.kind==='dog'&&a.spell==='play'?-.1:.008),0,100)
  if(night){a.sleep=clamp(a.sleep+dt*.035,0,100)}else if(['rest','sleep'].includes(a.mode)||['hen','cock','bird','dog'].includes(a.kind))a.sleep=clamp(a.sleep-dt*.055,0,100)
  a.at=s.time
  let target=null,roams=false
  if(a.kind==='hen'||a.kind==='cock'){
    target=wish?.to&&!night&&!a.bite?followWish(a,wish,night):fowlStep(s,a,night)
  }else if(a.kind==='dog'){
    const call=a.calling,p=s.people?.[call?.by],own=free(s,a),thrown=(a.cue==='fetch'||trusted(a))&&movingItem(s,a)
    noteFood(s,a);const meal=!thrown&&(own?dogMeal(s,a):dogTreat(s,a))
    if(call&&p&&!p.away&&s.time-call.at<CALLED&&a.trust?.[call.by]>=1&&a.cue!=='fetch'&&!a.fetching&&!a.carrying){a.mode=a.cue==='down'?'down':a.cue==='sit'?'sit':a.cue==='stay'?'stay':a.cue==='paw'?'paw':a.cue==='speak'?'speak':'follow';if(a.cue!=='stay')target={x:p.x-Math.sin(p.yaw)*1.1,z:p.z+Math.cos(p.yaw)*1.1};if(['paw','speak'].includes(a.cue)){a.lastAction=a.cue;a.lastActionAt=s.time}}
    else if(a.fetching){const b=s.items[a.fetching];if(!b){a.fetching=null;a.carrying=null}else if(dist(a,b)<.42){a.carrying=a.fetching;a.fetching=null;b.x=a.x;b.y=.12;b.z=a.z;b.vx=b.vy=b.vz=0;a.mode='fetch-return';const handler=s.people[a.calling?.by]||s.people.You;target=handler?{x:handler.x,z:handler.z}:null}else{a.mode='fetch';target=b}}
    else if(a.cue==='drop'&&a.carrying){const b=s.items[a.carrying];if(b){b.x=a.x+.35*Math.sin(a.yaw);b.y=.12;b.z=a.z+.35*Math.cos(a.yaw);b.vx=b.vy=b.vz=0}a.mode='drop';a.carrying=null;a.fetching=null;a.cue='';a.lastAction='dropped';a.lastActionAt=s.time;event(s,'soft',a)}
    else if(a.carrying){const b=s.items[a.carrying],handler=s.people[a.calling?.by]||s.people.You;if(b){b.x=a.x;b.y=.12;b.z=a.z;b.vx=b.vy=b.vz=0}if(handler&&dist(a,handler)<1.1){a.mode='drop';if(b){b.x=a.x+.5*Math.sin(a.yaw);b.z=a.z+.5*Math.cos(a.yaw)}a.carrying=null;a.fetching=null;if(a.cue==='fetch')a.cue='';else if(comeWords.has(key(a.cue))&&a.calling?.by)a.calling.kept=s.time;a.lastAction='fetching';a.lastActionAt=s.time;event(s,'bark',a)}else{a.mode='fetch-return';target=handler}}
    else if(a.cue==='down'||a.cue==='sit'||a.cue==='stay'){a.mode=a.cue;target=null}
    else if(wish?.to&&!thrown)target=followWish(a,wish,night)
    else if(meal){a.mode='sniff';target=meal.to}
    else if(thrown){if(a.cue!=='fetch'&&!comeWords.has(key(a.cue)))a.cue='';a.fetching=thrown[0];a.mode='fetch';target=thrown[1];const handler=trustedHandler(s,a);if(handler)a.calling={by:handler[0],at:s.time,word:'fetch',from:{x:handler[1].x,z:handler[1].z}}}
    else if(own){roams=true;target=dogDay(s,a,night)}
    else if(['walk','drink','sniff','play'].includes(a.mode))a.mode='rest'
    if(!roams)delete a.spell
  }else if(a.kind==='cat'){
    const item=nearestItem(s,a,catItems,5)
    const food=nearbyFood(s,a,6),curious=a.curiosity>(busy?29:35)
    if(wish?.to)target=followWish(a,wish,night)
    else if(food&&a.hunger>30){a.mode='sniff';target=s.items[food]}
    else if(item&&curious){a.mode='play';target=item[1]}
    else if(a.sleep>55||night){a.mode='sleep';target={x:10.8,z:4.7}}
    else if(curious){const tree=trees.filter((t,i)=>!treeHidden(s,i)&&Math.hypot(t.x-a.x,t.z-a.z)<12).sort((x,y)=>dist(a,x)-dist(a,y))[0];if(tree){a.mode='climb';const d=Math.max(.1,dist(a,tree));target={x:tree.x+(a.x-tree.x)/d*.65,z:tree.z+(a.z-tree.z)/d*.65,y:1.25}}else{a.mode='sun';target={x:11,z:4.6}}}
    else{a.mode='sun';target={x:11,z:4.6}}
  }else if(a.kind==='bird'){
    const runner=runningPerson(s,a)
    if(runner){const p=runner[1],d=Math.max(1,dist(a,p));a.mode='fly';target={x:a.x+(a.x-p.x)/d*3.2,z:a.z+(a.z-p.z)/d*3.2,y:1.8}}
    else if(wish?.to)target=followWish(a,wish,night)
    else{const seed=wish?.choice==='roost'?null:nearestItem(s,a,seedItems,14);if(seed){a.mode='forage';target=seed[1]}else{a.mode='perch';target=wish?.choice==='roost'&&covered(s,a)?null:{x:11+(a.phase%5)*.55,z:2.8+Math.floor(a.phase%2)*.6}}}
  }else if(a.kind==='fish'){
    const crumb=nearestItem(s,a,fishItems,7,true);a.mode=crumb?'feed':'swim';target=crumb?.[1]||{x:pond.x+Math.sin(s.time*.005+a.phase)*2,z:pond.z+Math.cos(s.time*.004+a.phase)*2}
  }
  if(['bird','cat'].includes(a.kind)&&target?.y!=null)a.y+=clamp(target.y-a.y,-.8*dt,.8*dt);else if(a.kind==='fish')a.y=.18+Math.sin(s.time*.001+a.phase)*.05;else a.y=0
  const done=moveToward(s,a,target,dt,!!target&&(roams||target===wish?.to),roams&&a.spell==='walk'?STROLL:0)
  if(done){a.walk=0;if(['bird','cat'].includes(a.kind)&&['forage','sniff'].includes(a.mode)){const food=nearbyFood(s,a,.38);if(food)eatItem(s,a,food)}if(a.kind==='dog'&&a.mode==='sniff'){const food=dogFood(s,a,.38);if(food)eatItem(s,a,food.id)}if(a.kind==='fish'&&a.mode==='feed'){const item=nearbyFood(s,a,.38);if(item)eatItem(s,a,item)}}
  if(s.time-(a.lastSoundAt||-999)>8&&a.kind==='bird'&&a.mode==='perch'&&Math.floor(s.time/9+a.phase)%3===0){a.lastSoundAt=s.time;event(s,'chirp',a)}
}
export function stepAnimals(s,dt){
  const data=s.wildlife
  if(!data||!data.enabled||s.practiceRoom||dt===0)return
  if(s.time-(data.updated||0)<.45)return
  if(!Array.isArray(data.list)||!Array.isArray(data.food))initAnimals(s)
  const active=s.wildlife
  const elapsed=clamp(s.time-(active.updated||s.time-.5),.01,.8);active.updated=s.time
  const day=dayOf(s),hour=s.sky?.hour??12
  for(const f of active.food){if(!f.available&&s.time>=f.regrowAt){f.available=true;f.x=f.home.x;f.z=f.home.z}}
  doSpeech(s);for(const a of active.list)endCue(s,a)
  const wish=wishes(s,elapsed,hour<5.5||hour>20.5)
  for(const a of active.list){saveable(a);updateAnimal(s,a,elapsed,day,wish.get(a.id))}
  active.rev++
}
export function animalHeld(s,id){return !!s.wildlife?.list?.some(a=>a.carrying===id)}
