// The server renderer owns recall and message routing even with no open viewers.
// Characters never parse requests into moves. A fresh model decision is required.
import {createMap} from './spatial.js';
import {roleMemory} from './roleMemory.js';
import {createExperience,motorLabel,sample,changed} from './experience.js';
import {createAttention,experience,loads,continuing as sameAction} from './attention.js';
export const hearingRange = 8;
export const distance = (a,b) => Math.hypot(b.pos.x-a.pos.x, b.pos.z-a.pos.z);
const copy = value => structuredClone(value);
const words = text => new Set(text.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []);
const slim = (_key, v) => typeof v === 'number' ? Math.round(v*100)/100 : v;

function bearing(a,b) {
  const angle = Math.atan2(b.pos.x-a.pos.x,b.pos.z-a.pos.z)-a.angle;
  const direction = ['ahead','front left','left','back left','behind','back right','right','front right'];
  return direction[(Math.round(angle*4/Math.PI)+8)%8] + ', about ' + distance(a,b).toFixed(1) + ' m';
}

// Keep every utterance, a bounded sensor journal, and the most relevant older
// entries. An old recollection is always stamped with its age and author.
const tokenCache=new WeakMap();
const filler=new Set('the and for this that please what your you are have with can was could our tell may would now just about'.split(' '));
// Recover a spoken exchange when a conversation returns to a subject. An
// answer is attributed to the utterance it actually addressed, even if other
// voices intervened. Never infer an answer from adjacent log entries.
function earlierExchange(history,now,name,incoming,thread){
  const cues=words(incoming.text);
  for(const w of filler)cues.delete(w);
  for(const w of words(thread.slice(-2).join(' ')))cues.delete(w);
  if(!cues.size)return;
  let best,score=0,seen=0;
  for(let i=history.length-1;i>=0&&seen<24;i--){
    const e=history[i];
    if(now-e.at>600)break;
    if(e.kind!=='chat'||e.secret!==incoming.secret||e.from!==name||e.answerTo?.from!==incoming.from)continue;
    seen++;
    const topics=words(e.answerTo.text+' '+e.text);
    let weight=0;
    for(const w of cues)if(topics.has(w))weight+=Math.min(10,w.length);
    if(weight>score){
      score=weight;
      best={heard:e.answerTo.text,said:e.text.slice(0,180)};
    }
  }
  return best;
}
function recall(history, now, secret, query, queued, free) {
  // Keep direct speech available even during long bursts of body feedback.
  const tokens=Array.from(words(query)).filter(t=>!filler.has(t));
  const chat=[],feedback=[],hits=[];
  for(let i=history.length-1;i>=0;i--){
    const e=history[i];
    if(e.overheard||(e.secret&&!secret)||e.kind==='error')continue;
    if(free && now-e.at>20)break;
    if(e.kind!=='chat'){
      if(feedback.length<3 && e.kind!=='intent' && e.kind!=='sight' && !feedback.some(f=>f.text===e.text))feedback.push(e);
      continue;
    }
    if(queued?.get(e.at)?.has(e.text))continue;
    if(free && e.idle)continue;
    // Keep the complete history for inspection. Model echoes are poor recall cues.
    if(e.from!=='Player'&&(now-e.at>26||/[{}\[\]]|^(Leo|Nia|Player|You)\s*:/i.test(e.text)))continue;
    if(e.from==='Player'&&now-e.at>75&&!tokens.length)continue;
    if(chat.length<4)chat.push(e);
    if(!tokens.length)continue;
    let terms=tokenCache.get(e);
    if(!terms){terms=words(e.text);tokenCache.set(e,terms);}
    let score=0;
    for(const t of tokens)if(terms.has(t))score+=Math.min(10,t.length);
    if(!score)continue;
    if(e.from==='Player')score+=2;
    if(hits.length===3&&score<=hits[2].score)continue;
    hits.push({score,e});hits.sort((a,b)=>b.score-a.score);
    if(hits.length>3)hits.pop();
  }
  const selected=[...new Set([...chat,...hits.map(h=>h.e),...feedback])].reverse().sort((a,b)=>a.at-b.at);
  return selected.map(e=>Math.max(0,Math.round(now-e.at))+'s ago '+(e.from || e.kind)+': '+e.text.slice(0,210));
}

export function createMind(a, other, world) {
  const roles=roleMemory(a.name);
  let history=[], inbox=[], next=0, pending=null, failures=0, quietUntil=0;
  let stoppedUntil=0;
  let goal='', action=null, context={}, caption='', capturedAt=null, receivedAt=null;
  let status='Ready', latency=0, secret=false, transient=0, expired=0, paused=false;
  const now = () => world.clock();
  const memoryBook=createExperience(a.name,now);
  const attention=createAttention(now);
  let glimpses=[[],[]];
  const map=createMap(a,now,attention.signal);
  const lane=()=>inbox[0]?.secret??secret;
  function survey(visible,clear){
    if(paused)return;
    map.survey(visible,clear,lane(),world.handling?.(a));
    for(const side of ['left','right']){
      const id=a.sensation?.[side]?.holding;
      if(id)map.touch(side,id,a.arms?.[side]?.hand.matrixWorld.elements.slice(12,15),lane());
    }
  }
  function roomReset(){
    stoppedUntil=0;
    roles.restore();
    memoryBook.resetRoom();
    interruptedLane=null;
    map.clearRoom();visuals=[];context={};caption='';capturedAt=null;
    attention.reset();glimpses=[[],[]];reflexes=[];a.lastEye=null;a.caption='';
  }
  let stale=0,reflexes=[],gripRevision=0,priorGrip;
  function reflex(kind,item){
    if(paused)return;
    const last=reflexes.at(-1);
    if(last?.kind===kind&&now()-last.at<1)return;
    reflexes.push({at:now(),kind,item});
    if(reflexes.length>6)reflexes.shift();
  }
  function observe(s){
    const grip=loads(s);
    if(priorGrip!==undefined&&priorGrip!==grip)gripRevision++;
    priorGrip=grip;
    if(!paused)attention.observe(s,lane(),a.study?.active||a.reaching||world.handling?.(a));
  }

  function record(kind,text,from='',hidden=secret) {
    if(!text) return;
    const e = {at:now(),kind,text:String(text),secret:!!hidden,from};
    history.push(e);
    if(kind!=='chat' && ++transient>450) {
      let remove=100;
      history=history.filter(h=>h.kind==='chat'||remove--<=0);
      transient-=100;
    }
    return e;
  }

  // Keep outcomes separate from the rolling sensor log. A later request can
  // retrieve a previous miss even after hundreds of unrelated touches.
  let lessons=[],attempt=null,visuals=[];
  // Goals and verified repairs belong to one resident and one privacy lane.
  let objectives=[null,null],repairs=[[],[]],generation=0,interruptedLane=null;
  const assignedLane=()=>objectives.findIndex(o=>o&&!o.closed);
  function pendingCommand(){
    return assignedLane()>=0||inbox.some(m=>m.human&&!m.invitation)||
      attempt?.source==='player'&&!!a.task;
  }
  function closeRequest(o,hidden,verified,reason){
    if(!o||o.closed)return;
    Object.assign(o,{closed:true,verified,reason,ended:now()});
    memoryBook.touch();
    if(reason==='cancelled'||reason==='replaced')return;
    const report=verified?o.events.at(-1)?.text:'I couldn’t finish. '+reason;
    if(!report)return;
    record('chat',report,a.name,hidden);
    world.emit?.(a,report,hidden,false,false);
  }
  function track(item){
    const lane=+item.secret,o=objectives[lane];
    if(!o||o.closed||o.id!==item.id)return;
    const e={type:item.type,target:item.target,item:item.item,posture:item.posture,side:item.side,direction:item.direction,
      ok:item.ok,code:item.code,text:item.text};
    o.events.push(e);
    if(o.events.length>24)o.events.shift();
    const {visit,item:object,recipient,steps}=o.slots;
    const hit=(kind,t)=>o.events.findIndex(v=>v.ok===true&&v.type===kind&&v.target===t);
    const visited=hit('approach',visit),picked=hit('pickup',object);
    const passed=o.events.findIndex(v=>v.ok===true&&v.type==='offer'&&v.target===recipient&&
      (!object||v.item===object));
    const expected=steps?.[o.step||0];
    const matched=e.ok===true&&expected&&Object.entries(expected).every(([k,v])=>
      k==='metres'?Math.abs(item.metres-v)<.035:e[k]===v);
    if(matched)o.step=(o.step||0)+1;
    const success=steps?.length?o.step===steps.length:
      (!visit||visited>=0)&&(!object||picked>=0||passed>=0)&&(!recipient||passed>=0)&&
      (!visit||picked<0||picked>visited)&&(!visit||!recipient||passed>visited)&&
      Boolean(visit||recipient||object);
    const progress=matched||e.ok===true&&(
      (e.type==='pickup'&&e.target===object&&picked===o.events.length-1)||
      (e.type==='approach'&&[visit,object,recipient,o.slots.station].includes(e.target)&&
        hit('approach',e.target)===o.events.length-1));
    if(progress){o.stalls=0;o.progressAt=now();}
    else o.stalls=(o.stalls||0)+1;
    if(e.ok===false)o.obstacle=e.text;
    // The display can face away. Allow a bounded sequence of sidesteps and
    // turns while the resident is actually gaining new viewpoints.
    const surveying=expected?.type==='press_button'&&o.events.some(v=>v.type==='walk'&&v.ok===true);
    const ended=e.code==='declined'||e.code==='withdrawn';
    if(success||ended||o.stalls>=(surveying?18:7)){
      closeRequest(o,item.secret,!!success,success?'confirmed':ended?e.text:
        o.obstacle||'I tried other approaches but couldn’t verify the requested result.');
      if(o.repair&&success&&o.slots.confidence>=.70){
        repairs[lane].push(o.repair);
        repairs[lane]=repairs[lane].slice(-32);
        record('lesson','Correction verified by physical outcome','',item.secret);
      }
    }
  }
  function rememberDecision(m,request,result,hidden,previousLane){
    const lane=+hidden,old=objectives[lane],d=result.decision;
    if(!d)return;
    const slots=d.slots;
    if(m?.human&&!m.invitation){
      if(slots.kind==='task'){
        const correction=slots.correction&&old&&request.objective?.id===old.id&&!request.superseded;
        const o={id:++generation,request:m.text,slots,events:[],started:now(),closed:false,step:0,stalls:0};
        if(interruptedLane===null){
          if(memoryBook.intention(previousLane))interruptedLane=previousLane;
          else if(memoryBook.intention(hidden))interruptedLane=hidden;
        }
        if(interruptedLane!==null)memoryBook.pause(interruptedLane);
        memoryBook.pause(hidden);
        memoryBook.touch();
        if(correction){
          o.request=old.request;o.latest=m.text;
          o.repair={utterance:old.request,before:old.slots,after:slots};
          o.events=old.events.filter(e=>e.ok&&((e.type==='approach'&&slots.visit===e.target)||
            (e.type==='pickup'&&slots.item===e.target&&request.senses.right?.holding===e.target)));
        }
        // A newer addressed command supersedes an earlier command, including
        // one from a different channel. Never copy its text into this lane.
        for(const [i,prior] of objectives.entries())closeRequest(prior,!!i,false,'replaced');
        objectives[lane]=o;
      }else if(slots.kind==='cancel'||slots.kind==='negative'){
        for(const [i,prior] of objectives.entries())closeRequest(prior,!!i,false,'cancelled');
      }
    }
    request.decision=d;
    const o=objectives[lane];
    if(o&&!o.closed)request.objective=copy(o);
  }
  function sightings(at,hidden,visible){
    const known=new Set(Object.keys(visible)),past=[];
    for(const frame of [...visuals].reverse()){
      if(frame.secret!==hidden||at-frame.at>180)continue;
      for(const [id,v] of Object.entries(frame.seen)){
        if(known.has(id))continue;
        known.add(id);
        past.push({id,secondsAgo:Math.max(0,Math.round(at-frame.at)),eyes:v.eyes,pointThen:v.point});
        if(past.length>=5)return past;
      }
    }
    return past;
  }
  function remember(at,hidden,visible,image,important){
    if(!image?.startsWith('data:image/jpeg;base64,')||image.length>175000)return;
    const seen=Object.fromEntries(Object.entries(visible).filter(([,v])=>v.eyes&&v.point).map(([id,v])=>[id,{point:v.point,eyes:v.eyes}]));
    const last=visuals.at(-1);
    if(last&&!important&&last.secret===hidden&&at-last.at<30&&
       (at-last.at<5||Object.keys(last.seen).join()===Object.keys(seen).join()))return;
    visuals.push({at,secret:hidden,seen,image});
    if(visuals.length>4)visuals.shift();
  }
  function outcome(text,ok,kind,code){
    if(!attempt||(kind&&attempt.type!==kind))return;
    if(ok&&attempt.type==='pickup'){
      const sensed=a.sensation||world.senses(a);
      const held=['left','right'].map(side=>sensed[side]).filter(h=>h?.grip&&h.holding&&!h.shared);
      if(!held.some(h=>h.holding===attempt.target)){
        ok=false;code='grip-mismatch';
        text=held.length?'Holding '+held.map(h=>h.holding).join(' and ')+'. Still missing '+attempt.target+'.':
          'No secure grip on '+attempt.target+'.';
      }
    }
    if(ok&&attempt.type==='walk'&&Number.isFinite(attempt.before?.x)){
      const {x,z,angle}=attempt.before,dx=a.pos.x-x,dz=a.pos.z-z;
      const forward=dx*Math.sin(angle)+dz*Math.cos(angle),right=dz*Math.sin(angle)-dx*Math.cos(angle);
      attempt.metres=Math.hypot(dx,dz);
      if(attempt.metres<.02){ok=false;text='No measurable step.';}
      else attempt.direction=Math.abs(forward)>=Math.abs(right)?(forward>0?'forward':'back'):(right>0?'right':'left');
    }
    const item={...attempt,code,at:now(),text:String(text).slice(0,110),ok};
    if(ok&&item.type==='approach'&&a.pos){
      item.arrival={x:a.pos.x,z:a.pos.z,range:a.sight?.[item.target]?.range};
    }
    memoryBook.record(item);
    delete item.before;
    a.evolution?.outcome(item);
    attempt=null;
    lessons.push(item);
    track(item);
    if(!pending)next=now();
    if(lessons.length>64)lessons.shift();
    record('outcome',item.type+' · '+item.text,'',item.secret);
  }
  function recallAttempts(message,hidden){
    const query=[...words(message)].filter(t=>!filler.has(t));
    if(!query.length)return [];
    return lessons.filter(e=>hidden||!e.secret).map((e,i)=>{
      const terms=words(e.request);
      const overlap=query.reduce((s,t)=>s+(terms.has(t)?1:0),0);
      return {e,score:overlap/Math.sqrt(query.length*Math.max(1,terms.size)),i};
    }).filter(m=>m.score>.23).sort((a,b)=>b.score-a.score||b.i-a.i).slice(0,3).reverse()
        .map(({e})=>JSON.stringify(e.request)+' → '+e.type+' · '+e.text);
  }
  function cancel() {
    pending?.abort();
    pending=null;
    status='Ready';
    next=now();
  }
  function listen(from,text,privateChat=false,react=true,invitation=false,idle=false,offerId,depth=0) {
    if(!text || (!privateChat && (a.profile?.hearingRange===0||distance(a,from)>(a.profile?.hearingRange??hearingRange)))) return false;
    const human=!!from.human;
    const e=record('chat',text,human ? 'Player' : from.name || other.name,privateChat);
    if(!human&&idle)e.idle=true;
    if(human&&!privateChat){
      // A vocative identifies the listener, including for an immediate stop.
      const names=text.trim().match(/^(?:(?:hi|hey|hello|ok|please)[\s,!.]+)?(Leo|Nia)\b(?:[\s,&]+(?:and\s+)?(Leo|Nia)\b)?/i);
      const addressed=names?.slice(1).filter(Boolean).map(n=>n.toLowerCase());
      if(addressed?.includes(other.name.toLowerCase())&&!addressed.includes(a.name.toLowerCase())){
        e.overheard=true;return true;
      }
    }
    // A direct player stop must work even with a stale camera or a stalled model.
    // Never trigger on peers, questions, negation or longer instructions.
    if(human&&!invitation&&/^(?:(?:leo|nia)(?:\s+and\s+(?:leo|nia))?[\s,]+)?(?:please\s+)?(?:stop|halt)(?:\s+(?:now|moving|please))?[.!]*$/i.test(text.trim())){
      cancel();inbox=[];
      for(const [i,prior] of objectives.entries())closeRequest(prior,!!i,false,'cancelled');
      world.withdraw?.(a);attempt=null;
      goal='';action={type:'stop'};status='stop';interruptedLane=null;
      stoppedUntil=next=now()+1.5;
      record('intent',JSON.stringify(action),'',privateChat);
      world.act(a,action);
      return true;
    }
    if(human&&!invitation)stoppedUntil=0;
    // A peer can be heard while the player turn is still waiting for inference.
    // Retain the sound in history but never enqueue a competing motor decision.
    if(!human&&!invitation&&(pendingCommand()||!privateChat&&secret&&(attempt||a.task))){
      // A busy resident still heard this. Keep the words as evidence without
      // queueing an action or interrupting the player's request.
      e.passive=true;return true;
    }
    if(human || react) {
      // Discard an in-flight motor decision on newer input in the same lane.
      // Retain the superseded utterance in history as context for corrections.
      let superseded;
      if(human&&pending&&inbox[0]?.human&&inbox[0].secret===privateChat&&!inbox[0].invitation){
        cancel();superseded=inbox.shift().text;
      }
      const m={...e,human,invitation,superseded,offerId,depth,direction:privateChat?'private':bearing(a,from)};
      // A pending observation cannot overwrite a newer human request.
      if((human || invitation) && pending && !inbox[0]?.human) cancel();
      const peer=inbox.findIndex(i=>!i.human);
      if((human || invitation || offerId!=null) && peer>=0) inbox.splice(peer,0,m);
      else inbox.push(m);
      next=now();
    }
    return true;
  }

  function sound(from,type,radius=3.8) {
    if(!from?.pos || from===a || a.profile?.hearingRange===0 || distance(a,from)>radius*(a.profile?.hearingRange??hearingRange)/hearingRange) return;
    const last=history.at(-1);
    if(last?.kind==='sound' && last.text.startsWith(type) && now()-last.at<.8) return;
    const detail=type+' · '+bearing(a,from);
    record('sound',detail,'',false);
    // An unidentified source cannot be a confirmed partner, even when alone.
    const expected=type==='Footsteps'&&!!from.name&&world.coordinating?.(a)?.partner===from.name;
    attention.signal('sound',detail,false,!expected);
    map.sound(detail,lane());
  }
  function event(text) {
    const last=history.at(-1);
    if(last?.text!==text || now()-last.at>1) record('feedback',text);
  }

  // Some low-level actuators have no completion callback. Check them against
  // the next body sample, and never count merely dispatching a command.
  function settle(obs){
    const t=attempt;
    if(!t?.before||a.task||a.motion||a.challengeMove||a.hands?.[t.side]?.releaseMotion)return;
    if(t.type==='press_button'&&now()-t.at<1.35)return;
    const old=t.before;
    if(t.type==='posture'){
      const ok=obs.posture===t.posture;
      outcome(ok?'Posture now '+obs.posture:'Body did not reach '+t.posture+'.',ok,t.type);
    }else if(t.type==='turn'){
      const delta=obs.angle-old.angle;
      const degrees=Math.round(-Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI);
      t.direction=degrees<0?'left':'right';
      outcome('Turned '+degrees+' degrees.',Math.abs(degrees-t.yaw)<3&&Math.abs(degrees)>0,t.type);
    }else if(t.type==='hand'&&t.release){
      const i=t.side==='left'?0:1;
      const ok=old.hands[i]===t.item&&!obs.hands[i]&&!a.sensation?.[t.side]?.holding;
      outcome(ok?'Grip released on '+t.item+'.':'Release not confirmed.',ok,'hand');
    }else if(t.type==='look'){
      const effect=changed(old,obs);
      const ok=t.target?obs.seen.includes(t.target):!!effect||old.pitch!==obs.pitch||old.head!==obs.head;
      outcome(effect|| (ok?'View confirmed.':'No change in view.'),ok,'look');
    }else if(t.type==='stop'){
      outcome('Movement stopped.',true,'stop');
    }else if(now()-t.at>1){
      outcome('No confirmation from '+t.type+'.',null,t.type);
    }
  }

  async function decide() {
    const controller = new AbortController();
    pending=controller;
    const started=performance.now(), at=now();
    const assigned=assignedLane();
    if(assigned>=0)inbox=inbox.filter(m=>m.human||m.invitation);
    inbox=inbox.filter(m=>m.offerId==null||m.offerId===world.offerFor?.(a)?.id);
    // A burst from the same speaker is one conversational turn. The earlier
    // lines stay in chronological memory. Keep requests and offers distinct.
    const ordinary=m=>!m.human&&!m.invitation&&!m.secret&&m.offerId==null;
    const latest=inbox.findLast(ordinary);
    if(latest)inbox=inbox.filter(m=>!ordinary(m)||m===latest||m.from!==latest.from);
    const incoming=inbox[0];
    const mode = !incoming ? 'self' : incoming.secret ? 'private' : incoming.human ? 'room' : 'peer';
    // Continue a private objective privately. Never expose that channel to room turns.
    const previousLane=secret;
    const hidden = incoming ? incoming.secret : assigned>=0?!!assigned:interruptedLane??secret;
    const message = incoming?.text || '';
    const speaker = incoming ? incoming.from+' ('+incoming.direction+')' : '';
    status='Observing';
    try {
      const senses=JSON.parse(JSON.stringify(world.senses(a),slim));
      const obs=sample(a,senses);
      settle(obs);
      const queued=new Map();
      for(const item of inbox){
        // An unanswered utterance from a peer is already audible when the
        // player interrupts with a question. Do not hide it from recall.
        if(incoming?.human&&!item.human&&!item.invitation&&!item.secret)continue;
        if(!queued.has(item.at))queued.set(item.at,new Set());
        queued.get(item.at).add(item.text);
      }
      const active=!!(a.task||a.motion||a.challengeMove||senses.movementSkill?.active);
      const prior=objectives[+hidden];
      if(prior&&!active&&at-(prior.progressAt??prior.started)>=180)
        closeRequest(prior,hidden,false,prior.obstacle||'I couldn’t confirm any further progress.');
      const free=!incoming?.human&&!incoming?.invitation&&!active&&!senses.sensedOffer&&(!prior||prior.closed);
      const frames=glimpses[+hidden];
      const {frame,summary}=experience(frames,at,senses,(a.angle||0)+(a.neck||0),a.distance||0);
      // De-emphasize an old goal after repeated inaction or the same fixation.
      const repeated=free && frames.length>=2 && frames.slice(-2).every(f=>
        at-f.at<45 && (f.idle || (f.choice===frames.at(-1).choice && summary.similarViewSeconds>=4)));
      const own=memoryBook.intention(hidden);
      const previous=free?(own?.goal||''):hidden===secret&&!repeated?goal:'';
      const memory=recall(history,at,hidden,message,queued,free);
      const request={name:a.name,mode,invitation:incoming?.invitation||false,goal:previous,senses,memory,speaker,message,
        agencyVersion:1,reflection:memoryBook.recall(hidden,message||(!prior?.closed&&prior?.request)||previous,obs)};
      if(!hidden){
        request.dialogue=history.filter(e=>e.kind==='chat'&&!e.secret&&!e.overheard&&at-e.at<=150&&
          !queued.get(e.at)?.has(e.text)).slice(-8).map(e=>[e.from,e.text.slice(0,180)]);
        if(incoming)request.heardAt=incoming.at;
        request.listening=!incoming&&at<quietUntil;
      }
      // Retain exact utterances across replies, movement and role compression.
      // Unprocessed, overheard and other-channel messages stay out.
      if(incoming&&!incoming.invitation){
        request.thread=history.filter(e=>e.kind==='chat'&&!e.overheard&&e.secret===hidden&&
          e.from===incoming.from&&at-e.at<=150&&!queued.get(e.at)?.has(e.text))
          .slice(-4).map(e=>e.text.slice(0,240));
        const ownLine=history.findLast(e=>e.kind==='chat'&&e.secret===hidden&&e.from===a.name&&at-e.at<=150);
        if(ownLine)request.lastSpoken=ownLine.text.slice(0,180);
        const earlier=earlierExchange(history,at,a.name,incoming,request.thread);
        if(earlier)request.recalledTurn=earlier;
      }
      if(free)request.experience=summary;
      request.private=hidden;
      request.decisionVersion=1;
      if(prior&&!incoming?.invitation&&(!prior.closed||incoming?.human&&at-prior.started<180)){
        request.objective=copy(prior);
        if(!prior.closed)request.intent=prior.request;
      }
      if(incoming?.superseded)request.superseded=incoming.superseded;
      if(incoming?.human&&repairs[+hidden].length)request.repairs=repairs[+hidden];

      const batch=attention.batch(hidden);
      if(active||batch.items.length)request.attention={active,changes:batch.items};
      if(active&&attempt?.secret===hidden&&['accept','offer'].includes(attempt.type))
        request.attention.cooperation=attempt.type;
      const focus=words(message+' '+previous+' '+(request.intent||''));
      const clues=map.describe(hidden).filter(m=>!senses.visible?.[m.id])
        .sort((x,y)=>Number(focus.has(y.id.toLowerCase()))-Number(focus.has(x.id.toLowerCase())))
        .slice(0,4);
      if(clues.length)request.spatial=clues;
      request.visualMemory=sightings(at,hidden,senses.visible||{});
      request.sounds=history.slice(-60).filter(e=>e.kind==='sound'&&!e.secret&&at-e.at<10)
        .slice(-3).map(e=>[Math.round((at-e.at)*10)/10,e.text]);
      if(attempt?.secret===hidden)request.intent=attempt.request;
      if(incoming?.human)request.lessons=recallAttempts(message,hidden);
      if(secret===hidden){
        if(!repeated&&context?.private===hidden&&receivedAt!==null&&at-receivedAt<30)request.lastAction=action;
        const last=lessons.at(-1);
        if(last&&last.secret===hidden&&at-last.at<30)request.recentResult=last.text;
      }
      const image=world.capture(a),priorRevision=gripRevision,bookRevision=memoryBook.revision;
      if(a.profile)request.profile=a.profile;
      status='Deciding';
      const parallel=a.profile?.thinking==='evolution-'+a.name.toLowerCase()&&
        a.profile.vision===a.profile.thinking&&!request.invitation;
      const result=await world.request('/api/think',{...request,image,
        ...(parallel?{roleMemory:roles.view(hidden)}:{})},controller.signal);
      if(controller!==pending || controller.signal.aborted) return;
      latency=Math.round(performance.now()-started);
      // Check simulation and wall time independently, including at 2x speed.
      if(now()-at>3.5 || latency>3500)world.slowForSenses?.();
      if(now()-at>5 || latency>5000) {
        a.evolution?.health(false,'Expired view');
        expired++;
        status='View expired';
        next=now()+.15;
        return;
      }
      // Grip evidence overrides an older draft, including any claim in its speech.
      const live=a.sensation||world.senses(a);
      const target=result.action?.target;
      const answer=['accept','decline'].includes(result.action?.type);
      const offerChanged=world.offerFor&&(!incoming?.human||answer)&&world.offerFor(a)?.id!==senses.sensedOffer?.id;
      const lost=!answer&&target&&senses.visible?.[target]&&a.sight&&!a.sight[target];
      if(priorRevision!==gripRevision||loads(live)!==loads(senses)||lost||offerChanged||bookRevision!==memoryBook.revision){
        stale++;
        status='Checking updated senses';
        attention.signal('recheck',offerChanged?'Offer changed':lost?'Target left view':bookRevision!==memoryBook.revision?
          'Movement result arrived during decision':'Grip changed during decision',hidden);
        next=now()+.1;
        return;
      }
      const proposed=result.action;
      const addressed=incoming?.human&&['task','cancel','negative'].includes(result.decision?.slots?.kind);
      if(assigned>=0&&!addressed&&!incoming?.invitation&&
          (incoming?.human||attempt?.source==='player'&&active)){
        // A question can be answered during work. A late sensory suggestion
        // cannot displace an action that is still awaiting physical evidence.
        result.action={type:'wait'};
        if(!incoming?.human)result.reply='';
      }
      if(parallel&&proposed)roles.accept(hidden,result.consultation,result.action,senses,request.recentResult);
      attention.ack(batch.cut);
      a.evolution?.health(!!result.action,result.rejected||'');
      if(incoming) inbox.shift();
      remember(at,hidden,senses.visible||{},image,incoming?.human);
      const resume=active&&!incoming?.human&&!incoming?.invitation&&a.task&&(sameAction(action,result.action)||
        senses.movementSkill?.active===result.action?.type&&!!result.action);
      const observing=resume||['wait','look'].includes(result.action?.type)||(!result.action&&active);
      const preserve=observing&&!!attempt&&hidden!==secret;
      if(!preserve)secret=hidden;
      capturedAt=at;
      receivedAt=now();
      delete request.repairs;
      delete request.profile;
      request.models=result.models;
      if(result.address)request.address=result.address;
      request.selected=result.action;
      if(resume)request.continued=true;
      rememberDecision(incoming,request,result,hidden,previousLane);
      context=request;
      caption=result.see || '';
      if(!preserve)goal=result.goal==='keep'?previous:result.goal||'';
      if(resume)result.action={type:'wait'};
      const priorAction=action;
      action=result.action || null;
      a.online=true;
      a.lastEye=image;
      a.caption=caption;
      a.seenTime=at;
      a.latency=latency;
      failures=0;
      record('sight',caption,'',hidden);
      const idle=!active&&['wait','relax','stop'].includes(action?.type);
      const choice=[action?.type||'rejected',action?.target||action?.posture].filter(Boolean).join(' ');
      frames.push({...frame,choice,idle});
      if(frames.length>16)frames.shift();
      const objective=objectives[+hidden];
      const continuing=objective&&!objective.closed&&request.objective?.id===objective.id;
      const type=action?.type||'rejected';
      const observingOnly=observing&&!!attempt&&!(incoming?.human&&result.decision?.slots?.kind==='task');
      if(!observingOnly&&attempt){
        // Deliver the outcome to the original attempt before assigning a new one.
        if(['accept','offer'].includes(attempt.type))world.withdraw?.(a);
        if(attempt)outcome('Interrupted before confirmation.',null);
      }
      if(free&&action&&!observingOnly){
        if(interruptedLane===hidden)interruptedLane=null;
        memoryBook.choose(hidden,goal,action,obs,result.course);
        goal=memoryBook.intention(hidden)?.goal||'';
      }
      const measurable=['approach','offer','accept','decline','offer_apple','receive_apple','pickup','reach','walk',
        'draw_circle','erase_ink','press_button','store','retrieve','posture','turn','stop','jump','climb',
        'grip_bars','push','salute','wave','point'].includes(type);
      const load=obs.hands[action?.side==='left'?0:1];
      const release=type==='hand'&&load&&action.releaseIntent===true;
      if(!observingOnly&&(measurable||release||type==='look'||continuing||!action)){
        const source=continuing||incoming?.human?'player':incoming?'peer':'self';
        const item=action?.item||(type==='offer'||release?load:null);
        attempt={request:(continuing?objective.request:message).slice(0,340),type,secret:hidden,at:now(),
          source,plan:source==='self'?memoryBook.intention(hidden)?.id:undefined,
          label:motorLabel({...action,item}),target:action?.target,item,posture:action?.posture,
          yaw:action?.yaw,side:action?.side,release:!!release,measured:!!(measurable||release),
          before:obs,id:continuing?objective.id:undefined};
        if(!action)outcome(result.rejected||'Invalid action.',false);
        else if(!measurable&&!release&&type!=='look')outcome('No physical result confirmed.',null);
      }
      if(action) {
        record('intent',JSON.stringify(request.selected),'',hidden);
        status=resume?'Continuing '+request.selected.type:action.type;
        // Speak while the listener is still in earshot. Only their own
        // acceptance can replace voluntary movement, never player work.
        const requested=action.type==='offer'&&continuing&&objective.slots?.steps?.some(e=>
          e.type==='offer'&&e.target===action.target&&e.item===action.item);
        const askAgain=action.type==='approach'&&continuing&&
          objective.events?.at(-1)?.code==='unheard'&&objective.events.at(-1).target===action.target;
        world.act(a,requested?{...action,askWhileMoving:true}:askAgain?{...action,forConversation:true}:
          answer&&senses.sensedOffer?{...action,offerId:senses.sensedOffer.id}:action);
        if(active&&a.task&&observing&&!incoming&&priorAction)action=priorAction;
      } else {
        status='Action rejected';
        event(result.rejected || 'No valid action');
      }
      if(incoming?.invitation)world.onAnswer?.(a,action);
      // Task completion is never announced from an unexecuted proposal.
      const reply=continuing&&result.decision?.slots?.kind==='task'?'':result.reply?.trim();
      if(result.interpretation)context.interpretation=result.interpretation;
      const norm=t=>t.toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
      const echo=!incoming?.human && reply && history.slice(-50).some(e=>e.kind==='chat'&&now()-e.at<60&&norm(e.text)===norm(reply));
      const clean=reply&&!/[{}\[\]]|^(?:Leo|Nia|You|Player|assistant|system)\s*:/i.test(reply);
      // A fresh utterance can arrive while an idle decision is decoding.
      // Don't speak over it with an earlier observation.
      const superseded=mode==='peer'&&ordinary(incoming)&&inbox.some(ordinary);
      if(clean && !echo && !superseded && (incoming || (!inbox.length&&now()>=quietUntil))) {
        const e=record('chat',reply,a.name,hidden);
        if(incoming&&!incoming.invitation)e.answerTo={from:incoming.from,text:message.slice(0,240)};
        if(idle&&!incoming?.human)e.idle=true;
        quietUntil=now()+12;
        const depth=mode==='peer'?(incoming.depth||0)+1:0;
        // A thought can invite a reply without being a question. Hearing it
        // gives the listener a choice, including saying nothing.
        const followUp=mode==='peer'&&(result.dialogue===true||depth<3&&/[?？]/.test(reply));
        const addressedPeer=mode==='room'&&result.address===other.name;
        world.emit(a,reply,hidden,mode==='self'||followUp||addressedPeer,!!e.idle,depth);
      }
      next=now()+(inbox.length ? .05 : (a.profile?.decisionDelay??1.8)*(.75+Math.random()*.5));
    } catch(error) {
      if(controller!==pending || controller.signal.aborted) return;
      const reason=String(error.message || error).slice(0,130);
      status='Retry · '+reason;
      // A superseded request can still be releasing the resident on the server.
      if(reason==='Resident is busy'){
        next=now()+.65;return;
      }
      a.evolution?.health(false,reason);
      a.online=false;
      failures++;
      if(failures===1) record('error',reason,'',hidden);
      next=now()+Math.min(12,.55*2**Math.min(failures,5));
    } finally {
      if(controller===pending){
        pending=null;
        if(!a.online||status.startsWith('Retry')||status==='View expired')attention.retry(next);
      }
    }
  }

  function snapshot(full=true,wire=false) {
    // The runtime serializes immediately and never mutates these records.
    const spatial=full?map.save():null;
    const data={owner:a.name,places:map.describe(secret,true),reflexes,changes:attention.recent(secret),stale,goal,action,caption,context,status,latency,secret,capturedAt,receivedAt,expired,
      parallel:context?.models?.thinking==='evolution-'+a.name.toLowerCase()&&
        context.models.vision===context.models.thinking?roles.status(secret):null,
      experienceRevision:memoryBook.revision,personal:memoryBook.summary(secret),
      ...(full?{roleMemory:roles.save(),experience:memoryBook.save(objectives,spatial,repairs)}:{}),
      queued:inbox.filter(m=>m.human).length,
      objective:objectives[+secret],verifiedRepairs:repairs[+secret].length,
      ...(full ? {inbox,lessons,attempt,visuals,objectives,repairs,generation,interruptedLane,glimpses,spatial} : {}),
      age:capturedAt===null ? null : Math.max(0,now()-capturedAt), historyCount:history.length,
      history:full?history:history.slice(-12), savedAt:now()};
    return wire?data:copy(data);
  }
  function restore(saved={}) {
    cancel();
    stoppedUntil=0;
    const state=copy(saved?.owner&&saved.owner!==a.name?{}:saved||{});
    roles.restore(state.roleMemory);
    memoryBook.restore(state.experience);
    interruptedLane=typeof state.interruptedLane==='boolean'?state.interruptedLane:null;
    attention.reset();stale=state.stale||0;reflexes=state.reflexes||[];
    const shift=now()-(state.savedAt ?? now());
    glimpses=[0,1].map(i=>(state.glimpses?.[i]||[]).slice(-16).map(f=>({...f,at:f.at+shift})));
    history=state.history || [];
    objectives=state.objectives||[null,null];
    repairs=state.repairs||[[],[]];
    generation=state.generation||0;
    for(const o of objectives)if(o){
      for(const key of ['started','progressAt','ended'])if(Number.isFinite(o[key]))o[key]+=shift;
    }
    visuals=(state.visuals||[]).filter(v=>v.image?.startsWith('data:image/jpeg;base64,')&&v.seen).slice(-4);
    for(const v of visuals)v.at+=shift;
    map.restore(state.spatial,shift,visuals);
    for(const e of history) e.at+=shift;
    transient=history.filter(e=>e.kind!=='chat').length;
    attempt=state.attempt?.type==='approach'?state.attempt:null;lessons=state.lessons?.slice(-64)||[];
    if(attempt&&Number.isFinite(attempt.at))attempt.at+=shift;
    for(const item of lessons)if(Number.isFinite(item.at))item.at+=shift;
    inbox=state.inbox || [];
    for(const m of inbox) m.at+=shift;
    failures=quietUntil=0;
    expired=state.expired || 0;
    a.lastEye=null;
    goal=state.goal || '';
    context=state.context || {};
    action=state.action || null;
    secret=!!state.secret;
    caption=state.caption || '';
    capturedAt=state.capturedAt==null ? null : state.capturedAt+shift;
    receivedAt=state.receivedAt==null ? null : state.receivedAt+shift;
    latency=state.latency || 0;
    a.caption=caption;
    a.latency=latency;
    a.seenTime=capturedAt;
    a.online=false;
  }

  return {listen,sound,observe,survey,roomReset,reflex,event,outcome,snapshot,restore,cancel,
    get hasPlayerRequest(){return pendingCommand();},
    rememberedBearing(id){return map.rememberedBearing(id,secret);},
    cancelInvitation(type){
      const matches=m=>m?.invitation&&(!type||m.invitation===type);
      if(matches(inbox[0]))cancel();
      inbox=inbox.filter(m=>!matches(m));
    },
    clearObjectives(){objectives=[null,null];attempt=null;interruptedLane=null;attention.reset();memoryBook.touch();},
    reset(){restore();},
    suspend(){paused=true;cancel();status='Paused';next=Infinity;},
    refresh(){paused=false;next=now();},
    tick(){
      if(paused||pending||now()<stoppedUntil)return;
      // The counter resolves fingertip contact over 1.2 s independently of
      // locomotion. A nearby sound must not restart that observation window.
      if(attempt?.type==='press_button'&&now()-attempt.at<1.35&&!inbox.some(m=>m.human))return;
      const busy=a.task||a.motion||a.challengeMove;
      if(busy&&attempt?.source==='player'&&assignedLane()>=0){
        if(now()-attempt.at>90){
          outcome('Movement timed out without confirmation.',false,attempt.type,'timeout');
          world.act(a,{type:'stop'});
          return;
        }
        if(!inbox.some(m=>m.human||m.invitation))return;
      }
      const due=now()>=next&&(!busy||inbox.length||world.offerFor?.(a));
      if(due||attention.ready())void decide();
    },
    get experienceRevision(){return memoryBook.revision;},
    get needsCompression(){return roles.due();},
    compress(at){roles.compact(at);},
    get busy(){return !!pending;},
    get status(){return status;}
  };
}
