// A locked camera is useful for comparing successive builds and expression extremes.
import * as T from '../../../../web/vendor/three.module.min.js'
import {loadHuman} from '../../../../web/human.js'
import {createFace} from '../../../../web/face.js'
import {createFaceMuscles} from '../../../../web/facemuscle.js'
import {residentLook} from '../../../../web/bodies.js'
const q=new URLSearchParams(location.search)
function weights(key){
  // The shot service can wrap an already URL-encoded JSON value.
  const value=q.get(key)||'{}'
  return JSON.parse(value.includes('%')?decodeURIComponent(value.replaceAll('+',' ')):value)
}
const who=q.get('who')||'nia',quality=q.get('quality')||'high',canvas=document.querySelector('canvas')
const scene=new T.Scene()
let camera=new T.PerspectiveCamera(Number(q.get('fov')||12),innerWidth/innerHeight,.03,25)
const look={...(q.has('face')?{face:weights('face')}:{}),...weights('look')}
const body=await loadHuman(who,q.has('name')?residentLook(q.get('name'),look):look,{quality})
if(!body.head)throw Error('missing head')
scene.add(body.root)
const aiming=q.has('target')
if(!aiming)body.model.rotation.y=0
// The lab turns the sitter toward +Z. Place the diffuse window on the
// side of the key in the source portrait, keeping exposure and fill fixed.
for(const mesh of body.meshes){
  mesh.material?.userData.windowAxis?.set(who==='leo'?-.86:.86,.53,.66).normalize()
}
body.setDetail(q.get('detail')||'near')
if(q.get('beard')==='0')for(const o of body.head.meshes)if(o.name==='Near_Whiskers')o.visible=false
const face=createFace(body,{name:q.get('name')||who}),v=weights('v')
let target
const light=q.get('light')||'day',hour=({warm:17.5,night:23})[light]??10
const info={t:0,dt:0,alive:false,s:{sky:{hour}},name:who}
function pose(pulls,speech){
  const eye=target?body.bones.eye_l.getWorldPosition(new T.Vector3()):null
  const person={face:{pulls,blink:false,gaze:target},joints:{},asleep:q.has('asleep')}
  if(eye)Object.assign(person,{x:0,y:eye.y-1.6,z:eye.z})
  face.update(person,speech?{...info,mouth:{shapes:speech}}:info)
}
function settle(raw){
  // Sample the real motor units at the same instant on every comparison.
  const units=createFaceMuscles(who)
  for(let frame=0;frame<27;frame++)units.update(1/60,raw)
  pose(units.shapes)
}
if(q.has('muscles'))settle(v)
else{
  face.update({face:{v,blink:false},joints:{}},info)
  for(const [k,w] of Object.entries(v))body.shape(k,w)
}
body.head.update(info)
if(q.has('surface')){
  // Separate colour errors from specular highlights or shadow-map edges.
  const colour=q.get('surface')==='colour'
  for(const o of body.head.meshes)if(['Head','Neck','Scalp'].includes(o.material.name)){
    o.material=colour?new T.MeshBasicMaterial({map:o.material.map}):new T.MeshStandardMaterial({color:0xb6a495,roughness:.86})
  }
}
body.root.updateMatrixWorld(true)
const socket=body.bones.eye_l.getWorldPosition(new T.Vector3())
const focus=new T.Vector3(0,Number(q.get('focus')||socket.y-.026),socket.z)
const yaw=Number(q.get('yaw')||0)*Math.PI/180,distance=Number(q.get('distance')||1.36)
camera.position.set(Math.sin(yaw)*distance,Number(q.get('height')||socket.y),Math.cos(yaw)*distance+socket.z)
if(aiming){
  // Use the unmodified Live skeleton orientation and the actual lens position.
  camera.position.set(-Math.sin(yaw)*distance,camera.position.y,socket.z-Math.cos(yaw)*distance)
  target=q.get('target')==='camera'?camera.position:new T.Vector3(...q.get('target').split(',').map(Number))
  settle(v)
}
camera.lookAt(focus)
if(q.has('basis')){
  const [a,b,c,d,e,f,tx,ty,cx,cy,w]=q.get('basis').split(',').map(Number)
  const right=new T.Vector3(a,b,c),up=new T.Vector3(-d,-e,-f)
  const scale=right.length()*1000
  // Bundle cameras are in bind space. Follow the joined skull transform
  // so the crop stays identical after the body changes stature.
  body.root.updateMatrixWorld(true)
  const rig=body.head.meshes[0].skeleton
  const joint=rig.bones.indexOf(body.bones.head)
  const skull=body.bones.head.matrixWorld.clone().multiply(rig.boneInverses[joint])
  const half=w*skull.getMaxScaleOnAxis()/(2*scale)
  right.normalize();up.normalize()
  const forward=new T.Vector3().crossVectors(right,up)
  camera=new T.OrthographicCamera(-half,half,half,-half,.02,10)
  focus.set(0,1.6,0).addScaledVector(right,(cx-tx)/scale).addScaledVector(up,(ty-cy)/scale)
  focus.applyMatrix4(skull)
  up.transformDirection(skull)
  camera.position.copy(focus).addScaledVector(forward.transformDirection(skull),2)
  camera.up.copy(up);camera.lookAt(focus)
}
scene.background=new T.Color(({night:0x141a28,warm:0xbd9e7e})[light]??0xb1a695)
let picture
const rig=q.has('studio')?null:await import('../../../../web/picture.js').catch(()=>null)
if(!rig){
  const gl=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
  gl.setSize(innerWidth,innerHeight)
  const key=new T.DirectionalLight(0xfff5ed,2.03)
  key.position.set(-3,4,4)
  const rim=new T.DirectionalLight(0xffe7d4,1.12)
  rim.position.set(3,2,-4)
  scene.add(new T.HemisphereLight(0xf7faff,0xffeee5,1.75),key,rim)
  picture=gl
}else{
  const {createPicture}=rig
  picture=createPicture({canvas,quality,auto:false,preserve:true})
  picture.light.attach(scene)
  picture.light.set({s:{sky:{hour,weather:'clear'}},focus})
  await picture.ready
  picture.resize(innerWidth,innerHeight,1)
}
const take=q.has('take')?weights('take'):null
let index=0
function step(dt){
  if(take){
    if(dt)index=Math.min(index+1,take.length-1)
    for(const k of body.shapes)body.shape(k,0)
    if(q.has('speech'))pose({},take[index])
    else if(q.has('muscles'))settle(take[index])
    else for(const [k,w] of Object.entries(take[index])){
      if(!body.shapes.includes(k))throw Error('Missing control '+k)
      body.shape(k,w)
    }
    body.head.update(info)
    picture.light?.cut()
  }
  picture.render(scene,camera,0)
}
function verify(){
  const h=body.head,visible=()=>h.meshes.filter(m=>m.visible)
  const value=key=>h.faces[0].morphTargetInfluences[h.faces[0].morphTargetDictionary[key]]
  const check=condition=>{if(!condition)throw Error('Head lifecycle regression')}
  body.setHead(false)
  check(visible().every(m=>m.material.name==='Neck'))
  body.setHead(true)
  body.setDetail('mid')
  check(visible().some(m=>m.name==='Far_Eye')&&visible().some(m=>m.name==='Near_Head'))
  body.setDetail('far')
  const far=visible().find(m=>m.name==='Far_Head')
  check(far&&visible().some(m=>m.name==='Far_Eye')&&visible().every(m=>m.material.name!=='Lash'))
  for(const k of ['eyeBlinkLeft','viseme_aa','mouthSmileRight']){
    body.shape(k,.73)
    const i=far.morphTargetDictionary[k]
    check(far.morphTargetInfluences[i]===.73&&far.geometry.morphAttributes.position[i].array.some(x=>x!==0))
    body.shape(k,0)
  }
  body.setDetail('near')
  body.shape('jawOpen',.8);body.shape('mouthClose',1);check(!value('jawOpen'))
  body.shape('mouthClose',0);check(value('jawOpen')===.8)
  body.shape('eyeWideLeft',1);body.shape('eyeBlinkLeft',1);check(!value('eyeWideLeft'))
  body.shape('eyeBlinkLeft',0);check(value('eyeWideLeft')===1)
  for(const k of h.shapes){
    body.shape(k,1)
    check(h.faces.every(m=>m.morphTargetInfluences.every(Number.isFinite)))
    body.shape(k,0)
  }
  for(const [k,w] of Object.entries(v))body.shape(k,w)
  const original={...body.look}
  const neck=h.meshes.find(m=>m.material.name==='Neck')
  const arms=body.meshes.find(m=>m.name==='Near_Arms')
  check(neck&&arms&&!body.meshes.some(m=>/CollarSkin/.test(m.name)))
  const skin=[neck.material,h.faces[0].material]
  for(const [outfit,colour] of [['sporty','#5c3626'],['evening','#f6cdbc']]){
    body.setLook({skin:colour,outfit,face:{tone:0}})
    const neutral=[...skin,arms.material].map(m=>m.color.clone())
    check(neutral[0].equals(neutral[1]))
    check(!Object.keys(neck.morphTargetDictionary).some(k=>k.startsWith('outfit_')))
    // A second UI update must not compound the previous exposure.
    for(let i=0;i<2;i++){
      body.setLook({face:{tone:.5}})
      for(const [j,m] of [...skin,arms.material].entries())
        check(m.color.equals(neutral[j].clone().multiplyScalar(1.165)))
    }
  }
  body.setLook(original)
  body.setDetail(q.get('detail')||'near');body.head.update(info)
  return {visible:visible().length,channels:h.shapes.length,verified:true}
}
function beardStats(){
  const mesh=body.head.meshes.find(m=>m.geometry.isInstancedBufferGeometry)
  return {hairs:mesh?.visible?mesh.geometry.instanceCount:0,roots:mesh?.geometry.attributes.position.count}
}
function fixation(){
  const rig=body.head.meshes.find(m=>m.material.name==='Eye').skeleton
  return ['eye_l','eye_r'].map(key=>{
    const eye=body.bones[key],at=eye.getWorldPosition(new T.Vector3())
    const bind=rig.boneInverses[rig.bones.indexOf(eye)]
    const axis=new T.Vector3(0,0,1).transformDirection(new T.Matrix4().multiplyMatrices(eye.matrixWorld,bind))
    const to=target.clone().sub(at)
    return {key,depth:axis.dot(to),missMM:1000*axis.cross(to).length()}
  })
}
window.lab={body,scene,camera,picture,step,verify,beardStats,fixation,info:()=>body.head.meshes.filter(m=>m.visible).map(m=>m.name)}
step()
// The first frame may contain only the materials that have finished compiling.
if(picture.settled){await picture.settled();step()}
document.title='ready'
