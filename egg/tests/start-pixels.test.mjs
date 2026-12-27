import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {cloth,clothReady} from '../web/cloth.js'
import {compactBody,prepackBody} from '../web/body-atlas.js'
import {prefetchHead} from '../web/head.js'

function digest(data){
  return createHash('sha256').update(Buffer.from(data.buffer,data.byteOffset,data.byteLength)).digest('hex')
}

function body(count){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[]
  g.morphAttributes.normal=[]
  for(let t=0;t<4;t++){
    const a=new Float32Array(count*3)
    for(let i=t;i<count;i+=7){
      a[3*i]=i*.00013+t*.01
      a[3*i+1]=-i*.00007
      a[3*i+2]=(i%13)*.0009
    }
    g.morphAttributes[t<2?'position':'normal'].push(new T.BufferAttribute(a,3))
  }
  const o=new T.SkinnedMesh(g,new T.MeshStandardMaterial())
  o.name='Near_Arms'
  o.updateMorphTargets()
  return o
}

test('sliced body atlas matches the synchronous pixel data',async()=>{
  const original=body(65536),sliced=body(65536)
  const direct=compactBody(original)
  let yields=0,time=0
  const clock=Object.getOwnPropertyDescriptor(performance,'now')
  performance.now=()=>++time
  let stepped
  try{stepped=await compactBody(sliced,()=>{yields++;return Promise.resolve()})}
  finally{
    if(clock)Object.defineProperty(performance,'now',clock)
    else delete performance.now
  }
  assert.ok(yields>0)
  const data=o=>{
    const shader={...T.ShaderLib.standard,uniforms:{}}
    o.material.onBeforeCompile(shader)
    return shader.uniforms.bodyAtlas.value.image.data
  }
  assert.equal(digest(data(sliced)),digest(data(original)))
  const early=body(65536),geometry=early.geometry,material=early.material
  await prepackBody(early,async()=>{})
  assert.equal(early.geometry,geometry)
  assert.equal(early.material,material)
  const bound=await compactBody(early,()=>assert.fail('packed the same geometry twice'))
  assert.equal(digest(data(early)),digest(data(original)))
  bound.dispose()
  stepped.dispose();direct.dispose()
})

test('cloth swatches are ready before compile and keep their exact bytes',async()=>{
  const materials=[false,true].map(knit=>{
    const m=new T.MeshStandardMaterial({map:new T.Texture(),normalMap:new T.Texture()})
    cloth(m,knit,false)
    assert.ok(m.userData.clothReady instanceof Promise)
    return m
  })
  await clothReady()
  const hashes=materials.map(m=>{
    const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,
      fragmentShader:T.ShaderLib.standard.fragmentShader}
    m.onBeforeCompile(shader)
    return digest(shader.uniforms.yarnTile.value.image.data)
  })
  assert.deepEqual(hashes,[
    '75ffb936680c0f6d6ab39be49b453eca483be02c7a2126c6e4ced1005eb815c8',
    'b9dffb7554b3eb8d572de6f5b3125db4aab0c6076129d90ee9c06b84d8f4be0b'
  ])
  materials.forEach(m=>m.dispose())
})

test('head prefetch shares the load and releases failed and unused reads',async()=>{
  const oldFetch=globalThis.fetch,oldLoad=GLTFLoader.prototype.loadAsync
  let loads=0
  try{
    globalThis.fetch=async()=>new Response('{"leo":"#555555"}',{headers:{'content-type':'application/json'}})
    GLTFLoader.prototype.loadAsync=async function(){
      if(++loads===1)throw new Error('test read failure')
      return {scene:{traverse(){}}}
    }
    const failed=prefetchHead('leo','low')
    failed()
    await new Promise(resolve=>setTimeout(resolve,0))
    const a=prefetchHead('leo','low'),b=prefetchHead('leo','low')
    assert.equal(loads,2)
    a();a();b()
    await new Promise(resolve=>setTimeout(resolve,0))
    const next=prefetchHead('leo','low')
    assert.equal(loads,3)
    next()
    await new Promise(resolve=>setTimeout(resolve,0))
  }finally{
    globalThis.fetch=oldFetch
    GLTFLoader.prototype.loadAsync=oldLoad
  }
})

test('head resize transfers each shared decoded bitmap once',async()=>{
  const oldFetch=globalThis.fetch,oldWorker=globalThis.Worker
  const oldBitmap=globalThis.ImageBitmap,oldCreate=globalThis.createImageBitmap
  const oldLoad=GLTFLoader.prototype.loadAsync
  let posted=0,terminated=0,direct=0
  class Bitmap{
    constructor(width,height){this.width=width;this.height=height}
    close(){this.closed=true}
  }
  class Worker{
    constructor(){setTimeout(()=>this.onmessage?.({data:{ready:true}}),0)}
    postMessage({id,source,width,height}){
      posted++
      source.close()
      const image=new Bitmap(width,height)
      setTimeout(()=>this.onmessage?.({data:{id,image}}),0)
    }
    terminate(){terminated++}
  }
  try{
    globalThis.fetch=async()=>new Response('{"nia":"#555555"}',{headers:{'content-type':'application/json'}})
    globalThis.Worker=Worker;globalThis.ImageBitmap=Bitmap
    globalThis.createImageBitmap=async()=>{direct++;return new Bitmap(512,256)}
    const source=new Bitmap(2048,1024)
    const textures=Array.from({length:3},()=>({image:source,dispose(){}}))
    const mesh={isSkinnedMesh:true,name:'Other',geometry:{morphAttributes:{},attributes:{},dispose(){}},
      skeleton:{dispose(){}},material:{name:'Other',map:textures[0],normalMap:textures[1],
        roughnessMap:textures[2],dispose(){}}}
    GLTFLoader.prototype.loadAsync=async()=>({scene:{traverse:visit=>visit(mesh)}})
    const release=prefetchHead('nia','low')
    await new Promise(resolve=>setTimeout(resolve,20))
    assert.equal(posted,1)
    assert.equal(direct,0)
    assert.equal(textures[0].image.width,512)
    assert.equal(textures[0].image.height,256)
    assert.ok(textures.every(tex=>tex.image===textures[0].image))
    release()
    await new Promise(resolve=>setTimeout(resolve,0))
    assert.equal(terminated,1)
  }finally{
    globalThis.fetch=oldFetch
    if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker
    if(oldBitmap===undefined)delete globalThis.ImageBitmap;else globalThis.ImageBitmap=oldBitmap
    if(oldCreate===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldCreate
    GLTFLoader.prototype.loadAsync=oldLoad
  }
})
