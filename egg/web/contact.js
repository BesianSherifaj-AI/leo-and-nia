// Contact between a hand and another resident's body. The surface comes from the figures the game draws
// (contact-surface.js, measured from their skin and clothes), so a palm and each finger are laid on what is
// really there. Lengths are in the touched body's own measure until they are turned into world metres.
import {shoulderGrid as G,shoulderTop} from './contact-surface.js'

export const gap={palm:.019,finger:.012}  // palm centre and finger joint above the surface, in metres
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
// Height of the top of a shoulder, in metres above the feet at size 1. 0 where there is no body.
export function topAt(who,side,r,f){
  const t=shoulderTop[who]?.[side];if(!t)return 0
  const u=clamp((r-G.r0)/G.step,0,G.rows-1),v=clamp((f-G.f0)/G.step,0,G.columns-1)
  const i=Math.min(G.rows-2,Math.floor(u)),j=Math.min(G.columns-2,Math.floor(v)),a=u-i,b=v-j
  const at=(i,j)=>t[i*G.columns+j]
  const c=[at(i,j),at(i+1,j),at(i,j+1),at(i+1,j+1)]
  // At the edge of the body the surface ends. Do not blend it with nothing.
  if(c.some(h=>!h)){const k=(a<.5?0:1)+(b<.5?0:2);return c[k]/1000}
  return (c[0]*(1-a)*(1-b)+c[1]*a*(1-b)+c[2]*(1-a)*b+c[3]*a*b)/1000
}
// The crown of the shoulder: where a resting palm belongs. Equally far out on the left and the right: judged alone,
// small folds of the shirt put one crown up against the neck and the other out on the arm.
const crowns={}
export function crown(who,side){
  const key=who+side
  if(crowns[key])return crowns[key]
  let best=null
  for(let r=.15;r<=.215;r+=.01){
    // Level across the shoulder, and far enough out that the fingers stay off the neck.
    let f0=0,h=0
    for(let f=-.06;f<=.08;f+=.01){const y=topAt(who,side,r,f);if(y>h){h=y;f0=f}}
    const slope=['left','right'].reduce((sum,each)=>sum+Math.abs(topAt(who,each,r-.03,f0)-topAt(who,each,r+.03,f0)),0)
    if(h&&topAt(who,side,r+.03,f0)&&(!best||slope<best.slope))best={r,f:f0,h,slope}
  }
  return crowns[key]=best
}
function normalAt(who,side,r,f){
  const e=.02,h=topAt(who,side,r,f)
  const dr=((topAt(who,side,r+e,f)||h)-(topAt(who,side,r-e,f)||h))/(2*e),df=((topAt(who,side,r,f+e)||h)-(topAt(who,side,r,f-e)||h))/(2*e)
  const l=Math.hypot(dr,1,df)
  return {r:-dr/l,h:1/l,f:-df/l}
}
// Body measure to world metres. r is counted from the chest line towards this shoulder.
function frame(b,size,side){
  const m=b.motor||{},c=Math.cos(b.yaw),s=Math.sin(b.yaw),sign=side==='right'?1:-1,lean=m.lean||0
  // The surface was measured on a level stance. The shoulder above the loaded leg hangs lower.
  const sink=.03*Math.max(0,sign*(m.pose?.weight||0))
  const point=q=>{
    const r=sign*q.r*size+(m.shift||0),up=(q.h-sink)*size-(b.crouch||0)-(m.drop||0)
    const f=q.f*size+(m.advance||0)+Math.max(0,up-.91)*Math.sin(lean)
    return {x:b.x+c*r+s*f,y:b.y+up,z:b.z+s*r-c*f}
  }
  const turn=q=>({x:c*sign*q.r+s*q.f,y:q.h,z:s*sign*q.r-c*q.f})
  return {point,turn}
}
const fingers={index:[.094,.030],middle:[.101,.009],ring:[.094,-.011],pinky:[.078,-.030]}  // reach from the palm centre, offset towards the thumb
// A palm laid on the crown of b's shoulder with the fingers over the top, pointing to b's back.
// who: 'leo' or 'nia' (whose surface), size: b's size, hand: the size of the reaching resident.
// aside: so far beside the crown, outwards along the shoulder, when another arm needs the room.
export function shoulderRest(b,who,size,side,hand=1,aside=0){
  const best=crown(who,side);if(!best)return null
  const r=best.r+aside,top={r,f:best.f,h:topAt(who,side,r,best.f)}
  const F=frame(b,size,side),n=normalAt(who,side,top.r,top.f),k=hand/size
  const dot=(a,b)=>a.r*b.r+a.h*b.h+a.f*b.f,along=(d)=>{const p=dot(d,n),v={r:d.r-p*n.r,h:d.h-p*n.h,f:d.f-p*n.f},l=Math.hypot(v.r,v.h,v.f);return {r:v.r/l,h:v.h/l,f:v.f/l}}
  const back=along({r:0,h:0,f:-1}),neck=along({r:-1,h:0,f:0})
  const lift=(q,d)=>({r:q.r+n.r*d,h:q.h+n.h*d,f:q.f+n.f*d})
  const centre={r:top.r,h:top.h,f:top.f}
  const pads={}
  for(const [name,[reach,aside]] of Object.entries(fingers)){
    // Walk along the surface: the finger follows it down the back instead of going through it.
    let q={...centre},last=centre.h
    for(let i=1;i<=6;i++){
      const u=i/6,r=centre.r+back.r*reach*k*u+neck.r*aside*k,f=centre.f+back.f*reach*k*u+neck.f*aside*k
      const h=topAt(who,side,r,f)||last-.012
      q={r,h,f};last=h
    }
    pads[name]={...F.point({r:q.r,h:q.h+gap.finger/size,f:q.f}),weight:1}
  }
  const surface=F.point(centre),normal=F.turn(n),axis=F.turn(back)
  const palm=F.point(lift(centre,gap.palm/size))
  return {surface,palm,normal,axis,pads,r:top.r,f:top.f}
}
