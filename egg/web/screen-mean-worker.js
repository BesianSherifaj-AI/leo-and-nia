// Reads the few pixels that tell the colour of a screen. Waiting for the graphics card here does not stop the world.
const ctx=new OffscreenCanvas(12,7).getContext('2d',{willReadFrequently:true})
self.onmessage=({data:{id,bitmap}})=>{
  ctx.drawImage(bitmap,0,0);bitmap.close()
  self.postMessage({id,data:ctx.getImageData(0,0,12,7).data})
}
