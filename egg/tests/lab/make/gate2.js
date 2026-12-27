// Four shots per row. The lab's page driver advances with @0,1,2,3.
import * as T from '../../../web/vendor/three.module.min.js'
import {createWorld,snapPose,tick,enqueue} from '../../../web/engine.js'
import {createScene} from '../../../web/scene.js'
import {cases,fixture,pose,controller} from './gate2-poses.mjs'

const q=new URLSearchParams(location.search),row=Number(q.get('row')||0)
const dt=1/60,rad=Math.PI/180,report={poses:[],issues:[]}
const local=window.fetch
window.fetch=(url,opts)=>local(typeof url==='string'&&url.startsWith('/models/')?
  new URL('../../../web'+url,import.meta.url):url,opts)
// The production body remains in web/models. Only the matched portraits are staged.
T.DefaultLoadingManager.setURLModifier(url=>{
  const head=url.match(/\/models\/head-(leo|nia)\.glb(?:\?.*)?$/)
  return head?new URL('./joined-'+head[1]+'.glb',import.meta.url).href:url
})
const s=createWorld(),hour=Number(q.get('hour')||11)
Object.assign(s.sky,{hour,light:hour,lights:'day'})
s.sheets={wall:[],garden:[]}
// Keep the scene's own avatars out of the way. The two subjects below are the
// actual loaded bodies, mounted in the room's scene with its normal lighting.
for(const p of Object.values(s.people))p.away=true
let scene,gl
const room=createScene(document.querySelector('canvas'),()=>{},false,ctx=>{
  scene=ctx.scene;gl=ctx.gl
  return {stale(){},draw(){},dispose(){}}
},{ratio:1,quality:q.get('quality')||'high',autoQuality:false,preserve:true})
const pair=await fixture(scene,'casual')
for(const {n,b} of pair){
  if(!b.head?.meshes?.length)throw Error('Portrait missing for '+n)
  if(!b.meshes.some(m=>m.name==='Near_Shirt'&&m.visible))throw Error('Clothed mesh missing for '+n)
}

function piano(){
  const g=new T.Group(),box=new T.BoxGeometry()
  const ivory=new T.MeshStandardMaterial({color:0xfff8e4}),black=new T.MeshStandardMaterial({color:0x25212a})
  function part(mat,x,y,z,w,h,d){
    const m=new T.Mesh(box,mat)
    m.scale.set(w,h,d);m.position.set(x,y,z)
    m.castShadow=m.receiveShadow=true
    g.add(m)
  }
  part(black,0,.731,-.478,.814,.058,.228)
  for(const sign of [-1,1])part(black,sign*.352,.351,-.48,.031,.702,.167)
  for(let i=0;i<35;i++){
    const x=(i-17)*.022
    part(ivory,x,.768,-.447,.021,.016,.155)
    if([0,1,3,4,5].includes(i%7))part(black,x+.011,.784,-.482,.013,.019,.092)
  }
  scene.add(g)
  return g
}
for(const who of pair){
  who.keys=piano()
  const seat=who.seat
  seat.scale.set(.55,.078,.422)
  for(const leg of seat.children){
    const {x,z}=leg.userData
    leg.scale.set(.035/.55,.422/.078,.035/.422)
    leg.position.set(x*.406,-.5-leg.scale.y/2,z*.406)
  }
}

// Pose first, then make only rigid transformations of each completed figure.
// The camera faces toward -Z. Turn the pair to expose flexion and hand contacts.
const framing=[
  // yaw, half-spacing, target height, field of view, camera height, target Z offset
  [12,.43,.92,31,1.18,0],[54,.52,.93,32,1.27,.10],[48,.715,.94,39,1.44,0],[8,.45,1.16,39,1.28,0],
  [14,.42,.95,31,1.29,0],[8,.49,.94,31,1.19,0],[63,.47,.93,31,1.2,.07],[58,.47,.93,31,1.22,.06],
  [45,.449,.61,24,1.07,.04],[58,.52,.754,28,1.06,.12],[0,.508,.12,36,3.85,0],[57,.46,.677,26,1.00,-.12],
  [68,.51,.9,31,1.16,.025],[62,.51,.907,32,1.23,.01],[48,.579,.755,30,1.22,.14],[0,0,.935,31,1.32,0]
]
// Fit a single rectilinear lens around both posed silhouettes. Include every
// arm and foot vertex. Head margins also cover hair with GPU-only motion.
function fit(pos,target,fov){
  const cam=new T.PerspectiveCamera(fov,innerWidth/innerHeight,.04,320)
  cam.position.copy(pos);cam.lookAt(target);cam.updateMatrixWorld(true)
  const v=new T.Vector3(),view=new T.Matrix4(),box=new T.Box2(),xy=new T.Vector2()
  const add=p=>box.expandByPoint(xy.set(-p.x/p.z,-p.y/p.z))
  for(const {b,keys,seat} of pair){
    for(const mesh of b.meshes){
      if(!mesh.visible||!/^Near_(Arms|Shirt|Legs|Pants|Shoulders|Shoes)$/.test(mesh.name))continue
      view.multiplyMatrices(cam.matrixWorldInverse,mesh.matrixWorld)
      for(let i=0;i<mesh.geometry.attributes.position.count;i++)add(mesh.getVertexPosition(i,v).applyMatrix4(view))
    }
    const h=b.bones.head.getWorldPosition(v).applyMatrix4(cam.matrixWorldInverse)
    for(const x of [-1,1])for(const y of [-1,1])add(new T.Vector3(h.x+x*.136,h.y+y*.195,h.z+.064))
    for(const part of [seat,keys])if(part.visible){
      part.updateMatrixWorld(true)
      part.traverse(o=>{
        if(!o.isMesh)return
        view.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld)
        for(let i=0;i<o.geometry.attributes.position.count;i++)add(o.getVertexPosition(i,v).applyMatrix4(view))
      })
    }
  }
  const size=box.getSize(new T.Vector2()),center=box.getCenter(new T.Vector2())
  const right=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,0)
  const up=new T.Vector3().setFromMatrixColumn(cam.matrixWorld,1)
  const offset=right.multiplyScalar(center.x).addScaledVector(up,center.y).multiplyScalar(pos.distanceTo(target))
  target.add(offset);pos.add(offset)
  return Math.max(fov*.92,2*Math.atan(Math.max(size.x/cam.aspect,size.y)/1.78)/rad)
}
function stage(id){
  const entry=cases[id],op=entry[2],hug=op==='greet'
  const [turn,dx,h,fov,eye,z]=framing[id],centre=1.62,x=-.91
  for(const [i,who] of pair.entries()){
    const {b,seat,keys}=who,p=pose(who,entry,i,report)
    const sign=i===0?1:-1,rot=Math.PI+turn*rad
    if(hug){
      b.root.rotation.y+=Math.PI
      b.root.position.set(x-p.x,p.y,centre-p.z)
    }else{
      b.root.rotation.y=rot
      b.root.position.set(x+sign*dx-Math.sin(turn*rad)*z,p.y,centre)
    }
    seat.visible=op==='sit'||op==='keys'
    keys.visible=op==='keys'
    for(const slab of [seat,keys]){
      slab.rotation.y=rot
      slab.position.set(0,slab===seat?.461:0,slab===seat?.058:0)
        .applyQuaternion(b.root.quaternion).add(b.root.position)
    }
    b.root.updateMatrixWorld(true)
  }
  const target=new T.Vector3(x,h,centre+Math.cos(turn*rad)*z)
  const pos=new T.Vector3(x,eye,target.z+(op==='lie'?.85:3.68))
  room.setShot({pos,target,fov:fit(pos,target,fov),blur:0})
  report.poses.push(entry[0])
}

// Excludes rendering, file I/O, setup and simulation. Includes both complete
// motion/face/soft/body controllers and propagation of the world matrices.
function cost(){
  const state=createWorld(),actors=pair.map(who=>{
    const p=state.people[who.n]
    Object.assign(p,{x:who.n==='Leo'?.34:-.62,z:2,yaw:0})
    snapPose(state,who.n)
    enqueue(state,who.n,[{op:'walk',amount:2.6},{op:'crouch',amount:.45}])
    return {name:who.n,p,update:controller(who)}
  })
  state.people.You.away=true
  const samples=[]
  for(let i=0;i<160;i++){
    tick(state,dt)
    const t=performance.now()
    for(const a of actors)a.update(a.p,{dt,t:state.time,s:state,name:a.name,alive:true})
    if(i>=40)samples.push(performance.now()-t)
  }
  samples.sort((a,b)=>a-b)
  return {frames:samples.length,meanMs:samples.reduce((a,b)=>a+b)/samples.length,
    medianMs:samples[60],p95Ms:samples[113],maxMs:samples.at(-1)}
}
if(q.has('bench'))report.pairAnimation=cost()
const draw=()=>room.render(s,'Live',dt)
let id=Number(q.get('pose')??row*4)
stage(id)
await room.ready
draw()
await room.picture.settled()
await Promise.all(pair.flatMap(({seat,keys})=>
  [room.picture.prepare(seat),room.picture.prepare(keys)]))
draw()
await room.picture.settled()
draw()
window.lab={
  step(delta){
    if(delta){id+=Math.round(delta);stage(id);draw()}
  },
  info(){
    const stats=room.picture.info()
    return {...report,error:gl.getContext().getError(),quality:stats.quality,triangles:stats.render?.triangles,
      size:[gl.domElement.width,gl.domElement.height],presented:stats.presented}
  }
}
document.title='ready'
