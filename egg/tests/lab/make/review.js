// Isolated rig fixtures for checking seams before the live pose controllers are available.
import * as T from '../../../web/vendor/three.module.min.js'
import {loadHuman} from '../../../web/human.js'
const query=new URLSearchParams(location.search),get=(key,d)=>query.get(key)??d
function options(key){
  const raw=get(key,'{}')
  return JSON.parse(raw.startsWith('%')?decodeURIComponent(raw.replaceAll('+',' ')):raw)
}
const who=get('who','leo'),pose=get('pose','stand'),t=+get('t',1),cam=get('cam','body')
const canvas=document.querySelector('canvas')
const picture=query.has('film')?(await import('../../../web/picture.js')).createPicture({
  canvas,quality:get('quality','high'),auto:false,preserve:true}):null
const gl=picture?.gl||new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
gl.setSize(innerWidth,innerHeight)
gl.shadowMap.enabled=true
gl.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,innerWidth/innerHeight,.01,50)
const lights={day:[2.01,0xffefd9,1.94,1.26],warm:[1.1,0xffb46a,2.4,.7],night:[.7,0x8fb0ff,.8,.5]}[get('light','day')]
scene.background=new T.Color(lights[0]<1?0x141a28:0xd8d3ca)
const sun=new T.DirectionalLight(lights[1],lights[2]),rim=new T.DirectionalLight(0xd9f3ff,lights[3])
sun.position.set(-4,8,4);rim.position.set(5,4,-6)
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-2.5,right:2.5,top:2.5,bottom:-2.5,near:.1,far:24})
sun.shadow.normalBias=.01
if(picture){
  picture.light.attach(scene)
  await picture.ready
}else scene.add(sun,rim,new T.HemisphereLight(0xf6fbff,0xf3e9e0,lights[0]))
if(query.has('joined'))T.DefaultLoadingManager.setURLModifier(url=>
  url.includes('/models/head-'+who+'.glb')?new URL('./joined-'+who+'.glb',import.meta.url).href:url)
const body=await loadHuman(who,{}, {quality:get('quality','high'),from:query.get('models')||undefined})
scene.add(body.root)
if(query.has('outfit'))body.setLook({outfit:get('outfit')})
if(query.has('look'))body.setLook(options('look'))
body.setDetail(get('detail','near'))
body.setHead(!query.has('hide'))
for(const [k,v] of Object.entries(options('shapes')))body.shape(k,v)
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), B=body.bones, W=k=>B[k].getWorldPosition(V())
const Q=o=>o.getWorldQuaternion(new T.Quaternion())
const rot=(k,q)=>{
  const o=B[k],parent=Q(o.parent)
  o.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent))
  o.updateWorldMatrix(true,true)
}
function aim(k,end,dir,f=1){
  const a=W(end).sub(W(k)).normalize(),b=dir.clone().normalize()
  const arc=new T.Quaternion().setFromUnitVectors(a,b)
  rot(k,new T.Quaternion().slerp(arc,f))
}
function bend(k,axis,deg){rot(k,new T.Quaternion().setFromAxisAngle(axis.normalize(),deg*Math.PI/180))}
const forward=V(0,0,-1),up=V(0,1,0)
for(const [s,sign] of [['l',-1],['r',1]]){
  const thigh='thigh_'+s,knee='calf_'+s,foot='foot_'+s,arm='upperarm_'+s,elbow='lowerarm_'+s,hand='hand_'+s
  const swing=pose==='walk'?sign*Math.cos(t*Math.PI*2):0
  const footQ=Q(B[foot])
  let leg=0,ankle=0
  if(pose==='sit'){leg=90*t}
  if(pose==='crouch'){leg=77*t;ankle=-37*t}
  if(pose==='walk'){leg=swing*25;ankle=leg-10-18*Math.max(0,-swing)}
  const dir=a=>V(0,-Math.cos(a*Math.PI/180),-Math.sin(a*Math.PI/180))
  aim(thigh,knee,dir(leg));aim(knee,foot,dir(ankle))
  rot(foot,footQ.multiply(Q(B[foot]).invert()))
  let shoulder=V(.11*sign,-1,.3*swing),forearm=V(.05*sign,-1,-.22+.35*swing)
  if(pose==='up'){shoulder=V(.32*sign,.95,-.18);forearm=V(.02*sign,1,-.22)}
  if(pose==='face'){shoulder=V(.05*sign,-.36,-.92);forearm=V(-.39*sign,.84,.35)}
  if(pose==='sit'){shoulder=V(.12*sign,-1,-.12);forearm=V(-.33*sign,-.22,-1)}
  if(pose==='crouch'){shoulder=V(.3*sign,-.7,-.85);forearm=V(.14*sign,.47,-.9)}
  if(pose==='elbow'){shoulder=V(.4*sign,-.96,-.14);forearm=V(-.05*sign,.64,-.77)}
  if(!['bind','fist','engine'].includes(pose)){
    const mix=['up','face','elbow'].includes(pose)?t:1
    aim(arm,elbow,shoulder,mix);aim(elbow,hand,forearm,mix)
  }
  if(cam==='figure'&&pose==='stand'){
    const across=W('index_01_'+s).sub(W('pinky_01_'+s)).normalize().multiplyScalar(-sign)
    for(const [digit,curl] of [['index',10],['middle',14],['ring',18],['pinky',21]]){
      for(let i=1;i<=3;i++)bend(digit+'_0'+i+'_'+s,across,curl*[0,.65,1,.47][i])
    }
  }
  if(pose==='fist'||pose==='elbow'){
    const across=W('index_01_'+s).sub(W('pinky_01_'+s)).normalize().multiplyScalar(-sign)
    for(const finger of ['index','middle','ring','pinky','thumb']){
      for(let i=1;i<=3;i++)bend(finger+'_0'+i+'_'+s,across,t*(finger==='thumb'?22:[0,58,79,47][i]))
    }
    const axis=W(hand).sub(W(elbow)).normalize()
    bend(hand,axis,80*sign*t);bend('lowerarm_twist_'+s,axis,40*sign*t)
  }
}
if(pose==='crouch')bend('spine_01',V(1,0,0),-23*t)
if(pose==='turn')bend('head',up,42*t)
if(pose==='engine'){
  const {createWorld,snapPose,tick}=await import('../../../web/engine.js')
  const {createMotion}=await import('../../../web/motion.js')
  const {createSoft}=await import('../../../web/soft.js')
  const name=who==='leo'?'Leo':'Nia',s=createWorld(),p=s.people[name]
  Object.assign(p,{x:0,z:2,yaw:0})
  snapPose(s,name)
  for(let i=0;i<+get('ticks',0);i++)tick(s,1/60)
  const info={s,name,t:0,dt:0,alive:false}
  createMotion(body).update(p,info)
  createSoft(body,{firm:who==='leo'}).update(0,p,info)
  body.update?.(0,p,info)
  body.root.position.set(0,0,0)
  body.root.updateMatrixWorld(true)
}
if(query.has('tense')){
  const name=get('tense','biceps')
  if(!body.muscles.tense(name,get('side','left'),1))throw Error('Unknown muscle '+name)
  for(let i=0;i<25;i++)body.muscles.update(1/60,{})
}
const mark=(bone,key)=>V(...body.marks[key]).applyMatrix4(B[bone].matrixWorld)
body.root.position.y-=Math.min(...['l','r'].map(s=>mark('foot_'+s,'sole_'+s).y))
body.root.updateMatrixWorld(true)
let target=V(0,pose==='sit'?.71:pose==='crouch'?.65:pose==='up'?1.05:.9,0),distance=pose==='up'?4.64:3.95
if(cam==='face'){target=W('eye_l').lerp(W('eye_r'),.5);target.y-=.024;distance=.72}
if(cam==='profile'){target=W('eye_l').lerp(W('eye_r'),.5);target.z+=.063;target.y-=.017;distance=.77}
if(cam==='hands'){target=mark('hand_l','palm_l');distance=.56}
if(cam==='chest'){target=W('upperarm_l').lerp(W('upperarm_r'),.5);target.y-=.12;distance=1.55}
if(cam==='tee'){target=W('spine_03');target.y-=.065;distance=.98}
if(cam==='denim'){target=W('thigh_l').lerp(W('calf_l'),.36);distance=.61}
if(cam==='shoulder'){target=W('upperarm_l');target.y-=.03;distance=.87}
if(cam==='sleeve'){target=W('upperarm_l').lerp(W('lowerarm_l'),.54);distance=.71}
if(cam==='jeans'){target=W('thigh_l').lerp(W('thigh_r'),.5);target.y-=.125;distance=1.24}
if(cam==='feet'){target=W('foot_l').lerp(W('ball_l'),.62);target.y-=.012;distance=.86}
if(cam==='knee'){target=W('calf_l');distance=1.14}
// Two adjacent 768 px tiles share a full-length camera and ground plane.
// This lets the queued renderer put complete figures beside portrait pairs.
if(cam==='figure'||cam==='catalogue'){
  target.y=.885
  distance=3.98
  if(cam==='figure')camera.setViewOffset(innerWidth,2*innerHeight,0,+get('tile',0)*innerHeight,innerWidth,innerHeight)
  const shadow=new T.ShadowMaterial({opacity:.19})
  shadow.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',
      'gl_FragColor.a *= smoothstep(.0,.23,gl_FragCoord.x/'+innerWidth+'.0);\n#include <tonemapping_fragment>')
  }
  const floor=new T.Mesh(new T.PlaneGeometry(12,12),shadow)
  floor.rotation.x=-Math.PI/2
  floor.position.y=-.001
  floor.receiveShadow=true
  if(!query.has('mask'))scene.add(floor)
}
const angle=+get('angle',12)*Math.PI/180,pitch=+get('pitch',0)*Math.PI/180
if(cam==='palm'||cam==='nails'){
  target=mark('hand_l','palm_l').lerp(W('middle_01_l'),.62)
  distance=.4
  const normal=V(...body.marks.palmNormal_l).transformDirection(B.hand_l.matrixWorld)
  camera.fov=31;camera.updateProjectionMatrix()
  camera.up.copy(W('hand_l')).sub(W('middle_01_l')).normalize()
  camera.position.copy(target).addScaledVector(normal,cam==='palm'?distance:-distance)
}else camera.position.copy(target).addScaledVector(V(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),-Math.cos(angle)*Math.cos(pitch)),distance)
camera.lookAt(target)
if(query.has('mask')){
  // A solid override bypasses strand shaders and draws their whole guide
  // cards. Use the portrait scalp for a measurable crown instead.
  for(const o of body.meshes)if(/hair|whisker|strand/i.test(o.name))o.visible=false
  scene.background=new T.Color(0xffffff)
  scene.overrideMaterial=new T.MeshBasicMaterial({color:0,side:T.DoubleSide})
  gl.render(scene,camera)
}else if(picture){
  const hour=+get('hour',({day:15,warm:17.5,night:20.5})[get('light','day')])
  picture.light.set({s:{sky:{hour,weather:'clear'}},focus:target})
  picture.resize(innerWidth,innerHeight,1)
  picture.render(scene,camera,0)
  await picture.settled()
  picture.render(scene,camera,0)
}else gl.render(scene,camera)
window.review={body,gl,scene,camera,mark}
function profile(){
  const p=V(),point=V()
  let chin=0,top=innerHeight,sole=0
  for(const mesh of body.meshes){
    if(!mesh.visible||!mesh.isSkinnedMesh)continue
    const face=mesh.name==='Near_Head',hair=/Hair|Scalp/i.test(mesh.name)
    const feet=mesh.name==='Near_Shoes'||mesh.name==='Near_Legs'
    if(!face&&!hair&&!feet)continue
    const pos=mesh.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i)
      if(face&&(p.z<.109||Math.abs(p.x)>.023))continue
      mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).project(camera)
      const y=innerHeight*(1-point.y)/2
      if(face)chin=Math.max(chin,y)
      if(hair)top=Math.min(top,y)
      if(feet)sole=Math.max(sole,y)
    }
  }
  return {who,chin,top,sole,ratio:(chin-top)/(sole-top)}
}
async function programs(){
  const other=await loadHuman(who==='leo'?'nia':'leo')
  const {createSoft}=await import('../../../web/soft.js')
  createSoft(other,{firm:other.who==='leo'})
  const ids=b=>Object.fromEntries(b.meshes.filter(o=>o.visible&&o.isMesh)
    .map(o=>[o.name,gl.properties.get(o.material).currentProgram?.id]))
  gl.render(scene,camera)
  const count=gl.info.programs.length
  scene.add(other.root)
  gl.render(scene,camera)
  const first=ids(body),next=ids(other),all=gl.info.programs.length
  const changes={}
  for(const name of Object.keys(first)){
    if(next[name]==null||first[name]===next[name])continue
    const key=id=>gl.info.programs.find(p=>p.id===id)?.cacheKey.split(',')||[]
    const a=key(first[name]),b=key(next[name])
    changes[name]=a.flatMap((v,i)=>v===b[i]?[]:[[i,v,b[i]]]).slice(0,6)
  }
  other.dispose()
  return {changes,count,all}
}
window.lab={step(){},profile,programs,info:()=>({calls:gl.info.render.calls,error:gl.getContext().getError()})}
document.title='ready'
