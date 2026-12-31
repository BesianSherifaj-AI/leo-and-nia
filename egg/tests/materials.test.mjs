// Run directly with node egg/tests/materials.test.mjs
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {material,names,layer,loadMaterials,setMaterialQuality,disposeMaterials} from '../web/materials.js'
import {unpack} from '../web/textures/surfaces/decode.js'

assert.equal(names.length,48)
assert.ok(Object.isFrozen(names))
for (const [i,key] of names.entries()) {
  assert.equal(layer(key),i)
  const m=material(key)
  assert.ok(m.isMeshStandardMaterial)
  assert.ok(m.roughness>=.04 && m.roughness<=1 && m.metalness>=0 && m.metalness<=1)
  assert.equal(m.userData.surface,i)
  assert.equal(m.surfaceUniforms.surfaceLayer.value,i)
  assert.equal(m,material(key))
}
for (const [alias,key] of Object.entries({wood:'oak',planks:'plank',dirt:'soil',metal:'steel',
  aluminium:'aluminum', 'Frosted glass':'frosted','white-brick':'whitebrick',missing:'plaster',constructor:'plaster'}))
  assert.equal(layer(alias),layer(key))
assert.ok(material('glass').transparent && !material('glass').depthWrite)
const oak=material('oak',{color:0x335577,wear:2,scale:2,seed:45})
assert.equal(oak.color.getHex(),0x335577)
assert.equal(oak.surfaceUniforms.surfaceWear.value,1)
assert.equal(oak.surfaceUniforms.surfaceScale.value,.5)
assert.notDeepEqual(oak.surfaceUniforms.surfaceOffset.value,material('oak').surfaceUniforms.surfaceOffset.value)
const shader={...T.ShaderLib.standard,uniforms:{}}
oak.clone().onBeforeCompile(shader)
assert.match(shader.vertexShader,/vSurfacePos=transformed/)
assert.match(shader.fragmentShader,/textureGrad\(surfaceBase/)
assert.match(shader.fragmentShader,/normal=normalize\(abs\(det\)/)
assert.equal(shader.uniforms.surfaceReady.value,false)
oak.dispose()
assert.notEqual(oak,material('oak',{color:0x335577,wear:2,scale:2,seed:45}))

// The four padded quadrants must unpack in the same order at every tier.
const data=new Uint8Array(6*6*4)
for (const [x,y,bytes] of [[1,1,[47,53,61]], [4,1,[128]], [1,4,[127]], [4,4,[96,231]]])
  data.set(bytes,4*(6*y+x))
const out={base:new Uint8Array(8),normal:new Uint8Array(8)}
unpack(data,1,1,1,out)
assert.deepEqual([...out.base],[0,0,0,0,47,53,61,96])
assert.deepEqual([...out.normal],[0,0,0,0,128,127,255,231])
let bytes=0
for (let i=0;i<=12;i++) {
  const file=i===12?'detail':'set'+String(i).padStart(2,'0')
  const buf=readFileSync(new URL('../web/textures/surfaces/'+file+'.webp',import.meta.url))
  assert.equal(buf.toString('ascii',8,16),'WEBPVP8 ')
  assert.equal(buf.readUInt16LE(26),i===12?2080:1056)
  assert.equal(buf.readUInt16LE(28),i===12?4160:4224)
  bytes+=buf.length
}
assert.ok(bytes<25_000_000)

// Check cancellation, disposal and live uniforms without allocating real GPU maps.
const original=globalThis.Worker, workers=[]
globalThis.Worker=class {
  constructor() { workers.push(this) }
  postMessage(params) { this.params=params }
  terminate() { this.done=true }
  complete() {
    const pair=(size,depth)=>({size,depth,base:new Uint8Array(4),normal:new Uint8Array(4)})
    this.onmessage({data:{main:pair(this.params.size,this.params.depth),extra:this.params.detail?pair(1024,2):this.params.close?pair(512,8):null}})
  }
}
try {
  await setMaterialQuality('low')
  assert.equal(workers.length,0)
  const low=loadMaterials()
  assert.equal(low,loadMaterials())
  assert.equal(workers[0].params.size,128)
  const cinema=setMaterialQuality('cinema')
  assert.equal(await low,null)
  assert.ok(workers[0].done)
  workers[0].complete()
  assert.equal(shader.uniforms.surfaceReady.value,false)
  workers[1].complete()
  const bank=await cinema
  assert.ok(bank.base.isDataArrayTexture && bank.base.generateMipmaps)
  assert.equal(bank.base.colorSpace,T.SRGBColorSpace)
  for(const map of [bank.base,bank.normal,bank.detail.base,bank.detail.normal])assert.equal(map.anisotropy,8)
  assert.equal(bank.normal.colorSpace,T.NoColorSpace)
  assert.equal(bank.base.wrapS,T.RepeatWrapping)
  assert.equal(bank.base.image.depth,56)
  assert.equal(shader.uniforms.surfaceBase.value,bank.detail.base)
  assert.equal(material('marble').surfaceUniforms.surfaceLayer.value,1)
  const medium=setMaterialQuality('medium')
  let released=0
  bank.base.addEventListener('dispose',()=>released++)
  assert.equal(shader.uniforms.surfaceReady.value,true)
  workers[2].complete()
  const ready=await medium
  assert.equal(released,1)
  assert.equal(ready.base.image.width,256)
  assert.equal(material('marble').surfaceUniforms.surfaceLayer.value,layer('marble'))
  assert.equal(shader.uniforms.surfaceBase.value,ready.base)
  const high=setMaterialQuality('high')
  workers[3].complete()
  const close=await high
  assert.equal(close.base.image.depth,56)
  assert.equal(close.base.anisotropy,4)
  assert.equal(close.detail.base.image.width,512)
  assert.equal(close.detail.base.image.depth,8)
  assert.equal(material('plank').surfaceUniforms.surfaceBase.value,close.detail.base)
  assert.equal(material('plank').surfaceUniforms.surfaceLayer.value,layer('plank'))
  assert.equal(material('marble').surfaceUniforms.surfaceBase.value,close.base)
  disposeMaterials()
  assert.equal(shader.uniforms.surfaceReady.value,false)
  assert.equal(shader.uniforms.surfaceBase.value,null)
} finally {
  if (original===undefined) delete globalThis.Worker
  else globalThis.Worker=original
}
console.log(names.length+' surfaces, '+bytes+' WebP bytes, fail 0')
