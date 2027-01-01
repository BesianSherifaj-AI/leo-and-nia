// Exercise both published outfits with the production loaders and simulation.
// Replace transport and bitmap decoding only. No GPU, browser or saved game.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createBodies} from '../web/bodies.js'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {Color,Group,PerspectiveCamera,ShaderLib} from '../web/vendor/three.module.min.js'
import {startPeople} from '../web/picture-start.js'
import {status} from '../web/__ln_preview.mjs'
import {floatInputs} from '../web/picture-inputs.js'
import {god} from '../web/god.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
const headers={'X-Room-Key':'test-host-only'}

function offline(t,fail=false,viewer=false){
  const seen=[]
  t.mock.method(globalThis,'fetch',async (r,options)=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    const file=url.pathname.split('/').pop()
    if(!viewer&&!file.startsWith('__ln_'))assert.doesNotMatch(file,/\.glb(?:\.|$)/)
    if(/^__ln_\w+\.glb$/.test(file)){
      assert.equal(options.headers,headers)
      assert.equal(options.redirect,'error')
      assert.equal(options.mode,'same-origin')
      seen.push(file)
      if(typeof fail==='function'?fail():fail)return new Response(null,{status:403})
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
  // As the picture does it: plain bytes become floats inside the preparation.
  const prepare=async o=>o.traverse(m=>floatInputs(m.geometry))
  const bodies=people(scene,prepare,headers)
  const actors=['Leo','Nia'],avatars=actors.map(()=>({root:new Group()}))
  try{
    for(const name of actors){
      assert.equal((await bodies.wear(name,{})).error,null)
      const state=status()[name.toLowerCase()]
      assert.equal(state?.status,'attached')
      assert.equal(state.prepared,true)
    }
    assert.deepEqual(seen.toSorted(),['__ln_leo.glb','__ln_nia.glb'])
    const outfits=[]
    scene.traverse(node=>{if(node.material?.name==='Studio outfit')outfits.push(node)})
    assert.equal(outfits.length,2)
    for(const root of scene.children){
      const bones=[],meshes=[]
      root.traverse(o=>{if(o.isBone)bones.push(o);if(o.isMesh)meshes.push(o)})
      assert.equal(bones.length,55)
      assert.equal(meshes.length,4)
      assert.equal(new Set(meshes.map(m=>m.skeleton)).size,1)
      assert.equal(meshes[0].skeleton.bones.length,53)
      assert.ok(meshes[0].skeleton.bones.every(slot=>!slot.isBone))
    }
    // No input is left that makes the first draw build a shader again, and only the joint IDs
    // take more room: the numbers of the moving face stay shorts.
    for(const m of outfits.flatMap(o=>o.parent.children.filter(m=>m.isSkinnedMesh))){
      assert.equal(floatInputs(m.geometry),0)
      const list=m.geometry.attributes
      assert.ok(list.skinIndex.array instanceof Float32Array)
      for(const key of ['lnAt0','lnAt1','lnBy0','lnBy1','lnLid'])if(!outfits.includes(m))assert.equal(list[key].array.BYTES_PER_ELEMENT,2)
    }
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
    const camera=new PerspectiveCamera(),otherView=new PerspectiveCamera()
    const renderer={info:{render:{calls:0}}}
    const meshes=outfits.map(outfit=>outfit.parent.children.filter(m=>m.isSkinnedMesh))
    const indices=m=>m.geometry.index.count
    const draw=(m,cam)=>{
      m.onBeforeRender(renderer,scene,cam,m.geometry,m.material,null)
      try{return Math.min(m.geometry.drawRange.count,indices(m))}
      finally{m.onAfterRender(renderer,scene,cam,m.geometry,m.material,null)}
    }
    for(const [i,name] of actors.entries()){
      assert.equal(bodies.ready(name,true),true)
      const [outfit,skin,features,hair]=meshes[i]
      const {skinIndex:j,skinWeight:w,position:p}=skin.geometry.attributes
      const bone=skin.skeleton.bones.findIndex(b=>b.userData.profileName==='Head')
      const head=new Uint8Array(w.count)
      for(let v=0;v<w.count;v++){
        let sum=0
        for(let k=0;k<4;k++)if(j.getComponent(v,k)===bone)sum+=w.getComponent(v,k)
        head[v]=sum>=.5
      }
      let headTriangles=0,bodyTriangles=0,headLow=Infinity,bodyTop=-Infinity
      const index=skin.geometry.index.array
      for(let k=0;k<index.length;k+=3){
        const a=index[k],b=index[k+1],c=index[k+2]
        if(head[a]&&head[b]&&head[c]){
          headTriangles++;headLow=Math.min(headLow,p.getY(a),p.getY(b),p.getY(c))
        }else{
          bodyTriangles++;bodyTop=Math.max(bodyTop,p.getY(a),p.getY(b),p.getY(c))
        }
      }
      t.diagnostic(name+': '+headTriangles+' head and '+bodyTriangles+' body skin triangles; head starts at '+headLow.toFixed(3)+' m, body ends at '+bodyTop.toFixed(3)+' m')
      assert.ok(headTriangles&&bodyTriangles)
      bodies.view(name,avatars[i],camera,{head:false,many:2})
      scene.updateMatrixWorld(true)
      assert.equal(status()[name.toLowerCase()].status,'attached')
      assert.ok(outfit.parent.visible)
      assert.deepEqual(meshes[i].map(m=>draw(m,camera)),[indices(outfit),bodyTriangles*3,0,0])
      for(let k=0;k<index.length;k+=3)
        assert.equal(Boolean(head[index[k]]&&head[index[k+1]]&&head[index[k+2]]),k>=bodyTriangles*3)
      assert.deepEqual(meshes[i].map(m=>draw(m,otherView)),[outfit,skin,features,hair].map(indices))
      assert.deepEqual(meshes[1-i].map(m=>draw(m,camera)),meshes[1-i].map(indices))
      bodies.view(name,avatars[i],camera,{head:true,many:2})
      assert.deepEqual(meshes[i].map(m=>draw(m,camera)),meshes[i].map(indices))
    }
  }finally{for(const name of actors)bodies.drop(name)}
  for(const state of Object.values(status()))assert.equal(state.status,'disposed')
})

test('a private file failure offers retry without preparing or showing a substitute',async t=>{
  let retry,attempts=0
  const seen=offline(t,()=>!attempts++),scene=new Group(),prepared=[]
  const bodies=createBodies(scene,{prepare:async root=>prepared.push(root),studioHeaders:()=>headers,
    onLoad(name,error,again){if(error)retry=again}})
  try{
    const result=await bodies.wear('Leo',{})
    assert.equal(result.loaded,false)
    assert.equal(result.error.name,'BodyLoadError')
    assert.equal(scene.children.length,0)
    assert.equal(prepared.length,0)
    assert.ok((await retry()).loaded)
    assert.equal(scene.children.length,1)
    assert.equal(seen.length,2)
    const outfit=scene.getObjectByProperty('isSkinnedMesh',true)
    outfit.material.opacity=0
    scene.updateMatrixWorld(true)
    await Promise.resolve()
    assert.equal(scene.children.length,0)
    assert.match(bodies.report('Leo').error.message,/invalid/)
  }finally{bodies.dispose()}
})

test('a viewer without Studio access never requests a private file',async t=>{
  const seen=offline(t,false,true),bodies=createBodies(new Group(),{quality:'low',studioHeaders:()=>null})
  try{
    assert.ok((await bodies.wear('Leo',{})).loaded)
    assert.equal(seen.length,0)
  }finally{bodies.dispose()}
})

test('timeout aborts the request and leaves no resident in the scene',async t=>{
  const scene=new Group(),bodies=createBodies(scene,{prepare:async()=>{},studioHeaders:()=>headers,loadLimit:60})
  let signal
  t.mock.method(globalThis,'fetch',async (r,options)=>{
    const url=new URL(r.url||r)
    if(url.pathname.endsWith('/__ln_leo.glb')){
      signal=options.signal
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('gone')),{once:true}))
    }
    return new Response(await readFile(url))
  })
  try{
    const result=await bodies.wear('Leo',{})
    assert.match(result.error.message,/timed out/)
    assert.ok(signal.aborted)
    assert.equal(scene.children.length,0)
    assert.equal(bodies.ready('Leo'),false)
  }finally{bodies.dispose()}
})

test('the base rig stays out of the picture while the detailed body loads, and leaving cancels the request',async t=>{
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
    assert.equal(bodies.report('Leo').loaded,false)
    const s=createWorld()
    tick(s,1/60)
    const simple={root:new Group()};simple.root.add(new Group())
    bodies.update('Leo',s.people.Leo,simple,{on:true,t:s.time,dt:1/60,alive:true,s})
    scene.updateMatrixWorld(true)
    // Neither the base rig nor the simple figure is drawn: the resident appears with the detailed body.
    assert.equal(bodies.ready('Leo'),false)
    assert.equal(scene.children.length,0)
    assert.equal(bodies.drawnRoot('Leo',simple.root),null)
    assert.ok(simple.root.children[0].layers.mask!==1)
    bodies.drop('Leo')
    assert.ok(signal.aborted)
    await pending
    assert.equal(scene.children.length,0)
  }finally{bodies.dispose()}
})
