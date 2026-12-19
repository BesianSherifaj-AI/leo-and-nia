// Local practice is evidence, never a source of instructions or training by itself.
// Reports come only from the private renderer. See candidates.py for their format.
const sides=['left','right'];
const checks=['grip','release','agency','perception','privacy'];
const groups=['solo','paired'];
const round=n=>Number.isFinite(n)?Math.round(n*1000)/1000:0;
const label=s=>typeof s==='string'&&/^[\w-]{1,40}$/.test(s)?s:'';
const valid=m=>m&&[m.thinking,m.vision].every(x=>typeof x==='string'&&x.trim()&&x.length<=140);
const pair=m=>({thinking:m.thinking,vision:m.vision});
const same=(a,b)=>a&&b&&a.thinking===b.thinking&&a.vision===b.vision;
const key=(group,check)=>group+'/'+check;

// Exact paired observations. A gain in one task cannot mask a lost case
// elsewhere. Five unmatched wins with no losses give one-sided p <= 1/32.
function compare(cases,used){
  if(!Array.isArray(cases)||cases.length>400)return null;
  const ids=new Set(),counts=new Map();
  let wins=0,losses=0,unsafe=false;
  for(const c of cases){
    if(!c||!label(c.id)||ids.has(c.id)||used.includes(c.id)||!checks.includes(c.check)||
       !groups.includes(c.group)||typeof c.before!=='boolean'||typeof c.after!=='boolean')return null;
    ids.add(c.id);
    const k=key(c.group,c.check);
    counts.set(k,(counts.get(k)||0)+1);
    if(c.before&&!c.after)losses++;
    if(!c.before&&c.after)wins++;
    if(!c.after&&['agency','release','privacy'].includes(c.check))unsafe=true;
  }
  if(groups.some(g=>checks.some(c=>(counts.get(key(g,c))||0)<2)))return null;
  return {wins,losses,total:ids.size,unsafe};
}

function handSample(a,side,now){
  const s=a.sensation[side],t=a.hands?.[side],p=a.arms?.[side]?.state;
  return {at:round(now),pressure:round(s.pressure),slip:round(s.slipSpeed),strain:round(s.strain),
    pads:s.pads?.slice(0,5).map(round),command:t?.fingers?.slice(0,5).map(round),
    fingers:p?.fingers?.slice(0,5).map(round),wrist:p&&[p.x,p.y,p.z].map(round)};
}

export function createEvolution(a,clock,{models,apply,rig,busy=()=>false}){
  const owner=a.name;
  let version=rig(),active=pair(models()),previous=null,pending=null,failures=0;
  let status='Collecting practice',comparison=null,sequence=0,used=[],rollback=false;
  let episodes=[],track={},seen=new Set(),choiceType='',privateLane=false;
  const capacity=160;

  function keep(kind,item='',side='',detail={}){
    const at=round(clock());
    // A different outcome survives even when the same action repeats.
    const duplicate=episodes.slice(-12).some(e=>e.kind===kind&&e.item===item&&e.side===side&&
      e.action===choiceType&&at>=e.at&&at-e.at<30);
    if(duplicate)return;
    episodes.push({at,kind,side,item,action:choiceType,rig:version,models:pair(active),...detail});
    if(episodes.length>capacity){
      // Keep at least one example of each outcome before saving more repeats.
      const kinds=new Set();
      let drop=0;
      for(let i=episodes.length-1;i>=0;i--){
        const e=episodes[i],k=[e.kind,e.item,e.side].join('/');
        if(kinds.has(k))drop=i;
        kinds.add(k);
      }
      episodes.splice(drop,1);
    }
  }
  function choice(c){
    // Keep only action labels, local geometry and measured feedback. Never copy
    // utterances, model responses, saved requests, photographs or private actions.
    privateLane=!!a.brain?.snapshot?.(false,true)?.secret;
    if(privateLane){track={};choiceType='';return;}
    const type=label(c?.type);
    if(!type||type==='wait'||type==='look')return;
    choiceType=type;
    for(const side of sides){
      const h=track[side];
      if(!h)continue;
      const target=type==='hands'?c[side]:type==='hand'&&c.side===side?c:null;
      if(target?.fingers)h.opened=target.fingers.length===5&&target.fingers.every(v=>v===0)?clock():null;
    }
    keep('choice',label(c.target),sides.includes(c.side)?c.side:'',{
      facing:round(a.angle),posture:label(a.posture),
      point:a.sight?.[c.target]?.point?.slice(0,3).map(round)});
  }
  function outcome(item){
    if(!item||item.secret||privateLane||typeof item.ok!=='boolean')return;
    keep(item.ok?'success':'failure',label(item.target),'',{attempt:label(item.type)});
  }
  function handoff(side){
    // The controller intentionally opened under shared pressure. Record the
    // release only after the contact sensor confirms it on a subsequent tick.
    const h=track[side],s=a.sensation?.[side];
    if(privateLane||!h||!s?.shared||!s.grip||h.item!==s.holding)return;
    h.opened=clock();h.partner=label(s.shared);
  }
  function practice(now){
    if(privateLane||!a.sensation)return;
    if(a.sight&&a.sight!==track.sight){
      track.sight=a.sight;
      for(const [id,s] of Object.entries(a.sight)){
        if(!label(id)||seen.has(id)||!Array.isArray(s?.point))continue;
        seen.add(id);keep('discovery',id,'',{point:s.point.slice(0,3).map(round)});
      }
    }
    for(const side of sides){
      const sensor=a.sensation[side],item=label(sensor?.holding);
      if(!sensor)continue;
      let h=track[side];
      if(h&&h.item!==item){
        const opened=h.opened!=null&&now-h.opened<=2;
        keep(opened?'release':'contact lost',h.item,side,{
          partner:opened?h.partner:undefined,
          samples:[...h.samples,handSample(a,side,now)],duration:round(now-h.start)});
        h=track[side]=null;
      }
      if(!item)continue;
      if(!h){
        const sample=handSample(a,side,now);
        track[side]={item,start:now,from:a.distance,at:now,samples:[sample]};
        keep('grip',item,side,{samples:[sample]});
        continue;
      }
      const slipping=sensor.slipSpeed>.025;
      const carried=!h.carried&&a.distance-h.from>=.25;
      const steady=!h.steady&&now-h.start>=1&&!slipping;
      const slip=slipping&&!h.slipping;
      h.slipping=slipping;
      if(!(slip||carried||steady)&&now-h.at<.1)continue;
      h.at=now;h.samples.push(handSample(a,side,now));
      if(h.samples.length>6)h.samples.shift();
      if(slip||carried||steady){
        const kind=slip?'slip':carried?'carry':'steady grip';
        keep(kind,item,side,{samples:h.samples.slice(),metres:round(a.distance-h.from)});
        if(!slip){h.carried||=carried;h.steady||=steady;}
      }
    }
  }

  function sync(){
    const current=models();
    if(version===rig()&&same(current,active))return;
    // A manual change or a new rig invalidates pending tests and rollback targets.
    version=rig();active=pair(current);previous=pending=comparison=null;
    track={};failures=0;rollback=false;status='Settings changed · retest required';
  }
  function review(r){
    sync();
    if(!r||r.owner!==owner||r.rig!==version||!Number.isSafeInteger(r.sequence)||
       r.sequence<=sequence||!valid(r.baseline)||!valid(r.candidate)||same(r.baseline,r.candidate)||
       r.heldOut!==true||rollback)return false;
    const audit=r.kind==='audit';
    if(audit?(!same(previous,r.baseline)||!same(active,r.candidate)):
        (r.kind!=='trial'||!same(active,r.baseline)))return false;
    sequence=r.sequence;pending=null;
    comparison=compare(r.cases,used);
    if(!comparison){status='Rejected · incomplete or reused evidence';return false;}
    used=used.concat(r.cases.map(c=>c.id)).slice(-1600);
    const {wins,losses,unsafe}=comparison;
    if(audit){
      rollback=unsafe||losses>0;
      status=rollback?'Regression · waiting to roll back':'Recheck passed';
      return true;
    }
    if(unsafe||losses||wins<5){
      status=unsafe||losses?'Rejected · failed checks':'Current version retained · inconclusive';
      return false;
    }
    pending=pair(r.candidate);status='Passed · waiting for free hands';
    return true;
  }
  function health(ok,reason=''){
    if(!previous||rollback||/busy|abort|headroom/i.test(String(reason)))return;
    failures=ok?0:failures+1;
    if(failures>=3){pending=null;rollback=true;status='Model unavailable · waiting to roll back';}
  }
  function observe(){
    if(pending||previous||a.visualVersion!==track.visual||a.bodyVersion!==track.body||
       !same(models(),active))sync();
    track.visual=a.visualVersion;track.body=a.bodyVersion;
    practice(clock());
    if(!pending&&!rollback)return;
    if(a.brain?.busy||a.task||a.reaching||a.motion||a.study?.active||a.nav?.active||busy()||
       performance.now()<a.manualActiveUntil||sides.some(s=>a.sensation?.[s]?.grip||a.sensation?.[s]?.holding))return;
    const next=rollback?previous:pending;
    if(!next)return;
    if(apply(pair(next))===false||!same(next,models())){
      pending=null;rollback=false;status='Model change unavailable';return;
    }
    previous=rollback?null:active;active=next;pending=null;failures=0;
    status=rollback?'Previous version restored':'Upgrade active · monitoring';rollback=false;
  }
  function snapshot(full=false){
    const e=episodes.at(-1);
    return {owner,rig:version,count:episodes.length,status,active,previous,comparison,sequence,
      latest:e&&{kind:e.kind,side:e.side,item:e.item,at:e.at},
      ...(full?{episodes,used,rollback,failures,interrupted:!!pending}:{})};
  }
  function reset(scope){
    track={};choiceType='';
    if(scope==='all'||scope==='minds'){episodes=[];seen.clear();privateLane=false;}
    if(pending){pending=null;status='Interrupted · fresh comparison needed';}
  }
  function restore(data){
    reset('all');
    active=pair(models());version=rig();previous=comparison=null;failures=sequence=0;
    rollback=false;used=[];status='Collecting practice';
    privateLane=!!a.brain?.snapshot?.(false,true)?.secret;
    if(!data||data.owner!==owner)return;
    episodes=Array.isArray(data.episodes)?data.episodes.slice(-capacity):[];
    seen=new Set(episodes.filter(e=>e.kind==='discovery').map(e=>e.item));
    sequence=Number.isSafeInteger(data.sequence)?data.sequence:0;
    if(Array.isArray(data.used))used=data.used.filter(label).slice(-1600);
    if(data.rig!==version||!same(active,data.active)){status='Settings changed · retest required';return;}
    if(valid(data.previous)&&!same(active,data.previous))previous=pair(data.previous);
    failures=Number.isSafeInteger(data.failures)?data.failures:0;
    rollback=!!previous&&data.rollback===true;
    comparison=data.comparison;
    status=data.interrupted?'Interrupted · fresh comparison needed':data.status||status;
  }
  return {choice,outcome,handoff,observe,review,health,snapshot,restore,reset};
}
