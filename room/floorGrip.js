import {joints} from './lowReach.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const mix=(a,b,u)=>a+(b-a)*u;

// Closed-loop bimanual policy. Inputs are a visible centre and principal
// direction, proprioception and supported load. No time or world positions.
export function floorGrip(w,a,m,hands,point,angle,wide,control){
  const knee=a.joints[2],lean=a.joints[0],h=hands.right;
  const supported=h.holding===m.key&&(!wide||hands.left.holding===m.key);
  m.load=clamp((m.load||0)+(supported?.145:-.33),0,1);
  const v=clamp((w[3]*(1-m.load)-knee)*w[4],-3.5,3.5);
  m.speed=.82*(m.speed||0)+.18*v;
  a.flex=joints(w,clamp(knee+m.speed/60,0,w[3]));
  a.posture=a.flex[2]>.02?'crouch':'stand';
  if(!m.origin){
    if(knee<w[3]-.002||!point)return;
    m.origin=point.slice();m.angle=angle;
  }
  const u=clamp(1-knee/w[3],0,1),c=Math.cos(m.angle),s=Math.sin(m.angle);
  const [x,y,z]=m.origin;
  for(const k of wide?[1,-1]:[1]){
    const side=k===1?'right':'left',hand=hands[side];
    const dz=c*w[7]-s*w[5],dx=c*w[5]+s*w[7];
    const tx=mix(x+dx*k,w[17]*k,u);
    const ty=mix(y+w[6]*Math.cos(w[2])+dz*Math.sin(w[2]),w[18],u);
    const tz=mix(z+dz*Math.cos(w[2])-w[6]*Math.sin(w[2]),w[19],u);
    const gap=Math.hypot(tx-hand.x,ty-hand.y,tz-hand.z);
    const curl=clamp(1-gap/w[16]+m.load,0,1);
    const across=Math.hypot(tx-hand.x,(ty-hand.y)*Math.sin(lean)+(tz-hand.z)*Math.cos(lean));
    const clear=clamp((across-w[21])*w[22],0,.2)*(1-m.load);
    const roll=(w[10]-m.angle)*Math.pow(1-u,w[20]);
    control(a,{side,x:tx,y:ty+clear*Math.cos(lean),z:tz-clear*Math.sin(lean),
      pitch:w[8]-lean,yaw:w[9]*k,roll:roll*k,fingers:w.slice(11,16).map(f=>f*curl)});
  }
}
