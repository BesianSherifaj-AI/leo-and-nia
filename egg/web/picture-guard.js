// WebGLProgram construction starts with createProgram. Leave the renderer
// untouched outside a picture, especially while compileAsync is running.
export function programGuard(ctx,queue){
  const create=ctx.createProgram,signal={},failures=new WeakMap(),late=[]
  let active=false,allow=false,strict=false,missed=false,count=0,misses=0
  ctx.createProgram=function(){
    if(active&&!allow)throw signal
    if(active)count++
    return create.call(this)
  }
  function draw(fn,gl,cam,scene,geometry,m,o,group){
    try{return fn.call(gl,cam,scene,geometry,m,o,group)}
    catch(e){if(e!==signal)throw e}
    if(strict){missed=true;return}
    // A needsUpdate notification is consumed on entry to Three's setProgram.
    // With no change to the draw layout the previous program is still usable.
    try{return fn.call(gl,cam,scene,geometry,m,o,group)}
    catch(e){if(e!==signal)throw e}
    const attempts=failures.get(m)||0
    if(attempts<3){
      if(queue(o,m)){failures.set(m,attempts+1);misses++}
      return
    }
    allow=true
    try{
      failures.delete(m)
      const before=count
      const result=fn.call(gl,cam,scene,geometry,m,o,group)
      if(count>before&&late.length<32)late.push(m.name||m.type)
      return result
    }finally{allow=false}
  }
  return {draw,late,get count(){return count},get misses(){return misses},
    begin(preview=false){active=true;strict=preview;missed=false},end(){active=strict=false;return missed},
    dispose(){ctx.createProgram=create}}
}
