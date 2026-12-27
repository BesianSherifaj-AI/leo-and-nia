// Unlike chains of nested timers, posted tasks do not acquire a 4 ms floor.
export function nextTask(){
  if(globalThis.scheduler?.postTask)return scheduler.postTask(()=>{})
  return new Promise(resolve=>{
    const {port1,port2}=new MessageChannel()
    port1.onmessage=()=>{port1.close();port2.close();resolve()}
    port2.postMessage(0)
  })
}

export async function buildInSteps(builder){
  for(;;){
    const part=builder.next()
    if(part.done)return part.value
    await nextTask()
  }
}

export function viewport(canvas,wake){
  let stopped=false,dead=false,last,was=false
  const doc=canvas.ownerDocument
  const size={width:canvas.clientWidth,height:canvas.clientHeight}
  const asleep=()=>dead||stopped||!!doc?.hidden||!size.width||!size.height
  was=asleep()
  function check(){
    const before=was
    was=asleep()
    if(before&&!was&&last){
      const frame=last;last=null
      wake(...frame)
    }
  }
  const observer=typeof ResizeObserver!=='undefined'&&new ResizeObserver(([entry])=>{
    size.width=Math.round(entry.contentRect.width);size.height=Math.round(entry.contentRect.height)
    check()
  })
  observer?.observe?.(canvas)
  doc?.addEventListener('visibilitychange',check)
  return {size,get asleep(){return asleep()},
    sleep(on){stopped=!!on;check()},
    frame(state,chosen){
      if(dead)return false
      if(!observer){size.width=canvas.clientWidth;size.height=canvas.clientHeight}
      last=[state,chosen]
      was=asleep()
      return !was
    },
    dispose(){
      if(dead)return
      dead=true;last=null;observer?.disconnect?.();doc?.removeEventListener('visibilitychange',check)
    }
  }
}
