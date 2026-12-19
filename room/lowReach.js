import {muscle} from './dexterity.js';
import {fruitPolicy} from './fruitPolicy.js';

// Flexion and hand control share proprioception and the same measured load.
// w is learned on the solver. There is no clock, action list or object lookup.
export function joints(w,knee=w[3]){
  // Two-link leg. Keep ankle under hip during flexion.
  const hip=-Math.atan2(.376*Math.sin(knee),.415+.376*Math.cos(knee));
  return [w[2]*knee/w[3],hip,knee,.13];
}
export function lowReach(w,a,m,h,seen,partner){
  const load=m.accepted?1:m.pressure||0;
  const knee=a.joints[2],error=w[3]-knee;
  const target=Math.max(0,w[3]*(1-Math.max(0,load-w[5])/(1-w[5])));
  // Damp changes in joint velocity to keep fingertip force within friction limits.
  // Standing with a supported load adds upward knee and shoulder travel
  // to the wrist's own lift. Reserve grip force for that acceleration.
  const rise=h.holding?2.25:3.7;
  const v=Math.max(-rise,Math.min(3.7,(target-knee)*w[4]));
  m.speed=(m.speed||0)*.83+v*.17;
  a.flex=joints(w,Math.max(0,Math.min(w[3],knee+m.speed/60)));
  a.posture=a.flex[2]>.02?'crouch':'stand';
  if(!m.origin){
    if(error>.006||!seen)return;
    m.origin=seen.slice();
  }
  const u=1-knee/w[3];
  const p=m.origin.map((x,i)=>x+w[6+i]+w[12+i]*u);
  // Let the optimizer learn how much clearance helps a low approach.
  const gap=Math.max(0,(p[2]-h.z)*Math.cos(a.joints[0])+(p[1]-h.y)*Math.sin(a.joints[0]));
  p[1]+=Math.min(.31,gap*w[15])*(1-load);
  const g=fruitPolicy.g.slice();
  for(let i=0;i<3;i++)g[i+3]+=w[9+i];
  return muscle(g,m,h,p,partner);
}


