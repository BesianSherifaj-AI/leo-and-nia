import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '../web/vendor/three.module.min.js'
import {grow,readGroom} from '../web/hair-worker.js'
import {hairMotion} from '../web/hair-motion.js'
import {createHair} from '../web/hair.js'
import {look,styles} from '../web/cast.js'

assert.equal(Object.hasOwn(look({}),'beard'),false)
assert.equal(look({style:'bald',beard:true}).beard,14)
assert.equal(look({beard:3.5}).beard,3.5)
assert.equal(look({beard:70}).beard,54)
assert.equal(look({beard:'oops'}).beard,0)

const files={}
let bytes=0
for(const who of ['nia','leo']){
  const bin=readFileSync(new URL('../web/models/hair-'+who+'.bin',import.meta.url))
  assert.ok(bin.byteLength<=2_000_000)
  const source=files[who]=readGroom(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength))
  assert.equal(source.center.length,3)
  assert.ok(source.center.every(Number.isFinite))
  for(const cut of [...styles.filter(k=>k!=='bald'),'beard']){
    const g=source.styles[cut]
    assert.ok(g.n>=1000&&g.n<=3000&&g.k<=24)
    const primary=cut===(who==='nia'?'long':'short')
    const b=grow(source,{style:cut,low:!primary,beard:10})
    assert.ok(b.rest.every(Number.isFinite))
    assert.equal(b.data.length,b.width*b.rows*4)
    assert.equal(b.attr.length,4*(b.strands+b.clusters))
    if(!primary){assert.equal(b.strands,0);continue}
    bytes+=b.data.byteLength+b.attr.byteLength+b.scalp.byteLength+144*8*16+Math.ceil(b.clusters*b.k/1024)*8192+768*16+1408*3*2
    assert.equal(b.strands,who==='nia'?52000:41000)
    assert.equal(b.rest.length,144*8*3)
    assert.ok(b.data.some(v=>v!==0))
    for(let i=0;i<b.attr.length;i+=4)assert.ok(b.attr[i]<=144)
    const a=grow(source,{style:cut,low:true})
    assert.deepEqual(a.rest,b.rest)
    assert.deepEqual(a.data.subarray(0,b.clusters*b.k*4),b.data.subarray(0,b.clusters*b.k*4))
  }
}
assert.ok(bytes<40_000_000)
assert.throws(()=>readGroom(new ArrayBuffer(24)),/format/)
const model=new T.Group(),bone=new T.Group(),chest=new T.Group(),hand=new T.Group()
model.add(chest,hand);chest.add(bone);hand.position.set(2,2,2)
const head={bone,model,bones:{head:bone,spine_03:chest,hand_l:hand}}
const rest=grow(files.nia,{style:'long',low:true}).rest
const map={image:{data:new Float32Array(144*8*4)}}
const sim=hairMotion(head,bone,rest,map,'long')
const tick=(alive=true,wind=0)=>sim.update(1/60,{}, {alive,wind})
tick()
const initial=map.image.data.slice()
bone.rotation.y=.45
tick(true,{x:.6,z:-.2})
assert.notDeepEqual(map.image.data,initial)
const paused=map.image.data.slice()
bone.rotation.x=.5
for(let i=0;i<6;i++)tick(false,2)
assert.deepEqual(map.image.data,paused)
tick()
assert.notDeepEqual(map.image.data,paused)
for(let j=0;j<144;j++)assert.deepEqual(Array.from(map.image.data.subarray(j*32,j*32+3)),[0,0,0])
bone.rotation.set(0,0,0)
for(let i=0;i<180;i++)tick()
const still=map.image.data.slice()
for(let i=0;i<6;i++)tick()
assert.deepEqual(map.image.data,still)
hand.position.set(.095,-.195,.114)
tick()
assert.notDeepEqual(map.image.data,still)
assert.ok(map.image.data.every(Number.isFinite))
const crop=grow(files.leo,{style:'short',low:true}).rest
const shortMap={image:{data:new Float32Array(144*8*4)}}
const short=hairMotion(head,bone,crop,shortMap,'short')
hand.position.set(1,2,3)
short.update(1/60,{}, {alive:true})
const untouched=shortMap.image.data.slice()
hand.position.fromArray(crop,21).multiplyScalar(1.1)
short.update(1/60,{}, {alive:true})
assert.notDeepEqual(shortMap.image.data,untouched)
assert.ok(shortMap.image.data.every(v=>Math.abs(v)<=.00901))

// Exercise the same async factory and replacement lifecycle without WebGL.
let active=0,peak=0
globalThis.Worker=class{
  constructor(){active++;peak=Math.max(active,peak)}
  postMessage(job){queueMicrotask(()=>this.onmessage({data:{id:job.id,out:grow(files.nia,job)}}))}
  terminate(){active--}
}
model.updateMatrixWorld(true)
const hair=await createHair({who:'nia',head,look:{style:'long'},quality:'low'})
const root=hair.meshes[0]
assert.equal(root.parent,bone)
hair.setVisible(false);assert.equal(root.visible,false)
hair.setVisible(true)
for(const style of styles){
  await hair.setLook({style,beard:11,hair:'#b0412f'})
  hair.setDetail('far')
  let triangles=0
  root.traverseVisible(o=>{
    if(o.geometry)triangles+=o.geometry.index.count/3*(o.geometry.instanceCount||1)
  })
  assert.ok(triangles>0&&triangles<=6000,style+' far '+triangles)
}
await hair.setLook({style:'bald',beard:2})
assert.equal(root.children.length,0)
await Promise.all([hair.setLook({style:'bun'}),hair.setLook({style:'bob'})])
assert.equal(root.children[0].name,'Groom bob')
hair.dispose()
assert.equal(root.parent,null)
const crowd=await Promise.all(['short','bun','long','curly'].map(style=>createHair({who:'nia',head,look:{style},quality:'low'})))
assert.equal(peak,2)
for(const part of crowd)part.dispose()
assert.equal(active,0)
console.log('Hair guides, expansion, paused and resting motion, hand, LOD, lifecycle. Pair payload',bytes,'bytes. fail 0')
