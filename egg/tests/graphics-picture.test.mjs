import test from 'node:test'
import assert from 'node:assert/strict'
import {createPicture} from '../web/picture.js'
import {readTarget} from '../web/eye-read.js'
import {tiers} from '../web/frame-governor.js'
import * as T from '../web/vendor/three.module.min.js'

test('an eye read restores the target and cleans up on a failed fence or a later render',async()=>{
  const target={width:1,height:1},before={},buffer={},sync={},calls=[]
  let current=before,fence=null,frame=0
  const ctx={createBuffer:()=>buffer,bindBuffer:(_,value)=>calls.push(value),bufferData(){},
    readPixels:()=>assert.equal(current,target),fenceSync:()=>fence,flush(){},TIMEOUT_EXPIRED:1,WAIT_FAILED:2,
    clientWaitSync:()=>frame?3:1,isContextLost:()=>false,deleteSync:value=>calls.push(['sync',value]),
    getBufferSubData:(_target,_offset,bytes)=>bytes.set([1,0,0,255]),deleteBuffer:value=>calls.push(['buffer',value])}
  const gl={getContext:()=>ctx,properties:{get:()=>({__webglFramebuffer:{}})},
    info:{render:{frame}},getRenderTarget:()=>current,setRenderTarget:value=>{current=value}}
  await assert.rejects(readTarget(gl,target,new Uint8Array(4)),/Eye frame unavailable/)
  assert.equal(current,before)
  assert.deepEqual(calls,[buffer,null,['buffer',buffer]])
  calls.length=0
  fence=sync
  const bytes=new Uint8Array(4),stats={}
  await readTarget(gl,target,bytes,{wait:()=>{gl.info.render.frame=++frame},stats})
  assert.equal(frame,1)
  assert.equal(current,before)
  assert.deepEqual(Array.from(bytes),[1,0,0,255])
  assert.deepEqual(stats,{path:'gpu-fence',nonBlack:1})
  // Something was drawn behind the first fence, so a second one is awaited before the fetch.
  assert.deepEqual(calls,[buffer,null,['sync',sync],['sync',sync],buffer,null,['buffer',buffer]])
})

function card({width=96,height=64,limit=Infinity,side=4096}={}){
  const records={allocations:[],errors:0,checks:0,limit,side,pending:false}
  const constants=new Map()
  let id=1
  const names=['MAX_TEXTURE_SIZE','MAX_RENDERBUFFER_SIZE','MAX_VIEWPORT_DIMS','MAX_SAMPLES','VERSION','SHADING_LANGUAGE_VERSION','SCISSOR_BOX','VIEWPORT',
    'NO_ERROR','OUT_OF_MEMORY','FRAMEBUFFER','FRAMEBUFFER_COMPLETE','LINK_STATUS','COMPILE_STATUS','ACTIVE_UNIFORMS','ACTIVE_ATTRIBUTES',
    'VERTEX_SHADER','FRAGMENT_SHADER','HIGH_FLOAT','HIGH_INT','SYNC_GPU_COMMANDS_COMPLETE','ALREADY_SIGNALED','CONDITION_SATISFIED','TIMEOUT_EXPIRED']
  names.forEach((name,index)=>constants.set(name,index+1))
  const ctx=new Proxy({}, {get(_,name){
    if(name==='getParameter')return key=>key===ctx.MAX_TEXTURE_SIZE||key===ctx.MAX_RENDERBUFFER_SIZE?records.side:
      key===ctx.MAX_VIEWPORT_DIMS?[records.side,records.side]:key===ctx.MAX_SAMPLES?4:
      key===ctx.VERSION?'WebGL 2.0':key===ctx.SHADING_LANGUAGE_VERSION?'WebGL GLSL ES 3.00':
      key===ctx.SCISSOR_BOX||key===ctx.VIEWPORT?[0,0,width,height]:8
    if(name==='getShaderPrecisionFormat')return ()=>({rangeMin:127,rangeMax:127,precision:23})
    if(name==='getExtension')return key=>key==='EXT_color_buffer_float'?{}:null
    if(name==='getSupportedExtensions')return ()=>['EXT_color_buffer_float']
    if(name==='getError')return ()=>{records.errors++;if(records.pending){records.pending=false;return ctx.OUT_OF_MEMORY}return ctx.NO_ERROR}
    if(name==='checkFramebufferStatus')return ()=>{records.checks++;return ctx.FRAMEBUFFER_COMPLETE}
    if(name==='renderbufferStorage'||name==='renderbufferStorageMultisample'||name==='texStorage2D')return (...args)=>{
      const multisample=name==='renderbufferStorageMultisample'
      const widthValue=name==='texStorage2D'?args[3]:multisample?args[3]:args[2]
      const heightValue=name==='texStorage2D'?args[4]:multisample?args[4]:args[3]
      const samples=multisample?args[1]:0
      records.allocations.push({kind:name,width:widthValue,height:heightValue,samples})
      if(widthValue*heightValue>records.limit)records.pending=true
    }
    if(name==='isContextLost')return ()=>false
    if(name==='getActiveUniform'||name==='getActiveAttrib')return ()=>null
    if(name==='getProgramParameter')return (_,key)=>key===ctx.LINK_STATUS?true:0
    if(name==='getShaderInfoLog')return ()=>''
    if(name==='fenceSync')return ()=>({})
    if(name==='clientWaitSync')return ()=>ctx.ALREADY_SIGNALED
    if(name==='createQuery'||name.startsWith('create'))return ()=>({id:id++})
    if(name==='getContextAttributes')return ()=>({alpha:false,antialias:false,depth:true,stencil:false})
    if(constants.has(name))return constants.get(name)
    return ()=>{}
  }})
  const canvas={width,height,style:{},ownerDocument:{defaultView:{cancelAnimationFrame(){},requestAnimationFrame(){return 1}}},
    addEventListener(){},removeEventListener(){},getContext(name){return name==='webgl2'?ctx:null}}
  return {canvas,ctx,records}
}

test('createPicture checks detail allocation and remembers fitting point sizes',async()=>{
  const oldFetch=globalThis.fetch,oldWarn=console.warn,oldError=console.error,oldDocument=globalThis.document,oldWindow=globalThis.window
  globalThis.fetch=async()=>{throw Error('no fetch in test')}
  console.warn=()=>{}
  console.error=()=>{}
  try{
  const {canvas,records}=card({width:32,height:24,limit:32*24*3+100})
  globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
  globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
  const picture=createPicture({canvas,auto:false})
  const answer=picture.choose({detail:5,shadows:'high',auto:false})
  assert.deepEqual(answer,{ok:false,asked:5,drawn:3})
  assert.equal(picture.info().detail.drawn,3)
  await picture.ready
  }finally{globalThis.fetch=oldFetch;console.warn=oldWarn;console.error=oldError;globalThis.document=oldDocument;globalThis.window=oldWindow}
})

test('createPicture refuses a side that cannot hold the requested inner picture',async()=>{
  const oldFetch=globalThis.fetch,oldWarn=console.warn,oldError=console.error,oldDocument=globalThis.document,oldWindow=globalThis.window
  globalThis.fetch=async()=>{throw Error('no fetch in test')}
  console.warn=()=>{}
  console.error=()=>{}
  try{
    const {canvas,records}=card({width:32,height:24,side:55})
    globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
    globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
    const picture=createPicture({canvas,auto:false})
    assert.deepEqual(picture.choose({detail:5,shadows:'high',auto:false}),{ok:false,asked:5,drawn:3})
    assert.equal(records.checks,2)
    await picture.ready
  }finally{globalThis.fetch=oldFetch;console.warn=oldWarn;console.error=oldError;globalThis.document=oldDocument;globalThis.window=oldWindow}
})

test('a picture with no choice does not test framebuffer or memory limits',async()=>{
  const oldFetch=globalThis.fetch,oldWarn=console.warn,oldError=console.error,oldDocument=globalThis.document,oldWindow=globalThis.window
  globalThis.fetch=async()=>{throw Error('no fetch in test')}
  console.warn=()=>{}
  console.error=()=>{}
  try{
    const {canvas,records}=card({width:32,height:24})
    globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
    globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
    const picture=createPicture({canvas,auto:false})
    const errors=records.errors,checks=records.checks
    const scene=new T.Scene(),camera=new T.PerspectiveCamera()
    picture.light.prepare(scene,camera,1/60,{shadow:768,far:0},()=>{})
    picture.render(scene,camera)
    picture.resize(48,36)
    picture.render(scene,camera)
    picture.resize(64,48)
    picture.render(scene,camera)
    assert.equal(records.errors,errors)
    assert.equal(records.checks,checks)
    await picture.ready
  }finally{globalThis.fetch=oldFetch;console.warn=oldWarn;console.error=oldError;globalThis.document=oldDocument;globalThis.window=oldWindow}
})

test('a chosen picture refits once after resize and can grow back',async()=>{
  const oldFetch=globalThis.fetch,oldWarn=console.warn,oldError=console.error,oldDocument=globalThis.document,oldWindow=globalThis.window
  globalThis.fetch=async()=>{throw Error('no fetch in test')}
  console.warn=()=>{}
  console.error=()=>{}
  try{
    const {canvas,records}=card({width:32,height:24,limit:Infinity})
    globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
    globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
    const picture=createPicture({canvas,auto:false}),scene=new T.Scene(),camera=new T.PerspectiveCamera(),told=[]
    picture.light.prepare(scene,camera,1/60,{shadow:768,far:0},()=>{})
    assert.deepEqual(picture.choose({detail:5,shadows:'high',auto:false},(...args)=>told.push(args)),{ok:true,asked:5,drawn:5})
    picture.render(scene,camera)
    await picture.settled()
    records.limit=6500
    picture.resize(64,48)
    picture.render(scene,camera)
    assert.deepEqual(told,[[5,2]])
    assert.equal(picture.info().detail.drawn,2)
    const errors=records.errors
    picture.render(scene,camera)
    assert.equal(records.errors,errors)
    assert.deepEqual(told,[[5,2]])
    records.limit=Infinity
    picture.resize(32,24)
    picture.render(scene,camera)
    assert.equal(picture.info().detail.drawn,5)
    await picture.ready
  }finally{globalThis.fetch=oldFetch;console.warn=oldWarn;console.error=oldError;globalThis.document=oldDocument;globalThis.window=oldWindow}
})

test('an eye capture stays at destination size and keeps the low shadow tier',async()=>{
  const oldFetch=globalThis.fetch,oldWarn=console.warn,oldError=console.error,oldDocument=globalThis.document,oldWindow=globalThis.window
  globalThis.fetch=async()=>{throw Error('no fetch in test')}
  console.warn=()=>{}
  console.error=()=>{}
  try{
    const {canvas,records}=card({width:32,height:24})
    globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
    globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
    // The studio's own picture: it holds the player's choice and also draws eye pictures into a target.
    const picture=createPicture({canvas,auto:false}),scene=new T.Scene(),camera=new T.PerspectiveCamera()
    picture.light.prepare(scene,camera,1/60,{shadow:768,far:0},()=>{})
    picture.choose({detail:5,shadows:'high',auto:false})
    records.allocations.length=0
    const dest=new T.WebGLRenderTarget(17,13)
    const prepare=picture.light.prepare,given=[]
    picture.light.prepare=(...args)=>{given.push(args[3]);return prepare(...args)}
    picture.render(scene,camera,1/60,dest)
    picture.light.prepare=prepare
    assert.equal(given.length,1)
    assert.equal(given[0],tiers.low,'the light of an eye picture never hears of the choice')
    assert.ok(records.allocations.some(v=>v.width===17&&v.height===13),'the eye picture was really drawn')
    const captured=records.allocations.map(v=>[v.kind,v.width,v.height,v.samples])
    await picture.ready
    const plainCard=card({width:32,height:24}),plain=createPicture({canvas:plainCard.canvas,auto:false})
    plain.light.prepare(scene,camera,1/60,{shadow:768,far:0},()=>{})
    plain.render(scene,camera,1/60,dest)
    assert.deepEqual(plainCard.records.allocations.map(v=>[v.kind,v.width,v.height,v.samples]),captured)
    await plain.ready
  }finally{globalThis.fetch=oldFetch;console.warn=oldWarn;console.error=oldError;globalThis.document=oldDocument;globalThis.window=oldWindow}
})

test('the final pass retries a failed first eye preparation and links for screen and capture',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('no fetch in test')})
  t.mock.method(console,'warn',()=>{})
  const {canvas}=card(),oldDocument=globalThis.document,oldWindow=globalThis.window,oldSelf=globalThis.self
  globalThis.document={createElement:()=>canvas,createElementNS:()=>canvas}
  globalThis.self=globalThis.window={cancelAnimationFrame(){},requestAnimationFrame(){return 1}}
  const picture=createPicture({canvas,auto:false})
  try{
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(),{gl,light,post}=picture
    light.prepare(scene,camera,0,tiers.low,()=>{})
    const targets=[],compile=gl.compile,final=post.passes.at(-1).mesh
    let failed=false
    gl.compile=function(group,cam,world){
      if(group.children.includes(final)){
        if(!failed){failed=true;throw Error('mock failed first prepare')}
        assert.equal(world.children.length,0,'the final pass uses the empty scene')
        assert.equal(world.fog,null)
        targets.push(this.getRenderTarget()?'capture':'screen')
      }
      return compile.call(this,group,cam,world)
    }
    await picture.ready
    await assert.rejects(picture.focus(scene,camera),/mock failed first prepare/)
    assert.equal(picture.linking(scene,camera),true)
    await picture.focus(scene,camera)
    assert.equal(picture.linking(scene,camera),false)
    assert.deepEqual(targets.sort(),['capture','screen'])
  }finally{picture.dispose();globalThis.document=oldDocument;globalThis.window=oldWindow;globalThis.self=oldSelf}
})
