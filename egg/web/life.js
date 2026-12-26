// Free time. Asks each resident what they want to do, and then asks again for every
// stroke, block, phrase, throw and word. The answers become small steps for the
// engine. The scripted demo with its built-in library runs only when the host picks
// it or when there is no model on this PC, and it is labelled.
import {enqueue,halt,say as post} from './engine.js'
import {catalog,possible,begin,finishDoing,next,peerOf,growing,others,open,around} from './agenda.js'
import {compile,scene,surroundings,doingText,spread,ground,siteView,siteKinds,powerText,playText,playJob,label as itemName} from './agent.js'
import {quick} from './orders.js'
import {member} from './cast.js'
import {drawings,builds,find,beyond,line,chatter,page,seedsFor} from './library.js'
import {strokes} from './drawing.js'
import {expand} from './build.js'
import {compose,styleNames} from './music.js'
import {limits,strokeOps,strokeText,place,views,phrase} from './own.js'
import {moods,weathers,seeds,dances,emotes,hoop} from './places.js'
import {isNight,winner,wins,record} from './activities.js'

const pick=(list,r=Math.random)=>list[Math.floor(r()*list.length)]
const has=(text,list)=>list.find(k=>text.toLowerCase().includes(k))
const words=[
  ['build',/\b(?:build|construct|make (?:me |us )?an? (?:house|castle|tower|bridge|city|temple|tree ?house|statue|lighthouse|spaceship)|lay (?:some )?blocks?)\b/i],
  ['draw',/\b(?:draw|sketch|doodle|paint(?! can)|illustrate)\b/i],
  ['music',/\b(?:play (?:me |us )?(?:a |some |the )?(?:song|tune|music|piano|melody|something)|piano|compose)\b/i],
  ['dance',/\bdanc(?:e|ing)\b/i],
  ['hoops',/\b(?:hoops?|basketball|shoot (?:some )?(?:hoops|baskets?|the ball)|score a basket)\b/i],
  ['game',/\b(?:tic[- ]?tac[- ]?toe|noughts and crosses|play (?:a |the )?(?:board )?game)\b/i],
  ['garden',/\b(?:garden|plant (?!pot)|water the|harvest)\b/i],
  ['stargaze',/\b(?:telescope|stargaz\w*|look at the (?:stars|sky))\b/i],
  ['weather',/\bmake it (?:rain|snow)|\b(?:aurora|fireflies)\b/i],
  ['lights',/\b(?:change|set|turn) (?:the )?(?:lights?|lamp|mood)\b|\bparty (?:lights|mode)\b/i],
  ['highfive',/\bhigh[- ]?five\b/i],
  ['nap',/\b(?:take a nap|go to sleep|have a nap)\b/i],
  ['snack',/\b(?:eat (?:the |an? )?(?:apple|orange|snack|fruit)|have a snack)\b/i],
  ['write',/\b(?:write (?:a |in your )?(?:note|diary|journal|poem|story))\b/i]
]
// Plain activity requests in the host's chat. Everything else keeps the
// measured, eye-based path in controller.js.
export function activityRequest(text){
  if(/\b(?:don't|do not|stop|never|without)\b/i.test(text)||/^\s*(?:what|who|where|why|when|did|do you|are you|have you|how)\b/i.test(text))return null
  if(/\b(?:left|right) (?:hand|arm)\b|\bline from\b|\berase\b|\bwipe\b/i.test(text))return null
  const hit=words.find(([,r])=>r.test(text))
  if(!hit)return null
  const idea=text.replace(/^(?:\s*(?:hey|hi|ok|okay|please|leo|nia|both|can you|could you|would you|let's|lets|and)\b[\s,:!]*)+/i,'')
    .replace(/^(?:please\s+)?(?:build|construct|draw|sketch|doodle|paint|illustrate|compose|play|make|plant|write)\s+(?:me\s+|us\s+)?/i,'').replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim().slice(0,120)
  return {kind:hit[0],idea}
}
// Turn a request or a model's choice into arguments the planner understands.
export function goalFor(kind,idea='',extra={}){
  const text=String(idea),data={}
  if(kind==='dance'){const k=has(text,dances);if(k)data.style=k;else data.styles=[pick(dances),pick(dances)]}
  if(kind==='lights'||kind==='weather')data.open=true
  if(kind==='lights')data.pick=has(text,moods)||(/night|sleep|warm|calm/i.test(text)?'cozy':/disco|dance|club/i.test(text)?'party':pick(moods))
  if(kind==='weather')data.pick=has(text,weathers)||(/firefl/i.test(text)?'fireflies':/sun|stop/i.test(text)?'clear':/north|green sky/i.test(text)?'aurora':pick(weathers.slice(1)))
  if(kind==='garden'){const k=seedsFor(text);if(k)data.seed=k;else data.pick=pick(seeds)}
  if(kind==='emote')data.pick=has(text,emotes)||pick(emotes)
  if((kind==='lights'||kind==='weather')&&(has(text,[...moods,...weathers])||/night|sleep|warm|calm|disco|club|firefl|sun|stop|north|green sky/i.test(text)))data.open=false
  if(kind==='gallery')data.piece=text||Math.floor(Math.random()*12)
  if(kind==='talk'){data.max=4;data.pause=1.2;if(/sit|bench/i.test(text))data.sit=true}
  if(kind==='rest'&&/sit|bench/i.test(text))data.sit=true
  if(kind==='outside'&&text)data.pick=text
  if(['snack','wander'].includes(kind)&&text)data.pick=has(text,['apple','orange','garden','telescope','stage','gallery','piano','lamp'])||undefined
  return {kind,idea:text,...extra,data:{...data,...extra.data}}
}

// Words that give an activity away. A line about something else is not spoken.
const about={draw:/\b(?:draw\w*|sketch\w*|paint\w*|doodl\w*)\b/i,build:/\b(?:buil[dt]\w*|blocks?|bricks?|stack\w*)\b/i,music:/\b(?:piano|songs?|tunes?|melod\w+|music|compos\w+|play\w* something)\b/i,
  dance:/\b(?:danc\w+|moves?)\b/i,hoops:/\b(?:hoops?|baskets?|basketball|shots?)\b/i,game:/\b(?:tic\W?tac\W?toe|game|match|three in a row)\b/i,garden:/\b(?:garden\w*|plant\w*|harvest\w*|water\w*|seeds?)\b/i,
  nap:/\b(?:nap|sleep|rest)\b/i,snack:/\b(?:snack|eat|apple|orange|fruit|hungry)\b/i,lights:/\b(?:lights?|lamps?|glow\w*)\b/i,weather:/\b(?:weather|sky|rain\w*|snow\w*|firefl\w+|aurora|clear)\b/i,
  stargaze:/\b(?:telescope|stars?|sky)\b/i,gallery:/\b(?:gallery|drawings?|wall|pictures?)\b/i,highfive:/\b(?:high five|up top|hand)\b/i,stretch:/\bstretch\w*\b/i,wander:/\b(?:look\w*|walk\w*|wander\w*|around)\b/i}
// A line about some other activity is not spoken, so words and deeds stay together.
export function honest(plan,text,idea=''){
  if(!text)return false
  if(['talk','write','rest','watch','task','site','invent','football','outside','resume'].includes(plan.kind))return true
  const low=text.toLowerCase()
  if(about[plan.kind]?.test(low)||beyond(null,idea).some(w=>low.includes(w.replace(/s$/,''))))return true
  return !['draw','build','music','dance','hoops','garden','nap'].some(k=>k!==plan.kind&&about[k].test(low))
}

// What just happened, in plain facts. The resident finds the words, or stays quiet.
const moments={
  request:d=>d.ask+' asked you to do this: '+d.idea+'. You said yes and start with it yourself right now. Tell '+d.ask+' by name.',
  thanks:d=>d.ask+' just supported the stream'+(d.what?' ('+d.what+')':'')+'. Thank them by name.',
  built:d=>'The building “'+d.title+'” is finished. It now stands outside in the valley.',
  scored:()=>'Your last throw went through the hoop.',
  won:d=>'You just won a round of tic-tac-toe against '+d.peer+'.',lost:d=>'You just lost a round of tic-tac-toe against '+d.peer+'.',
  gaveUp:d=>'You tried to do what '+(d.ask||'your host')+' asked for'+(d.what?' ('+d.what+')':'')+', and it did not work'+(d.why?', because: '+d.why:'')+'. Say so honestly, and say why.',
  did:d=>'You just finished what your host asked for: '+d.what+'. Tell your host briefly that it is done.',
  nextTurn:d=>'Your host asked you for something, but '+d.peer+' is using that place right now. You will do it right after.',
  nextBuild:()=>'Your host asked you for a new building. The one on the rug has to be finished first, then you start it.',
  paused:()=>'Your host told you to stop. You stopped at once and stay where you are.',okay:d=>'Your host asked you to do this: '+(d.idea||'a small thing')+'. You start with it yourself right now.'
}
// Where and with what, so that nobody talks about clay and string.
const tools={draw:' You do it with a pen on the whiteboard.',build:' You do it with coloured blocks on the building rug.',music:' You do it at the piano.',dance:' You do it on the free floor in the middle of the room.'}
const optional=['built','scored','won','lost']

export function createLife(s,{brain,ready,demo=()=>!ready(),picture,eyes,engaged,speak,changed,random=Math.random}){
  const thinking={},hold={},rest={},last={},epoch={},waiting={}
  const crew=()=>Object.keys(s.minds)
  s.requests??=[];s.credits??={};s.settings={auto:true,poll:0,approve:false,chatty:1,...s.settings}
  // A resident who moves in, or who is back after a restart.
  function welcome(n){
    const m=s.minds[n];s.cast[n]??=member(n);epoch[n]??=0
    for(const k of ['tasks','book','asks','recent'])m[k]??=[]
    for(let a=m.doing;a;a=a.under){a.sent=undefined;delete a.pending}
  }
  crew().forEach(welcome)
  if(s.plot)delete s.plot.asking

  // The caption is the public voice of the room. Private channels never reach it.
  function caption(n,text,ask){
    s.people[n].speaking=true
    // One voice at a time. A second speaker's line starts after the first one ends.
    const from=Math.max(s.time,(s.caption?.until||0)+.15),until=s.people[n].quiet=from+Math.min(9,.9+text.length*.062)
    if(from-s.time<8&&s.caption?.until>s.time)(s.lines2??=[]).push({id:++s.serial,who:n,text,at:from,until,ask:ask||null})
    else s.caption={id:++s.serial,who:n,text,at:s.time,until,ask:ask||null},speak?.(s.caption)
    s.lines2=s.lines2?.slice(-4)
    changed()
  }
  function tell(n,text,ask){
    text=String(text||'').replace(/\s+/g,' ').trim().slice(0,240)
    if(!text||!s.people[n])return
    if(last[n]?.text===text&&s.time-last[n].at<240)return
    last[n]={text,at:s.time}
    post(s,n,'Room',text);caption(n,text,ask)
  }
  // Conversation that needs no eyes or hands. The current activity continues.
  function converse(n,channel,text){
    const reply=t=>{
      if(channel==='Room')tell(n,t)
      else{post(s,n,channel,t);changed()}
    }
    const history=s.chat.filter(c=>c.channel===channel).slice(-7,-1).map(c=>(c.from==='You'?'Host':c.from)+': '+c.text.slice(0,200))
    if(demo())return reply(canned(n,'heard')||'I hear you.')
    let again=false
    const fallback=()=>{if(again)return reply('Sorry, I lost my thread. Say that again?');again=true;waiting[n].push(row)}
    const job=()=>ask(n,'reply',{text,history,private:channel!=='Room',guidance:s.minds[n].guidance||''})
    // Do not lose a message because the resident is choosing what to do.
    const row={job,use:r=>r.say?reply(r.say):fallback(),fallback}
    ;(waiting[n]??=[]).push(row);waiting[n]=waiting[n].slice(-4)
  }
  const canned=(n,kind,data)=>line(kind,n,data,random)
  const alone=n=>{const p=s.people[n];return !p.action&&!p.queue.length&&!p.asleep}
  // The body part of an answer: a laugh, a nod to think, or nothing.
  const gesture=(n,kind)=>{if(kind&&kind!=='none'&&alone(n)&&!s.people[n].seated&&!s.people[n].sitProgress&&!s.people[n].air)enqueue(s,n,[{op:'emote',target:kind}])}
  // Whether this is a moment to work without words. More talk with a higher setting.
  const hush=(n,a)=>!!a?.secret||s.time<(s.people[n].quiet||0)+15/Math.max(.05,s.settings.chatty)
  // React to something. A mind gets the facts and may stay silent. Only the demo has lines.
  function express(n,kind,data={},ask,channel='Room'){
    const out=t=>{if(t)channel==='Room'?tell(n,t,ask):(post(s,n,channel,t),changed())}
    if(demo())return out(canned(n,kind,{...data,ask:data.ask||ask}))
    const free=optional.includes(kind)
    if(!moments[kind]||free&&(hush(n)||waiting[n]?.length))return
    const job=()=>brain('remark',{...facts(n),where:moments[kind]({peer:peerOf(s,n),ask,...data})+(tools[data.kind]||''),optional:free})
    // Words that somebody waits for get a second try.
    const row={job,use:r=>{out(r.say);gesture(n,r.gesture)},fallback:()=>{if(!free&&!row.again){row.again=true;waiting[n].push(row)}}}
    ;(waiting[n]??=[]).push(row)
    waiting[n]=waiting[n].slice(-4)
  }

  // Compact facts only. No coordinates, private messages or image data.
  function facts(n){
    const m=s.minds[n],peer=peerOf(s,n)
    const level=v=>v<25?'low':v<60?'okay':'high'
    return {name:n,persona:s.cast[n]?.persona,cast:others(s,n),peer:peer||'nobody',language:s.settings.language||undefined,heat:(m.heat||1)*(s.settings.heat||1),hour:Math.floor(s.sky.hour)+':'+String(Math.floor(s.sky.hour%1*60)).padStart(2,'0'),night:isNight(s),weather:s.sky.weather,lights:s.sky.lights,
      feeling:Object.fromEntries(Object.entries(m.mood).map(([k,v])=>[{create:'creative',fun:'fun',social:'social',energy:'energy'}[k],level(v)])),
      recently:m.recent.slice(-6).map(r=>catalog[r.kind].label+(r.title?' “'+r.title+'”':'')),
      peerDoing:others(s,n).slice(0,8).map(k=>k+': '+doingText(s,k)).join('; '),place:whereShort(n),
      valley:[...s.world.slice(-8).map(w=>w.name),...s.grid.makes.filter(q=>q.name).slice(-8).map(q=>q.name)],gadgets:s.things.slice(-8).map(q=>q.name),gallery:s.gallery.slice(-6).map(g=>g.title),
      building:s.plot?{name:s.plot.name,done:Math.round(100*s.plot.done/s.plot.cells.length)+'%'}:null,
      garden:s.garden.map(b=>b?b.seed+(b.grown>=1?' (ripe)':b.water<.35?' (thirsty)':''):'empty'),
      hoops:s.hoops[n].made+' of '+s.hoops[n].shots,game:s.game.score,
      said:s.chat.filter(c=>c.channel==='Room').slice(-6).map(c=>c.from+': '+c.text.slice(0,120)),
      notes:s.notes2.filter(t=>t.by===n).slice(-2).map(t=>t.text),memory:m.book.slice(-14).map(r=>r.text)}
  }
  const whereShort=n=>Math.hypot(s.people[n].x,s.people[n].z)>7?'outside':'inside the Egg'
  async function ask(n,kind,data){
    const stamp=epoch[n]
    const result=await brain(kind,{...facts(n),...data})
    if(stamp!==epoch[n])throw Error('superseded')
    return result
  }
  function background(n,key,job,use,fallback){
    if(thinking[n])return
    const stamp=epoch[n],own=thinking[n]={key,at:s.time}
    changed()
    job().then(r=>{if(stamp===epoch[n]){s.minds[n].error='';use(r)}}).catch(e=>{
      if(stamp!==epoch[n])return
      s.minds[n].error=e.message;fallback()
    }).finally(()=>{if(thinking[n]===own)delete thinking[n];changed()})
  }

  // Requests from the host or the audience wait here in priority order.
  function request(r){
    const kind=r.kind,row={id:++s.serial,kind,idea:String(r.idea||'').slice(0,120),user:String(r.user||'').slice(0,40)||null,
      who:s.minds[r.who]?r.who:null,weight:Math.max(0,Math.min(100,Number(r.weight)||0)),at:s.time,status:s.settings.approve&&!r.host?'held':'waiting'}
    // Marks for work that was promised before: whose it is, how often it failed, and the build it belongs to.
    for(const k of ['own','secret','tries','credited','plot'])if(r.host&&r[k])row[k]=r[k]
    if(kind!=='ask'&&!catalog[kind])throw Error('Unknown request')
    s.requests.push(row)
    // Keep the best requests when a crowd arrives.
    if(s.requests.length>40)s.requests=s.requests.sort((a,b)=>b.weight-a.weight||a.at-b.at).slice(0,40)
    changed()
    return row
  }
  const queue=()=>s.requests.filter(r=>r.status==='waiting').sort((a,b)=>b.weight-a.weight||a.at-b.at)
  const drop=id=>{s.requests=s.requests.filter(r=>r.id!==id);changed()}
  // One station holds one resident, and one building goes up at a time.
  const users=(n,kind)=>others(s,n).filter(k=>s.minds[k].doing?.kind===kind)
  const joining=n=>!!s.plot||users(n,'build').some(k=>!s.minds[k].doing.cheered)
  const clash=(n,kind,idea)=>kind==='build'?!!idea&&joining(n):kind==='draw'?users(n,'draw').length>1:['music','hoops','stargaze'].includes(kind)?users(n,kind).length>0:kind==='garden'&&users(n,kind).length>1
  // The first request this resident could start right now.
  function upcoming(n){
    if(!s.requests.length)return null
    if(s.requests.some(r=>r.plot&&r.plot!==s.plot?.at))s.requests=s.requests.filter(r=>!r.plot||r.plot===s.plot?.at)
    const can=possible(s,n)
    return queue().find(r=>r.kind!=='ask'&&(!r.who||r.who===n)&&!clash(n,r.kind,r.idea)
      &&(can.includes(r.kind)||['emote','snack','stargaze','gallery','stretch','lights','weather','nap','write','garden','task','site','invent','football'].includes(r.kind))&&(r.kind!=='build'||!s.plot||r.plot))||null
  }
  function take(n){
    // Orders come first, then promises to others, then the audience.
    const list=s.minds[n].tasks,job=list.find(r=>r.must&&ripe(r)&&can(n,r))||list.find(r=>r.from&&ripe(r)&&can(n,r))
    if(job&&!demo())return {row:job}
    const row=upcoming(n)
    if(row){
      drop(row.id)
      return goalFor(row.kind,row.idea,{ask:row.user,request:row.id,host:row.own,secret:row.secret,tries:row.tries,credited:row.credited})
    }
    // A new building is wanted, so somebody has to finish the one on the rug.
    if(s.plot&&!users(n,'build').length&&(queue().some(r=>r.kind==='build'&&(!r.who||r.who===n))||s.minds[n].tasks.some(r=>ripe(r)&&r.goal?.kind==='build')))return goalFor('build')
    return null
  }
  // Promised work goes back in line instead of being forgotten.
  function again(n,a,failed){
    if(!a||a.under||a.row||a.guest||!a.host&&!a.ask||a.finished||a.cheered||a.left||a.kind==='music'&&(a.step||a.then))return
    const tries=(a.tries||0)+(failed?1:0)
    if(tries>2)return void express(n,'gaveUp',{what:a.secret?'':a.idea,why:s.minds[n].lastFail},a.ask)
    const plot=a.kind==='build'&&a.on&&a.on===s.plot?.at?a.on:null
    request({kind:a.kind,idea:plot?'':a.idea,user:a.ask,who:n,weight:a.host?100:60,host:true,own:!!a.host,secret:a.secret,tries,credited:true,plot})
  }
  function answer(){
    // Speaking needs no hands, so questions are answered during other work.
    const row=queue().find(r=>r.kind==='ask');if(!row||s.time<(hold.ask||0)||!demo()&&!ready())return
    const n=row.who||crew().filter(k=>!thinking[k]&&!s.people[k].asleep).sort((a,b)=>(s.people[a].quiet||0)-(s.people[b].quiet||0))[0]
    if(!n||thinking[n]||engaged(n)||s.time<(s.caption?.until||0))return
    drop(row.id);hold.ask=s.time+4
    if(!row.again)record(s,n,'ask',row.user+' asks: '+row.idea)
    const fallback=()=>{if(demo())tell(n,canned(n,'unsure',{ask:row.user}),row.user);else if(!row.again)s.requests.push({...row,again:true})}
    if(ready())background(n,'answer',()=>ask(n,'answer',{viewer:row.user,question:row.idea}),r=>r.say&&tell(n,r.say,row.user),fallback)
    else fallback()
  }
  function thank(user,what){
    const n=pick(crew(),random)
    s.credits[user]=(s.credits[user]||0)+1
    record(s,n,'thanks',user+(what?' · '+what:''),{ask:user})
    express(n,'thanks',{what},user)
  }

  // Audience votes. One vote per person, and the winner joins the queue.
  function openPoll(seconds=60){
    const pool=[['build','Build something big'],['draw','Draw a picture'],['music','Play the piano'],['game','Tic-tac-toe match'],['hoops','Hoops contest'],['dance','Dance party'],['weather','Change the weather'],['garden','Work in the garden']]
    const options=[]
    while(options.length<3){const o=pool.splice(Math.floor(random()*pool.length),1)[0];options.push({kind:o[0],label:o[1],votes:0})}
    s.poll={id:++s.serial,options,ends:s.time+seconds,voters:{}}
    record(s,null,'poll','Vote for what happens next');changed()
  }
  function vote(user,choice){
    const p=s.poll,i=Number(choice)-1
    if(!p||p.done||!p.options[i]||!user)return false
    const old=p.voters[user]
    if(old!==undefined)p.options[old].votes--
    else if(Object.keys(p.voters).length>5000)return false
    p.voters[user]=i;p.options[i].votes++;changed()
    return true
  }
  function pollStep(){
    const p=s.poll
    if(p&&!p.done&&s.time>=p.ends){
      const top=Math.max(...p.options.map(o=>o.votes)),best=pick(p.options.filter(o=>o.votes===top),random)
      p.done=s.time;p.winner=best.label;p.voters={}
      if(top>0){request({kind:best.kind,user:'chat',weight:20,host:true});record(s,null,'poll','Chat chose: '+best.label)}
      changed()
    }else if(p?.done&&s.time-p.done>8){s.poll=null;changed()}
    if(!s.poll&&s.settings.poll>0&&s.time-(hold.poll??(hold.poll=s.time))>s.settings.poll*60){hold.poll=s.time;openPoll()}
  }

  function autopilot(n){
    const m=s.minds[n],o=s.minds[peerOf(s,n)]?.doing,can=possible(s,n),recent=m.recent.slice(-6).map(r=>r.kind)
    const base={draw:3,build:3.4,music:2,dance:1.2,hoops:2,game:2,garden:1.6,talk:2.2,highfive:.7,stargaze:1,gallery:.9,write:.7,snack:.7,nap:.5,lights:.6,weather:.5,stretch:.4,wander:.6}
    const scored=can.filter(k=>base[k]).map(kind=>{
      const need=100-m.mood[catalog[kind].need];let w=base[kind]*(.5+need/70)
      const ago=[...recent].reverse().indexOf(kind)
      if(ago>=0)w*=[.02,.12,.3,.55,.75,.9][ago]
      if(kind==='build'&&(o?.kind==='build'||s.plot))w*=2.2
      if(kind==='dance'&&o?.kind==='music')w*=7
      if(kind==='garden'&&s.garden.some(b=>b?.grown>=1))w*=1.8
      if(kind==='nap')w*=m.mood.energy<20?6:1
      if(kind==='stargaze'&&isNight(s))w*=2
      if((n<peerOf(s,n))===(['build','garden','hoops','game'].includes(kind)))w*=1.2
      return [kind,w]
    })
    let r=random()*scored.reduce((t,[,w])=>t+w,0)
    const kind=(scored.find(([,w])=>(r-=w)<=0)||scored[0])[0]
    return goalFor(kind)
  }
  function start(n,goal,words){
    if(goal.row)return perform(n,goal.row)
    const mine=!demo(),a=begin(s,n,{...goal,mine})
    if(!a)return
    if(['draw','site','football','build'].includes(a.kind)&&a.with){a.mate=a.with;delete a.with}
    a.by=mine?'mind':'demo'
    for(const k of ['host','secret','tries'])if(goal[k])a[k]=goal[k]
    if(goal.ask){
      if(!goal.credited)s.credits[goal.ask]=(s.credits[goal.ask]||0)+1
      record(s,n,'request',goal.ask+' asked for '+(goal.idea||catalog[goal.kind].label.toLowerCase()),{ask:goal.ask})
      express(n,'request',{kind:goal.kind,ask:goal.ask==='chat'?'Chat':goal.ask,idea:goal.idea?goal.idea+(goal.kind==='lights'&&!/light/i.test(goal.idea)?' lights':''):catalog[goal.kind].label.toLowerCase()},goal.ask)
    }else if(words)tell(n,words)
    else if(mine){if(goal.host&&!goal.secret&&!goal.tries&&goal.kind!=='talk')express(n,'okay',{idea:(['draw','build','music','dance'].includes(goal.kind)?goal.kind.replace('music','play')+' ':'')+(a.idea||catalog[goal.kind].label.toLowerCase())+(goal.kind==='watch'?' '+peerOf(s,n):catalog[goal.kind].duo?' with '+peerOf(s,n):''),kind:goal.kind})}
    else if(!['build','gallery','talk'].includes(goal.kind)&&random()<(catalog[goal.kind].light?.45:.8)*s.settings.chatty)tell(n,canned(n,goal.kind))
    if(!goal.idea&&a.idea==='')delete a.idea
    // The first idea may come while the resident is still walking over.
    const early={draw:'stroke',build:'blocks',music:'phrase',dance:'moves',write:'note',task:'act',invent:'invent'}[goal.kind]
    if(mine&&(goal.ask||goal.host||a.jobs?.length))return changed()
    if(mine&&early&&!(goal.kind==='build'&&joining(n)))need(n,early)
    changed()
  }
  // Everything that can really happen now. The resident picks, and doing nothing counts.
  function plans(n){
    const peer=peerOf(s,n),beds=s.garden,out=[],free=around(s,n).filter(k=>open(s,k)).slice(0,4)
    const some=(list,k)=>{const left=[...list],row=[];while(left.length&&row.length<k)row.push(left.splice(Math.floor(random()*left.length),1)[0]);return row}
    const each=list=>list.map(pick=>({pick})),grown=beds.filter(b=>b?.grown>=1).length,dry=beds.filter(b=>b&&b.grown<1&&b.water<.4).length
    const rows={
      draw:()=>[{free:true}],music:()=>[{free:true}],dance:()=>[{free:true}],write:()=>[{free:true}],
      build:()=>joining(n)?[{about:s.plot?(s.plot.open?'go on with “':'help finish “')+s.plot.name+'”':'help '+peer+' with the new building'}]:[{free:true}],
      talk:()=>[...free.map(k=>({pick:'with '+k,with:k,about:doingText(s,k)})),...(free.length?[{pick:'on the bench with '+free[0],with:free[0]}]:[])],
      game:()=>free.slice(0,2).map(k=>({pick:'against '+k,with:k})),highfive:()=>free.slice(0,2).map(k=>({pick:'for '+k,with:k})),
      watch:()=>others(s,n).filter(k=>s.minds[k].doing&&!['watch','rest','talk'].includes(s.minds[k].doing.kind)).slice(0,3).map(k=>({pick:k,with:k,about:doingText(s,k)})),
      task:()=>[{free:true}],invent:()=>[{free:true}],site:()=>[{free:true},...s.grid.makes.filter(q=>q.name||q.open).slice(-3).map(q=>({pick:q.name||q.idea||'the open building ground',join:q.id,about:'go on building it'}))],
      football:()=>[{about:users(n,'football').length?users(n,'football').join(', ')+' already play':'nobody plays yet'}],outside:()=>each(some(['pond','campfire','hilltop','quarry','field','terrace'],3)),rest:()=>[{pick:'just stand here'},{pick:'sit on the bench'}],
      garden:()=>[{about:[grown&&grown+' ripe',dry&&dry+' thirsty',beds.filter(b=>!b).length+' empty'].filter(Boolean).join(', ')}],
      lights:()=>each(moods.filter(k=>k!==s.sky.lights)),weather:()=>each(weathers.filter(k=>k!==s.sky.weather)),
      gallery:()=>each(some([...new Set(s.gallery.map(g=>g.title))],3)),wander:()=>each(['garden','telescope','stage','piano']),
      snack:()=>each(['apple','orange'].filter(k=>!s.items[k].hidden))
    }
    for(const kind of possible(s,n))for(const row of rows[kind]?.()||[{}])out.push({kind,...row})
    for(const r of s.minds[n].tasks)if(ripe(r)&&!r.from&&out.length<50)out.push({kind:'resume',pick:r.text,row:r.id})
    return out
  }
  function choose(n){
    if(!demo()&&!ready())return
    const goal=take(n)
    if(goal)return start(n,goal)
    if(s.time<(rest[n]||0)||!s.settings.auto||!s.minds[n].initiative)return
    if(demo())return start(n,autopilot(n))
    const menu=plans(n)
    background(n,'choose',()=>ask(n,'choose',{plans:menu,quiet:hush(n),made:recentTitles(s.minds[n].recent.map(r=>r.title)).filter(Boolean).slice(-9)}),r=>{
      // The other one may have started a talk or a game with them in the meantime.
      if(s.minds[n].doing)return
      // A request may have arrived while they were thinking.
      const waiting=take(n)
      if(waiting)return start(n,waiting)
      const plan=menu.find(p=>p.kind===r.activity&&(p.pick||'')===(r.pick||''))
      if(plan?.row){const row=s.minds[n].tasks.find(q=>q.id===plan.row);if(row)perform(n,row);return}
      if(!plan||!possible(s,n).includes(plan.kind))return
      // The other one may have started or finished a building in the meantime.
      if(plan.kind==='build'&&joining(n)!==!plan.free)return start(n,goalFor('build'))
      const idea=plan.pick||(plan.free?r.idea||'':'')
      const goal=goalFor(plan.kind,plan.with&&plan.kind!=='talk'?'':idea,{data:{...(plan.with?{[plan.kind==='watch'?'who':'with']:plan.with}:{}),...(plan.join?{join:plan.join}:{})}})
      if(plan.kind==='talk')goal.idea=''
      start(n,goal,honest(plan,r.say,idea)?r.say:null)
    },()=>{hold[n]=s.time+4})
  }

  const recentTitles=list=>[...s.gallery.map(g=>g.title),...s.world.map(w=>w.name),...list]
  function fromLibrary(n,kind){
    const a=s.minds[n].doing,used=recentTitles([])
    if(!a)return
    a.pending=false
    // Say so when the shelves do not hold what somebody asked for.
    const shelf={drawing:drawings,blueprint:builds}[kind],promised=a.idea&&(a.ask||a.host)
    const piece=shelf&&a.idea&&find(shelf,a.idea),named=kind==='tune'&&styleNames.some(k=>(a.idea||'').toLowerCase().includes(k))
    const missed=promised&&(shelf?!piece:kind==='tune'&&!named&&beyond(null,a.idea).length)?a.idea:''
    if(kind==='drawing'){
      const d=a.idea&&find(drawings,a.idea)||pick(drawings.filter(t=>!used.includes(t.title)),random)||pick(drawings,random)
      a.strokes=strokes(d.parts);a.title=d.title;a.source='library'
    }else if(kind==='blueprint'){
      const b=a.idea&&find(builds,a.idea)||pick(builds.filter(t=>!used.includes(t.name)),random)||pick(builds,random)
      a.cells=expand(b);a.title=b.name;a.source='library'
      if(!missed)tell(n,canned(n,'build',{title:b.name}))
    }else if(kind==='tune'){
      const style=styleNames.find(k=>(a.idea||'').toLowerCase().includes(k))||(isNight(s)?pick(['calm','dreamy','sad'],random):pick(styleNames,random))
      const t=compose(style,random);a.notes=t.notes;a.title=t.title;a.source='composer'
    }else if(kind==='note'){a.text=page(random);a.source='library'}
    if(missed){
      const words=canned(n,'instead',{idea:missed,title:a.title,ask:a.ask||'our host'})
      a.secret?post(s,n,n,words):tell(n,words,a.ask)
    }else if(promised&&piece&&beyond(piece,a.idea).length)tell(n,canned(n,'closest',{title:a.title}),a.ask)
    changed()
  }
  // One decision for the work in hand. `use` turns the answer into movement and keeps
  // a plain record, because that is all they can remember of it.
  const seen=n=>s.minds[n].vision===false?undefined:eyes?.(n)||undefined
  const sheet=a=>a.board&&a.board!=='wall'?s.boards[a.board].lines:s.lines
  const jobText=r=>(r.part||r.kind)+': '+r.kind+' '+JSON.stringify(r.from)+' to '+JSON.stringify(r.to)+(r.hollow?' hollow':'')
  const cut=list=>Array.from({length:Math.ceil(list.length/200)},(_,i)=>({op:'blocks',list:list.slice(i*200,i*200+200),force:true}))
  const turns={
    act:(n,a)=>[{...scene(s,n),task:a.idea,from:a.from||undefined,must:!!a.must,queue:queued(n)},r=>{
      a.jobs=r.steps;a.see=r.think
      if(r.then==='cannot'){if(a.must&&!a.trouble&&(a.turn||0)<2)a.log.push('- You have not really tried yet. Try it.');else{a.reason=r.think;a.jobs=[];r.then='give up'}}
      else if(r.then!=='keep going'){a.fin=true;r.then='keep going'}
      else if(!r.steps.length&&(a.idle=(a.idle||0)+1)>2)a.fin=true
      if(r.then==='give up')r.then='cannot'
    }],
    site:(n,a)=>{
      const q=s.grid.makes.find(m=>m.id===a.make),mates=others(s,n).filter(k=>s.minds[k].doing?.make===a.make&&s.minds[k].doing.kind==='site')
      return [{kinds:siteKinds.all,plain:siteKinds.plain,subject:a.idea||q.idea,must:!!a.must,view:siteView(s,q),power:powerText(s,q),done:q.log.slice(),turn:q.turn,limit:a.must?26:18,
        with:mates.length?'You build this together with '+mates.join(', ')+'. '+mates.map(k=>k+' works on: '+(s.minds[k].doing.see||'nothing yet')).join('. '):''},r=>{
        const jobs=[],taken=new Set(Object.keys(s.grid.cells)),busy=new Set(Object.entries(s.grid.cells).filter(([,c])=>c[0]!=='wire'&&siteKinds.parts.has(c[0])).map(([k])=>k));a.mark=a.lines||0
        for(const w of r.remove){const list=spread(q,{...w,kind:''}).filter(([x,y,z])=>s.grid.cells[x+','+y+','+z]);for(const c of list){const k=c.slice(0,3).join();taken.delete(k);busy.delete(k)};if(list.length)jobs.push({text:'took away '+JSON.stringify(w.from)+' to '+JSON.stringify(w.to),ops:cut(list),keep:true})}
        const once=new Set();for(const w of r.place){const same=JSON.stringify([w.kind,w.from,w.to,w.facing,w.data]);if(once.has(same))continue;once.add(same);let all=spread(q,w);
          // A wire runs along things and never eats its way through them.
          if(w.kind==='wire')all=all.filter(c=>!taken.has(c.slice(0,3).join()));
          if(!all.length){if(w.kind==='wire')q.log.push('- '+jobText(w)+': other blocks are in that place already, wire needs its own free place');continue}const g=ground(s,q,all,taken),part=siteKinds.parts.has(w.kind),list=g.list.filter(([x,y,z,k])=>s.grid.cells[x+','+y+','+z]?.[0]!==k&&!(k==='wire'&&busy.has(x+','+y+','+z)));if(part&&w.kind!=='wire')for(const c of g.list)busy.add(c.slice(0,3).join());if(list.length)jobs.push({text:jobText(w)+(g.down?' (it sank '+g.down+' down onto what is below)':''),ops:cut(list),keep:true});else q.log.push('- '+jobText(w)+': stands there already')}
        if(r.press.length===3)jobs.push({text:'pressed '+JSON.stringify(r.press),ops:[{op:'press',at:[q.x+r.press[0],r.press[1],q.z+r.press[2]]}],keep:true},{wait:1.4})
        q.turn++;a.jobs=jobs;if(r.title&&!a.secret)a.name=r.title
        q.empty=jobs.length?0:(q.empty||0)+1;if(q.empty>2)r.then='finished'
        s.heavy++
      }]
    },
    invent:(n,a)=>[{must:!!a.must,exists:s.things.map(t=>t.name)},r=>{a.title=r.name;a.see=r.what;a.jobs=[{text:'put “'+r.name+'” together',ops:[{op:'make',thing:r}]}]}],
    play:(n,a)=>[playText(s,n),r=>{a.jobs=[playJob(s,n,r.move)];if(r.then!=='finished')r.then='keep going'}],
    stroke:(n,a)=>[{image:(a.turn||a.mate)&&s.minds[n].vision!==false?picture?.(sheet(a),a.side)||undefined:undefined,mate:a.mate||undefined,side:a.side||undefined},r=>{
      const fresh=[]
      for(const t of r.strokes){const text=strokeText(t);if(!a.log.includes(text)){a.log.push(text);fresh.push(...strokeOps(t,a.side).map(o=>({...o,board:a.board||'wall'})))}else a.again=(a.again||0)+1}
      a.ops=[...(a.ops||[]),...fresh].slice(0,160);if(r.title)a.name=r.title
      if(a.again>4&&!fresh.length)r.then='finished'
    }],
    blocks:(n,a)=>{
      const q=s.plot&&s.plot.at===a.on?s.plot:null
      if(q){q.asking=n;q.askedAt=s.time}
      const log=q?q.log||[]:a.log,mate=q&&q.lastBy&&q.lastBy!==n?'You build this together with '+q.lastBy+', who placed the last blocks.':''
      return [{subject:q?q.idea||q.name:a.idea||'',done:log,turn:q?q.turn||0:a.turn,views:q?views(q.cells):'',with:mate},r=>{
        const now=q&&s.plot===q?q:null
        if(q&&!now)return
        const {added,log:said}=place(now?now.cells:a.cells||[],r.blocks)
        if(now){
          now.cells=[...now.cells,...added];now.log=[...log,...said].slice(-40);now.turn=(now.turn||0)+1;now.lastBy=n;delete now.asking;delete now.restAt
          now.empty=added.length?0:(now.empty||0)+1
          if(r.then!=='keep going')now.then=r.then
          if(now.empty>2)now.then='finished'
          if(now.then==='finished'&&r.title&&!a.secret)now.name=r.title
          s.heavy++
        }else{a.cells=[...(a.cells||[]),...added];a.log.push(...said);if(r.title&&!a.secret)a.name=r.title}
      }]
    },
    phrase:(n,a)=>[{},r=>{if(r.then!=='give up')a.next=phrase(r);a.log.push('- at '+r.bpm+' bpm: '+r.notes.join(', '));if(r.then==='finished'&&r.title&&!a.secret)a.title=r.title}],
    moves:(n,a)=>[{music:s.tune&&!s.tune.over?s.tune.title:''},r=>{a.next=r.moves;a.log.push('- '+r.moves.map(m=>m.move+' '+m.tenths).join(', '))}],
    shot:(n,a)=>[{done:s.hoops[n].log||[],distance:Math.hypot(s.people[n].x-hoop.x,s.people[n].z-hoop.z).toFixed(1)},r=>{a.next={power:r.power,arc:r.arc,aim:r.aim}}],
    step:(n,a)=>{
      const options=a.options,leave='finished here'
      return [{where:a.where,options:[...options.map(o=>o.label),...(a.turn?[leave]:[])]},r=>{
        const o=options.find(o=>o.label===r.next)
        if(!o)r.then='finished'
        else{a.log.push('- '+o.label);if(o.act)a.next={...o.act,ask:a.ask};else{a.pick=o.pick;a.open=false}}
      }]
    },
    look:(n,a)=>[{where:a.where,image:a.show&&s.minds[n].vision!==false?picture?.(s.gallery.find(g=>g.id===a.show)?.lines||[])||undefined:seen(n)},r=>{a.looks=(a.looks||0)+1;a.stay=r.stay;a.lookedAt=s.time}]
  }
  function decide(n,kind){
    const a=s.minds[n].doing
    if(!a||thinking[n]||!ready())return
    a.log??=[]
    const [context,use]=turns[kind](n,a)
    a.pending=true
    background(n,kind,()=>ask(n,kind,{subject:a.idea||'',viewer:a.ask||undefined,done:a.log.slice(),turn:a.turn||0,limit:a.must?30:limits[a.kind],quiet:hush(n,a),...context}),r=>{
      if(s.minds[n].doing!==a)return
      a.pending=false
      try{
        use(r);a.turn=(a.turn||0)+1;a.misses=0
        a.see=a.secret?'':r.see||''
        if(!a.idea&&r.title&&!a.secret&&a.kind!=='music')a.idea=r.title
        if(r.then&&r.then!=='keep going')a.then=r.then
        if(r.say&&!a.secret)tell(n,r.say,a.ask)
        gesture(n,r.gesture)
      }catch(e){s.minds[n].error=e.message;stumble(n,a)}
    },()=>{if(s.minds[n].doing===a){a.pending=false;stumble(n,a)}})
  }
  // An unusable answer is asked for again. After three they simply let it go.
  function stumble(n,a){
    if(s.plot?.asking===n)delete s.plot.asking
    a.misses=(a.misses||0)+1;hold[n]=s.time+1.5
    if(a.misses>2){a.then='give up';a.stay=false;a.looks=(a.looks||0)+1;a.open=false;if(s.plot?.open&&s.plot.at===a.on)s.plot.then='give up'}
  }
  function note(n){
    const a=s.minds[n].doing
    if(!a||thinking[n]||!ready())return
    a.pending=true
    background(n,'note',()=>ask(n,'note',{subject:a.idea||''}),r=>{if(s.minds[n].doing===a){a.pending=false;a.text=r.text}},()=>{if(s.minds[n].doing===a){a.pending=false;finishDoing(s,n,false)}})
  }
  // A mind woke up while the demo was busy. The rest of the activity becomes its own.
  function adopt(a){
    a.mine=true;a.turn=a.looks=0;a.log=[]
    for(const k of ['strokes','cells','notes','text','styles','style','script','title','from_draw','had_draw','next','then'])delete a[k]
    if(a.kind==='draw'&&!a.finished){a.clean=false;a.ops=[]}
    if(a.kind==='talk'){a.lines=[];a.turn=0}
    if(typeof a.piece==='number')delete a.piece
  }
  function reflexMove(n){
    // Win, then block, then something human. It is beatable on purpose.
    const g=s.game,free=g.cells.map((c,i)=>c?0:i+1).filter(Boolean),peer=peerOf(s,n)
    for(const who of [n,peer])for(const l of wins){
      const mine=l.filter(i=>g.cells[i]===who).length,open=l.find(i=>!g.cells[i])
      if(mine===2&&open!==undefined&&random()<.85)return open+1
    }
    if(free.includes(5)&&random()<.6)return 5
    return pick(free,random)
  }
  function need(n,what){
    const a=s.minds[n].doing
    if(a.mine&&what!=='move'&&what!=='line')return what==='note'?note(n):decide(n,what)
    if(what==='move'){
      if(demo()){a.move=reflexMove(n);return}
      if(!ready())return
      const free=s.game.cells.map((c,i)=>c?0:i+1).filter(Boolean)
      const grid=[0,3,6].map(r=>s.game.cells.slice(r,r+3).map((c,i)=>c?(c===n?'X':'O'):String(r+i+1)).join(' ')).join(' / ')
      background(n,'move',()=>ask(n,'move',{grid,free}),r=>{
        if(s.minds[n].doing!==a)return
        a.move=free.includes(r.cell)?r.cell:null;if(r.say&&!hush(n))tell(n,r.say)
      },()=>{hold[n]=s.time+1.5})
      return
    }
    if(what==='line'){
      const host=a.guest?s.minds[a.with].doing:a
      if(a.mine){
        if(!ready())return
        background(n,'line',()=>ask(n,'line',{topic:host.sit?'':host.idea||'',conversation:host.lines.map(l=>l.who+': '+l.text)}),r=>{
          if(s.minds[n].doing!==a)return
          // Saying nothing is a turn too. The pause is then a little longer.
          host.turn=(host.turn||0)+1;host.last=n;host.spoke=s.time;host.pause=r.say?1+Math.min(5,r.say.length*.055):6
          if(r.say){host.lines=[...host.lines,{who:n,text:r.say}].slice(-12);tell(n,r.say)}
          // It ends when both have had enough, or when one insists after a while.
          if(r.then==='finished'){if(host.turn>4||host.tired&&host.tired!==n)host.then='finished';host.tired=n}
          gesture(n,r.gesture)
        },()=>{host.misses=(host.misses||0)+1;hold[n]=s.time+1.5;if(host.misses>2)host.then='finished'})
        return
      }
      const add=text=>{
        if(!host||host.lines.length>=(host.max||4))return
        host.lines.push({who:n,text});host.spoke=s.time;host.pause=1+Math.min(5,text.length*.055)
        tell(n,text)
        if(random()<.45)enqueue(s,n,[{op:'emote',target:pick(['think','laugh','clap'],random)}])
      }
      host.script??=chatter(random)
      // A script begins with whoever opened the conversation.
      const row=host.script[host.lines.length];host.max=host.script.length
      return add(row?row[1]:'Hm.')
    }
    if(!a.pending)fromLibrary(n,what)
  }

  // What stays after a conversation is up to them.
  function keepTalk(n,mate,lines){
    if(lines.length<4)return
    ;(waiting[n]??=[]).push({job:()=>ask(n,'memo',{from:mate,lines:lines.map(l=>l.who+': '+l.text)}),use:r=>remember(n,r.keep),fallback(){}})
  }
  function step(){
    pollStep();answer()
    if(s.caption&&s.time>s.caption.until){
      for(const n of crew())s.people[n].speaking=false
      const next=s.lines2?.shift()
      if(next){const span=next.until-next.at;s.caption={...next,at:s.time,until:s.time+span};if(s.people[next.who]){s.people[next.who].speaking=true;speak?.(s.caption)};changed()}
    }
    if(demo()||ready())for(const n of crew())if(waiting[n]?.length&&!thinking[n]){const w=waiting[n].shift();background(n,'reply',w.job,w.use,w.fallback)}
    for(const n of crew()){
      const m=s.minds[n],p=s.people[n]
      if(!demo()&&ready()&&!engaged(n)){asked(n);tidyBook(n)}
      // Something came in between, a handshake for example. The interrupted step is done again.
      if(m.aside&&!p.action&&!p.queue.length){m.aside=false;if(m.doing?.sent!==undefined)m.doing.sent=m.results||0}
      if(m.doing&&!m.doing.mine&&!demo()&&ready())adopt(m.doing)
      if(engaged(n)||p.action||p.queue.length||p.air||p.lower||s.time<(hold[n]||0))continue
      if(p.offer)continue
      if(!m.doing){
        if(!thinking[n]){
          hold[n]=s.time+.5
          choose(n)
        }
        continue
      }
      // Somebody with nothing to do steps aside when they stand in the way.
      const way=m.result?.ok===false&&/Blocked by ([^.;,]+)/.exec(m.result.result)?.[1]
      if(s.minds[way]&&way!==n&&(!s.minds[way].doing||['rest','watch'].includes(s.minds[way].doing.kind))&&!s.people[way].seated&&!thinking[way]&&!engaged(way)&&!s.people[way].action&&!s.people[way].queue.length&&s.time>=(rest[way]||0)){if(s.minds[way].doing)finishDoing(s,way);start(way,goalFor('wander','stage'))}
      // An order that had to wait for a free place goes on as soon as it can.
      const late=!demo()&&!root(m.doing).must&&m.tasks.find(q=>q.soon&&ripe(q)&&can(n,q))
      if(late){suspend(n);perform(n,late);continue}
      // The host does not wait for free time to end, and a generous supporter does not wait for a stroll.
      if(!m.doing.ask&&!m.doing.host&&!m.doing.guest){
        const row=upcoming(n)
        if(row&&(row.own||row.weight>0&&catalog[m.doing.kind].light)){finishDoing(s,n);continue}
      }
      let r
      try{r=next(s,n)}catch(e){m.error=e.message;finishDoing(s,n,false);continue}
      if(r.done){
        const a=m.doing,row=m.tasks.find(q=>q.id===a.row)
        if(a.later&&!a.mine)tell(n,canned(n,a.later,{title:a.title}))
        if(a.mine&&a.kind==='music'&&s.tune)record(s,n,'music','finished playing'+(a.title?' “'+a.title+'”':''))
        finishDoing(s,n);hold[n]=s.time+(m.doing?.1:.6+random()*1.6)
        if(!m.doing&&row){
          closeRow(n,row.id,'done',a.told||a.log?.at(-1)?.replace(/^- /,'')||'Done')
          if(row.small)m.tasks=m.tasks.filter(q=>q!==row)
          else if(row.must&&s.time-a.at>25&&!/^- said/.test(a.log?.at(-1)||''))express(n,'did',{what:row.text+(a.told?'. '+a.told:'')},null,row.secret?n:'Room')
        }
        if(a.kind==='talk'&&a.mine&&!demo()&&!a.guest)for(const k of [n,a.with])if(s.minds[k])keepTalk(k,k===n?a.with:n,a.lines||[])
        changed();continue
      }
      if(r.fail){
        const a=m.doing,row=m.tasks.find(q=>q.id===a.row);m.lastFail=a.why=r.fail;finishDoing(s,n,false);hold[n]=s.time+(m.doing?.2:1)
        if(row&&!m.doing){closeRow(n,row.id,'failed',r.fail);if(row.must)express(n,'gaveUp',{what:row.secret?'':row.text,why:r.fail},null,row.secret?n:'Room')}
        else again(n,a,true)
        changed();continue
      }
      if(r.tell){if(root(m.doing).secret)post(s,n,n,r.tell);else tell(n,r.tell)}
      if(r.write)remember(n,r.write)
      if(r.ask){tell(n,r.ask);if(s.minds[r.who])s.minds[r.who].asks.push({from:n,text:r.ask,at:s.time})}
      if(r.begin){nest(n,r.begin);hold[n]=s.time+.1;changed();continue}
      if(r.say)m.doing.mine?express(n,r.say,{title:m.doing.title||'it'}):tell(n,canned(n,r.say,{title:m.doing.title||m.doing.idea||'it'}))
      if(r.later)m.doing.later=r.later
      if(r.need){need(n,r.need);hold[n]=s.time+.3;if(!m.doing?.mine&&m.doing?.pending&&s.time-(m.doing.mused||0)>7){m.doing.mused=s.time;enqueue(s,n,[{op:'emote',target:'think'}])}continue}
      if(r.wait){hold[n]=s.time+r.wait;continue}
      if(r.act?.length){try{enqueue(s,n,r.act)}catch(e){m.error=e.message;finishDoing(s,n,false)}}
      r.after?.()
      if(r.ahead&&m.doing)need(n,r.ahead)
    }
  }
  // ---------- The list of things to do ----------
  // Every resident has one. Orders of the host stand first and cannot be refused. Wishes of
  // others are there because the resident said yes. Own work that was interrupted waits as well.
  const ripe=r=>(r.status==='waiting'||r.status==='paused')
  const root=a=>{while(a?.under)a=a.under;return a}
  const queued=n=>s.minds[n].tasks.filter(ripe).slice(0,6).map(r=>(r.from==='You'?'order from your host: ':r.from?r.from+' asked you: ':'')+r.text)
  const can=(n,r)=>!r.goal||r.state||!clash(n,r.goal.kind,r.goal.idea)
  function addRow(n,r){
    const m=s.minds[n],row={id:'j'+(s.jobId=(s.jobId||0)+1),text:String(r.text||'').replace(/\s+/g,' ').trim().slice(0,300),from:r.from||null,must:!!r.must,status:r.status||'waiting',at:Math.round(s.time)}
    for(const k of ['plan','fin','secret','goal','state','left','ask'])if(r[k])row[k]=r[k]
    const i=m.tasks.findIndex(q=>ripe(q)&&!q.must)
    if(row.must&&i>=0)m.tasks.splice(i,0,row);else m.tasks.push(row)
    const over=m.tasks.filter(q=>!ripe(q)&&q.status!=='active');for(const q of over.slice(0,-12))m.tasks.splice(m.tasks.indexOf(q),1)
    // Three pieces of interrupted free-time work are enough.
    const own=m.tasks.filter(q=>ripe(q)&&!q.from);for(const q of own.slice(0,-3))m.tasks.splice(m.tasks.indexOf(q),1)
    changed();return row
  }
  function closeRow(n,id,status,result){
    const row=s.minds[n]?.tasks.find(r=>r.id===id)
    if(!row)return null
    row.status=status;row.result=String(result||'').slice(0,200);row.ended=Math.round(s.time);delete row.state;delete row.plan
    changed();return row
  }
  // The current thought is dropped. The body and the activity stay.
  function preempt(n){
    epoch[n]++;delete thinking[n]
    if(s.plot?.asking===n)delete s.plot.asking
    for(let a=s.minds[n].doing;a;a=a.under)a.pending=false
  }
  const longer=['draw','build','site','invent','music','hoops','garden','football']
  // Put the current work aside. Long work is kept and can go on later.
  function suspend(n,forget){
    const m=s.minds[n],a=m.doing
    preempt(n);halt(s,n)
    if(!a)return
    const top=root(a),row=m.tasks.find(r=>r.id===top.row)
    const keep=!forget&&(a.under||longer.includes(a.kind))&&!(a.kind==='music'&&!top.row)&&!(a.guest&&!top.row)
    if(a.with||!keep){while(m.doing){const b=m.doing;finishDoing(s,n,false);if(b.with&&m.doing&&keep)break}}
    const state=m.doing;m.doing=null
    if(!state){if(row)closeRow(n,row.id,'stopped','Something newer came first');return}
    for(let b=state;b;b=b.under){b.sent=undefined;b.fails=0;if(b.kind==='draw'){b.owned=false;b.wish=b.board}}
    if(row){row.status='paused';row.state=state;row.left=s.time}
    else if(a.ask)again(n,a)
    else addRow(n,{text:catalog[state.kind].label.toLowerCase()+(state.title||state.idea?' “'+(state.title||state.idea)+'”':''),status:'paused',state,left:s.time})
  }
  function perform(n,row){
    const m=s.minds[n]
    row.status='active';delete row.soon
    if(row.state){
      const a=row.state;delete row.state
      for(let b=a;b;b=b.under){b.at+=s.time-(row.left||s.time);delete b.here}
      m.doing=a;root(a).row=row.id
    }else if(row.goal){
      start(n,{...row.goal,host:row.must,secret:row.secret,ask:row.ask,data:{...row.goal.data,must:row.must}})
      if(!m.doing){row.status='waiting';row.tries=(row.tries||0)+1;hold[n]=s.time+3;if(row.tries>6){closeRow(n,row.id,'failed','Nobody had time');express(n,'gaveUp',{what:row.secret?'':row.text,why:'nobody had time'})}return}
      m.doing.row=row.id
    }else start(n,{kind:'task',idea:row.text,host:row.must,tries:1,secret:row.secret,data:{must:row.must,from:row.from&&row.from!=='You'?row.from:null,row:row.id,jobs:row.plan||[],fin:!!row.fin,log:[]}})
    delete row.plan;changed()
  }
  // The host's word. It goes first, unless the host wants it afterwards.
  function order(n,{text,steps,fin,when='now',secret,goal}){
    const m=s.minds[n],row=addRow(n,{text,from:'You',must:true,plan:steps,fin,secret,goal})
    rest[n]=hold[n]=0;m.asks=[]
    if(when==='after'&&(m.doing||m.tasks.some(r=>r!==row&&r.must&&ripe(r)))){return row}
    m.tasks.splice(m.tasks.indexOf(row),1);m.tasks.unshift(row)
    if(goal&&clash(n,goal.kind,goal.idea)){
      row.soon=true
      express(n,goal.kind==='build'?'nextBuild':'nextTurn',{peer:users(n,goal.kind)[0]||peerOf(s,n)})
      return row
    }
    suspend(n);perform(n,row)
    return row
  }
  // One activity as a step of a bigger task. The task goes on when it is over.
  function nest(n,{kind,idea,with:mate}){
    const m=s.minds[n],parent=m.doing,must=!!root(parent).must,duo=catalog[kind].duo
    const back=why=>{m.doing=parent;parent.log.push('- '+catalog[kind].label.toLowerCase()+': not possible now. '+why);parent.jobs=[];parent.fin=false}
    parent.spent=s.time-parent.at;parent.sent=undefined
    if(mate&&!s.minds[mate])mate=null
    if(clash(n,kind,'x'))return back('Somebody is using that place')
    if(duo){
      if(!mate)mate=around(s,n).find(k=>open(s,k))||(must?around(s,n)[0]:null)
      if(!mate)return back('Nobody has time')
      if(!open(s,mate)){if(!must||root(s.minds[mate].doing)?.must)return back(mate+' has no time');suspend(mate)}
    }
    m.doing=null
    start(n,goalFor(kind,idea,{host:must,tries:1,secret:parent.secret,data:{must,...(mate&&(duo||['draw','site','football'].includes(kind))?{with:mate}:{}),...(kind==='draw'&&mate?{side:'left'}:{}),...(kind==='watch'&&mate?{who:mate}:{})}}))
    if(!m.doing)return back('It could not start')
    m.doing.under=parent
    if(mate&&!duo&&kind!=='watch')invite(n,mate,kind,idea,must,parent.secret)
  }
  function invite(n,mate,kind,idea,must,secret){
    const text=catalog[kind].label.toLowerCase()+(idea?' “'+idea+'”':'')+' together with '+n
    const goal=goalFor(kind,idea,{data:{...(['draw','site','football'].includes(kind)?{with:n}:{}),...(kind==='draw'?{side:'right'}:{}),...(kind==='site'?{guest:true}:{})}})
    if(must&&!root(s.minds[mate].doing)?.must)order(mate,{text,goal,secret})
    else s.minds[mate].asks.push({from:n,at:s.time,text,goal})
  }
  // ---------- Listening ----------
  function hear(n,channel,text,to){
    const secret=channel!=='Room',reply=t=>{if(!t)return;if(secret){post(s,n,channel,t);changed()}else tell(n,t)}
    // Plain everyday orders are understood at once. Everything else is thought about first.
    const fast=quick(s,n,text)
    if(fast){
      order(n,{text,steps:fast.steps,fin:true,secret})
      return express(n,'okay',{idea:text},null,channel)
    }
    preempt(n)
    const m=s.minds[n],history=s.chat.filter(c=>c.channel===channel).slice(-9,-1).map(c=>(c.from==='You'?'Host':c.from)+': '+c.text.slice(0,200))
    const job=()=>ask(n,'hear',{...scene(s,n),text,to,private:secret,doing:m.doing?doingText(s,n):'',history,queue:queued(n),guidance:m.guidance||'',must:true,image:/\b(?:see|look|colou?r|picture|show|sh?ikon?|sheh)\b/i.test(text)?seen(n):undefined})
    const again=()=>{
      // The answer was unusable twice. A plain activity wish still works without it.
      const wish=activityRequest(text)
      if(wish)return void order(n,{text,goal:goalFor(wish.kind,wish.idea),secret})
      reply('Sorry, I did not get that. Say it again in other words?')
    }
    const use=r=>{
      if(r.remember)remember(n,r.remember)
      reply(r.reply)
      if(r.kind==='stop')return void stop(n)
      if(r.kind==='order')return void order(n,{text:r.task||text,steps:r.steps,fin:r.finished,when:r.when,secret})
      if(r.steps.length&&!m.doing&&!s.people[n].action)addRow(n,{text:'a small gesture',plan:r.steps.slice(0,2),fin:true}).small=true,perform(n,m.tasks.at(-1))
    }
    background(n,'hear',job,use,()=>background(n,'hear',job,use,again))
    if(thinking[n])thinking[n].text=text
  }
  // Somebody wants something: a hand, a gift, or help. The answer is their own.
  function asked(n){
    const m=s.minds[n],p=s.people[n]
    m.asks=(m.asks||[]).filter(q=>s.time-q.at<(q.text?60:16)&&s.people[q.from])
    const q=m.asks[0]
    if(!q||p.asleep||thinking[n]&&!['choose','look','remark'].includes(thinking[n].key))return
    const giver=s.people[q.from],mine=root(m.doing),must=!!mine?.must
    if(q.kind&&(giver.action?.op!=='greet'||giver.action.to!==n||p.action?.op==='greet'&&p.action.to===q.from))return void m.asks.shift()
    if(q.offer&&giver.offer!==n&&giver.action?.op!=='handover')return void m.asks.shift()
    const agree=r=>{
      if(!s.minds[q.from])return
      if(q.kind){if(/^yes/.test(r.answer))interject(n,[{op:'greet',to:q.from,kind:q.kind,seconds:9}])}
      else if(q.offer){if(/^yes/.test(r.answer))interject(n,[...(p.held?[{op:'drop',hand:'right'}]:[]),{op:'accept',target:q.from}])}
      else if(/^yes/.test(r.answer)){
        const row=addRow(n,{text:q.text,from:q.from,goal:q.goal})
        if(r.answer==='yes, now'&&!must){suspend(n);perform(n,row)}
      }else if(q.goal){const a=s.minds[q.from].doing;if(a?.mate===n){a.mate=null;if(!a.turn)a.side=null}}
      if(r.say)tell(n,r.say)
      const note='- '+n+' answered: '+r.answer+(r.say?' “'+r.say+'”':''),a=root(s.minds[q.from].doing)
      if(q.text&&a?.log)a.log.push(note)
    }
    m.asks.shift()
    // The host wants these two to do it, so there is nothing to think about.
    if(root(s.minds[q.from].doing)?.must&&!q.text)return agree({answer:'yes, now'})
    preempt(n)
    background(n,'asked',()=>ask(n,'asked',{...scene(s,n),from:q.from,greeting:q.kind,text:q.offer?'Here, take the '+itemName(s,q.offer)+'.':q.text,doing:m.doing&&!(catalog[m.doing.kind].light)?doingText(s,n):'',must}),agree,()=>agree({answer:'no'}))
  }
  function interject(n,ops){
    const p=s.people[n],m=s.minds[n]
    if(p.action||p.queue.length)halt(s,n)
    m.aside=true
    try{enqueue(s,n,[...(p.seated||p.sitProgress?[{op:'stand'}]:[]),...ops])}catch(e){m.aside=false;m.error=e.message}
  }
  // ---------- The notebook ----------
  function remember(n,text){
    text=String(text||'').replace(/\s+/g,' ').trim().slice(0,260)
    const m=s.minds[n]
    if(!text||m.book.some(r=>r.text===text))return
    m.book.push({text,at:Math.round(s.time)});if(m.book.length>80)m.book.shift()
    changed()
  }
  function tidyBook(n){
    const m=s.minds[n],size=m.book.reduce((a,r)=>a+r.text.length,0),limit=s.settings.book||2400
    if(size<=limit||thinking[n]||s.time<(m.booked||0))return
    m.booked=s.time+60
    background(n,'condense',()=>ask(n,'condense',{book:m.book.map(r=>r.text)}),r=>{if(r.entries.length)m.book=r.entries.map(text=>({text,at:Math.round(s.time)}))},()=>{while(m.book.length>1&&m.book.reduce((a,r)=>a+r.text.length,0)>limit)m.book.shift()})
  }
  // ---------- Commands ----------
  // With keep, a promised piece of work continues later. "Stop" does not keep it.
  function cancel(n,keep){
    const a=s.minds[n].doing
    preempt(n);waiting[n]=[]
    if(!keep)s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(a){
      const top=root(a)
      halt(s,n);for(let b=a;b;b=b.under)b.log=[];while(s.minds[n].doing)finishDoing(s,n,false)
      if(top.row)closeRow(n,top.row,'stopped','Stopped')
      if(keep)again(n,a)
    }
    changed()
  }
  // Everything stops at once, and nothing that the host asked for comes back by itself.
  function stop(n,seconds=45){
    cancel(n);halt(s,n);s.minds[n].asks=[]
    for(const r of s.minds[n].tasks)if(ripe(r)&&r.from)closeRow(n,r.id,'stopped','Stopped')
    rest[n]=hold[n]=s.time+seconds;changed()
  }
  function direct(n,goal){
    if(!demo())return void order(n,{text:catalog[goal.kind].label+(goal.idea?': '+goal.idea:''),goal,secret:goal.secret})
    const peer=peerOf(s,n),old=s.minds[n].doing
    // A newer wish from the host replaces the older ones.
    s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(clash(n,goal.kind,goal.idea)){
      request({...goal,user:null,who:n,weight:100,host:true,own:true})
      express(n,goal.kind==='build'?'nextBuild':'nextTurn',{peer})
      return
    }
    cancel(n,!!old&&!old.host)
    if(catalog[goal.kind].duo&&peer&&s.minds[peer].doing)cancel(peer,true)
    start(n,goal)
  }
  // What the host can do with the list in the panel.
  function task(n,what,id,value){
    const m=s.minds[n],row=m.tasks.find(r=>r.id===id),i=m.tasks.indexOf(row)
    if(what==='add')return void hearOrder(n,String(value||'').slice(0,300),'after')
    if(what==='clear'){m.tasks=m.tasks.filter(r=>r.status==='active');return changed()}
    if(!row)return
    if(what==='drop'){if(row.status==='active')cancel(n);m.tasks=m.tasks.filter(r=>r!==row)}
    else if(what==='now'){if(row.status==='active')return;if(!ripe(row)){row.status='waiting'}m.tasks.splice(i,1);m.tasks.unshift(row);suspend(n);rest[n]=hold[n]=0;perform(n,row)}
    else if(what==='up'||what==='down'){const j=i+(what==='up'?-1:1);if(m.tasks[j])[m.tasks[i],m.tasks[j]]=[m.tasks[j],m.tasks[i]]}
    else if(what==='edit'&&value)row.text=String(value).slice(0,300)
    changed()
  }
  const hearOrder=(n,text,when)=>text.trim()&&order(n,{text,when})
  // After a reset the world object has new minds. Forget everything tied to the old ones.
  function resetLife(){for(const n of crew()){welcome(n);s.minds[n].doing=null;waiting[n]=[];rest[n]=hold[n]=0;delete last[n]}hold.poll=s.time;hold.ask=0;changed()}
  function forget(n){epoch[n]=(epoch[n]||0)+1;for(const box of [thinking,hold,rest,last,waiting])delete box[n]}
  return {step,reset:resetLife,request,drop,approve(id){const r=s.requests.find(q=>q.id===id);if(r)r.status='waiting';changed()},vote,openPoll,thank,cancel,direct,tell,facts,
    thinking:n=>thinking[n]?.key||null,
    label(n){const a=s.minds[n].doing;return thinking[n]?.key==='hear'?'Listening to you':a?a.kind==='task'?(a.secret?'Busy for you':a.idea||'Busy'):catalog[a.kind].label:thinking[n]?.key==='choose'?'Deciding what to do':s.people[n].action&&!['idle','rest'].includes(s.people[n].action.op)?({go:'On the way',follow:'Following',circle:'Walking in circles',ride:'Riding',greet:'Greeting',kick:'Kicking the ball',body:'Moving',face:'Looking'})[s.people[n].action.op]||'Busy':'Free'},
    // Without a model an order that was understood goes straight to the body.
    act(n,steps){cancel(n);halt(s,n);for(const step of steps){const r=compile(s,n,step);if(r.ops?.length&&!r.bad)try{enqueue(s,n,r.ops)}catch(e){s.minds[n].error=e.message}else if(r.begin)return void direct(n,goalFor(r.begin.kind,r.begin.idea,{host:true}))}hold[n]=s.time+1},
    caption,converse,express,hear,order,task,stop,remember,welcome,forget,suspend,listening:n=>thinking[n]?.key==='hear',later(n,seconds){rest[n]=hold[n]=Math.max(hold[n]||0,s.time+seconds)},resume(n){rest[n]=hold[n]=0}}
}
