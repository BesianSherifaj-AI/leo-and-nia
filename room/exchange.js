import {Vector3 as V, MathUtils} from 'three';
import {restHand} from './hands.js';
import {learned} from './policy.js';
import {steer} from './workbench.js';
import {joints,lowReach} from './lowReach.js';
import {floorPolicy} from './floorPolicy.js';
import {muscle} from './dexterity.js';
import {fruitPolicy} from './fruitPolicy.js';
import {distance,hearingRange} from './mind.js';
import {createPenTransfer} from './transfers.js';

const {clamp}=MathUtils,{g,t}=fruitPolicy;
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const bearing=(a,p)=>Math.atan2(p.x-a.pos.x,p.z-a.pos.z);
const local=(a,p)=>a.person.worldToLocal(p.clone());
const held=h=>h.holding==='apple';
const sole=(h,item)=>h.holding===item&&h.grip&&!h.shared;
const audible=(from,to)=>distance(from,to)<=(to.profile?.hearingRange??hearingRange)&&to.profile?.hearingRange!==0;
export function attend(a,p){
  const q=local(a,p);
  a.aim=clamp(Math.atan2(q.x,q.z),-1.31,1.31);
  a.tilt=clamp(Math.atan2(q.y-1.613,Math.hypot(q.x,q.z)-.148),-1.25,.8);
}
export function rotate(a,error,loaded){
  const y=steer(learned.nav,0,0,wrap(error),.02)[2];
  const limit=.0075*a.motor.carryGain;
  a.motion={turn:loaded?clamp(y,-limit,limit):y};
}
// Pick a reachable stance from the visual estimate and the learned offsets.
// Re-evaluate when a shin encounters an obstruction. No recorded trajectories.
function stance(a,p,x,z,free,known=()=>true){
  const theta=bearing(a,p)-Math.atan2(x,z);
  for(let i=0;i<48;i++){
    const yaw=theta+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/24;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const dx=p.x-c*x-s*z,dz=p.z+s*x-c*z;
    if(known(a,dx,dz,yaw)&&(Math.hypot(dx-a.pos.x,dz-a.pos.z)>.75||free(a,dx,dz,yaw)))return {x:dx,z:dz,yaw};
  }
}
export function approach(a,d,goal,free,loaded=false){
  if(!goal)return false;
  let dx=goal.x-a.pos.x,dz=goal.z-a.pos.z;
  const yaw=wrap(goal.yaw-a.angle),speed=loaded?.009*a.motor.carryGain:.023;
  const dist=Math.hypot(dx,dz);

  if(Math.abs(yaw)>.0005){
    rotate(a,loaded?.22*yaw:yaw,loaded);
    d.speed=0;
    return false;
  }
  if(dist<(d.tolerance||.00035))return true;
  // If tangent following returns to a previously visited pocket, explore
  // the clearest local direction that differs from the last failed heading.
  if(d.best===undefined||dist<d.best-.08){d.best=dist;d.stale=0;}
  if(++d.stale>Math.ceil(1.45/speed)){
    d.stale=0;
    let quality=-Infinity;
    for(let i=0;i<24;i++){
      const theta=i*Math.PI/12,x=Math.sin(theta),z=Math.cos(theta);
      let l=0;
      for(;l<.75&&free(a,a.pos.x+x*l,a.pos.z+z*l);l+=.065);
      const score=l+.17*(x*dx+z*dz)/dist-.32*Math.cos(theta-(d.failed??Math.atan2(dx,dz)));
      if(score>quality){quality=score;d.probe={theta,remaining:l*(d.span||1)/speed};}
    }
    d.failed=d.probe.theta;
    d.span=Math.min(3,(d.span||1)+.65);
  }
  if(d.probe&&d.probe.remaining-->0){
    dx=Math.sin(d.probe.theta)*dist;dz=Math.cos(d.probe.theta)*dist;
  }
  // Local foot clearance only. Prefer the same tangent until the way is open.
  const radius=Math.min(.082,dist);
  let best=-Infinity,choice=0;
  for(let i=0;i<36;i++){
    const angle=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/18;
    const c=Math.cos(a.angle-angle),s=Math.sin(a.angle-angle);
    const [x,z]=steer(learned.nav,c*dx-s*dz,s*dx+c*dz,0,speed);
    const u=Math.cos(a.angle)*x+Math.sin(a.angle)*z,v=Math.cos(a.angle)*z-Math.sin(a.angle)*x;
    const k=radius/Math.hypot(u,v);
    if(!free(a,a.pos.x+u,a.pos.z+v)||!free(a,a.pos.x+u*k,a.pos.z+v*k))continue;
    let merit=Math.cos(angle)+(d.avoid===Math.sign(angle)?.25:0);
    // A near collision is not an open path. Compare measured free space
    // and remember the side that got around a shin obstruction.
    if(d.explore&&dist>.18){
      const horizon=Math.min(.68,dist);
      let gap=radius;
      for(;gap<horizon;gap+=.06){
        if(!free(a,a.pos.x+u*k*gap/radius,a.pos.z+v*k*gap/radius))break;
      }
      merit-=2.8*Math.max(0,horizon-gap);
      if(d.side&&Math.sign(angle)===d.side)merit+=.66;
      if(!i&&gap>=horizon){d.side=0;choice=angle;best=merit;break;}
    }
    if(merit>best){best=merit;choice=angle;}
    if(!i&&!d.explore)break;
  }
  if(!Number.isFinite(best))return false;
  d.avoid=Math.sign(choice);
  if(d.explore&&choice)d.side=d.avoid;
  const c=Math.cos(a.angle-choice),s=Math.sin(a.angle-choice);
  // Limit changes in momentum when stepping around a blockage under load.
  d.speed=loaded?Math.min(choice ? .36*speed : speed,Math.sqrt(dist*.002), (d.speed||0)+.00065):speed;
  const [x,z]=steer(learned.nav,c*dx-s*dz,s*dx+c*dz,0,d.speed);
  a.motion={x,z,travel:0,servo:true};
  return false;
}
// Stand pickup stops on supported lift. It has no partner or transfer state.
// Use the same visual stance, finger policy and load feedback as the exercise.
export function raisedApple({physical,scene,canStand},body,a,initial){
  let target=initial,nav={},pick,close=0,lift=0,seen=0;
  const mem={};
  return function tick(){
    const h=physical.state(a).right;
    if(!pick){
      physical.control(a,{side:'right',...restHand(-1)});
      if(++seen%6===1){
        scene.updateMatrixWorld();
        body.sense(a);
        const sight=a.sight.apple;
        if(sight?.inPocket)return {error:'Apple is in a pocket.'};
        if(sight?.depth && sight.depth.distanceTo(target)>.009){
          nav={};target=sight.depth;
        }
      }
      attend(a,target);
      nav.goal??=stance(a,target,g[25],g[26],canStand);
      if(!nav.goal)return {error:'No clear stance for apple.'};
      if(!approach(a,nav,nav.goal,canStand))return {status:'Approaching apple'};
      body.sense(a);
      if(!a.sight.apple)return {error:'Lost sight of apple.'};
      if(a.sight.apple.depth.distanceTo(target)>.009)return {error:'Apple moved before reach.'};
      pick=a.sight.apple.point;
    }
    physical.control(a,muscle(g,mem,h,pick,false));
    lift=held(h)&&mem.pressure>=1&&h.y>pick[1]+.1?lift+1:0;
    if(lift>=12)return {done:true};
    if(++close>120)return {error:'Could not secure apple grip.'};
    return {status:held(h)?'Lifting apple':'Reaching for apple'};
  };
}

export function createExchange({physical,sims,scene,canStand,objects},body,world){
  let r=null,last=null,serial=0;
  const offerWindow=22;
  const penTransfer=createPenTransfer({physical,scene,canStand,body,approach,rotate,attend,bearing,local,finish});
  const obstacles=objects.filter(o=>!o.fixture&&!o.movable&&o.key!=='stand');
  function roomForLoad(a,x,z,yaw){
    const [u,,v]=r.load||r.pick;
    const dx=x+Math.cos(yaw)*u+Math.sin(yaw)*v,dz=z-Math.sin(yaw)*u+Math.cos(yaw)*v;
    for(const o of r.obstacles.values()){
      if(Math.hypot(dx-o.x,dz-o.z)<o.radius+.18||Math.hypot(x-o.x,z-o.z)<o.radius+a.radius+.06)return false;
    }
    return true;
  }
  function loadClear(a,x,z,yaw=a.angle){
    if(!canStand(a,x,z))return false;
    const [u,,v]=r.load||r.pick;
    const dx=x+Math.cos(yaw)*u+Math.sin(yaw)*v,dz=z-Math.sin(yaw)*u+Math.cos(yaw)*v;
    for(const o of r.obstacles.values()){
      const gap=Math.hypot(dx-o.x,dz-o.z);
      if(gap<o.radius+.155&&gap<Math.hypot(dx-x+a.pos.x-o.x,dz-z+a.pos.z-o.z))return false;
    }
    return true;
  }
  const busy=a=>!!r&&(a===r.giver||a===r.receiver&&r.consent);
  const status=()=>r?r.info:last;
  const sensedOffer=a=>r?.ordinary&&r.receiver===a&&!r.consent?
    {from:r.giver.name,item:r.info.item,id:r.id,secondsLeft:Math.max(0,Math.ceil(offerWindow-(world.clock()-r.start)))}:undefined;
  const coordination=a=>r?.ordinary&&busy(a)?{
    role:a===r.giver?'giver':'receiver',partner:(a===r.giver?r.receiver:r.giver).name,
    item:r.info.item,phase:r.consent?'accepted':'offered',progress:r.info.status,
    seconds:Math.floor(world.clock()-r.start),shared:!!a.sensation?.right?.shared
  }:undefined;
  function finish(reason,ok=false,code=ok?'completed':'failed'){
    if(!r)return;
    const {giver:a,receiver:b,info}=r;
    if(r.ordinary){
      last={...info,active:false,status:reason,ok,code};
      for(const p of r.consent?[a,b]:[a]){
        if(r.consent)body.halt(p);
        p.task=false;
        p.brain.event(reason);
        p.brain.outcome?.(reason,ok,p===a?'offer':'accept',code);
      }
      r=null;
      return;
    }
    if(!r.consent&&!r.deferred)b.brain.cancelInvitation('handoff');
    if(ok&&r.low)a.motor.learnReach(r.low.seed,true);
    last={...info,active:false,status:reason,ok};
    for(const p of (r.deferred?[a]:[a,b])){
      if(busy(p)){body.halt(p);p.task=false;}
      p.brain.event(reason);
      const evidence=info.lifts||info.retries?
        ' Drops '+info.drops+', floor lifts '+info.lifts+', retries '+info.retries+'.':'';
      p.brain.outcome?.(reason+evidence,ok,p===a?'offer_apple':'receive_apple');
    }
    world.notice(reason);r=null;
  }
  function ordinary(a,{type,target,item,askWhileMoving=false,offerId}){
    function reject(reason,code='failed'){
      if(!r&&type==='offer')last={mode:'ordinary',giver:a.name,receiver:target,item,active:false,ok:false,status:reason,code};
      a.brain.event(reason);
      a.brain.outcome?.(reason,false,type,code);
      return false;
    }
    const b=sims.find(p=>p!==a&&p.name===target);
    if(!b||!['apple','pen'].includes(item)||!['offer','accept','decline'].includes(type))return reject('Invalid partner, action or item.');
    const occupied=p=>p.study.active||p.nav.active||p.motion||p.path||p.kick||p.motor.status().active;
    if(type==='offer'){
      if(r)return reject('Busy · handoff already in progress.');
      if(occupied(a))return reject('Busy · finish the active task first.','busy');
      const h=physical.state(a).right;
      if(!sole(h,item))return reject('Need sole support of the '+item+' in my right hand.');
      if(a.posture!=='stand'||!a.motor.status().version)return reject('Need a stable stance and verified grip.');
      if(!audible(a,b))return reject(b.name+' is out of hearing range.','unheard');
      // Hearing a request needs no free hand. Recheck the actual grip on
      // acceptance. Neither an invitation nor a reply can let go for them.
      const canAsk=askWhileMoving&&!b.brain.hasPlayerRequest&&!b.flight&&!b.challengeMove&&
        (b.study.active||b.nav.active||b.motion||b.sensation.right.grip)&&!b.sensation.left.grip;
      if(!canAsk&&(b.sensation.right.grip||b.task||occupied(b)))return reject('Busy · '+b.name+' is occupied.','busy');
      r={id:++serial,ordinary:true,giver:a,receiver:b,start:world.clock(),scan:0,obstacles:new Map(),g:{pressure:1},t:{},nav:{explore:true},follow:{},
        info:{mode:'ordinary',item,giver:a.name,receiver:b.name,active:true,code:'pending',status:'Waiting for '+b.name,
          seen:false,grasp:true,shared:0,solo:0,carried:0,retries:0,drops:0,lifts:0}};
      a.task=true;
      // An old idle draft cannot react to a new offer it never heard.
      if(!b.brain.hasPlayerRequest&&b.brain.busy)b.brain.cancel();
      b.brain.listen(a,a.name+' offers you the '+item+'.',false,true,false,false,r.id);
      return true;
    }
    if(!r||sensedOffer(a)?.item!==item||r.giver!==b||(offerId!=null&&offerId!==r.id))
      return reject('No matching offer pending.');
    if(type==='decline'){
      if(!audible(a,b))return reject('My reply is out of hearing range.','unheard');
      const reason=a.name+' declined the '+item+'.';
      a.brain.outcome?.(reason,true,'decline');
      finish(reason,false,'declined');
      return true;
    }
    const h=physical.state(b).right;
    if(occupied(a)&&!a.brain.hasPlayerRequest&&!a.flight&&!a.challengeMove&&
       !a.sensation.right.grip&&!a.sensation.left.grip&&sole(h,item)&&a.posture==='stand'&&
       a.motor.status().version&&audible(a,b)){
      a.nav.end('I accepted the handoff.');
      a.study.finish('I accepted the handoff.');
      body.halt(a);
    }
    const busy=occupied(a)||a.sensation.right.grip;
    if(!sole(h,item)||busy||a.posture!=='stand'||!a.motor.status().version||!audible(a,b)){
      const reason=busy?'Busy · '+a.name+' cannot reach now.':!sole(h,item)?
        'The '+item+' is no longer supported by giver alone.':'Need a free trained hand and standing support within hearing range.';
      finish(reason,false,busy?'busy':'failed');
      return reject(reason);
    }
    if(item==='apple'){
      // Reconstruct the learned controller's neutral point from proprioception.
      // Preserve the actual wrist orientation of the grip used at pickup.
      r.release=g.slice();
      r.release.splice(3,3,h.pitch,h.yaw,h.roll);
      r.pick=[h.x,h.y,h.z].map((v,i)=>v-g[i]-g[i+12]);
    }
    r.consent=true;r.start=world.clock();r.info.code='accepted';
    r.info.status='Looking for '+a.name;
    a.task=true;
    return true;
  }
  function act(a,type){
    if(typeof type==='object')return ordinary(a,type);
    if(type==='receive_apple'){
      if(!r||r.ordinary||r.deferred||r.receiver!==a||r.consent)return;
      if(a.sensation.right.grip||a.study.active||!a.motor.status().version)return finish(a.name+' needs a free, trained hand.');
      r.consent=true;
      body.halt(a);
      body.act(a,{type:'posture',posture:'stand'});
      a.task=true;
      r.info.status='Looking for apple';
      return;
    }
    if(r)return a.brain.event('An offer is already pending.');
    const b=sims.find(p=>p!==a);
    if(a.sensation.right.grip||!a.motor.status().version){
      const reason='Cannot offer yet. Need a trained free hand.';
      a.brain.event(reason);a.brain.outcome?.(reason,false);return;
    }
    body.halt(a);
    body.act(a,{type:'posture',posture:'stand'});
    r={giver:a,receiver:b,start:world.clock(),scan:0,obstacles:new Map(),g:{},t:{},nav:{},follow:{},
       info:{giver:a.name,receiver:b.name,active:true,status:'Waiting for '+b.name,
             seen:false,grasp:false,shared:0,solo:0,carried:0,retries:0,drops:0,lifts:0}};
    a.task=true;
    // The other resident can start a board task while the model is deciding.
    // Leave that task alone. Send exactly one invitation when it ends.
    if(b.study.active){
      r.deferred=true;
      r.info.status='Waiting for '+b.name+' to finish at the board';
    }else invite();
  }
  function invite(){
    const {giver:a,receiver:b}=r;
    r.deferred=false;r.start=world.clock();
    r.info.status='Waiting for '+b.name;
    const offer=a.name+' offers an apple to '+b.name+'. Accept the handoff?';
    world.notice(offer);
    b.brain.listen(a,offer,true,true,'handoff');
  }
  function retry(reason,drop){
    const {giver:a,receiver:b,info}=r;
    // A new physical pickup requires another explicit decision. Only the
    // exercise can opt into retries and its original search behavior.
    if(r.ordinary){
      if(drop){info.drops++;(r.g.accepted?b:a).motor.slip();}
      return finish(reason,false,drop?'dropped':'failed');
    }
    if(r.low)a.motor.learnReach(r.low.seed,false);
    if(drop){
      (r.g.accepted?b:a).motor.slip();
      info.drops++;
    }
    info.retries++;
    a.brain.event(reason);
    if(info.retries>3)return finish(reason+' Recovery limit reached.');
    // Retain the invitation, obstacle memory and only the last felt direction.
    // Reacquisition must come through the eyes, even if both hands lost contact.
    const here=a.arms.right.hand.getWorldPosition(new V());
    body.halt(a);body.halt(b);
    body.act(a,{type:'posture',posture:'stand'});
    const {giver,receiver,start,found,peer,from,obstacles,consent}=r;
    r={giver,receiver,start,found,peer,from,obstacles,consent,info,scan:0,g:{},t:{},nav:{},follow:{},lostAt:here};
    Object.assign(info,{seen:false,grasp:false,shared:0,solo:0,status:'Searching after missed grip'});
  }
  function tick(){
    if(!r)return;
    const {giver:a,receiver:b,info}=r,now=world.clock();
    if(r.deferred){
      if(now-r.start>45)return finish(b.name+' is still busy.');
      if(!b.study.active)invite();
      return;
    }
    if(r.ordinary&&!r.consent&&!sole(physical.state(a).right,info.item))return finish('Lost sole support of the '+info.item+' before acceptance.',false,'dropped');
    // Allow a separate bounded interval for manipulation after a long
    // visual search. Later sightings cannot extend the deadline again.
    if(now-(r.found??r.start)>(r.consent?65+info.retries*27:offerWindow))return finish('Timed out · '+info.status,false,'timeout');
    if(!r.consent)return;
    if(r.ordinary&&info.item==='pen')return penTransfer(r,now);
    const h=physical.state(a).right,q=physical.state(b).right;
    if(now>=r.scan){
      scene.updateMatrixWorld();
      body.sense(a);body.sense(b);r.scan=now+.095;
      // Remember visible obstacles. Keep the carried load clear as well as the feet.
      for(const o of obstacles){
        const p=a.sight[o.key]?.depth;
        if(p)r.obstacles.set(o.key,{x:p.x,z:p.z,radius:o.radius});
      }
      if(a.sight.apple)info.seen=true;
      if(!r.ordinary&&a.sight.apple&&!r.pick){
        const p=a.sight.apple.depth;
        if(!r.apple||r.apple.distanceTo(p)>.009){
          r.nav={};r.still=now;r.low=null;
        }
        r.apple=p;r.found??=now;
      }
      if(a.sight[b.name])r.peer=a.sight[b.name].depth;
      if(b.sight[a.name])r.from=b.sight[a.name].depth;
      if(r.ordinary&&b.sight.apple)r.hint=b.sight.apple.depth;
    }
    if(!r.take)physical.control(b,{side:'right',...restHand(-1)});
    if(!r.ready){
      if(r.from)attend(b,r.from);
      if(!b.sight[a.name]&&!r.from){b.aim=b.tilt=0;rotate(b,.6,false);}
      else if(r.from)rotate(b,bearing(b,r.from)-b.angle,false);
    }
    if(!r.pick){
      if(r.ordinary)return finish('No held grip to transfer.');
      physical.control(a,{side:'right',...restHand(-1)});
      if(!r.apple){
        a.aim=0;a.tilt=r.lostAt?-.98:-.46;
        if(r.lostAt){
          const err=wrap(bearing(a,r.lostAt)-a.angle);
          if(Math.abs(err)>.045){rotate(a,err,false);return;}
          r.lostAt=null;
        }
        if(info.retries&&!r.explore)a.tilt=-.94;
        // A full sweep without a sighting is negative evidence. Seek parallax.
        r.swept=(r.swept||0)+Math.abs(wrap(a.angle-(r.prev??a.angle)));
        r.prev=a.angle;
        if(r.swept>6.35){
          if(!r.explore){
            // Remember unsuccessful viewpoints. Prefer open, unfamiliar
            // ground over repeatedly stepping sideways along the same wall.
            const searched=r.searched??=[];
            searched.push({x:a.pos.x,z:a.pos.z});
            let goal,score=-Infinity;
            for(let i=0;i<16;i++){
              const angle=a.angle+Math.PI/2+i*Math.PI/8;
              const u=Math.sin(angle),v=Math.cos(angle);
              let step=0;
              while(step<1.16&&canStand(a,a.pos.x+u*(step+.1),a.pos.z+v*(step+.1)))step+=.1;
              const x=a.pos.x+u*step,z=a.pos.z+v*step;
              let quality=step;
              for(const p of searched)quality-=1/(.25+Math.hypot(x-p.x,z-p.z));
              // Extra space to scan around obstacles at the next viewpoint.
              for(const o of r.obstacles.values())quality-=.17/Math.max(.1,Math.hypot(x-o.x,z-o.z)-o.radius);
              if(quality>score){score=quality;goal={x,z,yaw:a.angle};}
            }
            r.explore={goal,at:now};
          }
          if(approach(a,r.explore,r.explore.goal,canStand)||now-r.explore.at>1.8){
            r.explore=null;r.swept=0;
          }
        }else rotate(a,.65,false);
        return;
      }
      attend(a,r.apple);
      if(now-r.still<.14||a.joints[2]>.01)return;
      if(r.apple.y<.74&&!r.low)r.low=a.motor.prefer(floorPolicy);
      const w=r.low?.w;
      info.status=w?'Approaching fallen apple':'Approaching apple';
      const d=r.nav;
      const clear=w?(p,x,z,yaw)=>!body.obstructed(p,yaw,joints(w),x,z):undefined;
      d.explore=!!w;
      if(w&&!d.goal){
        // Reserve room for the carried load to turn after the lift. Use
        // only obstacle sightings and the agent's local clearance checks.
        let best=null,gap=-Infinity;
        const open=(p,x,z,yaw)=>{
          if(!clear(p,x,z,yaw)||!canStand(p,x,z))return false;
          let space=Infinity;
          // A clear body pivot can still press the apple into a wall.
          // Reserve clearance along the outward wrist excursion during flexion.
          const c=Math.cos(yaw),s=Math.sin(yaw);
          const lateral=w[12]+g[0]+g[12],forward=Math.sin(w[2])*.18;
          for(const o of r.obstacles.values()){
            const dx=r.apple.x-o.x,dz=r.apple.z-o.z;
            const path=Math.hypot(dx+c*lateral+s*forward,dz-s*lateral+c*forward)-o.radius;
            const pivot=Math.hypot(x-o.x,z-o.z)-o.radius;
            // If the fruit rests against an obstacle, clearing the
            // fingertips comes before gaining extra turning space.
            space=Math.min(space,pivot,.73+3*(path-.15));
          }
          if(space>gap){best={x,z,yaw};gap=space;}
          return space>.73;
        };
        d.goal=stance(a,r.apple,w[0],w[1],canStand,open)||best;
      }
      d.goal??=stance(a,r.apple,w?w[0]:g[25],w?w[1]:g[26],canStand,clear);
      if(!d.goal&&w)return retry('No room to bend safely.',false);
      if(d.goal&&Math.hypot(d.goal.x-a.pos.x,d.goal.z-a.pos.z)<.74&&!canStand(a,d.goal.x,d.goal.z))d.goal=null;
      if(!approach(a,d,d.goal,canStand))return;
      body.sense(a);
      if(!a.sight.apple){r.apple=null;r.nav={};return;}
      if(a.sight.apple.depth.distanceTo(r.apple)>.009){r.nav={};return;}
      r.pick=a.sight.apple.point;
      r.nav={};r.reach=now;
      info.status=w?'Bending toward apple':'Reaching for apple';
      if(w)info.strategy=r.low.seed;
    }
    if(r.low){
      const w=r.low.w;
      if(!r.g.origin){
        attend(a,r.apple);
        if(a.joints[2]>=w[3]-.006){
          body.sense(a);
          if(a.sight.apple){
            r.pick=a.sight.apple.point;info.status='Reaching at floor level';
          }
        }
      }
      const cmd=lowReach(w,a,r.g,h,a.sight.apple?.point,h.shared===b.name);
      if(cmd)physical.control(a,cmd);
    }else if(r.ordinary){
      const cmd=muscle(r.release,r.g,h,r.pick,h.shared===b.name);
      // Maintain the learned response to measured pad pressure while carrying.
      // Only observed shared pressure may trigger the learned withdrawal.
      physical.control(a,cmd);
    }else physical.control(a,muscle(g,r.g,h,r.pick,h.shared===b.name));
    if(r.g.accepted&&h.shared===b.name)a.evolution?.handoff('right');
    if(held(h)){
      info.grasp=true;
      r.lost=0;
    }else if(info.grasp&&!held(q)&&(r.lost=(r.lost||0)+1)>6){
      return retry('Lost grip on apple.',true);
    }
    if(!info.grasp&&now-r.reach>(r.low?3.65:2))return retry('Failed to grip apple.',false);
    if(!r.ready){
      if(!held(h))return;
      if(r.low&&!r.lifted){
        info.status='Lifting from floor';
        if(a.joints[2]>.001||r.g.pressure<1)return;
        r.lifted=true;info.lifts++;
        a.brain.event('Lifted apple from floor with a secure grip.');
      }else if(!r.ordinary&&!r.low&&(r.g.pressure<1||h.y<r.pick[1]+.155))return;
      info.carried=Math.round((a.distance-(r.atLift??=a.distance))*100)/100;
      a.tilt=0;
      if(!r.peer){
        info.status='Looking for '+b.name;
        a.aim=0;rotate(a,.65,true);return;
      }
      info.status='Carrying to '+b.name;
      attend(a,r.peer);
      const d=r.nav;
      if(!r.load){
        body.sense(a);
        if(a.sight.apple)r.load=local(a,a.sight.apple.depth).toArray();
        else if(r.low||r.ordinary){
          const p=a.arms.right.hand.position;
          r.load=[p.x,p.y,p.z];
        }
      }
      const x=(r.load?.[0]??r.pick[0])+t[25],z=(r.load?.[2]??r.pick[2])+t[26];
      if(d.goal&&!roomForLoad(a,d.goal.x,d.goal.z,d.goal.yaw))d.goal=null;
      d.goal??=stance(a,r.peer,x,z,loadClear,roomForLoad);
      if(d.goal&&Math.hypot(d.goal.x-a.pos.x,d.goal.z-a.pos.z)<.74&&!loadClear(a,d.goal.x,d.goal.z,d.goal.yaw))d.goal=null;
      if(!approach(a,d,d.goal,loadClear,true))return;
      r.ready=true;info.status=b.name+' locating fruit';
    }
    if(!r.take){
      if(!r.follow.goal)body.sense(b);
      if(b.sight.apple)r.fruit=b.sight.apple.depth;
      if(!r.fruit){
        b.aim=0;b.tilt=-.28;
        if(r.ordinary){
          if(r.hint)attend(b,r.hint);
          else if(r.from){
            // At arm's length the item may be below the field of view.
            // Look toward the visible partner's torso before seeking parallax.
            b.tilt=-Math.atan2(.48,Math.max(.12,local(b,r.from).z-.48));
          }
        }
        rotate(b,r.from?bearing(b,r.from)-b.angle:.55,false);return;
      }
      attend(b,r.fruit);
      const d=r.follow;
      d.tolerance=r.low?.011:.00035;
      d.goal??=stance(b,r.fruit,t[25],t[26],canStand);
      if(!approach(b,d,d.goal,canStand))return;
      body.sense(b);
      if(!b.sight.apple){r.fruit=null;r.follow={};return;}
      r.take=b.sight.apple.point;info.status=b.name+' reaching';r.meet=now;
    }
    physical.control(b,muscle(t,r.t,q,r.take,false));
    if(h.shared===b.name&&q.shared===a.name){info.shared++;info.status='Shared support';}
    if(held(q)&&!held(h)&&info.shared){
      info.solo++;
      info.status=b.name+' holding alone';
      if(info.solo>=60)return finish(a.name+' handed the apple to '+b.name+'.',true);
    }else info.solo=0;
    if(now-r.meet>4)return finish('Could not establish independent grip.');
  }
  return {act,tick,busy,status,finish,sensedOffer,coordination,
    reset(){r=last=null;},
    restore(report){
      if(report?.mode!=='ordinary')return;
      last={...report};
      if(!report.active)return;
      const reason='Handoff interrupted by engine restart.';
      Object.assign(last,{active:false,status:reason,ok:false,code:'interrupted'});
      for(const a of sims){
        const giver=report.giver===a.name;
        if(!giver&&report.code!=='accepted')continue;
        if(report.code==='accepted')body.halt(a);
        a.task=false;
        a.brain.outcome?.(reason,false,giver?'offer':'accept');
      }
    },
    answer(a,action){if(!r?.ordinary&&r?.receiver===a&&!r.deferred&&!r.consent&&action?.type!=='receive_apple')finish(a.name+' declined the offer.');}};
}

