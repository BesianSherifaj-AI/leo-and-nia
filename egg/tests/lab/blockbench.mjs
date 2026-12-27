// shot.py . work/blocks.jpg --size 1920x1080 --page tests/lab/blockbench.html --js "window.lab.info()" "size=20000"
import * as T from '../../web/vendor/three.module.min.js'
import {createBlocks} from '../../web/blocks.js'
import {createShapes} from '../../web/shapes3d.js'
const q=new URLSearchParams(location.search),canvas=document.querySelector('canvas')
// liveAA matches picture.js, which performs antialiasing in the post pass.
const renderer=new T.WebGLRenderer({canvas,antialias:!q.has('liveAA'),powerPreference:'high-performance'}),scene=new T.Scene(),camera=new T.PerspectiveCamera(50,innerWidth/innerHeight,.1,130)
renderer.setSize(innerWidth,innerHeight)
scene.background=new T.Color('#a1bfd5')
const sun=new T.DirectionalLight(0xffeed7,2)
sun.position.set(-5,6,3)
scene.add(sun,new T.HemisphereLight(0xddeeff,0xb3a48d,1.4))
camera.position.set(0,q.has('near')?4:6,q.has('near')?14:25);camera.lookAt(0,1,0)
const tools={texture(w,h,fn){
  const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h)
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace
  return t
},keep:x=>x}
if(q.has('surfaces')){
  const surfaces=await import('../../web/materials.js')
  const {useBlockMaterials}=await import('../../web/blockfinish.js')
  useBlockMaterials(surfaces)
  await surfaces.loadMaterials()
}
const view=createBlocks(scene,tools),shapes=createShapes(scene,tools)
const size=q.has('building')?2000:Number(q.get('size')||20000),s={news:{n:1,all:true},blocks:{},forms:[]}
const palette=['oak plank','stone','limestone','red brick','slate','concrete','plaster','copper']
if(q.has('building')){
  // Two 30 by 20 decks, eight perimeter courses and a 32-cell porch.
  for(let x=-15;x<15;x++)for(let z=-10;z<10;z++){
    const edge=x===-15||x===14||z===-10||z===9
    for(let y=0;y<10;y++){
      if(y&&y!==9&&!edge)continue
      const name=y===0?'limestone':y===9?'slate':y===8?'oak plank':
        (y>=3&&y<=6&&x%6>=1&&z===9?'window':'red brick')
      s.blocks[[x,y,z]]=[name,0,0,0]
    }
  }
  for(let x=-4;x<4;x++)for(let z=10;z<14;z++)s.blocks[[x,0,z]]=['slab',0,0,0]
  camera.position.set(8,3.7,14);camera.lookAt(0,2,0)
}else for(let i=0;i<size;i++){
  const x=i%100-50,z=Math.floor(i/100)%50-25,y=Math.floor(i/5000)
  s.blocks[[x,y,z]]=[palette[((x+50)>>2)%palette.length],0,0,0]
}
if(!q.has('building'))for(let i=0;i<2000;i++)s.forms.push({id:'f'+i,shape:'box',mat:i%2?'stone':'wood',color:i%2?'cream':'brown',w:.88,h:.3,d:.45,x:i%50-25,z:Math.floor(i/50)*.6-12,y:2.25,yaw:0,pitch:0,roll:0})
const gl=renderer.getContext(),pixel=new Uint8Array(4),now=()=>performance.now(),ms=n=>Math.round(n*100)/100
function update(){view.animate(s,1/60,1,camera);shapes.animate(s)}
function frame(){update();renderer.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)}
const init=now();shapes.animate(s);const formBuild=ms(now()-init)
const start=now();update();const first=ms(now()-start)
let peak=first,frames=1
while(view.size<size&&frames<300){
  await new Promise(requestAnimationFrame)
  const a=now();update();peak=Math.max(peak,ms(now()-a));frames++
}
// The live renderer draws into a post-processing target. Measure that path
// separately from drawing directly into the browser's presented canvas.
const target=q.has('offscreen')?new T.WebGLRenderTarget(innerWidth,innerHeight):null
if(target)renderer.setRenderTarget(target)
frame();frame()
// Optional comparison for an otherwise identical, empty frame. The clear and
// swap still run, so a stall in this control cannot be due to block draws.
if(q.has('empty'))camera.layers.disableAll()
const timings=[],gpu=[],queries=[]
const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
for(let i=0;i<12;i++){
  await new Promise(requestAnimationFrame)
  if(ext){
    const query=gl.createQuery();queries.push(query)
    gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
  }
  const t=now();update();renderer.render(scene,camera);timings.push(ms(now()-t))
  if(ext)gl.endQuery(ext.TIME_ELAPSED_EXT)
  // Offscreen work may otherwise sit until the next animation callback.
  if(q.has('flush'))gl.flush()
}
for(let i=0;ext&&i<8&&!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE);i++)await new Promise(requestAnimationFrame)
if(ext&&!gl.getParameter(ext.GPU_DISJOINT_EXT))for(const q of queries){
  if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))gpu.push(ms(gl.getQueryParameter(q,gl.QUERY_RESULT)*1e-6))
  gl.deleteQuery(q)
}
timings.sort((a,b)=>a-b);gpu.sort((a,b)=>a-b)
const js=now()
for(let i=0;i<50;i++)update()
const cost=ms((now()-js)/50)
let instances=0,bytes=0
const buffers=new Set()
scene.traverse(o=>{
  if(!o.isInstancedMesh)return
  instances+=o.count
  for(const b of [o.instanceMatrix,o.instanceColor,o.geometry.index,...Object.values(o.geometry.attributes)])if(b&&!buffers.has(b)){bytes+=b.array.byteLength;buffers.add(b)}
})
const median=v=>v.length?ms((v[(v.length-1)>>1]+v[v.length>>1])/2):null
window.lab={info:()=>({formBuild,first,peak,frames,submit:median(timings),gpuMedian:median(gpu),gpu,js:cost,blocks:view.size,forms:s.forms.length,instances,bytes,programs:renderer.info.programs.length,...renderer.info.render,...renderer.info.memory})}
if(target){renderer.setRenderTarget(null);target.dispose()}
frame();document.title='ready'
