self.onmessage=async({data:{id,headers}})=>{
  try{
    const r=await fetch(new URL('./__ln_'+id+'.glb',import.meta.url),{headers,mode:'same-origin',cache:'no-store',credentials:'omit',redirect:'error'})
    const raw=r.ok?await r.arrayBuffer():null
    self.postMessage({raw},raw?[raw]:[])
  }catch{self.postMessage({raw:null})}
}
