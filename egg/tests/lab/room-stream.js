// Playwright injects this only into our temporary /live page. The simulation
// receives no commands. Record wall time separately from GPU queries.
(()=>{
const now=()=>performance.now(),W=WebGL2RenderingContext.prototype
const spans={},stalls=[],tasks=[],gaps=[],uploads=[],programs=[],source=new WeakMap(),attached=new WeakMap(),linked=new WeakMap(),phases={}
let phase='start',first=null,people=0,draws=0,shown=0,originalView
if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
  new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
      if(tasks.length>=40)break
      tasks.push([Math.round(entry.startTime),Math.round(entry.duration),entry.scripts.map(s=>
        [s.sourceURL.split('?')[0].split('/').pop(),s.sourceFunctionName,Math.round(s.duration)]).slice(0,5)])
    }
  }).observe({type:'long-animation-frame'})
}
function row(){
  return phases[phase]??={frames:0,longest:0,gap:0,compile:0,links:0,sum:0,maxUpload:0}
}
function wrap(k,fn){
  const raw=W[k]
  W[k]=function(...args){return fn.call(this,raw,args)}
}
wrap('shaderSource',function(raw,[shader,code]){
  source.set(shader,{n:code.length,name:code.match(/#define SHADER_NAME (.*)/)?.[1],flags:[...code.matchAll(/^#define (USE_\w+|DOUBLE_SIDED|FLIP_SIDED|OPAQUE|PHYSICAL|STANDARD|NUM_\w+|MORPHTARGETS_COUNT)\b(.*)$/gm)].map(m=>m[1]+m[2]).join(' ')})
  return raw.call(this,shader,code)
})
wrap('attachShader',function(raw,[p,s]){
  let pair=attached.get(p)
  if(!pair)attached.set(p,pair=[])
  pair.push(source.get(s))
  return raw.call(this,p,s)
})
wrap('linkProgram',function(raw,[p]){
  const info={phase,at:now(),wait:0,shaders:attached.get(p)}
  programs.push(info);linked.set(p,info);row().links++
  const r=raw.call(this,p)
  info.link=now()-info.at;row().compile+=info.link
  return r
})
wrap('getProgramInfoLog',function(raw,[p]){
  const a=now(),r=raw.call(this,p),d=now()-a,info=linked.get(p)
  row().compile+=d;if(info)info.wait+=d
  return r
})
wrap('getProgramParameter',function(raw,[p,k]){
  const start=now(),r=raw.call(this,p,k),elapsed=now()-start,info=linked.get(p)
  if(info){info.wait+=elapsed;row().compile+=elapsed
    if(!info.ready&&(k===this.LINK_STATUS||k===0x91b1&&r))info.ready=now()-info.at}
  return r
})
for(const k of ['bufferData','texImage2D','texSubImage2D','texSubImage3D','generateMipmap']){
  wrap(k,function(raw,args){
    const start=now(),r=raw.apply(this,args)
    const ms=now()-start
    row().maxUpload=Math.max(row().maxUpload,ms)
    if(ms>3.8&&uploads.length<32){
      const obj=args.at(-1)
      uploads.push([k,Math.round(start),+ms.toFixed(2),obj?.constructor?.name,obj?.width,obj?.height,
        k==='texSubImage3D'?args.slice(5,8):obj?.byteLength])
    }
    return r
  })
}
function timer(obj,k,label=k){
  const fn=obj?.[k]
  if(!fn)return
  obj[k]=function(...args){
    if(phase!=='profile')return fn.apply(this,args)
    const a=now()
    try{return fn.apply(this,args)}finally{spans[label]=(spans[label]||0)+now()-a}
  }
}
let lastFrame=0,lastGPU,lastDraw
const gpu=[],calls={}
function countDraws(picture){
  const gl=picture.gl,orig=gl.renderBufferDirect,world=picture.light.scene
  gl.renderBufferDirect=function(camera,scene,g,m,o,group){
    let tag
    if(!scene)tag='shadow'
    else if(scene!==world)tag='post'
    else if(o.isSkinnedMesh)tag='body'
    else if(o.isInstancedMesh)tag='batch'
    else if(o.isSprite)tag='sprite'
    else if(o.material?.map)tag='mapped'
    else if(m.transparent)tag='clear'
    else tag='solid'
    calls[tag]=(calls[tag]||0)+1
    return orig.call(this,camera,scene,g,m,o,group)
  }
  return ()=>gl.renderBufferDirect=orig
}
function sample(){
  const t=now()
  if(lastFrame)row().gap=Math.max(row().gap,t-lastFrame)
  if(lastFrame&&t-lastFrame>50&&gaps.length<40)gaps.push([Math.round(lastFrame),Math.round(t-lastFrame),phase])
  lastFrame=t
  const scene=window.egg?.scene
  if(scene&&!originalView){
    const render=scene.render,room=window.egg.room
    timer(scene.picture,'render','picture')
    timer(scene.picture.light,'prepare','lighting')
    timer(scene.picture.light.scene,'updateMatrixWorld','matrices')
    timer(scene.picture.gl,'render','three')
    timer(scene.picture.gl.shadowMap,'render','shadows')
    timer(scene.picture.post,'finish','post')
    timer(scene.decor,'animate','decor')
    originalView=room.view
    const blocks={'0,1,-16':['plank',0,0,0],'1,1,-16':['glass',0,0,0],'2,1,-16':['light',0,1,0],'3,1,-16':['brick',0,0,0]}
    const news={n:82341,all:true}
    room.view=function(){
      const s=originalView.call(room)
      if(!s.people||!['night','lamp','rain','blocks'].includes(phase))return s
      const sky={...s.sky,hour:22,light:22,sync:false,lights:phase==='lamp'?'cozy':s.sky.lights,weather:phase==='rain'?'rain':'clear',sun:{az:280,alt:-30}}
      return phase==='blocks'?{...s,sky,blocks,news}:{...s,sky}
    }
    scene.render=function(...args){
      const r=row(),restore=phase==='profile'&&r.frames===47?countDraws(scene.picture):null,a=now()
      lastDraw=args
      const result=render.apply(this,args),b=now()
      restore?.()
      const timing=scene.picture.info().gpuMs
      if(timing&&lastGPU!==timing){gpu.push([phase,timing]);lastGPU=timing}
      if(b-a>25&&stalls.length<48)stalls.push({at:a,duration:b-a,phase})
      if(first===null)first=b
      r.longest=Math.max(r.longest,b-a);r.frames++;r.sum+=b-a
      if(!shown&&(scene.picture.info().presented??true))shown=b
      if(!people&&scene.bodyReady('Leo')&&scene.bodyReady('Nia')&&(scene.picture.info().presented??true))people=b
      if(phase==='start'&&first&&b>first+100)phase='people'
      draws++;return result
    }
  }
  requestAnimationFrame(sample)
}
requestAnimationFrame(sample)
window.cold={
 get ready(){return people&&shown&&now()-people>450&&!(window.egg.scene.picture.info().preparing>0)&&draws>8},
 frames(){return row().frames},
 snapshot(){
   const scene=window.egg.scene
   scene.render(lastDraw[0],lastDraw[1],0)
   return scene.picture.gl.domElement
 },
 next(name){
   phase=name;lastFrame=now()
   if(name==='tier')window.egg.scene.setQuality('high')
 },
 report(){
   const {scene}=window.egg
   const list=scene.picture.gl.info.programs.map(p=>p.cacheKey)
   return {first,shown,people,programs,phases,cached:list,info:scene.picture.info(),draws,stalls,spans,tasks,gaps,uploads,calls,gpu}
 }
}
})()
