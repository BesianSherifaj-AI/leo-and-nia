// The server renderer owns recall and message routing even with no open viewers.
// Characters never parse requests into moves. A fresh model decision is required.
import {createMap} from './spatial.js';
import {createAttention,loads,continuing as sameAction} from './attention.js';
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
function recall(history, now, secret, query, queued) {
  // Keep direct speech available even during long bursts of body feedback.
  const tokens=Array.from(words(query)).filter(t=>!filler.has(t));
  const chat=[],feedback=[],hits=[];
  for(let i=history.length-1;i>=0;i--){
    const e=history[i];
    if(e.overheard||(e.secret&&!secret)||e.kind==='error')continue;
    if(e.kind!=='chat'){
      if(feedback.length<3 && e.kind!=='intent' && e.kind!=='sight' && !feedback.some(f=>f.text===e.text))feedback.push(e);
      continue;
    }
    if(queued?.get(e.at)?.has(e.text))continue;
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
  let history=[], inbox=[], next=0, pending=null, failures=0, quietUntil=0;
  let goal='', action=null, context={}, caption='', capturedAt=null, receivedAt=null;
  let status='Ready', latency=0, secret=false, transient=0, expired=0, paused=false;
  const now = () => world.clock();
  const attention=createAttention(now);
  const map=createMap(a,now,attention.signal);
  const lane=()=>inbox[0]?.secret??secret;
  function survey(visible,clear){
    if(paused)return;
    map.survey(visible,clear,lane());
    for(const side of ['left','right']){
      const id=a.sensation?.[side]?.holding;
      if(id)map.touch(side,id,a.arms?.[side]?.hand.matrixWorld.elements.slice(12,15),lane());
    }
  }
  function roomReset(){
    map.clearRoom();visuals=[];context={};caption='';capturedAt=null;
    attention.reset();reflexes=[];a.lastEye=null;a.caption='';
  }
  let stale=0,reflexes=[];
  function reflex(kind,item){
    if(paused)return;
    const last=reflexes.at(-1);
    if(last?.kind===kind&&now()-last.at<1)return;
    reflexes.push({at:now(),kind,item});
    if(reflexes.length>6)reflexes.shift();
  }
  function observe(s){
    if(!paused)attention.observe(s,lane(),a.study?.active||a.reaching);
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
  let objectives=[null,null],repairs=[[],[]],generation=0;
  function track(item){
    const lane=+item.secret,o=objectives[lane];
    if(!o||o.closed||o.id!==item.id)return;
    o.events.push({type:item.type,target:item.target,ok:item.ok,code:item.code,text:item.text});
    if(o.events.length>12)o.events.shift();
    const {visit,item:object,recipient}=o.slots;
    const hit=(kind,t)=>o.events.findIndex(e=>e.ok&&e.type===kind&&e.target===t);
    const visited=hit('approach',visit),picked=hit('pickup',object),passed=hit('offer',recipient);
    const success=(!visit||visited>=0) && (!object||picked>=0||passed>=0) &&
      (!visit||picked<0||picked>visited) && (!recipient||passed>=0)
      && Boolean(visit||recipient||object);
    // Measure completion. No action is chosen by this journal.
    if(success||(item.type==='offer'&&!['dropped','unheard'].includes(item.code))||o.events.length>=8){
      o.closed=true;o.verified=success;
      if(secret===item.secret)goal='';
      if(o.repair&&success&&o.slots.confidence>=.70){
        repairs[lane].push(o.repair);
        repairs[lane]=repairs[lane].slice(-32);
        record('lesson','Correction verified by physical outcome','',item.secret);
      }
    }
  }
  function rememberDecision(m,request,result,hidden){
    const lane=+hidden,old=objectives[lane],d=result.decision;
    if(!d)return;
    const slots=d.slots;
    if(m?.human&&!m.invitation){
      if(slots.kind==='task'){
        const correction=slots.correction&&old&&request.objective?.id===old.id&&!request.superseded;
        const o={id:++generation,request:m.text,slots,events:[],started:now(),closed:false};
        if(correction){
          o.request=old.request;o.latest=m.text;
          o.repair={utterance:old.request,before:old.slots,after:slots};
          o.events=old.events.filter(e=>e.ok&&((e.type==='approach'&&slots.visit===e.target)||
            (e.type==='pickup'&&slots.item===e.target&&request.senses.right?.holding===e.target)));
        }
        objectives[lane]=o;
      }else if(old&&slots.kind!=='question')old.closed=true;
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
    const item={...attempt,code,at:now(),text:String(text).slice(0,110),ok};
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
  function listen(from,text,privateChat=false,react=true,invitation=false) {
    if(!text || (!privateChat && distance(a,from)>hearingRange)) return false;
    const human=!!from.human;
    const e=record('chat',text,human ? 'Player' : from.name || other.name,privateChat);
    if(human&&!privateChat){
      // A vocative identifies the listener. The rest of the utterance is never
      // converted into an action, including names mentioned as a recipient.
      const names=text.trim().match(/^(?:(?:hi|hey|hello|ok|please)[\s,!.]+)?(Leo|Nia)\b(?:[\s,&]+(?:and\s+)?(Leo|Nia)\b)?/i);
      const addressed=names?.slice(1).filter(Boolean).map(n=>n.toLowerCase());
      if(addressed?.includes(other.name.toLowerCase())&&!addressed.includes(a.name.toLowerCase())){
        e.overheard=true;return true;
      }
    }
    if(!human&&!privateChat&&secret&&(attempt||a.task)){e.overheard=true;return true;}
    if(human || react) {
      // Discard an in-flight motor decision on newer input in the same lane.
      // Retain the superseded utterance in history as context for corrections.
      let superseded;
      if(human&&pending&&inbox[0]?.human&&inbox[0].secret===privateChat&&!inbox[0].invitation){
        cancel();superseded=inbox.shift().text;
      }
      const m={...e,human,invitation,superseded,direction:privateChat?'private':bearing(a,from)};
      // A pending observation cannot overwrite a newer human request.
      if((human || invitation) && pending && !inbox[0]?.human) cancel();
      const peer=inbox.findIndex(i=>!i.human);
      if((human || invitation) && peer>=0) inbox.splice(peer,0,m);
      else inbox.push(m);
      next=now();
    }
    return true;
  }

  function sound(from,type,radius=3.8) {
    if(!from?.pos || from===a || distance(a,from)>radius) return;
    const last=history.at(-1);
    if(last?.kind==='sound' && last.text.startsWith(type) && now()-last.at<.8) return;
    const detail=type+' · '+bearing(a,from);
    record('sound',detail,'',false);
    attention.signal('sound',detail);
    map.sound(detail,lane());
  }
  function event(text) {
    const last=history.at(-1);
    if(last?.text!==text || now()-last.at>1) record('feedback',text);
  }

  async function decide() {
    const controller = new AbortController();
    pending=controller;
    const started=performance.now(), at=now();
    const incoming=inbox[0];
    const mode = !incoming ? 'self' : incoming.secret ? 'private' : incoming.human ? 'room' : 'peer';
    // Continue a private objective privately. Never expose that channel to room turns.
    const hidden = incoming ? incoming.secret : secret;
    const previous = hidden===secret ? goal : '';
    const message = incoming?.text || '';
    const speaker = incoming ? incoming.from+' ('+incoming.direction+')' : '';
    status='Observing';
    try {
      const senses=JSON.parse(JSON.stringify(world.senses(a),slim));
      const queued=new Map();
      for(const item of inbox){
        if(!queued.has(item.at))queued.set(item.at,new Set());
        queued.get(item.at).add(item.text);
      }
      const memory=recall(history,at,hidden,message,queued);
      const request={name:a.name,mode,invitation:incoming?.invitation||false,goal:previous,senses,memory,speaker,message};
      request.private=hidden;
      request.decisionVersion=1;
      const prior=objectives[+hidden];
      if(prior&&at-prior.started>=180)prior.closed=true;
      if(prior&&at-prior.started<180&&!incoming?.invitation){
        request.objective=copy(prior);
        if(!prior.closed)request.intent=prior.request;
      }
      if(incoming?.superseded)request.superseded=incoming.superseded;
      if(incoming?.human&&repairs[+hidden].length)request.repairs=repairs[+hidden];

      const batch=attention.batch(hidden);
      const active=!!a.task;
      if(active||batch.items.length)request.attention={active,changes:batch.items};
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
        if(context?.private===hidden&&receivedAt!==null&&at-receivedAt<30)request.lastAction=action;
        const last=lessons.at(-1);
        if(last&&last.secret===hidden&&at-last.at<30)request.recentResult=last.text;
      }
      const image=world.capture(a);
      status='Deciding';
      const result=await world.request('/api/think',{...request,image},controller.signal);
      if(controller!==pending || controller.signal.aborted) return;
      latency=Math.round(performance.now()-started);
      // Normal local decisions are sub-second. Allow a full 2x-speed
      // round trip, then reacquire sight instead of using stale coordinates.
      if(now()-at>3.5 || latency>3500)world.slowForSenses?.();
      if(now()-at>5 || latency>5000) {
        expired++;
        status='View expired';
        next=now()+.15;
        return;
      }
      // Grip evidence overrides an older draft, including any claim in its speech.
      const live=a.sensation||world.senses(a);
      const target=result.action?.target;
      const lost=target&&senses.visible?.[target]&&a.sight&&!a.sight[target];
      if(loads(live)!==loads(senses)||lost){
        stale++;
        status='Checking updated senses';
        attention.signal('recheck',lost?'Target left view':'Grip changed during decision',hidden);
        next=now()+.1;
        return;
      }
      attention.ack(batch.cut);
      if(incoming) inbox.shift();
      remember(at,hidden,senses.visible||{},image,incoming?.human);
      const resume=active&&!incoming&&a.task&&sameAction(action,result.action);
      const observing=resume||['wait','look'].includes(result.action?.type);
      const preserve=observing&&!!attempt&&hidden!==secret;
      if(!preserve)secret=hidden;
      capturedAt=at;
      receivedAt=now();
      delete request.repairs;
      rememberDecision(incoming,request,result,hidden);
      context=request;
      caption=result.see || '';
      if(!preserve)goal=result.goal==='keep'||(active&&observing&&!incoming&&previous)?previous:result.goal||'';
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
      const objective=objectives[+hidden];
      const continuing=action&&result.decision&&objective&&!objective.closed&&
        request.objective?.id===objective.id&&['approach','pickup','offer'].includes(action.type);
      if(incoming?.human||incoming?.invitation||continuing||['accept','decline'].includes(action?.type)){
        const type=action?.type||'rejected';
        if(!observing||!attempt){
          if(attempt)outcome('Interrupted before confirmation.',null);
          attempt={request:(continuing?objective.request:message).slice(0,340),type,secret:hidden,
            target:action?.target,id:continuing?objective.id:undefined};
          if(!action)outcome(result.rejected||'Invalid action.',false);
          else if(type==='wait')outcome('No physical action taken.',null);
        }
      }
      if(action) {
        record('intent',JSON.stringify(action),'',hidden);
        status=action.type;
        world.act(a,action);
        if(active&&a.task&&observing&&!incoming&&priorAction)action=priorAction;
        if(attempt&&!['approach','offer','accept','offer_apple','receive_apple','pickup','reach','walk','draw_circle','erase_ink'].includes(attempt.type))attempt=null;
      } else {
        status='Action rejected';
        event(result.rejected || 'No valid action');
      }
      if(incoming?.invitation)world.onAnswer?.(a,action);
      const reply=result.reply?.trim();
      if(result.interpretation)context.interpretation=result.interpretation;
      const norm=t=>t.toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
      const echo=!incoming?.human && reply && history.slice(-50).some(e=>e.kind==='chat'&&now()-e.at<60&&norm(e.text)===norm(reply));
      const clean=reply&&!/[{}\[\]]|^(?:Leo|Nia|You|Player|assistant|system)\s*:/i.test(reply);
      if(clean && !echo && (incoming || now()>=quietUntil)) {
        record('chat',reply,a.name,hidden);
        quietUntil=now()+12;
        world.emit(a,reply,hidden,mode==='self');
      }
      next=now()+(inbox.length ? .05 : 1.35+Math.random()*.9);
    } catch(error) {
      if(controller!==pending || controller.signal.aborted) return;
      const reason=String(error.message || error).slice(0,130);
      status='Retry · '+reason;
      // A superseded request can still be releasing the resident on the server.
      if(reason==='Resident is busy'){
        next=now()+.15;return;
      }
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
    const data={owner:a.name,places:map.describe(secret,true),reflexes,changes:attention.recent(secret),stale,goal,action,caption,context,status,latency,secret,capturedAt,receivedAt,expired,
      queued:inbox.filter(m=>m.human).length,
      objective:objectives[+secret],verifiedRepairs:repairs[+secret].length,
      ...(full ? {inbox,lessons,attempt,visuals,objectives,repairs,generation,spatial:map.save()} : {}),
      age:capturedAt===null ? null : Math.max(0,now()-capturedAt), historyCount:history.length,
      history:full?history:history.slice(-12), savedAt:now()};
    return wire?data:copy(data);
  }
  function restore(saved={}) {
    cancel();
    const state=copy(saved?.owner&&saved.owner!==a.name?{}:saved||{});
    attention.reset();stale=state.stale||0;reflexes=state.reflexes||[];
    const shift=now()-(state.savedAt ?? now());
    history=state.history || [];
    objectives=state.objectives||[null,null];
    repairs=state.repairs||[[],[]];
    generation=state.generation||0;
    for(const o of objectives)if(o)o.started+=shift;
    visuals=(state.visuals||[]).filter(v=>v.image?.startsWith('data:image/jpeg;base64,')&&v.seen).slice(-4);
    for(const v of visuals)v.at+=shift;
    map.restore(state.spatial,shift,visuals);
    for(const e of history) e.at+=shift;
    transient=history.filter(e=>e.kind!=='chat').length;
    attempt=state.attempt?.type==='approach'?state.attempt:null;lessons=state.lessons?.slice(-64)||[];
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
    cancelInvitation(type){
      const matches=m=>m?.invitation&&(!type||m.invitation===type);
      if(matches(inbox[0]))cancel();
      inbox=inbox.filter(m=>!matches(m));
    },
    clearObjectives(){objectives=[null,null];attempt=null;attention.reset();},
    reset(){restore();},
    suspend(){paused=true;cancel();status='Paused';next=Infinity;},
    refresh(){paused=false;next=now();},
    tick(){
      if(paused||pending)return;
      const due=now()>=next&&(!a.task||inbox.length);
      if(due||attention.ready())void decide();
    },
    get busy(){return !!pending;},
    get status(){return status;}
  };
}