// A locked camera is useful for comparing successive builds and expression extremes.
import * as T from '../../../../web/vendor/three.module.min.js'
import {loadHuman} from '../../../../web/human.js'
import {createFace} from '../../../../web/face.js'
const q=new URLSearchParams(location.search)
function weights(key){
  // The shot service can wrap an already URL-encoded JSON value.
  const value=q.get(key)||'{}'
  return JSON.parse(value.includes('%')?decodeURIComponent(value.replaceAll('+',' ')):value)
}
const who=q.get('who')||'nia',quality=q.get('quality')||'high',canvas=document.querySelector('canvas')
const scene=new T.Scene()
let camera=new T.PerspectiveCamera(12,innerWidth/innerHeight,.03,25)
const body=await loadHuman(who,{face:weights('face')},{quality})
if(!body.head)throw Error('missing head')
scene.add(body.root)
body.model.rotation.y=0
body.setDetail(q.get('detail')||'near')
const face=createFace(body,{name:who}),v=weights('v')
const light=q.get('light')||'day',hour=({warm:17.5,night:23})[light]??10
const info={t:0,dt:0,alive:false,s:{sky:{hour}},name:who}
face.update({face:{v,blink:false},joints:{}},info)
for(const [k,w] of Object.entries(v))body.shape(k,w)
body.head.update(info)
const focus=new T.Vector3(0,1.58,.104)
const yaw=Number(q.get('yaw')||0)*Math.PI/180,distance=Number(q.get('distance')||1.36)
camera.position.set(Math.sin(yaw)*distance,Number(q.get('height')||1.6),Math.cos(yaw)*distance+.104)
camera.lookAt(focus)
if(q.has('basis')){
  const [a,b,c,d,e,f,tx,ty,cx,cy,w]=q.get('basis').split(',').map(Number)
  const right=new T.Vector3(a,b,c),up=new T.Vector3(-d,-e,-f)
  const scale=right.length()*1000,half=w/(2*scale)
  right.normalize();up.normalize()
  const forward=new T.Vector3().crossVectors(right,up)
  camera=new T.OrthographicCamera(-half,half,half,-half,.02,10)
  focus.set(0,1.6,0).addScaledVector(right,(cx-tx)/scale).addScaledVector(up,(ty-cy)/scale)
  camera.position.copy(focus).addScaledVector(forward,2)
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
const step=()=>picture.render(scene,camera,0)
function verify(){
  const h=body.head,visible=()=>h.meshes.filter(m=>m.visible)
  const value=key=>h.faces[0].morphTargetInfluences[h.faces[0].morphTargetDictionary[key]]
  const check=condition=>{if(!condition)throw Error('Head lifecycle regression')}
  body.setHead(false)
  check(visible().every(m=>m.material.name==='Neck'))
  body.setHead(true)
  body.setDetail('far')
  check(visible().length===3&&visible().every(m=>!m.morphTargetDictionary))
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
  body.setDetail(q.get('detail')||'near');body.head.update(info)
  return {visible:visible().length,channels:h.shapes.length,verified:true}
}
window.lab={body,scene,camera,picture,step,verify,info:()=>body.head.meshes.filter(m=>m.visible).map(m=>m.name)}
step()
document.title='ready'
