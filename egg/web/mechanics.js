// The worker owns the simulation. Only plain poses, velocities and readings go into a save.
import {loadRapier} from './physics.js'
import {wet} from './machinePlant.js'
import {motors as motorKinds,transmissions} from './machineKit.js'
import {isMachine,partSpec,device,checkAssembly} from './circuits.js'
import {compileSolid} from './solids.js'
import {near,formAt} from './forms.js'
import {B,index,isSolid,spot,solidAt} from './grid.js'
import {land,solids,surfaces,lots,plot,trees,treeHidden,roomSolids} from './places.js'
import {h as half} from './item-spec.js'

const states=new WeakMap(),passive=new WeakMap(),step=1/60,rad=Math.PI/180
const niaComputer='nia computer'
let R,loading,imports=0,loadError
const built=t=>isMachine(t)&&t.parts?.length&&t.done>=t.parts.length
const dynamic=new Set(['wheel','tyre','axle','touch','weight','hinge','slide','spring','damper','winch','airPiston','waterPiston','electricPiston','arm','gripper',...motorKinds])
const external=new Set(['propeller','rotor','fan','float','keel','balloon','parachute','wing','magnet','conveyor','gripper'])
const movable=t=>built(t)&&t.parts.some(p=>dynamic.has(p.kind)||external.has(p.kind))
// Team 33 may inject its already initialised module before the first machine.
export function useMachinePhysics(rapier){
  if(loading||R||!rapier?.World)return false
  R=rapier;loading=Promise.resolve();return true
}
export const owns=(s,id)=>!!movable(s.things?.find(t=>t.id===id))
// A chassis can sit above its tyres or hang below its origin. Query actual
// supporting contact instead of subtracting the height of a generic prop.
export function support(s,id){
  const w=states.get(s),m=w?.machines.get(id)
  if(!m||m.held)return null
  for(const handle of m.colliders.keys()){
    const col=w.world.getCollider(handle)
    let on=null
    w.world.contactPairsWith(col,other=>{
      const name=w.surfaces.get(other.handle)
      if(!name)return
      w.world.contactPair(col,other,(manifold,flipped)=>{
        if(manifold.numSolverContacts()&&manifold.normal().y*(flipped?1:-1)>.5)on=name
      })
    })
    if(on)return on
  }
  return null
}
// How a machine on wheels stands: which way its top points and which wheels touch something.
export function footing(s,id){
  const w=states.get(s),m=w?.machines.get(id)
  if(!m||m.held||!m.root)return null
  const q=m.root.rb.rotation(),wheels={}
  for(const [handle,p] of m.colliders){
    if(p.kind!=='wheel'&&p.kind!=='tyre')continue
    const col=w.world.getCollider(handle)
    w.world.contactPairsWith(col,other=>{
      if(!m.colliders.has(other.handle))w.world.contactPair(col,other,manifold=>{if(manifold.numSolverContacts())wheels[p.id]=true})
    })
    wheels[p.id]??=false
  }
  return {up:1-2*(q.x*q.x+q.z*q.z),wheels}
}
export function ready(s){
  if(!s.things?.some(movable))return Promise.resolve()
  if(!loading){
    imports++
    loading=loadRapier().then(m=>{R=m}).catch(e=>{loadError=e})
  }
  return loading
}
export function diagnostics(s){
  const w=states.get(s)
  return {imports,version:R?.version(),machines:w?.machines.size||0,bodies:w?.world.bodies.len()||0,colliders:w?.world.colliders.len()||0}
}
export function dispose(s){
  passive.delete(s)
  const w=states.get(s)
  if(w){w.events.free();w.world.free();states.delete(s)}
}
const vec=(x=0,y=0,z=0)=>({x,y,z}),xyz=a=>vec(...a)
const add=(a,b)=>vec(a.x+b.x,a.y+b.y,a.z+b.z),sub=(a,b)=>vec(a.x-b.x,a.y-b.y,a.z-b.z),mul=(a,k)=>vec(a.x*k,a.y*k,a.z*k)
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,norm=v=>Math.hypot(v.x,v.y,v.z)
const cross=(a,b)=>vec(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x)
const X=vec(1),Y=vec(0,1),Z=vec(0,0,1)
const axis=(u,a)=>({...mul(u,Math.sin(a/2)),w:Math.cos(a/2)})
const product=(q,r)=>({...add(add(mul(r,q.w),mul(q,r.w)),cross(q,r)),w:q.w*r.w-dot(q,r)})
const rotate=(q,p)=>add(p,mul(cross(q,add(cross(q,p),mul(p,q.w))),2))
const euler=([x,y,z]=[0,0,0])=>product(product(axis(X,x*rad),axis(Y,y*rad)),axis(Z,z*rad))
const unpack=b=>({x:b.qx,y:b.qy,z:b.qz,w:b.qw})
function pose(p,q,last){
  const k=(last&&q.x*last.qx+q.y*last.qy+q.z*last.qz+q.w*last.qw<0?-1:1)/Math.hypot(q.x,q.y,q.z,q.w)
  return {x:p.x,y:p.y,z:p.z,qx:q.x*k,qy:q.y*k,qz:q.z*k,qw:q.w*k}
}
const velocity=b=>vec(b?.vx,b?.vy,b?.vz)
const fault=(part,port,code,text)=>({part,port,code,text})
const origin=(g,b=g.rb.translation(),q=g.rb.rotation())=>sub(b,rotate(q,g.at))

// Bearing and motor links are hinges. Axle ends key the wheel to the rotating shaft.
// A wire never welds two boxes together, even when it is the only link between them.
function groups(t){
  const parts=t.parts.map(p=>{
    const spec=partSpec(p)
    return {...p,at:xyz(p.at),q:euler(p.rot),size:spec.size,spec}
  })
  const byId=new Map(parts.map(p=>[p.id,p])),hinges=[],slides=[]
  for(const p of parts)p.group={members:[p]}
  const rolling=new Set()
  for(const {a,b} of t.links)if(a.endsWith('.through')||b.endsWith('.through')){
    rolling.add(a.split('.')[0]);rolling.add(b.split('.')[0])
  }
  const pin=end=>{const [id,port]=end.split('.');return {p:byId.get(id),port}}
  for(const link of t.links){
    let a=pin(link.a),b=pin(link.b)
    if(b.port==='rod')[a,b]=[b,a]
    if(a.port==='rod'){
      const p=a.p
      slides.push({a:p,b:b.p,p,at:b.p.at,dir:rotate(p.q,X)})
      continue
    }
    const rotor=({p,port})=>port==='shaft'&&(motorKinds.has(p.kind)||p.kind==='hinge')||port==='b'&&transmissions.has(p.kind)
    const bearing=({p,port})=>(p.kind==='axle'||rolling.has(p.id)&&['wheel','tyre'].includes(p.kind))&&port==='mount'
    if(rotor(b)||(!rotor(a)&&bearing(a)))[a,b]=[b,a]
    const analytical=!rolling.has(b.p.id)&&['propeller','rotor','winch','drill','saw','generator'].includes(b.p.kind)||transmissions.has(b.p.kind)&&!['through','shaft'].includes(b.port)
    if(rotor(a)&&!analytical||bearing(b)){
      const active=rotor(a),p=active?a.p:b.p
      const dir=rotate(p.q,p.kind==='servo'?Y:X)
      const at=active?add(p.at,rotate(p.q,xyz(p.spec.ports[a.port].at))):p.at
      hinges.push({a:a.p,b:b.p,p,at,dir,active:active&&p.kind!=='hinge'})
    }else if((a.port==='mount'&&b.port==='mount')||
      (a.p.spec.ports[a.port]?.type==='shaft'&&b.p.spec.ports[b.port]?.type==='shaft')){
      const g=a.p.group,h=b.p.group
      if(g!==h)for(const p of h.members){p.group=g;g.members.push(p)}
    }
  }
  // A single rigid spindle needs one bearing constraint, even with mounts at both ends.
  for(let i=hinges.length-1;i>=0;i--){
    const h=hinges[i]
    if(!h.active&&h.p.kind!=='hinge'&&hinges.some((k,j)=>(k.active||j<i)&&k.a.group===h.a.group&&k.b.group===h.b.group&&Math.abs(dot(k.dir,h.dir))>.999&&norm(cross(sub(k.at,h.at),h.dir))<.003))hinges.splice(i,1)
  }
  const groups=[...new Set(parts.map(p=>p.group))]
  for(const g of groups){
    const first=parts.find(p=>p.group===g)
    g.id=first.id;g.at=first.at
    g.kg=g.members.reduce((n,p)=>n+p.spec.kg,0)
  }
  const root=parts.find(p=>p.kind==='frame')?.group||groups[0]
  let lift=-Infinity
  for(const p of parts){
    const h=[X,Y,Z].reduce((a,u,i)=>a+Math.abs(rotate(p.q,u).y)*p.size[i]/2,0)
    lift=Math.max(lift,h-p.at.y)
  }
  return {groups,parts,hinges,root,lift,slides,spindle:rolling.size>0,loads:parts.filter(p=>external.has(p.kind)),
    magnetic:parts.some(p=>p.material==='steel'||['frame','motor','axle','gear','hook'].includes(p.kind))}
}

// Greedy boxes keep holes open in mobile concavities. Group adjacent samples in
// all three dimensions so a solid brick costs one collider, irrespective of size.
function pieces(s,p){
  const solid=compileSolid(s.work.shelf,p.ref),n=16,cells=new Uint8Array(n**3)
  const centre=i=>(i+.5)/n-.5,idx=(x,y,z)=>x+n*(y+n*z),boxes=[]
  let count=0
  for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(solid.inside(centre(x),centre(y),centre(z))){cells[idx(x,y,z)]=1;count++}
  }
  if(!count)throw Error(p.id+' is empty on the moving 16³ grid.')
  for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(!cells[idx(x,y,z)])continue
    let i=x+1,j=y+1,k=z+1
    while(i<n&&cells[idx(i,y,z)])i++
    rows:while(j<n){for(let a=x;a<i;a++)if(!cells[idx(a,j,z)])break rows;j++}
    slabs:while(k<n){for(let a=x;a<i;a++)for(let b=y;b<j;b++)if(!cells[idx(a,b,k)])break slabs;k++}
    for(let a=x;a<i;a++)for(let b=y;b<j;b++)for(let c=z;c<k;c++)cells[idx(a,b,c)]=0
    const half=[i-x,j-y,k-z].map((v,l)=>p.size[l]*v/(2*n))
    const at=xyz([x+i,y+j,z+k].map((v,l)=>p.size[l]*(v/n-1)/2))
    boxes.push({shape:R.ColliderDesc.cuboid(...half),at,fraction:(i-x)*(j-y)*(k-z)/count})
  }
  if(boxes.length>192)throw Error(p.id+' needs '+boxes.length+' moving boxes. Limit 192 on the 16³ grid.')
  return boxes
}
function partShapes(s,p){
  const [a,b,c]=p.size.map(x=>x/2),D=R.ColliderDesc
  if(p.ref)return pieces(s,p)
  if(['wheel','tyre','axle','motor','smallMotor','geared','stepper','gear','rotor','propeller','bearing'].includes(p.kind)){
    const edge=(p.kind==='wheel'||p.kind==='tyre')?Math.min(a*.42,b*.15):0
    return [{shape:edge?D.roundCylinder(a-edge,b-edge,edge):D.cylinder(a,b),q:axis(Z,-Math.PI/2)}]
  }
  return [{shape:D.cuboid(a,b,c)}]
}
function build(s,w,t,d){
  const m={t,d,groups:[],readings:{},colliders:new Map()},item=s.items?.[t.id]
  try{
    Object.assign(m,groups(checkAssembly(t,s.work.shelf)))
    const base=vec(item?.x??t.x,Math.max(item?.y??-Infinity,t.y+m.lift),item?.z??t.z),yaw=axis(Y,-t.yaw||0)
    m.kg=m.groups.reduce((sum,g)=>sum+g.kg,0)
    for(const g of m.groups){
      m.part=g.id
      const b=d.body?.[g.id],pos=b||add(base,rotate(yaw,g.at)),q=b?unpack(b):yaw,v=velocity(b||item)
      if(![pos.x,pos.y,pos.z,q.x,q.y,q.z,q.w,v.x,v.y,v.z,b?.wx??0,b?.wy??0,b?.wz??0].every(Number.isFinite)||
         Math.abs(Math.hypot(q.x,q.y,q.z,q.w)-1)>.001)throw Error('Invalid saved pose or speed of '+g.id+'.')
      g.rb=w.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(q)
        .setLinvel(v.x,v.y,v.z).setAngvel(vec(b?.wx,b?.wy,b?.wz)).setCcdEnabled(true)
        .setLinearDamping(.016).setAngularDamping(.016).setUserData(t.id))
      for(const p of g.members){
        m.part=p.id
        for(const {shape,q,at,fraction} of partShapes(s,p)){
          const offset=sub(at?add(p.at,rotate(p.q,at)):p.at,g.at)
          shape.setTranslation(offset.x,offset.y,offset.z).setRotation(q?product(p.q,q):p.q)
            .setMass(p.spec.kg*(fraction??1)).setFriction((p.kind==='wheel'||p.kind==='tyre')?(p.params?.grip??p.spec.ratings.grip):.48)
            .setFrictionCombineRule(R.CoefficientCombineRule.Multiply)
            .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
          const col=w.world.createCollider(shape,g.rb)
          m.colliders.set(col.handle,p);w.parts.set(col.handle,m)
          if(p.kind==='tank'||p.kind==='hook')p.payload=col
        }
      }
    }
    m.payloads=m.parts.filter(p=>p.payload)
    m.ranging=m.parts.some(p=>p.kind==='distance')
    for(const h of m.hinges){
      const a=h.a.group,b=h.b.group
      m.part=h.p.id
      if(a===b)throw Error(h.p.id+' cannot turn. Both ends are mounted to the same rigid body.')
      const desc=R.JointData.revolute(sub(h.at,a.at),sub(h.at,b.at),h.dir)
      const joint=h.joint=w.world.createImpulseJoint(desc,a.rb,b.rb,true)
      joint.setContactsEnabled(false)
      if(h.active){
        joint.configureMotorModel(R.MotorModel.ForceBased)
        if(h.p.kind==='servo'){
          const max=h.p.spec.ratings.angleRad??Math.PI/2
          joint.setLimits(-max,max)
        }
      }
    }
    for(const h of m.slides){
      const a=h.a.group,b=h.b.group
      if(a===b)throw Error(h.p.id+' sliding end is fastened to its own base.')
      const desc=R.JointData.prismatic(sub(h.at,a.at),sub(h.at,b.at),h.dir)
      const j=h.joint=w.world.createImpulseJoint(desc,a.rb,b.rb,true)
      j.setContactsEnabled(false);j.setLimits(0,h.p.spec.ratings.strokeM);j.configureMotorModel(R.MotorModel.ForceBased)
    }
    w.machines.set(t.id,m)
    d.physics='running';d.physicsFaults=[]
    return m
  }catch(e){
    remove(w,m);d.physics='error'
    d.physicsFaults=[fault(e.part||m.part||t.parts[0].id,e.port||'mount',e.code||'physics',e.message)]
  }
}
function remove(w,m){
  for(const key of m.colliders.keys())w.parts.delete(key)
  for(const g of m.groups)if(g.rb)w.world.removeRigidBody(g.rb)
  w.machines.delete(m.t.id)
}

function fixed(w,desc,p,q,friction=1){
  desc.setTranslation(p.x,p.y,p.z).setFriction(friction)
  if(q)desc.setRotation(q)
  return w.world.createCollider(desc)
}
function create(s){
  const world=new R.World(vec(0,-9.81)),D=R.ColliderDesc
  world.timestep=step;world.numSolverIterations=10;world.maxCcdSubsteps=3
  const w={world,events:new R.EventQueue(true),machines:new Map(),parts:new Map(),obstacles:new Map(),
    cells:new Map(),forms:new Map(),lots:new Map(),trees:new Map(),seconds:0}
  // A single plane gives small, rounded wheels a stable contact normal even
  // far from the origin. The perimeter below still limits travel on the land.
  const floor=fixed(w,new D(new R.HalfSpace(vec(0,1,0))),vec(0,0,0))
  w.surfaces=new Map([[floor.handle,'floor']])
  for(const [radius,thick,n] of [[(7+land.shell)/2,(land.shell-7)/2,96],[land.edge,.45,160]]){
    for(let i=0;i<n;i++){
      const a=2*Math.PI*(i+.5)/n,x=radius*Math.sin(a),z=radius*Math.cos(a)
      if(radius<8&&z>0&&Math.abs(x)<1.5)continue
      fixed(w,D.cuboid((radius+thick)*Math.tan(Math.PI/n),2,thick),vec(x,2,z),axis(Y,a))
    }
  }
  for(const [name,{x,z,rx,rz,top}] of Object.entries({...solids,...surfaces})){
    if(name===niaComputer)continue
    const col=fixed(w,D.cuboid(rx,top/2,rz),vec(x,top/2,z))
    w.surfaces.set(col.handle,name)
  }
  states.set(s,w)
  return w
}
function formShapes(s,w,f){
  const D=R.ColliderDesc,[a,b,c]=[f.w/2,f.h/2,f.d/2],out=[]
  const q=product(axis(Y,-(f.turn||0)*rad),euler([f.tilt||0,0,f.roll||0]))
  const place=(d,at)=>out.push(fixed(w,d,at?add(f,rotate(q,at)):f,q))
  const hull=points=>place(D.convexHull(new Float32Array(points)))
  // Unit-space points, extruded along either of the two horizontal axes.
  const prism=(points,alongX=false)=>hull([-1,1].flatMap(v=>points.flatMap(([x,y])=>alongX?[a*v,b*y,c*x]:[a*x,b*y,c*v])))
  if(f.shape==='custom'){
    const {positions,indices}=compileSolid(s.work.shelf,f.ref).mesh()
    const scale=[f.w,f.h,f.d],points=positions.map((v,i)=>v*scale[i%3])
    place(D.trimesh(points,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES))
  }else if(f.shape==='box')place(D.cuboid(a,b,c))
  else if(f.shape==='ramp')prism([[-1,-1],[-1,1],[1,-1]],true)
  else if(f.shape==='roof')prism([[-1,-1],[0,1],[1,-1]])
  else if(f.shape==='pyramid')hull([-a,-b,-c,a,-b,-c,-a,-b,c,a,-b,c,0,b,0])
  else if(f.shape==='stairs'){
    const n=Math.max(2,Math.min(40,Math.round(f.h/.25)))
    for(let i=0;i<n;i++)place(D.cuboid(a,b*(n-i)/n,c/n),vec(0,-b*i/n,c*((2*i+1)/n-1)))
  }else if(f.shape==='arch'){
    for(const sign of [-1,1])place(D.cuboid(.16*a,b,c),vec(sign*.84*a,0,0))
    const underside=t=>[.68*Math.cos(t),.12+.6*Math.sin(t)]
    for(let i=0;i<20;i++){
      const u=underside(i*Math.PI/20),v=underside((i+1)*Math.PI/20)
      prism([u,v,[u[0],1],[v[0],1]])
    }
  }else if(f.shape==='ring'){
    for(let i=0;i<32;i++){
      const points=[]
      for(const j of [i,i+1])for(let k=0;k<12;k++){
        const u=j*Math.PI/16,t=k*Math.PI/6,r=.8+.2*Math.cos(t)
        points.push(a*r*Math.cos(u),b*r*Math.sin(u),c*Math.sin(t))
      }
      hull(points)
    }
  }else{
    const points=[]
    for(let i=0;i<32;i++){
      const t=i*Math.PI/16,x=a*Math.cos(t),z=c*Math.sin(t)
      if(f.shape==='tube'||f.shape==='cone'){
        points.push(x,-b,z,...(f.shape==='tube'?[x,b,z]:[0,b,0]))
      }else for(let j=f.shape==='dome'?0:-8;j<=8;j++){
        const r=Math.cos(j*Math.PI/16),y=Math.sin(j*Math.PI/16)
        points.push(x*r,b*(f.shape==='dome'?2*y-1:y),z*r)
      }
    }
    hull(points)
  }
  return out
}

// Revisit a neighbourhood only on crossing a tile, or when a builder edits it.
// Grid changes also belong to the broadcast system, which clears them independently.
function surroundings(s,w){
  const D=R.ColliderDesc,tilesSeen=new Map()
  for(const m of w.machines.values())for(const g of m.groups){
    const p=g.rb.translation()
    const tile=[Math.floor(p.x/4),Math.floor(p.z/4)]
    tilesSeen.set(tile.join(),tile)
  }
  const tiles=[...tilesSeen.keys()].sort().join('/'),points=[...tilesSeen.values()]
  const changed=tiles!==w.tiles
  w.tiles=tiles
  const close=(x,z,extra=0)=>points.some(([i,j])=>Math.abs(x-4*i-2)<w.range+extra&&Math.abs(z-4*j-2)<w.range+extra)
  // The new desk follows nearby machinery so its collider does not alter distant contacts.
  const desk=roomSolids(s)[niaComputer]
  if(changed||desk!==w.niaDeskLayout){
    const nearby=desk&&close(desk.x,desk.z)
    if(w.niaDesk&&(!nearby||desk!==w.niaDeskLayout)){
      w.surfaces.delete(w.niaDesk.handle)
      w.world.removeCollider(w.niaDesk,true)
      w.niaDesk=null
    }
    if(nearby&&!w.niaDesk){
      w.niaDesk=fixed(w,D.cuboid(desk.rx,desk.top/2,desk.rz),vec(desk.x,desk.top/2,desk.z))
      w.surfaces.set(w.niaDesk.handle,niaComputer)
    }
    w.niaDeskLayout=desk
  }
  if(s.locked&&!w.door)w.door=fixed(w,D.cuboid(1.65,1.5,.17),vec(0,1.5,7.12))
  if(!s.locked&&w.door){w.world.removeCollider(w.door,true);w.door=null}
  const grid=s.grid?.cells&&index(s)
  const cellUpdate=k=>{
    const cell=s.grid?.cells?.[k],old=w.cells.get(k)
    if(!old&&!isSolid(cell))return
    const [x,y,z]=spot(k).map(v=>(v+.5)*B),on=isSolid(cell)&&close(x,z),grip=cell?.[0]==='ice'?.04:1
    if(old&&(!on||old.grip!==grip)){w.world.removeCollider(old.col,true);w.cells.delete(k)}
    if(on&&!w.cells.has(k))w.cells.set(k,{col:fixed(w,D.cuboid(B/2,B/2,B/2),vec(x,y,z),null,grip),grip})
  }
  if(changed||grid!==w.grid){
    w.grid=grid
    for(const k of w.cells.keys())cellUpdate(k)
    if(grid){for(const k in grid.cells)cellUpdate(k);grid.changed.take('mechanics')}
  }else if(grid)for(const k of grid.changed.take('mechanics'))cellUpdate(k)
  if(changed||w.formRev!==s.formRev||w.list!==s.forms||w.count!==s.forms?.length){
    const wanted=new Set()
    if(s.forms?.length)for(const [i,j] of points)for(let x=-w.range;x<=w.range;x+=2)for(let z=-w.range;z<=w.range;z+=2)
      for(const f of near(s,i*4+2+x,j*4+2+z))wanted.add(f)
    for(const [f,cols] of w.forms)if(!wanted.has(f)){
      for(const col of cols)w.world.removeCollider(col,true)
      w.forms.delete(f)
    }
    for(const f of wanted)if(!w.forms.has(f))w.forms.set(f,formShapes(s,w,f))
    w.formRev=s.formRev;w.list=s.forms;w.count=s.forms?.length
  }
  if(changed||w.site!==s.arenaSite||w.felled!==s.grid?.felled?.length){
    w.site=s.arenaSite
    trees.forEach((t,i)=>{
      const visible=close(t.x,t.z)&&!treeHidden(s,i)
      if(visible&&!w.trees.has(i))w.trees.set(i,fixed(w,D.cylinder(1.2,.16),vec(t.x,1.2,t.z)))
      if(!visible&&w.trees.has(i)){w.world.removeCollider(w.trees.get(i),true);w.trees.delete(i)}
    })
    w.felled=s.grid?.felled?.length
  }
  if(changed||w.lotList!==s.world||w.lotCount!==s.world?.length){
    const wanted=new Set((s.world||[]).filter(p=>lots[p.lot]&&close(lots[p.lot].x,lots[p.lot].z,5.4)))
    for(const [p,cols] of w.lots)if(!wanted.has(p)){
      for(const c of cols)w.world.removeCollider(c,true)
      w.lots.delete(p)
    }
    for(const p of wanted)if(!w.lots.has(p)){
      const t=lots[p.lot],q=axis(Y,t.yaw+Math.PI),h=plot.size*plot.far/2
      w.lots.set(p,p.cells.map(([x,y,z])=>fixed(w,D.cuboid(h,h,h),add(vec(t.x,0,t.z),rotate(q,mul(vec(x-4.5,y+.5,z-4.5),2*h))),q)))
    }
    w.lotList=s.world;w.lotCount=s.world?.length
  }
  const alive=new Set()
  function obstacle(id,p,shape){
    if(!close(p.x,p.z))return
    alive.add(id)
    let b=w.obstacles.get(id)
    if(!b){
      b=w.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,p.y,p.z).setUserData(id))
      w.world.createCollider(shape().setFriction(.75),b);w.obstacles.set(id,b)
    }
    b.setNextKinematicTranslation(p)
  }
  for(const [name,p] of Object.entries(s.people||{}))if(!p.away&&!p.ride)
    obstacle('person.'+name,vec(p.x,(p.y||0)+.85,p.z),()=>D.capsule(.63,.22))
  for(const [id,p] of Object.entries(s.items||{}))if(!p.hidden&&!w.machines.has(id)&&!w.stored.has(id))
    obstacle(id,p,()=>D.ball(half[id]||.1))
  for(const t of s.things||[])if(!movable(t)&&t.big&&t.done===t.parts?.length)
    obstacle(t.id,vec(t.x,t.y+t.big/2,t.z),()=>D.cuboid(t.big/2,t.big/2,t.big/2))
  for(const [id,b] of w.obstacles)if(!alive.has(id)){w.world.removeRigidBody(b);w.obstacles.delete(id)}
}

function motors(m,drive){
  for(const h of m.hinges)if(h.active){
    const d=drive?.[h.p.id],servo=h.p.kind==='servo'
    const limit=d?.maxNm||0,target=(servo?d?.angleRad:d?.radSec)||0
    if(h.limit===limit&&h.target===target)continue
    h.limit=limit;h.target=target
    h.k=servo?7:0;h.damping=servo?.16:.08
    if(servo)h.joint.configureMotorPosition(target,h.k,h.damping)
    else h.joint.configureMotorVelocity(target,h.damping)
    h.joint.setMotorMaxForce(limit)
    h.a.group.rb.wakeUp();h.b.group.rb.wakeUp()
  }
}
// A machine in a hand is no solver body, but its motors still turn what sits on
// their own shaft. Nothing else moves, so the hold stays where it is.
function turnInHand(m){
  for(const h of m.hinges)if(h.active&&!h.k){
    const g=h.b.group,same=k=>Math.abs(dot(k.dir,h.dir))>.999&&norm(cross(sub(k.at,h.at),h.dir))<.003
    h.free??=g!==m.root&&!m.slides.some(q=>q.a.group===g||q.b.group===g)&&
      m.hinges.every(k=>k===h||k.a.group!==g&&k.b.group!==g||!k.active&&same(k))
    if(!h.free)continue
    const want=h.limit?h.target:0,change=(want?60:20)*step
    h.spin=(h.spin||0)+Math.max(-change,Math.min(change,want-(h.spin||0)))
    const dir=rotate(h.a.group.rb.rotation(),h.dir),r=product(axis(dir,h.spin*step),g.rb.rotation()),size=Math.hypot(r.x,r.y,r.z,r.w)
    const a=h.a.group,now={x:r.x/size,y:r.y/size,z:r.z/size,w:r.w/size}
    // Both sides of the shaft keep meeting in one point.
    const at=add(a.rb.translation(),rotate(a.rb.rotation(),sub(h.at,a.at)))
    g.rb.setRotation(now,false);g.rb.setTranslation(sub(at,rotate(now,sub(h.at,g.at))),false)
    g.rb.setAngvel(mul(dir,h.spin),false)
  }
}
// Integrate forces at their actual application points, so asymmetric thrust can tip a craft.
function applyLoads(m,w){
  if(m.held)return
  for(const p of m.payloads){
    const mass=p.spec.kg+(m.d.signals[p.id]?.massKg??0)
    if(p.lastMass===mass)continue
    p.payload.setMass(mass);p.group.rb.recomputeMassPropertiesFromColliders()
    p.group.rb.wakeUp();p.lastMass=mass
  }
  for(const p of m.loads){
    const g=p.group,rb=g.rb,q=rb.rotation(),r=product(q,p.q),v=rb.linvel()
    const pos=add(rb.translation(),rotate(q,sub(p.at,g.at))),sig=m.d.signals[p.id]||{}
    const [a,b,c]=p.size,kind=p.kind,ratings=p.spec.ratings
    const push=(dir,n)=>{
      if(!n||!Number.isFinite(n))return
      const impulse=Math.min(2*rb.mass(),Math.abs(n)*step)*Math.sign(n)
      rb.applyImpulseAtPoint(mul(dir,impulse),pos,true)
    }
    if(sig.thrustN)push(rotate(r,X),sig.thrustN)
    if(kind==='float'&&wet(pos.x,pos.y-b/2,pos.z)){
      const depth=Math.min(1,(.06-pos.y)/b+.5)
      push(Y,Math.max(0,9810*a*b*c*ratings.displacement*depth-v.y*3))
      push(v,-Math.min(2,norm(v)*.6))
    }
    if(kind==='keel'&&wet(pos.x,pos.y-b/2,pos.z)){
      const lateral=rotate(r,X),u=dot(lateral,v)
      push(lateral,-500*ratings.drag*b*c*u*Math.abs(u))
    }
    if(kind==='balloon')push(Y,9.81*ratings.lift*a*b*c*Math.PI/6)
    if(kind==='wing'){
      const air=dot(rotate(r,Z),v)
      push(rotate(r,Y),.6125*ratings.lift*a*c*air*air)
      push(v,-.05*a*c*norm(v))
    }
    if(kind==='parachute'&&v.y<0)push(v,-.6125*ratings.drag*a*c*norm(v))
    if(kind==='magnet'&&sig.forceN||kind==='conveyor'&&sig.mps||kind==='gripper'&&sig.extensionM){
      for(const other of w.machines.values())if(other!==m&&!other.held){
        const body=other.root.rb,delta=sub(pos,body.worldCom()),dist=norm(delta)
        if(dist<.001||dist>Math.max(.13,a))continue
        if(kind==='magnet'&&!other.magnetic)continue
        const dv=kind==='conveyor'?sub(mul(rotate(r,X),sig.mps),body.linvel()):add(mul(delta,7),sub(v,body.linvel()))
        const strength=kind==='conveyor'?3:sig.forceN*(kind==='magnet'?Math.min(1,(.035/dist)**2):1)
        const impulse=mul(dv,Math.min(body.mass()*.25,strength*step/Math.max(.001,norm(dv))))
        body.applyImpulse(impulse,true);rb.applyImpulseAtPoint(mul(impulse,-1),pos,true)
      }
    }
  }
  for(const h of m.slides){
    const sig=m.d.signals[h.p.id]||{},r=h.p.spec.ratings
    if(h.p.kind==='slide')continue
    const passive=['spring','damper'].includes(h.p.kind)
    h.joint.configureMotorPosition(sig.extensionM??0,passive?r.stiffness??0:1600,passive?r.damping??.35:14)
    h.joint.setMotorMaxForce(passive?100:sig.forceN??0)
    if(h.last!==sig.extensionM){h.a.group.rb.wakeUp();h.b.group.rb.wakeUp();h.last=sig.extensionM}
  }
}
function contacts(w,reset=true){
  if(reset)for(const m of w.machines.values())m.forces=new Map()
  w.events.drainContactForceEvents(e=>{
    const force=e.totalForceMagnitude()
    for(const key of [e.collider1(),e.collider2()]){
      const m=w.parts.get(key)
      if(!m)continue
      const p=m.colliders.get(key)
      m.forces.set(p,Math.max(force,m.forces.get(p)||0))
    }
  })
}
function snapshot(m,s,w){
  const {d,t,root}=m,readings={},faults=[],body={},view={}
  for(const g of m.groups){
    const pos=g.rb.translation(),q=g.rb.rotation(),v=g.rb.linvel(),a=g.rb.angvel()
    if(!Number.isFinite(norm(pos)+norm(v)+norm(a)+q.w))throw Error('Unstable body '+g.id+'. Simulation stopped.')
    body[g.id]={...pose(pos,q,d.body?.[g.id]),vx:v.x,vy:v.y,vz:v.z,wx:a.x,wy:a.y,wz:a.z}
    for(const p of g.members){
      const centre=add(pos,rotate(q,sub(p.at,g.at))),r=product(q,p.q)
      view[p.id]=pose(centre,r,d.pose?.[p.id])
      const force=m.forces?.get(p)||0,reading={}
      if(['touch','weight','saw','drill'].includes(p.kind))
        reading.contactN=force||g.rb.isSleeping()&&m.readings[p.id]?.contactN||0
      if(p.kind==='water')reading.wet=Number(wet(centre.x,centre.y,centre.z))
      if(force>m.kg*25){
        reading.impactN=force
        m.impact={part:p.id,force,left:.32}
      }
      if((p.kind==='wheel'||p.kind==='tyre')||p.kind==='axle'){
        const axle=rotate(r,X)
        reading.radSec=dot(a,axle)
        if((p.kind==='wheel'||p.kind==='tyre')){
          const forward=cross(axle,Y),length=norm(forward)||1
          const bottom=add(centre,mul(cross(axle,forward),p.size[1]/(2*length)))
          reading.slipMps=Math.abs(dot(g.rb.velocityAtPoint(bottom),forward)/length)
          reading.contact=force>0||g.rb.isSleeping()&&!!m.readings[p.id]?.contact
        }
      }
      if(p.kind==='tilt')reading.tiltRad=Math.acos(Math.max(-1,Math.min(1,rotate(r,Y).y)))
      if(p.kind==='distance'){
        const dir=rotate(r,mul(Z,-1)),range=p.spec.ratings.rangeM
        const ray=new R.Ray(add(centre,mul(dir,p.size[2]/2)),dir)
        reading.distanceM=w.world.castRay(ray,range,true,undefined,undefined,undefined,undefined,
          col=>col.parent()?.userData!==t.id)?.timeOfImpact??range
      }
      if(Object.keys(reading).length)readings[p.id]=reading
    }
  }
  for(const h of m.hinges){
    const a=h.a.group.rb,b=h.b.group.rb,q=a.rotation()
    const delta=sub(add(a.translation(),rotate(q,sub(h.at,h.a.group.at))),
      add(b.translation(),rotate(b.rotation(),sub(h.at,h.b.group.at))))
    if(norm(delta)>.03)throw Error(h.p.id+' hinge separated by '+norm(delta).toFixed(3)+' m. Limit 0.030 m.')
    if(!h.active)continue
    const speed=dot(sub(b.angvel(),a.angvel()),rotate(q,h.dir)),sensor=readings[h.p.id]??={}
    sensor.radSec=speed
    if(h.k){
      const rel=product({...mul(q,-1),w:q.w},b.rotation()),theta=2*Math.atan2(dot(rel,h.dir),rel.w)
      sensor.angleRad=Math.atan2(Math.sin(theta),Math.cos(theta))
    }
    // Rapier exposes the cap and the shaft speed, but no motor impulse getter.
    // Estimate delivered torque from its force-based spring/damper law after solving.
    const error=h.target-(h.k?sensor.angleRad:speed)
    const effort=h.k?h.k*error-h.damping*speed:h.damping*error
    sensor.loadNm=h.limit&&!m.held?Math.min(h.limit,Math.abs(effort)):0
    h.blocked=h.limit&&!m.held&&Math.abs(error)>(h.k?.08:1)&&Math.abs(speed)<.25?(h.blocked||0)+step:0
    sensor.stall=h.blocked>.3
    if(sensor.stall)faults.push(fault(h.p.id,'shaft','stall','Shaft stalled at '+speed.toFixed(2)+' rad/s, estimated '+sensor.loadNm.toFixed(3)+' N·m.'))
  }
  for(const h of m.slides){
    const a=h.a.group,b=h.b.group,dir=rotate(a.rb.rotation(),h.dir)
    const delta=sub(b.rb.translation(),add(a.rb.translation(),rotate(a.rb.rotation(),sub(h.at,a.at))))
    const offset=dot(add(delta,rotate(b.rb.rotation(),sub(h.at,b.at))),dir)
    const v=dot(sub(b.rb.linvel(),a.rb.linvel()),dir),r=h.p.spec.ratings
    readings[h.p.id]={travelM:offset,speedMps:v,reactionN:-(r.stiffness||0)*offset-(r.damping||0)*v}
  }
  if(m.impact?.left>0){
    m.impact.left-=step
    faults.push(fault(m.impact.part,'mount','impact','Impact on '+m.impact.part+' measured '+m.impact.force.toFixed(1)+' N.'))
  }
  m.readings=readings;d.body=body;d.pose=view;d.physicsFaults=faults
  const pos=origin(root),forward=rotate(root.rb.rotation(),mul(Z,-1)),v=root.rb.linvel()
  t.x=pos.x;t.y=pos.y-m.lift;t.z=pos.z;t.yaw=Math.atan2(forward.x,-forward.z);t.speedMps=dot(forward,v)
  const item=s.items?.[t.id]
  if(item&&!m.held)Object.assign(item,pos,{vx:v.x,vy:v.y,vz:v.z})
}

// While carried the item centre belongs to the hand. No gravity, collision or
// old solver impulse can pull the object away or kick it on release.
function hand(m,item,held,dt){
  if(!held&&!m.held)return
  const delta=sub(item,origin(m.root))
  if(held){
    m.handSpeed=m.held&&dt>0?mul(sub(item,m.lastHand),1/dt):vec()
    m.lastHand=vec(item.x,item.y,item.z)
    item.vx=item.vy=item.vz=0
  }
  const released=velocity(item),v=held?vec():norm(released)?released:m.handSpeed
  for(const g of m.groups){
    if(held!==m.held)g.rb.setEnabled(!held)
    g.rb.setTranslation(add(g.rb.translation(),delta),true)
    g.rb.setLinvel(v,true);g.rb.setAngvel(vec(),true)
  }
  // What spins in the hand goes on spinning when it is let go.
  if(!held)for(const h of m.hinges)if(h.spin){
    const g=h.b.group,dir=rotate(h.a.group.rb.rotation(),h.dir),off=rotate(g.rb.rotation(),sub(h.at,g.at))
    g.rb.setAngvel(mul(dir,h.spin),true);g.rb.setLinvel(add(v,cross(off,mul(dir,h.spin))),true);h.spin=0
  }
  m.held=held;m.d.physics=held?'held':'running'
}
function storage(s,t,k){
  const owner=k?.owner?.(s,t.id),p=owner?s.people[owner]:Object.values(s.people||{}).find(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(t.id))
  const item=s.items?.[t.id]
  if(item?.hidden||p?.belt===t.id||p?.pocket===t.id)return 'stored'
  return item&&(p||item.fixed>s.time)?'held':'running'
}

// A stationary meter works even in a world without a single motor or wheel.
// Query the shared building shapes at 10 Hz, keeping WASM completely unloaded.
const furniture=Object.entries({...solids,...surfaces}).filter(([name])=>name!==niaComputer).map(([,q])=>q)
function distance(s,id,at,dir,range){
  const boxes=furniture.slice()
  const desk=roomSolids(s)[niaComputer]
  if(desk)boxes.push(desk)
  for(const [name,p] of Object.entries(s.items||{}))if(name!==id&&!p.hidden)
    boxes.push({x:p.x,z:p.z,rx:.1,rz:.1,low:p.y-.1,top:p.y+.1})
  for(const p of Object.values(s.people||{}))if(!p.away)
    boxes.push({x:p.x,z:p.z,rx:.22,rz:.22,low:p.y,top:p.y+1.7})
  for(const t of s.things||[])if(t.id!==id&&t.big&&t.parts?.length===t.done)
    boxes.push({x:t.x,z:t.z,rx:t.big/2,rz:t.big/2,low:t.y,top:t.y+t.big})
  if(dir.y<0)range=Math.min(range,Math.max(0,-at.y/dir.y))
  for(const b of boxes){
    let lo=0,hi=range
    for(const [p,v,min,max] of [[at.x,dir.x,b.x-b.rx,b.x+b.rx],[at.y,dir.y,b.low??0,b.top],[at.z,dir.z,b.z-b.rz,b.z+b.rz]]){
      if(!v){if(p<min||p>max)hi=-1;continue}
      const u=(min-p)/v,w=(max-p)/v
      lo=Math.max(lo,Math.min(u,w));hi=Math.min(hi,Math.max(u,w))
    }
    if(lo<=hi)range=lo
  }
  const scene=s.grid?.cells&&s.world?s:null
  for(let d=0;d<range;d+=.01){
    const x=at.x+dir.x*d,y=at.y+dir.y*d,z=at.z+dir.z*d,r=Math.hypot(x,z)
    if(r>land.edge-.45||y<=4&&r>=7&&r<=land.shell&&(s.locked||z<0||Math.abs(x)>1.5))return d
    if(scene?solidAt(s,x,y,z):formAt(s,x,y,z)||isSolid(s.grid?.cells?.[[x,y,z].map(v=>Math.floor(v/B)).join()]))return d
  }
  return range
}
function passiveReadings(s,t){
  const out={},at=s.items?.[t.id]||t,yaw=axis(Y,-t.yaw||0)
  for(const p of t.parts)if(p.kind==='tilt'||p.kind==='distance'){
    const q=product(yaw,euler(p.rot))
    if(p.kind==='tilt')out[p.id]={tiltRad:Math.acos(Math.max(-1,Math.min(1,rotate(q,Y).y)))}
    else{
      const spec=partSpec(p),dir=rotate(q,mul(Z,-1)),centre=add(at,rotate(yaw,xyz(p.at)))
      out[p.id]={distanceM:distance(s,t.id,add(centre,mul(dir,spec.size[2]/2)),dir,spec.ratings.rangeM)}
    }
  }
  return out
}
export function sample(s){
  const out={}
  for(const [id,m] of states.get(s)?.machines||[])out[id]=m.readings
  for(const t of s.things||[])if(built(t)&&!movable(t)&&!s.items?.[t.id]?.hidden&&t.parts.some(p=>p.kind==='distance'||p.kind==='tilt')){
    let cache=passive.get(s)
    if(!cache){cache=new WeakMap();passive.set(s,cache)}
    const old=cache.get(t)
    if(!old||!(s.time>=old.at&&s.time-old.at<.1-1e-9)||old.rev!==s.work?.rev)
      cache.set(t,{at:s.time,rev:s.work?.rev,value:passiveReadings(s,t)})
    out[t.id]=cache.get(t).value
  }
  return out
}
export function advance(s,dt,k,drives){
  let w=states.get(s)
  const active=new Map(),stored=new Set()
  for(const t of s.things||[])if(movable(t)){
    const d=device(s,t.id),status=storage(s,t,k)
    if(status==='stored'){
      stored.add(t.id)
      if(d.physics!=='stored'){d.physics='stored';d.body={};d.pose={};d.physicsFaults=[]}
    }else active.set(t.id,{t,d,held:status==='held'})
  }
  if(!active.size){if(w)dispose(s);return}
  if(!R){
    ready(s)
    for(const {t,d} of active.values()){
      d.physics=loadError?'error':'loading'
      d.physicsFaults=loadError?[fault(t.parts[0].id,'mount','load','Rapier unavailable: '+loadError.message)]:[]
    }
    return
  }
  if(!(dt>0)||!Number.isFinite(dt)||s.paused)return
  try{
    w??=create(s);w.stored=stored
    for(const [id,m] of w.machines)if(active.get(id)?.t!==m.t||active.get(id)?.d!==m.d)remove(w,m)
    let range=8
    for(const [id,{t,d,held}] of active){
      const m=w.machines.get(id)||(!w.failed?.has(t)&&build(s,w,t,d))
      if(!m){(w.failed??=new WeakSet()).add(t);continue}
      hand(m,s.items?.[id],held,dt)
      motors(m,drives?.[id])
      for(const p of m.parts)if(p.kind==='distance')range=Math.max(range,p.spec.ratings.rangeM+4)
    }
    range=Math.ceil(range/2)*2
    if(w.range!==range){w.range=range;w.tiles=null}
    // The engine supplies substeps. Ignore gaps from load/pause, never replay them.
    if(dt>.25)return
    w.seconds+=dt
    while(w.seconds+1e-9>=step){
      w.seconds-=step
      surroundings(s,w)
      // A falling rigid spindle can cross most of a tyre radius in one step.
      // Resolve the first contact on a slab before it kicks the opposite wheel up.
      let falling=false
      for(const m of w.machines.values()){
        if(m.loads.length||m.slides.length||m.payloads.length)applyLoads(m,w)
        if(m.spindle&&!m.held&&m.root.rb.linvel().y<-.7)falling=true
      }
      if(falling){
        w.world.timestep=step/6
        try{
          for(let sub=0;sub<6;sub++){w.world.step(w.events);contacts(w,sub===0)}
        }finally{w.world.timestep=step}
      }else{w.world.step(w.events);contacts(w)}
      for(const m of w.machines.values()){
        // A sleeping chassis has unchanged poses, contacts and mass. Keep range
        // sensors awake because other objects can move in front of them.
        const still=!m.held&&!(m.impact?.left>0)&&!m.ranging&&m.groups.every(g=>g.rb.isSleeping())
        if(still&&m.asleep)continue
        m.asleep=still
        try{if(m.held)turnInHand(m);snapshot(m,s,w)}
        catch(e){
          m.d.physics='error';m.d.physicsFaults=[fault(m.part,'shaft','physics',e.message)]
          remove(w,m);(w.failed??=new WeakSet()).add(m.t)
        }
      }
    }
  }catch(e){
    for(const {t,d} of active.values()){
      d.physics='error';d.physicsFaults=[fault(e.part||t.parts[0].id,'mount','physics',e.message)]
    }
    dispose(s)
  }
}
