import * as T from './vendor/three.module.min.js'

import {glassInputs,thinFragment,releaseGlassTile,glassLight} from './thin-glass.js'
import {names,surfaces,layer,substance,lookup,filmStyle} from './material-data.js'
export {names,layer,lookup as knownSurface} from './material-data.js'

// Textures have one shared owner per page. All compiled materials reference the
// same mutable bindings, so changing tier never rebuilds the shader or meshes.
const resolution = Object.freeze({low:128, medium:256, high:256, cinema:256})
// Floors and paths are seen at a flat angle. Without this their pattern turns to mush a few steps away.
const sharpness = Object.freeze({low:1, medium:4, high:4, cinema:8})
const details = ['oak','marble']
const daylight={value:1},rain={value:0},outsideOnly={value:false},seconds={value:0}
export function setSurfaceWeather(value,external=false,time=0,hour=15){
  daylight.value=T.MathUtils.smoothstep(hour,5,8)*(1-T.MathUtils.smoothstep(hour,17,20))
  outsideOnly.value=external
  rain.value=T.MathUtils.clamp(Number(value)||0,0,1)
  seconds.value=Number.isFinite(time)?time:0
}
const active = {value:false}
const bindings = surfaces.map((_,i)=>({base:{value:null}, normal:{value:null}, index:{value:i}}))
let reflectRoom
let quality='high', bank=null, job=null, renderer=null

function textures({base,normal,size,depth},anisotropy) {
  const make = (pixels, color) => {
    const t = new T.DataArrayTexture(pixels,size,size,depth)
    t.name = color ? 'Surfaces / sRGB + roughness' : 'Surfaces / normals + occlusion'
    t.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = anisotropy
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
  mainBase.value=next?.base??null;mainNormal.value=next?.normal??null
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
export function setMaterialQuality(q,gl,reflect) {
  if(reflect)reflectRoom=reflect
  if(gl?.isWebGLRenderer){
    renderer=gl
    // The opaque colour buffer used for refraction also occupies graphics memory.
    gl.transmissionResolutionScale=({low:.25,medium:.275,high:.30,cinema:.28})[q]??.30
  }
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
        // Keep only one large mip bank resident while a quality change uploads.
        if(bank&&bank.quality!==quality)install(null)
        const sharp=sharpness[quality]
        next={...textures(data.main,sharp),detail:data.extra ? textures(data.extra,sharp) : null,quality}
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
    worker.postMessage({size:resolution[quality],depth:surfaces.length,detail:quality==='cinema',close:quality==='high'})
  })
  if (job) job.promise=promise
  return promise
}
export function disposeMaterials() {
  cancel()
  install(null)
  renderer=null
  reflectRoom=null
  for (const mat of pool.values()) mat.dispose()
  pool.clear()
  releaseGlassTile()
  maskBank?.dispose();maskBank=null;maskSlots.clear()
}

// Local positions in metres keep the texture attached to a moving object and
// respect nonuniform scaling, including the scale of each block in a batch.
const varyings=`
varying vec3 vSurfacePos, vSurfaceN;
varying vec2 vSurfaceUV;
varying float vSurfaceSeed,vSurfaceOutdoors;
`
// Merging a bench erases the lengths of its individual rails. Keep a
// direction and an independent cut from the log on each part before merging.
export function markTimber(geometry,finish,axis){
  if(!finish.defines?.TIMBER)return
  geometry.computeBoundingBox()
  const size=geometry.boundingBox.getSize(new T.Vector3())
  const center=geometry.boundingBox.getCenter(new T.Vector3())
  const tangent=axis||new T.Vector3()
  if(!axis)tangent.setComponent(size.y>size.x&&size.y>=size.z?1:size.z>size.x?2:0,1)
  const cut=(Math.sin(center.dot(new T.Vector3(13.72,35.4,59.6)))*1331.49)%1
  const count=geometry.attributes.position.count,values=new Float32Array(count*4)
  for(let j=0;j<count;j++){
    tangent.toArray(values,j*4)
    values[j*4+3]=cut
  }
  geometry.setAttribute('timberCut',new T.BufferAttribute(values,4))
}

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
  vec4 surfaceWorld=vec4(transformed,1.);
  #ifdef USE_INSTANCING
    surfaceWorld=instanceMatrix*surfaceWorld;
  #endif
  surfaceWorld=modelMatrix*surfaceWorld;
  vSurfacePos=transformed*surfaceSize;
  vSurfaceN=objectNormal/surfaceSize;
  #ifdef LAMINATED
    // Arc length and distance around the section follow even a curved joist.
    vSurfacePos=vec3(uv,0.);
    vSurfaceN=vec3(0.,0.,1.);
  #elif defined(TIMBER) || defined(BATCH_ART)
    #ifdef TIMBER
      vec3 grain=timberCut.xyz;
      vSurfaceSeed=fract(vSurfaceSeed+timberCut.w);
    #else
      vec3 grain=vec3(0.);
    #endif
    // A scaled or instanced unit box still has its dimensions in the matrix.
    if(dot(grain,grain)<.5){
      grain=surfaceSize.y>max(surfaceSize.x,surfaceSize.z)?vec3(0.,1.,0.):
        surfaceSize.z>surfaceSize.x?vec3(0.,0.,1.):vec3(1.,0.,0.);
    }
    #ifdef BATCH_ART
      if(aMatFinish.w==4.)
    #endif
    {
      vec3 axis=abs(grain.z)<.94?vec3(0.,0.,1.):vec3(1.,0.,0.);
      vec3 across=normalize(cross(axis,grain));
      mat3 frame=mat3(grain,across,cross(grain,across));
      vSurfacePos=vSurfacePos*frame;
      vSurfaceN=vSurfaceN*frame;
    }
  #endif
  #ifdef GLASS_SHELL
    vGlassEdge=glassEdge;
  #endif
  vSurfaceUV=uv;
  vSurfaceOutdoors=step(6.94,length(surfaceWorld.xz));
`
const declarations=`
uniform highp sampler2DArray surfaceBase, surfaceNormal;
uniform bool surfaceReady;
uniform float surfaceLayer, surfaceWear, surfaceScale, surfaceWarp;
uniform vec2 surfaceOffset, surfaceAngle;
uniform vec4 surfaceReference;
uniform float surfaceRain,surfaceSeconds;
uniform bool surfaceExterior;
uniform vec4 surfaceFinish, surfacePattern, surfaceInk;
#ifdef BATCH_ART
uniform highp sampler2DArray surfaceMasks;
#endif
#ifdef HAND_DRAWN
uniform sampler2D surfaceDrawing;
#endif

float hashTile(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float pigmentMask(vec2 uv,vec2 dx,vec2 dy){
  float k=surfacePattern.x;
  vec2 p=uv*8.;
  float w=clamp(8.*max(length(dx),length(dy)),.002,.5);
  if(k<.5)return 0.;
  if(k<1.5)return smoothstep(.25-w,.25+w,abs(fract(p.y)-.5));
  if(k<2.5)return .5+.5*smoothstep(-w,w,sin(p.x*3.14159)*sin(p.y*3.14159))*2.-.5;
  if(k<3.5)return 1.-smoothstep(.23-w,.23+w,length(fract(p)-.5));
  if(k<4.5)return .5+.5*cos(58.*length(fract(uv)-.5));
  if(k<5.5)return .5+.5*sin(6.283185*(p.x+p.y+floor(p.y)*.25));
  #ifdef BATCH_ART
    if(k>6.5)return texture(surfaceMasks,vec3(fract(uv),surfacePattern.w)).r;
  #endif
  #ifdef HAND_DRAWN
    return textureGrad(surfaceDrawing,uv,dx,dy).r;
  #endif
  return .5+.5*sin(6.283185*dot(uv,surfacePattern.yz)+surfacePattern.w);
}

void readSurface(vec2 pos, vec2 dx, vec2 dy, float weight, inout vec4 colorRough, inout vec3 slopeAO) {
  if(weight<.001) return;
  vec2 angle=surfaceAngle * (vSurfaceSeed>.5 ? -1. : 1.);
  mat2 rot=mat2(angle,vec2(-angle.y,angle.x));
  vec2 co=rot*pos+surfaceOffset+vSurfaceSeed*vec2(.881,1.31);
  // One radial cut spans about 34 cm across the grain, 1.6 m along it.
  // The separate gradients stop a change of board from smearing the mip.
  if(surfaceFinish.w==4.){
    vec2 cut=vec2(1.,4.5);
    co*=cut;
    rot=mat2(rot[0]*cut,rot[1]*cut);
  }
  co+=surfaceWarp*sin(co.yx*vec2(3.08,2.73));
  // Two differently offset samples fade through one another over several
  // tiles. Keep masonry and weaves aligned so their joints stay continuous.
  vec3 uvw=vec3(co,surfaceLayer);
  vec4 albedo=textureGrad(surfaceBase,uvw,rot*dx,rot*dy);
  vec4 map=textureGrad(surfaceNormal,uvw,rot*dx,rot*dy);
  if(surfaceWarp>0.){
    float f=.5+.5*sin(dot(co,vec2(1.47,2.11))+sin(dot(co,vec2(-1.23,.86))));
    f=smoothstep(.08,.92,f);
    vec3 shift=vec3(.376,.539,0.);
    albedo=mix(albedo,textureGrad(surfaceBase,uvw+shift,rot*dx,rot*dy),f);
    map=mix(map,textureGrad(surfaceNormal,uvw+shift,rot*dx,rot*dy),f);
  }
  // At normal viewing distances the broad reflection dominates worked alloys.
  if(surfaceFinish.w==8.){
    albedo=mix(albedo,surfaceReference,.9);
    map.xy=mix(map.xy,vec2(.5),.67);
  }
  if(surfaceFinish.w==9.){
    // Small dye changes follow creases in the hide.
    float crease=smoothstep(.03,.15,length(map.xy-.5));
    albedo.a+=.09*crease;
    albedo.rgb*=1.-.24*crease;
  }
  if(surfaceFinish.w==10.){
    // Translucent minerals have a milky matrix around the clearest veins.
    float vein=smoothstep(.32,.81,albedo.g);
    albedo.rgb=mix(albedo.rgb,vec3(.78,.63,.39),vein*.45);
  }
  if(surfacePattern.x>.5){
    float mask=pigmentMask(rot*pos,rot*dx,rot*dy);
    albedo.rgb*=mix(vec3(1.),surfaceInk.rgb,mask*surfaceInk.a);
  }
  if(surfaceFinish.y>0.){
    float brush=sin(co.y*900.+2.7*sin(co.x*4.))+sin(co.y*1382.+3.*sin(co.y*275.));
    float fade=1.-smoothstep(.00045,.003,max(abs((rot*dx).y),abs((rot*dy).y)));
    // Small interrupted nicks disappear before they can sparkle at distance.
    vec2 tool=co*vec2(17.,470.);
    float nick=step(.93,hashTile(floor(tool)))*(1.-smoothstep(.03,.19,abs(fract(tool.y)-.53)));
    nick*=smoothstep(.9,2.4,gl_FragCoord.w);
    map.y+=(.017*brush*fade+.067*nick)*surfaceFinish.y;
    albedo.a+=.14*nick;
    albedo.a+=.058*brush*surfaceFinish.y*fade;
  }
  if(surfaceFinish.w==4.){
    // Coarser bands of heartwood survive when the pores fall below a pixel.
    // A slowly changing sample offset keeps long boards from repeating.
    vec2 wide=vec2(.76,.4);
    vec2 delta=vec2(.47,.21+.012*sin(co.x*5.+co.y*1.3));
    vec3 figure=textureGrad(surfaceBase,vec3(co*wide+delta,surfaceLayer),wide*(rot*dx),wide*(rot*dy)).rgb;
    albedo.rgb*=clamp(vec3(1.)+.53*(figure/surfaceReference.rgb-1.),vec3(.62),vec3(1.32));
    // The normal is already in physical units in the sawed wood maps.
    rot=mat2(angle,vec2(-angle.y,angle.x));
  }
  if(surfaceFinish.w==2.){
    albedo.rgb=mix(albedo.rgb,surfaceReference.rgb,.57);
    map.xy=mix(map.xy,vec2(.5),.47);
  }
  if(surfaceFinish.w>0.&&surfaceFinish.w<4.){

    float density=surfaceFinish.w==1.?630.:surfaceFinish.w==2.?335.:680.;
    vec2 micro=co*(density/surfaceScale);
    float fine=hashTile(floor(micro));
    float keep=1.-smoothstep(.45,1.65,density*max(length(dx),length(dy))/surfaceScale);
    float f=(fine-.5)*keep;
    if(surfaceFinish.w==1.){
      albedo.rgb*=1.+.71*f;
      map.xy+=vec2(f,-f)*.16;
    }else if(surfaceFinish.w==2.){
      float pit=step(.957,fine)*(1.-smoothstep(.08,.43,length(fract(micro)-.5)))*keep;
      albedo.rgb*=1.+.33*f-pit*.84;
      map.xy+=vec2(f,-f)*.1-pit*(fract(micro)-.5);
    }else if(surfaceFinish.w==3.){
      albedo.rgb*=.68+smoothstep(.71,1.,fine)*keep*2.45;
      albedo.a*=.88+f*.5;
    }
  }
  colorRough+=weight*albedo;
  slopeAO+=weight*vec3(((map.xy*2.-1.)*rot)/max(.32,2.*map.z-1.),map.a);
}
`
const shading=`
  vec3 surfaceSlope=vec3(0.);
  float surfaceAO=1., surfaceRough=1.,surfaceBead=0.,surfaceWet=0.;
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
    surfaceSlope=surfaceFinish.x*vec3(y.x+z.x,x.y+z.y,x.x+y.y);
    surfaceAO=x.z+y.z+z.z;
    if(surfaceFinish.w==4.&&weights.x>.01){
      // Cross-sections expose growth rings instead of more longitudinal stripes.
      float radius=length(vSurfacePos.yz+surfaceOffset*.26);
      float phase=radius*2150.+1.5*sin(radius*169.);
      float visible=1.-smoothstep(.00045,.002,max(length(surfaceDx.yz),length(surfaceDy.yz)));
      float endWood=.84+.05*sin(radius*131.)+.14*visible*sin(phase);
      cr.rgb=mix(cr.rgb,surfaceReference.rgb*endWood,weights.x*.72);
    }
    if(surfaceFinish.w==12.){
      // Fine, darker mineral lines and a quieter polished calcite field.
      float inclusion=1.-smoothstep(.23,.61,cr.g);
      cr.rgb*=1.-.28*inclusion;
      cr.a+=.025*inclusion;
    }
    if(surfaceFinish.w==1.){
      // Nap lifts the silhouette and catches light across the weave.
      float nap=hashTile(floor((vSurfacePos.xy+vSurfacePos.zz*vec2(.41,.8))*570.));
      nap=mix(nap,.5,smoothstep(.0008,.0025,max(length(viewDx),length(viewDy))));
      float tip=pow(clamp(1.-abs(dot(normalize(vViewPosition),normalize(cross(viewDx,viewDy)))),0.,1.),3.);
      diffuseColor.rgb+=sqrt(max(vec3(0.),diffuseColor.rgb))*.56*tip*(.71+.29*nap);
    }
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
      float cavity=clamp((1.-surfaceAO)*2.+max(0.,surfaceRough-1.)*.6,0.,1.);
      diffuseColor.rgb*=1.-surfaceWear*cavity*.48;
      float scuff=surfaceWear*edge*clamp(.72+surfaceSlope.x*2.,.15,1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,min(vec3(.8),diffuseColor.rgb*1.28+.04),scuff);
      surfaceRough=mix(surfaceRough,.76,scuff);
      if(surfaceFinish.w==7.){
        // Oxide survives in pits, exposed lips burnish down to the metal.
        float oxide=clamp((surfaceRough-.76)*2.,0.,1.);
        diffuseColor.rgb*=1.-.22*oxide;
        diffuseColor.rgb+=scuff*vec3(.36,.34,.31);
        surfaceRough*=1.-.34*scuff;
      }
    }
  }
`
const perturb=`
  if(surfaceReady) {
    if(surfaceRain>0.&&(!surfaceExterior||vSurfaceOutdoors>.5)){
      // Gravity is in world space, even on a rotated door or tipped cup.
      vec3 worldN=inverseTransformDirection(normal,viewMatrix);
      vec3 wetPos=cameraPosition-vViewPosition*mat3(viewMatrix);
      float up=smoothstep(.08,.82,worldN.y);
      float exposure=smoothstep(-.6,.06,worldN.y);
      float breakup=.5+.5*sin(dot(wetPos,vec3(23.,16.,12.))+2.3*sin(dot(wetPos,vec3(18.,14.,34.))));
      float water=surfaceRain*exposure*(.67+.33*up)*(.59+.41*breakup);
      float pool=smoothstep(.53,.88,breakup+.08*sin(dot(wetPos,vec3(79.,39.,59.))))*up;
      water=mix(water,surfaceRain,pool);
      bool upright=abs(worldN.y)<.64;
      vec3 along=upright?vec3(0.,1.,0.):vec3(0.,0.,1.);
      vec3 across=upright&&abs(worldN.x)>.707?vec3(0.,0.,1.):vec3(1.,0.,0.);
      vec2 uvRain=vec2(dot(wetPos,across),dot(wetPos,along))*vec2(42.,upright?12.:42.);
      float lane=hashTile(vec2(floor(uvRain.x),71.));
      // Independent lanes travel 1.7 to 9.7 cm/s. Horizontal drops never move.
      if(upright)uvRain.y+=lane*9.+surfaceSeconds*(.25+1.2*lane);
      vec2 cell=floor(uvRain);
      vec2 bead=fract(uvRain)-.5;
      float seed=hashTile(cell);
      bead.x+=.45*(seed-.5);
      bead.y+=.36*(hashTile(cell+21.)-.5);
      float wake=0.;
      if(upright){
        bead.x+=.08*sin(uvRain.y*3.+lane*23.);
        wake=(1.-smoothstep(.025,.105,abs(bead.x)))*smoothstep(.01,.11,bead.y)*(1.-smoothstep(.15,.43,bead.y));
        bead.y*=2.12;
      }
      float radius=.065+.21*seed*seed;
      float saturation=surfaceFinish.w==1.?.22:surfaceFinish.w==2.?.52:1.;
      float keep=1.-smoothstep(.002,.008,max(length(viewDx),length(viewDy)));
      float amount=keep*sqrt(water*saturation)*step(.23,hashTile(cell+6.));
      vec2 radial=bead/radius;
      float drop=(1.-smoothstep(.68,1.09,length(radial)))*amount;
      if(!upright){
        // A small ripple grows and vanishes on the last impact.
        float t=fract(surfaceSeconds*.74+seed*53.);
        float ring=abs(length(bead)-t*.36);
        wake+=step(.92,seed)*(1.-smoothstep(.003,.064,ring))*(1.-t);
      }
      wake*=amount;
      surfaceBead=drop*(pow(max(0.,1.-length(radial-vec2(-.27,.35))),3.)-.2*smoothstep(.15,.76,radial.y))+.12*wake;
      surfaceWet=water*saturation;
      surfaceSlope*=1.-water*.77;
      diffuseColor.rgb*=1.-water*mix(.4,.055,metalnessFactor)-wake*.09;
      roughnessFactor=mix(roughnessFactor,.065,clamp(water*(.97-.41*metalnessFactor)*saturation+drop+.6*wake,0.,1.));
      vec3 slope=(drop*radial.x+wake*bead.x*5.)*across+drop*radial.y*along;
      normal=normalize(normal+mat3(viewMatrix)*(slope-dot(slope,worldN)*worldN)*.81);
    }
    vec3 r1=cross(viewDy,normal), r2=cross(normal,viewDx);
    float det=dot(viewDx,r1);
    vec3 grad=dot(surfaceSlope,surfaceDx)*r1+dot(surfaceSlope,surfaceDy)*r2;
    if(abs(det)>1.e-14) normal=normalize(abs(det)*normal+sign(det)*grad);
  }
`
const uvLocked = new Set(['oak','walnut','pine','ash','teak','plank','brick','whitebrick','tile','sandstone','slate','denim','steel','aluminum','roof','paver','carbon'])
const pool = new Map()

class SurfaceMaterial extends T.MeshPhysicalMaterial {
  defaultAttributeValues={timberCut:[0,0,0,0]}
  onBeforeRender(gl) { renderer=gl }
  copy(other) {
    super.copy(other)
    // Three resets custom defines. Clones still need timber, glazing and ink.
    this.defines={...other.defines}
    this.surfaceUniforms=other.surfaceUniforms
    return this
  }
  customProgramCacheKey() { return 'egg-surfaces-6' }
  onBeforeCompile(shader) {
    Object.assign(shader.uniforms,this.surfaceUniforms)
    if(this.defines.THIN_GLASS)shader.uniforms.glassCard={value:glassLight()}
    shader.vertexShader='#ifdef GLASS_SHELL\nattribute vec4 glassEdge;\nvarying vec4 vGlassEdge;\n#endif\n#ifdef TIMBER\nattribute vec4 timberCut;\n#endif\n'+varyings+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n'+projection)
    shader.fragmentShader=varyings+declarations+glassInputs+shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n'+shading)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*surfaceRough,.04,1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+perturb)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_ANISOTROPY
          // Parts without usable texture coordinates have no brushing direction. The
          // light sum would divide by zero there and flicker black and white.
          if(!(dot(material.anisotropyT,material.anisotropyT)>.25)||!(dot(material.anisotropyB,material.anisotropyB)>.25)){
            vec3 across=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
            if(abs(dot(across,normal))>.92)across=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz);
            // Recover the long axis from the same metric chart as the brush,
            // including meshes that have zero-area UVs or no UVs at all.
            vec3 an=abs(localNormal);
            vec3 tool=an.x>max(an.y,an.z)?vec3(0.,-surfaceAngle.y,surfaceAngle.x):
                      an.y>an.z?vec3(surfaceAngle.x,0.,-surfaceAngle.y):vec3(surfaceAngle.x,-surfaceAngle.y,0.);
            vec3 line=dot(surfaceDx,tool)*cross(viewDy,normal)+dot(surfaceDy,tool)*cross(normal,viewDx);
            material.anisotropyT=dot(line,line)>1.e-20?normalize(line):normalize(cross(across,normal));
            material.anisotropyB=cross(normal,material.anisotropyT);
          }
        #endif`)
      .replace('#include <opaque_fragment>',`
        // Approximate short-path scattering at grazing angles.
        float grazing=1.-max(0.,dot(normal,normalize(vViewPosition)));
        outgoingLight+=surfaceFinish.z*diffuseColor.rgb*(.045+.28*grazing*grazing);
        if(surfaceFinish.w==10.||surfaceFinish.w==11.){
          // Light diffusing through a thin lip tints the edge before it exits.
          float rimLight=smoothstep(.27,.95,grazing)+.35*smoothstep(18.,110.,surfaceCurve);
          vec3 transmittedHue=surfaceFinish.w==10.?vec3(.11,.49,.22):vec3(.69,.34,.07);
          outgoingLight+=transmittedHue*rimLight*surfaceFinish.z*sqrt(max(vec3(0.),outgoingLight));
        }
        #ifdef ENVMAP_TYPE_CUBE_UV
          if(surfaceWet>0.){
            vec3 wetRay=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            vec3 wetLight=textureCubeUV(envMap,envMapRotation*wetRay,.075).rgb*envMapIntensity;
            float fresnel=.035+.965*pow(clamp(grazing,0.,1.),5.);
            outgoingLight=mix(outgoingLight,wetLight,surfaceWet*(fresnel+.096*metalnessFactor));
          }
        #endif
        outgoingLight+=surfaceBead*vec3(.34,.39,.45);
        ${thinFragment}
        #ifdef USE_TRANSMISSION
          if(surfaceFinish.w==5.||surfaceFinish.w==6.){
            // Green absorption grows with path length. Glancing
            // reflections remain neutral, especially on a polished bottle lip.
            float shoulder=smoothstep(18.,90.,surfaceCurve);
            float rim=pow(clamp(grazing,0.,1.),1.35)+.46*shoulder;
            if(surfaceFinish.w==5.&&surfaceCurve<.1&&min(chartSize.x,chartSize.y)>.000001){
              vec2 boundary=min(vSurfaceUV,1.-vSurfaceUV)/chartSize;
              float width=min(boundary.x,boundary.y)*min(length(viewDx),length(viewDy));
              if(width>=0.)rim=max(rim,1.-smoothstep(.0008,.0045,width));
            }
            rim=clamp(rim,0.,1.);
            outgoingLight*=mix(vec3(1.),vec3(.35,.79,.6),rim);
            #ifdef ENVMAP_TYPE_CUBE_UV
              vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
              vec3 soft=textureCubeUV(envMap,envMapRotation*reflected,max(.16,roughnessFactor)).rgb;
              float edgeReflect=.064+.63*rim;
              // A glass-air exit gives a second, slightly offset reflection.
              vec3 backRay=normalize(reflected+inverseTransformDirection(normal,viewMatrix)*.24);
              vec3 back=textureCubeUV(envMap,envMapRotation*backRay,max(.09,roughnessFactor)).rgb;
              outgoingLight=mix(outgoingLight,(soft*.86+back*.42)*envMapIntensity,edgeReflect);
              #ifdef VESSEL
                // A concentrated highlight follows the shoulder and rolled lip.
                outgoingLight+=min(back,vec3(2.))*shoulder*(.38-.31*roughnessFactor);
              #endif
            #endif
          }
          // Light lost outside a screen-space refraction ray is approximated
          // with the sky probe along the rim of thick dielectric shapes.
          #ifdef ENVMAP_TYPE_CUBE_UV
            vec3 dir=refract(-normalize(vViewPosition),normal,1./material.ior);
            vec3 ray=inverseTransformDirection(dir,viewMatrix);
            vec3 surfaceThrough=textureCubeUV(envMap,ray,roughnessFactor).rgb;
            outgoingLight=mix(outgoingLight,surfaceThrough*diffuseColor.rgb*envMapIntensity,
                              material.transmission*(.07+.26*pow(clamp(grazing,0.,1.),3.)));
          #endif
        #endif
        #include <opaque_fragment>`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=surfaceAO;')
    if(this.defines.VESSEL){
      // The physical chunk assumes a flat slab. Approximate a curved wall's
      // changing chord, keeping the existing mip-filtered transmission buffer.
      const optics=T.ShaderChunk.transmission_fragment.replace('material.thickness = thickness;',`
        float ndv=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
        float curved=smoothstep(.6,6.,surfaceCurve);
        float chord=sqrt(max(.01,1.-(1.-ndv*ndv)/(material.ior*material.ior)));
        material.thickness=thickness*mix(1.,1.74*chord,curved);
      `)
      shader.fragmentShader=shader.fragmentShader.replace('#include <transmission_fragment>',optics)
    }
  }
}

// Same options share a material. Clone before changing per-mesh properties.
// color replaces the nominal albedo, retaining texture contrast. scale is the
// repeat distance in metres, seed can be a number or string, wear is 0..1.
// Modes shared by ordinary materials and the packed instance records.
const finishMode=Object.assign(Object.create(null),{velvet:1,terracotta:2,clay:2,granite:3,bronze:7,castiron:7,leather:9,jade:10,wax:11,beeswax:11,marble:12})
function pattern(d) {
  const match=d.pattern?.match(/^(sin|cos)\((-?\d+)\*x([+-]\d+)\*y\)$/)
  const index=match?6:Math.max(0,['plain','stripes','checks','dots','rings','twill','', 'drawing'].indexOf(d.pattern))
  return new T.Vector4(index,Number(match?.[2]||0),Number(match?.[3]||0),match?.[1]==='cos'?Math.PI/2:0)
}
export function material(name, {color,scale,seed=0,wear,indoor=false,preview=false,thin}={}) {
  const d=typeof name==='string'?lookup(name)??lookup('plaster'):name?.texture&&name?.base?name:substance(name)
  const i=surfaces.findIndex(v=>v.name===d.texture), s=surfaces[i], b=bindings[i]
  const tint=new T.Color(color??d.color)
  for(const l of d.layers||[])tint.lerp(new T.Color(l.color),l.amount)
  scale=Number.isFinite(scale)&&scale>0?scale:d.scale
  wear=T.MathUtils.clamp(Number(wear??d.wear??.035)||0,0,1)
  const descriptor=typeof name==='string'&&!d.by?d.id:JSON.stringify(d)
  const clear=d.clear>0
  const style=filmStyle(d)
  const blend=clear&&(thin??(style!==undefined))
  const key=[descriptor,tint.r,tint.g,tint.b,scale,wear,seed,indoor,blend].join('/')
  if(!job&&!bank&&typeof Worker!=='undefined'){
    loadMaterials().catch(error=>console.warn('Surface textures unavailable',error))
  }
  if(!preview&&pool.has(key))return pool.get(key)
  const pane=d.group==='glass'&&clear
  const solid=pane&&!blend&&d.base!=='glass'
  const bottle=d.base==='bottleglass'
  const mode=blend?20+(style??1):finishMode[d.base]??(i<6?4:pane?5:d.metal>.65?8:0)
  const m=new SurfaceMaterial({
    color:tint,roughness:Math.max(.04,d.rough),metalness:d.metal,emissive:tint,emissiveIntensity:d.glow,
    transparent:clear,depthWrite:!clear||solid,transmission:blend?0:d.clear,thickness:blend?(bottle?.0032:.002):solid?.125:pane?.012:.065,
    attenuationColor:pane?new T.Color(bottle?'#86bf9b':'#95d9be'):tint,attenuationDistance:bottle?.19:.48,ior:d.ior||1.5,
    clearcoat:d.coat,clearcoatRoughness:Math.max(.08,d.rough*.58),sheen:d.sheen,
    sheenColor:tint.clone().lerp(new T.Color(0xffffff),.24),sheenRoughness:.66,
    anisotropy:(d.brush||0)*(d.base==='brass'?.69:1),anisotropyRotation:d.grain*Math.PI/180,iridescence:d.iris,
    side:clear&&!solid?T.DoubleSide:T.FrontSide,forceSinglePass:!blend
  })
  if(blend){
    m.defines.THIN_GLASS=1
    if(style===0)m.defines.WINDOW_PANE=1
  }
  if(solid)m.defines.VESSEL=1
  if(i<6)m.defines.TIMBER=1
  m.name='Surface / '+d.name
  m.userData.surface=i
  m.userData.substance=d.id
  const ref=new T.Color(s.color)
  let hash=2166136261
  for(const char of s.name+'/'+seed) hash=Math.imul(hash^char.charCodeAt(0),16777619)
  const random=()=>((hash=Math.imul(hash,1664525)+1013904223)>>>0)/4294967296
  const locked=uvLocked.has(s.name)||d.brush||d.pattern||d.grain
  const angle=(locked?Math.PI*Math.round(random()):Math.PI*2*random())+d.grain*Math.PI/180
  const ink=new T.Color(d.ink||'#ece4cb')
  m.surfaceUniforms={
    glassDay:daylight,glassStyle:{value:style??1},surfaceReady:active,surfaceBase:b.base,surfaceNormal:b.normal,surfaceLayer:b.index,
    surfaceReference:{value:new T.Vector4(ref.r,ref.g,ref.b,s.roughness)},
    surfaceOffset:{value:new T.Vector2(random(),random())},
    surfaceAngle:{value:new T.Vector2(Math.cos(angle),Math.sin(angle))},
    surfaceWarp:{value:locked?0:.028}, surfaceScale:{value:1/scale},surfaceWear:{value:wear},
    surfaceExterior:outsideOnly,surfaceSeconds:seconds,surfaceRain:indoor?{value:0}:rain,
    surfaceFinish:{value:new T.Vector4(d.bumps,d.brush||0,d.scatter,mode)},
    surfacePattern:{value:pattern(d)},
    surfaceInk:{value:new T.Vector4(ink.r/Math.max(.005,tint.r),ink.g/Math.max(.005,tint.g),ink.b/Math.max(.005,tint.b),.95)}
  }
  if(d.drawing){
    const map=new T.DataTexture(Uint8Array.from(d.drawing.join(''),c=>'1#'.includes(c)?255:0),d.drawing[0].length,d.drawing.length,T.RedFormat)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.flipY=true;map.needsUpdate=true
    m.defines.HAND_DRAWN=1
    m.surfaceUniforms.surfaceDrawing={value:map}
    m.addEventListener('dispose',()=>map.dispose())
  }
  if(!preview){
    if(d.metal>.5||blend)reflectRoom?.(m)
    pool.set(key,m)
    m.addEventListener('dispose',()=>{if(pool.get(key)===m)pool.delete(key)})
  }
  return m
}

// Instanced draws always use the full main bank. Their layer indices are
// independent of a tier's optional close-up maps.
const mainBase={value:null},mainNormal={value:null}
let maskBank=null
const maskSlots=new Map()
function masks(){
  if(maskBank)return maskBank
  const t=new T.DataArrayTexture(new Uint8Array(128*32*32),32,32,128)
  t.format=T.RedFormat;t.needsUpdate=true
  maskBank=t
  return t
}
function maskLayer(d){
  const t=masks(),old=maskSlots.get(d.id)
  const key=d.drawing.join('/')
  if(old?.key===key)return old.index
  if(!old&&maskSlots.size===128){
    for(const id of maskSlots.keys())if(!lookup(id)?.drawing)maskSlots.delete(id)
  }
  const used=new Set([...maskSlots.values()].map(v=>v.index))
  let index=old?.index??0
  if(!old)while(used.has(index))index++
  if(index>=128)throw Error('No free drawing slots.')
  const rows=d.drawing
  for(let j=0;j<32;j++){
    const row=rows[Math.floor((31-j)*rows.length/32)]
    for(let i=0;i<32;i++)t.image.data[index*1024+j*32+i]='1#'.includes(row[Math.floor(i*row.length/32)])?255:0
  }
  maskSlots.set(d.id,{key,index})
  t.addLayerUpdate(index);t.needsUpdate=true
  return index
}
export function batchMaterial(clear=false){
  const m=material('plastic').clone()
  const blend=clear==='thin'
  m.name=blend?'Thin glass samples':clear?'Refractive samples':'Solid samples'
  m.color.set(0xffffff)
  m.roughness=1;m.clearcoat=1;m.sheen=1;m.sheenColor.set(0xffffff)
  m.transparent=!!clear;m.transmission=clear&&!blend?1:0;m.depthWrite=!clear
  if(blend){m.defines.THIN_GLASS=1;m.side=T.DoubleSide;m.forceSinglePass=false}
  m.defines.BATCH_ART=1
  m.surfaceUniforms={...m.surfaceUniforms,surfaceBase:mainBase,surfaceNormal:mainNormal,surfaceMasks:{value:masks()}}
  const compile=m.onBeforeCompile.bind(m)
  m.customProgramCacheKey=()=> 'egg-batched-1'
  m.onBeforeCompile=shader=>{
    compile(shader)
    const fields=['Chart','Ref','Finish','Coating','Angle','Ink','Pattern']
    const shared=fields.map(k=>'varying vec4 vMat'+k+';\n').join('')
    const read=fields.map(k=>'attribute vec4 aMat'+k+';\n').join('')
    const assign=fields.map(k=>'vMat'+k+'=aMat'+k+';').join('\n')
    shader.vertexShader=shared+read+shader.vertexShader.replace('#include <begin_vertex>',assign+'\n#include <begin_vertex>')
    const controls=`
      #define surfaceLayer vMatChart.x
      #define surfaceScale vMatChart.y
      #define surfaceWear vMatChart.z
      #define surfaceWarp vMatChart.w
      #define surfaceAngle vMatAngle.xy
      #define surfaceFinish vMatFinish
      #define surfaceReference vMatRef
      #define surfacePattern vMatPattern
      #define surfaceInk vMatInk
    `
    shader.fragmentShader=shared+shader.fragmentShader
      .replace('float hashTile',controls+'\nfloat hashTile')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vMatCoating.x;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vMatCoating.y;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance=diffuseColor.rgb*vMatCoating.w;')
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        material.clearcoat=vMatAngle.z;
        material.clearcoatRoughness=max(.06,roughnessFactor*.65);
        material.sheenColor=vMatAngle.w*mix(diffuseColor.rgb,vec3(1.),.24);`)
      .replace('#include <transmission_fragment>',T.ShaderChunk.transmission_fragment.replace('material.transmission = transmission;', 'material.transmission = vMatCoating.z;'))
  }
  return m
}
export function batchGeometry(g,count){
  const geo=g.clone(),records=new T.InstancedInterleavedBuffer(new Float32Array(count*28),28)
  for(const [i,k] of ['Chart','Ref','Finish','Coating','Angle','Ink','Pattern'].entries()){
    geo.setAttribute('aMat'+k,new T.InterleavedBufferAttribute(records,4,i*4))
  }
  return geo
}
export function writeSurface(mesh,i,name,color){
  const m=material(name),u=m.surfaceUniforms
  const data=mesh.geometry.attributes.aMatChart.data
  const angle=u.surfaceAngle.value
  data.array.set([m.userData.surface,u.surfaceScale.value,u.surfaceWear.value,u.surfaceWarp.value,
    ...u.surfaceReference.value,...u.surfaceFinish.value,m.roughness,m.metalness,
    m.transmission,m.emissiveIntensity,
    angle.x,angle.y,m.clearcoat,m.sheen,...u.surfaceInk.value,...u.surfacePattern.value],i*28)
  if(m.defines.HAND_DRAWN){
    const d=typeof name==='string'?lookup(name):name
    data.array[i*28+27]=maskLayer(d)
  }
  data.needsUpdate=true
  mesh.setColorAt(i,color??m.color)
  mesh.instanceColor.needsUpdate=true
}
export function copySurface(mesh,source,i,from){
  const records=mesh.geometry.attributes.aMatChart?.data
  if(!records)return
  const old=source.geometry.attributes.aMatChart.data.array
  records.array.set(old.subarray(from*28,from*28+28),i*28)
  records.needsUpdate=true
}
