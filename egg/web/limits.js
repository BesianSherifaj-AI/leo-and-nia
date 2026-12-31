import {doorPosts,doorSolid,furnitureSolids,shellContact,stoolSolid} from './world-contact.js'
import {B,cell,index,isSolid,kinds} from './grid.js'
import {itemWidth,itemDepth,itemHeight} from './item-spec.js'
import jointChannels from './joint-channels.js'

// Angles in degrees. These are working envelopes for the rig. Range references:
// https://archive.cdc.gov/www_cdc_gov/ncbddd/jointrom/index_1704899060.html
// https://pubmed.ncbi.nlm.nih.gov/19995681/ (scapular upward rotation).
// Velocity and acceleration are animation budgets, not clinical thresholds.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),unit=x=>clamp(x,0,1)
const channels={...jointChannels.center}
for(const side of ['left','right'])for(const [part,spec] of Object.entries({
  ...jointChannels.side,...Object.fromEntries(jointChannels.curl.keys.map(k=>[k,jointChannels.curl.range]))
}))channels[side+part]=spec
export const jointLimits=Object.fromEntries(Object.entries(channels).map(([k,r])=>[k,r.slice(0,2)]))
export const relaxedFingers=[.26,.19,.25,.31,.37]
export function jointCurl(j,side,digit){
  const key=side+digit,hand=side+'Hand'
  // Saved hand and finger commands use 90 degrees for a unit curl, including thumbs.
  if(j?.[key]!=null)return unit(j[key]/90)
  if(j?.[hand]!=null)return unit(j[hand]/90)
}
export const maxSpeed=k=>channels[k][2]
export function minDuration(k,distance){
  const [,,v,a]=channels[k],d=Math.abs(distance)
  // Cubic smoothstep has peak slope 1.5 and peak curvature 6.
  return Math.max(d*1.5/v,Math.sqrt(6*d/a))
}
// Stop on a sample boundary. Reserve the distance needed to shed the
// remaining speed on following samples, including the final partial step.
export function driveAngle(rates,k,current,target,dt){
  if(!(dt>0))return current
  const [lo,hi,v,a]=channels[k],d=clamp(target,lo,hi)-current,step=a*dt
  const old=rates[k]||0
  const count=Math.max(1,Math.ceil((Math.sqrt(1+8*Math.abs(d)/(step*dt))-1)/2))
  const braking=Math.abs(d)/(dt*count)+.5*(count-1)*step
  const want=Math.sign(d)*Math.min(v,braking)
  const velocity=clamp(want,old-step,old+step)
  // A hard stop takes priority over inertia.
  const next=clamp(current+velocity*dt,lo,hi)
  rates[k]=(next-current)/dt
  return next
}
// Simultaneous commands must share the same available arc. Preserve the
// primary axis, then reduce the second as the first approaches end range.
export function jointTarget(j,k,value){
  const [lo,hi]=jointLimits[k]
  let low=lo,high=hi
  if(k==='headPitch'||k==='torsoPitch'){
    const head=k==='headPitch',yaw=Math.abs(j[head?'headYaw':'torsoYaw']||0)
    const r=1-(head?.36:.34)*unit(yaw/(head?75:48))**2
    low*=r;high*=r
  }else if(k.endsWith('ShoulderOut')){
    const a=j[k.slice(0,-3)]||0
    high*=Math.sqrt(Math.max(0,1-(a/(a<0?75:178))**2))
  }else if(k.endsWith('Wrist')){
    const bend=j[k.slice(0,-5)+'Elbow']||0
    const loss=12*unit((bend-110)/35)
    // Intersect the control range with the original elbow-dependent arc.
    low=Math.max(low,loss-80);high=Math.min(high,80-loss)
  }else if(k.endsWith('Hip')){
    const flex=unit((j[k.slice(0,-3)+'Knee']||0)/55)
    high-=17*(1-flex);low+=12*flex
  }
  return clamp(Number.isFinite(value)?value:0,low,high)
}
export function constrainJoints(p){
  const j=p.joints,m=p.motor
  if(m?.limit)delete m.limit
  if(!j)return false
  let changed=false
  for(const k in j){
    if(!Object.hasOwn(channels,k))continue
    const v=jointTarget(j,k,j[k])
    if(v===j[k])continue
    j[k]=v;changed=true
    if(m)m.limit='My '+k.replace(/([A-Z])/g,' $1').toLowerCase()+' cannot go farther in this pose.'
  }
  return changed
}

// Squared distance between closed line segments. Also covers spheres,
// collinear overlap and parallel segments with disjoint projections.
export function segmentDistance2(a,b,c,d){
  const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z,vx=d.x-c.x,vy=d.y-c.y,vz=d.z-c.z
  const wx=a.x-c.x,wy=a.y-c.y,wz=a.z-c.z
  const uu=ux*ux+uy*uy+uz*uz,uv=ux*vx+uy*vy+uz*vz,vv=vx*vx+vy*vy+vz*vz
  const uw=ux*wx+uy*wy+uz*wz,vw=vx*wx+vy*wy+vz*wz,det=uu*vv-uv*uv
  let s=det>1e-12?unit((uv*vw-vv*uw)/det):0
  const t=vv>1e-12?unit((uv*s+vw)/vv):0
  if(uu>1e-12)s=unit((uv*t-uw)/uu)
  return (wx+s*ux-t*vx)**2+(wy+s*uy-t*vy)**2+(wz+s*uz-t*vz)**2
}
export function capsuleHit(a,b,r,capsules,skip){
  for(const q of capsules){
    if(skip&&skip===q.side&&q.self)continue
    const gap=r+q.r
    if(Math.max(a.y,b.y)+gap<q.low||Math.min(a.y,b.y)-gap>q.high)continue
    // Most limbs in reach of a crowd are apart sideways. Skip the exact distance for those.
    const c=q.a,d=q.b
    if(Math.max(a.x,b.x)+gap<Math.min(c.x,d.x)||Math.min(a.x,b.x)-gap>Math.max(c.x,d.x)||
      Math.max(a.z,b.z)+gap<Math.min(c.z,d.z)||Math.min(a.z,b.z)-gap>Math.max(c.z,d.z))continue
    if(segmentDistance2(a,b,q.a,q.b)<gap*gap)return q.id
  }
  return null
}
// Conservative worker proxies. Rebuild from the solved feet and elbows,
// so moving contacts, crouches, and teleports need no persistent cache.
export function neighbours(s,p,legs=false){
  const out=[]
  for(const name in s.people){
    const q=s.people[name],self=p===q
    if(q.away||!q.feet||!self&&(Math.abs(p.x-q.x)>2.2||Math.abs(p.z-q.z)>2.2))continue
    const m=q.motor||{},c=Math.cos(q.yaw),sn=Math.sin(q.yaw),lean=m.lean||0
    const pt=(r,h,f=0)=>({x:q.x+c*r+sn*f,y:q.y+h,z:q.z+sn*r-c*f})
    const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2})
    const y=.91-q.crouch-(m.drop||0),x=m.shift||0,z=(m.advance||0)-(q.ground?0:.194*unit(q.crouch/.64)*(1-(q.sitProgress||0)))
    const spine=(h,r=0)=>pt(x+r,y+h*Math.cos(lean),z+h*Math.sin(lean))
    const add=(a,b,r,id,side)=>out.push({a,b,r,id:self?id:name+' '+id,side,self,low:Math.min(a.y,b.y),high:Math.max(a.y,b.y)})
    if(!self||legs){
      add(spine(self?.30:0),spine(.45),.137,'torso')
      add(spine(.63),spine(.72),.111,'head')
    }
    for(const side of ['left','right']){
      const sign=side==='left'?-1:1,f=q.feet[side],hand=sign<0?q.left:q.hand
      if(hand){
        const sh=spine(.485,.20*sign),el=q.elbows?.[side]||mid(sh,hand)
        add(el,hand,.039,side+' arm',side)
        add(sh,el,.047,side+' upper arm',side)
      }
      if(!f)continue
      const hip=pt(x+sign*.103,y,z),ankle={x:f.x,y:f.y+.104,z:f.z}
      let knee=q.knees?.[side]
      if(!knee){
        knee=mid(hip,ankle)
        const forward=.11*unit(q.crouch/.6)
        knee.x+=forward*sn;knee.z-=forward*c
      }
      add(hip,knee,.067,side+' thigh',legs?side:null)
      add(knee,ankle,.047,side+' shin',legs?side:null)
      add(ankle,{x:f.x+.13*Math.sin(f.yaw),y:f.y+.046,z:f.z-.13*Math.cos(f.yaw)},.045,side+' shoe',legs?side:null)
    }
  }
  return out
}

const radius=.042,xyz=['x','y','z']
export function obstacles(s,p){
  const boxes=[]
  const add=(id,b,bottom=0)=>{
    if(Math.abs(b.x-p.x)>b.rx+1||Math.abs(b.z-p.z)>b.rz+1||b.top<p.y)return
    boxes.push([id,b.x-b.rx,b.x+b.rx,bottom,b.top,b.z-b.rz,b.z+b.rz])
  }
  if(!s.practiceRoom){
    for(const [id,b] of furnitureSolids(s)){
      // The bench's open space below the seat is used by the seated legs.
      add(id,b,id==='bench'?.39:0)
    }
    if(Math.abs(p.x+4.76)<2&&Math.abs(p.z-.9)<2)add('piano stool',stoolSolid(s),.36)
    if(s.locked)add('the locked door',doorSolid)
    if(Math.abs(p.z-doorSolid.z)<1.5){
      for(const post of doorPosts)add('door frame',post)
    }
  }
  for(const id in s.items){
    const b=s.items[id]
    if(b.hidden)continue
    // Only an import with its own size can touch the body while its centre lies
    // out of reach. Every size in item-spec.js is below .3.
    if(!b.half&&(Math.abs(b.x-p.x)>1.3||Math.abs(b.z-p.z)>1.3))continue
    const w=itemWidth(id,b)??.12
    if(Math.abs(b.x-p.x)>Math.max(1.3,w+1))continue
    const d=itemDepth(id,b)??.12
    if(Math.abs(b.z-p.z)>Math.max(1.3,d+1))continue
    const r=itemHeight(id,b)??.12
    if(b.y+r<p.y-.3||b.y-r>p.y+2.4)continue
    boxes.push([id,b.x-w,b.x+w,b.y-r,b.y+r,b.z-d,b.z+d])
  }
  if(s.grid&&index(s).map.size){
    for(let x=Math.floor((p.x-1)/B);x<=(p.x+1)/B;x++)
      for(let z=Math.floor((p.z-1)/B);z<=(p.z+1)/B;z++)
        for(let y=Math.floor(p.y/B);y<=(p.y+2.1)/B;y++){
          const c=cell(s,x,y,z)
          if(!isSolid(c))continue
          const kind=kinds[c[0]],name=c[0]==='door'||['gate','trapdoor'].includes(kind?.form)?kind.name||c[0]:'block'
          boxes.push([name,x*B,(x+1)*B,y*B,(y+1)*B,z*B,(z+1)*B])
        }
  }
  for(const k in s.people){
    const q=s.people[k]
    if(q!==p&&!q.away&&Math.abs(p.x-q.x)<1.7&&Math.abs(p.z-q.z)<1.7){boxes.near=true;break}
  }
  return boxes
}
// Slab intersection on the whole forearm, including its two rounded ends.
export function intersects(a,b,box,r=radius){
  let lo=0,hi=1,i=1
  for(const k of xyz){
    const min=box[i++]-r,max=box[i++]+r,d=b[k]-a[k]
    if(Math.abs(d)<1e-9){if(a[k]<min||a[k]>max)return false;continue}
    const t=(min-a[k])/d,u=(max-a[k])/d
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u))
    if(lo>hi)return false
  }
  return true
}

// Reduce only the unsafe component of a bow. With both feet planted the
// pelvis and yaw remain fixed, leaving the arms free to slide along a face.
export function guardTrunk(s,p,boxes){
  const m=p.motor,j=p.joints,tilt=(j?.torsoPitch||0)*Math.PI/180
  if(m.trunkBlock)delete m.trunkBlock
  const wanted=(m.lean||0)-tilt
  if(Math.abs(wanted)<.11||p.fall||p.ride||p.ground||p.seated||p.sitProgress||p.action?.op==='greet')return boxes
  boxes??=obstacles(s,p)
  const others=boxes.near?(boxes.bodies??=neighbours(s,p)).filter(c=>!c.self):[]
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
  const back=.194*unit(p.crouch/.64)-(m.advance||0)
  const x=p.x+cs*(m.shift||0)-sn*back,z=p.z+sn*(m.shift||0)+cs*back
  const y=p.y+.91-p.crouch-(m.drop||0)
  function contact(angle){
    const f=Math.sin(angle),u=Math.cos(angle)
    const at=h=>({x:x+sn*f*h,y:y+u*h,z:z-cs*f*h})
    const a=at(.15),b=at(.46),c=at(.635),d=at(.717)
    for(const box of boxes){
      const id=box[0]
      // The telescope footprint includes the open space under its tube.
      if(id==='telescope'&&p.action?.op==='scope')continue
      if(id===p.held||id===p.heldLeft||box[4]<=p.y+.004)continue
      if(intersects(c,d,box,.112)||intersects(a,b,box,.131))return id
    }
    return shellContact(s,a,b,.131)||shellContact(s,c,d,.112)||capsuleHit(a,b,.131,others)||capsuleHit(c,d,.112,others)
  }
  const hit=contact(wanted)
  if(hit&&!contact(0)){
    let lo=0,hi=1
    for(let i=0;i<8;i++){
      const mid=(lo+hi)/2
      if(contact(mid*wanted))hi=mid
      else lo=mid
    }
    m.lean=lo*wanted+tilt
    m.trunkBlock=hit
    m.limit='I cannot lean any farther toward '+hit+'.'
  }
  return boxes
}
