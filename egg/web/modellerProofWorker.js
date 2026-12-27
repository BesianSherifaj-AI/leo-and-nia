import {renderModel} from './modellerRender.js'
import {shade} from './modellerMesh.js'
self.onmessage=({data:{model,w,h,views}})=>{
  try{
    const meshes=model.parts.map(p=>shade(p))
    const frames=views.map(view=>{
      const {data,depth,ids}=renderModel(model,w,h,view,meshes)
      return {data,depth,ids,view}
    })
    self.postMessage({frames},frames.flatMap(f=>[f.data.buffer,f.depth.buffer,f.ids.buffer]))
  }catch(e){self.postMessage({error:e.message})}
}
