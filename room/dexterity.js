// One continuous joint policy for either participant. No time or phase input.
// Parameters are fit in training/fruit.mjs against real contact forces.
const clip=x=>Math.min(1,Math.max(0,x));
export function muscle(w,mem,h,point,otherLoad){
  const support=h.holding==='apple';
  mem.pressure=clip((mem.pressure||0)+(support?1:-1)*w[15]);
  const load=mem.pressure;
  mem.shared=clip((mem.shared||0)+(otherLoad?w[16]:-.12));
  // Persistent transfer evidence, analogous to a release decision.
  mem.accepted ||= mem.shared>=.999;
  const release=mem.accepted?1:0;
  const u=point[0]+w[0],v=point[1]+w[1],s=point[2]+w[2];
  const proximity=Math.exp(-Math.hypot(h.x-u,h.y-v,h.z-s)/w[11]);
  const f=Math.max(proximity,load);
  const target=[u+w[12]*load+w[17]*release,v+w[13]*load+w[18]*release,s+w[14]*load+w[19]*release];
  const rate=release?w[21]:w[22];
  const cmd={side:'right',pitch:w[3],yaw:w[4],roll:w[5]};
  ['x','y','z'].forEach((k,i)=>cmd[k]=h[k]+Math.max(-rate,Math.min(rate,(target[i]-h[k])*w[23])));
  cmd.fingers=h.pads.map((p,i)=>clip(w[6+i]*f+w[20]*release+p*w[24]));
  return cmd;
}