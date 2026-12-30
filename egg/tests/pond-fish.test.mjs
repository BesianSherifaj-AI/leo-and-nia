import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import * as T from '../web/vendor/three.module.min.js'
import {createWorld} from '../web/engine.js'
import {stepAnimals} from '../web/animals.js'
import {createAnimalBodies} from '../web/animalbody.js'
import {createPond,pondBank,shore,waterGeometry} from '../web/pondview.js'
import {pond} from '../web/places.js'
import {groundGeometry} from '../web/land.js'

const fish={kind:'fish',x:pond.x,y:.18,z:pond.z,yaw:0,phase:1,walk:.55}
const headings=[0,Math.PI/2,Math.PI,3*Math.PI/2]
const times=[0,.45,1.2,2.1]
const up=new T.Vector3(0,1,0)
const matrix=(mesh,index=0)=>{const m=new T.Matrix4();mesh.getMatrixAt(index,m);return m}
const center=m=>new T.Vector3().setFromMatrixPosition(m)
const axis=(m,x,y,z)=>new T.Vector3(x,y,z).transformDirection(m)
function points(mesh,index=0){
  const m=matrix(mesh,index),p=mesh.geometry.attributes.position
  return Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m))
}
function renderer(t){
  const scene=new T.Scene(),body=createAnimalBodies(scene,T)
  t.after(()=>body.dispose())
  const [bodies,heads,legs,eyes,tails,dorsals]=scene.children
  return {update:body.update,bodies,heads,legs,eyes,tails,dorsals,parts:scene.children}
}
const show=(r,a,time)=>r.update({enabled:true,list:[a]},time)
const local=(p,a)=>p.clone().sub(new T.Vector3(a.x,0,a.z)).applyAxisAngle(up,-a.yaw)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} differs from ${b}`)

test('16 and 17: the head leads the actual side and overhead silhouettes, with an exposed eye on each side',t=>{
  const r=renderer(t)
  for(const yaw of headings){
    const a={...fish,yaw,headYaw:.41}
    show(r,a,0)
    const body=points(r.bodies).map(p=>local(p,a)),head=points(r.heads).map(p=>local(p,a))
    const front=Math.max(...body.map(p=>p.z))
    // Forward extent is common to both projections. Check a band of vertices,
    // so a lone vertex or an eye cannot supply the apparent extra length.
    for(const view of ['y','x']){
      const band=head.filter(p=>p.z>front+.045)
      assert.ok(band.length>10&&Math.max(...band.map(p=>p[view]))-Math.min(...band.map(p=>p[view]))>.08,
        `head must lead the ${view==='y'?'side':'overhead'} silhouette at yaw ${yaw}`)
    }
    const headInv=matrix(r.heads).invert()
    for(const [i,side] of [[0,-1],[1,1]]){
      const eye=center(matrix(r.eyes,i)),headPoint=eye.clone().applyMatrix4(headInv)
      assert.ok(headPoint.x*side>.65&&Math.abs(headPoint.length()-1)<.22,'eye sits on the side of the head')
      assert.ok(Math.max(...points(r.eyes,i).map(p=>local(p,a).z))>front+.025,'eye is exposed ahead of the body')
      for(const view of [[side,0,0],[0,1,0]]){
        const edge=eye.clone().addScaledVector(axis(matrix(r.bodies),...view),.025)
        assert.ok(edge.applyMatrix4(headInv).length()>1.04,'eye projects out of the head toward the camera')
      }
    }
  }
})

test('16 and 17: the rear fan is hinged and turns around fish up at all four headings',t=>{
  const r=renderer(t),neutral=[]
  show(r,{...fish,yaw:Math.PI/2},0)
  assert.ok(axis(matrix(r.tails),0,1,0).x>.82,'tail at yaw 90 follows the fish into world X')
  for(const yaw of headings){
    const angles=[]
    for(const [i,time] of times.entries()){
      const a={...fish,yaw}
      show(r,a,time)
      const m=matrix(r.tails),point=local(new T.Vector3(0,.18,0).applyMatrix4(m),a)
      assert.ok(point.z<-.46&&Math.abs(point.x)<1e-5,'tail apex is anchored to the rear center line')
      const forward=axis(m,0,1,0).applyAxisAngle(up,-yaw)
      const wide=axis(m,0,0,1)
      assert.ok(forward.z>.82&&Math.abs(forward.y)<1e-5,'tail cone axis follows heading with horizontal swing')
      assert.ok(Math.abs(wide.y)>.999,'fan keeps its height upright during the swing')
      const angle=Math.atan2(forward.x,forward.z)
      angles.push(angle)
      if(yaw===0)neutral.push({angle,point})
      else{
        close(angle,neutral[i].angle)
        assert.ok(point.distanceTo(neutral[i].point)<1e-5)
      }
      const fan=points(r.tails).map(v=>local(v,a))
      assert.ok(Math.min(...fan.map(p=>p.z))<-.64,'fan extends past the rear body outline')
      const back=fan.filter(p=>p.z<-.64)
      assert.ok(Math.max(...back.map(p=>p.x))-Math.min(...back.map(p=>p.x))>.055,'rear fan spreads in the overhead view')
    }
    assert.ok(Math.min(...angles)<-.16&&Math.max(...angles)>.16,'tail swings left and right')
  }
})

test('16 and 17: the body tapers toward the tail, and the centered dorsal breaks the side silhouette',t=>{
  const r=renderer(t)
  for(const yaw of headings){
    const a={...fish,yaw,headYaw:.39}
    show(r,a,0)
    const body=points(r.bodies).map(p=>local(p,a)),fin=points(r.dorsals).map(p=>local(p,a))
    const widthAt=(min,max)=>Math.max(...body.filter(p=>p.z>min&&p.z<max).map(p=>Math.abs(p.x)))
    assert.ok(Math.max(...body.map(p=>p.z))>2.2*widthAt(-.05,.05),'body is long along the swimming direction')
    assert.ok(widthAt(-.54,-.43)<.65*widthAt(-.05,.05),'body narrows substantially at the tail')
    for(const part of [r.bodies,r.heads,r.dorsals])close(local(center(matrix(part)),a).x,0)
    const headZ=local(center(matrix(r.heads)),a).z
    assert.ok(headZ>.35&&local(center(matrix(r.tails)),a).z<0,'centers follow the fish length axis')
    assert.ok(Math.max(...fin.map(p=>p.y))>Math.max(...body.map(p=>p.y))+.03,'dorsal is visibly proud of the back')
    assert.ok(Math.min(...fin.map(p=>p.y))<Math.max(...body.map(p=>p.y))-.025,'dorsal is rooted in the body')
    const bodyColor=new T.Color(),finColor=new T.Color()
    r.bodies.getColorAt(0,bodyColor);r.dorsals.getColorAt(0,finColor)
    assert.ok(finColor.g>bodyColor.g+.09,'dorsal stands out against the back from above')
  }
})

test('16 and 17: all visible fish parts are submerged at both real swim extrema',t=>{
  const r=renderer(t),water=waterGeometry()
  t.after(()=>water.dispose())
  const surface=water.attributes.position.getY(0)
  const state=createWorld(),minnow=state.wildlife.list.find(a=>a.kind==='fish')
  let low,high
  for(const extremum of [1.5*Math.PI,2.5*Math.PI]){
    state.time=(extremum+4*Math.PI-minnow.phase)*1000
    stepAnimals(state,.5)
    close(minnow.y,extremum<2*Math.PI?.13:.23)
    for(const yaw of headings){
      const a={...minnow,yaw}
      show(r,a,state.time)
      for(const part of [r.bodies,r.heads,r.eyes,r.tails,r.dorsals]){
        for(let i=0;i<part.count;i++){
          const highest=Math.max(...points(part,i).map(p=>p.y))
          assert.ok(highest<surface-.01,`part top ${highest} must be below water Y ${surface}`)
        }
      }
      if(extremum<2*Math.PI)low=center(matrix(r.bodies)).y
      else high=center(matrix(r.bodies)).y
    }
  }
  assert.ok(high>low,'render depth retains the swim bob')
})

test('16 and 17: the fish use the six existing batches and no more instances or vertices',t=>{
  const r=renderer(t)
  show(r,fish,0)
  assert.equal(r.parts.length,6)
  assert.deepEqual(r.parts.map(m=>m.count),[1,1,0,2,1,1])
  assert.deepEqual(r.parts.map(m=>m.geometry.attributes.position.count),[759,165,47,63,27,27])
  assert.equal(r.parts[0].material.map,null)
  assert.ok(r.parts.every(m=>m.material===r.parts[0].material))
  const snapshot=()=>r.parts.map(m=>m.instanceMatrix.array.slice(0,m.count*16))
  const paused=snapshot()
  show(r,fish,0)
  assert.deepEqual(snapshot(),paused)
  show(r,fish,10)
  assert.notDeepEqual(snapshot(),paused)
  r.update({enabled:true,list:[fish]},10,null,true)
  assert.ok(r.parts.every(m=>m.count===0))
})

test('16 and 17: land and pond bed leave room for the submerged fish along its swim loop',t=>{
  const r=renderer(t),ground=groundGeometry(),bank=pondBank(),water=waterGeometry()
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide}),turf=new T.Mesh(ground,mat),bed=new T.Mesh(bank,mat),surface=new T.Mesh(water,mat)
  const pondOrigin=new T.Vector3(pond.x,0,pond.z)
  turf.position.copy(pondOrigin).negate();turf.position.y=-.018
  turf.updateMatrixWorld()
  t.after(()=>{ground.dispose();bank.dispose();water.dispose();mat.dispose()})
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
  for(const yaw of Array.from({length:16},(_,i)=>(i+.27)*Math.PI/8)){
    for(const radius of [0,1,2,Math.SQRT2*2,3.5]){
      ray.ray.origin.set(radius*Math.cos(yaw),.012,radius*Math.sin(yaw))
      assert.equal(ray.intersectObject(turf).length,0,'opaque turf must leave the pond interior open')
      const floor=ray.intersectObject(bed)[0]
      assert.ok(floor&&floor.point.y<-.44,`pond bed must clear the swim depth at radius ${radius}, yaw ${yaw}`)
    }
    for(const delta of [-.13,-.08,.05]){
      const radius=shore(yaw)+delta
      ray.ray.origin.set(radius*Math.cos(yaw),.3,radius*Math.sin(yaw))
      assert.ok(ray.intersectObjects([turf,bed]).length>0,'there is no gap where the bank meets the turf')
    }
  }
  ray.ray.origin.set(pond.r+.55,.3,0)
  assert.ok(ray.intersectObject(turf).length>0,'turf still covers the shore')
  for(const yaw of headings){
    show(r,{...fish,yaw},0)
    for(const camera of [new T.Vector3(-4,1.55,0).applyAxisAngle(up,yaw),new T.Vector3(.05,40,.08)]){
      for(const part of [r.bodies,r.heads,r.tails,r.dorsals]){
        const target=center(matrix(part)).sub(pondOrigin),direction=target.sub(camera)
        ray.set(camera,direction.clone().normalize())
        ray.far=direction.length()
        assert.ok(ray.intersectObject(surface).length>0,'both camera angles look through the water')
        assert.equal(ray.intersectObjects([turf,bed]).length,0,'opaque terrain leaves a sightline to the fish')
      }
    }
  }
})

test('16 and 17: the pond shader transmits the submerged fish through deep water',t=>{
  const kept=[],keep=r=>(kept.push(r),r)
  t.after(()=>kept.forEach(r=>r.dispose()))
  const make={keep,texture:()=>keep(new T.Texture()),group:()=>new T.Group(),mesh:(g,geo,mat)=>new T.Mesh(keep(geo),mat)}
  const {water}=createPond(new T.Group(),make,{batch(){},time:{value:0}})
  assert.equal(water.material.transparent,true)
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <opaque_fragment>'}
  water.material.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/modelMatrix\[3\]\.xz/)
  assert.match(shader.fragmentShader,/mix\(\.974,\.66,lake\.w\)/)
  assert.match(shader.fragmentShader,/diffuseColor\.a=max\(diffuseColor\.a,\.68\*f\)/)
})

test('all eight non-fish species keep the exact baseline matrices and colors in every batch',t=>{
  const r=renderer(t)
  const species=['hen','cock','dog','cat','bird','beetle','worm','butterfly']
  const list=species.map((kind,i)=>({kind,x:2*i,z:-i,y:i/4,yaw:i*.61,headYaw:i*.05,walk:i*.2,phase:i*.41,available:true}))
  const wildlife={enabled:true,list:list.slice(0,5),food:list.slice(5)}
  const digests=r.parts.map(()=>createHash('sha256'))
  for(const [time,camera,counts] of [[0,null,[8,8,16,16,8,8]],[6.5,new T.Vector3(3,40,0),[8,8,16,16,8,8]],[7,new T.Vector3(90,2,0),[0,0,0,0,0,0]]]){
    r.update(wildlife,time,camera)
    assert.deepEqual(r.parts.map(m=>m.count),counts)
    for(const [i,m] of r.parts.entries()){
      for(const a of [m.instanceMatrix,m.instanceColor]){
        digests[i].update(Buffer.from(a.array.buffer,a.array.byteOffset,m.count*a.itemSize*Float32Array.BYTES_PER_ELEMENT))
      }
    }
  }
  // Exact active buffer bytes from c241ea1, in body/head/leg/eye/tail/beak order.
  assert.deepEqual(digests.map(hash=>hash.digest('hex')),[
    '13e9c689cf5599baf8d81dc795ec8ef76949ae9b230d9b3bd9fca1df2fb53246',
    '9783b84930d26f2ac64981692c3f6df8ddd7f0622ca8d2461b2970b29c8bd32a',
    'd45133ec639c0b6dc5404ab520dce421415c6e1ef17bd55e096cca202df0a499',
    'e55285e0ada764659fe219940a925a734bbd3216ab5e5cf1e45e9b30cc7592d6',
    '0cb12150df488e002a930c09135fe249e68ab008a87566f4e61fd5742ea90582',
    '9bac6b1dec9722d28b36423f1b4ce04f5ba2387e0a34b8c6b353dbe8056130e9'
  ])
})
