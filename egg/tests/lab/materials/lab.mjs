// ?quality=cinema&show=oak,marble,linen,glass&wear=.4&seed=8&scale=.8
import * as T from '../../../web/vendor/three.module.min.js'
import {material,names,loadMaterials,setMaterialQuality} from '../../../web/materials.js'
const q=new URLSearchParams(location.search)
const selected=q.get('show')?.split(',') || names
const across=Math.ceil(Math.sqrt(selected.length*innerWidth/innerHeight))
const rows=Math.ceil(selected.length/across)
const unit=Math.min(innerWidth/across,innerHeight/(rows*1.12))
const W=innerWidth/unit, H=innerHeight/unit
const camera=new T.OrthographicCamera(-W/2,W/2,H/2,-H/2,.1,40)
camera.position.z=12
const scene=new T.Scene(), renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true})
renderer.setSize(innerWidth,innerHeight)
renderer.setClearColor(0x222728)
const errors=[]
renderer.debug.onShaderError=(gl,program,vs,fs)=>errors.push([gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs),gl.getProgramInfoLog(program)].join(' ').slice(0,1200))

// A broad white skylight, a dark wall and two strip lights for specular response.
const room=new T.Scene()
room.background=new T.Color(.25,.28,.31)
for (const [x,y,z,w,h,level] of [[-3,3,-4,4,4,3],[4,0,-5,2,10,2.3],[0,-4,0,20,8,.09],[1,1,4,5,1,2.1]]) {
  const panel=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(level,level*.98,level*.95),side:T.DoubleSide}))
  panel.position.set(x,y,z)
  panel.lookAt(0,0,0)
  room.add(panel)
}
const gen=new T.PMREMGenerator(renderer)
scene.environment=gen.fromScene(room,.015,.1,30,{size:64}).texture
scene.environmentIntensity=.84
gen.dispose()
const sun=new T.DirectionalLight(0xfff2de,1.93)
sun.position.set(-4,5,4)
scene.add(sun,new T.HemisphereLight(0xe0edff,0xf3dfbc,.82))

const box=new T.BoxGeometry(.89,.83,.18,24,24,6)
const {position,normal}=box.attributes
const p=new T.Vector3(), d=new T.Vector3()
for (let i=0;i<position.count;i++) {
  p.fromBufferAttribute(position,i)
  d.copy(p)
  p.clamp(new T.Vector3(-.396,-.366,-.041),new T.Vector3(.396,.366,.041))
  d.sub(p).normalize()
  p.addScaledVector(d,.049)
  position.setXYZ(i,...p)
  normal.setXYZ(i,...d)
}
const ball=new T.SphereGeometry(.402,48,32)
const info={errors}, start=performance.now()
try {
  const init=renderer.initTexture.bind(renderer)
  info.longestUploadMs=0
  renderer.initTexture=t=>{
    const now=performance.now()
    init(t)
    info.longestUploadMs=Math.max(info.longestUploadMs,performance.now()-now)
  }
  await setMaterialQuality(q.get('quality')||'high',renderer)
  const registered=new Set()
  for (const [i,name] of selected.entries()) {
    const x=i%across-(across-1)/2, y=((rows-1)/2-Math.floor(i/across))*1.12+.065
    const mat=material(name,{scale:+q.get('scale')||undefined,seed:q.get('seed')||0,wear:+(q.get('wear')??.36)})
    const geo=q.has('sphere') ? ball : box
    const sample=q.has('instance') ? new T.InstancedMesh(geo,mat,1) : new T.Mesh(geo,mat)
    sample.position.set(x,y,0)
    sample.rotation.set(.135,-.205,0)
    scene.add(sample)
    const label=document.createElement('a')
    label.textContent=name
    const link=new URL(location.href)
    if (selected.length===1) link.searchParams.delete('show')
    else link.searchParams.set('show',name)
    label.href=link
    Object.assign(label.style,{left:(innerWidth/2+x*unit)+'px',top:(innerHeight/2+(.466-y)*unit)+'px'})
    document.body.append(label)
    registered.add(mat.userData.surface)
  }
  info.count=registered.size
  draw() // Compile the inexpensive fallback before any maps finish.
  info.coldError=info.glError
  let bank=await loadMaterials()
  if (q.has('switch')) {
    draw()
    info.before=bank.base.image.width
    bank=await setMaterialQuality(q.get('switch'))
  }
  const {width,depth}=bank.base.image
  Object.assign(info,{width,depth,detail:bank.detail?.base.image.width,loadMs:Math.round(performance.now()-start)})
} catch (e) { errors.push(String(e)) }

function draw() {
  renderer.render(scene,camera)
  info.glError=renderer.getContext().getError()
  info.calls=renderer.info.render.calls
  info.textures=renderer.info.memory.textures
}
const uploadStart=performance.now()
draw()
info.uploadMs=performance.now()-uploadStart
if (errors.length) document.body.append(document.createElement('pre')).textContent=errors.join('\n')
window.lab={step:draw,info:()=>info}
document.title='ready'
