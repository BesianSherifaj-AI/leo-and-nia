// Hens and the cock as jointed birds, built from the simple shapes every animal already shares.
// The engine owns where a bird is and what it does (`mode`); this file only shows it.
// Lengths are metres for a hen with both feet on y=0, looking along +z.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t
const ease=(a,b,t)=>{t=clamp((t-a)/(b-a),0,1);return t*t*(3-2*t)}
const hash=n=>{const v=Math.sin(n*12.9898)*43758.5453;return v-Math.floor(v)}
export const gait={cycle:.26,lift:.045,glide:.5}
export const peck={period:1.05,down:.42,reach:.31}
const hip={x:.045,y:.19},ankle=.018,link=.1,swing=gait.cycle/4
export const fowlScale={hen:1,cock:1.16}
const coat={
  hen:{body:0xd9b679,neck:0xe8cf9f,wing:0xb98f55,tail:0x8f6a3e,comb:1},
  cock:{body:0x9c4f26,neck:0xd98a35,wing:0x6b3018,tail:0x1f3a33,comb:1.6}
}
const red=0xb8322a,horn=0xd8a24a,dark=0x171915

// Height of the head over one peck: a look, one quick strike, a short hold and a slower lift.
export const peckDepth=t=>{t=(t%1+1)%1;return ease(.16,.34,t)*(1-ease(.5,.78,t))}

// One foot over a cycle. In the first half it stands: it moves back exactly as fast as the body goes on.
export function footAt(phase){
  const p=(phase%1+1)%1
  if(p<.5)return {z:swing-gait.cycle*p,y:0}
  const q=(p-.5)*2
  // In the air it starts and lands at rest over the ground, not at rest under the body.
  return {z:gait.cycle*(ease(0,1,q)-q/2)-swing,y:Math.sin(q*Math.PI)*gait.lift}
}

// Where the bird is shown between two engine steps, which come about twice a second.
export function follow(old,a,time){
  const reset=!old||time<old.time||time-old.time>2||Math.hypot(a.x-old.x,a.z-old.z)>1.5
  if(reset)return {x:a.x,z:a.z,tx:a.x,tz:a.z,speed:0,yaw:a.yaw||0,time,way:0,rest:1,stride:0,down:0,sit:a.mode==='roost'&&!a.walk?1:0,pecking:a.mode==='peck'?time:-1}
  const q=old,dt=time-q.time;q.time=time
  if(a.x!==q.tx||a.z!==q.tz){q.tx=a.x;q.tz=a.z;q.speed=Math.hypot(a.x-q.x,a.z-q.z)/gait.glide}
  const left=Math.hypot(q.tx-q.x,q.tz-q.z),step=Math.min(left,q.speed*dt)
  if(step>0){q.x+=(q.tx-q.x)*step/left;q.z+=(q.tz-q.z)*step/left;q.way+=step}
  const still=left-step<1e-4;q.rest=still?q.rest+dt:0
  // A bird between two engine steps of one walk has not stopped.
  const turn=Math.atan2(Math.sin((a.yaw||0)-q.yaw),Math.cos((a.yaw||0)-q.yaw))
  q.yaw+=clamp(turn,-6*dt,6*dt)
  q.stride+=clamp((q.rest>.12?0:clamp(q.speed/.25,0,1))-q.stride,-6*dt,6*dt)
  q.sit+=clamp((still&&(a.mode==='roost'||a.mode==='dust-bathe')?1:0)-q.sit,-1.5*dt,1.5*dt)
  if(a.mode==='peck'&&still){if(q.pecking<0)q.pecking=time}else q.pecking=-1
  // A spell that ends in the middle of a peck still lifts the head at its own speed.
  q.down+=clamp((q.pecking<0?0:peckDepth((time-q.pecking)/peck.period))-q.down,-6*dt,9*dt)
  return q
}

// Calls put(shape,colour,x,y,z,sx,sy,sz,pitch,turn) for every part. Shapes: body, head (unit balls),
// leg (.34 long), tail (.36 cone) and beak (.23 cone), which all stand along their own y axis.
export function poseFowl(kind,q,a,time,put){
  const k=fowlScale[kind]||1,c=coat[kind]||coat.hen,seed=a.phase||0
  const part=(shape,colour,x,y,z,sx,sy,sz,pitch=0,turn=0)=>put(shape,colour,x*k,y*k,z*k,sx*k,sy*k,sz*k,pitch,turn)
  const cycle=q.way/k/gait.cycle,down=q.down
  const breath=Math.sin(time*2.1+seed)*.0015,drop=q.sit*.095,tilt=.8*down-.08*(1-down)
  const hy=hip.y-drop+breath+Math.abs(Math.sin(cycle*Math.PI*2))*.004*q.stride
  const cs=Math.cos(tilt),sn=Math.sin(tilt)
  // A point of the trunk, which tips around the hips.
  const trunk=(y,z)=>[hy+y*cs-z*sn,z*cs+y*sn]
  const on=(shape,colour,x,y,z,sx,sy,sz,pitch=0,turn=0)=>{const [py,pz]=trunk(y,z);part(shape,colour,x,py,pz,sx,sy,sz,pitch+tilt,turn)}
  on('body',c.body,0,.055,.005,.088,.092,.145)
  on('head',c.body,0,.05,.095,.072,.078,.07)
  for(const side of [-1,1])on('head',c.wing,side*.078,.065,-.015,.022,.06,.115,.12)
  const tails=kind==='cock'?[[0,.42,1.5],[-.022,.3,1.35],[.022,.3,1.35],[-.04,.14,1.1],[.04,.14,1.1]]:[[0,.34,.95],[-.025,.26,.85],[.025,.26,.85],[-.045,.18,.7],[.045,.18,.7]]
  const flick=Math.max(0,Math.sin(time*.9+seed*3)-.96)*3
  for(const [x,y,long] of tails){
    const pitch=-.95+y+flick,half=.18*long*.5
    on('tail',c.tail,x,.085+Math.cos(pitch)*half*.7,-.115+Math.sin(pitch)*half*.7,.14,long*.5,.3,pitch)
  }
  // The head holds still over the ground while the body walks under it, then jumps ahead, twice a cycle.
  const p=((cycle*2)%1+1)%1,hold=.62,sway=gait.cycle/2*hold/2
  const bob=(p<hold?sway-gait.cycle/2*p:mix(-sway,sway,ease(hold,1,p)))*q.stride
  const glance=Math.floor(time/1.4+seed),calm=(1-down)*(1-q.stride)*(1-q.sit*.6)
  const look=mix(hash(glance-1+seed)-.5,hash(glance+seed)-.5,ease(0,.12,(time/1.4+seed)%1))*1.5*calm+(a.headYaw||0)*q.stride
  const nod=mix(0,1.2,down)+q.sit*.15,headR=.032,tip=.066
  const upY=.425-drop*1.35,upZ=.15-q.sit*.03+bob
  const headY=mix(upY,.003+Math.sin(1.2)*tip,down),headZ=mix(upZ,peck.reach-Math.cos(1.2)*tip,down)
  const [ny,nz]=trunk(.1,.1),pitch=Math.atan2(headZ-nz,headY-ny),long=Math.hypot(headZ-nz,headY-ny)
  part('head',c.neck,0,mix(ny,headY,.3),mix(nz,headZ,.3),.05,long*.42,.052,pitch)
  part('head',c.neck,0,mix(ny,headY,.66),mix(nz,headZ,.66),.034,long*.42,.036,pitch)
  // Everything on the head turns with it.
  const cn=Math.cos(nod),sN=Math.sin(nod),cl=Math.cos(look),sl=Math.sin(look)
  const skull=(shape,colour,x,y,z,sx,sy,sz,lean=0)=>{
    const h=y*cn-z*sN,f=z*cn+y*sN
    part(shape,colour,x*cl+f*sl,headY+h,headZ+f*cl-x*sl,sx,sy,sz,nod+lean,look)
  }
  skull('head',c.neck,0,0,0,headR*.9,headR,headR*1.15)
  const beak=.036
  skull('beak',horn,0,0,tip-beak/2,.1,beak/.23,.13,Math.PI/2)
  for(let i=0;i<4;i++){const h=.02*c.comb*(i===1||i===2?1.2:.9);skull('beak',red,0,headR*.85+h*.4,.022-i*.014,.05,h/.23,.11)}
  for(const side of [-1,1]){
    skull('head',red,side*.009,-.03-.006*c.comb,.026,.006,.013*c.comb,.009)
    const blink=q.sit>.9||Math.abs((time+seed*.53)%3.9-3.79)<.08?.0016:.006
    skull('eye',dark,side*.027,.007,.016,.004,blink,.006)
  }
  for(let j=0;j<2;j++){
    const side=j?1:-1,walkFoot=footAt(cycle+j*.5),fz=walkFoot.z*q.stride,fy=ankle+walkFoot.y*q.stride
    // Two equal bones from hip to ankle; a bird's visible joint bends backward.
    const dy=hy-fy,d=clamp(Math.hypot(dy,fz),.03,2*link-1e-4),out=Math.sqrt(link*link-d*d/4)
    const jy=(hy+fy)/2+fz/d*out*-1,jz=fz/2-dy/d*out,x=side*hip.x
    const bone=(y0,z0,y1,z1)=>[(y0+y1)/2,(z0+z1)/2,Math.hypot(y1-y0,z1-z0),Math.atan2(z1-z0,y1-y0)]
    const [ty,tz,tl,tp]=bone(jy,jz,hy,0),[sy,sz,sl2,sp]=bone(fy,fz,jy,jz)
    part('head',c.body,x,ty,tz,.03,tl*.62,.036,tp)
    part('leg',horn,x,sy,sz,.1,sl2/.34,.1,sp)
    for(const spread of [-.5,0,.5]){
      const toe=spread?.05:.06
      part('leg',horn,x+Math.sin(spread)*toe/2,fy-ankle+.006,fz+Math.cos(spread)*toe/2,.09,toe/.34,.07,Math.PI/2,spread)
    }
  }
}
