// Exercise the joined OBS entry point, stylesheet, scene setup and render path.
// Only the network transport and frame scheduling are replaced in this test.
import {createWorld} from '../web/engine.js'
import {Vector3} from '../web/vendor/three.module.min.js'
const q=new URLSearchParams(location.search),s=window.snapshot=createWorld()
s.show={...s.show,bodies:'real',captions:false}
Object.assign(s.sky,{hour:14,light:14,sync:false,rate:0,weather:q.get('weather')||'clear'})
Object.assign(s,{blocks:s.grid.cells,news:{n:1,all:true},notes:s.notes||{},gear:s.gear||{},shots:s.shots||[],sheets:{wall:s.lines,garden:s.boards.garden.lines}})
for(const [name,p] of Object.entries(s.people))if(!q.has('people')||name==='You')p.away=true
const request=window.fetch
window.fetch=(url,...args)=>request(typeof url==='string'&&url.startsWith('/models/')?new URL('../web'+url,import.meta.url):url,...args)
const html=await (await fetch('../web/live.html')).text()
const doc=new DOMParser().parseFromString(html,'text/html')
for(const link of doc.querySelectorAll('link[rel=stylesheet]')){
  link.href=new URL('../web/'+link.getAttribute('href').split('/').pop(),import.meta.url)
  document.head.append(link)
}
doc.querySelectorAll('script').forEach(x=>x.remove())
document.body.replaceChildren(...doc.body.childNodes)
document.querySelector('#wait').remove()
document.querySelector('#ui').hidden=true
const raf=requestAnimationFrame.bind(window)
window.requestAnimationFrame=f=>f.name==='frame'?0:raf(f)
const start=performance.now()
await import('../web/live.js')
const {scene}=window.egg,{decor,picture}=scene
const camera=q.get('camTest')==='meadow'?[[10.6,4.45,17.1],[0,2.89,0],39,'Valley']:[[0,1.88,5.68],[0,1.13,0],56,'Live']
const [pos,target,fov,kind]=camera
scene.setShot({pos:new Vector3(...pos),target:new Vector3(...target),fov,kind})
let update=0
for(const k of ['animate','view']){
  const f=decor[k]
  decor[k]=(...args)=>{const t=performance.now();f(...args);update+=performance.now()-t}
}
const draw=dt=>scene.render(s,'Live',dt)
const built=performance.now()-start
draw(1/60)
const first=performance.now()-start,programs=()=>picture.gl.info.programs.length
const initial=programs()
await scene.ready
for(let i=0;i<11;i++){await new Promise(raf);draw(1/60)}
const elapsed=performance.now()-start
const present=Object.keys(s.people).filter(name=>!s.people[name].away)
const loaded=()=>present.every(name=>scene.bodyReady(name))
if(present.length){
  const limit=performance.now()+15000
  while(!loaded()&&performance.now()<limit){await new Promise(r=>setTimeout(r,80));draw(1/60)}
  if(!loaded())throw Error('Resident meshes did not finish loading')
}
window.measure=async(n=32)=>{
  update=0
  const run=await picture.speed(draw,n)
  return {size:[picture.gl.domElement.width,picture.gl.domElement.height],quality:run.quality,built,first,elapsed,initial,programs:programs(),
    update:update/n,submission:run.jsSubmitMs,gpu:run.gpuMs,median:run.medianMs,p95:run.p95Ms,calls:run.render.calls,triangles:run.render.triangles,error:picture.gl.getContext().getError()}
}
document.title='ready'

// Estimate unique geometry arrays and uncompressed texture storage. Materials may
// also reference shared environment probes, and the driver owns its own caches.
function storage(place){
  const arrays=new Set(),maps=new Set()
  function buffer(a){if(a?.array)arrays.add(a.array)}
  function texture(t){if(t?.isTexture&&t.image?.width)maps.add(t)}
  for(const [m] of place){
    buffer(m.geometry?.index);buffer(m.instanceMatrix);buffer(m.instanceColor)
    for(const a of Object.values(m.geometry?.attributes||{}))buffer(a)
    for(const material of [m.material].flat()){
      if(!material)continue
      for(const t of Object.values(material))texture(t)
      for(const u of Object.values(material.uniforms||{}))texture(u.value)
    }
  }
  let geometry=0,images=0
  for(const a of arrays)geometry+=a.byteLength
  for(const t of maps){
    const {width,height,data}=t.image
    images+=(data?.byteLength??width*height*4)*(t.generateMipmaps?4/3:1)
  }
  return {geometry,images:Math.ceil(images),textures:maps.size}
}

// Compare the same joined frame with and without place geometry. Retain the
// light rig, post-processing, boards and other teams' devices in both runs.
window.contribution=async(n=18,repeats=1)=>{
  const other=new Set(),world=decor.room.parent
  for(const k of ['piano','computer','fabricator','gallery','guitar','bass','accordion','marimba','drums','synth'])
    decor.parts[k]?.traverse(m=>other.add(m))
  for(const actor of Object.values(scene.people)){
    for(const k of ['root','shadow','tag'])actor[k]?.traverse(m=>other.add(m))
  }
  world.traverse(m=>{if(present.includes(m.userData.name))other.add(m)})
  world.traverse(m=>{if(m.userData.board)m.parent.traverse(obj=>other.add(obj))})
  const place=[]
  world.traverse(m=>{
    if((m.isMesh||m.isPoints||m.isSprite||m.isLine)&&!other.has(m))place.push([m,m.layers.mask,m.castShadow])
  })
  const layer=(show)=>{for(const [m,mask,cast] of place){m.layers.mask=show?mask:0;m.castShadow=show&&cast}}
  const sample=async show=>{
    layer(show)
    for(let i=0;i<4;i++){await new Promise(raf);draw(1/60)}
    update=0
    const r=await picture.speed(draw,n)
    return {quality:r.quality,calls:r.render.calls,triangles:r.render.triangles,gpu:r.gpuMs?.total,median:r.medianMs,
      count:r.queries,update:+(update/n).toFixed(3),submit:r.jsSubmitMs}
  }
  // Wait for the joined instruments, shader cache and six probe faces.
  // The first picture was timed separately, before waiting for any assets.
  for(let i=0;i<32;i++){await new Promise(raf);draw(1/60)}
  const count=programs()
  try{
    // Bracket each hidden pass with visible passes to limit clock drift.
    const runs=[await sample(true)],gpu=[],submit=[]
    for(let i=0;i<repeats;i++){
      const a=runs.at(-1),b=await sample(false),c=await sample(true)
      if(!a.count||!b.count||!c.count)throw Error('GPU timing unavailable')
      runs.push(b,c)
      gpu.push(+((a.gpu+c.gpu)*.5-b.gpu).toFixed(3))
      submit.push(+((a.submit+c.submit)*.5-b.submit).toFixed(3))
    }
    return {built,first,initial,programs:count,people:present.length,storage:storage(place),
      runs,gpu,submit,error:picture.gl.getContext().getError()}
  }finally{layer(true)}
}

// One-pixel yaw at the centre of a 1080p frame. Compare the static crown in
// linear screen coordinates, before JPEG capture, with the clock stopped.
if(q.has('turn')){
  const gl=picture.gl.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
  const width=600,height=400,f=.5*h/Math.tan(23*Math.PI/180)
  const pose=d=>{
    const eye=new Vector3(-14.356,3.25,-32.62)
    scene.setShot({pos:eye,target:eye.clone().add(new Vector3(d/f,0,-1)),fov:46,kind:'Valley'})
    draw(0)
  }
  function read(){
    const a=new Uint8Array(width*height*4)
    gl.readPixels((w-width)/2,(h-height)/2,width,height,gl.RGBA,gl.UNSIGNED_BYTE,a)
    return a
  }
  function compare(a,b,shift){
    let sum=0,worst=0,over=0,raw=0
    for(let j=0;j<height;j++)for(let i=0;i<width-1;i++){
      const k=(j*width+i)*4
      const delta=Math.abs(a[k+shift*4+1]-b[k+1])
      sum+=delta;worst=Math.max(worst,delta);over+=delta>12
      raw+=Math.abs(a[k+1]-b[k+1])
    }
    const n=(width-1)*height
    return {mean:sum/n,raw:raw/n,max:worst,over12Percent:100*over/n}
  }
  s.paused=true
  for(let i=0;i<7;i++)pose(0)
  const a=read()
  pose(0)
  const same=compare(a,read(),0)
  pose(1)
  const shift=compare(a,read(),1)
  window.turnResult={same,shift,size:[w,h],error:gl.getError()}
  window.lab={step:d=>pose(d?1:0)}
}
