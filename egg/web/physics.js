// One world per simulation, never imported by pictures as a side effect.
import {B,TOP,cell,floorAt,index,isSolid,kinds,solidAt} from './grid.js'
import {section} from './blockcatalog.js'
import {topAt} from './forms.js'
import {trees,land,lots,plot,campfire,treeMask} from './places.js'
import {gravity,massKg,materialBounce} from './weight.js'
const instances=new WeakMap(),dt=1/60
const finiteVector=v=>Number.isFinite(v?.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
let loading
export const physics=s=>instances.get(s)??null
export const loadRapier=()=>loading??=import('./vendor/rapier-0.21.js').then(async r=>{await r.init();return r})
export async function initPhysics(s){
  const R=await loadRapier()
  if(physics(s))return physics(s)
  const world=new R.World({x:0,y:-gravity,z:0}),bodies=new Map(),saved=new Map(),before=new Set(),after=new Set()
  world.timestep=dt
  // Skip the body and collider walk unless this world has soft bodies.
  const mapNewSoftBodies=world.mapNewSoftBodies;world.mapNewSoftBodies=function(){if(this.softBodies.len())return mapNewSoftBodies.call(this)}
  const state=s.physics??={},poses=state.bodies??={}
  const listen=set=>fn=>{set.add(fn);return ()=>set.delete(fn)}
  function body(id,o={}){
    if(bodies.has(id))return bodies.get(id)
    const {type='dynamic',x=0,y=0,z=0,shape='box',radius=.25,halfHeight=.5,size=[1,1,1],save=type==='dynamic'}=o
    const prior=save&&Object.hasOwn(poses,id)&&poses[id]
    const d=type==='fixed'?R.RigidBodyDesc.fixed():type==='kinematic'?R.RigidBodyDesc.kinematicPositionBased():R.RigidBodyDesc.dynamic()
    d.setTranslation(x,y,z)
    if(type==='dynamic')d.setCcdEnabled(o.ccd??true)
    if(o.rotation)d.setRotation(o.rotation)
    if(prior){
      // A save has pose and velocity, but its support may have moved or been removed.
      const {p,q,v,w}=prior
      if(finiteVector(p)&&finiteVector(v)&&finiteVector(w)&&finiteVector(q)&&Number.isFinite(q.w)&&
        Math.abs(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w-1)<.001)
        d.setTranslation(p.x,p.y,p.z).setRotation(q).setLinvel(v.x,v.y,v.z).setAngvel(w)
    }
    const c=shape==='ball'?R.ColliderDesc.ball(radius):shape==='capsule'?R.ColliderDesc.capsule(halfHeight,radius):
      shape==='cylinder'?R.ColliderDesc.cylinder(halfHeight,radius):R.ColliderDesc.cuboid(...size.map(v=>v/2))
    const circle=Math.PI*radius*radius
    const volume=shape==='ball'?4/3*circle*radius:shape==='cylinder'?2*halfHeight*circle:
      shape==='capsule'?circle*(2*halfHeight+4/3*radius):size[0]*size[1]*size[2]
    const mass=type==='dynamic'?massKg(id,{...o,mass:o.mass??prior?.mass,volumeM3:o.volumeM3??o.volume??volume},s):o.mass??0
    if(mass>0)c.setMass(mass)
    c.setFriction(o.friction??.7).setRestitution(o.restitution??materialBounce(o.material)??.06).setSensor(!!o.sensor)
    const b=world.createRigidBody(d)
    world.createCollider(c,b);b.userData={id};bodies.set(id,b)
    if(save)saved.set(b.handle,id)
    return b
  }
  function remove(id){
    const b=bodies.get(id)
    if(b){saved.delete(b.handle);bodies.delete(id);world.removeRigidBody(b)}
    delete poses[id]
  }
  const ph={R,world,body,get:id=>bodies.get(id),remove,before:listen(before),after:listen(after),advance,
    dispose(){before.clear();after.clear();world.free();instances.delete(s)}}
  const update=obstacles(s,ph)
  // Populate the broad phase before controls or dynamic bodies are attached.
  // The first WASM invocation can compile lazily during worker startup.
  update();world.step()
  let last=new Set(),carry=0
  function record(b,sleep){
    const id=saved.get(b.handle)
    if(id)poses[id]={p:{...b.translation()},q:{...b.rotation()},v:{...b.linvel()},w:{...b.angvel()},mass:b.mass(),sleep}
  }
  function advance(seconds){
    if(!Number.isFinite(seconds)||seconds<=0)return
    carry+=Math.min(seconds,.25)
    while(carry>=dt-1e-9){
      carry-=dt;update()
      for(const f of before)f(dt,ph)
      world.step()
      for(const f of after)f(dt,ph)
      if(saved.size){
        const now=new Set()
        world.forEachActiveRigidBody(b=>{if(saved.has(b.handle)){now.add(b.handle);record(b,false)}})
        for(const h of last)if(!now.has(h)&&saved.has(h))record(world.getRigidBody(h),true)
        last=now
      }
    }
  }
  instances.set(s,ph);return ph
}
export function stepPhysics(s,seconds){physics(s)?.advance(seconds)}

// The character's wide foot probes would hold a narrow prop in empty space.
export function propFloor(s,x,z,bottom,rise){
  const high=Math.max(0,bottom+rise)
  let best=s.forms?.length?topAt(s,x,z,high,0):0
  if(index(s).map.size){
    const i=Math.floor(x/B),j=Math.floor(z/B)
    for(let k=Math.min(TOP-1,Math.floor(high/B));k>=0&&(k+1)*B>best;k--){
      const c=cell(s,i,k,j)
      if(!isSolid(c))continue
      const h=section(kinds[c[0]],c[1],x/B-i,z/B-j,high/B-k,true)
      if(h&&(k+h)*B<=high+1e-7){best=(k+h)*B;break}
    }
  }
  if(s.world.length){
    const y=floorAt(s,x,z,high-.3,true)
    if(y>best&&y<=high+1e-7&&solidAt(s,x,y-.001,z))best=y
  }
  return best
}

function obstacles(s,ph){
  const fixed=(id,x,y,z,size,extra)=>ph.body('#'+id,{type:'fixed',x,y,z,size,...extra})
  // land.js specifies a level playing surface. The hills start outside this wall.
  fixed('land',0,-.25,0,null,{shape:'cylinder',halfHeight:.25,radius:land.edge+1})
  const sides=96,thickness=.16,width=2*(land.edge+thickness/2)*Math.tan(Math.PI/sides)
  for(let i=0;i<sides;i++){
    const a=i*2*Math.PI/sides
    fixed('wall'+i,land.edge*Math.sin(a),.45,land.edge*Math.cos(a),[width,.9,thickness],{rotation:{x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}})
  }
  // Facets leave space inside the house and a gap at the front door.
  for(let i=1;i<32;i++){
    const a=i*Math.PI/16
    fixed('shell'+i,7*Math.sin(a),2,7*Math.cos(a),[1.4,4,.28],{rotation:{x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}})
  }
  fixed('hearth',campfire.x,.23,campfire.z,[1,.46,1])
  let grid,worldKey,cut,forms,formRev,formCount,people=new Set()
  const plots=[],boxes=[],blocks=new Map()
  function block(k){
    const c=s.grid.cells[k],id='#cell'+k,form=c&&kinds[c[0]]?.form
    const height=isSolid(c)?(form==='slab'||form==='seat'?B/2:B):0
    if((blocks.get(k)||0)===height)return
    if(blocks.delete(k))ph.remove(id)
    if(!height)return
    const [x,y,z]=k.split(',').map(Number)
    fixed('cell'+k,(x+.5)*B,y*B+height/2,(z+.5)*B,[B,height,B]);blocks.set(k,height)
  }
  return ()=>{
    if(s.grid?.cells){
      if(grid!==s.grid.cells){
        for(const k of blocks.keys())ph.remove('#cell'+k)
        blocks.clear();grid=s.grid.cells
        for(const k in grid)block(k)
        index(s).changed.take('physics')
      }else for(const k of index(s).changed.take('physics'))block(k)
    }
    const f=treeMask(s)
    if(cut!==f.join()){
      cut=f.join()
      trees.forEach(({x,z},i)=>f.includes(i)?ph.remove('#tree'+i):fixed('tree'+i,x,1,z,null,{shape:'cylinder',halfHeight:1,radius:.22}))
    }
    const key=(s.world||[]).map(w=>w.id+'@'+w.lot+'/'+w.cells.length+'/'+(w.rev||0)).join(',')+'/'+(s.heavy||0)
    if(key!==worldKey){
      worldKey=key
      for(const id of plots)ph.remove(id)
      plots.length=0
      const u=plot.size*plot.far
      for(const w of s.world||[]){
        const t=lots[w.lot],a=t.yaw+Math.PI,c=Math.cos(a),v=Math.sin(a)
        for(const [i,j,k] of w.cells){
          const x=(i-4.5)*u,z=(k-4.5)*u,id='lot'+plots.length
          fixed(id,t.x+x*c+z*v,(j+.5)*u,t.z+z*c-x*v,[u,u,u],{rotation:{x:0,y:Math.sin(a/2),z:0,w:Math.cos(a/2)}})
          plots.push('#'+id)
        }
      }
    }
    if(forms!==s.forms||formRev!==s.formRev||formCount!==s.forms?.length){
      forms=s.forms;formRev=s.formRev;formCount=forms?.length
      for(const id of boxes)ph.remove(id)
      boxes.length=0
      for(const f of forms||[])if(f.shape==='box'&&!f.ghost){
        const angle=Math.PI/360,a=-(f.turn||0)*angle,b=(f.tilt||0)*angle,c=(f.roll||0)*angle
        const A=Math.cos(a),B=Math.cos(b),C=Math.cos(c),p=Math.sin(a),q=Math.sin(b),r=Math.sin(c)
        const rotation={x:A*q*C+p*B*r,y:p*B*C-A*q*r,z:A*B*r-p*q*C,w:A*B*C+p*q*r}
        const id='box'+boxes.length
        fixed(id,f.x,f.y,f.z,[f.w,f.h,f.d],{rotation,material:f.mat});boxes.push('#'+id)
      }
    }
    const active=new Set()
    for(const [n,p] of Object.entries(s.people||{}))if(!p.away&&!p.ride){
      const id='#person:'+n,halfHeight=Math.max(0,.6-(p.crouch||0)/2),y=(p.y||0)+halfHeight+.25
      const b=ph.get(id)||ph.body(id,{type:'kinematic',shape:'capsule',radius:.25,halfHeight,x:p.x,y,z:p.z})
      // Compare previous inputs, not rounded float32 solver output. A resting
      // capsule must not wake everything touching it every frame.
      const q=b.userData
      if(q.halfHeight!==halfHeight){q.halfHeight=halfHeight;b.collider(0).setHalfHeight(halfHeight)}
      if(q.x!==p.x||q.z!==p.z||q.y!==y){
        q.x=p.x;q.y=y;q.z=p.z;b.setNextKinematicTranslation(q)
      }
      active.add(id)
    }
    for(const id of people)if(!active.has(id))ph.remove(id)
    people=active
  }
}
