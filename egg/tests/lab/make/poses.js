// Four 1024 px views per pose. Only the contact sheet is reduced for review.
// These fixtures are confined to the lab. No action is installed in a resident.
import * as T from '../../../web/vendor/three.module.min.js'
import {createWorld,enqueue,snapPose,tick} from '../../../web/engine.js'
import {loadHuman} from '../../../web/human.js'
import {createMotion} from '../../../web/motion.js'
import {createSoft} from '../../../web/soft.js'
import {createFace} from '../../../web/face.js'
import {clothing,contacts} from '../measure.mjs'
import {stations} from '../../../web/places.js'

const cases=[
  ['Standing',5],['Step',15,'walk',2],['Stride',37,'walk',2],['Jump',27,'jump'],
  ['Half squat',45,'crouch',.22],['Squat',45,'crouch',.41],['Deep squat',60,'crouch',.62],['High step',55,'leftHip',93],
  ['Lower to bench',25,'sit'],['Bench',90,'sit'],['Lower to floor',22,'sitdown'],['Floor',80,'sitdown'],
  ['Reach left',46,'raise',1.95,'left'],['Reach right',46,'raise',1.95,'right'],['Hug',53,'greet'],['Carry',115,'take'],
  ['Left curl',70,'leftElbow',136],['Right curl',70,'rightElbow',110],['Out to side',66,'leftShoulderOut',109],['Reach back',66,'rightShoulder',-42],
  ['Upward reach',78,'leftShoulder',168],['Forward reach',61,'rightShoulder',91],['Bent wrist',44,'leftWrist',77],['Wrist extension',44,'rightWrist',-71],
  ['Turn left',52,'torsoYaw',-42],['Reach across',54,'across'],['Bend',45,'torsoPitch',-39],['Lean back',45,'torsoPitch',22],
  ['Left glance',49,'headYaw',-58],['Look up',40,'headPitch',32],['Left knee',62,'leftKnee',115],['Piano keys',45,'keys'],
  ['Desk',93,'sit',0,'computer'],['Bench',90,'sit'],['Recline',85,'lie'],['Lying',170,'lie']
]
const q=new URLSearchParams(location.search),page=Number(q.get('page')||0)
const report={page,views:0,contact:{palm:0,sole:0},poses:[],peaks:{},crossings:[],issues:[]}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.04,18)
const gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
gl.setSize(1024,1024)
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
canvas.width=innerWidth
canvas.height=innerHeight
const single=q.has('single'),columns=single?1:4
const width=canvas.width/columns,height=canvas.height/columns
const key=new T.DirectionalLight(0xfff4e1,2.15),rim=new T.DirectionalLight(0xf2f6ff,1.05)
key.position.set(-4,7,-4)
rim.position.set(5,4,5)
scene.background=new T.Color(0xe1dbd1)
scene.add(key,rim,new T.HemisphereLight(0xf6fbff,0xf3e9e0,1.92))
if(single){
  gl.shadowMap.enabled=true
  gl.shadowMap.type=T.PCFSoftShadowMap
  key.castShadow=true
  Object.assign(key.shadow.camera,{left:-2.4,right:2.4,top:2.4,bottom:-2.4,near:.2,far:15})
  key.shadow.mapSize.set(1536,1536)
  key.shadow.normalBias=.006
  const plane=new T.Mesh(new T.PlaneGeometry(24,24),new T.ShadowMaterial({opacity:.21}))
  plane.rotation.x=-Math.PI/2
  plane.receiveShadow=true
  scene.add(plane)
}
const names=['Leo','Nia'],dt=1/60
const pair=await Promise.all(names.map(async n=>{
  const b=await loadHuman(n.toLowerCase(),{outfit:q.get('outfit')||'casual'})
  scene.add(b.root)
  const prop=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0xb38358}))
  const seat=new T.Mesh(prop.geometry,new T.MeshStandardMaterial({color:0x6e6657}))
  seat.scale.set(.49,.08,.44)
  prop.receiveShadow=seat.receiveShadow=prop.castShadow=seat.castShadow=true
  scene.add(prop,seat)
  // Simple furniture exposes both knees and the side of the garment.
  for(const slab of [seat,prop]){
    for(const x of [-1,1])for(const z of [-1,1]){
      const leg=new T.Mesh(prop.geometry,seat.material)
      leg.castShadow=leg.receiveShadow=true
      leg.userData={x,z}
      slab.add(leg)
    }
  }
  return {n,b,prop,seat}
}))
function pose(person,entry,index){
  const {n,b,prop,seat}=person,[label,count,op,amount,target]=entry
  const s=createWorld(),p=s.people[n],other=names[1-index],a=index?1:-1
  const desk=target==='computer',bench=op==='sit'&&!desk,carry=op==='take',hug=op==='greet'
  s.people.You.away=true
  s.people[other].away=!hug
  Object.assign(p,desk?stations.computer[0]:bench?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  if(hug)for(const [i,name] of names.entries()){
    const sign=i?1:-1
    Object.assign(s.people[name],{x:.297*sign,z:0,yaw:-sign*Math.PI/2})
    snapPose(s,name)
  }
  snapPose(s,n)
  if(carry)Object.assign(s.items.cube,{x:0,y:.26,z:1.46})
  if(hug){
    for(const name of names)enqueue(s,name,[{op,kind:'hug',to:name==='Leo'?'Nia':'Leo'}])
  }else if(op==='lie'){
    enqueue(s,n,[{op:'sitdown'},{op:'lie'}])
  }else if(op&&op!=='keys'&&op!=='across'){
    const action=/^(left|right|torso|head)/.test(op)?{op:'pose',joint:op,amount}:
      {op,amount,target:bench?'bench':carry?'cube':target}
    enqueue(s,n,[action])
  }
  // A new controller reads the bind pose from world space. Clear every
  // previous sample, including the rotations of the face and soft helpers.
  b.root.position.set(0,0,0)
  b.root.quaternion.identity()
  for(const [key,bone] of Object.entries(b.bones)){
    bone.position.copy(b.rest[key].p)
    bone.quaternion.copy(b.rest[key].q)
    bone.scale.copy(b.rest[key].scale)
  }
  for(const k of b.shapes)b.shape(k,0)
  b.root.updateMatrixWorld(true)
  const m=createMotion(b),f=createFace(b,{name:n}),soft=createSoft(b,{firm:n==='Leo'})
  const probe=contacts(b)
  for(let i=0;i<count;i++){
    tick(s,dt)
    let sample=p
    // A pair of static key contacts and a cross-body reach exercise the
    // renderer alone. Neither fixture chooses actions in a running world.
    if(op==='keys'||op==='across'){
      const keys=op==='keys'
      const down={normal:{x:0,y:-1,z:0},busy:true}
      sample={...p,left:keys?{x:-.149,y:.989,z:1.685}:p.left,
        hand:keys?{x:.171,y:.993,z:1.681}:{x:-.205,y:1.304,z:1.727},
        motor:{...p.motor,right:down,left:keys?down:p.motor?.left}}
    }
    const info={t:s.time,dt,alive:true,s,name:n}
    m.update(sample,info)
    f.update(sample,info)
    soft.update(dt,sample,info)
    b.update?.(dt,sample,info)
    b.root.updateMatrixWorld(true)
    probe.sample(sample,s.time)
  }
  for(const key of ['palm','sole']){
    const mm=probe.result().max[key]?.mm||0
    report.contact[key]=Math.max(report.contact[key],mm)
    if(mm>(key==='palm'?15:10))report.issues.push([n,label,key,mm])
  }
  if(carry&&!p.held&&!p.heldLeft||hug&&!p.action?.joined||label==='Bench'&&!p.seated||
    label==='Floor'&&!p.ground||op==='raise'&&p[target==='left'?'left':'hand'].y<1.86)
    report.issues.push(n+' missed '+label)
  if(desk&&p.seated!=='computer'||label==='Lying'&&!(p.recline>=.99))report.issues.push(n+' missed '+label)
  if(q.has('cloth')){
    const c=clothing(b)
    if(!c||c.pairs)report.crossings.push([n,label,c?.pairs,c?.first])
  }
  for(const bone of Object.values(b.bones)){
    if(!bone.matrixWorld.elements.every(Number.isFinite))throw Error(n+' '+label+' '+bone.name)
  }
  for(const mesh of b.meshes){
    for(const [k,i] of Object.entries(mesh.morphTargetDictionary||{})){
      if(!k.startsWith('body_'))continue
      const w=mesh.morphTargetInfluences[i]
      if(!(w>=0&&w<=1))throw Error(n+' '+label+' '+k)
      report.peaks[k]=Math.max(report.peaks[k]||0,Math.round(w*1000))
    }
  }
  // Recenter only after sampling the actual controller matrices and contacts.
  seat.visible=desk
  prop.visible=bench||carry||op==='keys'||desk
  if(desk)prop.scale.set(.65,.046,.44)
  if(op==='keys')prop.scale.set(.72,.034,.195)
  if(bench)prop.scale.set(.67,.09,.6)
  if(carry)prop.scale.setScalar(.52)
  for(const slab of [seat,prop]){
    for(const leg of slab.children){
      leg.visible=bench||desk
      const h=slab===seat?.42:bench?.41:.714
      const scale=slab.scale
      leg.scale.set(.033/scale.x,h/scale.y,.033/scale.z)
      leg.position.set(.39*leg.userData.x,-.5-leg.scale.y/2,.39*leg.userData.z)
    }
  }
  const offset=new T.Vector3()
  if(prop.visible)offset.copy(desk?{x:-5.86,y:.737,z:-1.15}:bench?{x:-3,y:.455,z:-1.5}:op==='keys'?{x:0,y:.932,z:1.644}:s.items.cube)
    .sub(new T.Vector3(p.x,0,p.z)).applyAxisAngle(new T.Vector3(0,1,0),p.yaw)
  if(desk)offset.x=0
  if(!hug)b.root.rotation.y=0
  return (x,z)=>{
    if(hug)return
    b.root.position.set(a*x,p.y,a*z)
    if(desk)seat.position.set(a*x,.46,a*z+.088)
    if(prop.visible)prop.position.set(a*x,0,a*z).add(offset)
  }
}
async function test(){
  for(let row=0;row<columns;row++){
    const id=single?Number(q.get('single')):4*page+row
    const entry=cases[id],label=entry[0],low=entry[2]==='sit'||entry[2]==='sitdown'||entry[2]==='crouch'
    const shifts=pair.map((who,i)=>pose(who,entry,i))
    report.poses.push(label)
    for(let side=0;side<columns;side++){
      const angle=single?Number(q.get("angle")||0)*Math.PI/180:side*Math.PI/2,dx=Math.sin(angle),dz=Math.cos(angle)
      const wide=id<4||(id>=12&&id<24)||label==='High step'
      const lying=entry[2]==='lie'
      const lateral=lying&&Math.abs(dx)>.68
      const distance=lateral?8.45:lying?2.56:wide?4.96:entry[2]==='sit'?4.46:low?3.65:4.24
      for(const shift of shifts)shift(.49*dz,(lateral?1.09:.49)*dx)
      camera.position.set(dx*distance,lying?4.31:low?1.19:1.21,-dz*distance)
      camera.lookAt(0,lying?.16:low?.75:wide?1.087:.94,0)
      gl.render(scene,camera)
      ctx.drawImage(gl.domElement,side*width,row*height,width,height)
      ctx.font='bold '+Math.max(12,Math.round(width/30))+'px sans-serif'
      ctx.fillStyle='#373537'
      ctx.fillText(single?label:label+' / '+['front','right','back','left'][side],side*width+9,row*height+21)
      report.views++
    }
    await new Promise(requestAnimationFrame)
  }
  report.error=gl.getContext().getError()
}
try{await test()}catch(e){report.issues.push(String(e.stack).slice(0,420))}
window.lab={info:()=>report,step(){}}
document.title='ready'
