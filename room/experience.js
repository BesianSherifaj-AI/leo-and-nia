// The resident writes intentions. Only a physical observation can add a lesson.
// No seeded interests or example episodes are loaded into a new mind.
const lane=()=>({intention:null,interests:[],episodes:[],lessons:[],last:null});
const trim=(text,n)=>String(text||'').replace(/\s+/gu,' ').trim().slice(0,n);
const sides=['left','right'];
const norm=s=>trim(s,120).toLowerCase();
export function motorLabel(c){
  if(c?.type==='turn')return 'turn_body '+(c.yaw<0?'left':'right');
  if(c?.type==='posture')return 'change_posture '+c.posture;
  if(c?.type==='look'&&c.target)return 'focus_visible '+c.target;
  return [c?.type,c?.target==='You'?'Player':c?.target,c?.item,c?.posture,c?.side].filter(Boolean).join(' ');
}
const recent=(items,n)=>items.slice(-n);

// These are observed differences between two local sensor samples. Neither
// language nor a motor proposal alone counts as verified physical progress.
export function sample(a,s){
  return {
    distance:a.distance??0,angle:a.angle??0,posture:s.posture,x:a.pos?.x,z:a.pos?.z,
    pitch:s.pitch,head:s.headRight,blocked:s.blocked||'',
    seen:Object.keys(s.visible||{}).filter(k=>s.visible[k]?.eyes).sort().slice(0,16),
    ranges:Object.fromEntries(Object.entries(s.visible||{}).filter(([,v])=>v?.eyes&&Number.isFinite(v.range))
      .map(([key,v])=>[key,v.range])),
    hands:sides.map(k=>s[k]?.grip&&s[k].holding||null),pocket:s.pocket?.item||null
  };
}
export function changed(before,after){
  if(!before||!after)return '';
  if(before.hands.join()!==after.hands.join())return 'grip changed';
  if(before.pocket!==after.pocket)return 'pocket changed';
  if(before.posture!==after.posture)return 'posture changed';
  if(after.distance-before.distance>.07)return 'moved';
  if(after.seen.some(id=>!before.seen.includes(id)))return 'new sight';
  if(before.blocked&&!after.blocked)return 'obstruction changed';
  if(Math.cos(after.angle-before.angle)<.97)return 'turned';
  return '';
}
const ended=p=>!p||['set aside','finished'].includes(p.state);
export function createExperience(owner,now){
  let lanes=[lane(),lane()],revision=0;
  function touch(){revision++;}
  function state(hidden){return lanes[+hidden];}
  function intention(hidden){
    const p=state(hidden).intention;
    return ended(p)?null:p;
  }
  function pause(hidden){
    const p=intention(hidden);
    if(p&&p.state!=='paused'){p.state='paused';touch();}
  }
  function choose(hidden,text,cmd,obs,course){
    const l=state(hidden),at=now();
    let p=intention(hidden);
    const goal=trim(text,130);
    const idle=['wait','relax','stop'].includes(cmd?.type);
    if(p&&(course==='finish'||course==='change'||course==='rest')){
      p.state=course==='finish'?'finished':'set aside';
      p.ended=at;
      p=null;touch();
    }
    if((course==='rest'||course==='finish')&&idle)return;
    if(!p&&goal&&goal!=='keep'&&!idle){
      p=l.intention={id:revision+1,goal,started:at,state:'exploring',stalls:0,progress:0,
        evidence:{seen:obs.seen.slice(0,5),grip:obs.hands,posture:obs.posture}};
      l.interests=recent([...l.interests.filter(i=>norm(i.goal)!==norm(goal)),{goal,at}],8);
    }
    if(!p)return;
    if(p.state==='paused')p.state=p.stalls?'reconsidering':'exploring';
    p.tactic=motorLabel(cmd);
    if(idle&&++p.stalls>=3){p.state='set aside';p.ended=at;}
    touch();
  }
  function record(item){
    const l=state(item.secret),at=now(),label=item.label||motorLabel(item);
    const entry={at,action:label,source:item.source||'player',ok:item.ok===true?true:item.ok===false?false:null,
      observation:trim(item.text,110),code:trim(item.code,32),plan:item.plan||item.id,
      arrival:item.arrival,
      context:item.before?{posture:item.before.posture,blocked:item.before.blocked,grip:item.before.hands}:undefined};
    const last=l.last;
    entry.repeats=last?.action===label&&last.ok===entry.ok&&at-last.at<60?last.repeats+1:1;
    l.last=entry;
    l.episodes=recent([...l.episodes,entry],64);
    // Remember successful physical operations and how the preceding obstacle
    // was overcome. An interrupted movement or verbal assertion isn't a lesson.
    if(entry.ok===true&&item.measured&&item.type!=='stop'){
      const prior=l.lessons.find(e=>e.action===label);
      const lesson={action:label,verified:true,successes:(prior?.successes||0)+1,at,recovery:prior?.recovery,
        evidence:entry.observation,context:entry.context};
      if(last?.ok===false&&last.plan===entry.plan&&entry.plan&&last.source===entry.source&&at-last.at<60)
        lesson.afterFailure={action:last.action,observed:last.observation};
      // A successful intermediate step is a useful tactic only after a
      // subsequent retry of the original operation succeeds in the same plan.
      const chain=l.episodes.slice(-5,-1).filter(e=>entry.plan&&entry.plan===e.plan&&
        entry.source===e.source&&at-e.at<100);
      const start=chain.findLastIndex(e=>e.action===label);
      if(start>=0&&chain[start].ok===false){
        const method=chain.slice(start+1).find(e=>e.ok===true&&e.action!=='stop'&&e.action!==label);
        if(method)lesson.recovery={retry:label,method:method.action,obstacle:chain[start].observation};
      }
      l.lessons=recent([...l.lessons.filter(e=>e!==prior),lesson],32);
    }
    const p=intention(item.secret);
    if(p&&item.source==='self'&&item.plan===p.id){
      p.last=entry.observation;
      // Reconfirming an unchanged location is not new progress.
      if(entry.ok===true&&!(entry.repeats>1&&['approach','look','posture'].includes(item.type))){
        p.progress++;p.stalls=0;p.state='exploring';p.lastProgress=at;
      }else{
        p.stalls++;p.state='reconsidering';
        if(p.stalls>=4){p.state='set aside';p.ended=at;}
      }
    }
    touch();
  }
  function recall(hidden,focus,obs){
    const l=state(hidden),p=intention(hidden),at=now();
    const query=norm(focus||p?.goal);
    const tokens=new Set(query.match(/[\p{L}\d]{3,}/gu)||[]);
    for(const id of [...obs.seen,...obs.hands])if(id)tokens.add(norm(id));
    if(l.last?.ok===false)for(const w of norm(l.last.action).split(' '))tokens.add(w);
    const relevant=l.lessons.filter(x=>norm(x.action).split(' ').some(w=>tokens.has(w)));
    const out={};
    const near=new Set();
    for(const e of recent(l.episodes,16)){
      const destination=e.action.slice('approach '.length);
      const id=destination==='Player'?'You':destination;
      const p=e.arrival;
      if(!p||!e.ok||at-e.at>90||!e.action.startsWith('approach '))continue;
      if(Math.hypot(p.x-obs.x,p.z-obs.z)<.18&&Number.isFinite(p.range)&&
          Math.abs(obs.ranges?.[id]-p.range)<.18)near.add(id);
    }
    if(near.size)out.alreadyNear=[...near];
    // Detect short back-and-forth trips without assuming either destination
    // is still there. A new grasp, a different task or a pause breaks the loop.
    const trips=[];
    for(const e of recent(l.episodes,8).reverse()){
      if(at-e.at>28||e.source!=='self'||e.context?.grip?.join()!==obs.hands.join())break;
      if(e.action.startsWith('approach ')&&e.ok)trips.push(e.action);
      else if(e.ok&&!/^(look|focus_visible |turn_body )/.test(e.action))break;
      if(trips.length===4)break;
    }
    if(trips.length===4&&trips[0]===trips[2]&&trips[1]===trips[3]&&trips[0]!==trips[1])
      out.recentCircuit=[trips[0],trips[1]];
    if(p)out.intention={goal:p.goal,state:p.state,tactic:p.tactic,stalls:p.stalls,progress:p.progress};
    if(!p&&l.interests.length)out.pastInterests=recent(l.interests,3).map(i=>i.goal);
    if(relevant.length)out.verified=recent(relevant,2).map(x=>[x.action,x.successes,trim(x.evidence,64)]);
    const recoveries=recent(relevant.filter(x=>x.recovery).map(x=>x.recovery),2);
    if(recoveries.length)out.recoveries=recoveries;
    const records=recent(l.episodes.filter(e=>at-e.at<100),3);
    if(records.length)out.trials=records.map(x=>[x.action,x.ok,trim(x.observation,70)]);
    if(l.last?.repeats>=2&&at-l.last.at<60&&(l.last.ok!==true||/^(reach |approach |focus_visible |change_posture |look$)/.test(l.last.action)))
      out.rethink=l.last.action;
    return Object.keys(out).length?out:undefined;
  }
  function save(objectives=[],spatial,repairs=[]){
    const view=i=>({...lanes[i],objective:objectives[i]||null,corrections:repairs[i]||[],
      locations:spatial?.lanes[i]||[],visible:spatial?.visible[i]||[]});
    return {owner,version:1,revision,savedAt:now(),public:view(0),private:view(1)};
  }
  function restore(data){
    lanes=[lane(),lane()];revision=0;
    if(data?.version!==1||data.owner!==owner||!Number.isSafeInteger(data.revision))return;
    revision=data.revision;
    const shift=now()-(Number.isFinite(data.savedAt)?data.savedAt:now());
    for(const [index,key] of ['public','private'].entries()){
      const l=lanes[index],src=data[key];
      if(!src)continue;
      for(const [name,limit] of [['episodes',64],['interests',8],['lessons',32]]){
        if(!Array.isArray(src[name]))continue;
        l[name]=recent(src[name].filter(e=>e&&Number.isFinite(e.at)&&
          (name==='interests'?typeof e.goal==='string':typeof e.action==='string')&&
          (name!=='lessons'||e.verified===true&&e.successes>=1)),limit).map(e=>({...e,at:e.at+shift}));
      }
      l.last=l.episodes.at(-1)||null;
      const p=src.intention;
      if(p&&typeof p.goal==='string'&&Number.isSafeInteger(p.id)){
        l.intention={...p};
        for(const k of ['started','lastProgress','ended'])if(Number.isFinite(p[k]))l.intention[k]+=shift;
      }
    }
  }
  return {touch,pause,intention,choose,record,recall,save,restore,
    resetRoom(){for(const l of lanes){l.intention=null;l.last=null;l.episodes=[];}touch();},
    summary(hidden){const l=state(hidden);return {intention:l.intention,total:l.episodes.length,
      interests:l.interests.length,verified:l.lessons.length,last:l.last};},
    get revision(){return revision;}};
}
