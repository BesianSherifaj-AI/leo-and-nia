// Only the transport differs. modellerRun keeps its timeout and termination,
// and the real worker loads the same interpreter, WASM and preview code.
import {Worker as Thread,parentPort,workerData} from 'node:worker_threads'

const entry=new URL('../../web/modellerWorker.js',import.meta.url)
if(parentPort&&workerData===entry.href){
  globalThis.self={
    postMessage:data=>parentPort.postMessage(data),
    close:()=>parentPort.close()
  }
  await import(entry)
  parentPort.once('message',data=>self.onmessage({data}))
}

export function installNodeModeller(){
  const previous=globalThis.Worker
  globalThis.Worker=class {
    constructor(url,{type}={}){
      if(url.href!==entry.href||type!=='module')throw Error('Expected the Model module worker.')
      const thread=new Thread(new URL(import.meta.url),{workerData:entry.href})
      thread.on('message',data=>this.onmessage({data}))
      thread.on('error',error=>this.onerror(error))
      this.postMessage=data=>thread.postMessage(data)
      this.terminate=()=>thread.terminate()
    }
  }
  return ()=>{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous}
}
