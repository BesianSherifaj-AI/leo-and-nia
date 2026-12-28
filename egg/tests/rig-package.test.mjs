// Exercise the production loader without a browser or a server. Only transport
// and bitmap decoding are simulated. The hashes are of the two release GLBs.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {createBodies} from '../web/bodies.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {Group} from '../web/vendor/three.module.min.js'

const expected={
  leo:'54750f2889f733318c596d7acc44736101ed6f8e87c60ab3755bad6f8f8c08e9',
  nia:'3ca8deb16722e49d4a8a2dd840a3cef8f10ef363afefbba9c20cc58f08de2905'
}
const dir=new URL('../web/models/rig/',import.meta.url)
const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})

function transport(t,serve){
  const seen=[]
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    if(!url.pathname.includes('/rig/'))return new Response(await readFile(url))
    assert.match(url.search,/^\?v=\d+$/)
    seen.push(url.pathname.split('/').pop())
    return serve(url)
  })
  return seen
}

for(const [who,hash] of Object.entries(expected)){
  const file=who+'.glb',parts=[file+'.1.bin',file+'.2.bin']
  test(who+' reaches the real GLTF parser byte-for-byte from parts and a local GLB',async t=>{
    const buffers=await Promise.all(parts.map(part=>readFile(new URL(part,dir))))
    for(const b of buffers)assert.ok(b.length>0&&b.length<24_000_000)
    const whole=Buffer.concat(buffers)
    assert.equal(createHash('sha256').update(whole).digest('hex'),hash)
    const parse=GLTFLoader.prototype.parse
    const calls=t.mock.method(GLTFLoader.prototype,'parse',function(data,...args){
      assert.ok(whole.equals(new Uint8Array(data)))
      return parse.call(this,data,...args)
    })
    const seen=transport(t,async url=>{
      if(url.pathname.endsWith('/'+file))return new Response(whole)
      if(url.pathname.includes('/local/')&&who==='leo')return new Response(null,{status:404})
      return new Response(await readFile(url)) // missing local part throws ENOENT
    })
    for(const local of [false,true]){
      const from=local?new URL('local/',dir).href:undefined
      const body=await loadHuman(who,{},{integrated:true,from,quality:local?'low':'high'})
      try{
        assert.equal(body.rig.who,who)
        assert.equal(body.skeleton.bones.length,55)
        assert.deepEqual(seen.splice(0),local?[parts[0],file]:parts)
      }finally{body.dispose()}
    }
    assert.equal(calls.mock.callCount(),2)
  })
}

test('the low quality scene loads both packaged rigs through createBodies',async t=>{
  const seen=transport(t,async url=>new Response(await readFile(url)))
  const scene=new Group(),bodies=createBodies(scene,{quality:'low'})
  try{
    for(const name of ['Leo','Nia']){
      const report=await bodies.wear(name,{})
      assert.equal(report.error,null)
      assert.ok(report.loaded)
      const file=name.toLowerCase()+'.glb'
      assert.deepEqual(seen.splice(0),[file+'.1.bin',file+'.2.bin'])
    }
    assert.equal(scene.children.length,2)
  }finally{bodies.dispose()}
})

test('failed or truncated parts fail the load without substituting another figure',async t=>{
  let failure
  const seen=transport(t,async url=>{
    if(failure===403)return new Response(null,{status:403})
    if(url.pathname.endsWith('.2.bin'))return new Response(new Uint8Array(10),{status:failure})
    return new Response(await readFile(url))
  })
  for(const [status,message] of [[403,/part 1 failed .*403/],[404,/part 2 failed .*404/],[200,/Invalid split GLB length/]]){
    failure=status
    await assert.rejects(loadHuman('leo',{},{integrated:true}),message)
    assert.deepEqual(seen.splice(0),status===403?['leo.glb.1.bin']:['leo.glb.1.bin','leo.glb.2.bin'])
  }
})
