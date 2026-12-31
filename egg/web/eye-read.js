// Queue a copy into a separate buffer before the next draw can reuse the target. Fetching that buffer
// makes the page wait for everything queued behind it, such as the next view with a new shader, so it
// is fetched only when nothing was drawn behind it. The world keeps running until then.
const work=({render,programs,memory}={})=>[render?.frame,render?.calls,programs?.length,memory?.textures,memory?.geometries].join()
export function countNonBlack(bytes){
  let count=0
  for(let i=0;i<bytes.length;i+=4)if(bytes[i]||bytes[i+1]||bytes[i+2])count++
  return count
}
export function readEyeTile(gl,target,bytes,{later,track}={}){
  const stats=track?{}:undefined,reads=stats?[stats]:[]
  if(later)return readTarget(gl,target,bytes,{stats}).then(()=>reads)
  gl.readRenderTargetPixels(target,0,0,target.width,target.height,bytes)
  if(gl.getContext().isContextLost())throw Error('Eye frame unavailable')
  if(stats){stats.path='sync';stats.nonBlack=countNonBlack(bytes)}
  return reads
}
export async function readTarget(gl,target,bytes,{wait=()=>new Promise(r=>setTimeout(r,4)),again=40,stats}={}){
  const c=gl.getContext(),{width,height}=target,lost=()=>Error('Eye frame unavailable')
  const finish=()=>{if(stats)stats.nonBlack=countNonBlack(bytes);return bytes}
  if(!gl.properties?.get(target)?.__webglFramebuffer||typeof c.fenceSync!=='function'){
    if(stats)stats.path='three-async'
    await gl.readRenderTargetPixelsAsync(target,0,0,width,height,bytes)
    if(c.isContextLost())throw lost()
    return finish()
  }
  if(stats)stats.path='gpu-fence'
  // Order the copy now, before anything else can draw into the same target.
  const before=gl.getRenderTarget(),buffer=c.createBuffer()
  try{
    if(!buffer)throw lost()
    try{
      gl.setRenderTarget(target)
      c.bindBuffer(c.PIXEL_PACK_BUFFER,buffer)
      c.bufferData(c.PIXEL_PACK_BUFFER,bytes.byteLength,c.STREAM_READ)
      c.readPixels(0,0,width,height,c.RGBA,c.UNSIGNED_BYTE,0)
    }finally{c.bindBuffer(c.PIXEL_PACK_BUFFER,null);gl.setRenderTarget(before)}
    for(let round=1;;round++){
      const seen=work(gl.info),sync=c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE,0)
      if(!sync)throw lost()
      try{
        c.flush()
        for(;;){
          const state=c.clientWaitSync(sync,0,0)
          if(c.isContextLost()||state===c.WAIT_FAILED)throw lost()
          if(state!==c.TIMEOUT_EXPIRED)break
          await wait()
        }
      }finally{c.deleteSync(sync)}
      // No await between the finished fence and the copy.
      if(round<again&&work(gl.info)!==seen)continue
      c.bindBuffer(c.PIXEL_PACK_BUFFER,buffer)
      try{c.getBufferSubData(c.PIXEL_PACK_BUFFER,0,bytes)}finally{c.bindBuffer(c.PIXEL_PACK_BUFFER,null)}
      return finish()
    }
  }finally{c.deleteBuffer(buffer)}
}
