// A stream also attaches to the engine. Only the studio announces a cover.
export function eyeStart(start,timers=globalThis){
  let studio=false,done=false
  const alone=timers.setTimeout(()=>{if(!studio)open()},6000)
  const limit=timers.setTimeout(open,20000)
  function dispose(){
    done=true
    timers.clearTimeout(alone);timers.clearTimeout(limit)
  }
  function open(){
    if(done)return
    dispose();start()
  }
  return {studio(visible){studio=true;if(visible)open()},dispose}
}
