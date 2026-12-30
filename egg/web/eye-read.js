// Fetches a drawn view from the graphics card. Three does it as soon as the view itself is done, but the
// page then also waits for everything that was queued behind it, such as the next view with a new shader.
// So this one is fetched only when nothing was drawn behind it. The world keeps running until then.
const work=({render,programs,memory})=>[render.frame,render.calls,programs?.length,memory.textures,memory.geometries].join()
export async function readTarget(gl,target,bytes,{wait=()=>new Promise(r=>setTimeout(r,4)),again=40}={}){
  const c=gl.getContext(),{width,height}=target,lost=()=>Error('Eye frame unavailable')
  if(!gl.properties?.get(target)?.__webglFramebuffer||typeof c.fenceSync!=='function'){
    await gl.readRenderTargetPixelsAsync(target,0,0,width,height,bytes)
    if(c.isContextLost())throw lost()
    return bytes
  }
  // Order the copy now, before anything else can draw into the same target.
  const before=gl.getRenderTarget(),buffer=c.createBuffer()
  try{
    gl.setRenderTarget(target)
    c.bindBuffer(c.PIXEL_PACK_BUFFER,buffer)
    c.bufferData(c.PIXEL_PACK_BUFFER,bytes.byteLength,c.STREAM_READ)
    c.readPixels(0,0,width,height,c.RGBA,c.UNSIGNED_BYTE,0)
  }finally{c.bindBuffer(c.PIXEL_PACK_BUFFER,null);gl.setRenderTarget(before)}
  try{
    for(let round=1;;round++){
      const seen=work(gl.info),sync=c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE,0)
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
      return bytes
    }
  }finally{c.deleteBuffer(buffer)}
}
