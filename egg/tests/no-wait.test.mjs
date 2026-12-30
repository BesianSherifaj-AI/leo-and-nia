import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {pictureEncoder} from '../web/picture-encoder.js'
import {readTarget} from '../web/eye-read.js'
import {captureField} from '../web/sight.js'
import {lookBack} from '../web/sketchbook.js'
import {modelPicture} from '../web/deepthink.js'
import {screenImage} from '../web/phonescreen.js'
import {reviewImage} from '../web/moves.js'
import {siteKit} from '../web/blockcommands.js'
import {Group,PerspectiveCamera} from '../web/vendor/three.module.min.js'
import {createWorld,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {mind} from './life-rig.js'
import {buildModel} from '../web/modellerKernel.js'
import {modelObject} from '../web/modellerView.js'
import {modelSolid} from '../web/modellerSolid.js'

function fakeCanvas(){
  const options=[],ctx=new Proxy({measureText:()=>({width:10}),createLinearGradient:()=>({addColorStop(){}}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>o[k]||(()=>{})})
  return {width:0,height:0,options,getContext(type,opt){options.push(opt);return ctx},toDataURL:()=>'data:fallback'}
}
test('every canvas picture keeps its canvas in main memory',async()=>{
  const oldDoc=globalThis.document,oldPath=globalThis.Path2D
  globalThis.Path2D=class{}
  globalThis.document={createElement:fakeCanvas}
  try{
    for(const options of [{},{grid:true}]){const c=fakeCanvas();lookBack(c,[],'',options);assert.equal(c.options[0]?.willReadFrequently,true)}
    const modelCanvas=fakeCanvas();modelPicture(modelCanvas,{cells:[[0,0,0,'#fff']]});assert.equal(modelCanvas.options[0]?.willReadFrequently,true)
    const phoneCanvas=fakeCanvas();globalThis.document={createElement:()=>phoneCanvas};screenImage({on:true,app:'Home',battery:100,rows:[]});assert.equal(phoneCanvas.options[0]?.willReadFrequently,true)
    const movesCanvas=fakeCanvas();globalThis.document={createElement:()=>movesCanvas};reviewImage({minds:{},moveTrials:{Leo:{frames:[{t:'0',yaw:0,x:0,y:0,z:0,feet:{left:{x:0,y:0,z:0},right:{x:0,y:0,z:0}},hand:{},left:{},knees:{},elbows:{}}],draft:{keys:[]},report:{}}}},'Leo');assert.equal(movesCanvas.options[0]?.willReadFrequently,true)
    const blockCanvas=fakeCanvas();globalThis.document={createElement:()=>blockCanvas};siteKit({grid:{types:{},cells:{'0,0,0':['stone',0,false]}},people:{Leo:{bag:{}}}},'Leo',{x:0,z:0,w:1,d:1},true);assert.equal(blockCanvas.options[0]?.willReadFrequently,true)
  }finally{if(oldDoc===undefined)delete globalThis.document;else globalThis.document=oldDoc;if(oldPath===undefined)delete globalThis.Path2D;else globalThis.Path2D=oldPath}
})

async function browser(run){
  const names=['Worker','OffscreenCanvas','createImageBitmap'],old=names.map(k=>globalThis[k]);let closed=0
  globalThis.Worker=globalThis.OffscreenCanvas=class{};globalThis.createImageBitmap=async c=>({of:c,close(){closed++}})
  try{await run(()=>closed)}finally{names.forEach((k,i)=>{if(old[i]===undefined)delete globalThis[k];else globalThis[k]=old[i]})}
}
const later=()=>new Promise(r=>setImmediate(r))
const page=name=>({reads:0,toDataURL(type,q){this.reads++;return name+type+q}})

test('a worker packs the pictures, the page never reads the canvas',()=>browser(async()=>{
  const got=[],w={postMessage(m,list){assert.equal(list[0],m.bitmap);got.push(m)},terminate(){}},enc=pictureEncoder(()=>w),a=page('a'),b=page('b')
  const both=[enc.encode(a,.9),enc.encode(b,.8)];await later()
  for(const m of got.reverse())w.onmessage({data:{id:m.id,image:m.bitmap.of===a?'A':'B'}})
  assert.deepEqual(await Promise.all(both),['A','B']);assert.equal(a.reads+b.reads,0)
}))

test('no picture is lost when the worker cannot start, breaks or fails',()=>browser(async closed=>{
  let made=0;const none=pictureEncoder(()=>{made++;throw Error('no worker')})
  assert.deepEqual([await none.encode(page('a'),.9),await none.encode(page('b'),.9)],['aimage/jpeg0.9','bimage/jpeg0.9'])
  assert.equal(made,1);assert.equal(closed(),1)
  let w;const breaks=pictureEncoder(()=>w={postMessage(){},terminate(){}}),two=[breaks.encode(page('a'),.9),breaks.encode(page('b'),.9)]
  await later();w.onerror();assert.deepEqual(await Promise.all(two),['aimage/jpeg0.9','bimage/jpeg0.9'])
  const says=pictureEncoder(()=>w={postMessage(m){queueMicrotask(()=>w.onmessage({data:{id:m.id,error:'bad'}}))},terminate(){}})
  assert.equal(await says.encode(page('a'),.9),'aimage/jpeg0.9')
  // Two wait, both canvases are gone: each is told, neither hangs.
  const gone=pictureEncoder(()=>w={postMessage(){},terminate(){}}),dead={toDataURL(){throw Error('gone')}},ends=[gone.encode(dead,.9),gone.encode(dead,.9)].map(p=>p.catch(e=>e.message))
  await later();w.onerror();assert.deepEqual(await Promise.all(ends),['gone','gone'])
}))

test('desk and workshop pictures are packed by the worker, and the workbench waits for them',async()=>{
  const [own,desktop,bench]=await Promise.all(['own.js','desktop.js','workbench.js'].map(f=>readFile(new URL('../web/'+f,import.meta.url),'utf8')))
  assert.doesNotMatch(own+desktop,/toDataURL/);assert.equal(bench.match(/await read\(\(\)=>desktop\.desktopImage\(s\)\)/g).length,2)
})

// A card with one queue. Fetching a buffer stops the page until the whole queue is empty.
function card(){
  let clock=0,end=0;const stops=[],alive={buffers:0,fences:0},info={render:{frame:0,calls:0},programs:[],memory:{textures:0,geometries:0}}
  const queue=ms=>{end=Math.max(clock,end)+ms}
  const c={TIMEOUT_EXPIRED:1,WAIT_FAILED:2,lost:false,createBuffer(){alive.buffers++;return {}},deleteBuffer(){alive.buffers--},bindBuffer(){},bufferData(){},
    readPixels(){queue(5)},fenceSync(){alive.fences++;return {end}},deleteSync(){alive.fences--},flush(){},isContextLost(){return c.lost},
    clientWaitSync:s=>clock>=s.end?3:1,getBufferSubData(){stops.push(Math.max(0,end-clock));clock=Math.max(clock,end)}}
  let target='screen'
  const gl={info,getContext:()=>c,getRenderTarget:()=>target,setRenderTarget(t){target=t},properties:{get:()=>({__webglFramebuffer:{}})},
    // As Three does it: one fence, then the buffer at once.
    async readRenderTargetPixelsAsync(t,x,y,w,h,bytes){const b=c.createBuffer();c.readPixels();const s=c.fenceSync();while(c.clientWaitSync(s)===1)await step();c.getBufferSubData();c.deleteBuffer(b);c.deleteSync(s);return bytes}}
  let behind=()=>{}
  const step=async()=>{clock+=4;behind(clock)}
  return {gl,c,stops,alive,step,draw(ms){info.render.frame++;queue(ms)},each(f){behind=f},get target(){return target}}
}

test('an eye picture is fetched only when nothing was drawn behind it',async()=>{
  const old=globalThis.setTimeout,doc=globalThis.document,k=card(),size={width:4,height:4}
  globalThis.document={createElement:()=>({...fakeCanvas(),toBlob(ok){ok(null)}})}
  // The next view, with a new shader, is queued while this one is still being drawn.
  k.each(t=>{if(t===8)k.draw(2000)})
  globalThis.setTimeout=f=>old(async()=>{await k.step();f()},0)
  try{
    await captureField(k.gl,{},{render(){k.draw(30)}},new PerspectiveCamera(70,1,.1,80),{view:'telescope'},size).catch(()=>{})
  }finally{globalThis.setTimeout=old;if(doc===undefined)delete globalThis.document;else globalThis.document=doc}
  assert.deepEqual(k.stops,[0]);assert.deepEqual(k.alive,{buffers:0,fences:0})
})

test('the eye read puts the target back at once, ends under steady work and cleans up a lost card',async()=>{
  const size={width:2,height:2},bytes=new Uint8Array(16),k=card(),wait=k.step,stats={}
  const first=readTarget(k.gl,size,bytes,{wait,stats});assert.equal(k.target,'screen')
  k.gl.setRenderTarget('later');assert.equal(await first,bytes);assert.equal(k.target,'later')
  assert.deepEqual(stats,{path:'gpu-fence',nonBlack:0})
  k.each(()=>k.draw(6));await readTarget(k.gl,size,bytes,{wait,again:5});assert.equal(k.stops.length,2)
  k.each(()=>{k.c.lost=true});await assert.rejects(readTarget(k.gl,size,bytes,{wait}),/Eye frame unavailable/)
  assert.deepEqual(k.alive,{buffers:0,fences:0})
})

test('a resident who draws what she sees gets the picture, and the page does not wait for it',async()=>{
  const see='data:image/jpeg;base64,/9j/2Q==',asked=[],spot=[{part:'a',color:'#d84b3c',name:'red',brush:9,hand:'round',points:[[20,20],[80,80]]}]
  const m=mind({stroke:c=>c.turn?{see:'Done.',strokes:[],then:'finished',title:'Seen',say:''}:{see:'Empty.',strokes:spot,then:'keep going',title:'',say:''}})
  const s=createWorld();s.settings.auto=false;s.rng=3
  // The slow eyes answer 40 steps later. Asked without patience they must answer at once, so the page would stand still.
  const eyes=(n,scope,request,patient)=>{asked.push(patient);const at=s.time+2;return patient?new Promise(ok=>{const f=()=>s.time<at?setImmediate(f):ok(see);f()}):see}
  const life=createLife(s,{brain:m.brain,ready:()=>true,demo:()=>false,picture:()=>see,eyes,engaged:()=>false,changed(){},speak(){},random:()=>.4})
  life.direct('Nia',goalFor('draw','the room',{host:true}))
  for(let t=0;t<80&&m.asked.filter(a=>a[0]==='stroke').length<2;t+=.05){
    if(s.minds.Nia.doing?.kind==='draw')s.minds.Nia.doing.observe=true
    tick(s,.05);life.step();await new Promise(r=>setImmediate(r))
  }
  const turns=m.asked.filter(a=>a[0]==='stroke').map(a=>a[1])
  assert.equal(turns.length,2);assert.equal(turns[1].reference,see)
  assert.ok(asked.length&&asked.every(p=>p===true),JSON.stringify(asked))
})

// Nia's own program of the play test, run fix1, 42 solids.
const tower=`import math

# Spiral tower with 20 coloured rings
# Reduced segments to stay under 20000 triangles

colours = [
    '#e63946','#f4a261','#e9c46a','#2a9d8f','#264653',
    '#e76f51','#f4a261','#e9c46a','#2a9d8f','#264653',
    '#e63946','#f4a261','#e9c46a','#2a9d8f','#264653',
    '#e76f51','#f4a261','#e9c46a','#2a9d8f','#264653'
]

# Base
base = cylinder(4.0, 0.5, 4.0, 24)
base = move(base, 0, -0.25, 0)
show(base, 'base', '#444444')

# Central column segments
for i in range(20):
    y = i * 1.2
    col = cylinder(0.3, 1.2, 0.3, 12)
    col = move(col, 0, y, 0)
    show(col, 'col' + str(i), '#888888')

# 20 coloured rings spiraling upward
for i in range(20):
    angle = i * 18
    y = i * 1.2 + 0.6
    ring = torus(3.0, 0.4, 20, 8)
    ring = rotate(ring, 0, 0, angle)
    ring = move(ring, 0, y, 0)
    name = 'ring' + str(i)
    mat = colours[i]
    show(ring, name, mat)

# Top cap
top = cylinder(4.0, 0.5, 4.0, 24)
top = move(top, 0, 24.25, 0)
show(top, 'top', '#444444')`
test('showing the recorded model of 42 parts takes the page less than 100 ms',async t=>{
  const lib=await (await import('../web/vendor/manifold/manifold.js')).default();lib.setup()
  const model=buildModel(lib,{source:tower});assert.equal(model.parts.length,42)
  const run=()=>{const a=process.cpuUsage();modelObject(new Group(),model,.25,'x');modelSolid(model);const d=process.cpuUsage(a);return (d.user+d.system)/1000}
  run();const best=Math.min(...Array.from({length:5},run))
  t.diagnostic(model.triangles+' triangles, '+best.toFixed(1)+' ms');assert.ok(best<100)
})
