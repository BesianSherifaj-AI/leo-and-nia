self.onmessage=async({data:{id,source,width,height}})=>{
  try{
    const image=await createImageBitmap(source,{resizeWidth:width,resizeHeight:height,
      resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'})
    source.close?.()
    self.postMessage({id,image},[image])
  }catch(error){
    self.postMessage({id,error:String(error),source},[source])
  }
}
self.postMessage({ready:true})
