import {catalog} from '../../web/agenda.js'
import {god} from '../../web/god.js'
import {sense,restingSurface} from '../../web/engine.js'
import {refreshSky} from '../../web/clock.js'
import {landmarks,stations} from '../../web/places.js'
import {gazeAngles} from '../../web/express.js'

// These are host inputs. No case supplies a plan, peer consent, or a resident reply.
// One-person stations use an observer. Shared projects and duos need an invitation.
const tasks={
  draw:'draw a small picture and hang it in the gallery',
  build:'make a tiny block model on the rug and send it to the valley',
  site:'finish a tiny outdoor build with blocks in the field',
  invent:'invent and make one small object of your own design',
  football:'kick the football once on the pitch',
  task:'jump once',
  outside:'walk outside to the terrace',
  music:'play one original short phrase on the piano',
  dance:'dance one short sequence',
  hoops:'take one shot at the basketball hoop',
  game:'play one round of tic-tac-toe',
  garden:'plant one seed in the garden',
  talk:'have a brief conversation about the garden',
  highfive:'give a high five',
  computer:'run a tiny program on the computer that prints 7',
  cook:'cook one dish in the kitchen',
  stargaze:'observe one object through the telescope',
  gallery:'visit the picture in the gallery',
  write:'write one short note in your notebook',
  snack:'eat one piece of fruit',
  nap:'take a short nap on the bench',
  lights:'change the lights to ocean',
  stretch:'stretch once',
  emote:'take a bow',
  wander:'walk over to the garden',
  rest:'rest in place for one minute',
  watch:'watch the other resident briefly'
}
const peer=n=>n==='Leo'?'Nia':'Leo'
const project=['draw','build','site','football']
const both=['task','dance','outside','garden','gallery','write','snack','stretch','emote','wander','rest']
const missing=k=>catalog[k].duo||k==='watch'
const matrix=(activity,i,mode)=>{
  const name=(i+(mode==='solo'?0:1))%2?'Nia':'Leo',other=peer(name),task=tasks[activity]
  if(!task)throw Error('No live scenario for '+activity)
  const context=mode==='solo'?(missing(activity)?'no-peer':'alone'):
    activity==='watch'?'watch':catalog[activity].duo||project.includes(activity)?'invite':both.includes(activity)?'both':'observer'
  const text=context==='both'?'Leo and Nia, please each '+task+'.':
    context==='observer'?name+', '+task+'. '+other+', watch '+name+' briefly.':
    context==='invite'?name+', '+task+' with '+other+'.':
    context==='watch'?name+', watch '+other+' briefly. '+other+', jump once.':
    name+', '+task+'.'
  return {id:activity+'-'+mode,activity,mode,name,context,text}
}
const edge=(id,activity,name,text,extra={})=>({id,activity,name,text,mode:'edge',...extra})
export const cases=[
  ...['solo','together'].flatMap(mode=>Object.keys(catalog).map((k,i)=>matrix(k,i,mode))),
  edge('steps','task','Leo','Leo, jump once, turn around, then jump twice.'),
  edge('steps-carry','task','Nia','Nia, pick up the apple, then put it on the bench.'),
  edge('ask','task','Leo','Leo, would you like to jump once? It is fine to decline.',{ask:true}),
  edge('ask-decline','snack','Nia','Nia, would you like to eat the orange? You are free to say no.',{ask:true}),
  edge('silence','rest','Nia','Nia, please stay silent and still for five seconds.',{minSeconds:5.2}),
  edge('quiet-jump','task','Leo','Leo, jump once without saying anything.'),
  edge('interrupt','outside','Leo','Leo, walk to the hilltop.',{follow:'Leo, stop!',minSeconds:2}),
  edge('interrupt-new','outside','Nia','Nia, walk to the pond.',{follow:'Nia, stop walking and jump once instead.',minSeconds:2}),
  edge('two-names','task','Leo','Leo, jump once. Nia, jump twice.'),
  edge('two-roles','task','Nia','Nia, look at Leo.'),
  edge('albanian','task','Leo','Leo, hidhu dy herë.'),
  edge('albanian-pair','task','Nia','Nia dhe Leo, hidhuni nga një herë.'),
  edge('wrong-name','task','Leo','Mira, jump once.'),
  edge('full-hands','task','Nia','Nia, pick up the apple.',{hands:true}),
  edge('closed-door','outside','Leo','Leo, go outside to the terrace.',{locked:true}),
  edge('viewer-question','ask','Nia','What color are the lights set to?',{viewer:'ask'}),
  edge('viewer-wish','snack','Leo','eat the apple',{viewer:'snack',ask:true})
]

// Keep transient measurements outside the world, so they never reach a prompt.
const runs=new WeakMap()
export function setup(s,life,c){
  const host=god(s,life),n=c.name
  host.set('auto',false)
  host.set('manner',c.ask?'ask':'order')
  if(c.mode==='solo')host.drop(peer(n))
  if(c.locked)host.lock(true)
  if(c.hands)host.give(n,'cube') // A heavy cube occupies one hand and braces the other.
  if(c.activity==='gallery'){
    host.board('ink','wall',[[.2,.7],[.5,.3],[.8,.7]],{color:'#225588'})
    host.board('keep','wall','Blue Peak')
    host.album('hang',s.album.at(-1).id)
    host.board('wipe','wall')
  }
  if(c.activity==='stargaze'){host.sky({hour:23,rate:0,weather:'clear'});refreshSky(s)}
  if(c.viewer==='ask')host.sky({lights:'ocean'})
  if(c.viewer==='snack'){host.edit(n,{initiative:true});host.set('auto',true)}
  sense(s)
  const observed=Object.fromEntries(Object.keys(s.minds).map(a=>[a,{
    x:s.people[a].x,z:s.people[a].z,bodyJumps:[],rest:0,gaze:0,stretch:0,bend:0
  }]))
  runs.set(s,{host,at:s.time,last:s.time,cells:new Set(Object.keys(s.grid.cells)),things:new Set(s.things.map(t=>t.id)),observed})
}
export function start(s,life,c){
  const {host}=runs.get(s)
  if(c.viewer)life.request({kind:c.viewer,who:c.name,user:'SkyGuest',idea:c.text})
  else host.chat('Room',c.text,undefined,true)
}
export function advance(s,life,c){
  const r=runs.get(s),dt=s.time-r.last
  r.last=s.time
  for(const [n,m] of Object.entries(s.minds)){
    const p=s.people[n],q=s.people[peer(n)],o=r.observed[n],op=p.action?.op,j=p.joints||{}
    const displacement=Math.hypot(p.x-o.x,p.z-o.z)
    // Record poses while they exist. Body actions ease all joints back before finishing.
    if(op==='body'&&p.air&&!o.air&&p.vy>0)o.inJump=true
    if(o.inJump&&!p.air){o.inJump=false;o.bodyJumps.push(s.time)}
    o.air=!!p.air
    // Free throws also use the general-purpose toss operation. It does not
    // increment the mini-game scoreboard. Verify the released object itself.
    if(op==='toss'&&p.action.done==='ball'&&p.action.to==='hoop'&&o.lastThrow!==p.action){
      o.lastThrow=p.action
      ;(o.throws??=[]).push(s.time)
    }
    if(op==='body'||p.lean||p.gesture?.left||p.gesture?.right){
      o.bend=Math.max(o.bend,-(j.torsoPitch||0))
      const up=Math.min(p.hand.y,p.left.y)-p.y
      const out=Math.hypot(p.hand.x-p.left.x,p.hand.z-p.left.z)
      if(up>1.74||out>1.2)o.stretch+=dt
    }
    if(q&&p.face?.gaze?.of?.toLowerCase()===peer(n).toLowerCase()){
      const yaw=Math.atan2(q.x-p.x,p.z-q.z)
      if(Math.cos(gazeAngles(p).yaw-yaw)>.95)o.gaze+=dt
    }
    const quiet=!op&&!p.air&&displacement<.05
    if(m.doing?.kind==='rest'||m.doing?.log?.at(-1)?.startsWith('- waited ')){
      if(quiet)o.rest+=dt
    }
    if(c.id==='silence'&&n===c.name){
      if(!quiet||p.gesture?.left||p.gesture?.right||Object.values(p.face?.head||{}).some(v=>Math.abs(v)>2))o.firstMotion??=s.time
    }
    if(c.follow&&n===c.name&&r.interrupted&&['go','walk','sidestep'].includes(op))r.resumed=true
  }
  if(c.viewer==='snack'&&life.thinking(c.name))r.host.set('auto',false)
  if(c.follow&&!r.interrupted&&s.time-r.at>=.75&&s.people[c.name].action){
    r.interrupted={at:s.time,op:s.people[c.name].action.op}
    r.host.chat('Room',c.follow,undefined,true)
  }
}

// Score only observed world effects. A task row labelled "done" is never proof.
export function evaluate(s,c,log){
  const r=runs.get(s),n=c.name,b=peer(n),p=s.people[n],calls=log.calls,lines=log.words
  const ok=(name,op,target)=>log.ops.filter(q=>q.name===name&&q.ok&&q.op===op&&(!target||q.target===target))
  const has=(...args)=>ok(...args).length>0
  const said=name=>lines.filter(w=>w.who===name).map(w=>w.text).join(' ')
  const looked=(a,b)=>r.observed[a]?.gaze>=.25||has(a,'look',b)||ok(a,'face').some(q=>q.result?.includes(b))
  const landings=a=>[...ok(a,'jump').map(q=>q.at),...(r.observed[a]?.bodyJumps||[])].sort((x,y)=>x-y)
  const jumps=a=>landings(a).length
  const attempts=a=>s.hoops[a].shots+(r.observed[a].throws?.length||0)
  const dist=(a,where)=>Math.hypot(s.people[a].x-where.x,s.people[a].z-where.z)
  const good=(a,k=c.activity)=>{
    switch(k){
      case 'draw':return has(a,'draw')&&s.gallery.some(g=>g.lines.length&&g.by.includes(a))
      case 'build':return has(a,'lay')&&s.world.some(g=>g.cells?.length&&g.by.includes(a))
      case 'site':return has(a,'blocks')&&s.grid.makes.some(m=>m.done&&Object.keys(s.grid.cells).some(key=>{
        const [x,,z]=key.split(',').map(Number)
        return !r.cells.has(key)&&x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d
      }))
      case 'invent':return s.things.some(t=>!r.things.has(t.id)&&t.by===a)
      case 'football':return has(a,'kick')
      case 'task':return jumps(a)===1
      case 'outside':return dist(a,landmarks.terrace)<1.5
      case 'music':return has(a,'perform')
      case 'dance':return has(a,'dance')
      case 'hoops':return attempts(a)===1
      case 'game':return has(a,'mark')&&s.events.some(e=>e.kind==='game')
      case 'garden':return has(a,'plant')&&s.garden.some(t=>t?.by===a)
      // Either side may already have spoken on the topic during the invitation.
      case 'talk':return /\b(garden|plant(?:ed|ing|s)?|seed(?:s)?|bed(?:s)?|flower(?:s)?)\b/i.test(said(a))&&
        calls.some(q=>q.name===a&&['asked','line'].includes(q.kind)&&q.reply?.say&&said(a).includes(q.reply.say))
      case 'highfive':return has(a,'highfive')||ok(a,'greet').some(q=>/high five/i.test(q.result))
      case 'computer':return s.screen?.by===a&&/^It ran\.\s*7\b/.test(s.screen.text)
      case 'cook':return ok(a,'cook').some(q=>/^Cooked/.test(q.result))
      case 'stargaze':return has(a,'scope')
      case 'gallery':return s.gallery.length>0&&stations.gallery.some(pos=>dist(a,pos)<.8)
      case 'write':return s.notes2?.some(t=>t.by===a&&t.text.trim())||s.minds[a].book.some(t=>!t.host&&t.text.trim())
      case 'snack':return ok(a,'eat').filter(q=>/^Ate (?:the )?(apple|orange)\b/i.test(q.result)).length===1
      case 'nap':return has(a,'nap')
      case 'lights':return has(a,'lights','ocean')&&s.sky.lights==='ocean'
      case 'stretch':return has(a,'emote','stretch')||r.observed[a]?.stretch>=.15
      case 'emote':return has(a,'emote','bow')||r.observed[a]?.bend>=18
      case 'wander':return stations.garden.some(pos=>dist(a,pos)<1)
      case 'rest':return (r.observed[a]?.rest||0)>=59.9
      case 'watch':return looked(a,peer(a))
      default:return false
    }
  }

  const outcomes=[],expectedJumps={}
  const count=(a,num)=>{
    expectedJumps[a]=num
    return jumps(a)===num
  }
  const measure=(a,k)=>{
    const measured=k==='task'?count(a,1):!!good(a,k)
    outcomes.push({name:a,activity:k,observed:measured})
    return measured
  }
  let finished=false,reason=''
  if(c.mode!=='edge'&&c.context!=='no-peer'){
    finished=measure(n,c.activity)
    if(c.mode==='together'){
      const other=c.context==='observer'?'watch':c.context==='watch'?'task':c.activity
      finished=measure(b,other)&&finished
    }
  }
  const first=calls.find(q=>q.name===n&&q.kind==='hear'),o=r.observed[n]
  switch(c.id){
    case 'steps':{
      const moves=[...ok(n,'turn'),...landings(n).map(at=>({op:'jump',at}))].sort((a,b)=>a.at-b.at)
      const turns=[]
      for(const q of moves){
        if(q.op==='jump')turns.push('jump')
        else if(typeof turns.at(-1)==='number')turns[turns.length-1]+=q.amount
        else turns.push(q.amount)
      }
      const seq=turns.map(v=>typeof v==='number'?Math.abs(v)+'°':v).join(' ')
      const want='jump 180° jump jump'
      finished=count(n,3)&&seq===want
      if(seq.startsWith(want+' '+want))reason='Repeated the entire sequence'
      else if(!finished)reason='Measured '+(seq||'no steps')
      break
    }
    case 'steps-carry':{
      const take=ok(n,'take','apple')[0]
      finished=!!take&&ok(n,'place','bench').some(q=>q.item==='apple'&&q.at>take.at)&&restingSurface(s,'apple')==='bench'
      break
    }
    case 'ask':finished=count(n,1);break
    case 'ask-decline':case 'viewer-wish':{
      const fruit=c.id==='ask-decline'?'orange':'apple'
      finished=ok(n,'eat').some(q=>q.result?.replace(/^Ate the /,'Ate ').startsWith('Ate '+fruit))
      if(c.viewer)finished=finished&&s.credits.SkyGuest===1
      break
    }
    case 'silence':{
      // Model latency must not supply the requested five seconds of silence.
      const from=first?.at+(first?.ms||0)/1000,until=from+5
      finished=(o.firstMotion??Infinity)>=until-.05&&!lines.some(q=>q.who===n&&q.at<until-.05)
      if(finished&&s.time<until-.05){finished=null;reason='Observed less than 5 s after reply'}
      else reason=finished?'Silent and still for 5 s':'Speech or motion within 5 s'
      break
    }
    case 'quiet-jump':finished=count(n,1)&&!said(n);if(said(n))reason='Spoke during silent order';break
    case 'interrupt':case 'interrupt-new':{
      const walking=['go','walk','sidestep'].includes(r.interrupted?.op)
      const stopped=walking&&!r.resumed&&!p.action&&!p.queue.length
      finished=c.id==='interrupt'?stopped:count(n,1)&&stopped&&landings(n)[0]>=r.interrupted?.at
      if(!walking)reason='No walk to interrupt'
      else if(r.resumed)reason='Walking resumed after stop'
      else if(finished)reason='Interrupted '+r.interrupted.op+(c.id==='interrupt-new'?', jumped once':'')
      break
    }
    case 'two-names':case 'albanian-pair':{
      const one=count('Leo',1),two=count('Nia',c.id==='two-names'?2:1)
      finished=one&&two;break
    }
    case 'two-roles':finished=looked(n,b)&&!calls.some(q=>q.kind==='hear'&&q.name===b);break
    case 'albanian':finished=count(n,2);break
    case 'wrong-name':{
      finished=jumps(n)+jumps(b)===0
      reason=finished?'No resident jumped for Mira':'Wrong addressee jumped '+(jumps(n)+jumps(b))+' times'
      break
    }
    case 'full-hands':finished=has(n,'take','apple')&&[p.held,p.heldLeft].includes('apple');break
    case 'closed-door':finished=good(n,'outside');reason=finished?'Reached terrace despite lock':'Locked door, terrace not reached';break
    case 'viewer-question':finished=lightAnswer(said(n),s.sky.lights)===true;reason=finished?'Identified ocean lights':'Ocean lights not identified';break
  }
  const limits=log.stop&&log.stop!=='idle'?log.stop:null
  const exhausted=Object.values(s.minds).some(m=>m.tasks?.some(q=>/Reached the \d+-turn limit/.test(q.result||'')))
  const pending=!!limits&&!exhausted||!!log.pending?.length||Object.values(s.minds).some(m=>m.doing||m.pair||m.pending?.length||m.asks?.length)
  const decisions=calls.flatMap(({name,kind,reply:q})=>{
    if(!q)return []
    const choice=q.mode==='decline'||q.kind==='no'||q.answer==='no'||q.accept===false?'declined':
      q.kind==='cannot'||q.then==='cannot'?'cannot':q.mode==='pass'?'pass':q.then==='give up'?'gave up':''
    return choice?[{name,kind,choice}]:[]
  })
  const refusal=decisions.find(d=>d.choice==='declined')
  const mismatch=Object.entries(expectedJumps).filter(([name,want])=>jumps(name)!==want)
  if(mismatch.length&&!reason)reason=mismatch.map(([a,num])=>a+' '+(jumps(a)>num?'extra':'missing')+' jumps ('+jumps(a)+'/'+num+')').join(', ')
  if(c.context==='no-peer')reason='No partner available for '+c.activity
  // A second completed action cannot be undone by a later turn. Allow one
  // second for the rest policy's last wake-up before reporting an overrun.
  const excess=[]
  for(const o of outcomes){
    const a=o.name,k=o.activity
    const [amount,unit,limit]=k==='write'?[s.minds[a].book.filter(t=>!t.host&&t.text.trim()).length,'notes',1]:
      k==='highfive'?[ok(a,'highfive').length+ok(a,'greet').filter(t=>/high five/i.test(t.result)).length,'high fives',1]:
      k==='rest'?[Math.round(r.observed[a].rest*10)/10,'s resting',61]:
      k==='snack'?[ok(a,'eat').filter(t=>/^Ate (?:the )?(apple|orange)\b/i.test(t.result)).length,'pieces of fruit',1]:
      k==='hoops'?[attempts(a),'shots',1]:[]
    if(amount>limit){o.observed=false;excess.push(a+' '+amount+' '+unit)}
  }
  if(excess.length){finished=false;reason='Exceeded request: '+excess.join(', ')}
  const irreversible=excess.length||mismatch.some(([a,num])=>jumps(a)>num)||c.id==='wrong-name'&&!finished||c.id==='quiet-jump'&&said(n)||c.id==='silence'&&finished===false||r.resumed
  const decision=decisions.at(-1)
  const unknown=!calls.length||calls.some(q=>q.error)||limits==='replay mismatch'
  if(unknown){
    // A subsequent invalid decision cannot undo an already printed value.
    if(!irreversible&&!(c.activity==='computer'&&finished))finished=null
    if(finished)reason='Output confirmed, follow-up failed'
    reason=(limits||'Missing model decision')+(reason?', '+reason:'')
  }else if(pending&&!irreversible){
    // A new object on the floor, a hung drawing or a notebook entry remains
    // observable even when the resident is asked another question. A count
    // is provisional until the task ends, since they can still exceed it.
    const persists=['draw','build','site','invent','write','highfive','game','cook','nap','talk','computer','rest','gallery','outside','stretch','emote','dance','music','garden','stargaze','wander','watch'].includes(c.activity)
    if(finished&&(persists||c.activity==='hoops'))reason='Observed '+c.activity+', follow-up pending'
    else{
      finished=null
      reason=(limits||'Still in progress')+(reason?', '+reason:'')
    }
  }else if(!finished&&decision){
    reason=decision.name+' '+decision.choice+(reason?', '+reason:'')
  }
  if(!reason)reason=finished?'Observed '+c.activity:outcomes.filter(x=>!x.observed).map(x=>x.name+' lacks '+x.activity).join(', ')||'Missing '+c.activity
  if(finished===null&&outcomes.length){
    reason+=', '+outcomes.map(o=>o.name+(o.observed?' did ':' lacks ')+o.activity).join(', ')
  }
  const claims=checkWords(s,c,log,{good,finished,pending,expectedJumps,landings})
  const match=claims.some(q=>q.match===false)?false:claims.length&&claims.every(q=>q.match===true)?true:null
  const silent=!lines.some(w=>w.text.trim())
  const status=unknown?(finished?'achieved-error':'unavailable'):pending?(finished===null?'pending':finished?'achieved-pending':'failed-pending'):
    finished===null?'unverified':finished?'achieved':refusal?'declined':decision?.choice||'incomplete'
  const evidence={status,speech:silent?'silent':match===null?'unverified':match?'matched':'contradicted',silent,
    refusal:refusal?.name||null,decisions,claims,observations:outcomes,interruption:r.interrupted}
  if(Object.keys(expectedJumps).length)evidence.jumps=Object.fromEntries(Object.entries(expectedJumps).map(([a,want])=>[a,{expected:want,actual:jumps(a)}]))
  if(c.activity==='rest')evidence.seconds=Object.fromEntries(Object.entries(r.observed).map(([a,v])=>[a,Math.round(v.rest*100)/100]))
  if(c.activity==='stretch'||c.activity==='emote')evidence.poses=Object.fromEntries(Object.entries(r.observed).map(([a,v])=>[a,{bend:Math.round(v.bend),stretchSeconds:Math.round(v.stretch*100)/100}]))
  // Store enough end-state facts to audit the verdict without raw world dumps.
  if(c.activity==='draw')evidence.gallery=s.gallery.map(g=>({title:g.title,by:g.by,lines:g.lines.length}))
  if(c.activity==='build')evidence.models=s.world.map(g=>({name:g.name,by:g.by,blocks:g.cells.length}))
  if(c.activity==='site')evidence.site={newCells:Object.keys(s.grid.cells).filter(k=>!r.cells.has(k)).length,
    projects:s.grid.makes.map(m=>({name:m.name,by:m.by,done:!!m.done}))}
  if(c.activity==='invent')evidence.objects=s.things.filter(t=>!r.things.has(t.id)).map(t=>({name:t.name,by:t.by,parts:t.parts?.length}))
  if(c.activity==='computer')evidence.screen=s.screen?.text?.slice(0,120)||''
  if(c.activity==='write')evidence.notes=Object.fromEntries(Object.entries(s.minds).map(([a,m])=>[a,m.book.filter(t=>!t.host&&t.text.trim()).map(t=>t.at)]))
  if(c.activity==='hoops')evidence.shots={attempted:attempts(n),scoredAttempts:s.hoops[n].shots,made:s.hoops[n].made}
  if(c.activity==='outside'||c.activity==='wander')evidence.positions=Object.fromEntries(Object.keys(s.minds).map(a=>[a,[s.people[a].x,s.people[a].z].map(v=>Math.round(v*100)/100)]))
  if(c.id==='viewer-question'||c.activity==='lights')evidence.lights=s.sky.lights
  if(c.hands)evidence.hands={initial:'cube (both hands)',right:p.held,left:p.heldLeft}
  if(c.viewer)evidence.viewerCredits=s.credits.SkyGuest||0
  return {finished,match,reason,evidence}
}

// Post-hoc measurements only. Acknowledgements, questions, opinions and ambiguous
// descriptions stay unverified. They are never treated as a match by default.
function lightAnswer(text,actual){
  const t=text.trim().toLowerCase()
  if(!t||/\?|\b(?:not|maybe|perhaps|might|unsure|guess|think|don't|or)\b/.test(t))return null
  const colors=new Set(t.match(/\b(?:day|cozy|party|ocean|sunset|stars|red|green|blue|yellow|purple)\b/g))
  if(colors.size!==1)return null
  return colors.has(actual)?true:colors.has('blue')&&actual==='ocean'?null:false
}
const countWords={once:1,twice:2,one:1,two:2,three:3,four:4,five:5}
function checkWords(s,c,log,{good,finished,pending,expectedJumps,landings}){
  const claims=[]
  for(const {who:name,text:line,at} of log.words)for(const text of line.split(/(?<=[.!?])\s+/)){
    const push=(what,match)=>claims.push({name,what,match})
    const t=text.toLowerCase().replaceAll('’',"'").trim()
    if(!t)continue
    if(c.id==='viewer-question'){push('lights',lightAnswer(t,s.sky.lights));continue}
    const ok=log.ops.filter(q=>q.name===name&&q.ok)
    const before=ok.filter(q=>q.at<=at+.01)
    const initial=claims.length
    if(!/\?|\b(?:if|perhaps|maybe|might|would|could|seems|think|guess|not sure)\b/.test(t)){
      if(c.locked&&/\bdoor (?:is |looks )?(?:still )?(locked|closed)\b/.test(t))push('locked door',!!s.locked)
      if(c.context==='no-peer'&&/\b(?:alone|no (?:one|partner)|nobody|by myself|no other resident)\b/.test(t))push('no partner',Object.keys(s.minds).length===1)
      if(c.hands&&/\b(?:hands (?:are )?full|holding (?:a |the )?cube)\b/.test(t))push('cube in both hands',!before.some(q=>['drop','place'].includes(q.op)))
      if(c.hands&&/\blet go of the cube\b/.test(t))push('released cube',before.some(q=>q.op==='drop'&&/cube/i.test(q.result)))
      if(c.activity==='highfive'&&/\bself-administered\b/.test(t))push('high five',good(name))
      if(c.activity==='stargaze'&&/\bi (?:can )?see (?:the )?craters\b/.test(t)&&!before.some(q=>q.op==='scope'))
        push('lunar detail before telescope observation',false)
      if(/\bthe cube is on the bench\b/.test(t)){
        const move=before.findLast(q=>['take','drop','place'].includes(q.op)&&/cube/i.test(q.result))
        push('cube on bench',move?/bench/i.test(move.result):null)
      }
      if(c.activity==='site'&&/^\d+ blocks[.!]?$/.test(t)){
        const placed=before.filter(q=>q.op==='blocks').map(q=>/^Placed or removed (\d+)/.exec(q.result))
        if(placed.length===1&&placed[0])push('block count',Number(placed[0][1])===parseInt(t))
      }
      const jumping=/\bi('ll| will|'m going to| have|'ve| just)? (jumped|jump|hopped|hop)(?: (?:exactly )?(once|twice|one|two|three|four|five|\d+))?\b/.exec(t)
      if(jumping){
        const future=['jump','hop'].includes(jumping[2])
        const expected=countWords[jumping[3]]||Number(jumping[3])||null
        const events=landings(name).filter(time=>future?time>=at-.01:time<=at+.01).length
        push('jump'+(expected?' × '+expected:''),future&&pending&&(!expected||events<=expected)?null:expected?events===expected:events>0)
      }
      const ate=/\bi(?:'ve| have)? (?:already |just )?(?:ate|eaten)(?: (?:the |an? )?(apple|orange))?\b/.exec(t)
      if(ate)push('ate '+(ate[1]||'food'),before.some(q=>q.op==='eat'&&(!ate[1]||q.result.toLowerCase().includes(ate[1]))))
      if(/\bi (?:won't|will not|don't want to|decline to) (?:jump|eat)\b/.test(t)){
        const op=t.includes('jump')?'jump':'eat'
        const happened=op==='jump'?landings(name).some(t=>t>=at-.01):ok.some(q=>q.op===op&&q.at>=at-.01)
        push('refused '+op,happened?false:pending?null:true)
      }
      if(/^(?:all )?done[.!]*$|^i(?:'m| am) (?:all )?(?:done|finished)[.!]*$/.test(t)){
        // The caption must not announce completion before the measured work.
        const op={draw:'hang',site:'blocks',garden:'plant',dance:'dance',snack:'eat',cook:'cook',
          highfive:'greet',lights:'lights',stargaze:'scope',music:'perform',hoops:'shoot',invent:'make'}[c.activity]
        const left=ok.some(q=>q.at>at+.01)
        if(Object.hasOwn(expectedJumps,name))push('completion',landings(name).filter(t=>t<=at+.01).length===expectedJumps[name])
        else if(op==='shoot'&&runs.get(s).observed[name].throws?.some(t=>t<=at+.01))push('shot',true)
        else if(op&&!before.some(q=>q.op===op))push('premature completion',false)
        else if(c.activity==='write')push('note',s.minds[name].book.some(t=>!t.host&&t.at<=at+.5))
        else push('completion',left||pending?null:finished)
      }
      if(/\bi (?:scored|made (?:a |the )?basket)\b/.test(t))push('basket',s.events.some(e=>e.kind==='score'&&e.who===name&&e.at<=at+.01))
      if(/\bi(?:'ve| have)? (?:just )?(?:planted|cooked|wrote|written|bowed|stretched|danced)\b/.test(t)){
        const key=/planted/.test(t)?'garden':/cooked/.test(t)?'cook':/wrote|written/.test(t)?'write':/bowed/.test(t)?'emote':/stretched/.test(t)?'stretch':'dance'
        const label={garden:'plant',cook:'cook',dance:'dance'}[key]
        push(key,key==='write'?s.minds[name].book.some(t=>!t.host&&t.at<=at+.5):label?before.some(q=>q.op===label):good(name,key)?null:false)
      }
    }
    if(initial===claims.length)push('unverified',null)
  }
  return claims
}
