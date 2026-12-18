// Local action policy. The training arena and the live body evaluate the same
// features. No object ids, room coordinates, waypoints or elapsed-time moves.
const TAU=Math.PI*2, rays=24;
const directions=Array.from({length:rays},(_,i)=>[Math.cos(i*TAU/rays),Math.sin(i*TAU/rays)]);
export function stridePolicy(w,dx,dz,available,previous,margin) {
  const distance=Math.hypot(dx,dz)||.001;
  const x=dx/distance,z=dz/distance;
  let best=-Infinity,step=null;
  for(const [dot,cross] of directions){
    const u=x*dot+z*cross,v=z*dot-x*cross;
    let clearance=0;
    for(let l=.055;l<.49;l+=.07){
      if(!available(u*l,v*l))break;
      clearance=l;
    }
    if(!clearance)continue;
    const length=Math.min(clearance,Math.max(.055,margin),w[4]);
    const align=previous?previous.x*u+previous.z*v:0;
    const score=w[0]*dot+w[1]*clearance+w[2]*align+w[3]*dot*clearance;
    if(score>best){
      step={x:u,z:v,length};best=score;
    }
  }
  return step;
}
// The choice is scored from the current support, visual error and joint state.
export function choose(w,standing,seen,distance,goal,heading){
  const scores=[w[5]*(1-standing),w[6]*(1-seen)+w[7]*Math.abs(heading),
                w[8]*(distance-goal),w[9]*(goal+.04-distance)];
  return scores.indexOf(Math.max(...scores));
}
