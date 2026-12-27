import Module from './vendor/manifold/manifold.js'
import {buildModel} from './modellerKernel.js'
import {projectModel} from './modellerRender.js'
self.onmessage=async({data})=>{
  try{
    const lib=await Module()
    lib.setup()
    if(data.resolveMaterials){
      try{data.substance=(await import('./substances.js')).substance}catch{/* Older worlds use the built-in finishes. */}
    }
    const model=buildModel(lib,data)
    model.sprite=projectModel(model)
    self.postMessage({model})
  }catch(e){self.postMessage({error:String(e.message||e)})}
  finally{self.close()}
}
