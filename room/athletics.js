import {MathUtils} from 'three';
import {gestureHand} from './hands.js';
import {FLOOR,RISE,RUN,LEVELS,level} from './arena.js';
const {clamp}=MathUtils;
const sides=['left','right'];
const gesture=t=>['salute','wave','point'].includes(t);
const target={grip_bars:'bars',climb:'steps',push:'crate'};
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const smooth=x=>MathUtils.smoothstep(x,0,1);
const round=n=>Math.round(n*100)/100;
const copy=h=>({...h,fingers:[...h.fingers]});
const G=9.81;
export const athleticAction=t=>gesture(t)||Object.hasOwn(target,t)||t==='jump';

export function athletics({objects,physical,step}){
  const {steps,bars,crate}=Object.fromEntries(objects.filter(o=>o.arena).map(o=>[o.key,o]));
  const floor=p=>level(steps,p.x,p.z);
  const grounded=a=>!a.flight&&Math.abs(a.pos.y-floor(a.pos))<.006;
  function nearby(a){
    return [crate,bars,steps].filter(o=>o&&a.sight?.[o.key]&&
      Math.hypot(o.pos.x-a.pos.x,o.pos.z-a.pos.z)<=1.96).map(o=>o.key);
  }
  function senses(a){
    const m=a.challengeMove;
    return {active:m?.type||null,grounded:grounded(a),lift:round(a.pos.y-FLOOR),
      supportN:Math.round(m?.supportN||0),nearby:nearby(a),last:a.practice?.last||null};
  }
  function report(a,type,text,ok){
    (a.practice??={}).last=text;
    a.brain?.event?.(text);a.brain?.outcome?.(text,ok,type);
    return ok;
  }
  function finish(a,text,ok=false,record=true){
    const m=a.challengeMove;
    if(!m)return;
    for(const [side,h] of Object.entries(m.restore))a.hands[side]=copy(h);
    a.flex=null;a.challengeMove=null;
    if(m.type==='climb'&&a.pos.y<floor(a.pos))a.pos.y=floor(a.pos);
    if(m.type==='grip_bars'&&a.pos.y>floor(a.pos)+.001)a.flight={vy:m.vy||0};
    if(record){
      // Only completed physical trials change the next attempt. Keep measured
      // error by person and skill. No random pass chance or trial counter gate.
      const p=a.practice??={},stats=p[m.type]??={};
      stats.attempts??=0;stats.passed??=0;
      stats.attempts++;if(ok)stats.passed++;
      if(m.type==='push'){
        stats.distance=round(m.distance||0);
        stats.reach=clamp(m.reach+(.82-(m.force||0)/92)*.012,.49,.55);
      }else if(m.type==='jump'){
        stats.height=round(m.peak);
        stats.launch=clamp(m.launch+(.30-m.peak)*1.25,2.1,2.52);
      }else if(m.type==='climb'){
        stats.rise=round(a.pos.y-m.base);
        stats.period=clamp(m.period+(ok?-.035:.1),.76,1.28);
      }else if(m.type==='grip_bars'){
        stats.support=round(m.loaded);
        stats.gripHeight=clamp(m.gripHeight+(m.rail?0:-.002),-.004,.004);
        stats.settle=clamp(m.settle+(ok?-.04:.09),.38,.95);
      }else{
        stats.tracked=round(m.tracked);
        stats.prepare=clamp(m.prepare+(ok?-.04:.08),.59,1.18);
      }
    }
    report(a,m.type,text,ok);
  }
  const cancel=a=>finish(a,'Interrupted '+a.challengeMove?.type+'.',false,false);
  function start(a,type){
    const fail=text=>report(a,type,text,false);
    if(a.posture!=='stand'||!grounded(a))return fail('Stand with feet supported first.');
    const key=target[type];
    if(key&&!nearby(a).includes(key))return fail('Get closer and look at the '+key+' first.');
    if(key&&a.pos.y>FLOOR+.01)return fail('Step down to the floor first.');
    const free=sides.filter(s=>!a.sensation[s].grip&&!a.sensation[s].holding);
    if(gesture(type)&&!free.length)return fail('Both hands are occupied.');
    if((type==='push'||type==='grip_bars')&&free.length<2)return fail('Both hands need to be free.');
    const use=gesture(type)?[free.at(-1)]:type==='grip_bars'||type==='push'?sides:[];
    const stats=a.practice?.[type]||{};
    const m=a.challengeMove={type,t:0,age:0,base:a.pos.y,restore:{},points:[],side:use[0],
      tracked:0,prepare:stats.prepare??.85,period:stats.period??1.02,peak:0,launch:stats.launch??2.26,
      vy:0,loaded:0,settle:stats.settle??.68,gripHeight:stats.gripHeight??0,
      reach:stats.reach??.505,force:0,pressed:0};
    for(const side of use)m.restore[side]=copy(a.hands[side]);
    const pt=(x,z)=>m.points.push({x,z});
    if(type==='climb'){
      const {x,z}=steps.pos,edge=z+steps.size.z*.5;
      const sign=a.pos.x<x?-1:1;
      if(a.pos.z<edge+.18){
        const around=x+sign*(steps.size.x*.5+.43);
        if(a.pos.z<z)pt(around,z-steps.size.z*.5-.42);
        pt(around,edge+.43);
      }
      pt(x,edge+RUN/2);m.angle=Math.PI;m.startZ=edge+RUN/2;
    }else if(type==='grip_bars'){
      const {x,z}=bars.pos,side=a.pos.z>z?1:-1;
      if(Math.abs(a.pos.x-x)>.06){
        const entrance=z+side*1.46;
        if(Math.abs(a.pos.z-z)<1.42)pt(a.pos.x,entrance);
        pt(x,entrance);
      }
      pt(x,z+.29*side);m.angle=side>0?Math.PI:0;
    }else if(type==='push'){
      const {x,z}=crate.pos,dx=a.pos.x-x,dz=a.pos.z-z;
      const front=Math.abs(dz)-.40>=Math.abs(dx)-.76;
      m.nx=front?0:dx>0?-1:1;m.nz=front?(dz>0?-1:1):0;
      m.angle=Math.atan2(m.nx,m.nz);
      m.startX=x;m.startZ=z;
      pt(x+(front?clamp(dx,-.47,.47):-m.nx*1.39),z+(front?-m.nz*1.03:clamp(dz,-.12,.12)));
    }
    a.task=true;
    return true;
  }

  function position(a,m,dt){
    const p=m.points[0];
    if(p){
      const x=p.x-a.pos.x,z=p.z-a.pos.z,n=Math.hypot(x,z);
      if(n<.0001){m.points.shift();return false;}
      const amount=Math.min(n,.93*dt);
      const d=step(a,x*amount/n,z*amount/n);
      a.velocity=d/dt;
      if(d<1e-6)finish(a,'Stance blocked. Try a different approach.',false,false);
      return false;
    }
    if(Number.isFinite(m.angle)){
      const delta=wrap(m.angle-a.angle);
      a.angle=wrap(a.angle+clamp(delta,-2.45*dt,2.45*dt));
      if(Math.abs(delta)>.001)return false;
    }
    return true;
  }
  function fly(a,dt){
    const f=a.flight;
    if(f.forward){
      const dx=Math.sin(a.angle)*f.forward*dt,dz=Math.cos(a.angle)*f.forward*dt;
      if(!step(a,dx,dz))f.forward=0;
    }
    a.pos.y+=(f.vy-.5*G*dt)*dt;f.vy-=G*dt;
    const ground=floor(a.pos);
    if(a.pos.y<=ground&&f.vy<0){a.pos.y=ground;a.flight=null;}
  }
  function jump(a,m,dt){
    if(m.t<.25){a.flex=[.16,-.49,.95,.13];return;}
    if(!m.launched){a.flight={vy:m.launch,forward:.64};m.launched=true;}
    if(a.flight){
      fly(a,dt);
      m.peak=Math.max(m.peak,a.pos.y-m.base);
      a.flex=[.06,-.21,.36,.13];
    }
    if(!a.flight){
      m.landed??=m.t;
      a.flex=m.t-m.landed<.14?[.11,-.36,.68,.13]:null;
      if(m.t-m.landed>.38)finish(a,'Landed after rising '+round(m.peak)+' m.',grounded(a)&&m.peak>.1);
    }
  }
  function climb(a,m,dt){
    const t=Math.min(LEVELS,m.t/m.period),index=Math.min(Math.floor(t),LEVELS-1),phase=t-index;
    const shift=smooth((phase-.20)/.60);
    const z=m.startZ-RUN*(index+shift);
    if(Math.abs(z-a.pos.z)>.00001&&!step(a,0,z-a.pos.z))return finish(a,'Blocked on the steps.');
    a.pos.y=m.base+(index+shift)*RISE;
    // Alternate the leading foot. Both feet must settle before the next rise.
    m.legs=[-1,1].map(i=>{
      const lead=i===(index%2?1:-1);
      const u=clamp((phase-(lead?0:.48))/.52,0,1);
      const progress=smooth((u-.13)/.68);
      const lift=RISE*smooth(u/.26)+.08*Math.sin(Math.PI*u);
      return {i,reach:(progress-shift)*RUN,y:m.base+index*RISE+lift};
    });
    if(t===LEVELS){
      const expected=m.base+RISE*LEVELS;
      const ok=grounded(a)&&Math.abs(floor(a.pos)-expected)<.005;
      finish(a,ok?'Climbed all three steps. Feet supported at '+round(expected-FLOOR)+' m.':'Lost footing on the steps.',ok);
    }
  }
  function pose(a){
    const m=a.challengeMove;
    const below=Math.min(floor(a.pos),a.pos.y);
    for(const child of a.root.children)if(child.userData.shadow){
      child.position.y=below-a.pos.y+.002;
      child.material.opacity=clamp(1-(a.pos.y-below)*2,.25,1);
      child.visible=!m?.legs;
    }
    if(!m?.legs)return;
    // Two-link sagittal inverse kinematics. Lower the pelvis to keep the
    // supporting foot within reach. Counter-rotate the ankle to stay level.
    let pelvis=a.pos.y+.905;
    for(const f of m.legs)pelvis=Math.min(pelvis,f.y+.114+Math.sqrt(.790**2-f.reach**2));
    a.person.position.y=pelvis-a.pos.y-.905;
    a.person.rotation.x=0;a.person.position.z=0;
    for(const {i,reach,y} of m.legs){
      const drop=pelvis-y-.114,r=Math.hypot(drop,reach);
      const knee=Math.acos(clamp((r*r-.415**2-.376**2)/(2*.415*.376),-1,1));
      const hip=-Math.atan2(reach,drop)-Math.atan2(.376*Math.sin(knee),.415+.376*Math.cos(knee));
      a.bones['leg'+i].rotation.x=hip;
      a.bones['shin'+i].rotation.x=knee;
      a.bones['foot'+i].rotation.x=-hip-knee;
    }
  }
  function push(a,m,dt){
    const {nx,nz}=m;
    const displacement=(crate.pos.x-m.startX)*nx+(crate.pos.z-m.startZ)*nz;
    const travel=(a.pos.x-m.startX)*nx+(a.pos.z-m.startZ)*nz+(nx?1.39:1.03);
    const gap=displacement-travel;
    if(gap>.001){
      const walk=Math.min(gap,.82*dt);
      a.velocity=step(a,walk*nx,walk*nz)/dt;
    }
    const pressure=sides.reduce((n,side)=>n+(a.sensation[side].pushN||0),0);
    m.force=Math.max(m.force,pressure);
    if(pressure>5)m.pressed+=dt;
    m.distance=displacement;
    for(const side of sides)physical.control(a,{side,x:side==='left'?.14:-.14,y:1.005,
      z:m.reach+clamp(gap,0,.046),pitch:0,yaw:0,roll:0,fingers:[.38,0,0,0,0]});
    if(displacement>.40&&m.pressed>.08)return finish(a,'Pushed the crate '+round(displacement)+' m.',true);
    if(m.t>2.25)finish(a,m.pressed>.08?'Resistance stopped the crate. Try another side or help.':'Hands missed the crate.');
  }
  function grip(a,m,dt){
    const secure=sides.every(side=>a.sensation[side].onRail&&a.sensation[side].underRail&&
      a.arms[side].state.fingers[2]>.7);
    if(secure)m.rail=true;
    const h=a.pos.y-m.base,goal=m.t<1.95?.132:0;
    // A unilateral hand support can push up, never pull the body to the rails.
    const mass=a.name==='Leo'?76:65;
    m.supportN=secure&&m.t>=m.settle?mass*clamp(G+91*(goal-h)-17*m.vy,0,15):0;
    m.vy+=(m.supportN/mass-G)*dt;
    a.pos.y=Math.max(m.base,a.pos.y+m.vy*dt);
    if(a.pos.y===m.base)m.vy=0;
    if(h>.055&&m.supportN>0)m.loaded+=dt;
    m.peak=Math.max(m.peak,h);
    for(const side of sides){
      const s=side==='left'?1:-1;
      physical.control(a,{side,x:s*(bars.halfSpan-.009),y:bars.y-a.pos.y+m.gripHeight,z:.095,
        pitch:0,yaw:s*Math.PI/2,roll:s*Math.PI/2,fingers:Array(5).fill(m.t<.38?.13:.96)});
    }
    if(m.t>2.58){
      const ok=m.loaded>.45&&m.peak>.07&&a.pos.y-m.base<.012;
      if(ok)a.pos.y=m.base;
      finish(a,ok?'Both rails supported me for '+round(m.loaded)+' s. Feet down.':'Could not sustain a two-hand rail grip.',ok);
    }
  }
  function gestureStep(a,m,dt){
    const t=m.t-m.prepare;
    if(t<1.25){
      const hand=gestureHand(m.type,m.side,clamp(t/1.25,0,1));
      physical.control(a,{side:m.side,...hand});
      const actual=a.arms[m.side].state;
      if(t>0&&Math.hypot(actual.x-hand.x,actual.y-hand.y,actual.z-hand.z)<.08)m.tracked+=dt;
    }else{
      a.hands[m.side]=copy(m.restore[m.side]);
      if(t>2.1){
        const ok=m.tracked>.77;
        finish(a,(ok?'Completed ':'Could not hold ')+m.type+' with '+m.side+' hand.',ok);
      }
    }
  }
  function advance(a,dt){
    if(a.human||!(dt>0))return false;
    const m=a.challengeMove;
    if(!m){
      if(!a.flight&&a.pos.y>floor(a.pos)+.001)a.flight={vy:0};
      if(!a.flight)return false;
      fly(a,dt);return true;
    }
    m.age+=dt;
    if(m.age>12){finish(a,'Movement timed out.',false,false);return true;}
    if(!position(a,m,dt))return true;
    m.t+=dt;
    if(m.type==='jump')jump(a,m,dt);
    else if(m.type==='climb')climb(a,m,dt);
    else if(m.type==='push')push(a,m,dt);
    else if(m.type==='grip_bars')grip(a,m,dt);
    else gestureStep(a,m,dt);
    return true;
  }
  return {start,advance,cancel,pose,senses,floor};
}

// Cloud practice transfers only bounded motor settings. Reports include paired
// executions, never private memories, scene coordinates or executable policy code.
const tuning={
  jump:['launch',2.26,2.1,2.52],climb:['period',1.02,.76,1.28],
  grip_bars:['settle',.68,.38,.95],push:['reach',.505,.49,.55],
  wave:['prepare',.85,.59,1.18],salute:['prepare',.85,.59,1.18],point:['prepare',.85,.59,1.18]
};
export const motionRig=a=>[a.bodyVersion||'articulated-hand-v1',a.visualVersion||'classic'].join('/');
const bounded=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
function measured(type,x){
  if(!x||x.ok!==true||x.grounded!==true||!bounded(x.seconds,.5,11))return false;
  if(type==='jump')return bounded(x.peak,.18,.36)&&bounded(x.distance,.15,.5);
  if(type==='climb')return bounded(x.peak,.472,.49)&&x.steps===3&&bounded(x.footGap,0,.018);
  if(type==='grip_bars')return bounded(x.loaded,.45,2.2)&&bounded(x.force,500,1250)&&bounded(x.peak,.07,.18);
  if(type==='push')return bounded(x.force,62,92)&&bounded(x.distance,.4,.9);
  return bounded(x.tracked,.77,1.27);
}
function gain(type,b,c){
  if(type==='jump')return Math.abs(.30-b.peak)-Math.abs(.30-c.peak)>.005;
  if(type==='grip_bars')return c.loaded-b.loaded>.03;
  if(type==='climb')return b.seconds-c.seconds>.075&&c.footGap<=b.footGap+.002;
  if(type==='push')return c.force<b.force-2&&c.seconds<=b.seconds+.05;
  return b.seconds-c.seconds>.06&&c.tracked>=b.tracked-.02;
}
function nextSetting(type,prior,x){
  if(type==='jump')return clamp(prior+(.30-x.peak)*1.25,2.1,2.52);
  if(type==='climb')return clamp(prior-.035,.76,1.28);
  if(type==='push')return clamp(prior+(.82-x.force/92)*.012,.49,.55);
  return Math.max(type==='grip_bars'?.38:.59,prior-.04);
}
// Rebuild settings from raw observations. Recheck all training episodes and
// five previously unseen starts per action before installing even one value.
export function verifyPractice(a,r){
  const reject=reason=>({ok:false,reason});
  if(r?.version!==1||r.owner!==a.name||!['Leo','Nia'].includes(a.name)||r.rig!==motionRig(a))
    return reject('Wrong owner, version or body');
  const ids=Object.keys(tuning);
  if(!Array.isArray(r.skills)||r.skills.length!==ids.length)return reject('Incomplete movement evaluation');
  const gains={};
  for(const type of ids){
    const skill=r.skills.find(s=>s?.type===type);
    const [key,initial,low,high]=tuning[type];
    if(!skill||skill.before!==initial||!bounded(skill.after,low,high)||
      !Array.isArray(skill.training)||skill.training.length!==3||
      !Array.isArray(skill.pairs)||skill.pairs.length!==5)return reject('Invalid '+type+' experiment');
    let estimate=initial,wins=0;
    for(const [i,x] of skill.training.entries()){
      if(!measured(type,x)||x.layout!==i)return reject('Invalid practice for '+type);
      estimate=nextSetting(type,estimate,x);
    }
    if(Math.abs(estimate-skill.after)>1e-5)return reject('Unexplained setting change for '+type);
    for(const [i,pair] of skill.pairs.entries()){
      const b=pair?.baseline,c=pair?.candidate;
      if(!measured(type,b)||!measured(type,c)||b.layout!==20+i||c.layout!==b.layout)
        return reject('Missing or failed matched trial for '+type);
      if(gain(type,b,c))wins++;
    }
    if(wins===5&&Math.abs(skill.after-initial)>.00001)gains[type]={[key]:skill.after};
  }
  if(!Object.keys(gains).length)return reject('No consistent physical gains');
  return {ok:true,gains};
}
const canSwitch=a=>!a.task&&!a.challengeMove&&!a.flight&&!a.motion&&!a.kick&&!a.path&&
  !a.nav?.active&&!a.study?.active&&!sides.some(s=>a.sensation?.[s]?.holding||a.sensation?.[s]?.grip);
export function applyPractice(a,report){
  const review=verifyPractice(a,report);
  if(!review.ok)return review;
  if(!canSwitch(a)||a.practice?.imported)return {ok:false,reason:'Busy or already imported'};
  const previous=structuredClone(a.practice??null),stored=structuredClone(previous||{});
  for(const [name,settings] of Object.entries(review.gains)){
    if(stored[name])return {ok:false,reason:'Local practice already changed '+name};
    stored[name]={...settings};
  }
  stored.imported={owner:a.name,rig:motionRig(a),skills:Object.keys(review.gains),previous};
  a.practice=stored;
  return review;
}
export function rollbackPractice(a){
  const record=a.practice?.imported;
  if(!canSwitch(a)||!record||record.owner!==a.name)return {ok:false,reason:'Busy or no prior settings'};
  a.practice=structuredClone(record.previous);
  return {ok:true};
}
