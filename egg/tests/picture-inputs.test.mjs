import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {needsFloat,asFloat,floatInputs,inputGate,awaitsUpload} from '../web/picture-inputs.js'
import {createPreparation} from '../web/picture-prepare.js'

const body=()=>{
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3))
  g.setAttribute('skinIndex',new T.BufferAttribute(new Uint16Array([0,1,2,65535,7,7,7,7,300,0,0,0]),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(new Uint16Array(12),4,true))
  return g
}

test('only plain bytes and shorts that feed a float input are replaced',()=>{
  const attr=(array,size=1,normalized=false)=>new T.BufferAttribute(array,size,normalized)
  for(const A of [Uint8Array,Int8Array,Uint16Array,Int16Array,Uint8ClampedArray])assert.equal(needsFloat(attr(new A(4))),true,A.name)
  assert.equal(needsFloat(attr(new Float32Array(4))),false)
  assert.equal(needsFloat(attr(new Uint8Array(4),4,true)),false,'colours keep their bytes')
  assert.equal(needsFloat(attr(new Uint32Array(4))),false,'Three hands these over as integers')
  assert.equal(needsFloat(attr(new Int32Array(4))),false)
  const whole=attr(new Uint16Array(4));whole.gpuType=T.IntType
  assert.equal(needsFloat(whole),false,'a true integer input')
  const mixed=new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Uint8Array(8),4),2,0)
  assert.equal(needsFloat(mixed),false)
  for(const nothing of [null,undefined,{}])assert.equal(needsFloat(nothing),false)
})

test('every value, the layout and the kind of attribute survive',()=>{
  const all=new Uint16Array(65536).map((_,i)=>i)
  const a=new T.BufferAttribute(all,4);a.name='bones';a.usage=T.DynamicDrawUsage
  const b=asFloat(a)
  assert.ok(b.array instanceof Float32Array)
  assert.equal(b.count,a.count);assert.equal(b.itemSize,4);assert.equal(b.normalized,false)
  assert.equal(b.name,'bones');assert.equal(b.usage,T.DynamicDrawUsage)
  for(let i=0;i<all.length;i++)if(b.array[i]!==i)assert.fail('value '+i)
  const signed=asFloat(new T.BufferAttribute(new Int16Array([-32768,-1,0,32767]),1))
  assert.deepEqual([...signed.array],[-32768,-1,0,32767])
  // Hair hands over a window into one shared array, once per strand.
  const shared=new Uint8Array([9,9,9,9,1,2,3,4,5,6,7,8])
  const fibre=new T.InstancedBufferAttribute(shared.subarray(4),4,false,2)
  const f=asFloat(fibre)
  assert.ok(f.isInstancedBufferAttribute);assert.equal(f.meshPerAttribute,2)
  assert.deepEqual([...f.array],[1,2,3,4,5,6,7,8])
  assert.equal(shared[4],1,'the source stays as it was')
  let called=0
  const told=new T.BufferAttribute(new Uint8Array(4),1).onUpload(()=>called++)
  asFloat(told).onUploadCallback()
  assert.equal(called,1)
})

test('a geometry is changed once, counted, and a draw-only view sees the same data',()=>{
  const g=body(),view=Object.create(g),count={bytes:0}
  const weights=g.attributes.skinWeight,place=g.attributes.position
  assert.equal(floatInputs(g,count),1)
  assert.ok(g.attributes.skinIndex.array instanceof Float32Array)
  assert.deepEqual([...g.attributes.skinIndex.array],[0,1,2,65535,7,7,7,7,300,0,0,0])
  assert.equal(g.attributes.skinWeight,weights);assert.equal(g.attributes.position,place)
  assert.equal(view.attributes.skinIndex,g.attributes.skinIndex)
  assert.equal(count.bytes,24)
  assert.equal(floatInputs(g,count),0);assert.equal(floatInputs(view,count),0)
  assert.equal(count.bytes,24)
  for(const nothing of [null,undefined,{},{attributes:{}}])assert.equal(floatInputs(nothing),0)
})

test('the draw gate asks once per geometry and again after its attributes were swapped',()=>{
  const count={bytes:0},changed=inputGate(count),g=body(),plain=new T.BoxGeometry()
  const upload=()=>g.attributes.skinIndex.onUploadCallback()
  assert.equal(changed(g),true);upload();assert.equal(changed(g),false)
  assert.equal(changed(plain),false);assert.equal(changed(plain),false)
  g.attributes={...g.attributes,skinIndex:new T.BufferAttribute(new Uint8Array(12),4)}
  assert.equal(changed(g),true);upload();assert.equal(changed(g),false)
  assert.equal(count.bytes,24+36)
})

function fake(){
  const compiled=[],drawn=[]
  const ctx={isContextLost:()=>true,createProgram(){},shaderSource(){}}
  const gl={getContext:()=>ctx,getRenderTarget:()=>null,setRenderTarget(){},
    extensions:{has:()=>true},info:{programs:[]},properties:{get:()=>({})},shadowMap:{enabled:true},
    compile(group){for(const o of group.children)compiled.push(o.geometry.attributes.skinIndex?.array.constructor.name);return new Set()},
    initTexture(){},render(){},renderBufferDirect(cam,scene,geometry){drawn.push(geometry)}}
  return {gl,compiled,drawn}
}

test('Three\'s own short and byte attributes become floats too, and only once',()=>{
  const g=new T.BufferGeometry()
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,1,2,65535],4))
  g.setAttribute('row',new T.Uint8BufferAttribute([7,8,9,10],1))
  assert.equal(floatInputs(g),2)
  assert.ok(g.attributes.skinIndex.array instanceof Float32Array)
  assert.deepEqual([...g.attributes.skinIndex.array],[0,1,2,65535])
  assert.deepEqual([...g.attributes.row.array],[7,8,9,10])
  assert.equal(floatInputs(g),0,'a second look finds nothing to do')
})

test('a draw waits until the graphics card has the replaced data',()=>{
  const g=body(),gate=inputGate()
  assert.equal(awaitsUpload(g),false,'nothing was replaced yet')
  assert.equal(gate(g),true)
  assert.equal(gate(g),true,'the same picture draws the geometry again for the shadow')
  let told=0
  const fresh=body(),first=fresh.attributes.skinIndex.onUpload(()=>told++)
  floatInputs(fresh)
  assert.notEqual(fresh.attributes.skinIndex,first)
  assert.equal(awaitsUpload(fresh),true,'data replaced during preparation is waited for as well')
  fresh.attributes.skinIndex.onUploadCallback()
  assert.equal(told,1,'whoever asked to hear of the upload still does')
  assert.equal(awaitsUpload(fresh),false)
  g.attributes.skinIndex.onUploadCallback()
  assert.equal(gate(g),false)
  // Somebody puts other data in its place: the old replacement will never be uploaded.
  const swapped=body();floatInputs(swapped)
  swapped.setAttribute('skinIndex',new T.BufferAttribute(new Float32Array(12),4))
  assert.equal(awaitsUpload(swapped),false)
  // An upload that never comes does not hide a thing for ever.
  const stuck=body();floatInputs(stuck)
  let waits=0
  while(awaitsUpload(stuck)&&waits<100)waits++
  assert.equal(waits,8)
  assert.equal(awaitsUpload(stuck),false)
})

test('preparation hands floats to the first link, in view and at idle, also without a context',async()=>{
  const {gl,compiled}=fake(),scene=new T.Scene()
  const near=new T.Mesh(body()),far=new T.Mesh(body())
  far.visible=false;scene.add(near,far)
  const prep=createPreparation(gl,{scene,prepareObject(){}},{passes:[]})
  try{
    prep.cover(true)
    await prep.prepare(scene,true)
    assert.deepEqual(compiled,['Float32Array'])
    assert.ok(far.geometry.attributes.skinIndex.array instanceof Uint16Array,'nothing out of view is touched early')
    prep.cover(false)
    for(let i=0;i<50&&compiled.length<2;i++)await new Promise(r=>setTimeout(r,5))
    assert.deepEqual(compiled,['Float32Array','Float32Array'])
    assert.equal(prep.info().floatBytes,48)
  }finally{prep.dispose()}
})

test('a geometry first met in a draw waits one picture, except for a photograph',()=>{
  const {gl,drawn}=fake(),scene=new T.Scene(),other=new T.Scene(),camera=new T.PerspectiveCamera()
  const direct=gl.renderBufferDirect
  const prep=createPreparation(gl,{scene},{passes:[]})
  try{
    const mesh=new T.Mesh(body()),g=mesh.geometry,old=g.attributes.skinIndex
    gl.renderBufferDirect(camera,other,g,mesh.material,mesh,null)
    assert.equal(drawn.length,0,'the new data is not uploaded yet')
    assert.notEqual(g.attributes.skinIndex,old)
    // The shadow and the picture draw the same geometry in one frame. Three uploads between frames.
    gl.renderBufferDirect(camera,other,g,mesh.material,mesh,null)
    assert.equal(drawn.length,0,'a second draw before the upload waits as well')
    g.attributes.skinIndex.onUploadCallback()
    gl.renderBufferDirect(camera,other,g,mesh.material,mesh,null)
    assert.deepEqual(drawn,[g])
    const plain=new T.Mesh(new T.BoxGeometry())
    gl.renderBufferDirect(camera,other,plain.geometry,plain.material,plain,null)
    assert.equal(drawn.length,2,'ordinary geometry never waits')
    // A photograph must be whole: it draws the data as it is.
    const late=new T.Mesh(body()),shorts=late.geometry.attributes.skinIndex
    prep.initial(scene,camera,{width:8,height:8})
    gl.renderBufferDirect(camera,other,late.geometry,late.material,late,null)
    assert.equal(drawn.length,3);assert.equal(late.geometry.attributes.skinIndex,shorts)
  }finally{prep.dispose()}
  assert.equal(gl.renderBufferDirect,direct)
})

// Three's order of work in one render call, as in three.module.min.js r180: the scene is walked and
// every visible geometry is looked at once (WebGLObjects.update, at most once per frame number, which
// uploads new attributes and tells them so), then the frame number rises, then each shadow looks again
// and draws, then the picture draws. WebGLRenderer.renderBufferDirect itself uploads nothing: it binds
// what WebGLAttributes already holds and leaves an attribute it does not know unbound.
function threeOrder(gl,{shadows=2}={}){
  const onCard=new WeakSet(),looked=new WeakMap(),info=gl.info.render={frame:0}
  const look=g=>{
    if(looked.get(g)===info.frame)return
    looked.set(g,info.frame)
    for(const a of Object.values(g.attributes))if(!onCard.has(a)){onCard.add(a);a.onUploadCallback()}
  }
  const unbound=[]
  const real=gl.renderBufferDirect
  gl.renderBufferDirect=function(cam,scene,g){
    for(const a of Object.values(g.attributes))if(!onCard.has(a))unbound.push(a.name||'input')
    return real.apply(this,arguments)
  }
  // `inView` false: a thing that only the shadow pass draws.
  const render=(things,camera,scene)=>{
    for(const t of things)if(t.inView!==false)look(t.mesh.geometry)
    info.frame++
    for(let s=0;s<shadows;s++)for(const t of things){look(t.mesh.geometry);for(const group of t.groups||[null])gl.renderBufferDirect(camera,null,t.mesh.geometry,t.mesh.material,t.mesh,group)}
    for(const t of things)if(t.inView!==false)for(const group of t.groups||[null])gl.renderBufferDirect(camera,scene,t.mesh.geometry,t.mesh.material,t.mesh,group)
  }
  return {render,unbound,onCard}
}

test('with Three\'s order of work a geometry first met in a draw misses one render call, not eight draws',()=>{
  const {gl,drawn}=fake(),scene=new T.Scene(),other=new T.Scene(),camera=new T.PerspectiveCamera()
  // The wrapper of the preparation goes around the draw that checks what is bound, as in the studio.
  const three=threeOrder(gl)
  const prep=createPreparation(gl,{scene},{passes:[]})
  try{
    const seen=new T.Mesh(body()),shadowOnly=new T.Mesh(body()),parts=new T.Mesh(body()),plain=new T.Mesh(new T.BoxGeometry())
    const groups=[0,1,2,3,4].map(materialIndex=>({materialIndex}))
    const things=[{mesh:seen},{mesh:shadowOnly,inView:false},{mesh:parts,groups},{mesh:plain}]
    const count=g=>drawn.filter(d=>d===g).length
    three.render(things,camera,other)
    // Two shadows and the picture. The shorts were uploaded by the look, then replaced inside the first draw.
    assert.equal(count(seen.geometry),0,'held for the rest of the render call that replaced the data')
    assert.equal(count(shadowOnly.geometry),0)
    assert.equal(count(parts.geometry),0,'fifteen draws of one geometry in one render call are all held')
    assert.equal(count(plain.geometry),3,'ordinary geometry never waits')
    assert.ok(seen.geometry.attributes.skinIndex.array instanceof Float32Array)
    assert.equal(three.onCard.has(seen.geometry.attributes.skinIndex),false)
    three.render(things,camera,other)
    assert.equal(count(seen.geometry),3,'whole in the next render call: both shadows and the picture')
    assert.equal(count(shadowOnly.geometry),2,'a thing only the shadow pass draws is uploaded by that pass')
    assert.equal(count(parts.geometry),15,'more draws in one call than the patience has pictures')
    three.render(things,camera,other)
    assert.equal(count(seen.geometry),6)
    assert.deepEqual(three.unbound,[],'nothing was ever drawn with an input that is not on the card')
  }finally{prep.dispose()}
})

test('the patience for an upload that never comes is counted in render calls when the renderer numbers them',()=>{
  const stuck=body();floatInputs(stuck)
  let draws=0
  for(let picture=1;picture<=8;picture++)for(let i=0;i<5;i++)if(awaitsUpload(stuck,8,picture))draws++
  assert.equal(draws,40,'eight render calls, however many draws each has')
  assert.equal(awaitsUpload(stuck,8,9),false,'then the thing is drawn the old way')
  assert.equal(awaitsUpload(stuck,8,9),false)
})

test('a body is measured during preparation, in steps, and its draw copies use that measure',async()=>{
  const seen=[]
  const {gl}=fake(),scene=new T.Scene(),n=300000
  gl.compile=group=>{for(const o of group.children)seen.push(o.boundingSphere);return new Set()}
  const g=new T.BufferGeometry(),bone=new T.Bone()
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(3*n).map((_,i)=>Math.sin(i*i)),3))
  g.setAttribute('skinWeight',new T.BufferAttribute(new Float32Array(4*n).map((_,i)=>i%4?0:1),4))
  g.setAttribute('skinIndex',new T.BufferAttribute(new Uint16Array(4*n),4))
  const mesh=new T.SkinnedMesh(g,new T.MeshBasicMaterial())
  mesh.add(bone);mesh.bind(new T.Skeleton([bone]));bone.position.y=.3;scene.add(mesh);scene.updateMatrixWorld(true)
  const own=new T.SkinnedMesh(g,mesh.material);own.bind(mesh.skeleton,mesh.bindMatrix);own.updateMatrixWorld(true);own.computeBoundingSphere()
  let whole=0,vertices=0
  mesh.computeBoundingSphere=()=>{whole++}
  const place=mesh.getVertexPosition
  mesh.getVertexPosition=function(i,v){vertices++;return place.call(this,i,v)}
  assert.equal(mesh.boundingSphere,null)
  const prep=createPreparation(gl,{scene,prepareObject(){}},{passes:[]})
  try{
    let turns=0,done=false
    const count=()=>{if(!done){turns++;setImmediate(count)}}
    setImmediate(count)
    await prep.prepare(mesh);done=true
    assert.ok(turns>2,'the page gets its turn in between: '+turns)
    assert.equal(whole,0);assert.equal(vertices,n)
    assert.deepEqual(mesh.boundingSphere,own.boundingSphere,'the measure Three would have taken')
    assert.ok(seen.length&&seen.every(s=>s===mesh.boundingSphere),'no copy measures the body again')
    // Known already: a second preparation reads no vertex.
    await prep.prepare(scene)
    assert.equal(vertices,n)
  }finally{prep.dispose()}
})

test('garments and hair hand floats to the graphics card from the start',async()=>{
  const {readFileSync}=await import('node:fs')
  for(const file of ['wardrobe.js','hair.js']){
    const source=readFileSync(new URL('../web/'+file,import.meta.url),'utf8')
    assert.match(source,/floatInputs\(geo\)/,file)
  }
})

test('a photo waits for its shader, and a closed dressing room ends the wait',async()=>{
  const {whenLinked}=await import('../web/wearpanel.js')
  const materials=new Set([{},{}]),programs=new Map([...materials].map(m=>[m,{currentProgram:{done:false,isReady(){return this.done}}}]))
  const renderer={properties:{get:m=>programs.get(m)}}
  let closed=false,over=false
  const rest=()=>new Promise(r=>setTimeout(r,35))
  const first=whenLinked(renderer,materials,()=>closed).then(()=>{over=true})
  for(const p of programs.values()){await rest();assert.equal(over,false);p.currentProgram.done=true}
  await first
  for(const p of programs.values())p.currentProgram.done=false
  over=false
  const second=whenLinked(renderer,materials,()=>closed).then(()=>{over=true})
  await rest();assert.equal(over,false)
  closed=true;for(const m of materials)programs.set(m,{})
  await second
})
