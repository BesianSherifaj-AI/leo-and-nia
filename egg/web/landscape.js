import * as T from './vendor/three.module.min.js'

// Install the final material on the first frame, before picture's warm-up
// traversal. The worker only replaces geometry, never a program or light.
export function landscape({mesh,keep}){
  const jobs=new Map(),blank=new T.BufferGeometry()
  for(const [name,size] of [['position',3],['normal',3],['color',3],['uv',2],['detail',1]])
    blank.setAttribute(name,new T.Float32BufferAttribute(size,size))
  blank.setDrawRange(0,0)
  function batch(name,parent,mat,build,initial=blank){
    const m=mesh(parent,initial,mat)
    jobs.set(name,{m,build})
    return m
  }
  let worker
  function fallback(){
    worker?.terminate()
    for(const {m,build} of jobs.values())m.geometry=keep(build())
    jobs.clear()
  }
  function start(){
    try{
      worker=new Worker(new URL('./landscape-worker.js',import.meta.url),{type:'module'})
      worker.onerror=fallback
      worker.onmessage=({data})=>{
        const job=jobs.get(data.name)
        if(!job)return
        const g=keep(new T.BufferGeometry())
        g.setIndex(new T.BufferAttribute(data.index,1))
        for(const [name,array,size] of data.attributes)g.setAttribute(name,new T.BufferAttribute(array,size))
        g.boundingSphere=new T.Sphere(new T.Vector3().fromArray(data.center),data.radius)
        job.m.geometry=g;jobs.delete(data.name)
      }
    }catch{fallback()}
  }
  return {batch,start,dispose(){jobs.clear();worker?.terminate()}}
}
