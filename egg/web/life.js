// Free time. Picks the next activity, asks for a design when one is needed and
// hands small steps to the engine. A language model makes the choices when one
// is loaded. Autopilot uses moods and the built-in library, and is labelled.
import {enqueue,halt,say as post} from './engine.js'
import {catalog,possible,begin,finishDoing,next,peerOf,growing} from './agenda.js'
import {drawings,builds,find,score,beyond,topics,line,chatter,page,seedsFor} from './library.js'
import {strokes} from './drawing.js'
import {expand} from './build.js'
import {compose,arrange,styleNames} from './music.js'
import {moods,weathers,seeds,dances,emotes} from './places.js'
import {isNight,winner,wins,record} from './activities.js'

const pick=(list,r=Math.random)=>list[Math.floor(r()*list.length)]
const has=(text,list)=>list.find(k=>text.toLowerCase().includes(k))
export const personas={
  Leo:'Calm, practical and curious, with dry humour. Loves building, gardens and working things out. Quietly competitive.',
  Nia:'Quick, playful and expressive. Loves drawing, music and dancing. Teases Leo and celebrates everything.'
}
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
  if(kind==='lights')data.pick=has(text,moods)||(/night|sleep|warm|calm/i.test(text)?'cozy':/disco|dance|club/i.test(text)?'party':pick(moods))
  if(kind==='weather')data.pick=has(text,weathers)||(/firefl/i.test(text)?'fireflies':/sun|stop/i.test(text)?'clear':/north|green sky/i.test(text)?'aurora':pick(weathers.slice(1)))
  if(kind==='garden'){const k=seedsFor(text);if(k)data.seed=k;else data.pick=pick(seeds)}
  if(kind==='emote')data.pick=has(text,emotes)||pick(emotes)
  if(kind==='gallery')data.piece=Math.floor(Math.random()*12)
  if(kind==='talk'){data.max=4;data.pause=2.6}
  return {kind,idea:text,...extra,data:{...data,...extra.data}}
}

// Words that give an activity away. A line about something else is not spoken.
const about={draw:/\b(?:draw\w*|sketch\w*|paint\w*|doodl\w*)\b/i,build:/\b(?:buil[dt]\w*|blocks?|bricks?|stack\w*)\b/i,music:/\b(?:piano|songs?|tunes?|melod\w+|music|compos\w+|play\w* something)\b/i,
  dance:/\b(?:danc\w+|moves?)\b/i,hoops:/\b(?:hoops?|baskets?|basketball|shots?)\b/i,game:/\b(?:tic\W?tac\W?toe|game|match|three in a row)\b/i,garden:/\b(?:garden\w*|plant\w*|harvest\w*|water\w*|seeds?)\b/i,
  nap:/\b(?:nap|sleep|rest)\b/i,snack:/\b(?:snack|eat|apple|orange|fruit|hungry)\b/i,lights:/\b(?:lights?|lamps?|glow\w*)\b/i,weather:/\b(?:weather|sky|rain\w*|snow\w*|firefl\w+|aurora|clear)\b/i,
  stargaze:/\b(?:telescope|stars?|sky)\b/i,gallery:/\b(?:gallery|drawings?|wall|pictures?)\b/i,highfive:/\b(?:high five|up top|hand)\b/i,stretch:/\bstretch\w*\b/i,wander:/\b(?:look\w*|walk\w*|wander\w*|around)\b/i}
const settings={dance:dances,lights:moods,weather:weathers,garden:seeds,music:styleNames}
export function honest(plan,text,idea=''){
  if(!text)return false
  if(['talk','write'].includes(plan.kind))return true
  const low=text.toLowerCase(),shelf={draw:drawings,build:builds}[plan.kind],names=k=>new RegExp('\\b'+k.replace(/ies$|y$|s$/,''),'i').test(low)
  if(shelf&&plan.pick){
    const own=score(find(shelf,plan.pick),text)
    return own>0&&shelf.every(t=>score(t,text)<=own)
  }
  if(plan.free)return beyond(null,idea).some(w=>low.includes(w.replace(/s$/,'')))
  if(plan.pick&&settings[plan.kind]&&!names(plan.pick)&&settings[plan.kind].some(names))return false
  if(about[plan.kind]?.test(low))return true
  return !!plan.pick&&names(plan.pick)&&!['draw','build','music','dance','hoops','garden','nap'].some(k=>k!==plan.kind&&about[k].test(low))
}

export function createLife(s,{brain,ready,designs=ready,engaged,speak,changed,random=Math.random}){
  const thinking={},hold={},rest={},last={},epoch={},waiting={}
  const names=Object.keys(s.minds)
  s.requests??=[];s.credits??={};s.settings={auto:true,poll:0,approve:false,chatty:1,...s.settings}
  for(const n of names){s.minds[n].persona??=personas[n];epoch[n]=0;const a=s.minds[n].doing;if(a){a.sent=undefined;delete a.pending}}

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
    const fallback=()=>reply(canned(n,'heard')||'I hear you.')
    if(!ready())return fallback()
    const job=()=>ask(n,'reply',{text,history,private:channel!=='Room',guidance:s.minds[n].guidance||''})
    // Do not lose a message because the resident is choosing what to do.
    ;(waiting[n]??=[]).push({job,use:r=>r.say?reply(r.say):fallback(),fallback});waiting[n]=waiting[n].slice(-4)
  }
  const canned=(n,kind,data)=>line(kind,n,data,random)

  // Compact facts only. No coordinates, private messages or image data.
  function facts(n){
    const m=s.minds[n],peer=peerOf(s,n),o=s.minds[peer]
    const level=v=>v<25?'low':v<60?'okay':'high'
    return {name:n,persona:m.persona||personas[n],peer,hour:Math.floor(s.sky.hour)+':'+String(Math.floor(s.sky.hour%1*60)).padStart(2,'0'),night:isNight(s),weather:s.sky.weather,lights:s.sky.lights,
      feeling:Object.fromEntries(Object.entries(m.mood).map(([k,v])=>[{create:'creative',fun:'fun',social:'social',energy:'energy'}[k],level(v)])),
      recently:m.recent.slice(-6).map(r=>catalog[r.kind].label+(r.title?' “'+r.title+'”':'')),
      peerDoing:o?.doing?catalog[o.doing.kind].label+(o.doing.title?' “'+o.doing.title+'”':''):'free',
      valley:s.world.slice(-10).map(w=>w.name),gallery:s.gallery.slice(-6).map(g=>g.title),
      building:s.plot?{name:s.plot.name,done:Math.round(100*s.plot.done/s.plot.cells.length)+'%'}:null,
      garden:s.garden.map(b=>b?b.seed+(b.grown>=1?' (ripe)':b.water<.35?' (thirsty)':''):'empty'),
      hoops:s.hoops[n].made+' of '+s.hoops[n].shots,game:s.game.score,
      said:s.chat.filter(c=>c.channel==='Room').slice(-6).map(c=>c.from+': '+c.text.slice(0,120)),
      notes:s.notes2.filter(t=>t.by===n).slice(-2).map(t=>t.text)}
  }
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
      who:names.includes(r.who)?r.who:null,weight:Math.max(0,Math.min(100,Number(r.weight)||0)),at:s.time,status:s.settings.approve&&!r.host?'held':'waiting'}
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
  const joining=n=>!!s.plot||s.minds[peerOf(s,n)].doing?.kind==='build'&&!s.minds[peerOf(s,n)].doing.cheered
  const clash=(n,kind,idea)=>kind==='build'?!!idea&&joining(n):['draw','music','hoops','garden','stargaze'].includes(kind)&&s.minds[peerOf(s,n)].doing?.kind===kind
  // The first request this resident could start right now.
  function upcoming(n){
    if(!s.requests.length)return null
    if(s.requests.some(r=>r.plot&&r.plot!==s.plot?.at))s.requests=s.requests.filter(r=>!r.plot||r.plot===s.plot?.at)
    const open=possible(s,n)
    return queue().find(r=>r.kind!=='ask'&&(!r.who||r.who===n)&&!clash(n,r.kind,r.idea)
      &&(open.includes(r.kind)||['emote','snack','stargaze','gallery','stretch','lights','weather','nap','write','garden'].includes(r.kind))&&(r.kind!=='build'||!s.plot||r.plot))||null
  }
  function take(n){
    const row=upcoming(n)
    if(row){
      drop(row.id)
      return goalFor(row.kind,row.idea,{ask:row.user,request:row.id,host:row.own,secret:row.secret,tries:row.tries,credited:row.credited})
    }
    // A new building is wanted, so somebody has to finish the one on the rug.
    if(s.plot&&s.minds[peerOf(s,n)].doing?.kind!=='build'&&queue().some(r=>r.kind==='build'&&(!r.who||r.who===n)))return goalFor('build')
    return null
  }
  // Promised work goes back in line instead of being forgotten.
  function again(n,a,failed){
    if(!a||a.guest||!a.host&&!a.ask||a.finished||a.cheered||a.kind==='music'&&a.step)return
    const tries=(a.tries||0)+(failed?1:0)
    if(tries>2)return void tell(n,canned(n,'gaveUp'),a.ask)
    const plot=a.kind==='build'&&a.on&&a.on===s.plot?.at?a.on:null
    request({kind:a.kind,idea:plot?'':a.idea,user:a.ask,who:n,weight:a.host?100:60,host:true,own:!!a.host,secret:a.secret,tries,credited:true,plot})
  }
  function answer(){
    // Speaking needs no hands, so questions are answered during other work.
    const row=queue().find(r=>r.kind==='ask');if(!row||s.time<(hold.ask||0))return
    const n=row.who||names.filter(k=>!thinking[k]&&!s.people[k].asleep).sort((a,b)=>(s.people[a].quiet||0)-(s.people[b].quiet||0))[0]
    if(!n||thinking[n]||engaged(n)||s.time<(s.caption?.until||0))return
    drop(row.id);hold.ask=s.time+4
    record(s,n,'ask',row.user+' asks: '+row.idea)
    const fallback=()=>tell(n,canned(n,'unsure',{ask:row.user}),row.user)
    if(ready())background(n,'answer',()=>ask(n,'answer',{viewer:row.user,question:row.idea}),r=>r.say?tell(n,r.say,row.user):fallback(),fallback)
    else fallback()
  }
  function thank(user,what){
    const n=pick(names,random)
    s.credits[user]=(s.credits[user]||0)+1
    record(s,n,'thanks',user+(what?' · '+what:''),{ask:user})
    tell(n,canned(n,'thanks',{ask:user}),user)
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
    const m=s.minds[n],o=s.minds[peerOf(s,n)]?.doing,open=possible(s,n),recent=m.recent.slice(-6).map(r=>r.kind)
    const base={draw:3,build:3.4,music:2,dance:1.2,hoops:2,game:2,garden:1.6,talk:2.2,highfive:.7,stargaze:1,gallery:.9,write:.7,snack:.7,nap:.5,lights:.6,weather:.5,stretch:.4,wander:.6}
    const scored=open.map(kind=>{
      const need=100-m.mood[catalog[kind].need];let w=base[kind]*(.5+need/70)
      const ago=[...recent].reverse().indexOf(kind)
      if(ago>=0)w*=[.02,.12,.3,.55,.75,.9][ago]
      if(kind==='build'&&(o?.kind==='build'||s.plot))w*=2.2
      if(kind==='dance'&&o?.kind==='music')w*=7
      if(kind==='garden'&&s.garden.some(b=>b?.grown>=1))w*=1.8
      if(kind==='nap')w*=m.mood.energy<20?6:1
      if(kind==='stargaze'&&isNight(s))w*=2
      if((n==='Leo')===(['build','garden','hoops','game'].includes(kind)))w*=1.2
      return [kind,w]
    })
    let r=random()*scored.reduce((t,[,w])=>t+w,0)
    const kind=(scored.find(([,w])=>(r-=w)<=0)||scored[0])[0]
    return goalFor(kind)
  }
  function start(n,goal,words){
    const a=begin(s,n,goal)
    if(!a)return
    a.by=words?'model':ready()?'library':'autopilot'
    for(const k of ['host','secret','tries'])if(goal[k])a[k]=goal[k]
    if(words&&catalog[goal.kind].make)a.said=true
    if(goal.ask){
      if(!goal.credited)s.credits[goal.ask]=(s.credits[goal.ask]||0)+1
      record(s,n,'request',goal.ask+' asked for '+(goal.idea||catalog[goal.kind].label.toLowerCase()),{ask:goal.ask})
      tell(n,words||canned(n,'request',{ask:goal.ask==='chat'?'Chat':goal.ask,idea:goal.idea?goal.idea+(goal.kind==='lights'&&!/light/i.test(goal.idea)?' lights':''):catalog[goal.kind].label.toLowerCase()}),goal.ask)
    }else if(words)tell(n,words)
    else if(!['build','gallery','talk'].includes(goal.kind)&&random()<(catalog[goal.kind].light?.45:.8)*s.settings.chatty)tell(n,canned(n,goal.kind))
    if(!goal.idea&&a.idea==='')delete a.idea
    // Start designing while the resident is still walking over.
    if(catalog[goal.kind].make&&ready())design(n,catalog[goal.kind].make)
    changed()
  }
  // Only things that can really happen. The model picks one and talks about that one.
  function plans(n){
    const m=s.minds[n],peer=peerOf(s,n),own=designs(),used=recentTitles(m.recent.map(r=>r.title)),out=[]
    const some=(list,k=3)=>{const left=[...list],row=[];while(left.length&&row.length<k)row.push(left.splice(Math.floor(random()*left.length),1)[0]);return row}
    const shelf=list=>{const fresh=list.filter(t=>!used.includes(t.title||t.name));return some(fresh.length?fresh:list).map(t=>({pick:t.title||t.name,about:t.tags.split(' ')[0]}))}
    const each=list=>some(list).map(pick=>({pick}))
    const beds=s.garden,ripe=beds.find(b=>b?.grown>=1),dry=beds.find(b=>b&&b.grown<1&&b.water<.4)
    const rows={
      draw:()=>own?[{free:true}]:shelf(drawings),
      build:()=>joining(n)?[{about:s.plot?'help finish “'+s.plot.name+'”':'help '+peer+' with the new building'}]:own?[{free:true}]:shelf(builds),
      music:()=>own?[{free:true}]:each(styleNames),
      dance:()=>each(dances),lights:()=>each(moods.filter(k=>k!==s.sky.lights)),weather:()=>each(weathers.filter(k=>k!==s.sky.weather)),
      garden:()=>[...(ripe?[{about:'harvest the ripe '+ripe.seed}]:dry?[{about:'water the dry '+dry.seed}]:[]),...(beds.some(b=>!b)?each(seeds):[])],
      talk:()=>own?[{free:true}]:each(topics),write:()=>[own?{free:true}:{}]
    }
    for(const kind of possible(s,n))for(const row of rows[kind]?.()||[{}])out.push({kind,...row})
    return out
  }
  function choose(n){
    const goal=take(n)
    if(goal)return start(n,goal)
    if(!s.settings.auto||!s.minds[n].initiative)return
    if(!ready())return start(n,autopilot(n))
    const menu=plans(n)
    background(n,'choose',()=>ask(n,'choose',{plans:menu}),r=>{
      // A request may have arrived while the model was thinking.
      const waiting=take(n)
      if(waiting)return start(n,waiting)
      const plan=menu.find(p=>p.kind===r.activity&&(p.pick||'')===(r.pick||''))
      if(!plan||!possible(s,n).includes(plan.kind))return start(n,autopilot(n))
      // The other one may have started or finished a building in the meantime.
      if(plan.kind==='build'&&joining(n)!==(!plan.pick&&!plan.free))return start(n,goalFor('build'))
      const idea=plan.pick||(plan.free?r.idea||'':'')
      start(n,goalFor(plan.kind,idea),honest(plan,r.say,idea)?r.say:null)
    },()=>start(n,autopilot(n)))
    // Stay alive on screen while deciding.
    if(random()<.5)enqueue(s,n,[{op:'emote',target:pick(['think','stretch'],random)}])
  }

  const recentTitles=list=>[...s.gallery.map(g=>g.title),...s.world.map(w=>w.name),...list]
  function fromLibrary(n,kind){
    const a=s.minds[n].doing,used=recentTitles([])
    if(!a)return
    a.pending=false
    // Say so when the shelves do not hold what somebody asked for.
    const shelf={drawing:drawings,blueprint:builds}[kind],promised=a.idea&&(a.ask||a.host||a.said)
    const piece=shelf&&a.idea&&find(shelf,a.idea),named=kind==='tune'&&styleNames.some(k=>(a.idea||'').toLowerCase().includes(k))
    const missed=promised&&(shelf?!piece:kind==='tune'&&!named&&beyond(null,a.idea).length)?a.idea:''
    if(kind==='drawing'){
      const d=a.idea&&find(drawings,a.idea)||pick(drawings.filter(t=>!used.includes(t.title)),random)||pick(drawings,random)
      a.strokes=strokes(d.parts);a.title=d.title;a.source='library'
    }else if(kind==='blueprint'){
      const b=a.idea&&find(builds,a.idea)||pick(builds.filter(t=>!used.includes(t.name)),random)||pick(builds,random)
      a.cells=expand(b);a.title=b.name;a.source='library'
      if(!missed&&!a.said)tell(n,canned(n,'build',{title:b.name}))
    }else if(kind==='tune'){
      const style=styleNames.find(k=>(a.idea||'').toLowerCase().includes(k))||(isNight(s)?pick(['calm','dreamy','sad'],random):pick(styleNames,random))
      const t=compose(style,random);a.notes=t.notes;a.title=t.title;a.source='composer'
    }else if(kind==='note'){a.text=page(random);a.source='library'}
    if(missed){
      const words=canned(n,ready()?'switched':'instead',{idea:missed,title:a.title,ask:a.ask||'our host'})
      a.secret?post(s,n,n,words):tell(n,words,a.ask)
    }else if(promised&&piece&&beyond(piece,a.idea).length)tell(n,canned(n,'closest',{title:a.title}),a.ask)
    changed()
  }
  function design(n,kind){
    const a=s.minds[n].doing
    if(!a||thinking[n])return
    const shelf={drawing:drawings,blueprint:builds}[kind],special=ready()&&shelf&&(a.ask||a.host)&&a.idea&&!find(shelf,a.idea)
    if(!designs()&&!special&&!(ready()&&kind==='note'))return fromLibrary(n,kind)
    a.pending=true
    background(n,kind,()=>ask(n,kind,{subject:a.idea||'',viewer:a.ask||undefined}),r=>{
      const now=s.minds[n].doing
      if(now!==a)return
      a.pending=false
      try{
        if(kind==='drawing'){a.strokes=strokes(r.parts);a.title=r.title}
        if(kind==='blueprint'){a.cells=expand(r);a.title=r.title;if(a.cells.length<12)throw Error('The design was too small.')}
        if(kind==='tune'){a.notes=arrange(r);a.title=r.title}
        if(kind==='note')a.text=r.text
        a.source='model'
        if(r.say)tell(n,r.say)
      }catch(e){s.minds[n].error=e.message;fromLibrary(n,kind)}
    },()=>{if(s.minds[n].doing===a)fromLibrary(n,kind)})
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
    if(what==='move'){
      if(!ready()){a.move=reflexMove(n);return}
      const free=s.game.cells.map((c,i)=>c?0:i+1).filter(Boolean)
      const grid=[0,3,6].map(r=>s.game.cells.slice(r,r+3).map((c,i)=>c?(c===n?'X':'O'):String(r+i+1)).join(' ')).join(' / ')
      background(n,'move',()=>ask(n,'move',{grid,free}),r=>{
        if(s.minds[n].doing!==a)return
        a.move=free.includes(r.cell)?r.cell:reflexMove(n);if(r.say)tell(n,r.say)
      },()=>{a.move=reflexMove(n)})
      return
    }
    if(what==='line'){
      const host=a.guest?s.minds[a.with].doing:a
      const add=text=>{
        if(!host||host.lines.length>=(host.max||4))return
        host.lines.push({who:n,text});host.spoke=s.time;host.pause=1+Math.min(5,text.length*.055)
        tell(n,text)
        if(random()<.45)enqueue(s,n,[{op:'emote',target:pick(['think','laugh','clap'],random)}])
      }
      if(!ready()||host.script){
        host.script??=chatter(random)
        // A script begins with whoever opened the conversation.
        const row=host.script[host.lines.length];host.max=host.script.length
        return add(row?row[1]:'Hm.')
      }
      background(n,'line',()=>ask(n,'line',{topic:host.idea||'',conversation:host.lines.map(l=>l.who+': '+l.text),closing:host.lines.length>=(host.max||4)-1}),
        r=>add(r.say),()=>{host.lines.length?(host.max=host.lines.length):add(chatter(random)[0][1])})
      return
    }
    if(!a.pending)design(n,what)
  }

  function step(){
    pollStep();answer()
    if(s.caption&&s.time>s.caption.until){
      for(const n of names)s.people[n].speaking=false
      const next=s.lines2?.shift()
      if(next){const span=next.until-next.at;s.caption={...next,at:s.time,until:s.time+span};s.people[next.who].speaking=true;speak?.(s.caption);changed()}
    }
    for(const n of names)if(waiting[n]?.length&&!thinking[n]){const w=waiting[n].shift();background(n,'reply',w.job,w.use,w.fallback)}
    for(const n of names){
      const m=s.minds[n],p=s.people[n]
      if(engaged(n)||p.action||p.queue.length||p.y>0||p.lower||s.time<(hold[n]||0))continue
      if(p.offer)continue
      if(!m.doing){
        if(!thinking[n]){
          hold[n]=s.time+.5
          choose(n)
        }
        continue
      }
      // Somebody with nothing to do steps aside when they stand in the way.
      const way=m.result?.ok===false&&/Blocked by (\w+)/.exec(m.result.result)?.[1]
      if(names.includes(way)&&way!==n&&!s.minds[way].doing&&!thinking[way]&&!engaged(way)&&!s.people[way].action&&!s.people[way].queue.length&&s.time>=(rest[way]||0))start(way,goalFor('wander'))
      // The host does not wait for free time to end, and a generous supporter does not wait for a stroll.
      if(!m.doing.ask&&!m.doing.host&&!m.doing.guest){
        const row=upcoming(n)
        if(row&&(row.own||row.weight>0&&catalog[m.doing.kind].light)){finishDoing(s,n);continue}
      }
      let r
      try{r=next(s,n)}catch(e){m.error=e.message;finishDoing(s,n,false);continue}
      if(r.done){
        const a=m.doing
        if(a.later)tell(n,canned(n,a.later,{title:a.title}))
        finishDoing(s,n);hold[n]=s.time+.6+random()*1.6;changed();continue
      }
      if(r.fail){const a=m.doing;m.lastFail=r.fail;finishDoing(s,n,false);again(n,a,true);hold[n]=s.time+1;changed();continue}
      if(r.say)tell(n,canned(n,r.say,{title:m.doing.title||m.doing.idea||'it'}))
      if(r.later)m.doing.later=r.later
      if(r.need){need(n,r.need);hold[n]=s.time+.3;if(m.doing?.pending&&s.time-(m.doing.mused||0)>7){m.doing.mused=s.time;enqueue(s,n,[{op:'emote',target:'think'}])}continue}
      if(r.wait){hold[n]=s.time+r.wait;continue}
      if(r.act?.length){try{enqueue(s,n,r.act)}catch(e){m.error=e.message;finishDoing(s,n,false)}}
      r.after?.()
    }
  }
  // Host commands stop the current step but keep unfinished work in the world.
  // With keep, a promised piece of work continues later. "Stop" does not keep it.
  function cancel(n,keep){
    const a=s.minds[n].doing
    epoch[n]++;waiting[n]=[];delete thinking[n]
    if(!keep)s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(a){halt(s,n);finishDoing(s,n,false);if(keep)again(n,a)}
    changed()
  }
  function direct(n,goal){
    const peer=peerOf(s,n),old=s.minds[n].doing
    // A newer wish from the host replaces the older ones.
    s.requests=s.requests.filter(r=>!(r.own&&r.who===n))
    if(clash(n,goal.kind,goal.idea)){
      request({...goal,user:null,who:n,weight:100,host:true,own:true})
      tell(n,canned(n,goal.kind==='build'?'nextBuild':'nextTurn',{peer}))
      return
    }
    cancel(n,!!old&&!old.host)
    if(catalog[goal.kind].duo&&s.minds[peer].doing)cancel(peer,true)
    start(n,goal)
  }
  // After a reset the world object has new minds. Forget everything tied to the old ones.
  function resetLife(){for(const n of names){s.minds[n].persona??=personas[n];s.minds[n].doing=null;waiting[n]=[];rest[n]=hold[n]=0;delete last[n]}hold.poll=s.time;hold.ask=0;changed()}
  return {step,reset:resetLife,request,drop,approve(id){const r=s.requests.find(q=>q.id===id);if(r)r.status='waiting';changed()},vote,openPoll,thank,cancel,direct,tell,facts,
    thinking:n=>thinking[n]?.key||null,
    label(n){const a=s.minds[n].doing;return a?catalog[a.kind].label:thinking[n]==='choose'?'Deciding what to do':'Free'},
    caption,converse,later(n,seconds){rest[n]=hold[n]=Math.max(hold[n]||0,s.time+seconds)},resume(n){rest[n]=hold[n]=0}}
}
