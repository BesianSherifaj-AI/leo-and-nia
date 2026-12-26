// Keep the stable bitmap here. The main thread sends only replaced rows and
// accepts a single outstanding frame, so slow pages never queue stale paintings.
import {paintBoard} from './ink.js'
let canvas,rows=[]
self.onmessage=({data:{width,height,start,tail}})=>{
  try{
    canvas??=new OffscreenCanvas(width,height)
    canvas.getContext('2d',{willReadFrequently:true})
    rows.length=start;rows.push(...tail)
    paintBoard(canvas,rows)
    const bitmap=canvas.transferToImageBitmap()
    self.postMessage({bitmap},[bitmap])
  }catch(e){self.postMessage({error:e.message})}
}
