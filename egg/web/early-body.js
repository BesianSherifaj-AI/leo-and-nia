// The two detailed residents are files of 50 and 69 MB. The studio asks for them as soon as its own
// code runs and lets a worker collect them, so the page builds the room meanwhile. Every check of the
// file stays where the body is put together. Without a worker, or after a failure, that place asks itself.
import {offerBody,offered} from './early-files.js'
export function startStudioBodies(headers,make=typeof Worker==='undefined'?null:()=>new Worker(new URL('./early-body-worker.js',import.meta.url),{type:'module'})){
  if(!make)return
  for(const id of ['leo','nia']){
    if(offered(id))continue
    let worker
    try{worker=make()}catch{return}
    const file=new Promise(resolve=>{
      worker.onmessage=({data})=>resolve(data.raw||null)
      worker.onerror=()=>resolve(null)
    })
    file.then(()=>worker.terminate())
    worker.postMessage({id,headers})
    offerBody(id,file,()=>worker.terminate())
  }
}
