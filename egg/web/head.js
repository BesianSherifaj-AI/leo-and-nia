// The two portrait meshes share the body's bind pose, never its animation state.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {skinMaterial,eyeMaterial} from './skin.js'
import {looks} from './cast.js'

const cache=new Map()
let tones
const skin=new Set(['Head','Neck','Scalp'])
const original=new Set(['head','neck','lash','brow','eye','eyel','eyer','pupil','iris','tongue','teeth'])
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
  const [{scene},swatch]=await Promise.all([
    loader.loadAsync(new URL('./models/head-'+who+'.glb?v=4',import.meta.url).href),tones
  ])
  const assets=new Set(),sources=[]
  scene.traverse(o=>{
    if(!o.isSkinnedMesh)return
    const g=o.geometry,m=o.material
    sources.push(o)
    assets.add(g);assets.add(m);assets.add(o.skeleton)
    if(quality==='low'||quality==='medium')delete g.morphAttributes.normal
    for(const tex of [m.map,m.normalMap,m.roughnessMap]){
      if(!tex||assets.has(tex))continue
      assets.add(tex)
      const limit=quality==='low'?512:quality==='medium'?1024:quality==='cinema'?4096:2048
      if(tex.image.width>limit){
        const c=document.createElement('canvas')
        c.width=limit;c.height=Math.round(tex.image.height*limit/tex.image.width)
        const ctx=c.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(tex.image,0,0,c.width,c.height)
        tex.image=c;tex.needsUpdate=true
      }
    }
  })
  return {sources,tone:swatch[who],dispose(){for(const a of assets)a.dispose()}}
}

function material(src,quality){
  const name=role(src),m=src.material
  let dst
  if(skin.has(name))dst=skinMaterial({maps:m,quality})
  else if(name==='Eye')dst=eyeMaterial(m.map)
  else{
    dst=m.clone()
    if(name==='Brow'||name==='Lash'){
      dst.side=T.DoubleSide;dst.alphaTest=0;dst.roughness=.77
    }else{
      dst.roughness=name==='Teeth'?.32:.41
      if(name==='Tongue'){
        dst.color.multiplyScalar(1.42)
        // The tongue base and throat never see a direct sky reflection.
        dst.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            float tongueTip=smoothstep(.08,.87,vMapUv.y);
            outgoingLight=mix(.64*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse),
              outgoingLight,tongueTip*.73);
            #include <opaque_fragment>`)
        }
        dst.customProgramCacheKey=()=>'tongue-base-v1'
      }
    }
  }
  dst.name=name
  return dst
}

function identityShader(m){
  const base=m.onBeforeCompile,key=m.customProgramCacheKey()
  const values=m.userData.identity=new Float32Array(8)
  m.onBeforeCompile=s=>{
    base.call(m,s)
    s.uniforms.proportions={value:values}
    s.vertexShader='uniform vec4 proportions[2];\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 mm=position*1000.-vec3(0.,1600.,0.);
      float ax=abs(mm.x);
      float side=sign(mm.x);
      vec4 a=proportions[0],b=proportions[1];
      float front=smoothstep(43.,105.,mm.z);
      float jaw=exp(-pow(abs(mm.y+72.)/28.,2.))*smoothstep(16.,50.,ax);
      float cheek=exp(-dot((vec2(ax,mm.y)-vec2(45.,-26.))/24.,(vec2(ax,mm.y)-vec2(45.,-26.))/24.));
      float nose=exp(-pow(ax/15.,2.)-pow(abs(mm.y+32.)/19.,2.));
      float lip=exp(-pow(ax/26.,4.)-pow(abs(mm.y+64.)/12.,2.));
      float orbit=1.-smoothstep(13.,24.,length(vec2(ax-30.,mm.y)));
      float brow=exp(-pow(abs(mm.y-16.)/7.,2.))*smoothstep(3.,15.,ax);
      float chin=exp(-pow(abs(mm.y+97.)/13.,2.)-pow(ax/28.,2.));
      transformed+=.001*front*vec3(side*(3.8*a.x*jaw+2.*a.y*cheek+1.5*a.z*nose+2.1*a.w*lip+1.55*b.y*orbit),
        b.x*mm.y*.105*orbit+2.7*b.z*brow-3.*b.w*chin,2.6*a.y*cheek+3.8*a.z*nose+1.6*a.w*lip+2.*b.w*chin);`)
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
  for(const src of library.sources){
    const name=role(src),far=src.name.startsWith('Far_')
    if(!rig){
      const palette=src.skeleton.bones.map(b=>bones[b.name]||bones.Root)
      rig=new T.Skeleton(palette,src.skeleton.boneInverses)
      const i=src.skeleton.bones.findIndex(b=>b.name==='head')
      axis.transformDirection(src.skeleton.boneInverses[i])
    }
    if(!materials.has(name)){
      const m=material(src,quality)
      identityShader(m)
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
      if(!slots.has(k))slots.set(k,[])
      slots.get(k).push([o.morphTargetInfluences,i])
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
    const folds=materials.get('Head').userData.folds,lid=materials.get('Eye').userData.lid
    for(let i=0;i<2;i++){
      const side=i?'Left':'Right'
      const w=k=>values[k+side]||0
      folds[i]=Math.max(values.browInnerUp||0,w('browInnerUp'),w('browOuterUp'))
      folds[2+i]=Math.max(w('browKnit'),w('browDown'))
      folds[4+i]=Math.max(w('eyeSquint'),w('cheekSquint'),w('eyeSmile'),.46*w('mouthSmile'),w('mouthLaugh'))
      folds[6+i]=Math.max(w('noseWrinkle'),w('noseSneer'))
      folds[8+i]=Math.max(w('mouthSmile'),w('mouthLaugh'),.6*folds[6+i])
      lid.setComponent(i,Math.max(w('eyeBlink'),.44*w('eyeHeavy')))
    }
  }
  let defaults={},current=look
  function setLook(next){
    current=next
    const f=next.face||defaults
    const v=controls.map((k,i)=>T.MathUtils.clamp(Number(f[k]??f[i])||0,-1,1))
    for(const [name,m] of materials){
      m.userData.identity.set(v.slice(0,8))
      if(!skin.has(name))continue
      m.userData.variation.set([Math.max(0,v[8]),v[10],v[11],0])
      m.color.setScalar(1)
      if(next.skin&&next.skin!==native.skin){
        const tone=new T.Color(library.tone||native.skin),c=new T.Color(next.skin)
        m.color.setRGB(c.r/tone.r,c.g/tone.g,c.b/tone.b)
      }
      m.color.multiplyScalar(1+.33*v[9])
    }
  }
  function show(){
    for(const o of meshes)o.visible=o.userData.far!==near&&(visible||o.material.name==='Neck')
  }
  setLook(look);show()
  return {meshes,faces,shapes,shape,update,setLook,
    setIdentity(name){defaults=faceSliders(name);setLook(current)},
    setVisible(v){visible=v;show()},
    setDetail(level){near=level!=='far';show()},
    dispose(){
      if(disposed)return
      disposed=true
      for(const o of meshes)o.removeFromParent()
      for(const m of materials.values())m.dispose()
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
  // The old painted chest has a darker binding along the shared edge.
  // Limit this compensation to that body, well below the moving jaw.
  for(const mat of new Set(portrait.meshes.map(o=>o.material))){
    if(!skin.has(mat.name))continue
    const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
    mat.onBeforeCompile=s=>{
      compile.call(mat,s)
      s.vertexShader='varying float binding;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        binding=1.-smoothstep(1.465,1.492,position.y);`)
      s.fragmentShader='varying float binding;\n'+s.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        diffuseColor.rgb*=mix(vec3(1.),vec3(.65,.56,.51),binding);`)
    }
    mat.customProgramCacheKey=()=>key+'-original-collar'
  }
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
