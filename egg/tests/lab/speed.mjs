// shot.py . work/speed.jpg "count=1" "count=2" "count=4" "count=12" --page tests/lab/speed.html --size 1920x1080 --js "lab.info()"
// Append &models=/bodies/&modules=human to each view to use the shared loader and assets.
import * as T from '../../web/vendor/three.module.min.js'
import {createWorld,enqueue,tick,housing,snapPose} from '../../web/engine.js'
import {addResident} from '../../web/cast.js'
import {loadHuman} from '../../web/human.js'
import {createMotion} from '../../web/motion.js'
import {createFace} from '../../web/face.js'
import {createSoft} from '../../web/soft.js'

// Count actual GL stores once, including shared buffers, bone textures and morph arrays.
// Exclude render targets established by the empty stage and opaque driver overhead.
function meter(g){
  const tex=new Map(),buf=new Map(),bound=new Map(),unsupported=new Set()
  const formats=new Map()
  for(const [bytes,list] of [[1,'R8 R8UI'],[2,'RG8 R16F RGB565 RGBA4 DEPTH_COMPONENT16'],
    [3,'RGB8 SRGB8'],[4,'RGBA8 SRGB8_ALPHA8 R32F RG16F RGBA8UI DEPTH_COMPONENT24 DEPTH_COMPONENT32F DEPTH24_STENCIL8'],
    [6,'RGB16F'],[8,'RGBA16F RG32F'],[12,'RGB32F'],[16,'RGBA32F']]){
    for(const name of list.split(' '))formats.set(g[name],bytes)
  }
  let textureBytes=0,bufferBytes=0,peakBytes=0,unit=g.TEXTURE0
  const key=t=>unit+':'+(t>=g.TEXTURE_CUBE_MAP_POSITIVE_X&&t<=g.TEXTURE_CUBE_MAP_NEGATIVE_Z?g.TEXTURE_CUBE_MAP:t)
  const hook=(name,fn)=>{
    const orig=g[name].bind(g)
    g[name]=(...a)=>{const r=orig(...a);fn(...a);return r}
  }
  function store(id,part,n){
    if(!id)return
    const levels=tex.get(id)||new Map()
    textureBytes+=n-(levels.get(part)||0)
    levels.set(part,n);tex.set(id,levels)
    peakBytes=Math.max(peakBytes,textureBytes+bufferBytes)
  }
  function size(t,levels,fmt,w,h,d=1){
    const b=formats.get(fmt)
    if(!b){unsupported.add('format '+fmt);return}
    let n=0
    for(let i=0;i<levels;i++){
      n+=w*h*d*b
      w=Math.max(1,w>>1);h=Math.max(1,h>>1)
      if(t===g.TEXTURE_3D)d=Math.max(1,d>>1)
    }
    store(bound.get(key(t)),'all',n*(t===g.TEXTURE_CUBE_MAP?6:1))
  }
  hook('activeTexture',u=>unit=u)
  hook('bindTexture',(t,id)=>bound.set(key(t),id))
  hook('texStorage2D',size);hook('texStorage3D',size)
  // r180 normally uses immutable storage for static textures.
  for(const op of ['texImage2D','texImage3D','compressedTexImage2D','compressedTexImage3D'])
    hook(op,()=>unsupported.add(op))
  hook('deleteTexture',id=>{
    for(const n of tex.get(id)?.values()||[])textureBytes-=n
    tex.delete(id)
  })
  hook('bindBuffer',(t,id)=>bound.set(t,id))
  hook('bufferData',(t,data,usage,offset=0,len=0)=>{
    const id=bound.get(t)
    if(!id)return
    const n=typeof data==='number'?data:len?len*data.BYTES_PER_ELEMENT:data.byteLength-offset*(data.BYTES_PER_ELEMENT||1)
    bufferBytes+=n-(buf.get(id)||0);buf.set(id,n)
    peakBytes=Math.max(peakBytes,textureBytes+bufferBytes)
  })
  hook('deleteBuffer',id=>{bufferBytes-=buf.get(id)||0;buf.delete(id)})
  return (reset=false)=>{
    if(reset)peakBytes=textureBytes+bufferBytes
    return {textureBytes,bufferBytes,peakBytes,unsupported:[...unsupported]}
  }
}

const q=new URLSearchParams(location.search),count=Number(q.get('count')||2),quality=q.get('quality')||'high'
if(![1,2,4,12].includes(count)||!['high','low'].includes(quality))throw Error('Invalid count or quality')
const canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
renderer.setSize(1920,1080,false)
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.info.autoReset=false
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
const device=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(38,16/9,.03,50)
scene.background=new T.Color(0xd9d2c6)
const sun=new T.DirectionalLight(0xffefd9,1.94),rim=new T.DirectionalLight(0xd9f3ff,1.26)
sun.position.set(-4,8,4);rim.position.set(5,4,-6);sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
const width=Math.max(2,count*.45)
Object.assign(sun.shadow.camera,{left:-width,right:width,top:width,bottom:-width,near:.1,far:24})
sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.01
const floor=new T.Mesh(new T.CircleGeometry(12,64),new T.MeshStandardMaterial({color:0xcdbfa8}))
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true
scene.add(sun,rim,floor,new T.HemisphereLight(0xf6fbff,0xf3e9e0,2.01))
camera.position.set(0,count<=2?1.38:.98,-Math.max(1.56,count*.70))
camera.lookAt(0,camera.position.y,0)
renderer.render(scene,camera);gl.finish()
const usage=meter(gl)
// Sanity-check rebind, mip levels, array layers and deletion before loading assets.
const test=gl.createTexture()
gl.bindTexture(gl.TEXTURE_2D,test);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,1024,1024)
gl.bindTexture(gl.TEXTURE_2D,test)
if(usage().textureBytes!==4194304)throw Error('Shared allocation miscount')
gl.deleteTexture(test)
const array=gl.createTexture()
gl.bindTexture(gl.TEXTURE_2D_ARRAY,array);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,2,gl.RGBA32F,4,4,3)
if(usage().textureBytes!==(16+4)*3*16)throw Error('Morph storage miscount')
gl.deleteTexture(array)
if(usage().textureBytes)throw Error('Allocation leaked')
usage(true)
renderer.resetState()
const s=createWorld(),people=[]
s.people.You.z=5
for(let i=0;i<count;i++){
  const type=i%2?'Nia':'Leo',name=i<2?type:'Extra '+String.fromCharCode(65+i)
  if(i>=2)addResident(s,name,{look:s.cast[type].look},housing(s))
  const p=s.people[name],look=s.cast[name].look
  Object.assign(p,{x:(i-(count-1)/2)*.81,y:0,z:0,yaw:0})
  snapPose(s,name)
  const b=await loadHuman(type.toLowerCase(),look,{quality,from:q.get('models')||undefined})
  b.root.scale.setScalar(look.size);scene.add(b.root)
  const detail=count>4||camera.position.distanceTo(new T.Vector3(p.x,1,p.z))>8?'far':'near'
  b.setDetail(detail)
  people.push({name,p,b,detail,m:createMotion(b),f:createFace(b,{name}),soft:createSoft(b,{firm:type==='Leo'})})
}
if(count===1)s.people.Nia.away=true
const dt=1/60
function frame(i){
  // Loop real pose actions so each measurement includes moving skeletons.
  if(i%45===0)for(const {name} of people)enqueue(s,name,[{op:'pose',joint:'rightElbow',amount:i%90?15:98}])
  tick(s,dt)
  for(const {name,p,m,f,soft} of people){
    const info={t:s.time,dt,alive:true,s,name,mouth:null}
    m.update(p,info);f.update(p,info);soft.update(dt,p,info)
  }
  renderer.info.reset();renderer.render(scene,camera)
}
let index=0
for(;index<60;index++)frame(index)
const samples=[],pixel=new Uint8Array(4)
const drain=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
drain()
for(let batch=0;batch<3;batch++){
  const start=performance.now()
  for(let i=0;i<120;i++)frame(index++)
  drain();samples.push((performance.now()-start)/120)
}
const frameMs=[...samples].sort((a,b)=>a-b)[1],r=renderer.info.render
const assets=people.map(({b,detail})=>{
  let triangles=0,morphs=0
  b.root.traverseVisible(o=>{
    if(!o.isMesh)return
    triangles+=(o.geometry.index||o.geometry.attributes.position).count/3
    morphs=Math.max(morphs,o.morphTargetInfluences?.length||0)
  })
  return {detail,triangles,morphs}
})
const reasons=[],memory=usage(),error=gl.getError()
if(error||gl.isContextLost())reasons.push('GL '+error)
if(memory.unsupported.length)reasons.push('incomplete memory coverage')
if(/swiftshader|llvmpipe|software|basic render/i.test(device))reasons.push('software renderer')
if(assets.some(a=>!a.triangles||a.triangles>(a.detail==='far'?9000:45000)))reasons.push('triangle budget')
if(assets.some(a=>a.detail==='far'?a.morphs:a.morphs<67))reasons.push('detail mismatch')
if(count===2&&frameMs>1000/60)reasons.push('below 60 fps')
if(count===2&&memory.peakBytes>=300e6)reasons.push('300 MB limit')
const result={count,quality,device,size:[canvas.width,canvas.height],msPerFrame:frameMs,fps:1000/frameMs,
  batchesMsPerFrame:samples,framesPerBatch:120,triangles:r.triangles,calls:r.calls,assets,...memory,
  aimBytes:count===2?(quality==='high'?150e6:40e6):null,reasons}
// Optional --js "lab.paced()" also measures the browser's presentation cadence.
async function paced(){
  const gaps=[]
  let previous
  for(let i=0;i<=90;i++){
    const now=await new Promise(requestAnimationFrame)
    if(i)gaps.push(now-previous)
    previous=now;frame(index++)
  }
  gaps.sort((a,b)=>a-b)
  return {...result,rafMedianMs:gaps[45],rafP95Ms:gaps[85],rafFps:90000/gaps.reduce((a,b)=>a+b)}
}
window.lab={info:()=>result,paced}
document.title='ready'
