// Cache only the current view and reuse it for look-back before the next decision.
import {views} from './modellerRender.js'
let current
export const width=686,height=365
export function proof(doc){
  const {model,view={}}=doc
  if(!model||typeof Worker==='undefined')return
  const key=[doc.by,doc.rev,view.az,view.el,view.zoom,model.triangles,model.parts[0].p.slice(0,32)].join('/')
  if(current?.key===key)return current
  current?.stop()
  const worker=new Worker(new URL('./modellerProofWorker.js',import.meta.url),{type:'module'})
  const task=current={key}
  task.done=new Promise(resolve=>{
    const timer=setTimeout(()=>stop('Proof render timed out.'),8000)
    function stop(error){
      clearTimeout(timer);worker.terminate()
      if(error)task.error=error
      resolve()
    }
    task.stop=stop
    worker.onmessage=({data})=>{
      task.frames=data.frames?.map(frame=>{
        const c=document.createElement('canvas');c.width=width;c.height=height
        c.getContext('2d').putImageData(new ImageData(frame.data,width,height),0,0)
        return {...frame,canvas:c}
      })
      stop(data.error)
    }
    worker.onerror=e=>stop(e.message||'Could not render proof.')
    worker.postMessage({model,w:width,h:height,views:[{...views[0],...view},...views.slice(1)]})
  })
  return task
}
