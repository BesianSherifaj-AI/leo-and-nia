import {stridePolicy,choose} from './steering.js';
import {strideWeights as w} from './strideWeights.js';
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
const clip=(x,r)=>Math.max(-r,Math.min(r,x));

// A voluntary destination has a short visual memory, not a reference to the
// destination object. All motion goes through the ordinary body and collisions.
export function navigation(a,body,env,clock){
  let job=null;
  function end(message,ok=false){
    if(!job)return;
    const target=job.target;
    job=null;
    body.halt(a);
    a.task=false;
    a.brain.event(target+' · '+message);
    a.brain.outcome(message,ok,'approach');
  }
  function start(target,forConversation=false){
    body.halt(a);
    job={target,forConversation,started:clock(),next:0,last:null,prev:null,seen:-1,scanned:0};
    a.task=true;

  }
  function tick(){
    if(!job||clock()<job.next)return;
    const now=clock(),r=job;
    // Pickup recovery owns the joints until it finishes after a slip.
    if(a.study.active){r.recovering??=now;return;}
    if(r.recovering!==undefined){
      r.started+=now-r.recovering;
      delete r.recovering;
      r.last=r.prev=r.search=null;r.scanned=0;
    }
    if(now-r.started>42)return end('Could not get there. Path or view obstructed.');
    r.next=now+.095;
    if(a.motion)return;
    const upright=a.posture==='stand'&&Math.abs(a.joints[0])+Math.abs(a.joints[1])+Math.abs(a.joints[2])<.12;
    // Never trust a frame captured before the current head/foot movement.
    if(upright)body.sense(a);
    const visual=upright&&a.sight[r.target];
    const sight=visual&&(visual.fixation||visual.depth);
    if(sight){
      r.last={x:sight.x,z:sight.z,y:sight.y};r.seen=now;r.scanned=0;r.search=null;
    }
    if(r.last&&now-r.seen>2.4)r.last=null;
    const goal=({blue:1.38,red:1.29,yellow:1.34,board:.94,console:.74,crate:1.24,bars:1.51,steps:1.31})[r.target]||1.18;
    const dx=r.last?r.last.x-a.pos.x:0,dz=r.last?r.last.z-a.pos.z:0;
    const distance=r.last?Math.hypot(dx,dz):goal;
    // After an unheard offer, try speaking again once the other person
    // is clearly visible nearby. Only the exchange can confirm audibility.
    if(r.forConversation&&sight&&distance<=4&&/^(Leo|Nia)$/.test(r.target))
      return end('Saw '+r.target+' at '+distance.toFixed(2)+' m. Can try speaking again.',true);
    const error=r.last?wrap(Math.atan2(dx,dz)-a.angle):0;
    const decision=choose(w,+upright,+!!r.last,distance,goal,Math.abs(error)<.045?0:error);
    if(!upright){
      if(a.posture!=='stand')return end('Need support on both feet to approach.');
      return;
    }
    a.aim=0;
    a.tilt=r.last?clip(Math.atan2(r.last.y-1.61,distance),.72):-.16;
    // When a complete scan fails, explore from another point. Sample
    // only the same local foot clearances available while walking.
    if(!r.last&&r.scanned>Math.PI*2+.7){
      const {x,z}=a.pos;
      if(!r.search)r.search={x,z};
      if(Math.hypot(x-r.search.x,z-r.search.z)>1.1){
        r.search=null;r.scanned=0;r.prev=null;
      }else{
        const u=r.prev?.x??Math.sin(a.angle),v=r.prev?.z??Math.cos(a.angle);
        return stride(u,v,1.1);
      }
    }
    if(decision===1||(!sight&&decision===3)){
      if(!sight&&decision===3)r.last=null;
      // Only use personal recall to orient the initial scan. Reacquiring an
      // actual sighting is required before a stride or arrival can count.
      let turn=r.last?clip(error,.45):.61;
      if(!r.last&&r.seen<0&&!r.checkedMemory){
        const hint=a.brain.rememberedBearing?.(r.target);
        if(Number.isFinite(hint)&&Math.abs(hint)>.08&&r.scanned<Math.PI)
          turn=clip(hint,.61);
        else r.checkedMemory=true;
      }
      if(!r.last)r.scanned+=Math.abs(turn);

      body.act(a,{type:'turn',yaw:-turn*180/Math.PI});
    }else if(decision===2){
      stride(dx,dz,distance-goal);
    }else if(decision===3&&sight){
      const range=distance.toFixed(2);
      return end('Near '+r.target+' at '+range+' m, confirmed by sight.',true);
    }
    function stride(dx,dz,margin){
      const {x,z}=a.pos;
      const step=stridePolicy(w,dx,dz,(u,v)=>env.canStand(a,x+u,z+v),r.prev,margin);
      if(!step)return end('No room to step.');
      r.prev=step;
      const c=Math.cos(a.angle),s=Math.sin(a.angle);
      body.act(a,{type:'walk',forward:(s*step.x+c*step.z)*step.length,right:(s*step.z-c*step.x)*step.length});
      // Do not turn a single stride into a complete command in the journal.
      if(a.motion)a.motion.guided=true;
    }
  }
  return {tick,start,end,get active(){return !!job;},save(){return job;},
    restore(state){job=state?.target?structuredClone(state):null;}};
}
