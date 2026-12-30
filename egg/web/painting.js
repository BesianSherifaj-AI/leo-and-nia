import {paintBoard} from './ink.js'

// Each live board owns at most one worker. Ordinary marker boards need none.
export function painter(texture,keep){
  let worker=null,busy=false,failed=false,latest=null,previous=[],version=0
  const canvas=texture.image
  function direct(lines,from=0){
    paintBoard(canvas,lines,from)
    texture.needsUpdate=true
  }
  function dispose(){
    worker?.terminate();worker=null;busy=false;previous=[]
  }
  function fallback(){
    dispose();failed=true
    if(latest)direct(latest)
  }
  function send(){
    let start=0
    while(start<previous.length&&start<latest.length&&latest[start]===previous[start])start++
    const tail=latest.slice(start)
    previous=latest.slice()
    busy=true
    const sent=version
    worker.onmessage=({data})=>{
      if(data.error)return fallback()
      busy=false
      const g=canvas.getContext('2d')
      g.clearRect(0,0,canvas.width,canvas.height);g.drawImage(data.bitmap,0,0);data.bitmap.close();texture.needsUpdate=true
      if(sent!==version)send()
    }
    worker.postMessage({width:canvas.width,height:canvas.height,start,tail})
  }
  const resource=keep({dispose(){dispose();latest=null}})
  const update=(lines,from)=>{
    latest=lines;version++
    if(failed||typeof OffscreenCanvas==='undefined'||typeof Worker==='undefined')return direct(lines,from)
    if(!worker&&lines.length<512&&!lines.some(l=>l[7]?.shape))return direct(lines,from)
    if(!worker){
      try{
        worker=new Worker(new URL('./paint-thread.js',import.meta.url),{type:'module'})
        worker.onerror=fallback
      }catch{return fallback()}
    }
    if(!busy)send()
  }
  update.resource=resource
  return update
}
