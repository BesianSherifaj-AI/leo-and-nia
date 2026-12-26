// Hot, same-camera A/B measurement. The room, light and post processing remain in both draws.
export default function(s,{room}){
  const picture=room.picture,p=room.decor.parts,scene=room.decor.room.parent
  const roots=['game','hoop','chest','clock','garden','basket','piano','lamp','guitar','bass','accordion','marimba','drums','synth','banner'].map(k=>p[k]).filter(Boolean)
  for(const g of scene.children)if(g.name.startsWith('prop/'))roots.push(g)
  const base=picture.render
  let skip=false
  picture.render=(...args)=>{
    if(!skip)return base(...args)
    const visible=roots.map(g=>g.visible)
    for(const g of roots)g.visible=false
    try{return base(...args)}finally{roots.forEach((g,i)=>g.visible=visible[i])}
  }
  window.propCost=async()=>{
    const samples=[],seen=new Set()
    let bytes=0
    function count(a){if(a&&!seen.has(a)){seen.add(a);bytes+=a.byteLength}}
    for(const root of roots)root.traverse(o=>{
      if(!o.isMesh)return
      for(const q of Object.values(o.geometry.attributes))count(q.array)
      count(o.geometry.index?.array);count(o.instanceMatrix?.array);count(o.instanceColor?.array)
    })
    for(const hide of [false,true]){
      skip=hide
      const {medianMs,p95Ms,queries,programs,render,gpuMs}=await window.lab.speed(12)
      samples.push({hide,medianMs,p95Ms,queries,programs,calls:render.calls,triangles:render.triangles,total:gpuMs?.total})
    }
    skip=false;window.lab.step(0)
    return {roots:roots.length,geometryBytes:bytes,samples}
  }
}
