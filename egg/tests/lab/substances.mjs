// A fixed camera, sky and key light make changes to the finish easy to see.
import * as T from '../../web/vendor/three.module.min.js'
import {workshop} from '../../web/joinery-parts.js'
import * as M from '../../web/materials.js'
const params=new URLSearchParams(location.search), evening=params.get('hour')==='20.5',rain=params.has('rain')
const gl=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true})
gl.setSize(innerWidth,innerHeight)
gl.toneMapping=T.ACESFilmicToneMapping
gl.shadowMap.enabled=true
gl.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(24,innerWidth/innerHeight,.015,15)
camera.position.set(.018,1.04,1.69)
camera.lookAt(0,.068,0)
scene.background=new T.Color(evening?0x48372e:0x8d9189)
const sky=evening?'sunset':'forest'
const data=await (await fetch('../../web/textures/sky/'+sky+'.rgb9')).arrayBuffer()
const env=new T.DataTexture(new Uint32Array(data),384,512,T.RGBFormat,T.UnsignedInt5999Type)
env.mapping=T.CubeUVReflectionMapping
env.internalFormat='RGB9_E5'
env.minFilter=env.magFilter=T.LinearFilter
env.needsUpdate=true
scene.environment=env
scene.environmentIntensity=evening?.57:rain?.49:.46
scene.add(new T.HemisphereLight(rain?0xaad5ff:0xfff7e6,0xd89562,evening?.28:.43))
const key=new T.DirectionalLight(evening?0xffb164:rain?0xd8e8ff:0xffebcc,evening?3.5:rain?3.1:6.3)
key.position.set(-1.24,evening?.45:1.16,-1.4)
key.castShadow=true
Object.assign(key.shadow.camera,{left:-.98,right:.98,bottom:-.79,top:.79,near:.05,far:4})
key.shadow.mapSize.set(2048,2048)
key.shadow.bias=-.00014
key.shadow.normalBias=.00065
scene.add(key)
await M.setMaterialQuality(params.get('q')||'high',gl)
M.setSurfaceWeather?.(rain?1:0)
const add=(g,m,x,y,z)=>{
  const obj=new T.Mesh(g,m)
  obj.position.set(x,y,z)
  obj.receiveShadow=true
  obj.castShadow=!m.transparent&&z>-.44
  scene.add(obj)
  return obj
}
const box=(w,h,d,m,x,y,z)=>add(new T.BoxGeometry(w,h,d),m,x,y,z)
gl.toneMappingExposure=evening?.87:.68
const wood=M.material('walnut',{scale:.66,color:0x573825})
const shop=workshop(scene,v=>v)

function contact(x,y,z,r){
  const c=document.createElement('canvas')
  c.width=c.height=96
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48)
  g.addColorStop(0,'rgba(20,9,0,.95)');g.addColorStop(.24,'rgba(20,9,0,.52)');g.addColorStop(1,'rgba(20,9,0,0)')
  ctx.fillStyle=g;ctx.fillRect(0,0,96,96)
  const m=new T.MeshBasicMaterial({transparent:true,map:new T.CanvasTexture(c),depthWrite:false})
  add(new T.PlaneGeometry(r,r),m,x,y,z).rotation.x=-Math.PI/2
}
box(2,.08,2,wood,0,-.04,0)
const sphere=new T.SphereGeometry(.096,80,48)
const list=(params.get('ids')||'brass,jade,glass,porcelain,oak,velvet,terracotta,granite').split(',')
list.forEach((name,i)=>{
  const mat=M.material(name,{wear:.18,...(name==='velvet'?{color:0x173261}:{})})
  const x=(i%4-1.5)*.262,z=i<4?-.247:.232
  shop.box(mat,x,.0175,z,.226,.035,.223,.008)
  contact(x,.0352,z,.185)
  contact(x,.0002,z,.38)
  add(sphere,mat,x,.131,z)
})
shop.finish()
const kicker=new T.DirectionalLight(evening?0xffa557:0xf4f6ff,evening?2.1:1.15)
kicker.position.set(1.7,.67,-1.25);scene.add(kicker)
if(!evening){
const brass=M.material('brass')
add(new T.CylinderGeometry(.104,.11,.022,64),brass,.49,.011,-.51)
add(new T.CylinderGeometry(.008,.008,.56,32),brass,.49,.29,-.51)
box(3,1.8,.05,M.material('plaster',{color:0x847565}),0,.48,-1.11)
for(let i=0;i<4;i++)box(.036,1.5,.04,wood,-.94+i*.49,.52,-.95)
box(2,.047,.08,wood,0,.153,-.97)
const jar=M.material('porcelain',{color:0x887d6c})
add(new T.CylinderGeometry(.096,.072,.19,48),jar,-.47,.095,-.57)
add(new T.CylinderGeometry(.089,.089,.008,48),M.material('soil'),-.47,.19,-.57)
for(let i=0;i<19;i++){
  const a=i*2.4,r=.06+.08*Math.abs(Math.sin(i*5))
  const leaf=add(new T.SphereGeometry(.048,18,9),M.material('leaves',{color:i%2?0x48542c:0x617c38}),-.47+r*Math.cos(a),.25+.08*Math.sin(i*.8),-.57+r*Math.sin(a))
  leaf.scale.set(1,.23,2.15);leaf.rotation.set(.5,a,.28)
}
add(new T.CylinderGeometry(.21,.215,.042,64),wood,.16,.23,-.86)
for(const x of [.01,.31])box(.045,.22,.045,wood,x,.11,-.83)
}else{
  // Long, low light on an outdoor deck.
  key.position.set(.38,.45,-1.7)
  scene.background=new T.Color(0x293649)
  const sunset=new T.PointLight(0xff641b,2.2,4)
  sunset.position.set(.25,.34,-.91);scene.add(sunset)
  for(let i=0;i<14;i++){
    const b=add(new T.BoxGeometry(.164,.075,1.6),wood,(i-6.5)*.17,-.045,-1.79)
    b.rotation.y=.03
  }
}
if(params.has('batch')){
  const {createBlocks}=await import('../../web/blocks.js')
  const {catalogueIds,materialCommand}=await import('../../web/substances.js')
  const {useBlockMaterials}=await import('../../web/blockfinish.js')
  useBlockMaterials(M)
  scene.clear();scene.add(key,new T.HemisphereLight(0xffffff,0xbbaaaa,.65))
  const group=new T.Group();scene.add(group)
  const view=createBlocks(group,{texture:()=>new T.Texture(),keep:v=>v})
  const blocks=Object.fromEntries(Array.from({length:40},(_,i)=>[(i%8)+','+Math.floor(i/8)+',0',['~'+catalogueIds[i],0]]))
  const state={news:{all:true,n:1},blocks,sky:{}}
  if(params.has('legacy')){
    const {kinds,palette}=await import('../../web/grid.js')
    const {sampleBucket}=await import('../../web/material-mesh.js')
    const old=palette.filter(id=>sampleBucket(kinds[id],true,0)).slice(0,40)
    if(old.length!==40)throw Error('Expected 40 old cubes')
    for(const [i,id] of old.entries())blocks[(i%8)+','+Math.floor(i/8)+',0'][0]=id
  }
  if(params.has('custom')){
    for(let i=0;i<40;i++){
      const r=materialCommand(state,'Leo',{action:'save',base:catalogueIds[i],name:'Chip '+i,
        drawing:['..#.','.#.#','#...','.#.#'],grain:i*9,scale:.32})
      if(!r.ok)throw Error(r.text)
      blocks[(i%8)+','+Math.floor(i/8)+',0'][0]='~'+r.id
    }
  }
  for(let i=0;i<8;i++)view.animate(state,0,0,camera)
  camera.position.set(2,1.25,7.3);camera.lookAt(2,1.25,0)
  gl.shadowMap.enabled=false
  window.blockCount=view.size
}
await M.loadMaterials()
gl.render(scene,camera)
if(params.has('panel')){
  const {materialPanel}=await import('../../web/materialpanel.js')
  const s={people:{Leo:{},Nia:{},You:{}}}
  const {materialCommand}=await import('../../web/substances.js')
  const ui=materialPanel({scene:{picture:{gl,light:{scene}}},room:{s,send:(k,cmd)=>{window.answer=materialCommand(s,'You',cmd)}}},'jade')
  ui.querySelector('[name=name]').value='Fern glaze'
  ui.querySelector('[name=pattern]').value='rings'
  ui.querySelector('[name=pattern]').dispatchEvent(new Event('input',{bubbles:true}))
  await new Promise(requestAnimationFrame)
  if(params.has('draw')){
    ui.querySelector('details').open=true
    const grid=ui.querySelector('[data-tile]'),bounds=grid.getBoundingClientRect()
    for(let i=1;i<15;i++){
      const pos={clientX:bounds.left+bounds.width*(i+.5)/16,clientY:bounds.top+bounds.height*(i+.5)/16,pointerId:1}
      grid.dispatchEvent(new MouseEvent('pointerdown',pos))
    }
  }
  ui.querySelector('[data-save]').click()
  window.savedRows=s.materials?.fernglaze?.drawing?.length
  await new Promise(requestAnimationFrame)
}
window.lab={info:()=>({rows:window.savedRows,saved:window.answer,blocks:window.blockCount,calls:gl.info.render.calls,error:gl.getContext().getError(),shaders:gl.info.programs.filter(p=>p.diagnostics?.runnable===false).length}),step:()=>gl.render(scene,camera)}
document.title='ready'
