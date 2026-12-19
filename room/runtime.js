import {navigation} from './navigate.js';
import {createExchange} from './exchange.js';
import {createStudy} from './study.js';
import { createMind, distance, hearingRange } from './mind.js';
import { createMotor } from './motor.js';
import { createBody } from './body.js';
import {profile,perceived} from './profiles.js';
import {syncRoles} from './roleMemory.js';
import {createEvolution} from './evolution.js';
import {applyPractice,rollbackPractice} from './athletics.js';

const channels=['left','right'];
const copy=v=>structuredClone(v);
import {fixture} from './fixtures.js';
const fields=['angle','pitch','neck','stride','swing','posture','joints','adjustment','kick','distance','velocity','motion','aim','tilt','block','path','challengeMove','flight','practice'];
export function runtime(env){
  const {people,sims,player,physical,step,scene,capture,release,station}=env;
  const key=window.__SIM_ENGINE;
  const solo=key&&window.__SIM_SOLO||null;
  const residents=solo?sims.filter(a=>a.name===solo):sims;
  let loadedFixture=null;
  function isolate(){
    if(!solo)return;
    const peer=sims.find(a=>a.name!==solo);
    peer.pos.set(100,.016,100);peer.person.visible=false;
    peer.brain.suspend();body.pose(peer,0);
  }
  let now=0,session=0,rate=1,assist=false,ws,playing=false,save=true,ink=-1,scan=0;
  let actual=0,log=[],serial=0,localAt=-1,sendAt=0,dirty=false,started=performance.now();
  let nextSave=0,frameAt=0,measuredAt=0,measuredTime=0,changed=0;
  const clock=()=>now;
  // A challenge sends requests only. The residents can pick any action or refuse.
  let challenge=null,watching=true;
  function invite(i,erase=false){
    const a=sims[i],skill=erase?'erase_ink':'draw_circle';
    const msg=a.name+(erase?', would you take the eraser and erase the blue circle on the whiteboard?':
      ', would you find and grab the pen and draw one circle on the whiteboard?');
    challenge={name:a.name,asked:now,skill};
    say('You',msg,a.name,'Board challenge');
    a.brain.listen(player,msg,true,true,skill);
    save=true;
  }
  function progress(){
    if(!challenge)return;
    const a=sims.find(p=>p.name===challenge.name),s=a.study.status();
    if(s?.active){challenge.accepted=true;return;}
    if(challenge.accepted){
      challenge=null;
      const peer=sims.find(p=>p!==a);
      if(s.status==='Blue ink seen'&&!peer.task)invite(sims.indexOf(peer),true);
      save=true;
    }else if(now-challenge.asked>15){
      a.brain.cancelInvitation();
      world.notice(a.name+' did not start the board challenge.');
      challenge=null;
    }
  }
  const body=createBody({...env,clock,assist:()=>assist});
  const send=data=>{
    if(ws?.readyState!==1)return false;
    ws.send(JSON.stringify(data));return true;
  };
  const say=(from,text,to='',meta='')=>{
    log.push({from,text,to,meta,id:++serial,at:now});save=true;
  };
  const world={clock,send,release,sims,act(a,c){
      a.evolution?.choice(c);
      if(c.type==='wait'||c.type==='look')return body.act(a,c);
      station.cancel(a);
      if(a.challengeMove||channels.some(side=>a.hands?.[side]?.releaseMotion))body.halt(a);
      if(['offer','accept','decline'].includes(c.type)){
        if(challenge){
          a.brain.outcome('Busy · finish the active task first.',false,c.type);
          return false;
        }
        return exchange.act(a,c);
      }
      // A replacement approach already closed its predecessor in the mind.
      // Do not attribute that interruption to the new attempt.
      if(c.type!=='wait'&&c.type!=='approach')a.nav.end('Interrupted by another choice.');
      if(c.type==='offer_apple'&&challenge){
        a.brain.outcome('Board invitation still active.',false,'offer_apple');return;
      }
      if(c.type==='offer_apple'||c.type==='receive_apple'){
        if(c.type==='offer_apple')a.study.finish('Interrupted');
        return exchange.act(a,c.type);
      }
      if(exchange.busy(a)&&c.type!=='wait')exchange.finish('Interrupted by '+a.name+'.');
      a.study.finish('Interrupted');
      if(c.type==='draw_circle'||c.type==='erase_ink')
        return a.study.start(null,null,c.type,challenge?.name===a.name&&challenge.skill===c.type);
      if(c.type==='pickup')return a.study.start(c.target);
      if(c.type==='approach')return a.nav.start(c.target,c.forConversation);
      if(c.type==='press_button')return station.press(a,c.side,body);
      return body.act(a,c);
    },capture,paused:false,connected:false,
    offerFor:a=>exchange.sensedOffer(a),
    handling:a=>exchange.busy(a)&&exchange.status()?.mode==='ordinary',
    coordinating:a=>exchange.coordination(a),
    withdraw(a){
      if(world.handling(a))exchange.finish(a.name+' withdrew from the handoff.',false,'withdrawn');
    },
    onAnswer(a,action){
      exchange.answer(a,action);
      if(challenge?.name===a.name&&action?.type!==challenge.skill){
        challenge=null;save=true;world.notice(a.name+' chose another action.');
      }
    },
    senses:a=>{
      body.sense(a);
      const info=perceived(a,body.senses(a)),partner=sims.find(p=>p!==a);
      info.sensedOffer=exchange.sensedOffer(a);
      info.coordination=exchange.coordination(a);
      info.console=station.read(a);
      if(a.study.active)info.activity=a.study.status().status;
      else if(a.nav.active)info.activity='Navigating';
      else if(exchange.busy(a))info.activity='Handing over';
      if(challenge&&challenge.name!==a.name){
        info.sharedBoard=challenge.name+' has the current turn at the board';
        if(challenge.skill==='erase_ink')info.sharedBoard+='. Your drawing turn finished. Your partner is trying to clear the ink.';
      }
      else if(partner&&a.sight[partner.name]&&partner.study.active&&partner.study.status().skill!=='pickup')
        info.sharedBoard=partner.name+' is working at the board';
      return info;
    },
    notice:text=>say('SIM',text),
    slowForSenses(){
      if(rate===2){
        rate=1;
        say('SIM','Returned to 1× because a decision took over 3.5 seconds of room time.');
      }
    },
    emit(a,text,secret,react,idle,depth){
      if(secret)return say(a.name,text,a.name);
      a.speakingUntil=now+Math.min(4,.09*text.length);
      if(distance(a,player)<=hearingRange)say(a.name,text);
      const other=sims.find(b=>b!==a);
      if(!solo)other.brain.listen(a,text,false,react,false,idle,undefined,depth);
    },
    async request(path,data,signal){
      const res=await fetch(path,{method:'POST',body:JSON.stringify(data),signal,
        headers:{'Content-Type':'application/json','X-Engine':key}});
      if(res.status===202)throw Error('Resident is busy');
      if(!res.ok)throw Error((await res.json().catch(()=>null))?.error||'Model offline');
      return res.json();
    },
    playerChanged(){dirty=true;localAt=performance.now();},
    updatePlayer(){
      if(dirty && performance.now()-sendAt>24){
        send({type:'player',x:player.pos.x,z:player.pos.z,angle:player.angle,pitch:player.pitch,session});
        sendAt=performance.now();dirty=false;
      }
      body.pose(player,0);
    }
  };
  for(const a of people){
    body.pose(a,0);
    if(a.human)continue;
    const alias=window.__SIM_MODELS?.[a.name];
    a.profile=profile(alias?{thinking:alias,vision:alias}:{});a.revision=0;
    if(key){
      a.physical=physical;
      a.motor=createMotor(a);
      a.study=createStudy(env,body,a);
      a.nav=navigation(a,body,env,clock);
      a.brain=createMind(a,sims.find(b=>b!==a),world);
    }else a.brain={status:'Connecting',history:[]};
  }
  const exchange=createExchange(env,body,world);
  const useProfile=(a,next)=>{
    a.brain.cancel();
    a.profile=next;a.revision++;
    if(world.paused)a.brain.suspend();
    save=true;
  };
  if(key)for(const a of sims)a.evolution=createEvolution(a,clock,{
    models:()=>({thinking:a.profile.thinking,vision:a.profile.vision}),
    rig:()=>[a.bodyVersion||'articulated-hand-v1',a.visualVersion||'classic'].join('/'),
    busy:()=>exchange.busy(a),
    apply:models=>useProfile(a,profile({...a.profile,...models}))
  });
  function snapshot(full){
    const payload={type:full?'full':'frame',roleVersion:1,solo,loadedFixture,session,now,challenge,exchange:exchange.status(),paused:world.paused,rate,actual,assist,serial,
      log:full?log:log.slice(-5),physics:physical.snapshot(full||ink!==physical.inkVersion),station:station.state(),
      people:people.map(a=>{
        const state={owner:a.name,x:a.pos.x,y:a.pos.y,z:a.pos.z,hands:physical.state(a)};
        for(const k of fields)state[k]=a[k];
        if(full)state.target=a.hands;
        if(!a.human){
          state.brain=a.brain.snapshot(full,true);
          Object.assign(state,{profile:a.profile,revision:a.revision,profileResult:a.profileResult,
            evolution:a.evolution.snapshot(full),rig:a.visualVersion||'classic'});
          state.brain.busy=a.brain.busy;
          if(full||a.published!==a.lastEye){state.image=a.lastEye||null;a.published=a.lastEye;}
          state.online=a.online;
          state.study=a.study.status();state.motor=a.motor.status();
          if(full){state.skill=a.motor.save();state.navigation=a.nav.save();}
          state.senses=perceived(a,body.senses(a));
          state.senses.sensedOffer=exchange.sensedOffer(a);
          state.senses.coordination=exchange.coordination(a);
          state.senses.console=station.read(a);
        }
        return state;
      })};
    ink=physical.inkVersion;
    return payload;
  }
  function load(f){
    const full=f.type==='full',before=session;
    // Legacy snapshots predate owner labels. Recognize only their original roster.
    const named=f.people.some(p=>p.owner||p.brain?.owner);
    const roster=people.map((a,i)=>named?f.people.find(p=>(p.owner||p.brain?.owner)===a.name):f.people[i]);
    if(roster.some(p=>!p)||new Set(roster).size!==people.length||f.people.length!==people.length)
      throw new Error('Incompatible room roster');
    now=f.now;world.paused=f.paused;rate=f.rate;assist=f.assist;actual=f.actual;
    session=f.session;serial=f.serial;
    if(before!==session){release();localAt=-1;dirty=false;}
    log=full?f.log:log.concat(f.log.filter(m=>m.id>(log.at(-1)?.id||0)));
    physical.restore(f.physics);
    station.restore(f.station);
    people.forEach((a,i)=>{
      const s=roster[i];
      if(f.solo&&!a.human&&a.name!==f.solo)a.person.visible=false;
      if(!key&&a.human&&localAt>0&&performance.now()-localAt<120)return;
      a.pos.set(s.x,s.y??.016,s.z);
      for(const k of fields)a[k]=s[k];
      a.hands={};
      for(const side of channels)a.hands[side]=copy(s.hands[side]);
      if(key&&a.challengeMove?.type==='grip_bars')for(const side of channels){
        a.sensation[side].onRail=!!s.hands[side].onRail;
        a.sensation[side].underRail=!!s.hands[side].underRail;
      }
      body.pose(a,0);
      if(key)a.hands=s.target;
      if(a.human)return;
      a.profile=profile(s.profile);a.revision=s.revision||0;a.profileResult=s.profileResult;
      const alias=window.__SIM_MODELS?.[a.name];
      if(alias&&!f.roleVersion&&a.profile.thinking==='egg-awareness'&&a.profile.vision==='egg-awareness'){
        a.profile=profile({...a.profile,thinking:alias,vision:alias});a.revision++;
      }
      if(key){
        a.nav.restore(s.navigation);a.task=!!(a.nav.active||a.challengeMove||a.flight);
        a.motor.load(s.skill);a.study.restore(s.study);a.brain.restore(s.brain);a.lastEye=s.image||null;
        a.footstep=a.distance;a.lastVersion=a.motor.status().version;
        a.evolution.restore(s.evolution);
        if(world.paused)a.brain.suspend();
      }else{
        const h=a.brain.history,b=s.brain;
        const episodes=!full&&a.evolution?.owner===a.name?a.evolution.episodes:s.evolution?.episodes;
        a.evolution={...s.evolution,episodes};
        if(!full && h.length>=b.history.length){
          const head=h.slice(0,Math.max(0,b.historyCount-b.history.length));
          b.history=head.concat(b.history);
        }
        if(!full)b.visuals=a.brain.visuals||[];
        if('image' in s)a.image=s.image;
        a.study=s.study;a.brain=b;a.senses=s.senses;a.motor=s.motor;a.online=s.online;a.caption=b.caption;
      }
    });
    if(key){
      scene.updateMatrixWorld();
      for(const a of sims)body.sense(a);
    }
    if(!key){
      Object.assign(world,{connected:true,actual,assist,rate,log,session});
      world.onFrame?.(f);
    }
  }
  function reset(scope,c={}){
    const all=scope==='all';
    if(!['room','minds','skills','all'].includes(scope))return;
    challenge=null;
    exchange.reset();
    session++;changed=performance.now();
    if(all){now=0;rate=1;assist=false;measuredTime=0;measuredAt=performance.now();}
    for(const a of sims){
      a.nav.end('Reset');a.study.reset();a.brain.cancelInvitation();a.brain.cancel();a.motor.interrupt();body.halt(a);a.task=false;a.reaching=false;a.manualActiveUntil=0;a.reportAt=0;a.feedback=undefined;
      if(all||scope==='skills'){a.motor.reset();a.practice=null;}
      if(all||scope==='room'){a.challengeMove=null;a.flight=null;}
      a.evolution.reset(scope);
      if(all||scope==='minds')a.brain.reset();
      else a.brain.clearObjectives();
      if(all||scope==='room')a.brain.roomReset();
      if(world.paused)a.brain.suspend();else a.brain.refresh();
    }
    if(all||scope==='minds'){log=[];serial=0;}
    if(all||scope==='room'){
      physical.reset();station.restore();people.forEach(body.home);
      for(const item of env.objects){item.prevY=null;item.fall=0;item.noiseAt=0;}
      loadedFixture=solo&&c.fixture&&fixture(env,c.fixture,c.variation,solo)?[c.fixture,c.variation]:null;
      isolate();
      people.forEach(a=>body.pose(a,0));scan=0;
    }
    scene.updateMatrixWorld();
    for(const a of sims)body.sense(a);
    save=true;
  }
  function practice(a){
    if(!a||a.motor.status().phase!=='Idle')return;
    const stamp=session;
    a.motor.practice().then(()=>{if(stamp===session)save=true;})
      .catch(e=>world.notice(a.name+' practice error · '+e.message));
  }
  function command(c){
    if(c.type==='restore'){
      if(c.state){
        exchange.reset();
        load(c.state);
        if(c.state.exchange?.mode==='ordinary')exchange.restore(c.state.exchange);
        else if(c.state.exchange?.active){
          for(const p of sims){p.brain.cancelInvitation('handoff');body.halt(p);p.task=false;}
          world.notice('Handoff interrupted by engine restart.');
        }
      }
      if(!c.state&&window.__SIM_GRIPS)for(const a of residents){
        const skill=window.__SIM_GRIPS.find(g=>g.owner===a.name);
        if(!a.motor.load(skill))world.notice(a.name+' · No compatible grip policy');
      }
      isolate();
      // A new room may start with reviewed settings. Restored saves always
      // keep their own practice, including an intentional rollback.
      if(!c.state)for(const a of residents){
        const report=window.__SIM_MOVEMENT?.[a.name];
        if(report){
          const result=applyPractice(a,report);
          if(!result.ok)world.notice(a.name+' · Movement settings unchanged · '+result.reason);
        }
      }
      playing=true;save=true;started=performance.now();
      measuredAt=started;measuredTime=now;return;
    }
    if(c.type==='resumeEngine'){playing=true;started=performance.now();return;}
    if(!playing)return;
    if(c.type==='checkpoint'){
      if(send({type:'checkpoint',state:snapshot(true)}))playing=false;
      return;
    }
    if(c.type==='rollbackMovement'||c.type==='applyMovement'){
      const a=residents.find(person=>person.name===c.name);
      if(!a)return;
      const revert=c.type==='rollbackMovement';
      const review=revert?rollbackPractice(a):applyPractice(a,window.__SIM_MOVEMENT?.[a.name]);
      world.notice(a.name+' · '+(review.ok?(revert?'Prior movement restored':'Verified movement applied'):review.reason));
      save=true;return;
    }
    if(c.type==='candidate'){
      sims.find(a=>a.name===c.name)?.evolution?.review(c.report);save=true;return;
    }
    if(c.type==='profile'){
      const a=sims.find(s=>s.name===c.name);
      if(!a||typeof c.request!=='string'||c.request.length>50)return;
      try{
        if(c.revision!==a.revision)throw Error('Settings changed. Reopen this tab and try again.');
        const update=profile(c.settings);
        if([update.thinking,update.vision].some(id=>id.startsWith('evolution-')&&id!=='evolution-'+a.name.toLowerCase()))
          throw Error('This model belongs to the other resident.');
        const modelsChanged=update.thinking!==a.profile.thinking||update.vision!==a.profile.vision;
        if(modelsChanged){
          profile(update,c.catalog||{});
          if(exchange.busy(a)||a.task||channels.some(side=>a.sensation[side].holding))
            throw Error('Switch models between actions with hands free.');
        }
        useProfile(a,update);
        a.profileResult={request:c.request,ok:true,message:'Applied to '+a.name};
      }catch(e){a.profileResult={request:c.request,ok:false,message:e.message};}
      save=true;return;
    }
    if(c.type==='audience'){watching=c.value;return;}
    if(c.type==='join'){watching=true;save=true;return;}
    if(c.type==='saveError'){if(log.at(-1)?.text!=='Save failed')world.notice('Save failed');return;}
    if(solo&&(['challenge','inviteOffer'].includes(c.type)||(c.to&&c.to!==solo)))return;
    if(c.type==='reset'){
      if(solo&&c.fresh&&c.scope==='room')reset('minds');
      return reset(c.scope,c);
    }
    if(c.type==='stopStudy'){
      exchange.finish('Stopped.');
      for(const a of sims){
        a.brain.cancelInvitation?.();
        a.nav.end('Stopped');a.study.finish('Stopped');
      }
      challenge=null;save=true;return;
    }
    if(c.type==='pause'){
      world.paused=!!c.value;save=true;
      for(const a of residents)world.paused?a.brain.suspend():a.brain.refresh();
    }
    if(c.type==='assist'){assist=!!c.value;save=true;}
    if(c.type==='speed'){rate=c.value===2?2:1;save=true;}
    if(c.type==='practice')practice(sims.find(s=>s.name===c.name));
    if(world.paused)return;
    if(c.type==='inviteOffer'&&!challenge&&!exchange.status()?.active&&!sims.some(a=>a.study.active)){
      const giver=sims.find(a=>a.name===c.name);
      if(!giver||sims.some(a=>!a.motor.status().version||a.sensation.left.grip||a.sensation.right.grip))return;
      const msg=giver.name+', would you like to try the apple handoff exercise with '+sims.find(a=>a!==giver).name+'?';
      say('You',msg,giver.name,'Handoff exercise');
      giver.brain.listen(player,msg,true,true,'offer_apple');
      return;
    }
    if(c.type==='challenge'&&!challenge&&!exchange.status()?.active&&!sims.some(a=>a.study.active)){
      if(sims.some(a=>!a.motor.status().version||a.sensation.left.grip||a.sensation.right.grip)){
        world.notice('Board challenge needs two learned grips and free hands.');
      }else invite(c.drawer===sims[1].name?1:0);
      return;
    }
    if(c.type==='player'&&c.session===session&&[c.x,c.z,c.angle,c.pitch].every(Number.isFinite)){
      const dx=c.x-player.pos.x,dz=c.z-player.pos.z;
      const k=Math.min(1,.23/(Math.hypot(dx,dz)||1));
      step(player,dx*k,dz*k);
      player.velocity=Math.hypot(dx,dz)>.001?1:0;
      changed=performance.now();player.angle=c.angle;player.pitch=c.pitch;
    }
    if(c.type==='chat'&&typeof c.text==='string'&&c.text.trim()){
      const msg=c.text.trim().slice(0,340);
      const listeners=residents.filter(a=>c.to?c.to===a.name:distance(a,player)<=a.profile.hearingRange);
      if(c.to&&!listeners.length)return;
      say('You',msg,c.to||'',c.to?'':listeners.length+' in range');
      for(const a of listeners)a.brain.listen(player,msg,!!c.to,true);
    }
  }
  function connect(){
    const link=ws=new WebSocket('ws://'+location.host+'/sync');
    link.onopen=()=>send(key?{type:'engine',key}:{type:'viewer'});
    link.onmessage=e=>{
      const data=JSON.parse(e.data);
      if(key)command(data);
      else if(data.type==='offloaded')window.dispatchEvent(new Event('room-offloaded'));
      else if(data.type==='offline')world.connected=false;
      else load(data);
    };
    link.onclose=()=>{world.connected=false;playing=false;setTimeout(connect,1200);};
  }
  function advance(dt){
    now+=dt;
    if(performance.now()-changed>90)player.velocity=0;
    exchange.tick();
    for(const a of sims){a.study.tick();a.nav.tick();body.advance(a,dt);}
    for(const a of people){
      body.pose(a,dt);
      if(a.distance-a.footstep>.74){
        a.footstep=a.distance;
        for(const b of sims)if(b!==a)b.brain.sound(a,'Footsteps');
      }
    }
    physical.tick(dt);
    station.step(sims,dt);
    for(const a of sims){
      a.evolution.observe();
      a.brain.observe({...perceived(a,a.sensation),blocked:a.block?.limb});
      if(!a.carry||a.study.active||exchange.busy(a))continue;
      const {key}=a.carry;
      // Loss of load is evidence. Only a new model choice may start another grasp.
      if(!channels.some(side=>a.sensation[side].holding===key)){
        a.carry=null;
        if(a.motion){
          if(a.nav.active)a.nav.end('Grip lost during approach · '+key);
          const note='Grip lost during walk · '+key;
          body.halt(a);a.brain.event(note);a.brain.outcome(note,false,'walk');
        }
      }else if(!a.motion)a.carry=null;
    }
    progress();
    for(const item of env.objects){
      if(!item.movable)continue;
      if(item.pocket){item.prevY=item.pos.y;item.fall=0;continue;}
      const y=item.pos.y;
      const fall=(item.prevY-y)/dt;
      if(item.fall>.45&&fall<item.fall*.22&&now>(item.noiseAt||0)){
        const type={ball:'Rubber bounce',apple:'Soft thump',pen:'Light clack',eraser:'Dull tap',spray:'Metal clank'}[item.key];
        for(const a of sims)a.brain.sound(item,type||'Impact',Math.min(7,1.6+item.fall));
        item.noiseAt=now+.18;
      }
      item.fall=fall;item.prevY=y;
    }
    for(const a of sims){
      const s=perceived(a,a.sensation);
      const contact=[...new Set(s.contacts.map(c=>c.part+' on '+c.material))].sort().join(', ');
      const feedback=contact+' '+channels.filter(side=>s[side].grip).join(' ');
      if(feedback!==a.feedback&&now>=(a.reportAt||0)){
        if(a.feedback!==undefined||contact)a.brain.event((contact||'Contact released')+
          channels.filter(side=>s[side].grip).map(side=>' · '+side+' grip').join(''));
        a.feedback=feedback;a.reportAt=now+.2;
      }
      const active=a.motor.status().active;
      if(a.reaching&&!active){
        const result=a.motor.status().last;
        a.brain.event('Reach ended · '+result);
        a.brain.outcome(result,result==='Grip sensed'||result==='Target touched','reach');
      }
      if(a.lastVersion!==a.motor.status().version){a.lastVersion=a.motor.status().version;save=true;}
      a.reaching=active;
      a.task=!!(a.challengeMove||a.flight||a.nav.active||exchange.busy(a)||a.study.active||a.motion||a.path||a.kick||active||
        channels.some(side=>a.hands?.[side]?.releaseMotion)||performance.now()<a.manualActiveUntil);
    }
  }
  let accumulator=0;
  function tick(){
    const at=performance.now();
    if(!playing||ws.readyState!==1)return;
    const elapsed=(at-started)/1000;
    started=at;
    if(!world.paused){
      const sync=syncRoles(residents,now);
      if(sync==='compressed'){
        // Both brains are idle. Skip this physics tick and publish the four
        // updated histories together. The next tick cannot catch up this pause.
        save=true;started=performance.now();return;
      }
      accumulator=Math.min(.35,accumulator+elapsed*rate);
      while(accumulator>=1/60){advance(1/60);accumulator-=1/60;}
      if(now>=scan){
        scene.updateMatrixWorld();
        for(const a of sims){
          body.sense(a);
          if(a.nav.active||a.study.active||exchange.busy(a))a.lastEye=capture(a);
        }
        scan=now+.14;
      }
      if(sync==='ready')for(const a of residents){
        a.brain.tick();
        if(a.brain.experienceRevision!==a.lastExperience){
          a.lastExperience=a.brain.experienceRevision; save=true;
        }
      }
    }
    if(at-measuredAt>=1500){
      actual=Math.round((now-measuredTime)*100000/(at-measuredAt))/100;
      measuredAt=at;measuredTime=now;
    }
    if((save||at>=nextSave||(watching&&at>=frameAt))&&ws.bufferedAmount<2e6){
      const full=save||at>=nextSave;
      send(snapshot(full));
      if(full){nextSave=at+4000;save=false;}
      frameAt=at+(world.paused?200:60);
    }
  }
  connect();
  if(key)setInterval(tick,8);
  return world;
}
