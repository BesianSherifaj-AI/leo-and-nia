import * as T from './vendor/three.module.min.js'
import {createLight,litRender} from './light.js'
import {createPost} from './post.js'
import {createPreparation} from './picture-prepare.js'

export const tiers={
  low:{samples:2,slices:0,shadow:768,far:0,probe:false,budget:2.5},
  medium:{samples:2,slices:2,shadow:1280,far:0,probe:false,budget:5},
  high:{samples:4,slices:3,shadow:2048,far:1024,probe:true,budget:9},
  cinema:{samples:4,slices:4,shadow:3072,far:1536,probe:true,budget:16}
}
const order=Object.keys(tiers)
export function governor(limit='high'){
  let tier,ceiling,mean=0,slow=0,fast=0,settle
  function set(name){
    tier=ceiling=order.includes(name)?name:'high'
    slow=fast=mean=0;settle=12
  }
  set(limit)
  function measure(ms){
    if(!Number.isFinite(ms)||ms<=0||ms>200)return
    if(settle-->0)return
    mean=mean?.89*mean+.11*ms:ms
    const i=order.indexOf(tier),budget=tiers[tier].budget
    slow=mean>budget*1.09?slow+1:0
    fast=mean<budget*.61?fast+1:0
    if((slow>=10&&i>0)||(fast>=90&&tier!==ceiling)){
      tier=order[i+(slow>=10?-1:1)]
      slow=fast=mean=0;settle=25
    }
  }
  return {set,measure,get tier(){return tier},get ceiling(){return ceiling}}
}

// Read only completed GPU queries on later frames. Never finish/readPixels in
// a timing loop. Each query belongs to exactly one non-overlapping section.
function timers(gl,onResult,on=true){
  const c=gl.getContext(),ext=gl.extensions.get('EXT_disjoint_timer_query_webgl2')
  const pending=[]
  let active,group,last=null,ticket=0,record=null
  function drain(){
    // Asking for a result makes the page wait for the graphics card, which the eyes never need.
    if(!ext||!pending.length)return
    const reset=c.getParameter(ext.GPU_DISJOINT_EXT)
    while(pending.length){
      const entry=pending[0]
      if(!reset&&!c.getQueryParameter(entry.parts.at(-1)[1],c.QUERY_RESULT_AVAILABLE))break
      pending.shift()
      const result={total:0}
      for(const [name,query] of entry.parts){
        if(!reset){
          const ms=c.getQueryParameter(query,c.QUERY_RESULT)*1e-6
          result[name]=(result[name]||0)+ms;result.total+=ms
        }
        c.deleteQuery(query)
      }
      if(!reset){
        last=result
        if(entry.record)entry.record.push(result)
        else if(!record)onResult(result.total)
      }
    }
  }
  function begin(){
    drain()
    if(on&&ext&&pending.length<8&&(record||ticket++%4===0))group={parts:[],record}
  }
  function split(label){
    if(!group)return
    if(active){c.endQuery(ext.TIME_ELAPSED_EXT);active=null}
    if(label){
      active=c.createQuery();group.parts.push([label,active])
      c.beginQuery(ext.TIME_ELAPSED_EXT,active)
    }
  }
  function run(label,fn){
    split(label)
    try{return fn()}finally{split(null)}
  }
  function end(){if(group?.parts.length)pending.push(group);group=null}
  const round=x=>Math.round(x*1000)/1000
  async function speed(draw,n=20){
    n=T.MathUtils.clamp(Math.round(n),1,120)
    const log=record=[],cpu=[]
    const next=()=>new Promise(requestAnimationFrame)
    try{
      for(let i=0;i<n;i++){
        await next()
        const start=performance.now();draw(1/60)
        cpu.push(performance.now()-start)
      }
      for(let i=0;i<12&&pending.some(p=>p.record===log);i++){await next();drain()}
    }finally{record=null}
    const gpu={}
    for(const k of new Set(log.flatMap(r=>Object.keys(r))))gpu[k]=round(log.reduce((a,b)=>a+(b[k]||0),0)/log.length)
    const sorted=log.map(r=>r.total).sort((a,b)=>a-b)
    const quantile=q=>sorted.length?round(sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]):null
    return {gpuMs:log.length?gpu:null,medianMs:quantile(.5),p95Ms:quantile(.95),queries:log.length,timerAvailable:!!ext,
      jsSubmitMs:round(cpu.reduce((a,b)=>a+b,0)/n),maxSubmitMs:round(Math.max(...cpu)),frames:n}
  }
  return {run,split,begin,end,speed,get last(){return last},
    dispose(){for(const p of pending)for(const [,query] of p.parts)c.deleteQuery(query);pending.length=0}}
}

// Workshop thumbnails have their own orthographic key and transparent
// ground. Reuse the colour pipeline, preserving premultiplied edges.
export function createPreview(){
  const gl=new T.WebGLRenderer({alpha:true,antialias:false})
  const post=createPost(gl,true),q={samples:4,slices:0,probe:false}
  const draw=(_,fn)=>fn()
  return {gl,render(scene,camera){
    const {width,height}=gl.domElement
    const input=post.frame(width,height,q,false)
    gl.setRenderTarget(input)
    try{
      gl.render(scene,camera)
      post.finish(input,camera,q,.91,null,draw)
    }finally{gl.setRenderTarget(null)}
  },dispose(){post.dispose();gl.dispose()}}
}

export function createPicture({canvas,quality='high',eyes=false,auto=true,preserve=false}={}){
  const gl=new T.WebGLRenderer({canvas,antialias:false,alpha:false,preserveDrawingBuffer:preserve,powerPreference:'high-performance'})
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap
  const light=createLight(gl),post=createPost(gl),control=governor(eyes?'low':quality)
  const prep=createPreparation(gl,light,post,eyes)
  const timer=timers(gl,ms=>{if(auto)control.measure(ms)},!eyes)
  const shadows=gl.shadowMap.render
  let main=false,renderStats={},lastW,lastH,lastRatio
  gl.shadowMap.render=function(...args){
    if(!main)return shadows.apply(this,args)
    timer.split('shadows')
    try{return shadows.apply(this,args)}finally{timer.split('geometry')}
  }
  function resize(w,h,ratio=1){
    if(w===lastW&&h===lastH&&ratio===lastRatio)return
    lastW=w;lastH=h;lastRatio=ratio
    gl.setDrawingBufferSize(w,h,ratio)
  }
  function render(scene,camera,dt=1/60,dest=null){
    if(prep.initial(scene,camera,dest))return
    const before=gl.getRenderTarget(),q=tiers[dest?'low':control.tier]
    const w=dest?.width??gl.domElement.width,h=dest?.height??gl.domElement.height
    const input=post.frame(w,h,q,!!dest)
    timer.begin()
    try{
      litRender(()=>{
        const exposure=light.prepare(scene,camera,dt,q,timer.run)
        timer.run('geometry',()=>{
          gl.setRenderTarget(input);main=true
          try{light.draw(camera,()=>gl.render(scene,camera))}finally{main=false}
          renderStats={...gl.info.render}
        })
        post.finish(input,camera,q,exposure,dest,timer.run,light.focusDistance(camera,q))
      })
    }finally{
      timer.end()
      gl.setRenderTarget(before)
    }
  }
  function info(){
    const q=tiers[control.tier]
    return {...prep.info(),quality:control.tier,ceiling:control.ceiling,render:renderStats,memory:{...gl.info.memory},
      gpuMs:timer.last,post:post.info(),light:light.info(),shadowBytes:8*(q.shadow**2+q.far**2)}
  }
  return {gl,light,post,render,resize,info,ready:light.ready,prepare:prep.prepare,focus:prep.focus,settled:prep.settled,
    async speed(draw,n){const timing=await timer.speed(draw,n);return {...info(),...timing}},
    setQuality(name){control.set(eyes?'low':name)},
    dispose(){prep.dispose();timer.dispose();light.dispose();post.dispose();gl.dispose()}}
}
