const clock=()=>performance.now()
const maxObjects=50000,maxBatch=4,maxSlice=2

export function createIdle(root,warm,ready,options={}){
  const now=options.now||clock,customSchedule=options.schedule
  const queued=new WeakSet(),messages=[]
  let channel,scheduled=false,running=false,again=false,disposed=false
  let stack=[],visited=0,pending=0,completed=0,failed=0,truncated=false,maxTime=0
  function schedule(fn){
    if(disposed)return
    if(customSchedule){customSchedule(fn);return}
    if(!channel){
      channel=new MessageChannel()
      channel.port1.onmessage=()=>{
        scheduled=false
        const task=messages.shift()
        task?.()
        if(messages.length&&!scheduled){scheduled=true;channel.port2.postMessage(0)}
      }
    }
    messages.push(fn)
    if(!scheduled){scheduled=true;channel.port2.postMessage(0)}
  }
  function roots(){return Array.isArray(root)?root:[root]}
  function begin(){
    stack=roots().filter(Boolean).reverse().map(o=>({o,index:-1,children:[]}))
    visited=0;truncated=false;running=true
    schedule(step)
  }
  function finish(){
    running=false
    if(again&&!disposed){again=false;begin()}
  }
  function step(){
    if(disposed||!running)return
    const start=now(),batch=[]
    while(stack.length&&now()-start<maxSlice&&batch.length<maxBatch){
      const frame=stack.at(-1)
      if(frame.index<0){
        const o=frame.o
        if(!o||++visited>maxObjects){truncated=true;stack.length=0;break}
        frame.index=0;frame.children=o.children||[]
        if(!o.geometry||!o.material||queued.has(o))continue
        if(ready(o)){queued.add(o);continue}
        queued.add(o);batch.push(o)
      }else if(frame.index<frame.children.length){
        stack.push({o:frame.children[frame.index++],index:-1,children:[]})
      }else stack.pop()
    }
    maxTime=Math.max(maxTime,now()-start)
    if(batch.length){
      pending+=batch.length
      Promise.resolve().then(()=>warm(batch)).then(result=>{
        for(const o of batch){
          if(result!==false||ready(o))completed++
          else{queued.delete(o);failed++}
        }
      },()=>{
        for(const o of batch){queued.delete(o);failed++}
      }).finally(()=>{
        pending-=batch.length
        if(disposed)return
        if(stack.length)schedule(step)
        else if(!pending)finish()
      })
      return
    }
    if(stack.length)schedule(step)
    else if(!pending)finish()
  }
  function start(){
    if(disposed)return
    if(running){again=true;return}
    begin()
  }
  function dispose(){
    if(disposed)return
    disposed=true;running=false;again=false;stack.length=0;messages.length=0
    if(channel){channel.port1.onmessage=null;channel.port1.close();channel.port2.close();channel=null}
  }
  return {start,dispose,info:()=>({running,pending,completed,failed,truncated,maxTime})}
}
