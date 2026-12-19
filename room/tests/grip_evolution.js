// Real physics at 60 Hz. Script actions and placements, never pose the object,
// override observations or hold an item in place. No models or learning jobs.
import {createMotor} from '../motor.js';
export function run(skills){
  const {sims,body,advance,world,command,scene,kit,objects}=window.rig;
  const [leo,nia]=sims;
  const check=(ok,what)=>{if(!ok)throw new Error(what);};
  const saved=a=>skills.find(s=>s.owner===a.name);
  const hand=(a,cmd)=>world.act(a,{type:'hand',side:'right',...cmd});
  const open={fingers:Array(5).fill(0)};
  const holds=(a,key)=>a.sensation.right.holding===key&&a.sensation.right.grip;
  let observer,frame;
  function reset(a){
    command({type:'reset',scope:'all'});
    for(const p of sims){
      check(p.motor.load(saved(p)),p.name+' compatible policy');
      p.profile={...p.profile,gripAssist:1,balanceAssist:1,visionRange:18,smellRange:1.8};
    }
    observer=a;frame=0;
  }
  function tick(n=1,after){
    for(let i=0;i<n;i++){
      advance(1/60);
      if(++frame%8===0){scene.updateMatrixWorld();body.sense(observer);}
      after?.();
    }
  }
  function pickup(a,key,after){
    observer=a;frame=0;
    tick(60);
    world.act(a,{type:'pickup',target:key});
    for(let i=0;i<4200&&a.study.active;i++)tick(1,after);
    check(!a.study.active&&holds(a,key),a.name+' failed to pick up '+key);
  }
  function walk(a,n=230){
    const start=a.pos.clone();
    world.act(a,{type:'walk',forward:-1});
    tick(n,()=>check(holds(a,'pen'),a.name+' dropped pen while walking'));
    return +a.pos.distanceTo(start).toFixed(3);
  }
  function solo(a,key){
    reset(a);
    let first=false;
    const continuous=()=>{
      if(holds(a,key))first=true;
      else check(!first,a.name+' lost first '+key+' grip');
    };
    pickup(a,key,continuous);tick(90,continuous);
    const item=objects.find(o=>o.key===key);
    const where=item.pos.clone(),parent=item.group.parent;
    const touch=a.sensation.contacts.find(c=>c.part.startsWith('right ')&&c.material===(key==='pen'?'plastic':'fruit skin'));
    check(touch?.location.every(Number.isFinite)&&Number.isFinite(touch.speed)&&touch.motion,'missing hand contact measurements');
    check(parent===scene,key+' must stay in the physical scene');
    if(key==='pen'){
      const d=walk(a);
      check(Math.abs(d-1)<.012&&item.pos.distanceTo(where)>.95&&item.group.parent===parent,'carry distance');
      return {who:a.name,carryMetres:d};
    }
    check(body.senses(a).smell!=='none','fruit scent in range');
    a.profile.smellRange=0;
    check(body.senses(a).smell==='none','smell disabled');
    hand(a,open);
    let released=0;
    tick(120,()=>{
      check(!a.arms.right.assist,'grip assist resisted explicit release');
      if(!released&&!holds(a,key))released=frame;
    });
    const drop=where.y-item.pos.y;
    check(released&&released<=frame-100&&!holds(a,key)&&drop>.1,'apple did not fall');
    return {who:a.name,releaseFrames:released-(frame-120),appleFallMetres:+drop.toFixed(3)};
  }
  // Leo drops the pen and keeps the opened hand extended. Nia lifts the
  // settled pen through that hand's path. Only Leo's reflex gain changes.
  function interference(gain){
    reset(leo);leo.profile.gripAssist=gain;
    pickup(leo,'pen');tick(90);walk(leo);hand(leo,open);tick(230);
    check(kit.pen.pos.y<.065&&!holds(leo,'pen'),'pen not at rest on floor');
    const z=leo.hands.right.z;
    let first=0,loss=0,bump=0,peak=0,firstLossAt=0;
      const replay=[];
    const monitor=()=>{
      if(leo.sensation.right.jostled&&!bump)bump=frame;
        if(!bump||frame<=bump+8){
          const touch=nia.sensation.right;
          replay.push({frame,y:+kit.pen.pos.y.toFixed(3),holding:touch.holding||null,
            pads:touch.pads.map(v=>+v.toFixed(2)),slip:touch.slipSpeed||0,
            fingers:nia.hands.right.fingers.map(v=>+v.toFixed(2))});
          if(replay.length>16)replay.shift();
        }
      peak=Math.max(peak,z-leo.arms.right.state.z);
      if(holds(nia,'pen'))first||=frame;
      else if(first&&!loss){
        loss=frame;firstLossAt=kit.pen.pos.y;
        check(!nia.hands.right.releasing,'loss was an intentional opening');
      }
    };
    pickup(nia,'pen',monitor);
    check(first&&bump>first&&Math.abs(leo.hands.right.z-z)<1e-6,'missing bump or altered command');
    if(!gain){
      check(loss>=bump&&loss-bump<8&&firstLossAt>.6&&peak<.001,'control failed to reproduce the lift slip');
    }else{
      check(!loss&&peak>.05&&peak<=.111&&Math.abs(leo.arms.right.state.z-z)<.001,'withdrawal or return failed');
      check(walk(nia)>.98,'Nia did not finish carrying the recovered pen');
    }
      return {gain,first,bump,loss:loss||null,retractionMm:Math.round(peak*1000),replay};
  }
  function handoff(giver,receiver){
    reset(giver);pickup(giver,'pen');walk(giver,210);
    // Set only the receiver's initial stance. This tests a physical
    // handoff, independently of navigation, choice and offer handling.
    const p=kit.pen.pos.clone(),c=Math.cos(giver.angle),s=Math.sin(giver.angle);
    receiver.angle=giver.angle+Math.PI;
    receiver.pos.set(p.x+s*.41-c*.18,.016,p.z+c*.41+s*.18);tick(30);
    const q=receiver.person.worldToLocal(p);
    const reach={x:q.x+.012,y:q.y+.09,z:q.z-.01,pitch:0,yaw:0,roll:0};
    hand(receiver,{...reach,z:.18,...open});tick(35);
    hand(receiver,reach);tick(24);
    hand(receiver,{fingers:Array(5).fill(.95)});tick(22);
    check(holds(giver,'pen')&&holds(receiver,'pen')&&receiver.sensation.right.shared===giver.name,'no shared grip');
    const supported=()=>check(holds(receiver,'pen'),'receiver lost support');
    hand(giver,open);tick(25,supported);hand(giver,{z:.24});tick(180,supported);
    check(!holds(giver,'pen')&&!receiver.sensation.right.shared,'giver remained attached');
    return giver.name+' to '+receiver.name;
  }
  function controls(){
    reset(leo);
    const a=leo,m=a.motor,r=saved(a);
    const version=a.bodyVersion;
    check(!m.load(saved(nia))&&m.status().version===r.version,'wrong owner accepted');
    a.bodyVersion='incompatible-test';
    check(!m.load(r)&&!m.status().compatible&&!m.status().version&&!m.rollback(),'incompatible policy enabled');
    a.bodyVersion=version;
    check(m.load(m.save())&&m.status().compatible&&m.status().body===r.body,'compatible reload');
    m.reset();
    check(body.senses(a).skill.penGrip===0&&!m.status().trained,'reset secretly reseeded a grip');
    // Replay the supplied verification report as a completed, pending
    // update in a detached controller. No search or training is run.
    const detached={name:a.name,bodyVersion:r.body,grip:true},pending=createMotor(detached);
    const queued={...m.save(),queued:r.weights,report:{...r.report,deployed:false}};
    const invalid=structuredClone(queued);
    invalid.report.evidence.proposed.clearHolds=-1;
    check(!pending.load(invalid)&&!pending.load({...queued,report:{...queued.report,p:0}}),'invalid report accepted');
    check(pending.load(queued),'compatible pending update refused');
    pending.tick(1/60);
    check(!pending.status().version,'changed policy during grip');
    detached.grip=false;pending.tick(1/60);
    check(pending.status().version===r.version&&pending.rollback()&&!pending.status().version,'idle promotion and rollback');
    check(pending.load(queued),'pending update reload');
    detached.bodyVersion='incompatible-test';pending.tick(1/60);
    check(!pending.status().version&&!pending.save().queued,'pending update crossed a rig change');
    tick(32);
    check(Object.values(a.sight).some(s=>s.range>1),'expected a distant visual target');
    a.profile.visionRange=1;tick(8);
    check(Object.values(a.sight).every(s=>s.range<=1),'sight range exceeded');
    for(const [joint,degrees] of [['ankle',8],['hip',-28],['knee',34],['spine',12]]){
      check(world.act(a,{type:'joint',side:'right',joint,degrees}),'joint request refused');
      tick(30);
      const d=body.senses(a).floorGapMm;
      check(d.left===0&&d.right>=0,'leg floor penetration');
    }
    const s=body.senses(a);
    check(s.jointsDeg.right.knee===34&&s.jointsDeg.right.ankle===8&&s.jointsDeg.spine===12,'joint feedback');
    check(s.contacts.some(c=>c.part==='left foot'&&c.location.length===3)&&
      !s.contacts.some(c=>c.part==='right foot'&&c.material==='floor'),'foot contact did not follow joint motion');
    world.act(a,{type:'stop'});tick(30);
    check(!a.adjustment&&body.senses(a).floorGapMm.right===0,'standing neutral not restored');
    return {rig:r.body,visual:a.visualVersion||'classic',raisedFootMm:s.floorGapMm.right};
  }
  command({type:'restore'});
  const individual=sims.flatMap(a=>['pen','apple'].map(k=>solo(a,k)));
  return {individual,paired:[interference(0),interference(1)],transfers:[handoff(leo,nia),handoff(nia,leo)],controls:controls()};
}
