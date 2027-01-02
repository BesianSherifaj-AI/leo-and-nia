// Was the order carried out? This file only compares the host's own words with what really
// happened, to report the truth. It never acts, and it never changes what somebody decides.
import {whereIs,orbitKey} from './open.js'
import {countedCircle} from './orders.js'
import {label} from './agent.js'
import {worldSpeed} from './pace.js'
import {msg} from './lang.js'

// Why a turn brought no decision. 'eye' and 'wait' say nothing about the order: it is asked again.
const waits=['Not connected','The model took too long','Too many minds','Model request stopped','The model stopped sending','The model program stopped','The model changed','Superseded decision','Autonomous decision paused','The worker cancelled']
const unusable=['Incomplete model decision.','Invalid model decision.','Empty model decision.','Invalid decision','Unknown choice','That answer was unclear']
export const planRetries=2
export const patience={wait:Infinity,eye:Infinity,bad:2,void:5}
export function retryKind(message=''){
  const text=String(message)
  if(text.includes('Eye picture expired before inference.'))return 'eye'
  if(text.startsWith('No decision was applied'))return 'void'
  if(text.endsWith('Nothing was carried out.')||waits.some(q=>text.startsWith(q)))return 'wait'
  return unusable.some(q=>text.startsWith(q))?'bad':''
}
// For the host's list, in plain words.
export const waitingWords=message=>{
  const kind=retryKind(message)
  return kind==='eye'?'waiting for a fresh look at the room':kind==='bad'?'the answer was unusable, asking again':kind==='void'?'the model gave no usable answer, asking again':
    String(message).endsWith('Nothing was carried out.')?'something changed meanwhile, asking again':'waiting for the model'
}

// ---------- The words of the host ----------
const escaped=t=>String(t).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),plain=t=>t.replace(/^(?:the|a|an|your|our) /,'').trim()
const tail=/(?:[\s,]*\b(?:please|now|right now|for me|thanks|thank you|quickly|quick|fast|at once|immediately|right away|again|slowly|both of you|all of you|everyone|everybody|you two|guys))+$/i
const residents=s=>Object.keys(s.minds||{})
const surfaces={'garden board':'garden board','outdoor board':'garden board',whiteboard:'whiteboard','white board':'whiteboard','big board':'whiteboard',board:'whiteboard',
  tablet:'tablet',easel:'easel',canvas:'easel',floor:'floor',ground:'floor',table:'table'}
const seats=[[/\bbench$/,'bench'],[/\b(?:chair|desk|computer)$/,'computer'],[/\b(?:ground|floor|grass|rug)$/,'ground']]
function part(s,n,q){
  let m
  if(/^(?:come|get)(?:(?: right| back| over| closer| close))* here(?: to (?:me|your host))?$|^(?:come|walk|go|run)(?: back| over)? to (?:me|your host)$|^come(?: closer| close| over)?(?: to me)?$/.test(q))return {kind:'come'}
  if(/^(?:go to sleep|go sleep|go to bed|fall asleep|sleep|nap|(?:take|have) a (?:short |little )?nap|go take a nap)(?: for .+)?$/.test(q))return {kind:'sleep'}
  if(/^(?:wake(?: up)?|get out of bed)$/.test(q))return {kind:'wake'}
  if(/^(?:stand|get) up$|^stand$/.test(q))return {kind:'stand'}
  if((m=/^(?:go|walk|run|come|move|head|step)(?: over| back| out| up)? (?:to|towards|into|near|next to) (.+)$/.exec(q))){
    const place=plain(m[1]),spot=/^[\d(-]/.test(place)?null:whereIs(s,n,place)
    return spot?{kind:'go',place}:null
  }
  if(/^(?:take|have) a seat$/.test(q))return {kind:'sit'}
  if((m=/^sit(?: back)?(?: down)?(?: (?:on|in|at) (.+))?$/.exec(q))){
    if(!m[1])return {kind:'sit'}
    const on=seats.find(([word])=>word.test(m[1]))?.[1]
    return on?{kind:'sit',on}:null
  }
  if((m=/^eat(?: (.+))?$/.exec(q)))return {kind:'eat',what:['apple','orange'].filter(f=>m[1]?.includes(f))}
  if(/^(?:draw|sketch)\b/.test(q)){
    const hits=[...q.matchAll(/\b(on|onto) (?:the |your |our )?(garden board|outdoor board|whiteboard|white board|big board|board|tablet|easel|canvas|floor|ground|table|wall)\b/g)]
    const strong=new Set(['garden board','outdoor board','whiteboard','white board','big board','board','tablet','easel','canvas'])
    const counted=hits.filter(h=>strong.has(h[2])&&!/\b(?:sitting|standing|lying|sleeping|walking|hanging|resting|dancing|jumping|playing|leaning|running)\s*$/.test(q.slice(0,h.index)))
    if(counted.length)return {kind:'draw',on:surfaces[counted.at(-1)[2]]}
    const weak=hits.filter(h=>['floor','ground','table'].includes(h[2]))
    if(weak.length){const h=weak.at(-1),between=q.slice(q.search(/\s/)+1,h.index).trim();if(/^(?:something|anything|it|this|that|a picture|a drawing|a sketch)?(?:\s+\w+){0,2}$/.test(between))return {kind:'draw',on:surfaces[h[2]]}}
    if(hits.length)return hits.some(h=>h[2]==='wall')?null:{kind:'draw',vague:true}
    return {kind:'draw'}
  }
  if((m=/^follow (.+)$/.exec(q))){
    const who=m[1]==='me'?'You':residents(s).find(k=>k.toLowerCase()===m[1])
    return who?{kind:'follow',who}:null
  }
  if((m=/^(?:use|press|pull|flip|switch on|turn on) (.+)$/.exec(q))&&whereIs(s,n,plain(m[1])))return {kind:'use',what:plain(m[1])}
  return null
}
// parts: what the game can check. rest: something in the order is beyond its knowledge.
export function orderParts(s,n,words){
  const raw=String(words||'').replace(/[’]/g,"'")
  const circle=countedCircle(s,n,raw)
  if(circle){
    const orbit=orbitKey(whereIs(s,n,circle.around))
    if(orbit)return {parts:[{kind:'circle',orbit,place:circle.around,times:circle.times,run:circle.run}],rest:false}
  }
  const names=residents(s).map(escaped).join('|')
  // “Can you come here?” is an order in polite form. “Can you draw?” is a real question.
  const polite=new RegExp('^(?:(?:hey|hi|hello|ok|okay|please|'+names+')\\b[\\s,:]*)*(?:can|could|will|would) you(?: please)?\\s+(\\S+\\s.+?)\\s*\\?+$','i')
  if(/\b(?:not|don't|never|if|when|until|unless|while|without|before|after|instead)\b/i.test(raw))return {parts:[],rest:true}
  const lead=new RegExp("^(?:(?:hey|hi|hello|ok|okay|please|now|just|can you|could you|would you|you must|you have to|you need to|you should|you will|i want you to|i need you to|i would like you to|i'd like you to|both of you|all of you|everybody|everyone|two|will you|you|and|then|"+names+")\\b[\\s,:]*)+",'i')
  const parts=[];let rest=false
  const said=raw.split(/(?<=[.!?\n])\s+/).map(q=>{
    if(!q.includes('?'))return q
    const order=polite.exec(q.trim())
    if(!order)rest=true
    return order?order[1]:''
  }).join('. ')
  let walking=false,linked=false
  const pieces=said.split(/\s*([;,.!\n]+|\b(?:then|and)\b)\s*/i)
  for(const [i,piece] of pieces.entries()){
    if(i%2){if(/^(?:and|then)$/i.test(piece))linked=true;continue}
    const clause=piece.trim().toLowerCase().replace(/\s+/g,' ')
    if(!clause)continue
    // In "walk to the bench, then Nia" the second stop borrows the verb.
    // A name after a comma alone can still be a form of address.
    const onward=walking&&linked
    walking=linked=false
    if(onward){
      const place=clause.replace(tail,'').replace(/^(?:please |now )*(?:back )?(?:to )?/,'').trim()
      const stop=place&&place!==n.toLowerCase()&&part(s,n,'go to '+place)
      if(stop?.kind==='go'){parts.push(stop);walking=true;continue}
    }
    const q=clause.replace(lead,'').replace(tail,'').trim()
    if(!q||residents(s).some(k=>k.toLowerCase()===q)||/^(?:please|now|thanks|thank you)$/.test(q))continue
    // “go to Nia” names a goal, “come here Leo” only calls him.
    const found=part(s,n,q)||part(s,n,q.replace(new RegExp('\\s+(?:'+names+')$','i'),''))
    if(found){parts.push(found);walking=found.kind==='go'}else rest=true
  }
  return {parts,rest}
}

// ---------- What really happened ----------
const flat=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z),known=v=>typeof v==='number'&&Number.isFinite(v)
const surfaceOf=q=>['tablet','table','floor','easel'].includes(q.place)?q.place:!q.board||q.board==='wall'?'whiteboard':q.board==='garden'?'garden board':q.board
// The engine keeps the place of a drawing with its strokes. put: ink really landed there.
const words=a=>({...Object.fromEntries(['op','target','to','place','board'].map(k=>[k,a[k]??(k==='place'?a.strokes?.place:undefined)]).filter(([,v])=>typeof v==='string')),...(a.op==='draw'&&a.put?{ink:true}:{})})
// Called every step while the order is worked on. Small, and saved with the row.
export function witness(s,n,row){
  const m=s.minds[n],p=s.people[n],host=s.people.You
  if(!m||!p||!row.parts?.length&&!row.hand)return
  const count=m.results||0,saw=row.saw??={seen:count,did:[],sat:[],places:{}}
  const least=(box,key,d)=>{if(!known(box[key])||d<box[key])box[key]=Math.round(d*100)/100}
  if(host&&!host.away)least(saw,'near',flat(p,host))
  if(!known(saw.look)||s.time<saw.look||s.time-saw.look>=.25){
    saw.look=s.time
    for(const q of row.parts)if(q.kind==='go'){
      const spot=whereIs(s,n,q.place)
      if(spot){least(saw.places,q.place,Math.max(0,flat(p,spot)-Math.max(2.6,spot.near+1)));if(saw.places[q.place]>0)least(saw.places,q.place+' far',flat(p,spot))}
    }
  }
  if(p.asleep)saw.slept=true
  const seat=p.seated||(p.ground?'ground':'')
  if(seat){if(saw.sat.at(-1)!==seat)saw.sat=[...saw.sat,seat].slice(-6)}else if(!p.asleep)saw.up=true
  // The log of the body names what was done, the running action also names the place.
  // An action that ended since the last step is the one seen then.
  if(count<saw.seen)saw.seen=count
  if(count>saw.seen){
    for(const q of (m.practice||[]).slice(-(count-saw.seen))){
      const goal=row.parts?.[0]
      if(q.op==='circle'&&q.ok&&goal?.kind==='circle'&&q.orbit===goal.orbit&&!!q.run===goal.run&&Number.isSafeInteger(q.laps)&&q.laps>0){
        if(saw.orbit!==q.orbit){saw.orbit=q.orbit;saw.laps=0}
        saw.laps+=q.laps
      }
      const seen=saw.last?.op===q.op?saw.last:p.action?.op===q.op?words(p.action):{}
      // A request target or a word in a dish name is not proof of what was eaten.
      saw.did.push({...seen,...words(q),ok:!!q.ok,...(q.op==='go'&&q.how?{how:q.how}:{}),...(q.op==='eat'&&['apple','orange'].includes(q.food)?{food:q.food}:{}),...(q.op==='give'&&q.gave?{gave:q.gave}:{})})
    }
    saw.did=saw.did.slice(-24);saw.seen=count
  }
  if(p.action)saw.last=words(p.action)
}
// “Bring me the apple.” Who is to get which thing, or null. Only a plain clause that begins with
// one of these verbs and names the receiver counts.
const handVerb='(?:bring|fetch|hand|give|pass)(?: over| back)?'
export function handOver(s,n,words){
  const raw=String(words||'').replace(/[’]/g,"'").replace(/["“][^"”]*["”]/g,' ').toLowerCase()
  if(/\b(?:not|don't|never|if|when|until|unless|without|instead of)\b/.test(raw))return null
  const others=residents(s).filter(k=>k!==n),names=residents(s).map(k=>escaped(k.toLowerCase())).join('|')
  const who='(me|your host'+others.map(k=>'|'+escaped(k.toLowerCase())).join('')+')'
  const lead=new RegExp("^(?:(?:hey|hi|hello|ok|okay|please|now|just|go|can you|could you|will you|would you|you must|you have to|you should|i want you to|i need you to|i'd like you to|i would like you to|"+names+')\\b[\\s,:]*)+')
  const first=new RegExp('^'+handVerb+' '+who+' (?:back |over )?(.+)$'),last=new RegExp('^'+handVerb+' (.+?)(?: over| back)? to '+who+'$')
  for(const piece of raw.split(/[;,.!?\n]+|\b(?:then|and)\b/)){
    const q=piece.trim().replace(/\s+/g,' ').replace(lead,'').replace(tail,'').trim()
    let m=first.exec(q),to=m?.[1],thing=m?.[2]
    if(!m&&(m=last.exec(q)))[,thing,to]=m
    if(!m)continue
    return {who:others.find(k=>k.toLowerCase()===to)||'You',thing:plain(thing.replace(/ (?:from|on|in|at|off|under|near|next to|that|which)\b.*$/,'')),said:raw}
  }
  return null
}
// The thing of such an order that did not reach that person: still in a hand, or
// a loose thing of the room that was neither given nor put down beside them. Another thing in the hand,
// or another thing that was given, does not stand for the named one.
export function notHanded(s,n,row){
  const hand=handOver(s,n,row.check||row.instruction||row.text),p=s.people[n]
  if(!hand)return null
  const pronoun=/^(?:it|this|that|them)$/.test(hand.thing)
  const names=id=>[label(s,id),String(id).replace(/\d+$/,'')].some(t=>new RegExp('\\b'+escaped(t.toLowerCase())+'s?\\b').test(hand.thing))
  // A record without the thing, as in an older save, counts as the right one.
  if(row.saw?.did?.some(q=>q.ok&&q.op==='give'&&same(q.target,hand.who)&&(pronoun||!q.gave||names(q.gave))))return null
  for(const id of [p.held,p.heldLeft].filter(Boolean)){
    const words=[...new Set([label(s,id),String(id).replace(/\d+$/,'')])].map(t=>escaped(t.toLowerCase())).join('|')
    if(new RegExp('\\b(?:'+words+')s?'+(pronoun?'\\b':'$')).test(pronoun?hand.said:hand.thing))
      return {fact:'You still hold the '+label(s,id)+'; it was not given to '+hand.who+'.',
        why:n+' still holds the '+label(s,id)+'. It was not given to '+(hand.who==='You'?'the host':hand.who)+'.'}
  }
  // Without a record of what was done, as in an older save, nobody can say.
  const to=s.people[hand.who]
  if(pronoun||!row.hand||!row.saw||!to)return null
  const ids=Object.keys(s.items||{}).filter(id=>[label(s,id),String(id).replace(/\d+$/,'')].some(t=>new RegExp('\\b'+escaped(t.toLowerCase())+'s?$').test(hand.thing)))
  if(!ids.length||ids.some(id=>to.held===id||to.heldLeft===id))return null
  const did=(row.saw.did||[]).filter(q=>q.ok)
  if(did.some(q=>['toss','kick'].includes(q.op)&&same(q.to||q.target,hand.who)))return null
  if(did.some(q=>['place','drop'].includes(q.op))&&ids.some(id=>!s.items[id].hidden&&flat(s.items[id],to)<=1.65))return null
  const name=label(s,ids[0])
  return {fact:'The '+name+' was not given to '+hand.who+'.',why:'The '+name+' was not given to '+(hand.who==='You'?'the host':hand.who)+'.'}
}
const same=(a,b)=>String(a||'').toLowerCase()===String(b||'').toLowerCase()
const seatWords=k=>k==='ground'?'on the ground':k==='computer'?'at the desk':'on the '+k
// The last different things that really happened, in the order they happened.
function deeds(saw){
  const out=[],add=t=>{const i=out.indexOf(t);if(i>=0)out.splice(i,1);out.push(t)}
  for(const q of saw.did||[])if(q.ok){
    const to=q.to||q.target
    if(q.op==='follow'&&to)add('followed '+(to==='You'?'the host':to))
    else if(q.op==='draw')add('drew on the '+surfaceOf(q))
    else if(q.op==='eat')add('ate'+(q.food?' the '+q.food:''))
    else if(q.op==='sit')add('sat '+seatWords(q.target||'bench'))
    else if(['go','station'].includes(q.op)&&to)add('went to '+(to==='You'?'the host':(/^[A-Z]/.test(to)?'':'the ')+to))
  }
  return out.slice(-2).join(' and ')
}
export function judge(s,n,row){
  const said=String(row.instruction||row.text||''),{parts,rest}=orderParts(s,n,said),saw=row.saw||{},did=(saw.did||[]).filter(q=>q.ok)
  if(!row.goal&&orderConflict(n,said)==='posture')
    return {parts,miss:true,sure:false,why:String(msg('The order asks for both sitting and staying standing.')),fact:''}
  const obstacle=missingOrderThing(s,n,said)
  if(obstacle)return {parts,miss:true,sure:false,why:String(msg('No object named “{name}” exists in the room.',{name:obstacle.name})),fact:obstacle.fact}
  const done=deeds(saw),misses=[];let open=rest||!parts.length,receipt
  const other=what=>done?done+' instead of '+what:null
  const posture=parts.length>1&&parts.some(q=>q.kind==='sit'||q.kind==='stand')
  const route=posture||parts.filter(q=>q.kind==='go').length>1
  let next=0
  const after=check=>{
    const i=did.findIndex((a,i)=>i>=next&&check(a))
    if(i>=0)next=i+1
    return i>=0
  }
  for(const q of parts){
    let ok=false,why
    if(q.kind==='circle'){
      const count=saw.orbit===q.orbit?saw.laps:0
      ok=count===q.times
      why=['completed '+count+' of '+q.times+' laps around '+q.place]
      if(ok)receipt=(q.run?'Ran':'Walked')+' around '+q.place+' '+count+(count===1?' time':' times')
    }else if(q.kind==='come'){
      if(!known(saw.near)){open=true;continue}
      ok=saw.near<=2;why=[done?done+' instead':'stayed away','Nearest to you: '+saw.near.toFixed(1)+' m','The nearest you came to your host was '+saw.near.toFixed(1)+' m']
    }else if(q.kind==='go'){
      const far=saw.places?.[q.place+' far']
      // A nearby person or an earlier visit cannot stand in for a later stop.
      const arrival=did.findIndex((a,i)=>i>=next&&['go','station','approach'].includes(a.op)&&(same(a.to,q.place)||same(a.target,q.place)))
      if(route&&arrival>=0)next=arrival+1
      ok=arrival>=0||!route&&saw.places?.[q.place]===0
      // The look at places is generous. For a single trip, standing in that wide circle from the
      // start is no walk: somebody came closer, moved by choice, or really stands at the place.
      if(ok&&arrival<0&&parts.length===1&&!rest&&!known(far)&&!did.some(a=>['go','station','approach','walk','sidestep','sit','follow'].includes(a.op))){
        const spot=whereIs(s,n,q.place)
        ok=!!spot&&flat(s.people[n],spot)<=spot.near+.3
      }
      // A skipped detour cannot deliver a visit by starting nearby. Keep
      // measured arrivals, including relative steps that really reached it.
      const task=s.minds?.[n]?.doing
      if(ok&&arrival<0&&task?.tripRejected&&task.row===row.id){
        const spot=whereIs(s,n,q.place)
        ok=spot&&flat(s.people[n],spot)<=Math.max(2.6,spot.near+1)&&
          did.some(a=>['go','station','approach','walk','sidestep'].includes(a.op))
      }
      why=route?['did not reach '+q.place+' in order']:[other('going to '+q.place)||'did not reach '+q.place,known(far)?'Nearest: '+far.toFixed(1)+' m':'']
    }else if(q.kind==='sit'){
      ok=posture?after(a=>a.op==='sitdown'&&(!q.on||q.on==='ground')||a.op==='sit'&&(!q.on||q.on===(a.target&&a.target!=='bench'?'computer':'bench')))
        :q.on?(saw.sat||[]).includes(q.on):!!saw.sat?.length
      why=[other('sitting '+(q.on?seatWords(q.on):'down'))||'did not sit '+(q.on?seatWords(q.on):'down')]
    }
    else if(q.kind==='sleep'){ok=!!saw.slept;why=['did not fall asleep']}
    else if(q.kind==='wake'){ok=!s.people[n]?.asleep;why=['did not wake up']}
    else if(q.kind==='stand'){ok=posture?after(a=>['stand','getup'].includes(a.op)):!!saw.up;why=['did not stand up']}
    else if(q.kind==='eat'){
      const bite=did.find(a=>a.op==='eat'&&(!q.what.length||q.what.includes(a.food)))
      ok=!!bite;why=['did not eat'+(q.what.length?' the '+q.what.join(' or '):'')]
      if(bite&&parts.length===1&&!rest)receipt=deeds({did:[bite]})
    }
    else if(q.kind==='draw'){
      const draws=did.filter(a=>a.op==='draw'),attempts=(saw.did||[]).filter(a=>a.op==='draw'),marks=draws.map(surfaceOf)
      if(q.vague&&draws.length){open=true;continue}
      ok=q.on?marks.includes(q.on):!!marks.length
      if(!ok&&attempts.some(a=>a.ink&&(!q.on||surfaceOf(a)===q.on))){open=true;continue}
      why=[marks.length?'drew on the '+marks.at(-1)+' instead of the '+q.on:other('drawing'+(q.on?' on the '+q.on:''))||'did not draw anything'+(q.on?' on the '+q.on:'')]
    }else if(q.kind==='follow'){ok=did.some(a=>a.op==='follow'&&(same(a.to,q.who)||same(a.target,q.who)));const who=q.who==='You'?'the host':q.who;why=[other('following '+who)||'did not follow '+who]}
    else if(q.kind==='use'){
      ok=did.some(a=>[a.to,a.target].some(t=>t&&(t.toLowerCase().includes(q.what)||q.what.includes(t.toLowerCase()))))
      // Something was done, and the log does not tell with what. Then nobody can say.
      if(!ok&&did.length){open=true;continue}
      why=['did not use '+q.what]
    }
    if(!ok)misses.push(why)
  }
  // A filtered plan cannot claim success for silence. Use the same single
  // correction and final failure as other missed host requests.
  const task=row.skippedWord&&s.minds[n]?.doing
  if(task?.kind==='task'&&!task.under&&task.row===row.id){
    const wanted=orderedWord(n,said)
    if(wanted){
      if(receivedWord(s,n,row,task,wanted)){open=false;receipt='said: “'+task.voicedLast+'”'}
      else misses.push(['did not say the requested word'])
    }
  }
  const first=misses[0],end=t=>t?' '+t+'.':''
  return {parts,miss:!!first,sure:!first&&!open,receipt,
    why:first?n+' '+first[0]+'.'+end(first[1]):'',
    fact:first?'The host’s order is not done yet: “'+said.slice(0,300)+'” What happened: you '+misses.map(q=>q[0]).join(', you ')+'.'+end(first[2]||first[1]):''}
}

// Stop before another plan or a duplicate queued step. Explicitly open sessions,
// other targets and mixed requests remain the resident's responsibility.
export function countedOrder(row,a){
  const goal=row?.parts?.[0]
  if(goal?.kind!=='circle'||row.parts.length!==1||!row.must||row.from!=='You'||row.goal||row.fin===false||row.status!=='active'||a.kind!=='task'||a.under||a.row!==row.id)return
  return {...goal,left:goal.times-(row.saw?.orbit===goal.orbit?row.saw.laps:0)}
}
// halt() discards the running movement without a result. Preserve only whole
// turns of this order's own unfinished circle before that happens.
export function interruptedLaps(s,n){
  const m=s.minds[n],a=m.doing,q=s.people[n].action
  if(m.aside||a?.sent===undefined||q?.op!=='circle'||!q.on||!known(q.sum))return
  const chosen=a.job?.ops?.at(-1),row=m.tasks.find(r=>r.id===a.row),goal=countedOrder(row,a)
  if(!goal||chosen?.op!=='circle'||chosen.to!==q.to||!!chosen.run!==goal.run||q.orbit!==goal.orbit||!!q.run!==goal.run)return
  const laps=Math.floor(q.sum/(2*Math.PI))
  if(laps<1||!(laps<q.times)||laps>goal.left)return
  witness(s,n,row)
  if(row.saw.orbit!==q.orbit){row.saw.orbit=q.orbit;row.saw.laps=0}
  row.saw.laps+=laps
}
// Only limit an already chosen matching movement. Never add or redirect one.
export function limitLaps(s,n,goal,steps){
  const matches=q=>q.op==='circle'&&orbitKey(whereIs(s,n,q.to))===goal.orbit
  if(steps.some(q=>matches(q)&&!!q.run!==goal.run))return null
  return steps.map(q=>matches(q)&&q.times>goal.left?{...q,times:goal.left}:q)
}

const addressed=(n,text)=>String(text||'').trim().replace(new RegExp('^(?:'+escaped(n)+'\\b[\\s,:]+)?(?:please\\s+)?','i'),'').replace(/[.!\s]+$/,'').toLowerCase()
// The host UI normally handles Stop before hear(). A direct host input may also
// arrive through hear(). A model's kind, a quoted word or a viewer is no authority.
export const hostStop=(n,text)=>/^(?:stop|halt|freeze|pause|ndalo?|ndaluni|mjaft|(?:quit|stop) (?:walking|running|moving|watching))(?: (?:please|now|right now|everything))?$/.test(addressed(n,text))

// His own words take the order before back: “no, …”, “… instead”, “forget that”, “not that”, “rather …”,
// “never mind”, “stop. …”. A sentence that also asks to go on, or to do something first, takes nothing back.
const goesOn=/\b(?:keep|continue|carry on|go on|don't stop|do not stop|also|as well|too|first|after that|afterwards?|later|when you(?:'re| are) (?:done|finished|ready))\b/
const cutOff='(?=\\s*(?:[,.!;:]|$|\\b(?:and|now|please)\\b))'
const takesBack=[/^(?:no,? )*no\s*[,.!;:]/,/\binstead\b(?! of\b)|\binstead of (?:that|this|it)\b/,
  new RegExp('(?:^|[,.!;:] *)forget (?:about )?(?:that|this|it|the [a-z ]{1,30}?)'+cutOff),new RegExp('(?:^|[,.!;:] *)not (?:that|this)(?: one)?'+cutOff),
  /(?:^|[,.!;:] *)(?:or |but )?rather\b|\bi(?:'d| would) rather\b(?! not\b)|\brather[.! ]*$/,/^never ?mind\b/,
  /^(?:stop|halt|ndalo?|ndaluni|mjaft)\s*[,.!;:]|^(?:stop|quit) [a-z]+ing\b/,
  /^actually\b/,/^(?:cancel|scratch) (?:that|this|it)\b/,/^(?:i )?changed my mind\b/,/^no more [a-z]+\s*[,.!;:]/]
export function replacesOrder(s,n,words){
  const names=residents(s).map(k=>escaped(k.toLowerCase())).join('|')
  const text=String(words||'').replace(/[’]/g,"'").replace(/["“][^"”]*["”]/g,' ').toLowerCase().replace(/\s+/g,' ').trim()
    .replace(new RegExp('^(?:(?:hey|hi|hello|ok|okay|oh|please|'+names+')\\b[\\s,:.!]*)+'),'')
  return !goesOn.test(text)&&takesBack.some(q=>q.test(text))
}

// Two plain orders about where the body ends up cannot both be kept: after “go to the garden”, “come here”
// is the last word. Without this he came, and then walked off to the garden again. An order that holds
// more than one place, or any other work, stays open as before.
// A bare “sit down” names no place: after “come here” it means come and sit, so it closes nothing.
const ends={come:()=>'place',go:()=>'place',sit:q=>q.on?'place':'seat',stand:()=>'up'}
export function contradictsOrder(s,n,older,newer){
  if(goesOn.test(String(newer||'').toLowerCase().replace(/[’]/g,"'")))return false
  const only=words=>{const {parts,rest}=orderParts(s,n,words);return !rest&&parts.length===1?ends[parts[0].kind]?.(parts[0])||'':''}
  const before=only(older),now=only(newer)
  return now==='place'&&!!before||now==='up'&&(before==='seat'||before==='place'&&/\bsit\b|\bseat\b/i.test(String(older)))
}

// “Do whatever you want” is permission, not an order. Only the release and small talk around it may be in
// the sentence: one word of a real task (“draw whatever you want”) and it stays the order it was.
const wants='(?:want|like|wish|please|prefer|love|feel like|choose)(?: to| to do| doing)?'
const freeWords=[
  `(?:(?:(?:both|all|two) of )?you (?:all |both |two )?(?:can|may|could|should) )?(?:now |just |simply )?do (?:(?:just |exactly )?(?:whatever|what ?ever|what|anything|everything|as))(?: that)? (?:you|u|ya)(?: guys| both| all| two)? (?:ever )?${wants}`,
  `(?:whatever|as) (?:you|u) ${wants}`,
  `(?:(?:both|all|two) of )?(?:you are|you're|youre|your) (?:both |all |now |completely |totally )*free(?: now| to go)?(?: to(?= #))?`,
  `(?:it is |it's |its |that is |that's |thats |all |totally |completely )*up to (?:you|u)(?: both| all| two| guys)?`,
  `(?:you|u)(?: both| all| two| guys)? (?:can |may |should )?(?:choose|decide)(?: for (?:yourself|yourselves)| (?:yourself|yourselves)| what (?:to do|you do|you want to do))?`,
  `(?:it is |it's |its |that is |that's )?your (?:own )?(?:choice|decision)`,
  // Albanian, without its accents.
  `(?:tani )?(?:bej|bej|beni|bo|bani) (?:cfare|cka|qka|si|qfare) (?:te |t')?(?:duash|dush|doni|deshironi|deshirosh)`,
  `si te (?:duash|doni|deshironi)`,`(?:ti )?je (?:i|e) lire`,`(?:ju )?jeni te lire`,`(?:ti )?(?:vendos|zgjidh)(?: ti| vete)?|(?:ju )?(?:vendosni|zgjidhni)(?: ju| vete)?`]
const smallTalk=[
  `until (?:i|we)(?:'m| am| are|'re)? (?:come |get )?back`,
  `(?:i|we)(?:'m| am|'ll| will| have to| must| need to|'ve got to|'re| are)?(?: now)? (?:go|going|leave|leaving|off|head out|heading out)(?: (?:now|out|away|home|to (?:work|bed|sleep)))*`,
  `(?:i|we)(?:'ll| will| am|'m| are|'re)? (?:be |come )?(?:back|away|busy)(?: (?:soon|later|now|tomorrow|tonight))*`,
  `see (?:you|u|ya)(?: (?:soon|later|tomorrow|tonight|then))*`,
  `have (?:fun|a (?:good|nice) (?:day|time|night|evening))|enjoy(?: (?:yourself|yourselves|it))?`,
  `good (?:job|work|night|morning|evening)|well done|thank you|thanks|bye(?: bye)?|goodbye`,
  `(?:stop|forget|leave) (?:it|that|this|everything|all)|never ?mind|no more orders`,
  `for (?:now|today|a while)|from now on|right now|the rest of the day`,
  `(?:both|all|two) of you|you (?:two|both|all|guys)|everyone|everybody|guys`,
  `mirupafshim|faleminderit|tani|une po shkoj|po shkoj|shkoj`,
  `hey|hi|hello|ok|okay|oh|yes|no|now|then|so|and|but|just|please|again|today|dear|all right|alright|well`]
// Short answers to a question of theirs decide that question. They end no order.
const shortAnswer=new RegExp('^(?:'+freeWords.slice(3,6).concat(freeWords[1],freeWords.slice(7,8),freeWords.at(-1)).join('|')+')$')
export function releases(s,n,words){
  let text=String(words||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘`]/g,"'").toLowerCase().replace(/\s+/g,' ').trim()
  if(!text||/[?"“”]/.test(text))return false
  for(const k of residents(s))text=text.replace(new RegExp('(?<![\\p{L}\\p{N}])'+escaped(k.toLowerCase())+'(?![\\p{L}\\p{N}])','gu'),' ')
  text=text.replace(/[^\p{L}\p{N}' ]+/gu,' , ').replace(/\s+/g,' ')
  const cut=list=>{for(const q of list)text=text.replace(new RegExp('(?<![\\p{L}\\p{N}\'])(?:'+q+')(?![\\p{L}\\p{N}\'])','gu'),' # ').replace(/\s+/g,' ')}
  const bare=text.replace(/(?<![\p{L}'])(?:ok|okay|yes|please|and|well|so|oh)(?![\p{L}'])|,/gu,' ').replace(/\s+/g,' ').trim()
  const last=s.minds[n]?.lastWords
  if(shortAnswer.test(bare)&&/\?\s*$/.test(last?.text||'')&&last.at<=s.time&&s.time-last.at<60*Math.max(1,worldSpeed(s)))return false
  cut(freeWords)
  if(!text.includes('#'))return false
  cut(smallTalk)
  return !/[\p{L}\p{N}]/u.test(text)
}

// Only a single, unqualified host command can supersede an earlier nap.
// In particular a model's task title is never a substitute for the host's words.
export function sleepIntent(n,row){
  if(!row?.must||row.from!=='You'||row.goal||row.check||row.fin===false)return
  const text=addressed(n,row.instruction||row.text).replace(/\s+/g,' ').replace(tail,'')
  if(/^wake(?: up)?$/.test(text))return 'wake'
  if(/^(?:lie down (?:and |to ))?(?:go to sleep|go sleep|go to bed|fall asleep|sleep|nap|(?:take|have) a (?:short |little )?nap)(?: for (?:a|one|\d+) (?:minutes?|hours?))?$/.test(text))return 'sleep'
}

// Looking alone cannot answer a question or a request to tell something. “Can you look at Nia?”
// is an order in polite form. Anything else is done when its finished look has succeeded.
const wantsWords=/[?]|\b(?:tell|say|describe|report|explain|answer|reply|count|read|what|who|whose|which|where|when|why|how|whether|if)\b|(?<!\p{L})(?:trego\p{L}*|thuaj\p{L}*|përshkruaj\p{L}*|përgjigju|numëro|lexo|çfarë|çka|kush|cili|cila|ku|pse|si)(?!\p{L})/iu
export const asksWords=(n,text)=>wantsWords.test(addressed(n,text).replace(/^(?:can|could|will|would) you (?:please )?((?:look|glance|examine|wait|watch)\b[^?]*)\?+$/,'$1'))
// An order that one body cannot carry out as it was said. Only two things at the same time count:
// “sit down, then stand” is a sequence. 'posture' is sitting and standing, 'place' is going without moving.
const stayUp='(?:stay|staying|remain|remaining|keep|keeping) standing\\b',sitDown='(?:sit|sitting)(?: down)?\\b'
const postureClash=[new RegExp('\\b'+sitDown+'[^.!?;]*\\b(?:and|but|while)\\s+(?:also\\s+)?'+stayUp),
  new RegExp('\\b'+stayUp+'[^.!?;]*\\bwhile (?:you(?: are|\'re)? )?'+sitDown)]
// “Jump without moving” and “run without moving” can be done on the spot, so only a named way somewhere counts.
const placeClash=/^(?:come|go|(?:walk|run|jump) (?:to|over|into|across|up to)\b)[^.!?;,]*\bwithout moving(?: at all)?$/
export function orderConflict(n,words){
  const text=addressed(n,String(words||'').replace(/[’]/g,"'").replace(/["“][^"”]*["”]/g,' '))
  // A doubt or a “not” up to the clash takes it away; one in a later sentence (“…, do not move”) does not.
  const doubt=/\b(?:not|don't|never|or|if|when|until|unless|instead)\b/,hit=postureClash.map(q=>q.exec(text)).find(Boolean)
  if(hit)return doubt.test(text.slice(0,hit.index+hit[0].length))?'':'posture'
  return !doubt.test(text)&&placeClash.test(text)?'place':''
}
const conflictFacts={posture:'One body cannot sit and stay standing at the same time.',place:'A body cannot get to another place without moving.'}
export const conflictFact=(n,words)=>conflictFacts[orderConflict(n,words)]||''
// Only a plain question or a clause that itself orders speech makes spoken words part of the work.
// “until I say so”, “when you are done” and “Can you jump?” ask for deeds.
const speechClause=/^(?:(?:please|also|now|just|then) )*(?:(?:can|could|will|would) you (?:please )?)?(?:tell|say|describe|report|explain|answer|reply|count|trego\p{L}*|thuaj\p{L}*|përshkruaj\p{L}*|përgjigju|numëro)(?!\p{L}| nothing)/u
const questionStart=/^(?:(?:what|who|whose|which|why|how)(?!\p{L}| about)|(?:where|when)(?:'s| (?:is|are|was|were|do|does|did|can|could|will|would)\b)|(?:çfarë|çka|kush|cili|cila|ku|pse|si)(?!\p{L}))/u
const politeOrder=/^(?:(?:can|could|will|would) you (?!see|hear|feel|remember|think|know|understand|like|want\b)|(?:why don't you|why not|how about|let's|shall we)\b)/
export function orderNeedsWords(s,n,text){
  if(orderConflict(n,text))return true
  if(!asksWords(n,text))return false
  const said=addressed(n,text).replace(/’/g,"'").replace(/["“][^"”]*["”]/g,' ').replace(/[, ]+(?:ok|okay|alright|right|please)\s*\?+/g,' ')
  if(said.split(/[,;:.!?\n]+|(?<!\p{L})(?:and|then|dhe|pastaj)(?!\p{L})/u).some(q=>speechClause.test(q.trim())))return true
  if(!said.split(/[.!;\n]+/).some(q=>!politeOrder.test(q.trim())&&(q.includes('?')||questionStart.test(q.trim()))))return false
  const {parts,rest}=orderParts(s,n,text)
  return rest||!parts.length
}

// Only direct object requests qualify. A subject to draw, a name to say, a
// pronoun, or a qualified description is not an exact room-object name. “Take a bow”
// and “give me a hug” name no object, and what the residents have or make under
// another word is never called missing.
const otherWords=/^(?:it|this|that|them|some|something|anything|everything|nothing|one|another|ready|up|out|home|here|there|outside|inside|off|in|through|away|dressed|comfortable|care|turns|charge|part|speed|pace|water|food|drink|snack|fruit|juice|meal|breakfast|lunch|dinner|cake|cookies?|pie|pizza|soup|salad|bread|sandwich|tea|coffee|phones?|tablet|marker|pencil|crayon|brush|paintbrush|rubber|can|box|computer|laptop|screen|camera|picture|photo|drawing|painting|sketch|note|letter|paper|story|song|gadget|machine|toy|flowers?|plants?|seeds?|trees?|leaf|leaves|grass|wood|stone|rock|brick|blocks?|thing|things|red|blue|green|yellow|orange|pink|purple|white|black|brown|grey|gray|other|left|right|first|last|big|small)$/
// A colour or a size before the thing and a plain place after it change nothing about whether it exists:
// “the red umbrella from the table” is still an umbrella that nobody has.
const looks='(?:(?:red|blue|green|yellow|orange|pink|purple|white|black|brown|grey|gray|big|large|small|little) )*'
const fetched=new RegExp('^(?:please )?(?:(?:go (?:and )?)?(?:bring|fetch|pick up|grab)(?: me)?|go (?:and )?get(?: me)?|get me) (?:the |an? )?'+looks+'(\\p{L}[\\p{L}-]*)(?: (?:to|for) me)?$','u')
const lyingAt=/ (?:from|on|off) (?:the )?(?:table|floor|ground|rug|bench|piano|desk)$/
export function missingOrderThing(s,n,words){
  const text=addressed(n,words).replace(/\s+/g,' ').replace(/^(?:can|could|will|would) you (?:please )?/,'').replace(/\?+$/,'').replace(tail,'')
  if(/\b(?:not|don't|never|if|when|until|unless|without|or|instead of)\b/.test(text))return ''
  for(const clause of text.split(/\s*(?:[,;.!]|\b(?:and then|and|then)\b)\s*/)){
    const thing=fetched.exec(clause.replace(tail,'').replace(lyingAt,''))?.[1]
    if(!thing||otherWords.test(thing))continue
    const forms=[thing,...(thing.endsWith('s')?[thing.slice(0,-1)]:[])]
    const stored=Object.values(s.grid?.stores||{}).flatMap(q=>q?.things||[])
    if(forms.some(name=>whereIs(s,n,name)||Object.keys(s.items||{}).some(id=>same(label(s,id),name))||
      stored.some(q=>String(q?.name||'').toLowerCase().includes(name))))continue
    return {name:thing,fact:'No object named “'+thing+'” exists in the room.'}
  }
  return ''
}

const requestedWord=text=>/^say\s+(?:the\s+word\s+)?["'“]?([\p{L}\p{N}-]+)["'”]?(?:\s+aloud)?$/u.exec(text)?.[1]
export const orderedWord=(n,text)=>requestedWord(addressed(n,text))
const spokenWord=text=>typeof text==='string'&&text.replace(/[.!?\s]+$/,'').toLowerCase()
const receivedWord=(s,n,row,a,word)=>!!word&&a.voiced&&spokenWord(a.voicedLast)===word&&
  s.chat.some(q=>q.from===n&&q.channel===(row.secret?n:'Room')&&q.at>=row.at-1&&q.text===a.voicedLast)

// orderParts can recognize the physical part of a longer instruction.
// Only a complete plain command rules out an additional speech request.
const singleMeal=/^eat (?:an? |the |one )?(?:apple|orange)(?: now| please)?$/
const destination=/^(?:go|walk|run) to (?:the )?([\p{L}\p{N}-]+(?: [\p{L}\p{N}-]+)?)$/u
function plainPhysical(s,n,text){
  if(singleMeal.test(text))return true
  const picture=/^(?:draw|sketch) (?:a|an|one|the) (?:(?:small|simple|little|big|large) )?[\p{L}\p{N}-]+(?: on (?:the )?(.+))?$/u.exec(text)
  if(picture)return !picture[1]||Object.hasOwn(surfaces,picture[1])
  const trip=destination.exec(text)
  return trip?!!whereIs(s,n,trip[1]):!!countedCircle(s,n,text)
}

function overlapping(m,row,test){
  const matches=q=>q.must&&!!q.secret===!!row.secret&&test(q.instruction||q.wish||q.text)
  return m.tasks.some(q=>q!==row&&q.from==='You'&&!q.goal&&
    (['active','paused','waiting'].includes(q.status)||q.status==='done'&&q.ended>=row.at)&&matches(q))||
    m.orders.some(q=>!q.viewer&&matches(q))
}

// Only a plain one-stop visit or counted circuit can conflict. A matching
// endpoint chosen by the resident is independent of an unrelated drawing.
// Later claims about the skipped activity cannot be relied on.
export function remainingTrip(s,n,row,a){
  const job=a.jobs[0],drawing=job.do==='start'&&job.activity==='draw'
  if(job.timing||!drawing&&!(job.do==='go'&&a.fin&&a.jobs.length===1))return
  if(!row?.must||row.from!=='You'||row.status!=='active'||row.goal||row.check||row.fin===false||
     a.kind!=='task'||a.under||a.row!==row.id||row.parts?.length!==1)return
  const goal=row.parts[0],place=ref=>orbitKey(whereIs(s,n,ref))
  if(goal.kind!=='circle'&&!(goal.kind==='go'&&destination.test(addressed(n,row.instruction||row.text))))return
  const target=goal.orbit||place(goal.place)
  if(!target)return
  const other=test=>overlapping(s.minds[n],row,text=>test(addressed(n,text)))
  if(drawing){
    if(!other(text=>/^(?:draw|sketch) /.test(text)))return
    return a.jobs.filter(q=>q?.do==='go'&&place(q.to)===target||
      goal.kind==='circle'&&q?.do==='circle'&&place(q.around)===target)
  }
  // Never veto an intermediate waypoint or the approach to a circuit.
  const to=place(job.to)
  if(to&&to!==target&&other(text=>place(destination.exec(text)?.[1])===to))return []
}

// Check a single word in a hearing reply, an aside or an imminent say step.
// Another request never supplies a receipt or cancels a physical step.
export function otherOrderWord(s,n,row,a,words){
  if(!row?.must||row.goal||row.fin===false)return false
  if(a){
    if(row.from!=='You'||row.status!=='active'||a.kind!=='task'||a.under||a.row!==row.id)return false
  }else if(row.viewer||!s.minds[n].orders.includes(row))return false
  const word=spokenWord(words)
  if(!word||!/^[\p{L}\p{N}-]+$/u.test(word))return false
  const text=addressed(n,row.instruction||row.wish||row.text),wanted=requestedWord(text)
  if(wanted){
    if(a&&receivedWord(s,n,row,a,wanted))return true
    if(word===wanted)return false
  }else if(!plainPhysical(s,n,text)||text.split(/[^\p{L}\p{N}-]+/u).includes(word))return false
  // Private requests are scoped to the addressee. A later word can already
  // be done when this older plan resumes. Old history has no veto.
  return (row.secret?[n]:residents(s)).some(who=>
    overlapping(s.minds[who],row,text=>orderedWord(who,text)===word))
}

// Match a single delivered result only at an activity boundary. A stroke, an old
// creation or a promise to do something is not a completed activity.
export function deliveredOrder(s,n,row,a){
  if(!row?.must||row.from!=='You'||row.goal||row.fin===false||row.status!=='active')return false
  const text=addressed(n,row.instruction||row.text)
  if(a.kind==='task'){
    if(a.row!==row.id||a.under||a.jobs?.length||a.job)return false
    // Use the host's original instruction. One matching bite
    // or trip is enough only for an unqualified, single request. Merely
    // passing near a place is not proof of an intentional arrival.
    if(sleepIntent(n,row)==='wake')return !s.people[n]?.asleep
    if(!row.check&&/^come (?:here(?: to me)?|to me)(?: now| please)?$/.test(text.replace(/\s+/g,' '))){
      // A host can move. A past minimum distance alone cannot settle this visit.
      const last=row.saw?.did?.at(-1),host=s.people.You
      if(!last?.ok||last.op!=='go'||!['walk','run'].includes(last.how)||last.to!=='You'||!host||host.away)return false
      const result=judge(s,n,row)
      return result.sure&&result.parts.length===1&&result.parts[0].kind==='come'&&flat(s.people[n],host)<=2
    }
    if(singleMeal.test(text)){
      const result=judge(s,n,row)
      return result.sure&&result.parts.length===1&&result.parts[0].kind==='eat'
    }
    const trip=/^(walk|go|run) to (.+)$/.exec(text.replace(/\s+/g,' '))
    if(trip){
      const result=judge(s,n,row),goal=result.parts[0]
      // The parts parser may skip a name as a form of address. The whole
      // destination must match before closing a trip without another decision.
      const destination=trip[2].replace(tail,'').replace(new RegExp('[, ]+'+escaped(n)+'$','i'),'')
      return result.sure&&result.parts.length===1&&goal.kind==='go'&&plain(destination)===goal.place&&
        row.saw?.did?.some(q=>q.ok&&q.op==='go'&&(q.how==='run'||trip[1]!=='run'&&q.how==='walk')&&same(q.to,goal.place))
    }
    return receivedWord(s,n,row,a,requestedWord(text))
  }
  const task=a.under
  if(task?.kind!=='task'||task.under||task.jobs?.length||task.row!==row.id)return false
  if(a.kind==='draw'){
    // After a missing part was reported the original activity needs the
    // corrected inventory, even when all missing strokes are now present.
    if(!a.finished||!a.ops?.length||a.half||a.leftOutTold||a.leftOut?.length||!/^(?:draw|sketch) (?:a|an|one|something|anything|it)\b/.test(text))return false
    if(/\b(?:twice|thrice|times|copies|more|several|each|another|also|repeat|every|\d+\s*x)\b/.test(text))return false
    const result=judge(s,n,row)
    return result.sure&&result.parts.length===1&&result.parts[0].kind==='draw'
  }
  if(a.kind==='computer'&&a.fabricated){
    const request=/^(?:make|build|create|fabricate|assemble) (?:me )?(?:(?:a|an|one|the) )?(?:(?:small|simple|little) )?(?:machine (?:called|named) )?["“]?([\p{L}\p{N}-]+)["”]?(?: (?:in|at) the workshop)?$/u.exec(text)
    const made=request&&s.things.find(t=>t.id===a.readControl&&t.by===n&&Array.isArray(t.parts)&&t.parts.length&&t.done===t.parts.length)
    if(!made)return false
    return request[1]==='lamp'?made.parts.some(p=>p.kind==='lamp'):same(made.name,request[1])
  }
  return false
}
