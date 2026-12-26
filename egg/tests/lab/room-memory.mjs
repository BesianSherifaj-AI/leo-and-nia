// Approximate allocations requested from this one WebGL context. Excludes
// driver padding, shader caches, the compositor and other pages. Lab only.
export function ledger(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  const bytes={textures:0,renderbuffers:0,buffers:0},size=new WeakMap(),textures=new Map(),buffers=new Map()
  let unit=gl.TEXTURE0,rb,peak=0
  function assign(object,kind,n){
    if(!object||!Number.isFinite(n))return
    bytes[kind]+=n-(size.get(object)||0);size.set(object,n)
    peak=Math.max(peak,bytes.textures+bytes.renderbuffers+bytes.buffers)
  }
  function observe(key,fn){
    const original=gl[key]
    gl[key]=function(...args){const result=original.apply(this,args);fn(...args);return result}
  }
  function stride(format){
    if([gl.RGBA32F,gl.RGBA32UI,gl.RGBA32I].includes(format))return 16
    if([gl.RGBA16F,gl.RGBA16UI,gl.RGBA16I,gl.RG32F,gl.DEPTH32F_STENCIL8].includes(format))return 8
    if([gl.R8,gl.R8UI].includes(format))return 1
    if([gl.RG8,gl.R16F,gl.R16UI,gl.DEPTH_COMPONENT16].includes(format))return 2
    return 4
  }
  const id=t=>unit*65536+t
  observe('activeTexture',u=>unit=u)
  observe('bindTexture',(t,o)=>textures.set(id(t),o))
  function storage(t,levels,format,w,h,d=1){
    let n=0
    for(let i=0;i<levels;i++){
      n+=Math.max(1,w>>i)*Math.max(1,h>>i)*(t===gl.TEXTURE_3D?Math.max(1,d>>i):d)
    }
    assign(textures.get(id(t)),'textures',n*stride(format)*(t===gl.TEXTURE_CUBE_MAP?6:1))
  }
  observe('texStorage2D',storage);observe('texStorage3D',storage)
  observe('texImage2D',(t,level,f,w,h,...args)=>{
    if(level!==0)return
    const source=args.at(-1)
    storage(t,1,f,args.length===1?source?.width:w,args.length===1?source?.height:h)
  })
  observe('bindRenderbuffer',(_,o)=>rb=o)
  observe('renderbufferStorage',(_,f,w,h)=>assign(rb,'renderbuffers',stride(f)*w*h))
  observe('renderbufferStorageMultisample',(_,s,f,w,h)=>assign(rb,'renderbuffers',stride(f)*w*h*Math.max(1,s)))
  observe('bindBuffer',(t,o)=>buffers.set(t,o))
  observe('bufferData',(t,data)=>assign(buffers.get(t),'buffers',typeof data==='number'?data:data?.byteLength))
  for(const [method,kind] of [['deleteBuffer','buffers'],['deleteTexture','textures'],['deleteRenderbuffer','renderbuffers']])
    observe(method,o=>assign(o,kind,0))
  return ()=>({...bytes,peak,live:bytes.textures+bytes.renderbuffers+bytes.buffers})
}
