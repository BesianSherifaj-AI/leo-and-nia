// Three normally packs all expression deltas and uploads one large float
// texture on first use. Keep the authored geometry for animation and picking.
// A draw-only view uses the same Three shader chunks and a sliced half map.
import * as T from './vendor/three.module.min.js'

export function packLayer(out,at,a,stride,half){
  for(let i=0;i<a.count;i++,at+=stride){
    out[at]=half(a.getX(i));out[at+1]=half(a.getY(i));out[at+2]=half(a.getZ(i))
  }
}
const same=x=>x
function storage(g){
  const {position,normal}=g.morphAttributes
  const stride=normal?2:1,count=position.length,width=position[0].count*stride
  const data=new Uint16Array(4*width*count)
  const texture=new T.DataArrayTexture(data,width,1,count)
  texture.type=T.HalfFloatType
  texture.name='Expression deltas'
  const view=Object.create(g)
  view.morphAttributes={}
  let promise,dead=false
  const drop=()=>{
    dead=true;texture.dispose();g.removeEventListener('dispose',drop)
  }
  g.addEventListener('dispose',drop)
  async function fill(gl,pause,cancelled){
    // Native conversion is much faster on recent browsers. Older browsers
    // use Three's converter on the same Uint16Array.
    const native=typeof Float16Array==='function'
    const out=native?new Float16Array(data.buffer):data
    const half=native?same:T.DataUtils.toHalfFloat
    let start=performance.now(),size=0
    for(let i=0;i<count;i++){
      if(dead||cancelled())return
      const at=4*i*width
      packLayer(out,at,position[i],stride*4,half)
      if(normal)packLayer(out,at+4,normal[i],stride*4,half)
      texture.addLayerUpdate(i)
      size+=width*8
      if(i===count-1||size>=750000||performance.now()-start>1.5){
        texture.needsUpdate=true
        gl.initTexture(texture)
        await pause()
        start=performance.now();size=0
      }
    }
  }
  return {view,texture,stride,count,fill:(gl,pause,cancelled,schedule)=>
    promise??=schedule(()=>fill(gl,pause,cancelled))}
}

// All faces use one vertex layout. Only visit expressions that actually
// contribute this frame. Three and the shadow pass keep the dense palette.
const palette=`
uniform int poseCount,poseStride;
uniform vec2 poseWeights[128];
uniform highp sampler2DArray morphTargetsTexture;
vec3 expression(int offset){
  vec3 sum=vec3(0.);
  for(int i=0;i<poseCount;i++){
    vec2 w=poseWeights[i];
    ivec3 at=ivec3(gl_VertexID*poseStride+offset,0,int(w.x));
    sum+=w.y*texelFetch(morphTargetsTexture,at,0).xyz;
  }
  return sum;
}`
export function activeShapes(weights,out){
  let at=0
  for(let i=0;i<weights.length;i++)if(weights[i]){
    out[at++]=i;out[at++]=weights[i]
  }
  return at/2
}

// Keep changing colours, textures and uniforms on the original material.
// Distinct ids force a palette update for primitives sharing a skin finish.
function bind(source,uniforms,flags){
  const m=Object.create(source,{id:{value:new T.Material().id}})
  m._listeners=undefined
  if(flags){
    m.onBeforeCompile=function(s,r){
      source.onBeforeCompile(s,r)
      s.vertexShader=s.vertexShader
        .replace('#include <morphtarget_pars_vertex>',palette)
        .replace('#include <morphtarget_vertex>','transformed+=expression(0);')
        .replace('#include <morphnormal_vertex>','if(poseStride==2)objectNormal+=expression(1);')
      Object.assign(s.uniforms,uniforms)
    }
    m.customProgramCacheKey=()=>source.customProgramCacheKey()+flags
  }else m.uniforms={...source.uniforms,...uniforms}
  return m
}
export function createShapes(gl){
  const packed=new WeakMap(),views=new WeakMap(),owned=new Set()
  function add(o,m,d){
    const g=o.geometry,a=g.morphAttributes,n=a.position?.length||0
    if(!n&&!['Head','Scalp','Neck'].includes(m.name)||n>128||!o.isSkinnedMesh||!m.isMeshStandardMaterial||
       a.color||d?.name!=='EggShadow'||n&&(!g.morphTargetsRelative||o.morphTargetInfluences?.length!==n)||
       g.attributes.position.count*2>gl.capabilities.maxTextureSize||
       !['Head','Neck','Scalp','Lash','Brow','Arms','Pants','Shirt'].includes(m.name))return
    if(views.has(o))return views.get(o)
    let entry=n?packed.get(g):{view:g,stride:0,texture:null,fill:async()=>{}}
    if(!entry){entry=storage(g);packed.set(g,entry);owned.add(entry.texture)
      entry.texture.addEventListener('dispose',()=>owned.delete(entry.texture))}
    const {view,texture,stride}=entry
    const weights=new Float32Array(256),count={value:0}
    const uniforms={poseCount:count,poseStride:{value:stride},poseWeights:{value:weights},
      morphTargetsTexture:{value:texture}}
    const shadow={morphTargetBaseInfluence:{value:1},morphTargetInfluences:{value:o.morphTargetInfluences||[]},
      morphTargetsTexture:uniforms.morphTargetsTexture}
    const draw=Object.create(o)
    draw.geometry=view
    const surface=bind(m,uniforms,'-pose-array-1'),depth=n?bind(d,shadow):d
    draw.material=surface;draw.customDepthMaterial=depth
    const drop=()=>{
      surface.dispose();if(n)depth.dispose();views.delete(o);m.removeEventListener('dispose',drop)
    }
    m.addEventListener('dispose',drop)
    const result={draw,source:m,shadow:d,fill:entry.fill,
      update(){if(n)count.value=activeShapes(o.morphTargetInfluences,weights)}}
    views.set(o,result)
    return result
  }
  return {add,get:o=>views.get(o),dispose(){for(const map of owned)map.dispose()}}
}
