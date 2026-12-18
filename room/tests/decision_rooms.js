// Playwright evaluates this expression in a fresh renderer. No lab invitations,
// scripted decisions, navigation calls, contact overrides or remote room socket.
async ({test, skills, limits}) => {
  const {world, body, command, scene, people, sims, player, objects, canStand, exchange, advance} = rig;
  const giver = sims.find(a => a.name === test.giver), recipient = sims.find(a => a !== giver);
  const apple = objects.find(o => o.key === 'apple');
  const sides = ['left','right'], dist = (a,b) => Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z);
  const r = n => Math.round(n * 1000) / 1000;
  const grips = a => sides.map(s => a.sensation[s]).filter(h => h.grip && h.holding);
  const support = a => grips(a).find(h => h.holding === 'apple');
  const hands = () => Object.fromEntries(people.map(a => [a.name,grips(a).map(h => h.holding)]));
  const where = () => Object.fromEntries([...people,apple].map(o => [o.name && o.human!==undefined ? o.name : o.key,
    [...o.pos.toArray().map(r), ...(o.angle === undefined ? [] : [r(o.angle)])]]));
  let seed = test.seed;
  Math.random = () => ((seed = Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  command({type:'restore'});
  for(const [i,a] of sims.entries()){
    if(!a.motor.load(structuredClone(skills[i])) || !a.motor.status().version)throw Error('No trained motor '+a.name);
  }
  command({type:'reset',scope:'room'});
  player.pos.x = test.playerX;
  giver.pos.x += test.offset;
  if(test.away)giver.angle = Math.atan2(giver.pos.x-recipient.pos.x,giver.pos.z-player.pos.z);
  if(test.floor)apple.pos.set(test.floor, .48, 1.72);
  if(test.distant){
    player.pos.set(-1.5,0,-3.63);
    giver.pos.set(.3+test.offset,0,-2.1);
    recipient.pos.set(-1.6,0,-2.52);
    apple.pos.set(3.43+test.offset*.2,.35,4.74);
  }
  for(const a of people) {
    if(!canStand(a,a.pos.x,a.pos.z))throw Error('Invalid trial layout '+a.name);
    body.pose(a,0);
  }
  for(let i=0;i<90;i++)advance(1/60);
  const observe = () => {
    scene.updateMatrixWorld();
    for(const a of sims)body.sense(a);
  };
  observe();
  if(people.some(a => grips(a).length))throw Error('Room reset left a grip');
  if(test.floor && apple.pos.y>.2)throw Error('Floor apple did not settle');
  const initial = {positions:where(),hands:hands(),skills:sims.map(a=>a.motor.status().version),
    sight:Object.fromEntries(sims.map(a=>[a.name,Object.keys(a.sight)]))};
  const start=performance.now();
  const events=[], decisions=[], calls=[], errors=[];
  const pending = new Set();
  let frame=0, active=false, reason='', idle=0, since=0, phase='setup';
  const markers={}, note=(kind,detail={})=>events.push({frame,phase,kind,...detail});
  const mark=(key,detail={})=>{
    if(key in markers)return;
    markers[key]=frame; idle=0;note(key,detail);
  };
  let beforeMain, correctionAt=null, busyMet=null, busyItem=null;
  let sharedTicks=0, solo=0, maxSolo=0, drops=0, prior='', earlySupport=false;
  const say=(text,stage)=>{
    phase=stage;
    note('chat',{text,hands:hands()});
    command({type:'chat',text,to:''});
  };
  const abort = message => { errors.push(String(message).slice(0,240)); reason='infrastructure'; };
  world.request = async (path,data,signal) => {
    if(path!=='/api/think'||data.invitation)throw Error('Unexpected request or lab shortcut');
    const row={frame,phase,who:data.name,mode:data.mode};
    calls.push(row);
    const p=window.decideReal(data);
    pending.add(p);
    try {
      const ret=await p;
      row.ms=ret.ms;row.aborted=signal.aborted;
      if(ret.error)throw Error(ret.error);
      row.choice=ret.value.action;
      if(ret.value.decision)row.decision=ret.value.decision;
      if(ret.value.rejected)row.rejected=ret.value.rejected;
      return ret.value;
    } catch(e){abort(e.message);throw e;}
    finally {pending.delete(p);}
  };
  const execute=world.act;
  world.act = (a,action) => {
    const row={frame,phase,who:a.name,action,held:grips(a).map(h=>h.holding)};
    decisions.push(row);
    if(active){
      if(a===giver)idle++;
      if(a===giver&&action.type==='approach'&&action.target==='You')mark('approach');
      if(a===giver&&action.type==='pickup'&&action.target==='apple')mark('pickupChoice');
      if(a===giver&&action.type==='offer'&&action.target===recipient.name)mark('offerAttempt',{action});
    }
    const result=execute.call(world,a,action);
    if(active&&['offer','accept','decline'].includes(action.type)){
      const x=exchange.status();
      row.applied=result===true;
      row.exchangeCode=x?.code;
      if(a===giver&&action.type==='offer'&&action.target===recipient.name&&action.item==='apple'){
        if(row.applied&&support(a))mark('offer',{action});
        else if(x?.code==='unheard')mark('unheard');
        else if(x?.code==='busy')mark('offerBusy',{reason:x.status});
      }
      if(a===recipient&&action.target===giver.name&&action.item==='apple'&&row.applied&&markers.offer!=null){
        if(action.type==='accept')mark('accept',{action});
        if(action.type==='decline')mark('decline',{action});
      }
    }
    return result;
  };
  for(const a of sims){
    const outcome=a.brain.outcome;
    a.brain.outcome=(text,ok,kind,code)=>{
      note('outcome',{who:a.name,text,ok,action:kind});
      if(active&&a===giver&&kind==='approach'&&ok&&a.nav.active===false&&
         a.sight.You&&dist(a,player)<1.54&&markers.approach!=null&&/Near You\b/.test(text))
        mark('arrived',{metres:r(dist(a,player))});
      return outcome.call(a.brain,text,ok,kind,code);
    };
  }
  function sample(){
    const g=support(giver), b=support(recipient), external=support(player);
    const held=(g?'G':'')+(b?'R':'')+(external?'P':'');
    if(held!==prior){
      if(prior&&!held)drops++;
      note('support',{held,point:apple.pos.toArray().map(r)});
      prior=held;
    }
    if(!active)return;
    if(g){
      if(markers.arrived==null)earlySupport=true;
      mark('picked',{metres:r(dist(giver,player))});
    }
    if(g?.shared===recipient.name&&b?.shared===giver.name){
      if(markers.accept==null)earlySupport=true;
      sharedTicks++;mark('shared');
    }
    if(held==='R'&&markers.shared!=null){
      maxSolo=Math.max(maxSolo,++solo);
      if(solo===60)mark('sole60');
    } else solo=0;
  }
  function begin(){
    active=true;since=frame;idle=0;
    beforeMain={frame,positions:where(),hands:hands(),playerDistance:r(dist(giver,player)),
      visible:Object.keys(giver.sight)};
    if(test.busy){busyItem=grips(recipient)[0]?.holding||null;busyMet=busyItem==='pen';}
    if(test.correction)correctionAt=frame;
    say(test.text,test.correction?'correction':'request');
  }
  if(test.busy)say(test.busy,'busy');
  else if(test.correction)say(test.correction,'initial');
  else begin();
  // An accelerated physics test, not a real-time benchmark. Both minds keep their
  // native scheduler. Wait for concurrent model replies with the room clock frozen.
  while(!reason){
    if((performance.now()-start)/1000>limits.wall){reason='wall-timeout';break;}
    if(!active&&((test.correction&&frame>=24)||
       (test.busy&&(frame>=60*24||grips(recipient).length&&!recipient.task))))begin();
    if(active&&frame-since>=limits.seconds*60){reason='sim-timeout';break;}
    if(frame%9===0)observe();
    for(const a of sims)a.brain.tick();
    if(pending.size){
      await Promise.allSettled([...pending]);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(reason)break;
    }
    advance(1/60);frame++;sample();
    const x=exchange.status();
    if(markers.sole60!=null&&x?.ok&&!x.active){reason='transfer-complete';break;}
    if(markers.decline!=null){reason='recipient-declined';break;}
    if(active&&idle>=limits.idle&&!giver.task&&!x?.active){reason='no-progress';break;}
    if(calls.length>=limits.calls&&!x?.active){reason='decision-budget';break;}
  }
  const order=['approach','arrived','picked','offer','accept','shared','sole60'];
  const missing=order.filter(k=>markers[k]==null);
  const ordered=!missing.length&&order.every((k,i)=>!i||markers[k]>=markers[order[i-1]]);
  const final=exchange.status();
  const complete=reason==='transfer-complete'&&ordered&&!earlySupport&&busyMet!==false&&
    !support(giver)&&!!support(recipient)&&!support(player);
  return {initial,beforeMain,busyMet,busyItem,correctionAt,events,calls,decisions,markers,
    sharedTicks,maxSolo,drops,ordered,missing,earlySupport,reason,complete,errors,
    frame,seconds:r((frame-since)/60),wall:r((performance.now()-start)/1000),
    final:{exchange:final,hands:hands(),positions:where(),
      expired:sims.map(a=>a.brain.snapshot(false).expired)}};
}
