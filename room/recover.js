import {Vector3 as V} from 'three';
import {restHand} from './hands.js';
import {approach,rotate,attend} from './exchange.js';
import {joints,lowReach} from './lowReach.js';
import {floorGrip} from './floorGrip.js';
import {floorPolicy} from './floorPolicy.js';
import {toolPolicy} from './toolPolicy.js';
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
const norm=(a,p)=>Math.hypot(a.pos.x-p.x,a.pos.z-p.z);
const bearing=(a,p)=>Math.atan2(p.x-a.pos.x,p.z-a.pos.z);
export const portable=key=>key==='apple'||Object.hasOwn(toolPolicy,key);

// Score collision-free viewpoints from the estimated tool axis. Each candidate
// has passed noisy physical lift tests. Failures change the next choice.
function choose(a,d,body,free){
  const candidates=[],models=d.axis?toolPolicy[d.key]:d.key==='ball'?toolPolicy.ball:floorPolicy;
  const preferred=a.motor.prefer(models);
  for(const policy of models){
    const {w,seed}=policy;
    const turns=d.axis?policy.turns:Array.from({length:36},(_,i)=>i*Math.PI/18);
    for(const turn of turns){
      const yaw=wrap(d.axis?d.axisAngle-turn:bearing(a,d.p)-Math.atan2(w[0],w[1])+turn);
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const goal={x:d.p.x-c*w[0]-s*w[1],z:d.p.z+s*w[0]-c*w[1],yaw};
      if(!free(a,goal.x,goal.z)||body.obstructed(a,yaw,joints(w),goal.x,goal.z))continue;
      const id=seed+'/'+turn;
      const score=norm(a,goal)+.14*Math.abs(wrap(yaw-a.angle))+(d.axis?Math.abs(turn)*.72:0)
        +(preferred===policy?0:.23)+4*(d.tried[id]||0);
      candidates.push({goal,score,id,policy});
    }
  }
  return candidates.sort((a,b)=>a.score-b.score)[0];
}

export function recover({scene,physical,canStand},body,a,key,lost=false){
  const wide=key==='ball',fruit=key==='apple';
  const d={key,elapsed:0,attempts:0,misses:0,tried:{},hint:lost?a.arms.right.hand.getWorldPosition(new V()):null};
  function clear(){
    body.halt(a);a.posture='stand';
    Object.assign(d,{nav:{explore:true,tolerance:.00008},p:null,pose:null,reach:null,
      holding:0,lost:0,stableUp:0,stable:0,blind:0,sweep:0,walk:null});
  }
  clear();
  function miss(reason){
    d.misses++;
    if(d.pose){
      a.motor.learnReach(d.pose.policy.seed,false);
      d.tried[d.pose.id]=(d.tried[d.pose.id]||0)+1;
    }
    a.brain.event(reason+' · '+key);
    d.hint=d.p;
    clear();
    if(d.misses>=5)d.error=reason;
  }
  function look(){
    scene.updateMatrixWorld();body.sense(a);
    const eye=a.sight[key];
    if(!eye?.depth)return;
    if(!d.reach){
      if(eye.depth.y>.22){d.hint=eye.depth;d.high=(d.high||0)+1;return;}
      d.high=0;
      const angle=eye.axis?Math.atan2(eye.axis.x,eye.axis.z):0;
      if(!d.p||eye.depth.distanceTo(d.p)>.0006||Math.abs(wrap(angle-d.axisAngle))>.002){
        d.stable=0;d.pose=null;d.nav={explore:true,tolerance:.00008};
      }
      d.p=eye.depth;d.axis=eye.axis;d.axisAngle=angle;d.hint=null;
      d.stable=eye.axis&&Math.abs(eye.axis.y)>.001?0:d.stable+1;
    }
    return eye;
  }
  function search(){
    d.status='Looking for '+key;
    a.aim=0;a.tilt=d.sweep>Math.PI*2?-.42:-.95;
    if(d.hint){
      const yaw=wrap(bearing(a,d.hint)-a.angle);
      if(Math.abs(yaw)>.05){rotate(a,yaw,false);return;}
      d.hint=null;
    }
    // Change viewpoint after a fruitless sweep, including objects behind feet.
    if(d.sweep>12.6){
      if(!d.walk){
        let best=-1;
        for(let i=0;i<24;i++){
          const yaw=a.angle+i*Math.PI/12,x=Math.sin(yaw),z=Math.cos(yaw);
          let r=0;
          while(r<1.45&&canStand(a,a.pos.x+(r+.1)*x,a.pos.z+(r+.1)*z))r+=.1;
          const score=r-.25*Math.abs(wrap(yaw-a.angle));
          if(score>best){best=score;d.walk={x:a.pos.x+x*r,z:a.pos.z+z*r,yaw:a.angle};}
        }
      }
      if(approach(a,d.nav,d.walk,canStand)){d.walk=null;d.sweep=0;}
      return;
    }
    d.sweep+=Math.abs(wrap(a.angle-(d.last??a.angle)));d.last=a.angle;
    rotate(a,.55,false);
  }
  function tick(){
    if(++d.elapsed>3600){d.error='Could not recover '+key+' · '+d.status;return;}
    const hands=physical.state(a),h=hands.right;
    if(!d.reach){
      for(const [side,k] of [['right',-1],['left',1]])physical.control(a,{side,...restHand(k)});
      if(a.joints[2]>.001||a.joints[0]>.001)return;
      if(d.elapsed%4===1)look();
      if(!d.p)return search();
      attend(a,d.p);
      if(d.stable<3){d.status='Watching '+key+' settle';if(++d.blind>128&&!a.sight[key])clear();return;}
      d.pose??=choose(a,d,body,canStand);
      if(!d.pose)return miss('No clear stance');
      d.status='Approaching fallen '+key;
      if(!approach(a,d.nav,d.pose.goal,canStand))return;
      const eye=look();
      if(!d.pose)return;
      if(!eye){if(++d.blind>85)miss('Lost sight at floor level');return;}
      if(Math.abs(h.pitch-1.38)>.01||h.fingers.some(f=>f>.01)||a.swing>.001)return;
      d.reach={key,frames:0};d.attempts++;
    }
    const m=d.reach,{w,seed}=d.pose.policy;
    const supported=h.holding===key&&(!wide||hands.left.holding===key);
    d.status=supported?'Lifting '+key:m.origin?'Gripping '+key:'Bending for '+key;
    attend(a,d.p);
    let point;
    if(!m.origin&&a.joints[2]>=w[3]-.006){
      const eye=look();
      if(eye){
        if(eye.depth.distanceTo(d.p)>.012)return miss('Object moved');
        point=fruit?eye.point:a.person.worldToLocal(eye.depth.clone()).toArray();
      }
    }
    if(fruit){
      const cmd=lowReach(w,a,m,h,point,false);
      if(cmd)physical.control(a,cmd);
    }else floorGrip(w,a,m,hands,point,wide?0:wrap(d.axisAngle-a.angle),wide,physical.control);
    if(supported){
      d.holding++;d.lost=0;
      if(a.joints[2]<.001&&d.holding>10&&++d.stableUp>=12){
        a.motor.learnReach(seed,true);a.flex=null;a.posture='stand';d.done=true;
        a.brain.event('Recovered '+key+' from floor · '+d.attempts+' attempts');
      }
    }else{
      d.stableUp=0;
      if(d.holding&&++d.lost>5)return miss('Grip slipped during lift');
    }
    if(++m.frames>335||(!d.holding&&m.frames>195))miss('No secure floor grip');
  }
  d.tick=tick;return d;
}
