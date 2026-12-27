// The two portrait meshes share the body's bind pose, never its animation state.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {skinMaterial,eyeMaterial,tintExposedSkin} from './skin.js'
import {filterHairline} from './hair-shader.js'
import {whiskers,browFinish} from './whiskers.js'
import {looks} from './cast.js'
import {controls,pigments,portraitLook,proportions} from './headlook.js'

const cache=new Map()
let tones
let plateWorker
const skin=new Set(['Head','Neck','Scalp'])
const original=new Set(['head','neck','collarskin','lash','brow','eye','eyel','eyer','pupil','iris','tongue','teeth'])
const role=o=>o.material.name.replace(/\.\d+$/,'')
const unit=v=>Number.isFinite(v)?T.MathUtils.clamp(v,0,1):0

function closePlateWorker(state){
  if(plateWorker!==state)return
  state.worker.onmessage=null;state.worker.onerror=null
  state.worker.terminate()
  plateWorker=null
}

function getPlateWorker(){
  if(plateWorker)return plateWorker
  const worker=new Worker(new URL('./plate-resize-worker.js',import.meta.url),{type:'module'})
  let resolveReady,rejectReady
  const state={worker,jobs:new Map(),serial:0,
    ready:new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject})}
  worker.onmessage=({data})=>{
    if(data.ready){resolveReady();return}
    const job=state.jobs.get(data.id)
    if(!job)return
    state.jobs.delete(data.id)
    if(data.error)job.resolve({error:data.error,source:data.source})
    else job.resolve({image:data.image})
    if(!state.jobs.size)closePlateWorker(state)
  }
  worker.onerror=event=>{
    const error=event.error||new Error(event.message||'Plate worker failed')
    rejectReady(error)
    for(const job of state.jobs.values())job.reject(error)
    state.jobs.clear()
    closePlateWorker(state)
  }
  plateWorker=state
  return state
}

async function resizePlateInWorker(source,width,height){
  const state=getPlateWorker()
  await state.ready
  const id=++state.serial
  return new Promise((resolve,reject)=>{
    state.jobs.set(id,{resolve,reject})
    try{state.worker.postMessage({id,source,width,height},[source])}
    catch(error){state.jobs.delete(id);reject(error);if(!state.jobs.size)closePlateWorker(state)}
  })
}

// A name identifies a stable physical variation, independent of the world
// clock, state of mind, outfit and order in which the residents loaded.
export function faceSliders(name){
  if(!name||/^(leo|nia)$/i.test(name))return {}
  const out={}
  let seed=2166136261
  for(const c of name.normalize('NFC').toLowerCase())seed=Math.imul(seed^c.codePointAt(0),16777619)
  for(const k of controls){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    out[k]=(seed>>>0)/2147483648-1
  }
  out.age=.47+.46*out.age
  out.tone*=.35
  return out
}

// Let the browser resample the large portrait off the render thread.
// Preserve the unpremultiplied channels of the packed material texture.
async function reducePlate(src,textures,width){
  const height=Math.round(src.height*width/src.width),options={resizeWidth:width,resizeHeight:height,
    resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'}
  let image,workerFinished=false
  if(typeof Worker==='function'&&typeof ImageBitmap==='function'&&src instanceof ImageBitmap){
    try{
      const result=await resizePlateInWorker(src,width,height)
      if(result.image){image=result.image;workerFinished=true}
      else if(result.source)src=result.source
    }catch{/* Keep the decoded source for the direct fallback. */}
  }
  if(typeof createImageBitmap==='function'){
    if(!image)try{image=await createImageBitmap(src,options)}
      catch{/* Canvas also supports older browsers without resize options. */}
  }
  if(image){
    if(!workerFinished)src.close?.()
    for(const tex of textures){tex.image=image;tex.needsUpdate=true}
    return
  }
  const c=document.createElement('canvas')
  c.width=width;c.height=height
  const ctx=c.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(src,0,0,width,height)
  for(const tex of textures){tex.image=c;tex.needsUpdate=true}
  src.close?.()
}

async function read(who,quality){
  const loader=new GLTFLoader().register(parser=>({
    name:'PortraitShapes',
    beforeRoot(){
      for(const mesh of parser.json.meshes){
        for(const [key,value] of Object.entries(mesh.extras?.eggDeformations||{})){
          mesh.extras.targetNames.push(key)
          mesh.primitives[0].targets.push(value)
          mesh.weights.push(0)
        }
      }
    }
  }))
  tones??=fetch(new URL('./models/tone.json',import.meta.url)).then(r=>r.json()).catch(()=>({}))
  const [{scene},swatch,stubble,roots]=await Promise.all([
    loader.loadAsync(new URL('./models/head-'+who+'.glb?v=13',import.meta.url).href),tones,
    who==='leo'&&quality!=='low'&&typeof document!=='undefined'
      ?new T.TextureLoader().loadAsync(new URL('./models/head-stubble.png',import.meta.url).href):null,
    quality==='low'?null:rootCoverage(who).catch(()=>null)
  ])
  const assets=new Set(),sources=[],reductions=new Map()
  if(roots)assets.add(roots)
  if(stubble){
    stubble.wrapS=stubble.wrapT=T.RepeatWrapping
    stubble.anisotropy=4
    assets.add(stubble)
  }
  scene.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const g=o.geometry,m=o.material
    if(o.name==='Near_Neck')collarUV(g.attributes)
    sources.push(o)
    assets.add(g);assets.add(m);assets.add(o.skeleton)
    if(quality==='low'||quality==='medium')delete g.morphAttributes.normal
    for(const tex of [m.map,m.normalMap,m.roughnessMap]){
      if(!tex||assets.has(tex))continue
      assets.add(tex)
      const limit=quality==='low'?512:quality==='medium'?1024:quality==='cinema'?4096:2048
      if(tex.image.width>limit){
        if(!reductions.has(tex.image))reductions.set(tex.image,[])
        reductions.get(tex.image).push(tex)
      }
    }
  })
  // Decimation retains existing bind vertices. Transfer only position
  // deltas to that subset once per shared library, including for a crowd.
  // Far eyes can then blink and the mouth still follows the voice.
  farMotion(sources)
  for(const mesh of sources)contactMap(mesh)
  const limit=quality==='low'?512:quality==='medium'?1024:quality==='cinema'?4096:2048
  await Promise.all(Array.from(reductions,([image,textures])=>reducePlate(image,textures,limit)))
  return {sources,stubble,roots,tone:swatch[who],dispose(){
    for(const a of assets){
      a.dispose()
      if(a.isTexture)a.image?.close?.()
    }
  }}
}

// The lower atlas shares its right edge with the mouth lining. Keep the
// collar strip inside the throat swatch, including the mipmap footprint.
// The body and head still use the same 48 positions, normals and weights.
export function collarUV({position,uv}){
  if(!uv)return
  for(let i=0;i<uv.count;i++){
    if(uv.getY(i)>.978)uv.setX(i,.48+2.28*position.getX(i))
  }
}

export function farMotion(sources){
  const far=sources.find(o=>o.name==='Far_Head')
  const parts=sources.filter(o=>o.name.startsWith('Near_Head')&&o.morphTargetDictionary)
  if(!far||!parts.length||far.geometry.morphAttributes.position)return
  const ids=new Map()
  const key=(p,i)=>p.getX(i)+','+p.getY(i)+','+p.getZ(i)
  for(const part of parts){
    const p=part.geometry.attributes.position
    for(let i=0;i<p.count;i++)ids.set(key(p,i),[part,i])
  }
  const g=far.geometry,p=g.attributes.position
  const match=Array.from({length:p.count},(_,i)=>ids.get(key(p,i)))
  const names=Object.keys(parts[0].morphTargetDictionary)
  g.morphTargetsRelative=true
  g.morphAttributes.position=names.map(name=>{
    const attr=new T.BufferAttribute(new Float32Array(3*p.count),3)
    attr.name=name
    for(let i=0;i<match.length;i++){
      if(!match[i])continue
      const [part,index]=match[i]
      const source=part.geometry.morphAttributes.position[part.morphTargetDictionary[name]]
      if(source)attr.copyAt(i,source,index)
    }
    return attr
  })
  far.updateMorphTargets()
}

// The roots are a one-channel strip, shared by every instance of this
// skull. Hair colour and visibility stay with the resident's chosen style.
async function rootCoverage(who){
  const response=await fetch(new URL('./models/head-roots-'+who+'.bin',import.meta.url))
  if(!response.ok)return null
  const bytes=new Uint8Array(await response.arrayBuffer())
  if(bytes.length!==512*256)return null
  const map=new T.DataTexture(bytes,512,256,T.RedFormat)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipMapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

function scalpRoots(m,map){
  const base=m.onBeforeCompile,key=m.customProgramCacheKey()
  const tint=m.userData.rootShade=new T.Vector4()
  m.onBeforeCompile=shader=>{
    base.call(m,shader)
    shader.uniforms.rootCoverage={value:map}
    shader.uniforms.rootShade={value:tint}
    shader.fragmentShader='uniform sampler2D rootCoverage; uniform vec4 rootShade;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        // Unroll the forehead around the skull. Turning the chart by
        // 45 degrees gives both temples the same sampling density.
        float azimuth=80.*atan(abs(skinRest.x),skinRest.z-28.);
        float part=y+left*smoothstep(2.,15.,azimuth)*(.54*sin(.28*azimuth)+.28*sin(.83*azimuth));
        vec2 rootUV=(vec2(azimuth-part,azimuth+part)*.70710678+vec2(52.,-21.))/vec2(150.,64.);
        float root=texture2D(rootCoverage,rootUV).r*rootShade.a;
        ${filterHairline}
        vec3 rootLight=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)
          /max(.06*vec3(1.),diffuseColor.rgb);
        vec3 fibre=rootLight*(rootShade.rgb+.012*pow(1.-skinFacing,3.));
        outgoingLight=mix(outgoingLight,fibre,smoothstep(.0,1.,root));
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>key+'-scalp-roots-1'
}

// Measure the moving wet margins on the actual mesh. Subtracting the rest
// gap leaves zero light leakage through a closed mouth. The three samples
// follow asymmetric articulation without reading a phoneme or pose name.
export function oralAperture(mesh,who){
  const g=mesh.geometry,p=g.attributes.position,d=g.morphAttributes.position
  const aa=d[mesh.morphTargetDictionary.viseme_aa]
  const [y,z]=who==='nia'?[1539,139.5]:[1534,152]
  const probes=[-13,0,13].map(x=>{
    let upper,lower,u=Infinity,l=Infinity
    for(let i=0;i<p.count;i++){
      const dx=p.getX(i)*1000-x,dy=p.getY(i)*1000-y,dz=p.getZ(i)*1000-z+.016*x*x
      const score=dx*dx+dy*dy+dz*dz
      if(aa.getY(i)>.0007&&score<u){upper=i;u=score}
      if(aa.getY(i)<-.007&&score<l){lower=i;l=score}
    }
    if(upper==null||lower==null)return new Float32Array(d.length)
    return Float32Array.from(d,m=>1000*(m.getY(upper)-m.getY(lower)))
  })
  return out=>{
    const w=mesh.morphTargetInfluences
    for(let j=0;j<3;j++){
      let gap=0
      for(let k=0;k<w.length;k++)if(w[k])gap+=w[k]*probes[j][k]
      out.setComponent(j,Math.max(0,gap))
    }
  }
}

// Wardrobe instantiates a fresh frame for each sizing and detail change.
// The early universal frame was 178 mm across the ear hooks. Seat those
// long temples on the fitted head, leaving already fitted frames alone.
const fittedFrames=new WeakSet()
export function fitFrames(mesh,who){
  if(!/^Wear_(sun)?glasses$/.test(mesh?.name))return
  const p=mesh.geometry?.attributes.position
  if(!p||fittedFrames.has(p))return
  let width=0
  for(let i=0;i<p.count;i++)width=Math.max(width,Math.abs(p.getX(i)))
  if(width<.081||width>.094)return
  fittedFrames.add(p)
  const nia=who==='nia'
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    const ear=1-T.MathUtils.smoothstep(z,.047,.114)
    const arm=1-T.MathUtils.smoothstep(z,nia?.113:.124,nia?.135:.146)
    const scale=T.MathUtils.lerp(nia?.918:.945,nia?.774:.808,arm)
    p.setXYZ(i,x*scale,p.getY(i)-.0015*(1-ear),z+.0018*(1-arm))
  }
  p.needsUpdate=true
  mesh.geometry.computeBoundingSphere()
}

function material(src,quality,stubble,who){
  const name=role(src),m=src.material
  let dst
  if(skin.has(name))dst=skinMaterial({maps:m,quality,stubble:name==='Head'||name==='Scalp'?stubble:null})
  else if(name==='Eye')dst=eyeMaterial(m.map,who==='nia')
  else{
    dst=m.clone()
    if(name==='Brow'||name==='Lash'){
      dst.side=T.DoubleSide;dst.alphaTest=0;dst.roughness=.77
      if(name==='Brow')browFinish(dst)
      else dst.color.multiplyScalar(.70)
    }else{
      dst.roughness=name==='Teeth'?.32:.41
      if(name==='Teeth'){
        const aperture=dst.userData.aperture={value:new T.Vector3()}
        const cover=dst.userData.cover={value:0}
        dst.onBeforeCompile=s=>{
          s.uniforms.aperture=aperture
          s.uniforms.lipCover=cover
          s.vertexShader='varying vec2 arch;\n'+s.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            arch=vec2(position.x*1000.,position.y*1000.-1535.);`)
          s.fragmentShader='varying vec2 arch; uniform vec3 aperture; uniform float lipCover;\n'+s.fragmentShader
            .replace('#include <roughnessmap_fragment>',`
              #include <roughnessmap_fragment>
              roughnessFactor=mix(.286,.255,step(.75,vMapUv.x));`)
            .replace('#include <opaque_fragment>',`
              float lateral=abs(arch.x);
              float gap=mix(aperture.y,arch.x>0.?aperture.z:aperture.x,smoothstep(0.,15.,lateral));
              float entry=smoothstep(.15,6.1,gap);
              float rim=1.-smoothstep(1.+5.*entry,9.+6.*entry,arch.y);
              float depth=1.-.65*smoothstep(7.,26.,lateral);
              outgoingLight*=depth*mix(.72,1.,rim);
              // The sides of each crown transmit less light near the gum.
              // The thinnest part of the incisal edge has a cooler veil.
              float crown=1.-step(.75,vMapUv.x);
              float enamel=1.-smoothstep(.15,.48,abs(fract(4.*vMapUv.x)-.5));
              float incisal=smoothstep(.78,.94,vMapUv.y);
              float cusp=smoothstep(6.,19.,lateral);
              // The base enamel plate already includes the contact falloff.
              // Partially undo it before adding the light returned by neighbours.
              float sideLight=mix(1.025,1.,enamel);
              outgoingLight*=mix(1.,sideLight,crown);
              vec3 scatter=mix(vec3(1.,.91,.79),vec3(.81,.92,1.),incisal);
              vec3 bounce=mix(diffuseColor.rgb,sqrt(diffuseColor.rgb),.55*crown);
              vec3 lightLevel=clamp(reflectedLight.indirectDiffuse/max(.07*vec3(1.),diffuseColor.rgb)+.3*irradiance,0.,1.25);
              vec3 ambientOral=reflectedLight.indirectDiffuse+reflectedLight.directDiffuse;
              outgoingLight+=.87*depth*bounce*mix(vec3(.47),scatter,crown)*lightLevel;
              outgoingLight+=ambientOral*crown*vec3(.45,.39,.34)*(.39+.61*enamel);
              // Interproximal contact is translucent. Leave a low-contrast
              // separation between incisors, even in bright diffuse light.
              float contact=1.-smoothstep(.042,.17,abs(fract(4.*vMapUv.x+.5)-.5));
              outgoingLight*=1.-.21*crown*contact;
              float toothU=fract(4.*vMapUv.x)-.5;
              // The biting edge turns into the contact at a different
              // angle on each crown. The wider lobes return a soft glint.
              float roll=toothU+.08*sin(.83*arch.x)+.023*arch.y;
              float shoulder=smoothstep(.24,.48,abs(roll));
              outgoingLight*=1.-crown*(.11*shoulder+.074*incisal*shoulder);
              float glint=exp(-82.*roll*roll-.36*pow(abs(arch.y-1.+.12*lateral),2.));
              outgoingLight+=lightLevel*crown*depth*(.072*enamel*incisal+.39*glint);
              // Interreflection falls away when a very open mouth puts
              // the cutting edge above the lower lip's line of reflection.
              float returnLight=1.-.22*smoothstep(8.,17.,gap);
              float archShade=1.-.43*smoothstep(3.,19.,lateral);
              outgoingLight*=mix(.42,.88+.18*entry,crown)*mix(.36,1.,entry)*returnLight*archShade;
              outgoingLight+=lightLevel*crown*depth*entry*vec3(.18,.161,.14)*(.42+.58*enamel)*returnLight*archShade;
              float shoulderShade=smoothstep(.09,.42,abs(toothU+.07*sin(.6*arch.x)));
              outgoingLight*=1.-crown*(.097*shoulderShade+.17*(1.-smoothstep(.15,.83,vMapUv.y)));
              outgoingLight*=1.+crown*cusp*vec3(.032,-.022,-.072);
              // Rolled lips shade the dental arch through a small opening.
              outgoingLight*=mix(vec3(1.),vec3(.133,.078,.061),lipCover);
              #include <opaque_fragment>`)
        }
        dst.customProgramCacheKey=()=>'enamel-v8'
      }else if(name==='Tongue'){
        dst.color.multiplyScalar(1.42)
        // The tongue base and throat never see a direct sky reflection.
        dst.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            float tongueTip=smoothstep(.08,.87,vMapUv.y);
            outgoingLight=mix(.64*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse),
              outgoingLight,tongueTip*.73);
            outgoingLight+=vec3(.028,.0045,.0055)*(1.-.8*tongueTip)*min(1.,.3+length(irradiance)*.3);
            #include <opaque_fragment>`)
        }
        dst.customProgramCacheKey=()=>'tongue-base-v1'
      }
    }
  }
  dst.name=name
  return dst
}

// On blink the tarsal plates meet. Adding an independent smile on top
// otherwise drives the two margins through each other by up to 2.75 mm.
// Store just the local excursion, not another full morph texture per pose.
function contactMap(mesh){
  if(!['Head','Lash','Brow'].includes(role(mesh)))return
  const g=mesh.geometry,p=g.attributes.position,keys=mesh.morphTargetDictionary
  const motion=g.morphAttributes.position
  const map=new Float32Array(p.count*4)
  if(motion&&keys)for(let i=0;i<p.count;i++){
    const x=p.getX(i)*1000,y=p.getY(i)*1000-1600
    if(Math.abs(Math.abs(x)-30)>23||Math.abs(y)>17||p.getZ(i)<.095)continue
    const side=x>0?'Left':'Right'
    const rise=name=>motion[keys[name+side]]?.getY(i)||0
    const mask=role(mesh)==='Lash'?1:1-T.MathUtils.smoothstep(Math.abs(y),6,16)
    const blink=rise('eyeBlink')
    map[4*i]=mask*rise('mouthSmile')
    map[4*i+1]=mask*rise('mouthLaugh')
    map[4*i+2]=mask*rise('cheekSquint')
    map[4*i+3]=mask*T.MathUtils.smoothstep(-blink,.001,.007)
  }
  g.setAttribute('contact',new T.BufferAttribute(map,4))
}

function correctionShader(m,drivers,nia,open){
  const lash=m.name==='Lash'
  const base=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=s=>{
    base.call(m,s)
    s.uniforms.contraction={value:drivers}
    if(m.name==='Head'){
      // Neutral lash shadow is painted on a folded lid. Its stretched
      // projection on a shut lid would be several millimetres thick.
      s.fragmentShader='uniform vec4 contraction[2];\n'+s.fragmentShader.replace('float groove=sin',`
        float shut=mix(contraction[0].x,contraction[1].x,left);
        float plate=shut*shut*living*ridge(x-30.,15.7)*ridge(y-3.,5.7);
        vec3 lidTone=diffuse*${nia?'vec3(.55,.233,.17)':'vec3(.51,.213,.139)'};
        float edgeBand=ridge(y+4.,2.2)*ridge(x-30.,13.);
        diffuseColor.rgb=mix(diffuseColor.rgb,lidTone*(.67+.17*pore),min(.84,plate*.94));
        diffuseColor.rgb*=1.-.31*faceMask*shut*edgeBand;
        film*=1.-shut*socket;
        float groove=sin`)
    }
    s.uniforms.archOpen=open
    if(nia&&m.name==='Head'){
      // Sparse triangles around the turning lip amplify the change of
      // normal. Diffuse the fold into the pad, keeping the lip roll crisp.
      s.vertexShader=s.vertexShader.replace('#include <morphnormal_vertex>',`
        #include <morphnormal_vertex>
        vec4 driver=position.x>0.?contraction[1]:contraction[0];
        vec2 cornerMM=vec2(abs(position.x)*1000.-27.,position.y*1000.-1540.);
        float gatherNormal=exp(-dot(cornerMM/vec2(8.,9.),cornerMM/vec2(8.,9.)));
        float turning=gatherNormal*smoothstep(.102,.124,position.z)*smoothstep(-6.,.5,cornerMM.x);
        objectNormal=mix(objectNormal,normal,.77*turning*min(1.,driver.y+driver.z));
        // Relax the recessed edge of the photographed smile. Let the
        // cheekbone carry the highlight instead of the corner of the lip.
        vec2 hollowAt=cornerMM-vec2(-1.5-.36*cornerMM.y,9.);
        vec2 rollAt=hollowAt/vec2(10.,14.);
        float foldBlend=exp(-dot(rollAt,rollAt))*smoothstep(.102,.124,position.z)
          *smoothstep(12.,21.,abs(position.x)*1000.)*smoothstep(-3.,4.,cornerMM.y);
        vec3 cheekPlane=normalize(vec3(position.x*8.2,-.095,1.));
        objectNormal=mix(objectNormal,cheekPlane,.27*foldBlend);`)
    }
    s.vertexShader='attribute vec4 contact; uniform vec4 contraction[2]; uniform float archOpen;\n'+s.vertexShader.replace('#include <morphtarget_vertex>',`
      #include <morphtarget_vertex>
      // The room also applies poses through its packed expression palette.
      // Both renderers reach this point after the authored displacements.
      {
      vec4 drive=position.x>0.?contraction[1]:contraction[0];
      float closure=drive.x*drive.x;
      float correction=dot(contact.xyz,drive.yzw);
      ${nia?`
      // The blink displacement identifies the mobile tarsal plate and
      // lash roots. Release their resting lift fully before lid contact.
      vec2 lidAt=(vec2(abs(position.x),position.y-1.6)*1000.-vec2(30.,-4.))/vec2(9.4,4.1);
      float margin=exp(-dot(lidAt,lidAt))*smoothstep(.097,.120,position.z);
      // Round the lower margin up to both canthi. Keep its lowest
      // point just temporal to the pupil and release it before closure.
      float end=abs(position.x)*1000.-30.;
      float curve=smoothstep(2.,11.,abs(end))*(1.-smoothstep(11.,17.,abs(end)));
      float rim=exp(-pow(abs(position.y*1000.-1597.)/3.9,2.))*smoothstep(.099,.119,position.z);
      // Round the outer third of the opening rather than pulling the
      // whole lower lid up. The inner corner stays open at the duct.
      float outer=smoothstep(1.,8.,end)*(1.-smoothstep(9.,15.,end));
      float arc=curve*rim*(end<0.?.00047:.00072)
        +outer*(.00039*rim-.00030*contact.w);
      transformed.y+=((position.x>0.?.00044:.00073)*contact.w-.00015*margin+arc)*(1.-drive.x);`:''}
      transformed.y+=closure*(contact.w*(position.x>0.?${nia?'.00014':'.00003'}:${nia?'.00056':'.00035'})-.94*correction);
      // A smile can raise the cheek without closing the same eyelid a
      // second time. Preserve the independent squint and blink controls.
      float recruit=min(1.,drive.y+drive.z);
      transformed.y+=(1.-closure)*recruit*(.00021*contact.w-.25*correction);
      transformed.z+=closure*contact.w*${nia?'.00035':'.00011'};
      ${lash?`
      // As the cheek rises the lash fan must clear the lower lid roll.
      float fan=clamp(dot(drive.yzw,vec3(.94,1.,.75)),0.,1.);
      transformed.z+=closure*(.00028+.0012*fan+uv.y*(.00069+.00155*fan));`:''}
      // The commissure slides around the dental arcade as the jaw drops.
      vec3 rest=1000.*position-vec3(0.,1600.,0.);
      ${nia?`
      // The neutral scan retains the rise of the portrait's mouth corners.
      // Remove it from both margins together, without a muscle or a timer.
      vec2 lipEnd=(vec2(abs(rest.x),rest.y)-vec2(18.,-60.))/vec2(8.,12.);
      float drape=exp(-dot(lipEnd,lipEnd))*smoothstep(103.,125.,rest.z);
      transformed.y-=(.00036+.00017*sign(rest.x))*drape*(1.-.72*recruit);`:''}
      vec2 area=(vec2(abs(rest.x),rest.y)-vec2(25.,-64.))/vec2(12.,10.);
      float grin=.17*min(1.,drive.y+drive.z)*smoothstep(92.,122.,rest.z);
      float corner=grin*archOpen*exp(-dot(area,area));
      vec2 innerArch=(vec2(abs(rest.x),rest.y)-vec2(20.,14.))/vec2(18.,9.);
      transformed.y+=.00143*grin*exp(-dot(innerArch,innerArch));
      transformed+=vec3(-sign(rest.x)*.00175,.00155,-.0022)*corner;
      vec2 pad=(vec2(abs(rest.x),rest.y)-vec2(38.,-34.))/vec2(15.,17.);
      transformed+=vec3(0.,.00042,.00048)*grin*exp(-dot(pad,pad));
      // Place the rolling lower lid under the iris. The canthi stay higher
      // as the upper cheek gathers at the outer third of a smile.
      vec2 rimAtJoy=(vec2(abs(rest.x),rest.y)-vec2(30.,-3.8))/vec2(9.4,4.1);
      transformed.y-=.00128*grin*(1.-closure)*exp(-dot(rimAtJoy,rimAtJoy));
      ${nia?`
      // Carry the outer lower rim with the smile pad. Fade before the
      // blink makes contact so the paired lid correction remains exact.
      float gather=min(1.,drive.y+drive.z)*smoothstep(97.,120.,rest.z);
      vec2 cheekAtJoy=(vec2(abs(rest.x),rest.y)-vec2(36.,-16.))/vec2(14.,11.);
      float cushion=gather*exp(-dot(cheekAtJoy,cheekAtJoy));
      float rollingLid=exp(-dot(rimAtJoy-vec2(.37,0.),rimAtJoy-vec2(.37,0.)));
      // Orbicularis contraction brings the upper lid down as well as
      // lifting the outer lower lid. Preserve the pupil's central clearance.
      float clearance=1.-smoothstep(.08,.72,drive.x);
      float lowerCentre=exp(-dot(rimAtJoy,rimAtJoy));
      transformed.y+=.00071*cushion+.00055*rollingLid*gather*clearance;
      transformed.y-=gather*clearance*(.00064*contact.w+.00124*lowerCentre);
      transformed.z+=.00052*cushion;`:''}
      // As the smile strengthens, compress the upper cheek and soften
      // the transition to the inner canthus on the leading side.
      vec2 innerPad=(vec2(abs(rest.x),rest.y)-vec2(29.,-22.))/vec2(12.,10.);
      float padWeight=grin*exp(-dot(innerPad,innerPad));
      transformed+=vec3(sign(rest.x)*.0004,.00074,.00098)*padWeight;
      // The upper lip can slide up the incisors, but the facial motor
      // already supplies a second central lift when laughter recruits it.
      float radialLip=abs(rest.x);
      float lipZone=1.-smoothstep(9.,17.,abs(rest.y+63.));
      float pulled=smoothstep(.001,.006,transformed.y-position.y);
      float wrapLip=.16*smoothstep(112.,132.,rest.z)*lipZone*drive.z;
      float middle=1.-smoothstep(7.,23.,radialLip);
      float canines=smoothstep(9.,19.,radialLip)*(1.-smoothstep(21.,31.,radialLip));
      transformed.y-=wrapLip*((.00133+.00062*drive.z)*middle*pulled+.00181*canines*(pulled-.44));
      transformed.x-=sign(rest.x)*.00178*canines*wrapLip;
      transformed.z-=.0014*canines*wrapLip;
      vec2 cleft=(vec2(abs(rest.x),rest.y)-vec2(30.,-59.))/vec2(5.8,8.);
      transformed.z+=${nia?'.0031':'-.00145'}*grin*exp(-dot(cleft,cleft));
      // Collapse the empty lateral pocket between the lip margins in
      // posed space. Work around the smile line, with a soft asymmetric tip.
      vec3 posed=1000.*transformed-vec3(0.,1600.,0.);
      float outerLip=smoothstep(14.,27.,abs(posed.x))*(1.-smoothstep(29.,43.,abs(posed.x)));
      float line=${nia?'-61.8':'-65.2'}+recruit*(5.4+sign(rest.x)*${nia?'.73':'-.93'});
      float arcWeight=(1.-smoothstep(4.,14.,abs(posed.y-line)))*smoothstep(89.,121.,rest.z);
      float pocket=arcWeight*outerLip*drive.z;
      transformed.y+=.00042*pocket*(line-posed.y);
      transformed.x-=.00096*sign(rest.x)*pocket;
      transformed.y+=.001*grin*outerLip*arcWeight*(.61+sign(rest.x)*${nia?'.65':'-.82'});
      }`)
  }
  m.customProgramCacheKey=()=>key+'-contact2-'+nia+'-'+lash
}

function identityShader(m){
  const base=m.onBeforeCompile,key=m.customProgramCacheKey()
  const values=m.userData.identity=new Float32Array(8)
  const age=m.userData.maturity={value:0}
  m.onBeforeCompile=s=>{
    base.call(m,s)
    s.uniforms.proportions={value:values}
    s.uniforms.maturity=age
    s.vertexShader='uniform vec4 proportions[2]; uniform float maturity;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 mm=position*1000.-vec3(0.,1600.,0.);
      float ax=abs(mm.x);
      float side=sign(mm.x);
      vec4 a=proportions[0],b=proportions[1];
      float front=smoothstep(43.,105.,mm.z)*smoothstep(-126.,-103.,mm.y);
      float jaw=exp(-pow(abs(mm.y+72.)/26.,2.))*smoothstep(16.,50.,ax);
      float cheek=exp(-dot((vec2(ax,mm.y)-vec2(45.,-26.))/24.,(vec2(ax,mm.y)-vec2(45.,-26.))/24.));
      float nose=exp(-pow(ax/15.,2.)-pow(abs(mm.y+32.)/19.,2.));
      float lip=exp(-pow(ax/26.,4.)-pow(abs(mm.y+64.)/12.,2.));
      float orbit=1.-smoothstep(13.,24.,length(vec2(ax-30.,mm.y)));
      float brow=exp(-pow(abs(mm.y-16.)/7.,2.))*smoothstep(3.,15.,ax);
      float chin=exp(-pow(abs(mm.y+97.)/13.,2.)-pow(ax/28.,2.));
      float rim=(1.-smoothstep(5.,16.,abs(ax-30.)))*(1.-smoothstep(4.,12.,abs(mm.y)));
      float slope=ax*.034*b.z*brow;
      float width=smoothstep(0.,13.,ax)*(2.3*a.z*nose+3.45*a.w*lip);
      transformed+=.001*front*vec3(side*(6.7*a.x*jaw+3.5*a.y*cheek+width+2.3*b.y*orbit),
        b.x*mm.y*.145*rim+2.45*b.z*brow+slope-4.7*b.w*chin+1.9*a.y*cheek
        +1.6*a.z*nose+.12*a.w*(mm.y+64.)*lip,
        3.45*a.y*cheek+5.1*a.z*nose+1.9*a.w*lip+3.7*b.w*chin);
      if(maturity>0.){
        // Move volume from the high cheek towards the jaw. Leave the wet
        // edge of the lips, eyelid aperture and skeleton pivots in place.
        vec2 q=(vec2(ax,mm.y)-vec2(39.,-69.))/vec2(16.,21.);
        float jowl=exp(-dot(q,q));
        float pad=cheek*smoothstep(7.,23.,-mm.y);
        transformed+=.001*front*maturity*vec3(side*(2.7*jowl-1.7*pad),
          -3.2*pad-2.2*jowl-1.55*nose-.14*(mm.y+64.)*lip-.88*brow,
          2.25*jowl-3.4*pad+.82*nose-1.12*lip);
      }`)
  }
  m.customProgramCacheKey=()=>key+'-proportions'
}

function acquireHead(who,quality){
  const id=who+'-'+quality
  let file=cache.get(id)
  if(!file)cache.set(id,file={users:0,promise:read(who,quality)})
  file.users++
  let released=false
  return {file,release(){
    if(released)return
    released=true
    if(cache.get(id)!==file||--file.users)return
    cache.delete(id)
    file.promise.then(library=>library.dispose(),()=>{})
  }}
}

export function prefetchHead(who,quality='high'){
  const {file,release}=acquireHead(who,quality)
  // A missing portrait can fail before the body has asked for it.
  file.promise.catch(()=>{})
  return release
}

export async function createHead({who,look={},quality='high',skeleton}){
  const bones=Array.isArray(skeleton.bones)?Object.fromEntries(skeleton.bones.map(b=>[b.name,b])):skeleton.bones||skeleton
  const lease=acquireHead(who,quality),{file}=lease
  let library
  try{library=await file.promise}catch(e){lease.release();throw e}
  const meshes=[],faces=[],materials=new Map(),slots=new Map()
  const native=looks[who==='leo'?'Leo':'Nia']
  let visible=true,detail='near',disposed=false,rig
  const fitted=({child})=>fitFrames(child,who)
  skeleton.model?.addEventListener('childadded',fitted)
  const head=bones.head,axis=new T.Vector3(0,1,0)
  let beard
  const drivers=new Float32Array(8),open={value:0}
  for(const src of library.sources){
    const name=role(src),far=src.name.startsWith('Far_')
    if(!rig){
      const palette=src.skeleton.bones.map(b=>bones[b.name]||bones.Root)
      rig=new T.Skeleton(palette,src.skeleton.boneInverses)
      const i=src.skeleton.bones.findIndex(b=>b.name==='head')
      axis.transformDirection(src.skeleton.boneInverses[i])
      // Use the fitted pivots in the body's head frame. The gaze solver
      // reads these same positions when converging on a nearby object.
      for(const key of ['eye_l','eye_r']){
        const eye=bones[key],j=src.skeleton.bones.findIndex(b=>b.name===key)
        if(j<0||eye?.parent!==head)continue
        eye.position.setFromMatrixPosition(src.skeleton.boneInverses[j].clone().invert())
        // Seat the globe under the tarsal plate. Translate its pivot and
        // globe together so the iris stays on the solver's optical axis.
        eye.position.y+=who==='nia'?.00200:.00054
        if(who==='nia')eye.position.z-=.00050
        eye.position.applyMatrix4(src.skeleton.boneInverses[i])
        const rest=skeleton.rest?.[key]
        rest?.p?.copy(eye.position)
        if(rest?.at&&skeleton.root)skeleton.root.worldToLocal(eye.getWorldPosition(rest.at))
      }
    }
    if(!materials.has(name)){
      const m=material(src,quality,library.stubble,who)
      if(library.roots&&(name==='Head'||name==='Scalp'))scalpRoots(m,library.roots)
      identityShader(m)
      if(name==='Head'||name==='Lash'||name==='Brow')correctionShader(m,drivers,who==='nia',open)
      materials.set(name,m)
    }
    const o=new T.SkinnedMesh(src.geometry,materials.get(name))
    o.name=src.name;o.bind(rig,src.bindMatrix)
    o.frustumCulled=false;o.castShadow=o.receiveShadow=true
    o.userData.far=far
    if(name==='Eye')o.onBeforeRender=(_r,_s,camera)=>o.material.userData.up.copy(axis)
      .transformDirection(head.matrixWorld).transformDirection(camera.matrixWorldInverse)
    meshes.push(o)
    if(!src.morphTargetDictionary)continue
    o.morphTargetDictionary=src.morphTargetDictionary
    o.morphTargetInfluences=src.morphTargetInfluences.slice()
    if(!far)faces.push(o)
    for(const [k,i] of Object.entries(o.morphTargetDictionary)){
      if(k.startsWith('body_')||k.startsWith('outfit_'))continue
      if(!slots.has(k))slots.set(k,[])
      slots.get(k).push([o.morphTargetInfluences,i])
    }
  }
  const lower=faces.find(m=>m.material.name==='Head'&&m.geometry.boundingBox?.min.y<1.53)
  const opening=lower&&oralAperture(lower,who)
  if(library.stubble&&quality!=='medium'){
    if(lower){
      beard=whiskers(lower)
      // Break up the constant line of the beard silhouette. Roots still
      // follow the morphed skin triangle in the shared whisker renderer.
      const tips=beard.mesh.geometry.getAttribute('tip')
      const roots=beard.mesh.geometry.getAttribute('position')
      for(let j=0;j<tips.count;j++){
        const x=Math.abs(roots.getX(j))*1000,y=1600-1000*roots.getY(j)
        const moustache=x<29&&y<65,side=T.MathUtils.smoothstep(x,22,49)
        const sideburn=side*(1-T.MathUtils.smoothstep(y,45,68))
        const edge=moustache?.47+.53*T.MathUtils.smoothstep(x,1,9)
          : Math.max(.57*sideburn,T.MathUtils.smoothstep(y+.65*x,78,98),T.MathUtils.smoothstep(y,70,85))
        const f=(.20+.33*(.5+.5*Math.sin(73.17*j+4.51)))*Math.max(.14,edge)*(moustache?1.15:1)
        // Along the jaw, shafts lie towards the chin instead of standing
        // straight off the skin. Keep a nonzero tangent even at zero width.
        const forward=side*Math.abs(tips.getY(j))
        tips.setXYZW(j,tips.getX(j)*f*(1-.38*side),-Math.abs(tips.getY(j))*f,
          (tips.getZ(j)+.56*forward)*f,tips.getW(j)*edge*(moustache?.74:.65))
      }
      identityShader(beard.mesh.material)
      materials.set('Whiskers',beard.mesh.material)
      meshes.push(beard.mesh)
    }
  }
  const shapes=[...slots.keys()],values=Object.create(null),opposes={jawOpen:'mouthClose'},affected={mouthClose:['jawOpen']}
  for(const suffix of ['Left','Right']){
    const blink='eyeBlink'+suffix
    affected[blink]=['eyeWide','eyeSquint','eyeHeavy','eyeStartle','eyeSmile','eyeLookUp','eyeLookDown','eyeLookIn','eyeLookOut'].map(k=>k+suffix)
    for(const k of affected[blink])opposes[k]=blink
  }
  // Pursing and rounded vowels draw on the same lip excursion. Reserve
  // the chosen expression first, then fit Oo into the remaining travel.
  affected.mouthPucker=affected.mouthFunnel=affected.viseme_oh=['viseme_ou']
  if(who==='nia'){
    affected.viseme_ou=['viseme_oh']
    affected.jawOpen=['viseme_ou','viseme_oh']
  }
  function apply(k){
    let weight=(values[k]||0)*(1-(values[opposes[k]]||0))
    if((k==='viseme_ou'||k==='viseme_oh')&&values.viseme_ou){
      // On a held vowel the upper margin must roll out before the jaw
      // drops. Normal speech already supplies this part of the Oh shape.
      const roll=who==='nia'?.18*Math.min(1,values.viseme_ou/.76)-2*(values.jawOpen||0):0
      const oh=Math.max(values.viseme_oh||0,roll)
      // Measured reduction in corner separation per full pull, in mm.
      const used=28.6*(values.mouthPucker||0)+2.93*(values.mouthFunnel||0)+18.9*oh
      const limit=who==='nia'?(36.4-used)/46.44:(40.2-used)/52.19
      weight=k==='viseme_oh'?oh:Math.min(weight,Math.max(0,limit))
    }
    for(const [a,i] of slots.get(k)||[])a[i]=weight
  }
  function shape(k,v){
    if(!slots.has(k))return
    values[k]=unit(v);apply(k)
    if(affected[k])for(const other of affected[k])apply(other)
  }
  function update(){
    if(visible&&detail==='near')beard?.update()
    open.value=Math.max((values.jawOpen||0)*(1-(values.mouthClose||0)),values.viseme_aa||0)
    const folds=materials.get('Head').userData.folds,lid=materials.get('Eye').userData.lid
    const purse=unit((values.mouthPucker||0)+(values.viseme_ou||0)+.27*(values.mouthFunnel||0))
    materials.get('Teeth').userData.cover.value=T.MathUtils.smoothstep(purse,.16,.86)
    opening?.(materials.get('Teeth').userData.aperture.value)
    for(let i=0;i<2;i++){
      const side=i?'Left':'Right'
      const w=k=>values[k+side]||0
      drivers[4*i]=w('eyeBlink')
      drivers[4*i+1]=w('mouthSmile')
      drivers[4*i+2]=w('mouthLaugh')
      drivers[4*i+3]=w('cheekSquint')
      folds[i]=Math.max(values.browInnerUp||0,w('browInnerUp'),w('browOuterUp'))
      folds[2+i]=Math.max(w('browKnit'),w('browDown'))
      folds[4+i]=Math.max(w('eyeSquint'),w('cheekSquint'),w('eyeSmile'),.46*w('mouthSmile'),w('mouthLaugh'))
      folds[6+i]=Math.max(w('noseWrinkle'),w('noseSneer'))
      folds[8+i]=Math.max(w('mouthSmile'),w('mouthLaugh'),.6*folds[6+i])
      folds[10+i]=Math.max(w('mouthPress'),values.mouthShrugLower||0,values.mouthPucker||0,w('mouthFrown'))
      lid.setComponent(i,Math.max(w('eyeBlink'),.44*w('eyeHeavy')))
    }
  }
  const seams=meshes.filter(o=>o.material.name==='Neck').map(o=>({o,far:false}))
  let defaults={},current=look,bodySkin=[],exposure=1
  const baseColours=new WeakMap()
  function setBodySkin(materials){
    bodySkin=[]
    for(const mat of materials.values()){
      if(!/^(arms|nails|shoulders|legs)(\.\d+)?$/i.test(mat.name))continue
      if(/^(shoulders|legs)(\.\d+)?$/i.test(mat.name)){
        const tone=current.skin&&current.skin!==native.skin?current.skin:(library.tone||native.skin)
        tintExposedSkin(mat,tone,quality)
        if(mat.userData.variation)mat.userData.variation[3]=who==='nia'?1:-1
        mat.color.multiplyScalar(exposure)
        bodySkin.push(mat)
        continue
      }
      const cached=baseColours.get(mat)
      if(!cached||cached.skin!==current.skin)baseColours.set(mat,{skin:current.skin,colour:mat.color.clone()})
      mat.color.copy(baseColours.get(mat).colour).multiplyScalar(exposure)
      bodySkin.push(mat)
    }
  }
  function setLook(next){
    current=next
    const v=proportions(next.face,defaults),appearance=portraitLook(next)
    // Match the diffuse contrast of the sclera and powder to the skin.
    // Keep the clear reflection independent of the pigment underneath it.
    const shade=who==='nia'&&next.skin&&next.skin!==native.skin?
      1-T.MathUtils.smoothstep(new T.Color(next.skin).g,.07,.34):0
    exposure=1+.33*v[9]
    beard?.setDensity(.95*v[11]-.07)
    const hairDye=next.hair||native.hair
    const beardDye=library.stubble&&new T.Color(next.roots||(hairDye==='#49312b'?'#201713':hairDye))
    for(const {o} of seams)for(const cut of ['sporty','evening']){
      const index=o.morphTargetDictionary?.['outfit_'+cut]
      if(index!=null)o.morphTargetInfluences[index]=Number(cut===next.outfit)
    }
    for(const [name,m] of materials){
      m.userData.identity.set(v.slice(0,8))
      m.userData.maturity.value=Math.max(0,v[8])
      if(name==='Brow')m.color.set(0x50352b).lerp(new T.Color(next.roots||hairDye),.19)
      if(name==='Whiskers')m.color.copy(beardDye)
      if(m.userData.beardDye)m.userData.beardDye.copy(beardDye)
      if(name==='Eye'){
        m.userData.iris.value=(who==='nia'?.992:1.033)*(1+.045*v[4])
        m.color.setRGB(1+.11*v[6],1+.21*v[10],1-.13*v[2]).multiplyScalar(1-.49*shade)
      }
      if(!skin.has(name))continue
      const palette=m.userData.makeup
      if(palette)for(const [i,region] of pigments.entries()){
        const tint=appearance.makeup?.[region],offset=i*4
        if(tint)new T.Color(tint).toArray(palette,offset)
        palette[offset+3]=tint?(region==='cheeks'?1-.82*shade:1):0
      }
      if(m.userData.rootShade){
        const dye=new T.Color(appearance.roots||next.hair||native.hair)
        m.userData.rootShade.set(dye.r*.71,dye.g*.71,dye.b*.71,next.style==='bald'?0:1)
      }
      m.userData.variation.set([Math.max(0,v[8]),v[10],v[11],who==='nia'?1:-1])
      m.color.setScalar(1)
      if(next.skin&&next.skin!==native.skin){
        const tone=new T.Color(library.tone||native.skin),c=new T.Color(next.skin)
        m.color.setRGB(c.r/tone.r,c.g/tone.g,c.b/tone.b)
      }
      m.color.multiplyScalar(exposure)
    }
  }
  function show(){
    for(const o of meshes){
      const name=o.material.name
      // Mid keeps all facial articulation. Use the low sphere and the
      // skin's stubble field once individual shaft tips are subpixel.
      const distant=name==='Eye'?detail!=='near':detail==='far'
      const inside=name==='Teeth'||name==='Tongue'
      o.visible=name==='Neck'||visible&&(inside||
        (name==='Whiskers'?detail==='near':o.userData.far===distant))
    }
  }
  setLook(look);show()
  return {meshes,faces,seams,shapes,shape,update,setLook,setBodySkin,
    setIdentity(name){defaults=faceSliders(name);setLook(current);setBodySkin(bodySkin)},
    setVisible(v){visible=v;show()},
    setDetail(level){detail=level==='far'||level==='mid'?level:'near';show()},
    dispose(){
      if(disposed)return
      disposed=true
      skeleton.model?.removeEventListener('childadded',fitted)
      for(const o of meshes)o.removeFromParent()
      for(const m of materials.values())m.dispose()
      beard?.mesh.geometry.dispose()
      rig.dispose()
      lease.release()
    }}
}

// Compatibility hook for the old whole-body loader. Team 4 can call createHead
// directly when the split body and hair files are present.
export async function attachHead(body,quality){
  let portrait
  try{portrait=await createHead({who:body.who,look:body.look,quality,skeleton:body.bones})}
  catch(e){console.warn('Keeping the original head',e);return body}
  const keep=[]
  for(const o of body.meshes){
    if(original.has(role(o).toLowerCase()))o.removeFromParent()
    else keep.push(o)
  }
  body.model.add(...portrait.meshes)
  return {...body,head:portrait,faces:portrait.faces,shapes:portrait.shapes,shape:portrait.shape,
    meshes:[...keep,...portrait.meshes],
    setLook(look){body.setLook(look);portrait.setLook(body.look)},
    setDetail(d){body.setDetail(d);portrait.setDetail(d)},
    setHead(on){body.setHead(on);portrait.setVisible(on)},
    dispose(){portrait.dispose();body.dispose()}}
}
