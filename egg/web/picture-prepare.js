// Queue links before any use of their uniforms. Compile only leaves. Giving
// compileAsync the scene twice counts every lamp twice on some Three versions.
import * as T from './vendor/three.module.min.js'
import {litRender} from './light.js'
import {createPaint} from './picture-paint.js'
import {createShapes} from './picture-shapes.js'
import {programGuard} from './picture-guard.js'
import {createIdle} from './picture-idle.js'
import {frameUploads,nextTask} from './picture-tasks.js'
import {floatInputs,inputGate} from './picture-inputs.js'

const clock=()=>performance.now(),yieldTask=()=>new Promise(resolve=>setTimeout(resolve,4))
const maps=['map','normalMap','alphaMap','emissiveMap','roughnessMap','metalnessMap','aoMap','bumpMap']
// Three expands every optional physical feature before handing text to
// WebGL. Keep the preprocessor's else clauses. Only remove code for flags
// which are absent from the complete source, including material callbacks.
export function compactShader(src){
  if(src.length<24000||!src.includes('#define STANDARD'))return src
  const flags=new Set()
  for(const d of src.matchAll(/^\s*#define\s+(\w+)/gm))flags.add(d[1])
  const out=[]
  let drop=0
  for(const line of src.split('\n')){
    const s=line.trim()
    if(!s||s.startsWith('//'))continue
    if(s[0]==='#'){
      if(drop){
        if(/^#if/.test(s))drop++
        else if(s.startsWith('#endif'))drop--
        else if(drop===1&&/^#el/.test(s))drop=0
        if(drop)continue
      }else{
        const m=/^#if(?:def\s+|\s+defined\(\s*)(USE_\w+|ENVMAP_\w+|PHYSICAL|DOUBLE_SIDED|OPAQUE)\s*\)?$/.exec(s)
        if(m&&!flags.has(m[1])||/^#if\s+\(?\s*0\s*>\s*0\s*\)?$/.test(s))drop=1
      }
    }
    if(!drop||s.startsWith('#if'))out.push(s)
  }
  return out.join('\n').replace(/^#if[^\n]*\n#endif\n/gm,'')
}
const leaf=(o,m)=>{
  const q=Object.create(o)
  q.material=m;q.children=[];q.visible=true;q.frustumCulled=false;q.layers=new T.Layers()
  q.matrixAutoUpdate=false;q.matrixWorldAutoUpdate=false
  return q
}
// A far mesh often shares its face material with the near mesh, but has
// no morph texture. Three links a different vertex shader in that case.
export function variant(o,m){
  if(m.isRawShaderMaterial)return 0
  const a=o.geometry.morphAttributes
  return (o.isInstancedMesh?o.instanceColor?2:1:0)+(o.isSkinnedMesh?4:0)+
    (a.normal?8:0)+(a.position?.length||0)*16
}

// Three's shadow pass copies these from the drawn material just before it draws.
// Without them the shadow of every sleeve and collar links a second time, in the middle of a frame.
const casting={[T.FrontSide]:T.BackSide,[T.BackSide]:T.FrontSide,[T.DoubleSide]:T.DoubleSide}
export function castAs(d,m){
  if(!d?.isMeshDepthMaterial)return d
  d.side=m.shadowSide??casting[m.side]
  d.alphaMap=m.alphaMap;d.alphaTest=m.alphaToCoverage?.5:m.alphaTest;d.map=m.map
  return d
}

export function createPreparation(gl,light,post,eyes=false){
  const paint=createPaint(light.dark),shapes=createShapes(gl),direct=gl.renderBufferDirect,render=gl.render
  const ctx=gl.getContext(),shaderSource=ctx.shaderSource
  ctx.shaderSource=function(shader,src){return shaderSource.call(this,shader,compactShader(src))}
  const mounting=new WeakMap(),waiting=new WeakSet(),jobs=new Set(),queued=new WeakMap(),ready=new WeakMap(),deferred=new Set(),textures=new WeakMap(),linked=new WeakMap()
  const uploadFrames=frameUploads(eyes?null:undefined,undefined,()=>covered)
  // Glass draws what is behind it at a fraction of this size, which must not become zero.
  const tmp=new T.WebGLRenderTarget(8,8,{type:gl.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
  const empty=new T.Scene(),upload=new T.Scene(),camera=new T.PerspectiveCamera()
  const parallel=gl.extensions.has('KHR_parallel_shader_compile')
  let started=false,primed=false,disposed=false,early=false,uploading=false,scheduled=false
  let covered=false,idle,delay,complete=false
  const budget=()=>covered?10:2
  const originals=new WeakMap()
  const guard=programGuard(ctx,o=>later(originals.get(o)||o))
  // Bone numbers and the like as floats, so that no first draw builds its vertex shader again.
  const floats={bytes:0},changedInputs=inputGate(floats,()=>gl.info?.render?.frame)
  let drawing=false
  function begin(){drawing=true;if(primed)guard.begin()}
  function end(){guard.end();drawing=false}
  // Mirrors can render independently of the main camera during scene sync.
  gl.render=function(scene,camera){
    if(uploading||drawing||early)return render.call(gl,scene,camera)
    if(covered)return
    begin()
    try{return render.call(gl,scene,camera)}finally{end()}
  }
  const prepared=new WeakSet(),failed=new WeakMap()
  let buffersOnly=false
  let maxSlice=0,maxLink=0,maxInspect=0,maxUpload=0,linksMs=0,first=0,full=0,uploads=0
  // KHR reports shader completion, but reading uniforms can still flush
  // unrelated uploads queued on the same context. Let the GPU drain first.
  async function drain(){
    if(disposed||ctx.isContextLost())return
    const sync=ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE,0)
    if(!sync)return
    try{
      ctx.flush()
      while(!disposed&&!ctx.isContextLost()&&ctx.clientWaitSync(sync,0,0)===ctx.TIMEOUT_EXPIRED)await yieldTask()
    }finally{ctx.deleteSync(sync)}
  }
  // Three owns the sampler and storage. For drawn maps and glTF bitmaps,
  // submit at most 512 KiB of rows per call, preserving the source pixels.
  async function bitmap(map,pause){
    const img=map.image,w=img.width,h=img.height
    const handle=gl.properties.get(map)
    if(!map.version||handle.__version===map.version)return
    const paint=map.userData.paintSource&&img.getContext?.('2d')
    const raw=map.isDataTexture&&img.data&&map.format===T.RGBAFormat&&
      [T.HalfFloatType,T.FloatType,T.UnsignedByteType].includes(map.type)
    if(w*h<65536||!img.close&&!paint&&!raw||!raw&&map.type!==T.UnsignedByteType||
       map.format!==T.RGBAFormat||map.mipmaps.length||map.flipY&&!paint){
      gl.initTexture(map)
      return
    }
    map.source.dataReady=false
    try{gl.initTexture(map)}finally{map.source.dataReady=true}
    if(!handle.__webglTexture)return
    const rows=Math.max(1,Math.floor(131072/w/(raw?img.data.BYTES_PER_ELEMENT:1))),state=gl.state,unit=ctx.TEXTURE0,kind=ctx.TEXTURE_2D
    const version=map.version
    let began=clock()
    for(let y=0;y<h;y+=rows){
      if(disposed||!handle.__webglTexture||map.version!==version)return
      const n=Math.min(rows,h-y)
      state.activeTexture(unit);state.bindTexture(kind,handle.__webglTexture,unit)
      if(raw){
        const type=map.type===T.HalfFloatType?ctx.HALF_FLOAT:map.type===T.FloatType?ctx.FLOAT:ctx.UNSIGNED_BYTE
        ctx.pixelStorei(ctx.UNPACK_FLIP_Y_WEBGL,false)
        ctx.pixelStorei(ctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
        ctx.texSubImage2D(kind,0,0,y,w,n,ctx.RGBA,type,img.data,y*w*4)
      }else if(paint){
        const data=paint.getImageData(0,y,w,n).data
        ctx.pixelStorei(ctx.UNPACK_FLIP_Y_WEBGL,map.flipY)
        ctx.pixelStorei(ctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,map.premultiplyAlpha)
        ctx.texSubImage2D(kind,0,0,map.flipY?h-y-n:y,w,n,ctx.RGBA,ctx.UNSIGNED_BYTE,new Uint8Array(data.buffer))
      }else{
        ctx.pixelStorei(ctx.UNPACK_SKIP_ROWS,y)
        try{ctx.texSubImage2D(kind,0,0,y,w,n,ctx.RGBA,ctx.UNSIGNED_BYTE,img)}
        finally{ctx.pixelStorei(ctx.UNPACK_SKIP_ROWS,0)}
      }
      if(y+n===h){
        if(map.generateMipmaps)ctx.generateMipmap(kind)
        state.unbindTexture()
      }else if((y/rows)%3===2||clock()-began>1.6){await pause();began=clock()}
    }
  }
  function target(rt,fn){
    const prev=gl.getRenderTarget()
    try{gl.setRenderTarget(rt);return fn()}finally{gl.setRenderTarget(prev)}
  }
  async function preparePreview(scene,cam,rt){
    await nextTask()
    if(disposed||ctx.isContextLost())throw Error('Graphics context is unavailable')
    // Now, because a preview is drawn once and no part of it may wait for its data.
    scene.traverse(o=>floatInputs(o.geometry,floats))
    const programs=new Set()
    const compilePreview=dest=>target(dest,()=>{
      for(const m of gl.compile(scene,cam))for(const p of gl.properties.get(m).programs?.values()||[])programs.add(p)
    })
    compilePreview(rt)
    const transmissive=new Set()
    scene.traverseVisible(o=>{if(o.material?.transmission>0)transmissive.add(o.material)})
    if(transmissive.size){
      const transfer=new T.WebGLRenderTarget(1,1)
      transfer.texture.colorSpace=T.ColorManagement.workingColorSpace
      const tone=gl.toneMapping
      const doubleSided=[...transmissive].filter(m=>m.side===T.DoubleSide)
      try{
        gl.toneMapping=T.NoToneMapping;compilePreview(transfer)
        if(doubleSided.length){for(const m of doubleSided)m.side=T.BackSide;compilePreview(transfer)}
      }finally{for(const m of doubleSided)m.side=T.DoubleSide;gl.toneMapping=tone;transfer.dispose()}
    }
    for(const p of programs)while(p.program&&!p.isReady()){
      if(disposed||ctx.isContextLost())throw Error('Graphics context is unavailable')
      await yieldTask()
    }
    await drain()
    if(disposed||ctx.isContextLost())throw Error('Graphics context is unavailable')
    for(const p of programs)if(p.program){p.getUniforms();p.getAttributes()}
  }
  function renderPreview(scene,cam){
    let missed
    drawing=true;guard.begin(true)
    try{render.call(gl,scene,cam)}finally{missed=guard.end();drawing=false}
    if(missed)throw Error('A material program was not ready')
  }
  function compile(list,world,cam,rt=tmp){
    const group=new T.Group()
    group.children=list
    return target(rt,()=>litRender(()=>gl.compile(group,cam,world)))
  }
  async function warm(leaves,world,passes,programsOnly=false){
    const work=[],unique=new Map(),objects=new Set(),programs=new Set(),mapsSeen=new Set()
    const link=(list,scene,cam,rt)=>{
      const first=gl.info.programs.length,a=clock()
      const materials=compile(list,scene,cam,rt)
      // Three's compileAsync polls material.currentProgram. A retired
      // material loses that field while its driver job is still running.
      for(const m of materials){
        const {currentProgram:p,uniforms}=gl.properties.get(m)
        if(p)programs.add(p)
        // Custom skin, garment and deformation maps are passed as uniforms,
        // outside Three's standard material slots. Do not warm pose arrays here.
        if(!programsOnly&&uniforms)for(const key in uniforms){
          const map=uniforms[key].value
          if(map?.isTexture&&!map.isRenderTargetTexture&&!map.isDataArrayTexture&&
            !map.isCubeTexture&&!mapsSeen.has(map)&&map.image?.width){
            mapsSeen.add(map);work.push(map)
          }
        }
      }
      maxLink=Math.max(maxLink,clock()-a)
      for(let i=first;i<gl.info.programs.length;i++)programs.add(gl.info.programs[i])
    }
    let t=clock()
    const slice=async()=>{
      maxSlice=Math.max(maxSlice,clock()-t)
      await nextTask();t=clock()
    }
    if(passes){
      for(const p of [light.mixer,...post.passes]){
        if(p===post.passes.at(-1)&&!eyes)link([p.mesh],empty,p.camera,null)
        link([p.mesh],empty,p.camera,tmp)
        if(clock()-t>budget())await slice()
      }
    }
    // Shadows are drawn outside the scene, so their programs know no fog.
    // Three walks the target scene for lights once per compile call. Its
    // meshes have no part in that walk. Keep the exact active lights.
    const lamps=[]
    world.traverseVisible(o=>{if(o.isLight)lamps.push(o)})
    world=Object.create(world,{children:{value:lamps}})
    const dry=Object.create(world,{fog:{value:null}}),cast=[]
    const batch=[]
    function append(o,m,list=batch){
      if(!m)return
      const key=variant(o,m)
      let shapes=unique.get(m)
      if(!shapes)unique.set(m,shapes=new Set())
      if(shapes.has(key))return
      shapes.add(key);linked.set(m,m.customProgramCacheKey())
      list.push(leaf(o,m))
    }
    function dispatch(){
      if(batch.length)link(batch.splice(0),world,camera)
      if(cast.length)link(cast.splice(0),dry,camera)
    }
    for(const o of leaves){
      if(disposed)return
      floatInputs(o.geometry,floats)
      // Three measures a body for its drawing order when it first draws it: every vertex with all
      // its expressions and bones, and every body part in the same picture. Measured here in small
      // steps, a first look at somebody costs nothing. The copies below use this result.
      if(o.isSkinnedMesh&&o.boundingSphere===null&&o.skeleton){
        const sphere=new T.Sphere().makeEmpty(),v=new T.Vector3(),n=o.geometry.attributes.position.count
        for(let i=0;i<n;i++){
          if(!(i&255)&&clock()-t>budget()){
            await slice()
            if(disposed)return
          }
          sphere.expandByPoint(o.getVertexPosition(i,v))
        }
        o.boundingSphere??=sphere
      }
      const list=Array.isArray(o.material)?o.material:[o.material]
      for(const m of list){
        if(!m)continue
        if(!programsOnly)for(const k of maps){
          const map=m[k]
          if(map?.isTexture&&!map.isRenderTargetTexture&&!mapsSeen.has(map)&&map.image){
            mapsSeen.add(map);work.push(map)
          }
        }
        const depth=o.isMesh&&o.castShadow&&(paint.depth(o,m)||o.customDepthMaterial)
        const pose=o.isSkinnedMesh&&shapes.add(o,m,depth)
        const model=pose?pose.draw:o
        if(pose)originals.set(model,o)
        append(model,pose?model.material:paint.get(o,m))
        if(depth)append(model,castAs(model.customDepthMaterial,m),cast)
        if(!programsOnly&&o.geometry&&!objects.has(o.geometry)){
          objects.add(o.geometry)
          if(pose)work.push(pose)
          work.push(model)
        }
      }
      if(batch.length+cast.length>=2)dispatch()
      if(clock()-t>budget())await slice()
    }
    dispatch()
    // Idle leaves only need their links submitted. Awaiting and reflecting
    // one hidden batch here would hold up every other off-camera variant.
    // The first visible preparation polls these same handles before use.
    if(programsOnly)return
    const start=clock()
    // Do not fill the command buffer behind outstanding driver work.
    // A DOM texture upload can otherwise wait for an unrelated link.
    if(work.length){await drain();t=clock()}
    let bursts=0
    const pace=async()=>{
      await slice()
      if(++bursts%3===0){await drain();t=clock()}
    }
    for(const item of work){
      if(disposed)return
      if(item.fill){
        await item.fill(gl,pace,()=>disposed,uploadFrames.run)
        t=clock()
      }else if(item.isTexture){
        let upload=textures.get(item)
        if(!upload){
          upload=uploadFrames.run(async()=>{
            const began=t=clock()
            await bitmap(item,pace)
            maxUpload=Math.max(maxUpload,clock()-began)
            uploads++
          })
          textures.set(item,upload)
          upload.catch(()=>textures.delete(item))
        }
        await upload
        t=clock()
      }
    }
    // Poll the actual handles, including both instanced and ordinary oak.
    for(const p of programs)while(!disposed&&p.program&&!p.isReady()){
      if(ctx.isContextLost())throw Error('Graphics context lost during material preparation')
      await yieldTask()
    }
    if(programs.size)await drain()
    linksMs+=clock()-start
    if(disposed)return
    t=clock()
    // Force reflection into each program only after the completion fence.
    for(const p of programs){
      if(p.program){
        const a=clock()
        p.getUniforms();p.getAttributes()
        maxInspect=Math.max(maxInspect,clock()-a)
      }
      if(clock()-t>budget())await slice()
    }
    await nextTask()
    t=clock()
    // A zero-count offscreen draw still sets up Three's attribute and morph
    // textures. Use a separate scene so no visible transforms or parents change.
    for(const item of work){
      if(disposed)return
      if(!item.isMesh&&!item.isLine&&!item.isPoints)continue
      const d=item.customDepthMaterial
      const geo=item.geometry,old=geo.drawRange.count
      buffersOnly=d?.name!=='EggShadow'||!unique.has(d)
      const material=buffersOnly?(Array.isArray(item.material)?item.material[0]:item.material):d
      upload.children[0]=leaf(item,material)
      uploading=true
      try{
        geo.drawRange.count=0
        target(tmp,()=>gl.render(upload,camera))
      }finally{
        geo.drawRange.count=old;upload.children.length=0;uploading=buffersOnly=false
      }
      if(clock()-t>budget())await slice()
    }
    await drain()
    if(disposed)return
    for(const o of leaves)prepared.add(o)
    for(const [m,shapes] of unique){
      const prev=ready.get(m)
      if(prev)for(const key of shapes)prev.add(key)
      else ready.set(m,shapes)
    }
  }
  function startJob(leaves,root=false){
    // Submit expensive skin variants ahead of clothing and accessories.
    const skin=o=>o.isSkinnedMesh&&['Arms','Head','Neck','Scalp'].includes(o.material?.name)
    if(leaves.some(skin))leaves.sort((a,b)=>Number(skin(b))-Number(skin(a)))
    const p=warm(leaves,light.scene,root)
    jobs.add(p)
    p.then(()=>jobs.delete(p),()=>jobs.delete(p))
    return p
  }
  function prepare(object,visibleOnly=false){
    if(!object||disposed)return Promise.resolve()
    if(queued.has(object))return queued.get(object)
    light.prepareObject(object)
    const leaves=[]
    const visit=o=>{if(o.material&&o.geometry){floatInputs(o.geometry,floats);leaves.push(o)}}
    if(visibleOnly)object.traverseVisible(visit)
    else object.traverse(visit)
    const p=startJob(leaves)
    queued.set(object,p)
    for(const o of leaves)mounting.set(o,p)
    function reveal(){
      for(const o of leaves)if(mounting.get(o)===p)mounting.delete(o)
    }
    p.then(reveal,()=>{reveal();queued.delete(object)})
    return p
  }
  function later(o){
    if(waiting.has(o)||disposed)return false
    waiting.add(o);deferred.add(o)
    if(scheduled)return true
    scheduled=true
    delay=setTimeout(()=>{
      scheduled=false
      const batch=[...deferred];deferred.clear()
      if(!disposed)startJob(batch).catch(e=>{
        for(const item of batch)failed.set(item,(failed.get(item)||0)+1)
        console.warn('New material:',e.message)
      }).finally(()=>{for(const item of batch)waiting.delete(item)})
    },0)
    return true
  }
  gl.renderBufferDirect=function(cam,scene,geometry,m,o,group){
    // Replaced data is uploaded when Three next looks at the geometry: at the start of a render call, or in its shadow
    // pass, never in here (Three's renderBufferDirect only binds what is already on the card). Drawing before that would
    // leave the input unbound for good. So the thing misses the rest of this render call and is whole in the next.
    if(!force&&changedInputs(geometry))return
    if(buffersOnly||!force&&!uploading&&(mounting.has(o)||waiting.has(o)))return
    const wait=!force&&!uploading&&(failed.get(o)||0)<3
    if(primed&&wait&&(scene===light.scene||!scene&&m.isMeshDepthMaterial)&&!prepared.has(o)){later(o);return}
    if(early){
      if(!o.isMesh||o.isSkinnedMesh||o.userData.sky)return
      if(!m.color||m.transparent&&m.opacity<.55)return
      const p=paint.get(o,m,true)
      paint.bind(p,m,scene,true)
      return direct.call(gl,cam,scene,geometry,p,o,group)
    }
    const pose=o.isSkinnedMesh&&shapes.get(o)
    if(pose&&(m===pose.shadow||m===pose.source)){
      const proxy=pose.draw,material=m===pose.shadow?proxy.customDepthMaterial:proxy.material
      if(wait&&!ready.has(material)){later(o);return}
      if(m===pose.source)pose.update()
      return guard.draw(direct,gl,cam,scene,proxy.geometry,material,proxy,group)
    }
    if(!scene&&m.isMeshDepthMaterial&&o.isMesh){
      const source=Array.isArray(o.material)?o.material[group?.materialIndex||0]:o.material
      const d=source&&paint.depth(o,source)
      if(d){d.side=m.side;return guard.draw(direct,gl,cam,null,geometry,d,o,group)}
    }
    if(uploading||!scene||scene!==light.scene||m.isRawShaderMaterial)
      return guard.draw(direct,gl,cam,scene,geometry,m,o,group)
    const p=paint.get(o,m)
    if(primed&&wait&&!ready.get(p)?.has(variant(o,p))){
      later(o);return
    }
    if(p!==m)paint.bind(p,m,scene)
    return guard.draw(direct,gl,cam,scene,geometry,p,o,group)
  }
  // What a view would have to link before it can be drawn. Same rules as the draw below.
  // A finish that was changed after its preparation, such as cloth that began to move, counts as new.
  // Its version says nothing: Three raises that of double-sided glass with every frame.
  const linkedAs=(o,m)=>ready.get(m)?.has(variant(o,m))&&linked.get(m)===m.customProgramCacheKey()
  // A sampled view only waits for `programs`. A new shape with finished programs is uploaded while drawing.
  function missing(scene,camera,programs=false){
    const out=[]
    scene.traverseVisible(o=>{
      if(!o.material||!o.geometry||camera&&!o.layers.test(camera.layers))return
      if(!programs&&!prepared.has(o)){out.push(o);return}
      const pose=o.isSkinnedMesh&&shapes.get(o)
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m)continue
        const model=pose?pose.draw:o,p=pose?model.material:paint.get(o,m)
        const depth=o.isMesh&&o.castShadow&&(pose?model.customDepthMaterial:paint.depth(o,m)||o.customDepthMaterial)
        if(!linkedAs(model,p)||depth&&!linkedAs(model,depth)){out.push(o);return}
      }
    })
    return out
  }
  function linking(scene,camera){return !started||!primed||missing(scene,camera,true).length>0}
  // Eyes that open for the first time have a whole valley of programs to link. Drawing
  // at once would stop the simulation for as long as that takes. Returns nothing when
  // the view is complete, otherwise a promise. The world keeps running meanwhile.
  let focusing
  function focus(scene,camera){
    if(disposed||focusing)return focusing
    const leaves=missing(scene,camera)
    if(started&&primed&&!leaves.length)return
    const opening=!primed
    if(!started){started=true;first=clock()}
    return focusing=startJob(leaves,opening).then(()=>{if(opening){primed=true;full=clock()}}).finally(()=>{focusing=undefined})
  }
  let force=false
  function initial(scene,cam,dest){
    force=!!dest
    if(!started){
      started=true;first=clock()
      const leaves=[]
      scene.traverseVisible(o=>{if(o.material&&o.geometry)leaves.push(o)})
      nextTask().then(()=>{
        if(disposed)return
        startJob(leaves,true).then(()=>{primed=true;full=clock()},e=>{console.warn('Room prepare:',e.message);primed=true})
      })
    }
    if(covered&&!dest){
      if(!primed||!complete||jobs.size||scheduled)return true
      const extra=missing(scene,cam)
      if(extra.length){
        startJob(extra).catch(e=>console.warn('First view:',e.message))
        return true
      }
    }
    if(primed||dest)return false
    const shadows=gl.shadowMap.enabled
    early=true
    try{
      gl.shadowMap.enabled=false
      gl.render(scene,cam)
    }finally{gl.shadowMap.enabled=shadows;early=false}
    return true
  }
  function cover(on){
    covered=on
    if(!on&&!disposed&&!idle&&light.scene){
      idle=createIdle(light.scene,leaves=>warm(leaves,light.scene,false,true),o=>prepared.has(o))
      idle.start()
    }
  }
  function progress(){
    const programs=gl.info.programs
    let done=0
    for(const p of programs)if(p.isReady())done++
    return {done,total:programs.length}
  }
  return {initial,prepare,preparePreview,renderPreview,focus,linking,cover,progress,upload:uploadFrames.run,idle:()=>idle?.start(),
    complete(on){complete=on},
    begin,end,
    get settledNow(){return primed&&!jobs.size&&!scheduled},
    async settled(){while(!disposed&&(!primed&&started||jobs.size||scheduled))await new Promise(resolve=>setTimeout(resolve,12))},
    info:()=>({preparing:jobs.size+(started&&!primed?1:0),presented:primed,parallel,linksMs,maxSlice,maxLink,maxInspect,maxUpload,uploads,first,full,floatBytes:floats.bytes,programs:gl.info.programs.length,late:[...guard.late],lateCount:guard.count,misses:guard.misses}),
    dispose(){disposed=true;clearTimeout(delay);uploadFrames.dispose();idle?.dispose();guard.dispose();ctx.shaderSource=shaderSource;gl.renderBufferDirect=direct;gl.render=render;tmp.dispose();shapes.dispose();paint.dispose()}}
}
