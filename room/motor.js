import * as THREE from 'three';
import {makeArms,digitNames} from './hands.js';
import {createPhysical} from './physical.js';

// A small feedback policy. Each resident optimizes its own coefficients with
// physical trials. The policy only receives estimated vision and proprioception.
// Axes are mirrored at the sagittal plane so practice can transfer between hands.
const DT = 1/60, HOLD = 180, LIFT = .04, REACH_TIME = 1.65, COHORT_SIZE = 14;
const clamp = THREE.MathUtils.clamp;
const zero = () => BOUNDS.map(() => 0);
// xyz offset, wrist angles, 5 flexion strengths, proximity scale, response gain,
// xyz response to opposed contact, per-pad feedback and observed stripe response.
const BOUNDS = [.04,.055,.04,.4,.4,.4,1,1,1,1,1,.16,25,.08,.18,.08,.25,.25,.25,.25,.25,1.5];
const spread = [.009,.018,.009,.09,.09,.09,.47,.47,.47,.47,.47,.041,5,.015,.09,.015,.075,.075,.075,.075,.075,.42];
const valid = point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
function begin(side,point,w,grip,kind) {
  return {side,point:point.slice(),w,grip,kind,elapsed:0,contact:false};
}
function drive(a,motion,dt) {
  const {side,point,w,grip}=motion;
  const h=a.physical.state(a)[side], mirror=side==='right' ? 1 : -1;
  motion.elapsed+=dt;
  motion.contact ||= h.grip;
  const tactile = h.grip ? 1 : 0;
  const x=point[0]+mirror*(w[0]+tactile*w[13]);
  const y=point[1]+w[1]+tactile*w[14]+(motion.band || 0)*w[21];
  const z=point[2]+w[2]+tactile*w[15];
  const distance=Math.hypot(h.x-x,h.y-y,h.z-z);
  const gain=clamp(dt*(12+w[12]),.025,1);
  const cmd={side,x:h.x+(x-h.x)*gain,y:h.y+(y-h.y)*gain,z:h.z+(z-h.z)*gain};
  if (grip) {
    const near=Math.exp(-distance/Math.max(.005,.055+w[11]));
    cmd.pitch=w[3]; cmd.yaw=w[4]*mirror; cmd.roll=w[5]*mirror;
    cmd.fingers=h.pads.map((p,i)=>clamp(w[6+i]*(tactile || near)+w[16+i]*p,0,1));
    // Evaluation-only ablation. The five motors now receive a shared signal.
    if(motion.linked)cmd.fingers.fill(cmd.fingers.reduce((s,n)=>s+n,0)/5);
  }
  a.physical.control(a,cmd);
}
function randomStream(seed) {
  let state=(seed>>>0)||1;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state>>>0)/4294967296;
  };
}
function normal(rand) {
  return Math.sqrt(-2*Math.log(1-rand()))*Math.cos(2*Math.PI*rand());
}
function sample(mean,sd,rand) {
  return mean.map((v,i)=>clamp(v+normal(rand)*sd[i],i>=6&&i<=10?0:-BOUNDS[i],BOUNDS[i]));
}

// The practice eye looks down at the bench. Like body.js, it gates observations
// by field of view and first ray hit and reports centimetre-rounded local points.
const barrelGeometry=new THREE.CylinderGeometry(.025,.025,.208,24);
const bandGeometry=new THREE.CylinderGeometry(.0255,.0255,.016,24);
const blue=new THREE.MeshBasicMaterial({color:0x164a8e});
const orange=new THREE.MeshBasicMaterial({color:0xff8822});
function benchSight(person,group) {
  const eye=new THREE.PerspectiveCamera(84,1,.008,5);
  eye.position.set(0,1.56,0);eye.lookAt(0,.99,.39);
  person.add(eye);
  const barrel=new THREE.Mesh(barrelGeometry,blue);
  const stripe=new THREE.Mesh(bandGeometry,orange);
  group.add(barrel,stripe);
  const ray=new THREE.Raycaster();
  const round=x=>Math.round(x*100)/100;
  return band=>{
    stripe.visible=band!==null;
    stripe.position.y=band ?? 0;
    group.updateWorldMatrix(true,true);
    const origin=eye.getWorldPosition(new THREE.Vector3());
    function firstHit(p) {
      const image=p.clone().project(eye);
      if(Math.max(Math.abs(image.x),Math.abs(image.y),Math.abs(image.z))>1)return null;
      ray.set(origin,p.clone().sub(origin).normalize());
      return ray.intersectObjects([group,person],true).find(h=>h.object.visible)?.object;
    }
    const center=group.getWorldPosition(new THREE.Vector3());
    const first=firstHit(center);
    if(first!==barrel && first!==stripe)return null;
    const point=person.worldToLocal(center.clone()).toArray().map(round);
    let observedBand=0;
    if(stripe.visible) {
      const facing=group.worldToLocal(origin.clone());
      facing.y=0;facing.setLength(.0255);facing.y=stripe.position.y;
      if(firstHit(group.localToWorld(facing))===stripe){
        observedBand=round(stripe.getWorldPosition(new THREE.Vector3()).y-center.y);
      }
    }
    return {point,observedBand};
  };
}

// Isolated arena, with exactly the same arm limits, contact solver and dt as the room.
// No chat, sight, or state object is shared with a resident.
function makeBench(tray=false) {
  const person=new THREE.Group(), scene=new THREE.Scene(), group=new THREE.Group();
  const mat=new THREE.MeshBasicMaterial();
  // Both verification cohorts are reported as unassisted. Tray trials
  // retain room collisions, so explicitly disable their grip reflex too.
  const a={name:'Practice',pos:person.position,person,arms:makeArms(person,mat,mat,mat),angle:0,
    profile:{gripAssist:0,balanceAssist:0}};
  const pen={key:'pen',group,pos:group.position,movable:true,tip:.147};
  scene.add(person,group);
  const see=benchSight(person,group);
  person.position.y=.016;
  // The second evaluation cohort uses the room's board/tray, body and wall
  // collisions. Only the practice cohort uses a standalone support.
  const kit=tray ? {bounds:{x:6.27,y:1.444,w:2.38,h:1.19},
    pen,eraser:{home:new THREE.Vector3(6.101,.971,.755)}} : undefined;
  const world=createPhysical({scene,people:[a],sims:[a],objects:[pen],kit});
  a.physical=world;
  const step=()=>{world.pose(a,DT);world.tick(DT);};
  const axis=new THREE.Vector3(),delta=new THREE.Vector3();
  return function* trial(w,test,full=false,linked=false) {
    const {side,x,y,z,roll,band}=test;
    if(tray) {
      pen.pos.set(6.101,y,-.75);
      pen.home=pen.pos.clone();
      person.position.set(pen.pos.x-z,.016,pen.pos.z+x);
      person.rotation.y=a.angle=Math.PI/2;
    } else {
      pen.pos.set(x,y,z);
      world.practiceReset(pen);
    }
    pen.group.rotation.set(0,0,roll);
    step();
    const sight=see(band);
    if(!sight)return {score:0,pass:false,frames:1,lift:0,digits:0,marked:0,slip:false,drop:false,unseen:true};
    const motion=begin(side,sight.point,w,true,'pen');
    motion.linked=linked;
    motion.band=sight.observedBand;
    let contact=0,held=0,best=0,consecutive=0,lift=0,frames=0;
    let slip=false,drop=false,offset=null,digits=0,marked=0;
    const budget=full?HOLD+100:75;
    for(let k=0;k<budget;k++) {
      if(motion.elapsed<REACH_TIME)drive(a,motion,DT);
      step();
      frames++;
      const h=world.state(a)[side];
      contact=Math.max(contact,h.pads.reduce((s,x)=>s+x,0)+h.palm);
      axis.set(0,1,0).applyQuaternion(group.quaternion);
      // Scoring observes world geometry. None of these measurements reach drive().
      if(h.pressure)for(const pad of a.arms[side].pads) {
        if(pad.index<0 || !h.pads[pad.index])continue;
        pad.node.getWorldPosition(delta).sub(pen.pos);
        const height=delta.dot(axis);
        delta.addScaledVector(axis,-clamp(height,-.079,.079));
        if(delta.length() > .025+pad.r+.002)continue;
        digits|=1<<pad.index;
        if(band!==null && Math.abs(height-band)<.008)marked|=1<<pad.index;
      }
      if(h.grip) {
        held++;
        lift=Math.max(lift,pen.pos.y-y);
        const axial=a.arms[side].center(delta).sub(pen.pos).dot(axis);
        if(offset===null)offset=axial;
        if(Math.abs(axial-offset)>.008)slip=true;
      } else if(lift>=LIFT) {
        drop=true;
      }
      consecutive=h.grip && pen.pos.y-y>=LIFT ? consecutive+1 : 0;
      best=Math.max(best,consecutive);
      if(best>=HOLD || pen.pos.y<y-.10 || (k>100 && !consecutive))break;
      if(full)yield;
    }
    const score=.05*contact+Math.min(held/35,1)+Math.min(lift/.065,1)+Math.min(best/20,1)
      -(marked ? .35 : 0)-(slip ? .12 : 0)-(drop ? .3 : 0);
    return {score,pass:best>=HOLD,held,best,lift,frames,slip,drop,digits,marked};
  };
}
// The layout generator produces setup data only. Sight is sampled after placement.
function placement(rand,side,striped,tray=false) {
  const x=(.102+rand()*.18)*(side==='right'?-1:1);
  const y=tray ? .971 : .966+rand()*.17, z=.306+rand()*.134;
  const roll=(rand()-.5)*.23;
  const band=striped ? (rand()-.5)*.122 : null;
  return {x,y,z,roll,side,band};
}
function counters(){
  return {attempts:0,unseen:0,pickups:0,holds:0,slips:0,drops:0,striped:0,clearHolds:0,
    fingers:Object.fromEntries(digitNames.map(k=>[k,0])),bandContacts:Object.fromEntries(digitNames.map(k=>[k,0]))};
}
function countTrial(stats,v,striped){
  stats.attempts++;
  if(v.unseen)stats.unseen++;
  stats.pickups+=+(v.lift>=LIFT);
  stats.holds+=+v.pass;
  stats.slips+=+v.slip;
  stats.drops+=+v.drop;
  if(striped){
    stats.striped++;
    stats.clearHolds+=+(v.pass && !v.marked);
  }
  digitNames.forEach((key,i)=>{
    if(v.digits&(1<<i))stats.fingers[key]++;
    if(v.marked&(1<<i))stats.bandContacts[key]++;
  });
}
function probability(wins,losses) {
  const n=wins+losses;
  let p=0, mass=2**-n;
  for(let i=0;i<=n;i++) {
    if (i>=wins)p+=mass;
    mass*= (n-i)/(i+1);
  }
  return p;
}
async function search(current,trained,seed,update) {
  const rand=randomStream(seed), arena=makeBench();
  const generations=10, population=18, n=COHORT_SIZE, each=3, loops=generations*population*each;
  let mean=current.slice(), sd=spread.slice(), champ=null;
  if(!trained)for(let i=6;i<=10;i++)mean[i]=.5;
  if(trained)sd=sd.map(x=>x*.26);
  let count=0, frames=0, start=performance.now(), mark=start;
  const run=async (w,task)=>{
    const result=arena(w,task).next().value;
    count++;frames+=result.frames;
    if(performance.now()-mark>9) {
      await new Promise(done=>setTimeout(done,0));
      mark=performance.now();
    }
    if(!update(.5*count/loops,'Practicing'))throw new Error('Cancelled');
    return result;
  };
  for(let g=0;g<generations;g++) {
    const batch=Array.from({length:each},(_,i)=>placement(rand,(i+g)%2?'right':'left',!!((i+g)%3)));
    const pop=[];
    for(let i=0;i<population;i++) {
      const w=i===0 && champ ? champ : i===1 ? mean : sample(mean,sd,rand);
      let score=0;
      for (const task of batch)score+=(await run(w,task)).score;
      pop.push({score,w});
    }
    pop.sort((a,b)=>b.score-a.score);
    const best=pop.slice(0,4);
    champ=best[0].w;
    mean=mean.map((v,i)=>best.reduce((sum,b)=>sum+b.w[i],0)/best.length);
    sd=sd.map((v,i)=>Math.max(spread[i]*.075,Math.min(spread[i],.4*v+
      .6*Math.sqrt(best.reduce((sum,b)=>sum+(b.w[i]-mean[i])**2,0)/best.length))));
  }
  // Freeze the candidate before any validation. Both controllers get identical
  // fresh observations, and neither may adapt during either evaluation set.
  const sets=[], pairs=[], trials=[];
  let wins=0, losses=0, before=0, after=0;
  for(let j=0;j<2;j++) {
    const set={before:0,after:0,total:n,bench:j?'Board tray':'Standalone support'};
    for(let i=0;i<n;i++) {
      const task=placement(rand,i%2?'right':'left',!!((i+j)%2),j===1);
      const pair={set,striped:task.band!==null};
      pairs.push(pair);
      const copies=[['base',current],['proposed',champ],['linked',champ]];
      for(const [which,w] of i%2 ? copies.reverse() : copies) {
        trials.push({pair,which,it:makeBench(j===1)(w,task,true,which==='linked')});
      }
      if(performance.now()-mark>9) {
        await new Promise(done=>setTimeout(done,0));
        mark=performance.now();
        if(!update(.5,'Verifying'))throw new Error('Cancelled');
      }
    }
    sets.push(set);
  }
  // Independent arenas advance in lockstep at real time. If rendering stalls,
  // cap the catch-up window so background tabs cannot trigger a burst of work.
  const verifyStart=performance.now();
  let deadline=verifyStart, tick=0;
  while(trials.length) {
    if(!update(.5+.5*tick/(HOLD+100),'Verifying'))throw new Error('Cancelled');
    for(let k=trials.length-1;k>=0;k--) {
      const {it,which,pair}=trials[k];
      const {value,done}=it.next();
      if(done) {
        pair[which]=value;trials.splice(k,1);
        count++;frames+=value.frames;
      }
    }
    tick++;
    deadline=Math.max(performance.now(),deadline+DT*1000);
    await new Promise(done=>setTimeout(done,Math.max(deadline-performance.now(),0)));
  }
  const evidence={base:counters(),proposed:counters(),linked:counters()};
  for(const {base,proposed,linked,set,striped} of pairs) {
    countTrial(evidence.base,base,striped);
    countTrial(evidence.proposed,proposed,striped);
    countTrial(evidence.linked,linked,striped);
    if(base.pass){before++;set.before++;}
    if(proposed.pass){after++;set.after++;}
    if(proposed.pass && !base.pass)wins++;
    if(!proposed.pass && base.pass)losses++;
  }
  const p=probability(wins,losses);
  const accepted=sets.every(s=>s.after>s.before) && p<=.05 &&
    evidence.proposed.clearHolds>=evidence.base.clearHolds;
  return {champ,report:{before,after,total:n*2,sets,wins,losses,p,accepted,evidence,
    assisted:false,refusals:null,level:'Motor only',holdSeconds:HOLD*DT,liftMetres:LIFT,
    trials:count,simSeconds:frames*DT,elapsedMs:Math.round(performance.now()-start),
    verificationMs:Math.round(performance.now()-verifyStart)}};
}

// A pending candidate may cross a restart. Recompute its acceptance gate
// before scheduling a swap, even if a stored report says it passed.
function verifiedQueue(r,version){
  if(!r?.accepted||r.discarded||r.deployed||r.assisted!==false||r.sourceVersion!==version||
    !Array.isArray(r.sets)||r.sets.length!==2)return false;
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  let total=0,before=0,after=0;
  for(const s of r.sets){
    if(s?.total!==COHORT_SIZE||!count(s.before)||!count(s.after)||s.after<=s.before||s.after>s.total)return false;
    total+=s.total;before+=s.before;after+=s.after;
  }
  if(r.total!==total||r.before!==before||r.after!==after||!count(r.wins)||!count(r.losses)||
    r.wins+r.losses>total||r.wins-r.losses!==after-before)return false;
  const old=r.evidence?.base?.clearHolds,next=r.evidence?.proposed?.clearHolds;
  const p=probability(r.wins,r.losses);
  return count(old)&&count(next)&&next>=old&&old<=before&&next<=after&&p<=.05&&r.p===p;
}

export function createMotor(a) {
  const bench='articulated-hand-v1';
  // A numeric generation invalidates an in-flight trial. The saved geometry
  // signature, in contrast, must be stable across sessions.
  const rig=()=>typeof a.bodyVersion==='string'&&a.bodyVersion||bench;
  let body=rig();
  const compatible=()=>body===rig()&&body===bench;
  let slips=0,lowSkills={};
  // Estimate the chance of success for each verified low reach. Newer
  // experiences count more so a failure can change the very next attempt.
  function prefer(options){
    const estimate=p=>lowSkills[p.seed]?.rate??.5;
    return options.reduce((best,p)=>estimate(p)>estimate(best)?p:best);
  }
  function learnReach(seed,ok){
    if(!version||!compatible())return;
    const skill=lowSkills[seed]??={rate:.5,lifts:0,misses:0};
    skill.rate=.65*skill.rate+.35*Number(ok);
    if(ok)skill.lifts++;else skill.misses++;
  }
  let version=0,epoch=0,policy=zero(), motion=null, pending=null,previous=null;
  let phase='Idle',progress=0,last='',report=null,running=false;
  const busy=()=>motion || a.task || a.grip || a.manualActiveUntil>performance.now();
  const identity=()=>({epoch,owner:a.name,world:a.physical,arms:a.arms,version,body:a.bodyVersion});
  const fresh=t=>t.owner===a.name && t.world===a.physical && t.arms===a.arms
    && t.version===version && t.epoch===epoch && t.body===a.bodyVersion;
  function cancel(){motion=null;}
  function interrupt() {
    if(pending)report.discarded=true;
    epoch++;cancel();pending=null;running=false;phase='Idle';progress=0;
  }
  function reset() {
    interrupt();body=rig();slips=0;lowSkills={};version=0;policy=zero();previous=null;last='';report=null;
  }
  function promote() {
    if(!pending || busy())return;
    if(!compatible()||!fresh(pending.token)){interrupt();last='Stale update discarded';return;}
    previous=policy;
    report.deployed=true;
    policy=pending.weights;pending=null;version++;phase='Idle';last='Verified grip v'+version;
  }
  function rollback() {
    if(!compatible() || !previous || busy())return false;
    interrupt();policy=previous;previous=null;version--;last='Prior grip restored';report=null;
    return true;
  }
  function reach({hand='right',point,grip=false,kind=''}) {
    if(!valid(point) || !['left','right'].includes(hand) || (grip&&!compatible()))return false;
    motion=begin(hand,point,grip?policy:zero(),grip,kind);
    last='Reach interrupted';
    return true;
  }
  function tick(dt) {
    if(!compatible()&&(pending||motion||running)){interrupt();last='Hand rig changed';return;}
    if(motion && dt>0) {
      const sensed=a.sight?.[motion.kind]?.point;
      if(!motion.contact && valid(sensed) && !a.physical.state(a)[motion.side].grip)
        if(!a.study?.active || sensed.some((v,i)=>Math.abs(v-motion.point[i])>.015))
          motion.point=sensed.slice();
      drive(a,motion,dt);
      if(motion.elapsed>=REACH_TIME) {
        const h=a.physical.state(a)[motion.side];
        const held=h.grip&&h.holding===motion.kind;
        const touched=!motion.grip&&h.touching?.includes(motion.kind);
        last=held?'Grip sensed':touched?'Target touched':
          h.grip?'Still holding '+h.holding+' · target unconfirmed':
          h.pressure?'Target contact unconfirmed':'No contact';
        cancel();
      }
    }
    promote();
  }
  async function practice({seed=(Math.random()*4294967296)>>>0}={}) {
    if(!compatible()||running||pending)return null;
    epoch++;
    const token=identity();
    running=true;progress=0;phase='Practicing';
    try {
      const result=await search(policy,version>0,seed,(frac,state)=>{
        if(!fresh(token))return false;
        progress=frac;phase=state;return true;
      });
      if(!fresh(token))return null;
      report={...result.report,sourceVersion:version,deployed:false,discarded:false};progress=1;
      if(report.accepted) {
        pending={weights:result.champ,token};phase='Waiting for free hands';promote();
      } else {
        phase='Idle';last='Previous skill retained';
      }
      return report;
    }catch(e) {
      if(!fresh(token))return null;
      phase='Idle';last='Practice failed';throw e;
    }finally{
      if(token.epoch===epoch){
        running=false;
        if(!fresh(token)&&version===token.version){phase='Idle';last='Stale update discarded';}
      }
    }
  }
  function save() {
    // No trial state, actor inputs or images. A completed and verified update
    // can survive a host reconnect while it waits for the current hand action.
    const queued=pending && fresh(pending.token) ? pending.weights.slice() : null;
    return {owner:a.name,format:1,body,...(slips?{slips}:{}),...(Object.keys(lowSkills).length?{lowSkills:structuredClone(lowSkills)}:{}),version,weights:policy.slice(),previous:previous?.slice()??null,
      report:structuredClone(report),queued};
  }
  function load(data) {
    const validWeights=w=>Array.isArray(w) && w.length===BOUNDS.length &&
      BOUNDS.every((b,i)=>Number.isFinite(w[i]) && Math.abs(w[i])<=b);
    if(data?.owner!==a.name || data.format!==1 || data.body!==rig() || data.body!==bench
      || !Number.isSafeInteger(data.version) || data.version<0 || !validWeights(data.weights)
      || (data.previous!=null && (!data.version || !validWeights(data.previous))))return false;
    const r=data.report;
    if(data.queued!=null&&(!validWeights(data.queued)||!verifiedQueue(r,data.version)))return false;
    reset();slips=Number.isSafeInteger(data.slips)?clamp(data.slips,0,4):0;version=data.version;policy=data.weights.slice();previous=data.previous?.slice()??null;
    if(version)for(const [key,v] of Object.entries(data.lowSkills||{})){
      if(/^\d{1,9}$/.test(key)&&Number.isFinite(v?.rate)&&v.rate>=0&&v.rate<=1&&
        [v.lifts,v.misses].every(n=>Number.isSafeInteger(n)&&n>=0))lowSkills[key]={rate:v.rate,lifts:v.lifts,misses:v.misses};
    }
    if(r && r.total>0 && r.evidence && r.sets?.length===2){
      report=structuredClone(r);progress=1;
      last=report.deployed?'Verified grip v'+version:'Previous skill retained';
      if(data.queued){
        pending={weights:data.queued.slice(),token:identity()};
        phase='Waiting for free hands';last='';
      }
    }
    return true;
  }
  function status() {
    let delivered=0,misses=0,lifts=0,retries=0;
    for(const [seed,skill] of Object.entries(lowSkills)){
      if(Number(seed)>=4000){lifts+=skill.lifts;retries+=skill.misses;continue;}
      delivered+=skill.lifts;misses+=skill.misses;
    }
    const pickup={delivered,misses,...(lifts||retries?{lifts,retries}:{}),speed:Math.round(100*.83**slips)};
    const ok=compatible();
    return {pickup,body,compatible:ok,version:ok?version:0,trained:ok&&version>0,running,progress,phase,
      active:!!motion,last:ok?last:'Incompatible hand rig',report};
  }
  return {tick,reach,cancel,interrupt,reset,practice,save,load,status,rollback,prefer,learnReach,
    // Reduce tolerated load velocity following measured drops. Keep the
    // adaptation with the physical skills, independent of narrative memory.
    get carryGain(){return compatible() ? .83**slips : 1;},
    slip(){if(compatible()&&version>0)slips=Math.min(4,slips+1);}
  };
}
