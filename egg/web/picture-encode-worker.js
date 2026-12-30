// Reads a picture and packs it as JPEG. Waiting for the graphics card here does not stop the world.
self.onmessage=async({data:{id,bitmap,quality}})=>{
  try{
    const canvas=new OffscreenCanvas(bitmap.width,bitmap.height)
    canvas.getContext('2d',{alpha:false,willReadFrequently:true}).drawImage(bitmap,0,0)
    const blob=await canvas.convertToBlob({type:'image/jpeg',quality})
    self.postMessage({id,image:new FileReaderSync().readAsDataURL(blob)})
  }catch(e){self.postMessage({id,error:String(e?.message||e)})}
  finally{bitmap.close()}
}
