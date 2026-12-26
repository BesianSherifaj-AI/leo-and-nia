import * as T from './vendor/three.module.min.js'
import {pitch} from './places.js'
import {h} from './item-spec.js'
import {picnic,fixtures} from './park-details.js'

const {sin,PI}=Math

// The stays and the net share this profile. The roof pitches to a sloping back.
const shoulder=.68,knee=pitch.bar*.89,depth=1.05,foot=.026
const span=(u,v)=>shoulder*u+(depth-shoulder)*u*v

export function goalNet(side){
  const pos=[],lines=[],nx=8,ny=17,nz=30
  function panel(cols,rows,point){
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const k=pos.length/3
      pos.push(...point(i/cols,j/rows))
      if(i)lines.push(k-1,k)
      if(j)lines.push(k-cols-1,k)
    }
  }
  // The shared eaves sag between the corner stays. Extra length pools low down.
  panel(nz,nx,(s,u)=>[side*span(u,0),pitch.bar-(pitch.bar-knee)*u-.16*sin(PI*s)*u-.038*sin(PI*u),pitch.goal*(2*s-1)])
  panel(nz,ny,(s,v)=>{
    const slack=sin(PI*s)*sin(PI*v)
    return [side*(span(1,v)+.113*slack*(.5+v)),knee-(knee-foot)*v-.16*sin(PI*s)*(1-v),pitch.goal*(2*s-1)+.019*slack*sin(s*21+v*6)]
  })
  for(const end of [-1,1])panel(nx,ny,(u,v)=>{
    const loose=sin(PI*u)*sin(PI*v)
    return [side*span(u,v),foot+(pitch.bar-foot-(pitch.bar-knee)*u-.038*sin(PI*u))*(1-v),end*(pitch.goal+.075*loose)]
  })
  const geo=new T.BufferGeometry()
  geo.setIndex(lines)
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage))
  geo.computeBoundingSphere();geo.boundingSphere.radius+=.36
  return geo
}

// Only the part of the net actually reached by the ball stretches. Tracking a
// contact, rather than just a goal, also handles a ball striking the outside.
export function netMotion(geo,side){
  const attr=geo.attributes.position,rest=attr.array.slice(),pull=new Float32Array(attr.count)
  const start=pitch.x+side*pitch.rx
  let age=2,touching=null,dx=0,dz=0
  return (ball,dt)=>{
    const x=ball?side*(ball.x-start):-1,z=ball?ball.z-pitch.z:0,y=ball?.y??0
    let hit=false,back=0
    if(!ball?.hidden&&x>.08&&x<depth+.26&&Math.abs(z)<pitch.goal+.2&&y<pitch.bar+h.football){
      const across=Math.max(0,Math.cos(PI*z/(2*pitch.goal)))
      const eave=knee-.16*across,v=T.MathUtils.clamp((eave-y)/(eave-foot),0,1)
      back=span(1,v)+.113*across*sin(PI*v)*(.5+v)
      const edge=pitch.goal+.075*sin(PI*x/back)*sin(PI*v)
      hit=x<=back+h.football&&(Math.abs(x-back)<=h.football||Math.abs(Math.abs(z)-edge)<=h.football)
    }
    // Loading a scene with a stationary ball against the net is not a strike.
    if(hit&&!touching&&(touching!==null||ball.vx||ball.vz)){
      age=0
      const rear=Math.abs(x-back)<Math.abs(Math.abs(z)-pitch.goal)
      dx=rear?(Math.sign(ball.vx||0)||side):0
      dz=rear?0:(Math.sign(ball.vz||0)||Math.sign(z))
      for(let i=0;i<pull.length;i++){
        const xx=rest[3*i]*side,yy=rest[3*i+1],zz=rest[3*i+2]
        const d2=(xx-x)**2+(yy-y)**2+(zz-z)**2
        const pin=rear?(pitch.goal-Math.abs(zz))*3:Math.min(xx,span(1,(knee-yy)/(knee-foot))-xx)*5
        pull[i]=Math.exp(-d2*2.45)*T.MathUtils.clamp(Math.min(pin,(yy-foot)*8,(pitch.bar-yy)*5),0,1)
      }
    }
    touching=hit
    if(age>=1.25)return
    age+=dt
    const pulse=age>=1.25?0:.37*sin(age*21)*Math.exp(-age*4.4)
    for(let i=0;i<pull.length;i++){
      attr.array[3*i]=rest[3*i]+dx*pulse*pull[i]
      attr.array[3*i+2]=rest[3*i+2]+dz*pulse*pull[i]
    }
    attr.needsUpdate=true
  }
}

function goal(site,make,side){
  const {group,mesh,bake,cyl,pipe,keep}=make
  const x=pitch.x+side*pitch.rx,g=group(site,x,0,pitch.z)
  const tint=side<0?0xa0382d:0x285588,paint=0xe6e3d6,steel=0x5e6059
  const {bar:h,goal:r}=pitch
  const radius=.12
  cyl(g,paint,0,h,0,.047,.047,2*(r-radius),16).rotation.x=PI/2
  for(const end of [-1,1]){
    const z=end*r
    cyl(g,paint,0,(h-radius)/2,z,.047,.047,h-radius,16)
    const elbow=new T.TorusGeometry(radius,.047,16,10,PI/2)
    mesh(g,elbow,paint,0,h-radius,end*(r-radius)).rotation.y=-end*PI/2
    for(const [y,len,rad,c] of [[.08,.16,.05,tint],[.178,.014,.049,tint],[h-.2,.024,.048,steel],[h-.153,.065,.049,tint]]){
      cyl(g,c,0,y,z,rad,rad,len,16)
    }
    const joint=[side*shoulder,knee,z]
    pipe(g,tint,.024,[[0,h-.029,z-end*.029],joint],2)
    pipe(g,tint,.024,[joint,[side*depth,foot,z]],2)
    mesh(g,new T.SphereGeometry(.026,10,6),tint,...joint)
    pipe(g,tint,.024,[[0,foot,z],[side*depth,foot,z]],2)
    for(const dx of [.235,.965]){
      pipe(g,steel,.008,[[side*dx,-.01,z-.05],[side*dx,.059,z-.02],[side*dx,.059,z+.02],[side*dx,-.01,z+.05]],8)
    }
    cyl(g,steel,side*depth,foot,z,.032,.032,.068,12)
  }
  pipe(g,tint,.024,[[side*depth,foot,-r],[side*depth,foot,r]],2)
  bake(g)
  const net=keep(goalNet(side)),lineMat=keep(new T.LineBasicMaterial({color:0xe6e0cc,transparent:true,opacity:.62,depthWrite:false}))
  g.add(new T.LineSegments(net,lineMat))
  const motion=netMotion(net,side),moonlight=new T.Color(0x2e3956)
  return (ball,dt,camera,dark)=>{
    const distance=camera?Math.hypot(camera.x-x,camera.z-pitch.z):10
    lineMat.opacity=Math.min(.74,2.32/Math.max(1,distance))
    lineMat.color.set(0xe6e0cc).lerp(moonlight,Math.min(1,dark*1.18))
    motion(ball,dt)
  }
}

export function createPitch(site,make){
  const goals=[goal(site,make,-1),goal(site,make,1)]
  return (s,dt,time,dark,camera)=>{
    for(const animate of goals)animate(s.items?.football,dt,camera,dark)
  }
}

export function createDetails(site,inner,make){
  fixtures(site,inner,make)
  const map=make.keep(new T.TextureLoader().load(new URL('./textures/park-cloth.webp',import.meta.url).href))
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  picnic(site,make,make.keep(new T.MeshStandardMaterial({map,roughness:1})))
}
