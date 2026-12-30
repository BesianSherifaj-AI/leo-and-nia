// Exercise both published outfits with the production loaders and simulation.
// Replace transport and bitmap decoding only. No GPU, browser or saved game.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createBodies} from '../web/bodies.js'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {Color,Group,ShaderLib} from '../web/vendor/three.module.min.js'
import {startPeople} from '../web/picture-start.js'
import {status} from '../web/__ln_preview.mjs'
import {god} from '../web/god.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
const headers={'X-Room-Key':'test-host-only'}

function offline(t,fail=false){
  const seen=[]
  t.mock.method(globalThis,'fetch',async (r,options)=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    const file=url.pathname.split('/').pop()
    if(/^__ln_\w+\.glb$/.test(file)){
      assert.equal(options.headers,headers)
      assert.equal(options.redirect,'error')
      assert.equal(options.mode,'same-origin')
      seen.push(file)
      if(fail)return new Response(null,{status:403})
      return new Response(await readFile(new URL('../studio05/'+file,import.meta.url)))
    }
    assert.equal(options?.headers?.['X-Room-Key'],undefined)
    return new Response(await readFile(url))
  })
  return seen
}

test('Leo and Nia wear the V4 outfits and move with their original rigs',async t=>{
  const seen=offline(t),scene=new Group(),s=createWorld()
  const people=startPeople()
  const bodies=people(scene,async()=>{},headers)
  const actors=['Leo','Nia'],avatars=actors.map(()=>({root:new Group()}))
  try{
    for(const name of actors){
      assert.equal((await bodies.wear(name,{})).error,null)
      const state=status()[name.toLowerCase()]
      assert.equal(state?.status,'attached')
      assert.equal(state.prepared,true)
    }
    assert.deepEqual(seen,['__ln_leo.glb','__ln_nia.glb'])
    const outfits=[]
    scene.traverse(node=>{if(node.material?.name==='Studio outfit')outfits.push(node)})
    assert.equal(outfits.length,2)
    for(const m of outfits)assert.equal(m.skeleton.bones.length,53)
    const swatches={'Leo':'#b77542','Nia':'#506fa2'}
    const host=god(s,{})
    for(const name of actors){
      host.edit(name,{look:{hair:swatches[name]}})
      assert.ok((await bodies.wear(name,s.cast[name].look)).ok)
      const dyes=[]
      scene.traverse(m=>{
        if(m.parent!==outfits[actors.indexOf(name)].parent||!['Face and hands','Hair'].includes(m.material?.name))return
        const {vertexShader,fragmentShader}=ShaderLib.standard,shader={vertexShader,fragmentShader,uniforms:{}}
        m.material.onBeforeCompile(shader)
        dyes.push(shader.uniforms.lnHairDye)
      })
      assert.equal(dyes.length,2)
      assert.equal(dyes[0],dyes[1])
      assert.deepEqual(dyes[0].value.toArray(),[...new Color(swatches[name]).toArray(),1])
    }
    const step=()=>{
      tick(s,1/60)
      actors.forEach((name,i)=>bodies.update(name,s.people[name],avatars[i],{on:true,t:s.time,dt:1/60,alive:true,s}))
      scene.updateMatrixWorld(true)
      return outfits.map(m=>m.skeleton.bones.flatMap(b=>b.matrixWorld.toArray()))
    }
    const before=step()
    for(const name of actors)enqueue(s,name,[{op:'walk',x:2,z:1}])
    for(let i=0;i<15;i++)step()
    step().forEach((values,i)=>{
      assert.ok(values.every(Number.isFinite))
      assert.notDeepEqual(values,before[i])
      assert.equal(status()[actors[i].toLowerCase()].status,'attached')
    })
    const camera={position:scene.position.clone()}
    for(const head of [false,true]){
      bodies.view('Leo',avatars[0],camera,{head,many:2})
      scene.updateMatrixWorld(true)
      assert.equal(status().leo.status,head?'attached':'original first person')
      assert.equal(status().nia.status,'attached')
    }
  }finally{for(const name of actors)bodies.drop(name)}
  for(const state of Object.values(status()))assert.equal(state.status,'disposed')
})

test('an unavailable outfit retains a usable rig and a viewer never requests a private file',async t=>{
  const seen=offline(t,true)
  for(const host of [false,true]){
    const scene=new Group(),bodies=createBodies(scene,{quality:'low',prepare:async()=>{},studioHeaders:()=>host?headers:null})
    try{
      const result=await bodies.wear('Leo',{})
      assert.equal(result.loaded,true)
      assert.equal(result.error,null)
      assert.equal(scene.children.length,1)
      assert.equal(seen.length,host?1:0)
    }finally{bodies.drop('Leo')}
  }
})

test('the original body works while loading and leaving cancels the request',async t=>{
  let enter
  const started=new Promise(resolve=>{enter=resolve})
  const scene=new Group(),bodies=createBodies(scene,{quality:'low',prepare:async()=>{},studioHeaders:()=>headers})
  t.mock.method(globalThis,'fetch',async (r,options)=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    if(url.pathname.endsWith('/__ln_leo.glb')){
      enter(options.signal)
      return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('left')),{once:true}))
    }
    return new Response(await readFile(url))
  })
  const pending=bodies.wear('Leo',{})
  try{
    const signal=await Promise.race([started,pending.then(()=>assert.fail('missed detailed body loading'))])
    assert.ok(bodies.report('Leo').loaded)
    const s=createWorld()
    tick(s,1/60)
    bodies.update('Leo',s.people.Leo,{root:new Group()},{on:true,t:s.time,dt:1/60,alive:true,s})
    scene.updateMatrixWorld(true)
    assert.ok(bodies.ready('Leo'))
    bodies.drop('Leo')
    assert.ok(signal.aborted)
    await pending
    assert.equal(scene.children.length,0)
  }finally{bodies.dispose()}
})
