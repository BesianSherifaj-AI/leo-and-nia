// Metres per repeat, base sRGB, roughness, metallic fraction and optional opacity.
// This table also supplies defaults to tests/lab/materials/build.py. Append new
// rows at the end so saved block layers keep their indices.
import * as T from './vendor/three.module.min.js'

const catalogue = `
oak        1.50 bc9163 .49 0
walnut     1.32 81543b .42 0
pine       1.34 d1ae7a .56 0
ash        1.52 c9b393 .51 0
teak       1.50 a46b3e .46 0
plank      2.20 b18a61 .57 0
stone      1.75 969187 .79 0
granite    1.10 88847f .36 0
marble     2.30 d8d4cb .27 0
limestone  1.65 c6b99e .71 0
slate      1.70 525961 .64 0
sandstone  1.84 c9a783 .77 0
brick      1.20 a35b43 .79 0
whitebrick 1.20 d9d4c9 .73 0
plaster    1.45 e0dbcf .84 0
concrete   2.40 a6a29b .78 0
tile       1.20 d7d8d2 .26 0
terrazzo   1.15 c2b6a6 .35 0
steel       .85 989fa3 .34 .92
aluminum    .83 bdc0bf .43 .91
iron        .80 545455 .61 .78
brass       .74 d3aa63 .31 .96
copper      .78 c3815b .37 .96
gold        .77 eac268 .25 .98
chrome      .62 c4c8c8 .14 1
rust        .88 965333 .82 .26
linen       .36 c5b49c .89 0
cotton      .30 dbd6cb .91 0
wool        .45 86847c .95 0
velvet      .40 734944 .85 0
canvas      .49 b6a381 .87 0
denim       .34 455d72 .86 0
leather     .58 754332 .53 0
suede       .48 9a7056 .81 0
paper       .37 e3ded5 .81 0
cardboard   .65 b28f65 .80 0
plastic     .42 c8c5bf .37 0
vinyl       .43 6c7273 .44 0
rubber      .48 313234 .72 0
soil       1.10 624935 .92 0
sand       1.35 d5bd94 .83 0
grass      1.45 637744 .91 0
snow       1.90 e1e5e7 .76 0
ice        1.62 b8d4db .22 0 .80
glass      1.25 d5e3e5 .08 0 .19
frosted    1.12 d2dddc .52 0 .66
smoked     1.30 58636b .13 0 .49
mirror     1.20 e2e4e4 .06 1
`
const surfaces = catalogue.trim().split('\n').map(row => {
  const [name, scale, hex, roughness, metalness, opacity=1] = row.split(/\s+/)
  return {name, scale:+scale, color:parseInt(hex,16), roughness:+roughness, metalness:+metalness, opacity:+opacity}
})
export const names = Object.freeze(surfaces.map(s => s.name))
const aliases = {
  wood:'oak', log:'oak', timber:'oak', planks:'plank', floor:'plank', rock:'stone',
  bricks:'brick', whitebrickwall:'whitebrick', tiles:'tile', ceramic:'tile', cement:'concrete',
  metal:'steel', aluminium:'aluminum', stainless:'steel', stainlesssteel:'steel',
  fabric:'linen', cloth:'cotton', rug:'wool', dirt:'soil', leaves:'grass', leaf:'grass',
  clearglass:'glass', frostedglass:'frosted', smokedglass:'smoked', tintedglass:'smoked',
  paint:'plaster', wall:'plaster', default:'plaster'
}
export function layer(name) {
  let key=String(name).toLowerCase().replace(/[ _-]/g,'')
  const index=names.indexOf(Object.hasOwn(aliases,key) ? aliases[key] : key)
  return index<0 ? names.indexOf('plaster') : index
}

// Textures have one shared owner per page. All compiled materials reference the
// same mutable bindings, so changing tier never rebuilds the shader or meshes.
const resolution = Object.freeze({low:128, medium:256, high:256, cinema:512})
const details = ['oak','marble']
const active = {value:false}
const bindings = names.map((_,i)=>({base:{value:null}, normal:{value:null}, index:{value:i}}))
let quality='high', bank=null, job=null, renderer=null

function textures({base,normal,size,depth}) {
  const make = (pixels, color) => {
    const t = new T.DataArrayTexture(pixels,size,size,depth)
    t.name = color ? 'Surfaces / sRGB + roughness' : 'Surfaces / normals + occlusion'
    t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
    return t
  }
  return {base:make(base,true),normal:make(normal,false)}
}
function install(next) {
  for (const [i,b] of bindings.entries()) {
    const hi = next?.detail ? next.quality==='high' ? (i<8?i:-1) : details.indexOf(names[i]) : -1
    const maps = hi>=0 ? next.detail : next
    b.base.value=maps?.base ?? null
    b.normal.value=maps?.normal ?? null
    b.index.value=hi>=0 ? hi : i
  }
  active.value=!!next
  release(bank)
  bank=next
}
function release(old) {
  for (const pair of [old,old?.detail]) {
    pair?.base.dispose()
    pair?.normal.dispose()
  }
}
function cancel() {
  if (!job) return
  job.worker.terminate()
  job.resolve(null)
  job=null
}

// A cold quality selection costs nothing. loadMaterials() explicitly prewarms
// the arrays and returns {base,normal,detail,quality}, or null if superseded.
export function setMaterialQuality(q,gl) {
  if (gl?.isWebGLRenderer) renderer=gl
  quality=Object.hasOwn(resolution,q) ? q : 'high'
  return bank || job ? loadMaterials() : Promise.resolve(null)
}
// Reserve through Three so it owns the sampler and disposal. Upload bounded
// row ranges and generate the mip chain once, not after every layer.
async function prewarm(next,worker) {
  if (!renderer || renderer.getContext().isContextLost()) return
  for (const pair of [next,next.detail]) {
    if (!pair) continue
    for (const map of [pair.base,pair.normal]) {
      if (job?.worker!==worker) return
      const {depth,width,height,data}=map.image,ctx=renderer.getContext()
      const state=renderer.state,kind=ctx.TEXTURE_2D_ARRAY
      map.source.dataReady=false
      try{renderer.initTexture(map)}finally{map.source.dataReady=true}
      const handle=renderer.properties.get(map).__webglTexture
      if(!handle)throw Error('No texture storage')
      let start=performance.now(),total=0
      const rows=Math.min(height,Math.floor(524288/(4*width)))
      for(let layer=0;layer<depth;layer++)for(let y=0;y<height;y+=rows){
        // Yield even on a fast host, to cap bytes outstanding in the driver.
        if(total>=1572864||performance.now()-start>=2.2){
          await new Promise(resolve=>setTimeout(resolve,3))
          if(job?.worker!==worker)return
          total=0;start=performance.now()
        }
        state.activeTexture(ctx.TEXTURE0)
        state.bindTexture(kind,handle,ctx.TEXTURE0)
        ctx.pixelStorei(ctx.UNPACK_FLIP_Y_WEBGL,false)
        ctx.pixelStorei(ctx.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
        const h=Math.min(height-y,rows)
        ctx.texSubImage3D(kind,0,0,y,layer,width,h,1,ctx.RGBA,ctx.UNSIGNED_BYTE,data,(layer*height+y)*width*4)
        total+=h*width*4
      }
      ctx.generateMipmap(kind)
      state.unbindTexture()
      await new Promise(resolve=>setTimeout(resolve,3))
    }
  }
}
export function loadMaterials(q=quality) {
  quality=Object.hasOwn(resolution,q) ? q : 'high'
  if (job?.quality===quality) return job.promise
  cancel()
  if (bank?.quality===quality) return Promise.resolve(bank)
  const promise = new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./textures/surfaces/decode.js',import.meta.url),{type:'module'})
    job={worker,resolve,quality}
    async function finished(error,data) {
      if (job?.worker!==worker) return
      worker.terminate()
      let next
      try {
        if (error) throw Error(error)
        next={...textures(data.main),detail:data.extra ? textures(data.extra) : null,quality}
        await prewarm(next,worker)
        if (job?.worker!==worker) { release(next); return }
        job=null
        install(next)
        resolve(next)
      } catch (failure) {
        release(next)
        if (job?.worker===worker) job=null
        reject(failure)
      }
    }
    worker.onerror=e=>finished(e.message || 'Cannot start surface decoder')
    worker.onmessage=({data})=>finished(data.error,data)
    // Keep wood and the two most common stones sharp at arm's length.
    // A full second 512px bank in studio and stream costs 192 MiB extra.
    worker.postMessage({size:resolution[quality],depth:names.length,detail:quality==='cinema',close:quality==='high'})
  })
  if (job) job.promise=promise
  return promise
}
export function disposeMaterials() {
  cancel()
  install(null)
  renderer=null
  for (const mat of pool.values()) mat.dispose()
  pool.clear()
}

// Local positions in metres keep the texture attached to a moving object and
// respect nonuniform scaling, including the scale of each block in a batch.
const varyings=`
varying vec3 vSurfacePos, vSurfaceN;
varying vec2 vSurfaceUV;
varying float vSurfaceSeed;
`
const projection=`
  mat3 surfaceAxes=mat3(modelMatrix);
  vSurfaceSeed=0.;
  #ifdef USE_BATCHING
    surfaceAxes*=mat3(batchingMatrix);
  #endif
  #ifdef USE_INSTANCING
    surfaceAxes*=mat3(instanceMatrix);
    vSurfaceSeed=fract(float(gl_InstanceID)*.61803399);
  #endif
  vec3 surfaceSize=max(vec3(1.e-6),vec3(length(surfaceAxes[0]),length(surfaceAxes[1]),length(surfaceAxes[2])));
  vSurfacePos=transformed*surfaceSize;
  vSurfaceN=objectNormal/surfaceSize;
  vSurfaceUV=uv;
`
const declarations=`
uniform highp sampler2DArray surfaceBase, surfaceNormal;
uniform bool surfaceReady;
uniform float surfaceLayer, surfaceWear, surfaceScale, surfaceWarp;
uniform vec2 surfaceOffset, surfaceAngle;
uniform vec4 surfaceReference;

void readSurface(vec2 pos, vec2 dx, vec2 dy, float weight, inout vec4 colorRough, inout vec3 slopeAO) {
  if(weight<.001) return;
  vec2 angle=surfaceAngle * (vSurfaceSeed>.5 ? -1. : 1.);
  mat2 rot=mat2(angle,vec2(-angle.y,angle.x));
  vec2 co=rot*pos+surfaceOffset+vSurfaceSeed*vec2(.881,1.31);
  co+=surfaceWarp*sin(co.yx*vec2(3.08,2.73));
  vec3 uvw=vec3(co,surfaceLayer);
  vec4 albedo=textureGrad(surfaceBase,uvw,rot*dx,rot*dy);
  vec4 map=textureGrad(surfaceNormal,uvw,rot*dx,rot*dy);
  colorRough+=weight*albedo;
  slopeAO+=weight*vec3(((map.xy*2.-1.)*rot)/max(.32,2.*map.z-1.),map.a);
}
`
const shading=`
  vec3 surfaceSlope=vec3(0.);
  float surfaceAO=1., surfaceRough=1.;
  vec3 surfaceDx=dFdx(vSurfacePos), surfaceDy=dFdy(vSurfacePos);
  vec3 viewDx=dFdx(-vViewPosition), viewDy=dFdy(-vViewPosition);
  vec2 chartSize=fwidth(vSurfaceUV);
  vec3 localNormal=normalize(vSurfaceN);
  float surfaceCurve=length(fwidth(localNormal))/max(.00001,length(viewDx)+length(viewDy));
  if(surfaceReady) {
    // Tangent-space slopes, not normals, blend to zero on a flat tile.
    // Gradients are obtained before branching so even a bevel has stable mip LOD.
    vec3 weights=abs(localNormal);
    weights*=weights; weights*=weights; weights*=weights;
    weights=max(weights-.0005,vec3(0.));
    weights/=max(dot(weights,vec3(1.)),.00001);
    vec3 p=vSurfacePos*surfaceScale, dx=surfaceDx*surfaceScale, dy=surfaceDy*surfaceScale;
    vec4 cr=vec4(0.);
    vec3 x=vec3(0.), y=vec3(0.), z=vec3(0.);
    readSurface(p.zy,dx.zy,dy.zy,weights.x,cr,x);
    readSurface(p.xz,dx.xz,dy.xz,weights.y,cr,y);
    readSurface(p.xy,dx.xy,dy.xy,weights.z,cr,z);
    surfaceSlope=vec3(y.x+z.x,x.y+z.y,x.x+y.y);
    surfaceAO=x.z+y.z+z.z;
    surfaceRough=cr.a/surfaceReference.a;
    diffuseColor.rgb*=cr.rgb/surfaceReference.rgb;
    if(surfaceWear>0.) {
      // Curvature picks up small roundovers. Chart edges add a narrow scuff
      // to unrounded box faces. UV-less meshes still get curvature wear.
      float edge=smoothstep(8.,75.,surfaceCurve);
      if(min(chartSize.x,chartSize.y)>0. && max(max(weights.x,weights.y),weights.z)>.999) {
        vec2 d=min(vSurfaceUV,1.-vSurfaceUV)/chartSize;
        float metres=min(d.x,d.y)*min(length(viewDx),length(viewDy));
        if(metres>=0.) edge=max(edge,1.-smoothstep(.0003,.006,metres));
      }
      float scuff=surfaceWear*edge*clamp(.72+surfaceSlope.x*2.,.15,1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,min(vec3(.8),diffuseColor.rgb*1.28+.04),scuff);
      surfaceRough=mix(surfaceRough,.76,scuff);
    }
  }
`
const perturb=`
  if(surfaceReady) {
    vec3 r1=cross(viewDy,normal), r2=cross(normal,viewDx);
    float det=dot(viewDx,r1);
    vec3 grad=dot(surfaceSlope,surfaceDx)*r1+dot(surfaceSlope,surfaceDy)*r2;
    if(abs(det)>1.e-14) normal=normalize(abs(det)*normal+sign(det)*grad);
  }
`
const uvLocked = new Set(['oak','walnut','pine','ash','teak','plank','brick','whitebrick','tile','sandstone','slate','denim','steel','aluminum'])
const pool = new Map()

class SurfaceMaterial extends T.MeshStandardMaterial {
  onBeforeRender(gl) { renderer=gl }
  copy(other) {
    super.copy(other)
    this.surfaceUniforms=other.surfaceUniforms
    return this
  }
  customProgramCacheKey() { return 'egg-surfaces-1' }
  onBeforeCompile(shader) {
    Object.assign(shader.uniforms,this.surfaceUniforms)
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n'+projection)
    shader.fragmentShader=varyings+declarations+shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n'+shading)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*surfaceRough,.04,1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+perturb)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=surfaceAO;')
  }
}

// Same options share a material. Clone before changing per-mesh properties.
// color replaces the nominal albedo, retaining texture contrast. scale is the
// repeat distance in metres, seed can be a number or string, wear is 0..1.
export function material(name, {color,scale,seed=0,wear=0}={}) {
  const i=layer(name), s=surfaces[i], b=bindings[i]
  const tint=new T.Color(color ?? s.color)
  scale=Number.isFinite(scale) && scale>0 ? scale : s.scale
  wear=Number.isFinite(wear) ? T.MathUtils.clamp(wear,0,1) : 0
  const key=[i,tint.r,tint.g,tint.b,scale,wear,seed].join('/')
  if (!job && !bank && typeof Worker!=='undefined') {
    loadMaterials().catch(error=>console.warn('Surface textures unavailable',error))
  }
  if (pool.has(key)) return pool.get(key)
  const m=new SurfaceMaterial({
    color:tint, roughness:s.roughness, metalness:s.metalness, opacity:s.opacity,
    transparent:s.opacity<1, depthWrite:s.opacity===1, side:s.opacity<1 ? T.DoubleSide : T.FrontSide
  })
  m.name='Surface / '+s.name
  m.userData.surface=i
  const ref=new T.Color(s.color)
  let hash=2166136261
  for (const char of s.name+'/'+seed) hash=Math.imul(hash^char.charCodeAt(0),16777619)
  const random=()=>((hash=Math.imul(hash,1664525)+1013904223)>>>0)/4294967296
  const locked=uvLocked.has(s.name)
  const angle=locked ? Math.PI*Math.round(random()) : Math.PI*2*random()
  m.surfaceUniforms={
    surfaceReady:active,surfaceBase:b.base,surfaceNormal:b.normal,surfaceLayer:b.index,
    surfaceReference:{value:new T.Vector4(ref.r,ref.g,ref.b,s.roughness)},
    surfaceOffset:{value:new T.Vector2(random(),random())},
    surfaceAngle:{value:new T.Vector2(Math.cos(angle),Math.sin(angle))},
    surfaceWarp:{value:locked ? 0 : .048}, surfaceScale:{value:1/scale}, surfaceWear:{value:wear}
  }
  pool.set(key,m)
  m.addEventListener('dispose',()=>{if(pool.get(key)===m) pool.delete(key)})
  return m
}
