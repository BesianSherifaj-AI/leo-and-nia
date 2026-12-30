// Turning a canvas into a JPEG reads its pixels. When they lie on the graphics card, the page
// stands still until the card has done all its work. A small worker does that waiting instead.
export function pictureEncoder(make=()=>new Worker(new URL('./picture-encode-worker.js',import.meta.url),{type:'module'})){
  let worker,bad=typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||typeof createImageBitmap!=='function',serial=0
  const jobs=new Map()
  // Without a worker the page reads the canvas itself, as it always did.
  const here=({canvas,quality,ok,no})=>{try{ok(canvas.toDataURL('image/jpeg',quality))}catch(e){no(e)}}
  function fail(){
    bad=true;worker?.terminate();worker=null
    const waiting=[...jobs.values()];jobs.clear();waiting.forEach(here)
  }
  function send(id,bitmap){
    const job=jobs.get(id)
    if(!job||bad){bitmap.close();if(job){jobs.delete(id);here(job)}return}
    try{
      if(!worker){
        worker=make()
        worker.onmessage=({data})=>{
          const done=jobs.get(data.id)
          if(jobs.delete(data.id))data.error?here(done):done.ok(data.image)
        }
        worker.onerror=fail
      }
      worker.postMessage({id,bitmap,quality:job.quality},[bitmap])
    }catch{bitmap.close();fail()}
  }
  return {encode:(canvas,quality)=>new Promise((ok,no)=>{
    const job={canvas,quality,ok,no}
    if(bad)return here(job)
    const id=++serial;jobs.set(id,job)
    // The copy is taken at this call. Whatever is drawn on the canvas later is not in it.
    createImageBitmap(canvas).then(bitmap=>send(id,bitmap),()=>{if(jobs.delete(id))here(job)})
  })}
}
let shared
export const encodePicture=(canvas,quality)=>(shared??=pictureEncoder()).encode(canvas,quality)
