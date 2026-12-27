// Queue links before any use of their uniforms. Compile only leaves. Giving
// compileAsync the scene twice counts every lamp twice on some Three versions.
import * as T from './vendor/three.module.min.js'
import {litRender} from './light.js'
import {createPaint} from './picture-paint.js'
import {createShapes} from './picture-shapes.js'

const clock=()=>performance.now(),yieldTask=()=>new Promise(resolve=>setTimeout(resolve,2))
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
  const paint=createPaint(light.dark),shapes=createShapes(gl),direct=gl.renderBufferDirect
  const ctx=gl.getContext(),shaderSource=ctx.shaderSource
  ctx.shaderSource=function(shader,src){return shaderSource.call(this,shader,compactShader(src))}
  const mounting=new WeakMap(),waiting=new WeakSet(),jobs=new Set(),queued=new WeakMap(),ready=new WeakMap(),deferred=new Set(),textures=new WeakSet(),linked=new WeakMap()
  // Glass draws what is behind it at a fraction of this size, which must not become zero.
  const tmp=new T.WebGLRenderTarget(8,8,{type:gl.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
  const empty=new T.Scene(),upload=new T.Scene(),camera=new T.PerspectiveCamera()
  const parallel=gl.extensions.has('KHR_parallel_shader_compile')
  let started=false,primed=false,disposed=false,early=false,uploading=false,scheduled=false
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
      while(!disposed&&ctx.clientWaitSync(sync,0,0)===ctx.TIMEOUT_EXPIRED)await yieldTask()
    }finally{ctx.deleteSync(sync)}
  }
  // Three owns the sampler and storage. For drawn maps and glTF bitmaps,
  // submit at most 512 KiB of rows per call, preserving the source pixels.
  async function bitmap(map,pause){
    const img=map.image,w=img.width,h=img.height
    const handle=gl.properties.get(map)
    if(!map.version||handle.__version===map.version)return
    const paint=map.userData.paintSource&&img.getContext?.('2d')
    if(w*h<393216||!img.close&&!paint||map.type!==T.UnsignedByteType||
       map.format!==T.RGBAFormat||map.mipmaps.length||map.flipY&&!paint||map.isDataTexture){
      gl.initTexture(map)
      return
    }
    map.source.dataReady=false
    try{gl.initTexture(map)}finally{map.source.dataReady=true}
    if(!handle.__webglTexture)return
    const rows=Math.max(1,Math.floor(131072/w)),state=gl.state,unit=ctx.TEXTURE0,kind=ctx.TEXTURE_2D
    const version=map.version
    let began=clock()
    for(let y=0;y<h;y+=rows){
      if(disposed||!handle.__webglTexture||map.version!==version)return
      const n=Math.min(rows,h-y)
      state.activeTexture(unit);state.bindTexture(kind,handle.__webglTexture,unit)
      if(paint){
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
  function compile(list,world,cam,rt=tmp){
    const group=new T.Group()
    group.children=list
    return target(rt,()=>litRender(()=>gl.compileAsync(group,cam,world)))
  }
  async function warm(leaves,world,passes){
    const pending=[],work=[],unique=new Map(),objects=new Set(),programs=new Set()
    const link=(list,scene,cam,rt)=>{
      const first=gl.info.programs.length,a=clock()
      pending.push(compile(list,scene,cam,rt))
      maxLink=Math.max(maxLink,clock()-a)
      for(let i=first;i<gl.info.programs.length;i++)programs.add(gl.info.programs[i])
    }
    let t=clock()
    const slice=async()=>{
      maxSlice=Math.max(maxSlice,clock()-t)
      await yieldTask();t=clock()
    }
    if(passes){
      for(const p of [light.mixer,...post.passes]){
        link([p.mesh],empty,p.camera,p===post.passes.at(-1)&&!eyes?null:tmp)
        if(clock()-t>2)await slice()
      }
    }
    // Shadows are drawn outside the scene, so their programs know no fog.
    const dry=world&&Object.create(world,{fog:{value:null}}),cast=[]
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
      const list=Array.isArray(o.material)?o.material:[o.material]
      for(const m of list){
        if(!m)continue
        for(const k of maps){
          const map=m[k]
          if(map?.isTexture&&!map.isRenderTargetTexture&&!textures.has(map)&&map.image){
            textures.add(map);work.push(map)
          }
        }
        const depth=o.isMesh&&o.castShadow&&(paint.depth(o,m)||o.customDepthMaterial)
        const pose=o.isSkinnedMesh&&shapes.add(o,m,depth)
        const model=pose?pose.draw:o
        append(model,pose?model.material:paint.get(o,m))
        if(depth)append(model,castAs(model.customDepthMaterial,m),cast)
        if(o.geometry&&!objects.has(o.geometry)){
          objects.add(o.geometry)
          if(pose)work.push(pose)
          work.push(model)
        }
      }
      if(batch.length+cast.length>=2)dispatch()
      if(clock()-t>1.85)await slice()
    }
    dispatch()
    const start=clock()
    await Promise.all(pending)
    // A single material may be used by both ordinary and instanced meshes.
    // compileAsync watches the last variant only.
    for(const p of programs)while(!disposed&&p.program&&!p.isReady())await yieldTask()
    await drain()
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
      if(clock()-t>2.3)await slice()
    }
    await yieldTask()
    t=clock()
    let bytes=0,bursts=0
    const pace=async()=>{
      await slice()
      if(++bursts%3===0){await drain();t=clock()}
    }
    // A zero-count offscreen draw still sets up Three's attribute and morph
    // textures. Use a separate scene so no visible transforms or parents change.
    for(const item of work){
      if(disposed)return
      if(item.fill){
        await item.fill(gl,pace,()=>disposed)
        t=clock()
        continue
      }
      if(item.isTexture){
        await bitmap(item,pace)
        maxUpload=Math.max(maxUpload,clock()-t)
        bytes+=item.image.width*item.image.height*4
        uploads++
        if(clock()-t>1.9||bytes>=1572864){await pace();bytes=0}
        continue
      }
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
      if(clock()-t>2.3)await slice()
    }
    await drain()
    if(disposed)return
    for(const [m,shapes] of unique){
      const prev=ready.get(m)
      if(prev)for(const key of shapes)prev.add(key)
      else ready.set(m,shapes)
    }
  }
  function startJob(leaves,root=false){
    const p=warm(leaves,light.scene,root)
    jobs.add(p)
    p.then(()=>jobs.delete(p),()=>jobs.delete(p))
    return p
  }
  function prepare(object){
    if(!object||disposed)return Promise.resolve()
    if(queued.has(object))return queued.get(object)
    light.prepareObject(object)
    const leaves=[]
    object.traverse(o=>{if(o.material&&o.geometry)leaves.push(o)})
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
    if(waiting.has(o))return
    waiting.add(o);deferred.add(o)
    if(scheduled)return
    scheduled=true
    setTimeout(()=>{
      scheduled=false
      const batch=[...deferred];deferred.clear()
      if(!disposed)startJob(batch).catch(e=>console.warn('New material:',e.message)).finally(()=>{for(const item of batch)waiting.delete(item)})
    },0)
  }
  gl.renderBufferDirect=function(cam,scene,geometry,m,o,group){
    if(buffersOnly||!force&&!uploading&&mounting.has(o))return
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
      if(!force&&!ready.has(material))return
      if(m===pose.source)pose.update()
      return direct.call(gl,cam,scene,proxy.geometry,material,proxy,group)
    }
    if(!scene&&m.isMeshDepthMaterial&&o.isMesh){
      const source=Array.isArray(o.material)?o.material[group?.materialIndex||0]:o.material
      const d=source&&paint.depth(o,source)
      if(d){d.side=m.side;return direct.call(gl,cam,null,geometry,d,o,group)}
    }
    if(uploading||!scene||scene!==light.scene||m.isRawShaderMaterial)
      return direct.call(gl,cam,scene,geometry,m,o,group)
    const p=paint.get(o,m)
    if(primed&&!force&&!ready.get(p)?.has(variant(o,p))){
      later(o);return
    }
    if(p!==m)paint.bind(p,m,scene)
    return direct.call(gl,cam,scene,geometry,p,o,group)
  }
  // What a view would have to link before it can be drawn. Same rules as the draw below.
  // A finish that was changed after its preparation, such as cloth that began to move, counts as new.
  // Its version says nothing: Three raises that of double-sided glass with every frame.
  const linkedAs=(o,m)=>ready.get(m)?.has(variant(o,m))&&linked.get(m)===m.customProgramCacheKey()
  function missing(scene,camera){
    const out=[]
    scene.traverseVisible(o=>{
      if(!o.material||!o.geometry||camera&&!o.layers.test(camera.layers))return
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
  // Eyes that open for the first time have a whole valley of programs to link. Drawing
  // at once would stop the simulation for as long as that takes. Returns nothing when
  // the view is complete, otherwise a promise. The world keeps running meanwhile.
  let focusing
  function focus(scene,camera){
    if(disposed||focusing)return focusing
    const leaves=missing(scene,camera)
    if(started&&primed&&!leaves.length)return
    const opening=!started
    if(opening){started=true;first=clock()}
    return focusing=startJob(leaves,opening).then(()=>{if(opening){primed=true;full=clock()}}).finally(()=>{focusing=undefined})
  }
  let force=false
  function initial(scene,cam,dest){
    force=!!dest
    if(!started){
      started=true;first=clock()
      const leaves=[]
      scene.traverseVisible(o=>{if(o.material&&o.geometry)leaves.push(o)})
      // The first room view must not wait for textures, people or the sky.
      setTimeout(()=>{
        if(disposed)return
        startJob(leaves,true).then(()=>{primed=true;full=clock()},e=>{console.warn('Room prepare:',e.message);primed=true})
      },0)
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
  return {initial,prepare,focus,
    async settled(){while(!disposed&&(!primed&&started||jobs.size||scheduled))await new Promise(resolve=>setTimeout(resolve,12))},
    info:()=>({preparing:jobs.size+(started&&!primed?1:0),presented:primed,parallel,linksMs,maxSlice,maxLink,maxInspect,maxUpload,uploads,first,full,programs:gl.info.programs.length}),
    dispose(){disposed=true;ctx.shaderSource=shaderSource;gl.renderBufferDirect=direct;tmp.dispose();shapes.dispose();paint.dispose()}}
}
