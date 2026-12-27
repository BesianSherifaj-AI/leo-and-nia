// Tear down the entire WASM heap after each edit, including exceptions and timeouts.
export function runModel(request){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./modellerWorker.js',import.meta.url),{type:'module'})
    const end=(err,value)=>{clearTimeout(timer);worker.terminate();err?reject(Error(err)):resolve(value)}
    const timer=setTimeout(()=>end('Model worker timed out. Reduce detail or loop count.'),6000)
    worker.onerror=e=>end(e.message||'Model worker failed to load.')
    worker.onmessage=({data})=>end(data.error,data.model)
    try{worker.postMessage(request)}catch(e){end(e.message)}
  })
}
