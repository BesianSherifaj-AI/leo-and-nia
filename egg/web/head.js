// The two portrait meshes share the body's bind pose, never its animation state.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {skinMaterial,eyeMaterial,tintExposedSkin} from './skin.js'
import {whiskers} from './whiskers.js'
import {looks} from './cast.js'

const cache=new Map()
let tones
const skin=new Set(['Head','Neck','Scalp'])
const original=new Set(['head','neck','collarskin','lash','brow','eye','eyel','eyer','pupil','iris','tongue','teeth'])
const role=o=>o.material.name.replace(/\.\d+$/,'')
const unit=v=>Number.isFinite(v)?T.MathUtils.clamp(v,0,1):0
const controls=['jaw','cheeks','nose','lips','eyes','spacing','brow','chin','age','tone','freckles','beard']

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
async function reducePlate(tex,width){
  const src=tex.image,height=Math.round(src.height*width/src.width)
  if(typeof createImageBitmap==='function'){
    try{
      tex.image=await createImageBitmap(src,{resizeWidth:width,resizeHeight:height,
        resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'})
      src.close?.()
      tex.needsUpdate=true
      return
    }catch{/* Canvas also supports older browsers without resize options. */}
  }
  const c=document.createElement('canvas')
  c.width=width;c.height=height
  const ctx=c.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(src,0,0,width,height)
  tex.image=c;tex.needsUpdate=true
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
  const [{scene},swatch,stubble]=await Promise.all([
    loader.loadAsync(new URL('./models/head-'+who+'.glb?v=9',import.meta.url).href),tones,
    who==='leo'&&quality!=='low'&&typeof document!=='undefined'
      ?new T.TextureLoader().loadAsync(new URL('./models/head-stubble.png',import.meta.url).href):null
  ])
  const assets=new Set(),sources=[],reductions=[]
  if(stubble){
    stubble.wrapS=stubble.wrapT=T.RepeatWrapping
    stubble.anisotropy=4
    assets.add(stubble)
  }
  scene.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const g=o.geometry,m=o.material
    sources.push(o)
    if(!o.name.startsWith('Far_'))contactMap(o)
    assets.add(g);assets.add(m);assets.add(o.skeleton)
    if(quality==='low'||quality==='medium')delete g.morphAttributes.normal
    for(const tex of [m.map,m.normalMap,m.roughnessMap]){
      if(!tex||assets.has(tex))continue
      assets.add(tex)
      const limit=quality==='low'?512:quality==='medium'?1024:quality==='cinema'?4096:2048
      if(tex.image.width>limit){
        reductions.push(reducePlate(tex,limit))
      }
    }
  })
  await Promise.all(reductions)
  return {sources,stubble,tone:swatch[who],dispose(){
    for(const a of assets){
      a.dispose()
      if(a.isTexture)a.image?.close?.()
    }
  }}
}

function material(src,quality,stubble){
  const name=role(src),m=src.material
  let dst
  if(skin.has(name))dst=skinMaterial({maps:m,quality,stubble:name==='Head'||name==='Scalp'?stubble:null})
  else if(name==='Eye')dst=eyeMaterial(m.map)
  else{
    dst=m.clone()
    if(name==='Brow'||name==='Lash'){
      dst.side=T.DoubleSide;dst.alphaTest=0;dst.roughness=.77
    }else{
      dst.roughness=name==='Teeth'?.32:.41
      if(name==='Teeth'){
        const aperture=dst.userData.aperture={value:0}
        dst.onBeforeCompile=s=>{
          s.uniforms.aperture=aperture
          s.vertexShader='varying vec2 arch;\n'+s.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            arch=vec2(abs(position.x)*1000.,position.y*1000.-1535.);`)
          s.fragmentShader='varying vec2 arch; uniform float aperture;\n'+s.fragmentShader
            .replace('#include <roughnessmap_fragment>',`
              #include <roughnessmap_fragment>
              roughnessFactor=mix(.37,.285,step(.75,vMapUv.x));`)
            .replace('#include <opaque_fragment>',`
              float rim=1.-smoothstep(1.+5.*aperture,9.+6.*aperture,arch.y);
              float depth=1.-.49*smoothstep(8.,25.,arch.x);
              outgoingLight*=depth*mix(.82,1.,rim);
              // The sides of each crown transmit less light near the gum.
              // The thinnest part of the incisal edge has a cooler veil.
              float crown=1.-step(.75,vMapUv.x);
              float enamel=1.-smoothstep(.15,.48,abs(fract(4.*vMapUv.x)-.5));
              float incisal=1.-smoothstep(.22,1.64,abs(arch.y+1.2));
              // The base enamel plate already includes the contact falloff.
              // Partially undo it before adding the light returned by neighbours.
              float sideLight=mix(1.24,1.,enamel);
              outgoingLight*=mix(1.,sideLight,crown);
              vec3 scatter=mix(vec3(1.,.91,.79),vec3(.81,.92,1.),incisal);
              vec3 bounce=mix(diffuseColor.rgb,sqrt(diffuseColor.rgb),.55*crown);
              outgoingLight+=.254*depth*bounce*mix(vec3(.68),scatter,crown)*min(1.,length(irradiance));
              #include <opaque_fragment>`)
        }
        dst.customProgramCacheKey=()=>'enamel-v4'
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
  if(!['Head','Lash'].includes(role(mesh)))return
  const g=mesh.geometry,p=g.attributes.position,keys=mesh.morphTargetDictionary
  const motion=g.morphAttributes.position
  const map=new Float32Array(p.count*4)
  for(let i=0;i<p.count;i++){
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
    if(!lash){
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
    s.vertexShader='attribute vec4 contact; uniform vec4 contraction[2]; uniform float archOpen;\n'+s.vertexShader.replace('#include <morphtarget_vertex>',`
      #include <morphtarget_vertex>
      #ifdef USE_MORPHTARGETS
      vec4 drive=position.x>0.?contraction[1]:contraction[0];
      float closure=drive.x*drive.x;
      float correction=dot(contact.xyz,drive.yzw);
      transformed.y+=closure*(contact.w*(position.x>0.?${nia?'.00014':'.00003'}:${nia?'.00056':'.00035'})-.94*correction);
      // A smile can raise the cheek without closing the same eyelid a
      // second time. Preserve the independent squint and blink controls.
      float recruit=min(1.,drive.y+drive.z);
      transformed.y+=(1.-closure)*recruit*(.00082*contact.w-.65*correction);
      transformed.z+=closure*contact.w*${nia?'.00035':'.00011'};
      ${lash?`
      // As the cheek rises the lash fan must clear the lower lid roll.
      float fan=clamp(dot(drive.yzw,vec3(.94,1.,.75)),0.,1.);
      transformed.z+=closure*(.00028+.0012*fan+uv.y*(.00069+.00155*fan));`:''}
      // The commissure slides around the dental arcade as the jaw drops.
      vec3 rest=1000.*position-vec3(0.,1600.,0.);
      vec2 area=(vec2(abs(rest.x),rest.y)-vec2(25.,-64.))/vec2(12.,10.);
      float grin=min(1.,drive.y+drive.z)*smoothstep(92.,122.,rest.z);
      float corner=grin*archOpen*exp(-dot(area,area));
      transformed+=vec3(-sign(rest.x)*.00175,.00155,-.0022)*corner;
      vec2 pad=(vec2(abs(rest.x),rest.y)-vec2(38.,-34.))/vec2(15.,17.);
      transformed+=vec3(0.,.0022,.0017)*grin*exp(-dot(pad,pad));
      #endif`)
  }
  m.customProgramCacheKey=()=>key+'-contact-'+nia+'-'+lash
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
      float front=smoothstep(43.,105.,mm.z);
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

export async function createHead({who,look={},quality='high',skeleton}){
  const bones=Array.isArray(skeleton.bones)?Object.fromEntries(skeleton.bones.map(b=>[b.name,b])):skeleton.bones||skeleton
  const id=who+'-'+quality
  let file=cache.get(id)
  if(!file)cache.set(id,file={users:0,promise:read(who,quality)})
  file.users++
  let library
  try{library=await file.promise}catch(e){if(cache.get(id)===file)cache.delete(id);throw e}
  const meshes=[],faces=[],materials=new Map(),slots=new Map()
  const native=looks[who==='leo'?'Leo':'Nia']
  let visible=true,near=true,disposed=false,rig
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
          .applyMatrix4(src.skeleton.boneInverses[i])
        const rest=skeleton.rest?.[key]
        rest?.p?.copy(eye.position)
        if(rest?.at&&skeleton.root)skeleton.root.worldToLocal(eye.getWorldPosition(rest.at))
      }
    }
    if(!materials.has(name)){
      const m=material(src,quality,library.stubble)
      identityShader(m)
      if(name==='Head'||name==='Lash')correctionShader(m,drivers,who==='nia',open)
      materials.set(name,m)
    }
    const o=new T.SkinnedMesh(src.geometry,materials.get(name))
    o.name=src.name;o.bind(rig,src.bindMatrix)
    o.frustumCulled=false;o.castShadow=o.receiveShadow=true
    o.userData.far=far
    if(name==='Eye')o.onBeforeRender=(_r,_s,camera)=>o.material.userData.up.copy(axis)
      .transformDirection(head.matrixWorld).transformDirection(camera.matrixWorldInverse)
    meshes.push(o)
    if(far||!src.morphTargetDictionary)continue
    o.morphTargetDictionary=src.morphTargetDictionary
    o.morphTargetInfluences=src.morphTargetInfluences.slice()
    faces.push(o)
    for(const [k,i] of Object.entries(o.morphTargetDictionary)){
      if(k.startsWith('body_')||k.startsWith('outfit_'))continue
      if(!slots.has(k))slots.set(k,[])
      slots.get(k).push([o.morphTargetInfluences,i])
    }
  }
  if(library.stubble&&quality!=='medium'){
    const lower=faces.find(m=>m.material.name==='Head'&&m.geometry.boundingBox?.min.y<1.53)
    if(lower){
      beard=whiskers(lower)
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
  function apply(k){
    const weight=(values[k]||0)*(1-(values[opposes[k]]||0))
    for(const [a,i] of slots.get(k)||[])a[i]=weight
  }
  function shape(k,v){
    if(!slots.has(k))return
    values[k]=unit(v);apply(k)
    if(affected[k])for(const other of affected[k])apply(other)
  }
  function update(){
    beard?.update()
    open.value=Math.max((values.jawOpen||0)*(1-(values.mouthClose||0)),values.viseme_aa||0)
    const folds=materials.get('Head').userData.folds,lid=materials.get('Eye').userData.lid
    materials.get('Teeth').userData.aperture.value=Math.max(values.jawOpen||0,values.viseme_aa||0,
      values.mouthLaughLeft||0,values.mouthLaughRight||0,values.mouthUpperUpLeft||0,values.mouthUpperUpRight||0)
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
    const f=next.face||defaults
    const v=controls.map((k,i)=>T.MathUtils.clamp(Number(f[k]??f[i])||0,-1,1))
    exposure=1+.33*v[9]
    beard?.setDensity(.95*v[11]-.36)
    for(const {o} of seams)for(const cut of ['sporty','evening']){
      const index=o.morphTargetDictionary?.['outfit_'+cut]
      if(index!=null)o.morphTargetInfluences[index]=Number(cut===next.outfit)
    }
    for(const [name,m] of materials){
      m.userData.identity.set(v.slice(0,8))
      m.userData.maturity.value=Math.max(0,v[8])
      if(name==='Whiskers')m.color.set(0x51372c)
      if(name==='Eye'){
        m.userData.iris.value=(who==='nia'?.951:1.014)*(1+.045*v[4])
        m.color.setRGB(1+.11*v[6],1+.21*v[10],1-.13*v[2])
      }
      if(!skin.has(name))continue
      m.userData.variation.set([Math.max(0,v[8]),v[10],v[11],0])
      m.color.setScalar(1)
      if(next.skin&&next.skin!==native.skin){
        const tone=new T.Color(library.tone||native.skin),c=new T.Color(next.skin)
        m.color.setRGB(c.r/tone.r,c.g/tone.g,c.b/tone.b)
      }
      m.color.multiplyScalar(exposure)
    }
  }
  function show(){
    for(const o of meshes)o.visible=o.material.name==='Neck'||(o.userData.far!==near&&visible)
  }
  setLook(look);show()
  return {meshes,faces,seams,shapes,shape,update,setLook,setBodySkin,
    setIdentity(name){defaults=faceSliders(name);setLook(current);setBodySkin(bodySkin)},
    setVisible(v){visible=v;show()},
    setDetail(level){near=level!=='far';show()},
    dispose(){
      if(disposed)return
      disposed=true
      for(const o of meshes)o.removeFromParent()
      for(const m of materials.values())m.dispose()
      beard?.mesh.geometry.dispose()
      rig.dispose()
      if(!--file.users){cache.delete(id);library.dispose()}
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
