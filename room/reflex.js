// Apply a small transient flexion only to fingers already supporting a load.
// Never write it into the resident's commanded pose or attach an object.
export function gripResponse(target,s,dt,previous=0){
  if(!dt||!s?.holding||!s.grip||s.shared||target.releasing||!s.pads)return 0;
  const slip=Math.max(0,(s.slipSpeed||0)-.025);
  const margin=Math.max(0,(s.strain||0)-.89);
  const wanted=Math.min(.045,slip*.38+margin*.18);
  return Math.max(0,previous+Math.max(-dt*.28,Math.min(dt*1.6,wanted-previous)));
}
export function gripTarget(target,s,amount){
  if(!amount)return target;
  return {...target,fingers:target.fingers.map((f,i)=>
    !target.opening?.[i]&&f>.08&&s.pads[i]>.01&&s.pads[i]<1?Math.min(1,f+amount):f)};
}

// The walking rig is kinematic. Use measured toe and heel clearance to
// correct the supporting ankle only, keeping trunk, direction and hands free.
export function supportCorrection(feet){
  if(Math.min(...feet.map(f=>Math.min(f.toe,f.heel)))<=.012)return;
  const foot=feet.reduce((a,b)=>Math.min(a.toe,a.heel)<Math.min(b.toe,b.heel)?a:b);
  const toe=foot.toe<=foot.heel;
  return {i:foot.i,pitch:(toe?1:-1)*Math.min(.24,(Math.min(foot.toe,foot.heel)-.006)/(toe ? .07 : .06))};
}
