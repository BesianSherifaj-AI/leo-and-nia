// From a decision to a moving body, and back to plain facts. A mind names small steps
// ("circle the table three times"). This file turns each one into engine work, writes down
// what was measured, and describes the surroundings for the next decision.
import {land,landmarks,pitch,boardSpots,stations,trees,campfire,pond,makers,lots} from './places.js'
import {zone} from './nav.js'
import {B,cell,kinds,palette,buildings,powered,dirs,dirNames,middle,reserved,isSolid} from './grid.js'
import {cutOff} from './power.js'
import {placeOf,byId,whereIs} from './open.js'

const PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const kindOf=id=>/^t\d+$/.test(id)?'thing':String(id).replace(/\d+$/,'')
const slots=['held','heldLeft','belt','pocket']
const carrier=(s,id)=>Object.keys(s.people).find(n=>slots.some(k=>s.people[n][k]===id))||null

// ---------- The body ----------
// Shoulder forwards, shoulder sideways, elbow. Everything else is a mix of these.
const arms={rest:[5,8,10],forward:[88,0,4],side:[8,88,5],up:[168,8,4],bent:[20,10,92],'on hip':[-22,48,95],'to face':[72,8,100],'to head':[112,28,68],'behind back':[-42,14,12],'point ahead':[88,2,2],wave:[96,62,58]}
const fingers={open:{},fist:{Hand:90,Thumb:80,Index:90,Middle:90,Ring:90,Pinky:90},'thumb up':{Index:90,Middle:90,Ring:90,Pinky:90},peace:{Thumb:75,Ring:90,Pinky:90},point:{Thumb:62,Middle:90,Ring:90,Pinky:90}}
const heads={straight:[0,0],down:[0,-28],up:[0,26],left:[-46,0],right:[46,0],nod:[0,-22],shake:[34,0]}
const leans={none:[0,0],forward:[-32,0],back:[16,0],'twist left':[0,-34],'twist right':[0,34]}
export function pose(p){
  const j={}
  for(const side of ['right','left']){
    const name=arms[p[side+'_arm']]?p[side+'_arm']:'rest',[lift,out,elbow]=arms[name]
    Object.assign(j,{[side+'Shoulder']:lift,[side+'ShoulderOut']:out,[side+'Elbow']:elbow})
    const hand=name==='point ahead'?'point':name==='wave'||name==='rest'?'open':p.fingers
    for(const [k,v] of Object.entries(fingers[hand]||{}))j[side+k]=v
  }
  const head=heads[p.head]||heads.straight,lean=leans[p.lean]||leans.none,time=clamp((p.tenths||6)/10,.15,3),legs=p.legs
  Object.assign(j,{headYaw:head[0],headPitch:head[1],torsoPitch:lean[0],torsoYaw:lean[1]})
  const body={joints:j,time,crouch:legs==='crouch'?.42:0,jump:legs==='jump'}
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
const indoors={table:[3.45,1.05],bench:[-3,-1.5],'big board':[0,-4.1],piano:[-5.45,.9],garden:[4.3,3.4],'game table':[.9,3.1],lamp:[-5.05,-2.75],telescope:[5.6,-.75],hoop:[4.95,-3.05],gallery:[-4.3,-5.4],rug:[-3.1,3.1]}
const official={'game table':'game'}
export const thingName=(s,t)=>s.things.filter(o=>o.name===t.name).length>1?t.name+' '+t.id:t.name
const partNames=new Set(['lever','button','door','note'])
export function nearParts(s,p,far=16){
  const out=[]
  for(const [key,c] of Object.entries(s.grid.cells)){
    if(!partNames.has(c[0]))continue
    const [x,y,z]=key.split(',').map(Number),q=middle(x,y,z),d=dist(p,q)
    if(d<far&&!(c[0]==='door'&&cell(s,x,y-1,z)?.[0]==='door'))out.push({kind:c[0],at:[x,y,z],d,q,on:!!c[2]})
  }
  out.sort((a,b)=>a.d-b.d);const count={}
  for(const o of out)o.name=o.kind+' '+(count[o.kind]=(count[o.kind]||0)+1)
  return out.slice(0,12)
}
export function doingText(s,n){
  const p=s.people[n],a=s.minds[n]?.doing
  if(p.asleep)return 'asleep'
  const ride=p.ride&&byId(s,p.ride);if(ride&&!a)return 'sitting on '+ride.name
  if(!a)return p.seated?'sitting':'doing nothing special'
  const names={draw:'drawing',build:'building on the rug',site:'building outside',invent:'making a gadget',football:'playing football',task:'',music:'at the piano',dance:'dancing',hoops:'throwing at the hoop',game:'playing tic-tac-toe',garden:'gardening',talk:'talking',rest:'doing nothing',nap:'napping',outside:'out for a walk',watch:'watching'}
  const idea=a.secret?'':a.title||a.idea||'',label=names[a.kind]??a.kind
  return a.kind==='task'?(idea?'busy: '+idea:'busy'):label+(idea?' “'+text(idea,60)+'”':'')
}
// The names a decision may use, and the lines that describe them.
export function surroundings(s,n){
  const p=s.people[n],place=zone(p),near=[],names={people:[],places:[],small:[],rides:[],usable:[]},parts=nearParts(s,p)
  const add=(label,q,more='')=>near.push([dist(p,q),label+': '+metres(dist(p,q))+', '+side(p,q)+more])
  const holding=id=>[p.held,p.heldLeft].includes(id)
  const items={}
  for(const [id,b] of Object.entries(s.items)){
    const kind=kindOf(id),who=carrier(s,id)
    if(b.hidden||kind==='cube'||who===n)continue
    const label=kind==='thing'?thingName(s,byId(s,id)||{name:id,id}):kind==='ball'?'basketball':kind
    if(who&&!s.people[who].away){if(dist(p,b)<14)near.push([dist(p,b)+1,label+': '+who+' has it']);continue}
    if(!items[label]||dist(p,b)<dist(p,items[label]))items[label]=b
  }
  for(const [label,b] of Object.entries(items)){names.small.push(label);if(dist(p,b)<16||zone(b)===place)add(label,b)}
  for(const t of s.things)if(t.big){const label=thingName(s,t);names[t.does.some(d=>d==='drive'||d==='fly')?'rides':'places'].push(label);if(dist(p,t)<40)add(label+(t.rider&&t.rider!==n?' with '+t.rider+' on it':''),t)}
  for(const t of s.things)if(t.big||holding(t.id)||dist(p,placeOf(s,t))<16)names.usable.push(thingName(s,t))
  for(const [label,[x,z]] of Object.entries(indoors)){names.places.push(official[label]||label);if(place!=='out')add(label,{x,z})}
  for(const [label,t] of Object.entries(landmarks)){names.places.push(label);if(place!=='in'||label==='door')add(label,t)}
  if(s.flag){names.places.push('flag');add('the flag your host has put up',s.flag)}
  const garden=boardSpots.find(b=>b.id==='garden');names.places.push('garden board');if(place!=='in')add('garden board',garden)
  for(const m of s.grid.makes)if(m.name&&!names.places.includes(m.name)){names.places.push(m.name);if(place!=='in')add(m.name,{x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},m.by?', built by '+m.by:'')}
  for(const w of s.world.slice(-5))if(!names.places.includes(w.name)){names.places.push(w.name);if(place==='out')add(w.name,lots[w.lot])}
  for(const o of parts){names.usable.push(o.name);add(o.name,o.q,o.on?', on':', off')}
  const rest=Object.keys(s.people).filter(o=>o!==n&&!s.people[o].away).sort((a,b)=>dist(p,s.people[a])-dist(p,s.people[b]))
  names.people=rest
  const others=rest.slice(0,14).map(o=>(o==='You'?'Your host (You)':o)+' is '+metres(dist(p,s.people[o]))+', '+side(p,s.people[o])+(o==='You'?'':', '+doingText(s,o))+(s.people[o].held?', holding '+label(s,s.people[o].held):''))
  near.sort((a,b)=>a[0]-b[0])
  // What the made things are, not only what they are called. Their own come first.
  const things=[...s.things].sort((a,b)=>(b.by===n)-(a.by===n)||dist(p,placeOf(s,a))-dist(p,placeOf(s,b))).slice(0,8).map(t=>thingName(s,t)+(t.what?' = '+text(t.what,70):'')+', '+(t.by===n?'yours':t.by?'made by '+t.by:'nobody made it')+(t.does.length?', can '+t.does.join(', '):'')+(p.ride===t.id?', you sit on it':', '+metres(dist(p,placeOf(s,t)))+' away'))
  return {near:near.slice(0,16).map(r=>r[1]),others,things,...names,parts}
}
export const label=(s,id)=>kindOf(id)==='thing'?byId(s,id)?.name||'a gadget':id==='ball'?'basketball':kindOf(id)
export function whereText(s,n){
  const p=s.people[n],place=zone(p),t=s.sky.hour,hold=['held','heldLeft'].filter(k=>p[k]).map(k=>'the '+label(s,p[k])+' in your '+(k==='held'?'right':'left')+' hand'),away=['belt','pocket'].filter(k=>p[k]).map(k=>label(s,p[k])+' in your '+k)
  const ride=p.ride&&byId(s,p.ride)
  let spot=place==='in'?'inside the Egg':place==='deck'?'on the terrace in front of the door':'outside in the open land'
  if(place==='out'){const l=Object.entries(landmarks).sort((a,b)=>dist(p,a[1])-dist(p,b[1]))[0];if(dist(p,l[1])<9)spot='outside, by the '+l[0]}
  return 'You are '+(ride?'sitting on '+ride.name+', ':p.seated?'sitting on the bench, ':p.ground?'sitting on the ground, ':'standing ')+spot+(p.y>.6?', '+p.y.toFixed(1)+' m above the ground':'')+'. It is '+Math.floor(t)+':'+String(Math.floor(t%1*60)).padStart(2,'0')+(t<6.2||t>19.6?', dark':', daylight')+', weather '+s.sky.weather+'. '+
    (hold.length?'You hold '+hold.join(' and ')+'.':'Your hands are empty.')+(away.length?' You carry '+away.join(', ')+'.':'')
}
export function scene(s,n){
  const p=s.people[n],m=s.minds[n],around=surroundings(s,n)
  return {where:whereText(s,n),near:around.near,others:around.others,things:around.things,people:around.people,places:around.places,small:around.small,rides:around.rides,usable:around.usable,
    heard:m.hearing===false?[]:m.heard.filter(h=>s.time-h.at<25&&!/^picked up/.test(h.what)).slice(-5).map(h=>h.what),
    said:s.chat.filter(c=>c.channel==='Room').slice(-6).map(c=>(c.from==='You'?'Host':c.from)+': '+c.text.slice(0,150)),
    holding:!!(p.held||p.heldLeft),full:!!(p.held&&p.heldLeft),riding:!!p.ride,ball:!!s.items.football&&zone(p)!=='in',
    book:(m.book||[]).map(r=>r.text)}
}

// ---------- From a step to engine work ----------
// Returns a job: {text, ops} for the body, or one of {say, ask, write, wait, begin}.
export function compile(s,n,step){
  const p=s.people[n],pre=[],named=v=>text(v,40),up=()=>{if(p.seated||p.sitProgress)pre.push({op:'stand'});if(p.ground)pre.push({op:'getup'});if(p.ride)pre.push({op:'off'})}
  const find=v=>{
    const t=named(v).toLowerCase(),part=nearParts(s,p,30).find(o=>o.name===t);if(part)return {part}
    const thing=s.things.find(o=>o.id===t||thingName(s,o).toLowerCase()===t)||s.things.filter(o=>o.name.toLowerCase()===t).at(-1);if(thing)return {thing,id:thing.id}
    const kind=t==='basketball'?'ball':t,list=Object.keys(s.items).filter(id=>(id===kind||kindOf(id)===kind)&&!s.items[id].hidden).sort((a,b)=>(carrier(s,a)===n?-9:0)-(carrier(s,b)===n?-9:0)||dist(p,s.items[a])-dist(p,s.items[b]))
    return list.length?{id:list.find(id=>!carrier(s,id)||carrier(s,id)===n)||list[0]}:{}
  }
  const ref=v=>{const f=find(v);return f.part?{x:f.part.q.x,z:f.part.q.z}:f.thing?f.thing.id:f.id||(named(v)==='game table'?'game':named(v))}
  // Taking something works the same inside and outside. A full right hand uses the left one.
  const take=id=>{
    const who=carrier(s,id)
    if(who===n){const at=slots.find(k=>p[k]===id);return at==='held'||at==='heldLeft'?[]:[{op:'retrieve',target:at}]}
    if(p.held&&p.heldLeft)pre.push({op:'drop',hand:'right'})
    const hand=p.held&&!p.heldLeft?'left':'right',b=s.items[id],room=zone(b)==='in'&&kindOf(id)!=='thing'
    return [room?{op:'approach',target:id}:{op:'go',to:id,near:.7},{op:'take',target:id,hand}]
  }
  const job=(about,ops)=>({text:about,ops:[...pre,...ops]})
  switch(step.do){
    case 'go':{
      // On a vehicle, going somewhere means driving there, except into the Egg.
      const t=p.ride&&byId(s,p.ride),to=t&&t.does.some(d=>d==='drive'||d==='fly')&&whereIs(s,n,ref(step.to))
      if(to&&zone(to)==='out')return job('drive to '+step.to,[{op:'drive',to:ref(step.to)}])
      up()}return job('go to '+step.to,[{op:'go',to:ref(step.to),run:!!step.run}])
    case 'follow':up();return {...job('follow '+step.who,[{op:'follow',to:named(step.who),seconds:step.seconds||0}]),endless:!step.seconds}
    case 'circle':up();return job('walk around '+step.around+' '+(step.times||1)+' times',[{op:'circle',to:ref(step.around),times:step.times||1,run:!!step.run}])
    case 'walk':up();return job('walk '+(step.forward||0)+' m forward, '+(step.right||0)+' m right',[step.forward&&{op:'walk',amount:step.forward},step.right&&{op:'sidestep',amount:step.right}].filter(Boolean))
    case 'turn':up();return job('turn '+step.degrees+'°',[{op:'turn',amount:step.degrees}])
    case 'jump':up();return job('jump '+(step.times||1)+' times',Array.from({length:clamp(step.times||1,1,10)},()=>({op:'jump'})))
    case 'sit':if(p.seated)return {text:'sit',ops:[],result:'Already sitting'};up();return job('sit on the bench',[{op:'sit',target:'bench'}])
    case 'stand':if(!p.seated&&!p.sitProgress&&!p.ground&&!p.ride)return {text:'stand',ops:[],result:'Standing'};up();return job('stand up',[])
    case 'sit on the ground':up();return job('sit down on the ground',[{op:'sitdown'}])
    case 'greet':up();return job('offer '+step.who+' a '+step.how,[{op:'greet',to:named(step.who),kind:step.how,seconds:14}])
    case 'body':return job('move the body, '+step.poses.length+' poses',[{op:'body',frames:movement(step.poses)}])
    case 'look':return job('look at '+step.at,[{op:'face',to:ref(step.at),seconds:1.2}])
    case 'point':return job('point at '+step.at,[{op:'point',to:ref(step.at),seconds:clamp(step.seconds||2,1,20)}])
    case 'take':{up();const f=find(step.what);if(!f.id)return {text:'take '+step.what,ops:[],result:'There is no '+step.what+' to take',bad:true};if(f.thing?.big)return {text:'take '+step.what,ops:[],result:'It is too big to carry',bad:true};const ops=take(f.id);return ops.length?job('take the '+step.what,ops):{text:'take the '+step.what,ops:[],result:'Already in the hand'}}
    case 'drop':return job('put it down',[...(p.held?[{op:'drop',hand:'right'}]:[]),...(p.heldLeft?[{op:'drop',hand:'left'}]:[])])
    case 'give':{
      up();if(!p.held&&!p.heldLeft)return {text:'give',ops:[],result:'My hands are empty',bad:true}
      return job('give the '+label(s,p.held||p.heldLeft)+' to '+step.who,[...(p.held?[]:[{op:'swap'}]),{op:'go',to:named(step.who),near:.95},{op:'give',target:named(step.who)},{op:'handover',to:named(step.who)}])
    }
    case 'throw':up();return job('throw at '+step.at,[{op:'toss',to:ref(step.at),power:step.power||50}])
    case 'kick':up();return job('kick the football to '+step.to,[{op:'kick',to:ref(step.to),power:step.power??50,lift:step.power>70?14:4}])
    case 'use':{
      const f=find(step.what),at=step.at&&step.at!=='nothing'?ref(step.at):''
      if(f.part){up();return job('use '+step.what,[{op:'press',at:f.part.at}])}
      if(!f.thing)return {text:'use '+step.what,ops:[],result:'There is nothing like that here',bad:true}
      const small=!f.thing.big&&at&&![p.held,p.heldLeft].includes(f.id);if(!p.ride)up()
      return job('use '+f.thing.name+(at?' at '+step.at:''),[...(small?take(f.id):[]),{op:'fire',id:f.id,to:at}])
    }
    case 'ride':{const f=find(step.what);if(!f.thing)return {text:'ride',ops:[],result:'There is nothing like that to ride',bad:true};if(p.ride===f.id)return {text:'ride '+step.what,ops:[],result:'Already on it'};up();return job('get on '+f.thing.name,[{op:'ride',id:f.id}])}
    case 'drive':return job('drive to '+step.to,[{op:'drive',to:ref(step.to)}])
    case 'get off':return p.ride?{text:'get off',ops:[{op:'off'}]}:{text:'get off',ops:[],result:'Not on anything'}
    case 'say':return {say:text(step.text,300)}
    case 'ask':return {ask:text(step.text,200),who:named(step.who)}
    case 'write':return {write:text(step.text,260)}
    case 'wait':return {wait:clamp(step.seconds||1,.5,60)}
    case 'start':{const kind=begins[step.activity];return kind?{begin:{kind,idea:text(step.idea,160),with:step.together&&step.together!=='alone'?named(step.together):null}}:{text:'start '+step.activity,ops:[],result:'Unknown activity',bad:true}}
  }
  return {text:text(step.do,20),ops:[],result:'I do not know how to do that',bad:true}
}
export const begins={draw:'draw',build:'build','outside build':'site',invent:'invent',football:'football',music:'music',dance:'dance',hoops:'hoops','tic-tac-toe':'game',garden:'garden',talk:'talk',nap:'nap',snack:'snack',stargaze:'stargaze',gallery:'gallery',rest:'rest',watch:'watch'}

// ---------- Jobs: one step after another, each with its measured result ----------
// Everything that happened in an activity, for its owner to read. The number only grows, the list stays short.
const note=(a,line)=>{a.log=[...a.log,line].slice(-40);a.lines=(a.lines||0)+1}
export function settle(a,r){
  const j=a.job;a.job=null;a.fails=0
  note(a,'- '+j.text+': '+(r?.ok?'':'did not work. ')+text(r?.result||'done',170))
  a.good=r?.ok?(a.good||0)+1:a.good||0
  if(!r?.ok){a.trouble=(a.trouble||0)+1;if(!j.keep){a.jobs=[];a.fin=false;a.then=null}}
}
function work(s,n,a,k){
  if(a.job){
    // It was interrupted, by a handshake for example. The same step goes on.
    if((a.job.again=(a.job.again||0)+1)>4){settle(a,{ok:false,result:'It was interrupted too often'});return null}
    return k.act(a.job.ops)
  }
  const step=a.jobs?.shift()
  if(!step)return null
  const j=step.do?compile(s,n,step):step
  if(j.say)return note(a,'- said: “'+j.say+'”'),{tell:j.say,wait:.9}
  if(j.write)return note(a,'- wrote in the notebook: '+j.write),{write:j.write,wait:1.2}
  if(j.wait)return note(a,'- waited '+j.wait+' seconds'),{wait:j.wait}
  if(j.ask)return note(a,'- asked '+j.who+': “'+j.ask+'”'),{ask:j.ask,who:j.who,wait:1}
  if(j.begin)return {begin:j.begin}
  if(!j.ops.length){a.job=j;settle(a,{ok:!j.bad,result:j.result||'done'});return k.wait(.2)}
  if(j.endless)a.endless=true
  a.job=j
  return k.act(j.ops)
}

// ---------- Building outside ----------
export const SITE=24
// Free ground for a new project, close to where the resident is.
export function siteFor(s,p){
  const from=zone(p)==='out'?p:makers,near=(x,z)=>Math.hypot((x+SITE/2)*B-from.x,(z+SITE/2)*B-from.z)
  const spots=[]
  for(let x=-110;x<=86;x+=4)for(let z=-110;z<=86;z+=4)spots.push([near(x,z),x,z])
  spots.sort((a,b)=>a[0]-b[0])
  // The flag stays reachable, so a building goes next to it and never around it.
  const fx=s.flag?s.flag.x/B:1e9,fz=s.flag?s.flag.z/B:1e9
  const wall=(x,z)=>{const why=reserved(s,x,z);return why&&why!=='a tree'}
  for(const [,x,z] of spots){
    if(fx>x-3&&fx<x+SITE+3&&fz>z-3&&fz<z+SITE+3)continue
    if(s.grid.makes.some(m=>x<m.x+m.w+2&&x+SITE+2>m.x&&z<m.z+m.d+2&&z+SITE+2>m.z))continue
    let bad=false
    for(let i=0;i<=SITE&&!bad;i+=3)for(let j=0;j<=SITE&&!bad;j+=3)bad=!!wall(x+i,z+j)||!!cell(s,x+i,0,z+j)
    if(!bad)return {x,z,w:SITE,d:SITE}
  }
  return null
}
// Trees on the building ground are cut down first.
export function clearing(s,m){
  const out=[]
  trees.forEach((t,i)=>{if(!s.grid.felled?.includes(i)&&t.x>m.x*B-.8&&t.x<(m.x+m.w)*B+.8&&t.z>m.z*B-.8&&t.z<(m.z+m.d)*B+.8)out.push(i)})
  return out
}
const facing=v=>Math.max(0,dirNames.indexOf(v))
// One decided placement becomes a list of cells, lowest first.
export function spread(m,r,limit=700){
  const lo=[0,1,2].map(i=>Math.min(r.from[i],r.to[i])),hi=[0,1,2].map(i=>Math.max(r.from[i],r.to[i])),out=[],top=[m.w-1,39,m.d-1]
  for(let y=Math.max(0,lo[1]);y<=Math.min(top[1],hi[1]);y++)for(let z=Math.max(0,lo[2]);z<=Math.min(top[2],hi[2]);z++)for(let i=Math.max(0,lo[0]);i<=Math.min(top[0],hi[0]);i++){
    const x=z%2?Math.min(top[0],hi[0])+Math.max(0,lo[0])-i:i
    // Hollow means walls all around, without floor and roof when it is taller than two.
    if(r.hollow&&x>lo[0]&&x<hi[0]&&z>lo[2]&&z<hi[2]&&!(hi[1]-lo[1]<2))continue
    out.push([m.x+x,y,m.z+z,r.kind||'',facing(r.facing),r.data|0])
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
const letters=Object.fromEntries(palette.map((k,i)=>[k,'WCROYGMTBNUPKAXDSLIHJEFQVZwcroygmtbnupkaxdslihjefqvz0123456789'[i]||'?']));letters.head='='
// What stands on the site, cut to the part that is in use, with rulers.
export function siteView(s,m){
  let x0=99,x1=-1,z0=99,z1=-1,top=-1;const used=new Set()
  for(let y=0;y<40;y++)for(let z=0;z<m.d;z++)for(let x=0;x<m.w;x++){const c=cell(s,m.x+x,y,m.z+z);if(c){used.add(c[0]);x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);top=y}}
  if(top<0)return ''
  const rows=[];let last='',from=0
  const flush=y=>{if(last)rows.push('y '+(from===y-1?from:from+' to '+(y-1))+':\n'+last)}
  for(let y=0;y<=top;y++){
    const layer=[]
    for(let z=z0;z<=z1;z++){let t='';for(let x=x0;x<=x1;x++){const c=cell(s,m.x+x,y,m.z+z);t+=c?letters[c[0]]:'.'}layer.push('z'+z+' '+t)}
    const now=layer.join('\n')
    if(now!==last){flush(y);last=now;from=y}
  }
  flush(top+1)
  return 'Each row runs from x '+x0+' to x '+x1+'.\n'+rows.join('\n')+'\n'+[...used].map(k=>letters[k]+' '+k).join(', ')
}
export function powerText(s,m){
  const out=[]
  for(let y=0;y<40&&out.length<16;y++)for(let z=0;z<m.d;z++)for(let x=0;x<m.w;x++){
    const c=cell(s,m.x+x,y,m.z+z)
    if(c&&kinds[c[0]].part&&!['wire','battery'].includes(c[0])&&out.length<16)out.push(c[0]+' ['+[x,y,z]+'] '+(c[0]==='door'?(c[2]?'open':'closed'):c[2]?'on':'off'))
  }
  const dead=cutOff(s,m);return out.length?'Working parts right now: '+out.join(', ')+'.'+(dead.length?' Without any power source: '+dead.slice(0,6).map(([k,...at])=>k+' ['+at+']').join(', ')+'.':''):''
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
      if(a.then==='cannot')return {fail:a.reason||'It is not possible here'}
      if(a.then||a.fin)return done
      if(a.turn>=(a.must?30:14))return a.must&&!a.good?{fail:'It did not work after many tries'}:done
      return {need:'act'}
    },
    site(s,n,a){
      const p=s.people[n];a.jobs??=[];a.log??=[]
      if(p.held&&!a.job)return act([...loose(p),{op:'drop',hand:'right'}])
      let m=s.grid.makes.find(q=>q.id===a.make)
      if(!m){
        if(a.make)return {fail:'The building ground is gone'}
        const with_=a.mate&&doing(s,a.mate)
        if(a.guest&&with_?.kind==='site'){if(!with_.make)return wait(.6);a.make=with_.make;return wait(.1)}
        const old=a.join&&s.grid.makes.find(q=>q.id===a.join||q.name===a.join)
        if(old){a.make=old.id;old.open=true;return wait(.1)}
        // The host's flag marks where the next building belongs.
        const spot=siteFor(s,s.flag&&(/\b(?:flag|there|here)\b/i.test(a.idea||'')||a.host)?s.flag:p)
        if(!spot)return {fail:'There is no free building ground left'}
        const id=(s.grid.makeId=(s.grid.makeId||0)+1);a.make=id
        s.grid.makes.push(m={id,name:'',by:n,at:Math.round(s.time),...spot,open:true,log:[],turn:0,idea:a.secret?'':a.idea||'',ask:a.ask||null});s.heavy++
      }
      const middle_={x:(m.x+m.w/2)*B,z:(m.z+m.d/2)*B},edge={x:middle_.x+(p.x>middle_.x?1:-1)*(m.w*B/2+.8),z:clamp(p.z,m.z*B,(m.z+m.d)*B)}
      if(!a.here){a.here=true;return act([...loose(p),{op:'go',to:edge,near:1.2,run:true}])}
      if(!m.cleared){m.cleared=true;const cut=clearing(s,m);if(cut.length){(s.grid.felled??=[]).push(...cut);s.heavy++}}
      const job=work(s,n,a,k),fresh=(a.lines||0)-(a.copied||0)
      if(fresh>0){m.log=[...m.log,...a.log.slice(-fresh)].slice(-24);a.copied=a.lines}
      if(job)return job
      // Finished means that it stands. When something went wrong they look at it once more.
      const dead=a.then==='finished'&&!m.done?cutOff(s,m):[]
      if(dead.length&&(a.dark=(a.dark||0)+1)<3&&m.turn<(a.must?26:18)){a.then=null;m.log.push('- Not finished yet: '+dead.slice(0,4).map(([k,...at])=>k+' ['+at+']').join(', ')+' can never work, no power source is connected.')}
      if(a.then==='finished'&&!m.done&&(a.lines||0)>(a.mark||0)&&a.log.slice((a.mark||0)-a.lines).some(l=>/did not work|[Oo]ut of reach|not get near|would float|needs a block|standing there/.test(l))&&(a.redo=(a.redo||0)+1)<4&&m.turn<(a.must?26:18)){a.then=null;m.log.push('- Not everything worked, so it is not finished yet.')}
      // Whoever wants to stop after placing something sees the result first, once.
      if(a.then==='finished'&&!m.done&&!a.checked&&(a.lines||0)>(a.mark||0)&&m.turn<(a.must?26:18)){a.then=null;m.log.push('- Everything you planned is placed. Now look at it: is it really what was wanted, with every part that was named?')}
      if(!a.then&&(a.lines||0)>(a.mark||0))a.checked=true
      a.title=m.name
      if(a.then||m.done||m.turn>=(a.must?26:18)){
        if(!m.done&&a.then!=='give up'){m.done=true;m.open=false;m.name||=text(a.name||(a.secret?'':a.idea),40)||'Something new';a.title=m.name;a.told='“'+m.name+'” now stands outside';s.heavy++;record(s,n,'site','finished “'+m.name+'” outside',{ask:a.ask||null});return {act:[],say:'built',...wait(.2)}}
        return done
      }
      return {need:'site'}
    },
    invent(s,n,a){
      const p=s.people[n];a.jobs??=[];a.log??=[]
      if(p.held&&!a.job)return act([...loose(p),...emptyHand(p,a)])
      const job=work(s,n,a,k)
      if(job)return job
      if(a.good){const t=s.things.find(t=>t.by===n&&t.at>=a.at-1&&t.name===a.title);a.told='It is called “'+a.title+'”'+(t?.big?' and stands here outside':' and lies on the ground here')+', it can '+(t?.does||[]).join(', ');record(s,n,'invent','made “'+a.title+'”',{ask:a.ask||null});return done}
      if(a.then==='give up')return {fail:'No working design'}
      if(!a.moved&&(p.seated||p.ride||p.ground)){a.moved=true;return act(loose(p))}
      if(a.trouble>2)return {fail:'It could not be put together here'}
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
      if(a.then||a.turn>=44)return done
      if(dist(p,{x:pitch.x,z:pitch.z})>pitch.rx+6)return act([...loose(p),{op:'go',to:'pitch',near:4,run:true}])
      return {need:'play'}
    },
    outside(s,n,a){
      const spots=Object.keys(landmarks).filter(t=>!['door','terrace','red goal','blue goal'].includes(t))
      const to=a.pick||spots[Math.floor(s.time*7)%spots.length];a.pick=to
      return visit(s,n,a,[...loose(s.people[n]),{op:'go',to}],()=>whereText(s,n)+' You went for a walk to the '+to+'. Around you: '+surroundings(s,n).near.slice(0,6).join('; ')+'.')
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
