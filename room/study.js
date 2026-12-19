import {approach,raisedApple} from './exchange.js';
import {recover,portable} from './recover.js';
import {Vector3 as V,MathUtils} from 'three';
import {restHand} from './hands.js';
import {learned} from './policy.js';
import {beginWork,guide,steer} from './workbench.js';
import {retina} from './retina.js';

const {clamp,radToDeg}=MathUtils;
const wrap=n=>Math.atan2(Math.sin(n),Math.cos(n));
const mean=pts=>pts.reduce((s,p)=>s.add(p),new V()).multiplyScalar(1/pts.length);
export function createStudy(env,body,a){
  const {kit,physical,scene}=env;
  let wipe,tool,w,skill;
  const heldSkill=()=>({pen:'draw_circle',eraser:'erase_ink'})[a.sensation?.right?.holding]||null;
  const scan=retina(env,a);
  let r=null,previous=null;
  function finish(msg,success=false){
    if(!r?.active)return;
    r.active=false;r.status=msg;r.endDistance=a.distance;
    a.brain.event((r.pick?'Pickup':'Board')+' · '+msg);
    const evidence=r.raisedFruit?'':r.lifts?' · '+r.lifts+' floor lifts, '+r.misses+' misses':'';
    a.brain.outcome?.(msg+evidence,success||['Blue ink seen','No blue ink seen'].includes(msg),r.pick?'pickup':skill);
    a.task=false;body.halt(a);
  }
  function start(pick=null,destination=null,requested=null,exercise=false){
    if(r?.active)return;
    skill=pick?'pickup':requested||heldSkill();
    wipe=skill==='erase_ink'||pick==='eraser';
    tool=pick||(wipe?'eraser':'pen');
    w=wipe?learned.wipe:learned.write;
    const state=physical.state(a);
    body.halt(a);
    r={active:true,pick,destination,lifts:0,drops:destination?1:0,misses:0,extra:0,status:'Looking',work:beginWork(),slip:0,blind:0,frames:0,eyes:0,seen:0,seenInk:0,marks:[],drift:0,
       distance:a.distance,blockAt:-1,side:1,avoid:0,wait:0,obstacles:new Map()};
    r.exercise=exercise;
    if(!exercise&&a.posture!=='stand')return finish('Need a stable standing stance before grasping');
    if(!pick&&!exercise&&(!skill||!state.right.grip||state.right.holding!==tool))return finish('Tool is not held');
    const motor=a.motor.status();
    if(!motor.version)return finish(motor.compatible===false?'Grip policy is incompatible with this hand rig':
      'No verified grip yet. Use direct hand control or verify a grip first.');
    if(!pick&&state.right.holding===tool&&!state.left.grip)r.inHand=true;
    else if(state.left.grip||state.right.grip)return finish('Hand occupied');
    a.task=true;
    a.brain.event('Chose '+(pick?'pickup '+pick:skill));
    if(pick){
      if(!portable(pick))return finish('Unknown object');
      r.recovery=recover(env,body,a,pick,!!destination);
    }
  }
  function observe(){
    scene.updateMatrixWorld();
    body.sense(a);
    const seen=a.sight;
    for(const obj of [...env.people,...env.objects]){
      const id=obj.name && obj.person?obj.name:obj.key;
      if(!seen[id]||obj.fixture||obj.movable||obj===a)continue;
      r.obstacles.set(id,{pos:obj.pos.clone(),radius:a.radius+obj.radius+.09,time:r.frames,person:!!obj.person});
    }
    if(seen.board){
      // Plane measurement conditional on a visible first-hit patch.
      r.normal=new V(0,0,-1).transformDirection(kit.board.group.matrixWorld);
      r.center=kit.board.pos.clone();
      r.axis=new V(r.normal.z,0,-r.normal.x);
    }
    if(seen[tool]&&!r.reach){
      r.target=seen[tool].depth.clone();r.seen++;
    }
    r.eyes++;
  }
  function gaze(p){
    const q=a.person.worldToLocal(p.clone());
    a.aim=clamp(Math.atan2(q.x,q.z),-1.31,1.31);
    a.tilt=clamp(Math.atan2(q.y-1.613,Math.max(.025,Math.hypot(q.x,q.z)-.148)),-1.38,1.17);
  }
  function viewInk(){
    const points=scan();
    if(points.length>=5){
      r.seenInk=Math.max(points.length,r.seenInk);
      r.marks=points;
      if(!r.patch)r.patch=mean(points);
    }
    return points.length;
  }
  function go(goal,carrying){
    const d=goal.clone().sub(a.pos);
    const yaw=wrap(Math.atan2(r.normal.x,r.normal.z)-a.angle);
    let x=d.dot(r.axis),z=d.dot(r.normal);
    // Steer away from remembered visible silhouettes. For unknown obstacles,
    // feel out a tangent using shin feedback, widening the angle after each bump.
    const distance=Math.hypot(x,z);
    let nearest=1.6;
    let steerAway=null;
    for(const o of r.obstacles.values()){
      if(o.person&&r.frames-o.time>100)continue;
      const rel=o.pos.clone().sub(a.pos),dx=rel.dot(r.axis),dz=rel.dot(r.normal);
      const along=(dx*x+dz*z)/(distance||1),across=(dx*z-dz*x)/(distance||1);
      if(along<=0||along>=nearest||along>=distance||Math.abs(across)>o.radius)continue;
      const len=Math.max(o.radius,Math.hypot(dx,dz));
      const sin=Math.min(1,o.radius/len)*(across<0?1:-1),cos=Math.sqrt(1-sin*sin);
      steerAway=[cos*dx+sin*dz,cos*dz-sin*dx];nearest=along;
    }
    if(steerAway)[x,z]=steerAway;
    if(a.block&&a.block.at!==r.blockAt){
      r.blockAt=a.block.at;
      if(!r.avoid){
        r.side=a.block.limb==='Right shin'?1:-1;
        r.angle=1.1;
      }else r.angle+=.36;
      r.avoid=.68;
    }
    if(r.avoid>0){
      const k=Math.hypot(z,x)||1,t=r.side*r.angle;
      [x,z]=[(Math.sin(t)*z+Math.cos(t)*x)/k,(Math.cos(t)*z-Math.sin(t)*x)/k];
      r.avoid=Math.max(0,r.avoid-(carrying?.006:.024));
    }
    if(Math.hypot(x,z)<.000005&&Math.abs(yaw)<.000005)return true;
    const [u,v,b]=steer(learned.nav,x,z,yaw,carrying?.006:.024);
    if(Math.abs(yaw)>.000005)body.act(a,{type:'turn',yaw:-radToDeg(b)});
    else a.motion={x:u,z:v,travel:0,servo:true};
    return false;
  }
  // Use the sensed working tip after a regrip: the old hand-to-tip offset
  // no longer applies. The original recurrent state stays frozen during search.
  function resume(s,hand,pressure,depth){
    if(!hand.tip)return;
    const state=r.work,tip=a.person.worldToLocal(hand.tip.clone());
    if(!r.patch&&!wipe)r.patch=r.center.clone().addScaledVector(r.axis,w[7]).setY(w[2]+a.pos.y);
    if(!r.patch){
      gaze(r.center);
      if(r.frames%9===1&&a.sight.board)viewInk();
      if(!r.patch){
        r.status='Looking for blue ink';
        const goal=r.center.clone().addScaledVector(r.normal,-1.38);
        if(returnTo(goal)&&++r.wait>110)finish('No blue ink found');
        return;
      }
    }
    gaze(r.patch);
    const center=r.anchor||r.patch;
    if(r.returning){
      // Keep the loaded tip clear of the working plane while translating.
      const excess=tip.z-.455;
      if(excess>.0001){
        physical.control(a,{side:'right',z:hand.z-Math.min(excess,w[5]/60)});
        return;
      }
      r.status='Returning with '+tool;
      const goal=center.clone().addScaledVector(r.axis,-w[7]).addScaledVector(r.normal,-.572);
      if(!returnTo(goal))return;
      if(wipe&&!r.close){observe();viewInk();r.close=true;}
      r.returning=false;r.nav=null;state.frames=state.loss=0;
    }
    if(!a.sight.board){if(++r.blind>75)finish('Board occluded');return;}
    r.blind=0;
    const focus=wipe?r.marks.reduce((best,p)=>!best||p.distanceToSquared(hand.tip)<best.distanceToSquared(hand.tip)?p:best,null):null;
    if(wipe?!focus:state.samples>=learned.n){
      r.inspect=true;r.check=0;return;
    }
    if(++state.frames>760)return finish('Contact interrupted');
    if(wipe&&pressure)r.marks=r.marks.filter(p=>p.distanceTo(hand.tip)>.028);
    // Integrate exactly the same learned loop only on measured contact.
    guide(w,wipe?null:learned.net,state,hand,pressure,depth);
    const p=a.person.worldToLocal((focus||center).clone());
    if(!wipe){p.x+=state.offset[0];p.y+=state.offset[1];}
    const x=p.x-tip.x,y=p.y-tip.y;
    const rate=(pressure?(wipe?w[13]:w[5]):Math.min(.24,w[5]))/60;
    const gain=Math.min(1,rate/Math.max(1e-7,Math.hypot(x,y)));
    // Get the tip over the outstanding mark before making contact.
    const clearance=wipe&&pressure?0:clamp(Math.hypot(x,y)-.009,0,.059);
    const gap=depth-tip.z-.0007-clearance;
    r.status=pressure?(wipe?'Wiping ink':'Drawing'):'Aiming at board';
    physical.control(a,{side:'right',x:hand.x+x*gain,y:hand.y+y*gain,z:hand.z+clamp(gap,-rate,rate)});
  }
  function returnTo(p){
    const yaw=Math.atan2(r.normal.x,r.normal.z);
    return approach(a,r.nav??={explore:true},{x:p.x,z:p.z,yaw},env.canStand,true);
  }
  function tick(){
    if(!r?.active)return;
    const s=physical.state(a),hand=s.right;
    if(++r.frames>60*42+r.extra)return finish('Time limit · stopped');
    if(r.pick&&!r.exercise&&!r.destination&&!hand.grip&&!r.reach){
      const near=a.sight?.[tool]?.nearHand;
      // Count separate sightings, never repeated physics ticks on one image.
      if(!near)r.near=null;
      else if(r.near?.person!==near)r.near={person:near,since:a.seenAt};
      else if(a.seenAt-r.near.since>=.4)return finish(tool+' is near '+near+'’s hand. I need a clearer view.');
      // Return control to the decision layer instead of chasing a moving target.
      if(r.raised&&a.distance-r.distance>22)return finish('Could not find a clear path to '+tool);
    }
    if(r.raisedFruit){
      const step=r.raisedFruit();
      if(step.error)return finish(step.error);
      if(step.done){r.lifts++;return finish('Standing with apple',true);}
      r.status=step.status;
      return;
    }
    if(r.recovery){
      const d=r.recovery;
      d.tick();r.status=d.status||'Searching floor';r.extra++;
      if(!r.exercise&&d.elapsed>720&&!d.p&&!d.reach)return finish('No stable sight of '+tool);
      if(d.error)return finish(d.error);
      if(r.pick&&!d.reach&&d.high>=6&&!d.p&&d.hint?.y>.22){
        if(tool==='apple'){
          r.recovery=null;r.raisedFruit=raisedApple(env,body,a,d.hint);
          return;
        }
        if(!['pen','eraser','spray'].includes(tool))return finish('Raised '+tool+' seen · use direct reach');
        r.recovery=null;r.raised=true;r.target=d.hint.clone();r.wait=0;
        r.status='Raised '+tool+' in sight';return;
      }
      if(d.done){
        r.lifts++;r.misses+=d.misses;r.heldSeed=d.pose.policy.seed;
        r.recovery=null;
        if(r.destination){r.nav={explore:true};r.status='Resuming walk';return;}
        if(r.pick)return finish('Standing with '+r.pick,true);
        r.nav=null;r.status='Resuming board work';r.reach=true;r.returning=true;
        r.slip=r.wait=r.blind=0;
      }
      return;
    }
    if(r.destination){
      if(hand.holding!==r.pick){
        a.motor.learnReach(r.heldSeed,false);
        if(++r.drops>3)return finish('Repeated loss of '+r.pick);
        r.recovery=recover(env,body,a,r.pick,true);
      }else if(approach(a,r.nav,r.destination,env.canStand,true))finish('Arrived with '+r.pick,true);
      return;
    }
    if(a.posture!=='stand')return finish('Lost standing support');
    if(Math.abs(a.joints[0])+Math.abs(a.joints[1])+Math.abs(a.joints[2])>.0001)return;
    if(r.frames%6===1||!r.eyes)observe();
    if(r.inHand&&r.normal&&!r.reach){r.reach=true;r.returning=true;}
    if(!r.reach&&r.normal&&r.target?.y<.22){
      r.recovery=recover(env,body,a,tool);return;
    }
    if(!r.reach){
      physical.control(a,{side:'left',...restHand(1)});
      if(!r.inHand)physical.control(a,{side:'right',...restHand(-1)});
      if(!r.normal){
        // Seek unobserved directions. If a full sweep is occluded, change
        // viewpoint toward the clearest line of sight and scan from there.
        r.status='Scanning for board';a.aim=0;a.tilt=-.15;
        const bins=r.scanned??=new Map(),bin=Math.round(a.angle*8/Math.PI);
        if(!bins.has(bin))bins.set(bin,Math.min(12,...Object.values(a.sight).map(v=>v.range)));
        if(bins.size>=16){
          const [best]=[...bins].sort((a,b)=>b[1]-a[1])[0];
          const yaw=wrap(best*Math.PI/8-a.angle);
          const [u,v,b]=steer(learned.nav,0,.85,.7*yaw,.022);
          if(Math.abs(yaw)>.02)body.act(a,{type:'turn',yaw:-radToDeg(b)});
          else{
            r.origin??=a.pos.clone();
            if(r.origin.distanceTo(a.pos)>.84||a.block){r.scanned=new Map();r.origin=null;}
            else a.motion={x:u,z:v,travel:0,servo:true};
          }
          return;
        }
        const error=wrap((bin+1)*Math.PI/8-a.angle);
        body.act(a,{type:'turn',yaw:-radToDeg(steer(learned.nav,0,0,error,.02)[2])});return;
      }
      const p=r.target||r.center;
      gaze(p);
      if(!r.target){
        r.status='Finding '+tool;
        const at=go(p.clone().addScaledVector(r.normal,-1.7),false);
        if(at&&++r.wait>90)r.recovery=recover(env,body,a,tool);
        return;
      }
      if(wipe&&!r.patch&&r.frames%18===1&&a.sight.board&&r.center.distanceTo(a.pos)<4.8)viewInk();
      const goal=p.clone().addScaledVector(r.normal,-w[0]).addScaledVector(r.axis,-w[1]);
      r.status=r.avoid>0?'Avoiding obstruction':'Approaching '+tool;
      if(!go(goal,false))return;
      observe();
      if(!a.sight[tool]){if(++r.wait>90)finish('Tool occluded');return;}
      if(Math.abs(hand.pitch-1.38)>.005||hand.fingers.some(f=>f>.02))return;
      r.reach=true;r.status='Grasping '+tool;
      body.act(a,{type:'reach',target:tool,side:'right',grip:true});
      return;
    }
    if(a.motor.status().active)return;
    if(r.pick&&r.raised&&hand.holding===tool&&hand.grip&&hand.pressure){
      r.waitHeld=(r.waitHeld||0)+1;
      if(r.waitHeld>=15)return finish('Holding '+tool,true);
      return;
    }
    if(!r.inspect&&hand.holding!==tool){
      // Don't advance the hand through a missed pressure reading.
      if(++r.slip>4||!hand.pressure){
        if(r.heldSeed){a.motor.learnReach(r.heldSeed,false);r.heldSeed=null;}
        if(!r.exercise)return finish('Lost contact with '+tool);
        if(++r.drops>3)return finish('Repeated loss of '+tool);
        a.brain.event('Lost '+tool+' · paused at '+r.work.samples+' contact samples');
        r.recovery=recover(env,body,a,tool,true);
      }
      return;
    }
    if(r.pick)return;
    r.slip=0;
    const depth=r.center.clone().sub(a.pos).dot(r.normal);
    const pressure=s.contacts.find(c=>c.part==='right tool tip'&&c.material==='board')?.pressure||0;
    const state=r.work;
    if(r.inspect){
      gaze(r.patch);
      r.status=r.recheck?'Changing viewing angle':'Checking board';
      // If the preferred viewing angle is occupied, seek a clear view
      // farther from the board, leaving the working area free for others.
      const cramped=!!r.lifts||!!a.block||r.check>115;
      const goal=r.patch.clone().addScaledVector(r.normal,cramped?-2.15:-1.65)
        .addScaledVector(r.axis,cramped||r.recheck?-.18:(wipe?-.8:1));
      if(go(goal,false)||++r.check>260){
        observe();
        if(!a.sight.board)return finish('View obstructed');
        const n=viewInk();
        // A hand or pen can hide a fine stroke even when the board itself
        // is visible. Try a second angle before reporting a failed mark.
        // Contact alone is never evidence of visible ink.
        if(!wipe&&n<5&&!cramped&&!r.recheck){r.recheck=true;r.check=0;return;}
        return finish(wipe?(n?'Ink still visible':'No blue ink seen'):(n>=5?'Blue ink seen':'No visible ink'));
      }
      return;
    }
    if(r.lifts||r.inHand)return resume(s,hand,pressure,depth);
    if(wipe&&!r.patch){
      gaze(r.center);
      r.status='Looking for blue ink';
      if(r.frames%10===1)viewInk();
      if(++r.wait>120)finish('No blue ink found');
      return;
    }
    if(!r.patch)r.patch=a.person.localToWorld(new V(w[7],w[2],depth));
    gaze(r.patch);
    let focus;
    if(wipe){
      const goal=r.patch.clone().addScaledVector(r.axis,-w[7]).addScaledVector(r.normal,-w[0]-r.center.clone().sub(r.target).dot(r.normal));
      r.status='Carrying eraser';
      if(!go(goal,true))return;
      if(!r.close){
        observe();
        if(viewInk()>=15||++r.wait>4)r.close=true;
        return;
      }
      if(pressure){
        const tip=a.person.localToWorld(new V(hand.x-w[10],hand.y-w[11],depth));
        r.marks=r.marks.filter(p=>p.distanceTo(tip)>.028);
      }
      let nearest=Infinity;
      for(const p of r.marks){
        const q=a.person.worldToLocal(p.clone());
        const d=Math.hypot(q.x+w[10]-hand.x,q.y+w[11]-hand.y);
        if(d<nearest){nearest=d;focus=[q.x,q.y];}
      }
    }
    if(wipe?!focus:state.samples>=learned.n){
      r.inspect=true;r.check=0;return;
    }
    if(wipe){
      r.drift=clamp(r.drift+((state.loss||(!state.pressed&&state.frames>105)) ? .00075 : pressure>0 ? -.00004 : 0),0,.026);
    }
    if(++state.frames>660||state.loss>45)return finish('Contact interrupted');
    if(!a.sight.board){
      if(++r.blind>36)finish('Board occluded');
      return;
    }
    r.blind=0;
    r.status=pressure?(wipe?'Wiping ink':'Drawing'):'Aiming at board';
    if(!wipe&&pressure&&hand.tip&&state.offset){
      const [u,v]=state.offset;
      const anchor=hand.tip.clone().addScaledVector(r.axis,-u);
      anchor.y-=v;anchor.x=r.center.x;
      // An impulse can move the tool between pressure sampling and readout.
      if(!r.anchor)r.anchor=anchor;
      else if(r.anchor.distanceTo(anchor)<.007)r.anchor.lerp(anchor,.11);
    }
    physical.control(a,guide(w,wipe?null:learned.net,state,hand,pressure,depth+r.drift,focus));
  }
  function status(){
    return r===null?previous:{active:r.active,status:r.status,skill:r.pick?'pickup':skill,object:r.pick||tool,recovering:!!r.recovery&&r.active,
       lifts:r.lifts,drops:r.drops,misses:r.misses+(r.recovery?.misses||0),frames:r.frames,seen:r.seen,eyes:r.eyes,ink:r.seenInk,
       contact:r.work.samples,walk:+((r.endDistance??a.distance)-r.distance).toFixed(2)};
  }
  // Preserve the sensor report across reloads. An interrupted trial needs a new decision.
  function restore(report){
    previous=['draw_circle','erase_ink','pickup'].includes(report?.skill)?{...report,active:false,status:report.active?'Interrupted by reload':report.status}:null;
  }
  return {start,finish,status,tick,get skill(){return heldSkill();},restore,reset(){finish('Reset');r=previous=null;},get active(){return !!r?.active;}};
}
