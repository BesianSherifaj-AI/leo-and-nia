// room.html?setup=outdoor-review.mjs&guide=host|resident
// Recreate the published Build state without a live host, orders or changes to saves.
export default function setup(s,{room,query}){
  const tools=document.createElement('div'),button=document.createElement('button')
  tools.id='tools';tools.hidden=true;button.value='build';tools.append(button);document.body.append(tools)
  const guide=room.decor.outside.getObjectByName('Block grid')
  function mode(key){
    button.setAttribute('aria-pressed',String(key==='host'))
    s.people.Leo.action=key==='resident'?{op:'blocks',list:[],t:0}:null
  }
  window.outdoorCost=()=>measure(window.lab)
  if(!query.has('guide'))return
  mode(query.get('guide'))
  window.checkGuides=async()=>{
    const rows=[]
    for(const key of ['idle','host','resident','idle']){
      mode(key)
      lab.step(0);await room.picture.settled()
      rows.push([key,guide.visible,guide.geometry.drawRange.count,room.picture.gl.info.programs.length])
    }
    mode(query.get('guide'));lab.step(0)
    return rows
  }
}

// Query just the outdoor meshes. Skip frames already timed by picture so
// that GPU queries never overlap. The ground shader remains part of the base.
export async function measure(lab){
  const room=lab.room,gl=room.picture.gl,ctx=gl.getContext()
  const ext=gl.extensions.get('EXT_disjoint_timer_query_webgl2')
  if(!ext)return {available:false}
  const {wild,outside}=room.decor,objects=new Set()
  for(const root of wild.site.children)if(root.position.x||root.position.z)root.traverse(o=>{
    if(o.isMesh||o.isLine)objects.add(o)
  })
  for(const o of outside.children)if(o.isInstancedMesh&&o.instanceMatrix.count===54)objects.add(o)
  const orig=gl.renderBufferDirect,frames=[],next=()=>new Promise(requestAnimationFrame)
  const programs=gl.info.programs.length
  let frame
  gl.renderBufferDirect=function(cam,scene,g,m,o,group){
    if(!objects.has(o)||ctx.getQuery(ext.TIME_ELAPSED_EXT,ctx.CURRENT_QUERY))
      return orig.call(this,cam,scene,g,m,o,group)
    const q=ctx.createQuery()
    ctx.beginQuery(ext.TIME_ELAPSED_EXT,q)
    try{return orig.call(this,cam,scene,g,m,o,group)}
    finally{ctx.endQuery(ext.TIME_ELAPSED_EXT);frame.push(q)}
  }
  try{
    for(let i=0;i<18;i++){
      await next()
      frame=[];lab.step(0)
      if(frame.length)frames.push(frame)
    }
  }finally{gl.renderBufferDirect=orig}
  await next();await next()
  const totals=[]
  for(const qs of frames){
    if(ctx.getQueryParameter(qs.at(-1),ctx.QUERY_RESULT_AVAILABLE))
      totals.push(qs.reduce((a,q)=>a+ctx.getQueryParameter(q,ctx.QUERY_RESULT)*1e-6,0))
    for(const q of qs)ctx.deleteQuery(q)
  }
  totals.sort((a,b)=>a-b)
  return {programs,after:gl.info.programs.length,disjoint:ctx.getParameter(ext.GPU_DISJOINT_EXT),
    calls:lab.info().calls,bytes:lab.info().bytes,samples:totals.map(v=>+v.toFixed(3))}
}
