import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import * as T from '../web/vendor/three.module.min.js'
import {createWorld,move} from '../web/engine.js'
import {stepAnimals} from '../web/animals.js'
import {createAnimalBodies} from '../web/animalbody.js'
import {createPond,createTarn,pondBank,pondOpening,shore,waterGeometry} from '../web/pondview.js'
import {pond,tarn} from '../web/places.js'
import {groundGeometry,meadow} from '../web/land.js'
import {landscape} from '../web/landscape.js'

const fish={kind:'fish',x:pond.x,y:.18,z:pond.z,yaw:0,phase:1,walk:.55}
const headings=[0,Math.PI/2,Math.PI,3*Math.PI/2]
const times=[0,.45,1.2,2.1]
const up=new T.Vector3(0,1,0)
const matrix=(mesh,index=0)=>{const m=new T.Matrix4();mesh.getMatrixAt(index,m);return m}
const center=m=>new T.Vector3().setFromMatrixPosition(m)
const axis=(m,x,y,z)=>new T.Vector3(x,y,z).transformDirection(m)
const fishUnit=r=>new T.Vector3().setFromMatrixScale(matrix(r.bodies)).z/1.75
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
const angles=Array.from({length:152*4},(_,i)=>(i+.37)*Math.PI*2/(152*4))
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0))
function under(mesh,x,z){
  ray.ray.origin.set(x,1,z)
  return ray.intersectObject(mesh)[0]?.point.y
}
function onlyBed(bank){
  const detail=bank.attributes.detail,index=bank.index.array
  bank.setDrawRange(0,index.findIndex(i=>detail.getX(i)!==-2))
}
function groundAndBank(t){
  const ground=groundGeometry(),bank=pondBank(),mat=new T.MeshBasicMaterial({side:T.DoubleSide})
  const turf=new T.Mesh(ground,mat),bed=new T.Mesh(bank,mat)
  onlyBed(bank)
  turf.position.set(-pond.x,-.018,-pond.z);turf.updateMatrixWorld()
  t.after(()=>{ground.dispose();bank.dispose();mat.dispose()})
  return {turf,bed,bank}
}
function materials(t){
  const kept=[],keep=r=>(kept.push(r),r)
  t.after(()=>kept.forEach(r=>r.dispose()))
  return {keep,texture:()=>keep(new T.Texture()),group(parent,x,y,z){
    const group=new T.Group();group.position.set(x,y,z);parent.add(group);return group
  },mesh(parent,geo,mat,x=0,y=0,z=0){
    const mesh=new T.Mesh(keep(geo),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh
  }}
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
function tarnView(make,site,water,mat){
  return createTarn(site,make,{mat,batch(name,parent,material,build){
    assert.equal(name,'tarn')
    return make.mesh(parent,build(),material)
  }},water)
}

test('16 and 17: the head leads the actual side and overhead silhouettes, with an exposed eye on each side',t=>{
  const r=renderer(t)
  for(const yaw of headings){
    const a={...fish,yaw,headYaw:.41}
    show(r,a,0)
    const body=points(r.bodies).map(p=>local(p,a)),head=points(r.heads).map(p=>local(p,a))
    const front=Math.max(...body.map(p=>p.z)),u=fishUnit(r)
    // Forward extent is common to both projections. Check a band of vertices,
    // so a lone vertex or an eye cannot supply the apparent extra length.
    for(const view of ['y','x']){
      const band=head.filter(p=>p.z>front+.145*u)
      assert.ok(band.length>10&&Math.max(...band.map(p=>p[view]))-Math.min(...band.map(p=>p[view]))>.258*u,
        `head must lead the ${view==='y'?'side':'overhead'} silhouette at yaw ${yaw}`)
    }
    const headInv=matrix(r.heads).invert()
    for(const [i,side] of [[0,-1],[1,1]]){
      const eye=center(matrix(r.eyes,i)),headPoint=eye.clone().applyMatrix4(headInv)
      assert.ok(headPoint.x*side>.65&&Math.abs(headPoint.length()-1)<.22,'eye sits on the side of the head')
      assert.ok(Math.max(...points(r.eyes,i).map(p=>local(p,a).z))>front+.08*u,'eye is exposed ahead of the body')
      for(const view of [[side,0,0],[0,1,0]]){
        const edge=eye.clone().addScaledVector(axis(matrix(r.bodies),...view),.08*u)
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
      const m=matrix(r.tails),point=local(new T.Vector3(0,.18,0).applyMatrix4(m),a),u=fishUnit(r)
      assert.ok(point.z<-1.48*u&&Math.abs(point.x)<1e-5,'tail apex is anchored to the rear center line')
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
      assert.ok(Math.min(...fan.map(p=>p.z))<-2.064*u,'fan extends past the rear body outline')
      const back=fan.filter(p=>p.z<-2.064*u)
      assert.ok(Math.max(...back.map(p=>p.x))-Math.min(...back.map(p=>p.x))>.177*u,'rear fan spreads in the overhead view')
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
    const u=fishUnit(r)
    const widthAt=(min,max)=>Math.max(...body.filter(p=>p.z>min*u&&p.z<max*u).map(p=>Math.abs(p.x)))
    assert.ok(Math.max(...body.map(p=>p.z))>2.2*widthAt(-.16,.16),'body is long along the swimming direction')
    assert.ok(widthAt(-1.74,-1.39)<.65*widthAt(-.16,.16),'body narrows substantially at the tail')
    for(const part of [r.bodies,r.heads,r.dorsals])close(local(center(matrix(part)),a).x,0)
    const headZ=local(center(matrix(r.heads)),a).z
    assert.ok(headZ>1.13*u&&local(center(matrix(r.tails)),a).z<0,'centers follow the fish length axis')
    assert.ok(Math.max(...fin.map(p=>p.y))>Math.max(...body.map(p=>p.y))+.096*u,'dorsal is visibly proud of the back')
    assert.ok(Math.min(...fin.map(p=>p.y))<Math.max(...body.map(p=>p.y))-.08*u,'dorsal is rooted in the body')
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
          assert.ok(Math.min(...points(part,i).map(p=>p.y))>-.54,'part bottom clears the bed')
        }
      }
      if(extremum<2*Math.PI)low=center(matrix(r.bodies)).y
      else high=center(matrix(r.bodies)).y
    }
  }
  assert.ok(high>low,'render depth retains the swim bob')
})

test('F8: each minnow measures 0.55 to 0.70 m and its dorsal spans a fifth of the body',t=>{
  const r=renderer(t),mat=new T.MeshBasicMaterial({side:T.DoubleSide})
  t.after(()=>mat.dispose())
  for(const time of times){
    show(r,fish,time)
    const length=ps=>Math.max(...ps.map(p=>p.z))-Math.min(...ps.map(p=>p.z))
    const body=points(r.bodies),fin=points(r.dorsals)
    const total=length([...body,...points(r.heads),...points(r.tails)])
    assert.ok(total>=.55&&total<=.70,`whole fish length is ${total} m`)
    assert.ok(length(fin)>=length(body)/5,'dorsal length along the back')
    const [fishBody,dorsal]=[r.bodies,r.dorsals].map(m=>{
      const mesh=new T.Mesh(m.geometry,mat)
      mesh.matrixWorld.copy(matrix(m))
      return mesh
    })
    const u=fishUnit(r),mid=center(matrix(r.dorsals))
    for(const x of [mid.x-.034*u,mid.x+.034*u]){
      for(const z of [mid.z-.16*u,mid.z,mid.z+.16*u]){
        assert.ok(under(dorsal,x,z)>under(fishBody,x,z),'dorsal is exposed across a visible area from above')
      }
    }
  }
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
  }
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

test('F1: meadow fragments cannot cover the pond opening, including across the real shore outline',t=>{
  const scene=new T.Group(),{keep}=materials(t),grass=meadow(scene,{},keep,'high')
  t.after(()=>grass.dispose())
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'}
  scene.children[0].material.onBeforeCompile(shader)
  const condition=shader.fragmentShader.match(/if\s*\(([^;]+)\)\s*discard;/)?.[1]
  assert.ok(condition,'meadow shader must discard fragments over the open basin')
  const {x,y,z}=shader.uniforms.pondCutout.value
  const discard=new Function('distance','meadowSite','pondCutout','return '+condition)
  const points=pondOpening().getPoints()
  for(const [i,p] of points.entries()){
    const next=points[(i+1)%points.length]
    for(const f of [0,.25,.5,.75]){
      const edge=p.clone().lerp(next,f)
      for(const scale of [0,.5,.98,1]){
        const site=[pond.x+(edge.x-pond.x)*scale,pond.z+(-edge.y-pond.z)*scale]
        assert.ok(discard(distance,site,{xy:[x,y],z}),'all fragments over the opening are discarded')
      }
    }
  }
  assert.equal(discard(distance,[tarn.x,tarn.z],{xy:[x,y],z}),false)
  assert.equal(discard(distance,[pond.x+pond.r+.48,pond.z],{xy:[x,y],z}),false)
})

test('F2: the actual tarn bed stays above the uncut turf throughout its shallows',t=>{
  const make=materials(t),site=new T.Group(),mat=make.keep(new T.MeshBasicMaterial({side:T.DoubleSide}))
  const turf=make.mesh(site,groundGeometry(),mat,0,-.018,0)
  const inlet=tarnView(make,site,{geometry:make.keep(waterGeometry()),material:mat},mat)
  const bed=inlet.children[1]
  onlyBed(bed.geometry);site.updateMatrixWorld(true)
  for(const a of angles.filter((_,i)=>i%4===0)){
    for(const inset of [.08,.24,.48,.72,.95,1.12]){
      const d=shore(a)-inset,p=bed.localToWorld(new T.Vector3(d*Math.cos(a),0,d*Math.sin(a)))
      const grass=under(turf,p.x,p.z),mud=under(bed,p.x,p.z)
      assert.ok(grass!==undefined&&mud>grass,`tarn mud ${mud} is above turf ${grass} at angle ${a}, inset ${inset}`)
    }
  }
})

test('F3: pond decorations reach the opaque bed or turf directly beneath them',t=>{
  const {turf,bed,bank}=groundAndBank(t),p=bank.attributes.position
  const height=i=>Math.max(under(bed,p.getX(i),p.getZ(i))??-Infinity,under(turf,p.getX(i),p.getZ(i))??-Infinity)
  let i=bank.attributes.detail.array.findIndex(v=>v!==-2)
  const gaps=[]
  for(const [count,stride,roots] of [[56,46,9],[384,11,5]]){
    for(let j=0;j<count;j++,i+=stride){
      for(let k=i;k<i+roots;k++)gaps.push(p.getY(k)-height(k))
    }
  }
  for(const [count,tall] of [[6,true],[4,true],[8,true],[11,true],[10,true],[7,true],[3,true],[116,false]]){
    for(let j=0;j<count;j++){
      for(let leaf=0;leaf<13;leaf++,i+=12){
        for(let k=i;k<i+2;k++)gaps.push(p.getY(k)-height(k))
      }
      if(tall&&j%3!==0){
        for(let k=i;k<i+8;k++)gaps.push(p.getY(k)-height(k))
        i+=56
      }
    }
  }
  const worst=Math.max(...gaps)
  assert.ok(worst<.018,`largest gap beneath a rock or reed root is ${worst} m`)
})

test('F4: there is solid footing through the inner 15 cm of the existing pond walk limit',t=>{
  const {turf,bed}=groundAndBank(t)
  const a=2.98,s=createWorld(),p=s.people.Leo
  p.x=pond.x+(pond.r+.16)*Math.cos(a);p.z=pond.z+(pond.r+.16)*Math.sin(a);p.y=0
  assert.equal(move(s,'Leo',-.159*Math.cos(a),-.159*Math.sin(a)),true)
  assert.equal(move(s,'Leo',-.02*Math.cos(a),-.02*Math.sin(a)),false)
  assert.match(p.touch,/the pond/)
  for(const a of angles){
    for(const d of [pond.r-.15,pond.r-.075,pond.r,pond.r+.04]){
      const x=d*Math.cos(a),z=d*Math.sin(a)
      assert.ok(under(turf,x,z)>=-.01801,`turf supports a foot at ${d}, angle ${a}`)
      assert.ok(Math.max(under(bed,x,z)??-Infinity,under(turf,x,z))>=-.01801)
    }
  }
})

test('F5: feeding fish stay clear of the basin at every shore angle and swim height',t=>{
  const r=renderer(t),{turf,bed}=groundAndBank(t),s=createWorld(),d=pond.r-.25
  Object.assign(s.items.apple,{x:pond.x+pond.r-.15,y:0,z:pond.z,hidden:false})
  for(let i=0;i<240;i++){s.time+=.5;stepAnimals(s,.5)}
  const feeders=s.wildlife.list.filter(a=>a.kind==='fish')
  assert.equal(feeders.length,5)
  assert.ok(feeders.every(a=>a.mode==='feed'&&Math.hypot(a.x-pond.x,a.z-pond.z)>d-.2))
  assert.equal(s.items.apple.hidden,false)
  for(const a of angles.filter((_,i)=>i%8===0)){
    for(const [i,yaw] of headings.entries()){
      const f={...feeders[i],x:pond.x+d*Math.cos(a),z:pond.z+d*Math.sin(a),yaw:yaw-a}
      for(const y of [.13,.23]){
        f.y=y
        show(r,f,times[i])
        for(const part of r.parts)for(let j=0;j<part.count;j++){
          const vertices=points(part,j)
          // Use the radial support vertices and the deepest vertex of each part.
          const farthest=vertices.reduce((best,p)=>Math.hypot(p.x-pond.x,p.z-pond.z)>Math.hypot(best.x-pond.x,best.z-pond.z)?p:best)
          const lowest=vertices.reduce((best,p)=>p.y<best.y?p:best)
          for(const p of [farthest,lowest]){
            const x=p.x-pond.x,z=p.z-pond.z
            assert.equal(under(turf,x,z),undefined,'no turf over any fish part')
            const floor=under(bed,x,z)
            assert.ok(p.y>floor+.015,`fish vertex ${p.y} is clear of basin ${floor} at ${a}`)
          }
        }
        assert.deepEqual(f,{...feeders[i],x:pond.x+d*Math.cos(a),z:pond.z+d*Math.sin(a),yaw:yaw-a,y})
      }
    }
  }
})

test('F6: the junction closes all around the pond, with turf covering beyond the bank',t=>{
  const {turf,bed}=groundAndBank(t)
  const opening=pondOpening().getPoints()
  for(const [i,p] of opening.entries()){
    const next=opening[(i+1)%opening.length]
    for(const f of [.1,.35,.6,.85]){
      const q=p.clone().lerp(next,f),x=q.x-pond.x,z=-q.y-pond.z,d=Math.hypot(x,z)
      assert.equal(under(turf,x*(1-.004/d),z*(1-.004/d)),undefined,'the grass sheet stays out of the opening')
      assert.ok(under(turf,x*(1+.004/d),z*(1+.004/d))!==undefined,'turf starts just beyond the opening')
      assert.ok(under(bed,x*(1+.038/d),z*(1+.038/d))>-.018,'the bank rises above the turf within the overlap')
    }
  }
  for(const a of angles){
    for(const delta of [-.5,-.32,-.16,-.08,.05,.19,.28,.4,.49,.7,.95]){
      const d=shore(a)+delta,x=d*Math.cos(a),z=d*Math.sin(a)
      const ground=under(turf,x,z),bank=under(bed,x,z)
      assert.ok(ground!==undefined||bank!==undefined,`no gap at angle ${a}, shore offset ${delta}`)
      if(delta>=.28)assert.ok(ground!==undefined,`turf reaches the shoulder at angle ${a}`)
    }
  }
})

test('F6: evaluated water alpha differs at the actual pond and tarn mesh positions',t=>{
  const make=materials(t),site=new T.Group()
  const {water}=createPond(site,make,{batch(){},time:{value:0}})
  const farWater=tarnView(make,site,water,water.material).children[0]
  site.updateMatrixWorld(true)
  assert.equal(water.material.transparent,true)
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <opaque_fragment>'}
  water.material.onBeforeCompile(shader)
  const flags=shader.vertexShader.match(/lake=vec4\(position.xz,uv.x,(.*)\);/)[1]
  const classify=new Function('modelMatrix','step','distance','vec2','return '+flags)
  const expressions=[...shader.fragmentShader.matchAll(/diffuseColor\.a=([^;]+);/g)].map(m=>m[1])
  const alpha=new Function('lake','f','mix','smoothstep','max','const diffuseColor={a:'+expressions[0]+'};return '+expressions[1])
  const step=(edge,x)=>+(x>=edge),mix=(x,y,a)=>x+(y-x)*a
  for(const [mesh,deep] of [[water,.66],[farWater,.974]]){
    const {x,z}=mesh.getWorldPosition(new T.Vector3())
    const w=classify([{},{},{},{xz:[x,z]}],step,distance,(...v)=>v)
    for(const [depth,f,expected] of [[0,0,.116],[.615,0,(deep+.116)/2],[2,0,deep],[0,1,.68],[2,1,Math.max(deep,.68)]]){
      close(alpha({z:depth,w},f,mix,(min,max,x)=>T.MathUtils.smoothstep(x,min,max),Math.max),expected)
    }
  }
})

test('F7: the worker-pending pond has an opaque bed and the same mesh receives the finished bank',t=>{
  const original=globalThis.Worker
  let worker
  globalThis.Worker=class{constructor(){worker=this}terminate(){}}
  t.after(()=>{if(original===undefined)delete globalThis.Worker;else globalThis.Worker=original})
  const make=materials(t),terrain=landscape(make),mat=make.keep(new T.MeshBasicMaterial({side:T.DoubleSide}))
  t.after(()=>terrain.dispose())
  const {rim,water}=createPond(new T.Group(),make,{batch:terrain.batch,mat,time:{value:0}})
  const bed=rim.children.find(m=>m!==water)
  terrain.start()
  rim.updateMatrixWorld(true)
  assert.equal(bed.material.transparent,false)
  const opening=pondOpening().getPoints()
  for(const [i,p] of opening.entries()){
    const edge=p.clone().lerp(opening[(i+1)%opening.length],.5)
    for(const scale of [0,.7,.985,1]){
      assert.ok(under(bed,pond.x+(edge.x-pond.x)*scale,pond.z+(-edge.y-pond.z)*scale)<0,'the pending bank covers the opening')
    }
  }
  const initial=bed.geometry,g=pondBank()
  t.after(()=>g.dispose())
  worker.onmessage({data:{name:'pond',index:g.index.array,center:g.boundingSphere.center.toArray(),radius:g.boundingSphere.radius,
    attributes:Object.entries(g.attributes).map(([name,a])=>[name,a.array,a.itemSize])}})
  assert.notEqual(bed.geometry,initial)
  assert.equal(bed.geometry.index.count,g.index.count)
})

test('a hen and a cock without a mode are jointed, and the other six non-fish species keep the exact baseline matrices and colors in every batch',t=>{
  const r=renderer(t)
  const species=['hen','cock','dog','cat','bird','beetle','worm','butterfly']
  const list=species.map((kind,i)=>({kind,x:2*i,z:-i,y:i/4,yaw:i*.61,headYaw:i*.05,walk:i*.2,phase:i*.41,available:true}))
  const all={enabled:true,list:list.slice(0,5),food:list.slice(5)},wildlife={...all,list:list.slice(2,5)}
  const digests=r.parts.map(()=>createHash('sha256'))
  for(const [time,camera,counts,six] of [[0,null,[8,26,28,16,16,16],[6,6,12,12,6,6]],[6.5,new T.Vector3(3,40,0),[8,26,28,16,16,16],[6,6,12,12,6,6]],[7,new T.Vector3(90,2,0),[0,0,0,0,0,0],[0,0,0,0,0,0]]]){
    // Each jointed bird has ten head, eight leg, two eye, five tail and five beak pieces.
    r.update(all,time,camera)
    assert.deepEqual(r.parts.map(m=>m.count),counts)
    r.update(wildlife,time,camera)
    assert.deepEqual(r.parts.map(m=>m.count),six)
    for(const [i,m] of r.parts.entries()){
      for(const a of [m.instanceMatrix,m.instanceColor]){
        digests[i].update(Buffer.from(a.array.buffer,a.array.byteOffset,m.count*a.itemSize*Float32Array.BYTES_PER_ELEMENT))
      }
    }
  }
  // Exact active buffer bytes of the six from 2e16c3b, where the older check of all eight from c241ea1
  // still passed, in body/head/leg/eye/tail/beak order.
  assert.deepEqual(digests.map(hash=>hash.digest('hex')),[
    '666627ae88700ea6ba9410da558c79f28d5f167884f6a0162f2db811d300c72b',
    '692ea9136a9de3224b361506f1adf72618cbc6b317fc0eaf6cd1e5880cb2d6ce',
    'a20755e2e82a9e9a938c372b10de5898bb8cd392b4e2a212ad550408633cacde',
    'b6104d76e036e068d6e7777bda759f826e83d6bb9d6442b114e8924ce5e24d7e',
    '9e685eb09a5e5b53cb36f19bd7a07abbe7a113a8ed33823440eb7af9d7e39b09',
    'c942603052eb0e3500b1fdc670258cf4210ed9c11bd221854ee4ccecae99f35f'
  ])
})
