import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {programGuard} from '../web/picture-guard.js'
import {createPreparation,variant} from '../web/picture-prepare.js'
import {curtain,streak,uncovered} from '../web/curtain.js'
import {viewport} from '../web/picture-tasks.js'
import {governor} from '../web/picture.js'
import {eyeStart} from '../web/picture-eyes.js'
import {wearCoverage} from '../web/wearCoverage.js'

test('a draw cannot link, retries once, then queues work and eventually fails open',()=>{
  let links=0,queued=0,pending=false
  const create=()=>++links,ctx={createProgram:create},m={name:'Shirt'}
  const guard=programGuard(ctx,()=>{if(pending)return false;pending=true;queued++;return true})
  const draw=(fn=createLink)=>guard.draw(fn,null,null,null,null,m,{},null)
  function createLink(){return ctx.createProgram()}
  assert.equal(draw(),1)
  guard.begin()
  let changed=true
  assert.equal(draw(()=>{if(changed){changed=false;return createLink()}return 'old'}),'old')
  assert.equal(links,1)
  assert.throws(()=>draw(()=>{throw Error('real fault')}),/real fault/)
  for(let i=1;i<=3;i++){
    pending=false
    assert.equal(draw(),undefined)
    for(let j=0;j<20&&i<3;j++)assert.equal(draw(),undefined)
    assert.equal(queued,i);assert.equal(links,1)
  }
  pending=false
  assert.equal(draw(),2)
  assert.deepEqual(guard.late,['Shirt'])
  assert.equal(guard.count,1)
  guard.end()
  assert.equal(draw(),3)
  guard.dispose()
  assert.equal(ctx.createProgram,create)
})

test('covered startup does not draw the early world or wait for a disposed material',async()=>{
  let renders=0,compiled=0,rt=null
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const ctx={isContextLost:()=>true,createProgram(){},shaderSource(){}}
  const gl={getContext:()=>ctx,getRenderTarget:()=>rt,setRenderTarget:t=>{rt=t},
    extensions:{has:()=>true},info:{programs:[]},shadowMap:{enabled:true},
    properties:{get:()=>({})},compile(group){compiled++;return new Set(group.children.map(o=>o.material))},
    render(){renders++},renderBufferDirect(){}}
  const pass={mesh:new T.Mesh(),camera}
  const prep=createPreparation(gl,{scene,mixer:pass},{passes:[pass]})
  try{
    prep.cover(true)
    gl.render(scene,camera)
    for(let i=0;i<30;i++)assert.equal(prep.initial(scene,camera),true)
    assert.equal(renders,0)
    await prep.settled()
    // The final pass is prepared for the screen and for a render target, which a resident's eye capture
    // draws into. In this fixture the mixer and the final pass are the same object, so both count twice.
    assert.equal(compiled,4)
    assert.equal(prep.initial(scene,camera),true)
    prep.complete(true)
    assert.equal(prep.initial(scene,camera),false)
    assert.equal(renders,0);assert.equal(rt,null)
  }finally{prep.dispose()}
  const lab=createPreparation(gl,{scene,mixer:pass},{passes:[]})
  try{assert.equal(lab.initial(scene,camera),true);assert.equal(renders,1)}
  finally{lab.dispose()}
})

test('a concealed tier links at idle and only uploads when requested',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),compiled=[],uploaded=[]
  const near=new T.Mesh(),far=new T.Mesh()
  const maps=[near,far].map(mesh=>mesh.material.map=new T.DataTexture(new Uint8Array(4),1,1))
  for(const map of maps)map.needsUpdate=true
  far.visible=false
  scene.add(near,far)
  const ctx={isContextLost:()=>true,createProgram(){},shaderSource(){}}
  const gl={getContext:()=>ctx,getRenderTarget:()=>null,setRenderTarget(){},
    extensions:{has:()=>true},info:{programs:[]},properties:{get:()=>({})},
    compile(group){compiled.push(...group.children.map(o=>o.geometry));return new Set()},
    initTexture(map){uploaded.push(map)},render(){},renderBufferDirect(){}}
  const prep=createPreparation(gl,{scene,prepareObject(){}},{passes:[]})
  try{
    prep.cover(true)
    await prep.prepare(scene,true)
    assert.deepEqual(compiled,[near.geometry])
    assert.deepEqual(uploaded,[maps[0]])
    prep.cover(false)
    for(let i=0;i<50&&!compiled.includes(far.geometry);i++)await new Promise(r=>setTimeout(r,5))
    assert.ok(compiled.includes(far.geometry))
    assert.deepEqual(uploaded,[maps[0]])
    far.visible=true
    await prep.prepare(far)
    assert.deepEqual(uploaded,maps)
  }finally{prep.dispose()}
})

test('a slow frame, a gap or an incomplete frame breaks the opening streak',()=>{
  const slowStream=streak(10)
  assert.deepEqual([100,200,300].map(t=>slowStream(10,true,t)),[false,false,true])
  const quick=streak()
  for(const [t,ms,ok] of [[0,14,true],[16,7,true],[32,62,true],[110,9,true],[126,6,true],
    [142,11,false],[158,10,true],[174,9,true],[301,9,true],[317,9,true]])assert.equal(quick(ms,ok,t),false)
  assert.equal(quick(8,true,333),true)
})

test('the preview stays gated through world readiness, dressing, three pictures and fade',async()=>{
  let gate,world,removed=false
  const doc=globalThis.document,el=()=>({style:{},children:[],append(...nodes){this.children.push(...nodes)},
    setAttribute(){},remove(){removed=true}})
  globalThis.document={createElement:el}
  const place=el(),people=new Set(),s={people:{Leo:{},Nia:{},You:{away:true}}}
  try{
    const scene={picture:{cover(value){gate=value}},bodyReady:n=>people.has(n),ready:new Promise(r=>{world=r})}
    const done=curtain(scene,()=>s,place)
    assert.equal(done,uncovered())
    await Promise.resolve()
    assert.equal(gate.check({done:3,total:9}),false)
    assert.equal(place.children[0].children[2].textContent,'Materials 3 of 9')
    people.add('Leo');world();await Promise.resolve()
    assert.equal(gate.check({done:9,total:9}),false)
    people.add('Nia')
    assert.equal(gate.check({done:9,total:9}),true)
    gate.frame(5,true);gate.frame(5,true)
    assert.equal(place.children[0].style.opacity,undefined)
    gate.frame(6,true)
    assert.equal(removed,false)
    await done
    assert.equal(removed,true);assert.equal(gate,null)
  }finally{gate?.dispose();if(doc)globalThis.document=doc;else delete globalThis.document}
})

test('manual sleep, hidden tabs and zero width compose and wake only with the newest state',()=>{
  let listener,resize,closed=false
  const old=globalThis.ResizeObserver
  globalThis.ResizeObserver=class {
    constructor(fn){resize=(width,height)=>fn([{contentRect:{width,height}}])}
    observe(){} disconnect(){closed=true}
  }
  const doc={hidden:false,addEventListener(k,fn){listener=fn},removeEventListener(k,fn){assert.equal(listener,fn);listener=null}}
  const frames=[],port=viewport({ownerDocument:doc,clientWidth:300,clientHeight:200},(...a)=>frames.push(a))
  try{
    assert.equal(port.frame(1,'Orbit'),true)
    port.sleep(true);doc.hidden=true;listener();resize(0,200)
    for(let i=2;i<=100;i++)assert.equal(port.frame(i,'Live'),false)
    port.sleep(false);doc.hidden=false;listener()
    assert.deepEqual(frames,[])
    resize(331,201);resize(331,201)
    assert.deepEqual(frames,[[100,'Live']])
    assert.equal(port.asleep,false)
    assert.deepEqual(port.size,{width:331,height:201})
  }finally{port.dispose();if(old)globalThis.ResizeObserver=old;else delete globalThis.ResizeObserver}
  assert.equal(closed,true);assert.equal(listener,null)
})

test('engine starts once at studio reveal, alone at six seconds, or by twenty',()=>{
  for(const mode of ['alone','ready','stalled','shutdown']){
    const jobs=new Map(),timers={setTimeout(fn,t){jobs.set(t,fn);return t},clearTimeout(t){jobs.delete(t)}}
    let starts=0
    const gate=eyeStart(()=>starts++,timers)
    if(mode!=='alone')gate.studio(false)
    if(mode==='shutdown')gate.dispose()
    jobs.get(6000)?.()
    assert.equal(starts,Number(mode==='alone'))
    if(mode==='ready'){gate.studio(true);gate.studio(true);assert.equal(starts,1)}
    jobs.get(20000)?.()
    assert.equal(starts,Number(mode!=='shutdown'));assert.equal(jobs.size,0)
  }
})

test('covered time and the three post-cut spikes are outside the governor sample',()=>{
  let now=0
  const g=governor('high',()=>now)
  g.cover(true)
  for(let i=0;i<200;i++){now+=55;g.measure(50)}
  g.cover(false)
  for(let i=0;i<29;i++){now+=100;g.measure(50)}
  now+=101;g.view()
  for(let i=0;i<3;i++)g.measure(90)
  for(let i=0;i<9;i++)g.measure(15)
  assert.equal(g.tier,'high')
  g.measure(15);assert.equal(g.tier,'medium')
  g.measure(1);now+=4999;g.measure(1);assert.equal(g.tier,'medium')
  now++;g.measure(1);assert.equal(g.tier,'high')
})

test('the soft tissue hook keeps one shirt opening, and oak needs both instance variants',()=>{
  const geometry=new T.BufferGeometry(),m=new T.MeshPhysicalMaterial()
  geometry.setAttribute('wearZone',new T.BufferAttribute(new Float32Array(2),2))
  const o=new T.Mesh(geometry,m)
  const coverage=wearCoverage([{role:'shirt',o}],{bones:[]},'leo')
  coverage.refresh()
  const key=m.customProgramCacheKey(),compile=m.onBeforeCompile
  m.onBeforeCompile=(...args)=>compile.apply(m,args)
  m.customProgramCacheKey=()=>key+'-soft1'
  for(let i=0;i<100;i++)coverage.refresh()
  assert.equal(m.customProgramCacheKey(),key+'-soft1')
  assert.notEqual(variant(o,m),variant(new T.InstancedMesh(geometry,m,1),m))
  coverage.dispose()
})
