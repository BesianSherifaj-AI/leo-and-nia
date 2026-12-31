import test from 'node:test'
import assert from 'node:assert/strict'
import {initPhysics,stepPhysics} from '../web/physics.js'
import {freshGrid,put} from '../web/grid.js'

const state=()=>({grid:freshGrid(),world:[],people:{Pat:{x:0,z:15}}})
const pose=b=>({p:b.translation(),q:b.rotation(),v:b.linvel(),w:b.angvel()})
const settle=s=>{for(let i=0;i<120;i++)stepPhysics(s,1/60)}
const near=(actual,wanted)=>assert.ok(Math.abs(actual-wanted)<.02,`${actual} near ${wanted}`)

test('a slab supports props at half height and changes shape in place',async()=>{
  const s=state();put(s,0,0,34,['slab']);const ph=await initPhysics(s)
  try{
    const drop=height=>{
      const b=ph.body('ball',{x:.25,y:1.5,z:17.25,shape:'ball',radius:.1,save:false})
      settle(s);near(b.translation().y,height);ph.remove('ball')
    }
    drop(.35)
    put(s,0,0,34,['stone']);drop(.6)
    put(s,0,0,34,['slab']);drop(.35)
  }finally{ph.dispose()}
})

test('a rotated box supports a prop and follows form revisions',async()=>{
  const s=state(),f={shape:'box',x:1,y:1,z:18,w:3,h:1,d:.5,turn:90,tilt:0,roll:0}
  s.forms=[f];s.formRev=1
  const ph=await initPhysics(s)
  try{
    const drop=height=>{
      const b=ph.body('ball',{x:1,y:4,z:19,shape:'ball',radius:.1,save:false})
      settle(s);near(b.translation().y,height);ph.remove('ball')
    }
    drop(1.6)
    f.y=2;s.formRev++;drop(2.6)
    s.forms.pop();s.formRev++;drop(.1)
  }finally{ph.dispose()}
})

test('a crouching capsule shrinks around the same foot height and stands again',async()=>{
  const s=state(),ph=await initPhysics(s)
  try{
    const b=ph.get('#person:Pat'),c=b.collider(0)
    for(const [crouch,height] of [[0,1.7],[.62,1.08],[0,1.7]]){
      s.people.Pat.crouch=crouch;stepPhysics(s,1/60)
      const y=c.translation().y,r=c.halfHeight()+c.radius()
      near(y-r,0);near(y+r,height)
    }
  }finally{ph.dispose()}
})

test('a step does not walk all bodies',async()=>{
  const s=state(),ph=await initPhysics(s),b=ph.world.bodies,c=ph.world.colliders
  let bodies=0,colliders=0
  const mapBodies=b.mapNewBodies,mapColliders=c.mapNewColliders
  b.mapNewBodies=function(...args){bodies++;return mapBodies.apply(this,args)}
  c.mapNewColliders=function(...args){colliders++;return mapColliders.apply(this,args)}
  for(let i=0;i<60;i++)stepPhysics(s,1/60)
  assert.equal(bodies,0);assert.equal(colliders,0);ph.dispose()
})

test('same positions with and without the walk',async()=>{
  const reference=[]
  async function run(walk){
    const s=state();put(s,0,0,34,['stone']);const ph=await initPhysics(s)
    const b=ph.world.bodies;let mapped=0;const map=b.mapNewBodies
    b.mapNewBodies=function(...args){mapped++;return map.apply(this,args)}
    if(walk){assert.equal(Object.hasOwn(ph.world,'mapNewSoftBodies'),true);delete ph.world.mapNewSoftBodies}
    const ids=['box','ball','capsule']
    ph.body(ids[0],{x:.25,y:1.5,z:17.25,size:[.4,.5,.4]})
    ph.body(ids[1],{shape:'ball',x:0,y:3,z:15,radius:.3})
    ph.body(ids[2],{shape:'capsule',x:1,y:3,z:15,radius:.2,halfHeight:.4})
    const first=pose(ph.get(ids[0]))
    for(let i=0;i<300;i++){
      s.people.Pat.x+=.002
      if(i===90){assert.ok(Math.abs(ph.get(ids[0]).translation().y-.75)<.02);put(s,0,0,34,null)}
      if(i===120){const p=ph.get(ids[1]).translation();assert.ok(Math.hypot(p.x,p.z-15)>.1,`ball position ${p.x}, ${p.y}, ${p.z}`);ph.remove(ids[1]);ph.body(ids[1],{shape:'ball',x:0,y:3,z:15,radius:.3})}
      stepPhysics(s,1/60)
      const now=ids.map(id=>pose(ph.get(id)))
      if(walk)assert.deepEqual(now,reference[i])
      else reference[i]=now
    }
    assert.ok(Math.abs(ph.get(ids[0]).translation().y-.25)<.02)
    if(walk)assert.ok(mapped>0)
    assert.equal(ph.world.bodies.len(),ph.world.bodies.raw.len())
    assert.equal(ph.world.colliders.len(),ph.world.colliders.raw.len())
    const counts=[ph.world.bodies.len(),ph.world.colliders.len()]
    const saved=structuredClone(s.physics.bodies)
    assert.notDeepEqual(pose(ph.get(ids[0])),first)
    ph.dispose();return {counts,saved}
  }
  const a=await run(false),b=await run(true)
  assert.deepEqual(a.counts,b.counts);assert.deepEqual(a.saved,b.saved)
})

test('a soft body would still be followed',async()=>{
  const s=state(),ph=await initPhysics(s),b=ph.world.bodies;let mapped=0
  const map=b.mapNewBodies;b.mapNewBodies=function(...args){mapped++;return map.apply(this,args)}
  const cloth=ph.world.createSoftBody(ph.R.SoftBodyDesc.cloth({x:0,y:6,z:20},{x:.1,y:0,z:0},{x:0,y:-.1,z:0},4,4))
  stepPhysics(s,1/60);assert.ok(mapped>0)
  ph.world.removeSoftBody(cloth);mapped=0;stepPhysics(s,1/60);assert.equal(mapped,0)
  ph.dispose()
})
