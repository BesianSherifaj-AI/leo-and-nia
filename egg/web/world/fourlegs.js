// Cat drawing only. The engine owns the animal. Keep the returned interpolation
// state in the renderer, keyed by animal id. Positions in metres, facing +z.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const approach=(x,y,d)=>x+clamp(y-x,-d,d)
const glide=.5,stepLength=.16
export const dtMax=1/60
const hips=[[-.054,.125],[.054,.125],[-.054,-.125],[.054,-.125]]
function anchor(q,i){
  const [x,z]=hips[i],c=Math.cos(q.yaw),s=Math.sin(q.yaw)
  return {x:q.x+c*x+s*z,z:q.z-s*x+c*z,lift:0}
}

export function followCat(old,a,time){
  if(a.kind!=='cat'||!a.mode)return null
  const {x,y=0,z,yaw=0}=a
  if(![x,y,z,yaw,time,a.headYaw??0,a.phase??0].every(Number.isFinite))throw RangeError('Invalid cat pose')
  if(!old||time<old.time||time-old.time>2||Math.hypot(x-old.x,z-old.z,y-old.y)>1.5){
    const q={x,y,z,yaw,time,tx:x,ty:y,tz:z,left:0,pair:0,progress:0,
      sleep:+(a.mode==='sleep'),sniff:+(a.mode==='sniff'),paws:[]}
    q.paws=hips.map((_,i)=>anchor(q,i))
    return q
  }
  const q={...old,paws:old.paws.map(p=>({...p}))}
  if(q.tx!==x||q.tz!==z||q.ty!==y){
    q.tx=x;q.ty=y;q.tz=z;q.left=glide
  }
  for(let left=time-q.time;left>1e-10;left-=dtMax){
    const dt=Math.min(left,dtMax),dx=x-q.x,dz=z-q.z
    const t=q.left?Math.min(dt/q.left,1):1
    q.x+=dx*t;q.z+=dz*t;q.y+=(y-q.y)*t;q.left=Math.max(0,q.left-dt)
    const turn=Math.atan2(Math.sin(yaw-q.yaw),Math.cos(yaw-q.yaw))
    q.yaw+=clamp(turn,-5*dt,5*dt)
    // World anchors remain fixed until their diagonal pair takes a step.
    const speed=Math.hypot(dx,dz)*t/dt
    const moving=speed>.001||Math.abs(turn)>.001||q.left>0
    q.sleep=approach(q.sleep,+(a.mode==='sleep'&&!moving),dt*2.2)
    q.sniff=approach(q.sniff,+(a.mode==='sniff'),dt*4)
    if(!moving&&!q.progress&&!q.paws.some((p,i)=>{
      const h=anchor(q,i);return Math.hypot(p.x-h.x,p.z-h.z)>.002
    }))continue
    const duration=clamp(stepLength/Math.max(.01,speed),.11,.21)
    const v=Math.min(1,q.progress+dt/duration)
    const u=v*v*(3-2*v),ahead=q.left?Math.min(q.left,duration*.5)/q.left:0
    for(const i of [q.pair,3-q.pair]){
      const p=q.paws[i],h=anchor(q,i)
      if(!q.progress){p.fromX=p.x;p.fromZ=p.z}
      p.x=p.fromX+(h.x+(x-q.x)*ahead-p.fromX)*u
      p.z=p.fromZ+(h.z+(z-q.z)*ahead-p.fromZ)*u
      p.lift=v===1?0:Math.sin(v*Math.PI)*.04
    }
    q.progress=v===1?0:v
    if(!q.progress)q.pair=1-q.pair
  }
  q.time=time
  return q
}

// Same put callback and six instanced geometries as poseFowl. The first four
// small heads after the skull and muzzle are paws, ordered like hips above.
export function poseCat(q,a,time,put){
  if(!q||a.kind!=='cat'||!a.mode)return
  if(!Number.isFinite(time))throw RangeError('Invalid cat time')
  const part=(mesh,color,x,y,z,w,h,d,pitch=0,turn=0)=>put(mesh,color,x,y,z,w,h,d,pitch,turn)
  const fur=0xc79262,cream=0xffe3ba,tabby=0x7e503d
  const phase=time+(a.phase??0),sleep=q.sleep,play=+(a.mode==='play'),climb=+(a.mode==='climb')
  const bob=.002*Math.sin(phase*3)
  const height=.238-.148*sleep-.023*play+bob
  part('body',fur,0,height,0,.087,.087,.202,.09*play-.14*climb)
  const headY=Math.max(.073,height+.048*(1-sleep)-.013*sleep-.168*q.sniff+.03*climb)
  const headZ=.184+.038*q.sniff-.027*sleep
  const look=clamp(a.headYaw??0,-.6,.6)+.35*sleep
  const c=Math.cos(look),s=Math.sin(look)
  function face(mesh,color,x,y,z,w,h,d,pitch=0){
    part(mesh,color,x*c+z*s,headY+y,headZ+z*c-x*s,w,h,d,pitch,look)
  }
  face('head',fur,0,0,0,.077,.069,.072)
  face('head',cream,0,-.015,.054,.044,.028,.031)
  face('beak',0x653431,0,-.008,.084,.09,.08,.07,Math.PI/2)
  for(const side of [-1,1]){
    face('beak',tabby,.045*side,.071,-.012,.24,.32,.21,-.2)
    const blink=sleep>.88||Math.cos(phase*1.8)>.991
    face('eye',0x17231c,.033*side,.013,.063,.011,blink?.001:.014,.008)
  }
  const cy=Math.cos(q.yaw),sy=Math.sin(q.yaw)
  // Two cylinders meet at each elbow or hock. Both ends stay above the
  // surface by at least the transverse radius even when fully folded.
  function bone(x,y,z,X,Y,Z,r,color){
    const dx=X-x,dy=Y-y,dz=Z-z
    part('leg',color,(x+X)/2,(y+Y)/2,(z+Z)/2,r,Math.hypot(dx,dy,dz)/.34,r,
      Math.atan2(Math.hypot(dx,dz),dy),Math.atan2(dx,dz))
  }
  for(let i=0;i<4;i++){
    const [hx,hz]=hips[i],p=q.paws[i],dx=p.x-q.x,dz=p.z-q.z
    const x=dx*cy-dz*sy,z=dz*cy+dx*sy,y=.022+p.lift
    part('head',cream,x,y-.004,z,.024,.018,.034)
    const bend=(i<2?-1:1)*(.046+.036*sleep)
    const kx=(x+hx)/2,ky=(height+y)/2,kz=(hz+z)/2+bend
    bone(x,y,z,kx,ky,kz,.235,cream)
    bone(kx,ky,kz,hx,height,hz,.37,fur)
  }
  part("head",fur,0,(height+headY)/2,.148,.058,.064+Math.abs(height-headY)*.42,.061)
  // Overlap the five tapered sections so a resting tail can curve around the side.
  let x=0,y=height,z=-.16
  for(let i=0;i<5;i++){
    const pitch=-1.45+i*.38+sleep*(-.12-i*.38),turn=.24*Math.sin(phase*(2+play*3)-i*.55)+sleep*i*.65
    const dx=.067*Math.sin(pitch)*Math.sin(turn),dy=.067*Math.cos(pitch),dz=.067*Math.sin(pitch)*Math.cos(turn)
    part('tail',i%2?tabby:fur,x+dx*.5,y+dy*.5,z+dz*.5,.17,.31,.17,pitch,turn)
    x+=dx;y+=dy;z+=dz
  }
}
