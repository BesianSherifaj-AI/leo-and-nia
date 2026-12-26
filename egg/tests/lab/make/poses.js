// Four 1024 px views per pose. Only the contact sheet is reduced for review.
// These fixtures are confined to the lab. No action is installed in a resident.
import * as T from '../../../web/vendor/three.module.min.js'
import {createWorld,enqueue,snapPose,tick} from '../../../web/engine.js'
import {loadHuman} from '../../../web/human.js'
import {createMotion} from '../../../web/motion.js'
import {createSoft} from '../../../web/soft.js'
import {createFace} from '../../../web/face.js'
import {clothing,contacts} from '../measure.mjs'

const cases=[
  ['Standing',5],['Step',15,'walk',2],['Stride',37,'walk',2],['Jump',27,'jump'],
  ['Half squat',45,'crouch',.22],['Squat',45,'crouch',.41],['Deep squat',60,'crouch',.62],['High step',55,'leftHip',93],
  ['Lower to bench',25,'sit'],['Bench',90,'sit'],['Lower to floor',22,'sitdown'],['Floor',80,'sitdown'],
  ['Reach left',46,'raise',1.95,'left'],['Reach right',46,'raise',1.95,'right'],['Hug',53,'greet'],['Carry',115,'take'],
  ['Left curl',70,'leftElbow',136],['Right curl',70,'rightElbow',110],['Out to side',66,'leftShoulderOut',109],['Reach back',66,'rightShoulder',-42],
  ['Upward reach',78,'leftShoulder',168],['Forward reach',61,'rightShoulder',91],['Bent wrist',44,'leftWrist',77],['Wrist extension',44,'rightWrist',-71],
  ['Turn left',52,'torsoYaw',-42],['Reach across',54,'across'],['Bend',45,'torsoPitch',-39],['Lean back',45,'torsoPitch',22],
  ['Left glance',49,'headYaw',-58],['Look up',40,'headPitch',32],['Left knee',62,'leftKnee',115],['Piano keys',45,'keys']
]
const q=new URLSearchParams(location.search),page=Number(q.get('page')||0)
const report={page,views:0,contact:{palm:0,sole:0},poses:[],peaks:{},crossings:[],issues:[]}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.04,18)
const gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
gl.setSize(1024,1024)
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
canvas.width=innerWidth
canvas.height=innerHeight
const width=canvas.width/4,height=canvas.height/4
const key=new T.DirectionalLight(0xfff4e1,2.15),rim=new T.DirectionalLight(0xf2f6ff,1.05)
key.position.set(-4,7,-4)
rim.position.set(5,4,5)
scene.background=new T.Color(0xe1dbd1)
scene.add(key,rim,new T.HemisphereLight(0xf6fbff,0xf3e9e0,1.92))
const names=['Leo','Nia'],dt=1/60
const pair=await Promise.all(names.map(async n=>{
  const b=await loadHuman(n.toLowerCase(),{outfit:q.get('outfit')||'casual'})
  scene.add(b.root)
  const prop=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0xb38358}))
  scene.add(prop)
  return {n,b,prop}
}))
function pose(person,entry,index){
  const {n,b,prop}=person,[label,count,op,amount,target]=entry
  const s=createWorld(),p=s.people[n],other=names[1-index],a=index?1:-1
  const bench=op==='sit',carry=op==='take',hug=op==='greet'
  s.people.You.away=true
  s.people[other].away=!hug
  Object.assign(p,bench?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  if(hug)for(const [i,name] of names.entries()){
    const sign=i?1:-1
    Object.assign(s.people[name],{x:.297*sign,z:0,yaw:-sign*Math.PI/2})
    snapPose(s,name)
  }
  snapPose(s,n)
  if(carry)Object.assign(s.items.cube,{x:0,y:.26,z:1.46})
  if(hug){
    for(const name of names)enqueue(s,name,[{op,kind:'hug',to:name==='Leo'?'Nia':'Leo'}])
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
    bone.scale.setScalar(1)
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
  prop.visible=bench||carry||op==='keys'
  if(op==='keys')prop.scale.set(.72,.034,.195)
  if(bench)prop.scale.set(.85,.09,.6)
  if(carry)prop.scale.setScalar(.52)
  const offset=new T.Vector3()
  if(prop.visible)offset.copy(bench?{x:-3,y:.455,z:-1.5}:op==='keys'?{x:0,y:.932,z:1.644}:s.items.cube)
    .sub(new T.Vector3(p.x,0,p.z)).applyAxisAngle(new T.Vector3(0,1,0),p.yaw)
  if(!hug)b.root.rotation.y=0
  return (x,z)=>{
    if(hug)return
    b.root.position.set(a*x,p.y,a*z)
    if(prop.visible)prop.position.set(a*x,0,a*z).add(offset)
  }
}
async function test(){
  for(let row=0;row<4;row++){
    const entry=cases[4*page+row],label=entry[0],low=page===2
    const shifts=pair.map((who,i)=>pose(who,entry,i))
    report.poses.push(label)
    for(let side=0;side<4;side++){
      const angle=side*Math.PI/2,dx=Math.sin(angle),dz=Math.cos(angle)
      const wide=page===0||page===3||page===4||page===5||label==='High step'
      const distance=wide?5.03:4.24
      for(const shift of shifts)shift(.49*dz,.49*dx)
      camera.position.set(dx*distance,low?1.01:1.21,-dz*distance)
      camera.lookAt(0,low?.817:wide?1.087:.94,0)
      gl.render(scene,camera)
      ctx.drawImage(gl.domElement,side*width,row*height,width,height)
      ctx.font='bold '+Math.max(12,Math.round(width/30))+'px sans-serif'
      ctx.fillStyle='#373537'
      ctx.fillText(label+' / '+['front','right','back','left'][side],side*width+9,row*height+21)
      report.views++
    }
    await new Promise(requestAnimationFrame)
  }
  report.error=gl.getContext().getError()
}
try{await test()}catch(e){report.issues.push(String(e.stack).slice(0,420))}
window.lab={info:()=>report,step(){}}
document.title='ready'
