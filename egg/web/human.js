// Display only. The pose and expression live in motion.js, soft.js and face.js.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {clone} from './vendor/SkeletonUtils.js'
import {looks} from './cast.js'

<<<<<<< here
const files=new Map(), base=new URL('./models/',import.meta.url).href, revision=6
=======
const files=new Map(), base=new URL('./models/',import.meta.url).href, revision=12
>>>>>>> team 2
const skins=new Set(['head','neck','arms','skin','nails'])
const hair=new Set(['hairshort','hairlong','hair','lash','brow'])
const headParts=new Set([...hair,'head','eye','eyel','eyer','iris','pupil','teeth','tongue'])
const channels=['map','roughnessMap','normalMap','metalnessMap','alphaMap']
const roleOf=m=>m.name.toLowerCase().replace(/\.\d+$/,'')

// One copy of each geometry and texture per quality, even for a crowded world.
async function read(url,low){
  const {scene}=await new GLTFLoader().loadAsync(url)
  const textures=new Set(),geometries=new Set(),materials=new Set()
  scene.traverse(o=>{
    if(!o.isMesh)return
    if(low)delete o.geometry.morphAttributes.normal
    geometries.add(o.geometry)
    materials.add(o.material)
  })
  for(const m of materials){
    if(low)m.normalMap=m.roughnessMap=m.metalnessMap=null
    for(const key of channels)if(m[key])textures.add(m[key])
  }
  if(low)for(const t of textures){
    const image=t.image
    const limit=[...materials].some(m=>m.map===t&&['head','hairshort','hairlong'].includes(roleOf(m)))?512:256
    const k=limit/Math.max(image.width,image.height)
    if(k>=1)continue
    const c=document.createElement('canvas')
    c.width=Math.max(1,Math.round(image.width*k));c.height=Math.max(1,Math.round(image.height*k))
    const ctx=c.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,0,0,c.width,c.height)
    t.image=c;t.needsUpdate=true
  }
  return {scene,dispose(){
    for(const v of [...geometries,...materials,...textures])v.dispose()
  }}
}

function skinLight(shader,folds,scalp){
  // A little more red survives at grazing angles. Keep Three's specular lobe,
  // shadows and light attenuation, and limit transmission to the thin ear.
  const chunk=T.ShaderChunk.lights_physical_pars_fragment.replace(
    'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
    `float nl = dot(geometryNormal, directLight.direction);
     float wrap = max(0.,(nl+.42)/1.42);
     vec3 scattered = mix(vec3(dotNL),vec3(wrap),vec3(.59,.23,.15));
<<<<<<< here
     scattered += vec3(.65,.085,.028) * thinSkin * pow(max(0.,-nl),2.);
=======
     float through = max(0.,-dot(geometryViewDir,directLight.direction));
     scattered += vec3(.86,.145,.05) * thinSkin * smoothstep(-.12,.91,-nl) * (.55+.9*through);
>>>>>>> team 2
     reflectedLight.directDiffuse += directLight.color * scattered * BRDF_Lambert(material.diffuseColor);`)
  shader.uniforms.scalpShade=scalp
  shader.uniforms.skinFolds={value:folds}
  shader.fragmentShader='uniform vec4 skinFolds; uniform float scalpShade;\n'+shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>','float thinSkin = 0.;\nfloat film = 0.;\n'+chunk)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      #ifdef USE_ROUGHNESSMAP
        bool central = abs(vRoughnessMapUv.x-.5)<.265 || vRoughnessMapUv.y>.89;
        film = central ? texelRoughness.r : 0.;
        thinSkin = central ? 0. : texelRoughness.r;
        float raise = vRoughnessMapUv.y < .28 ? skinFolds.x :
          (vRoughnessMapUv.y < .455 ? (vRoughnessMapUv.x < .5 ? skinFolds.y : skinFolds.z) : skinFolds.w);
        float crease = texelRoughness.b * raise;
        float shadow = smoothstep(.13, .57, texelRoughness.a + max(scalpShade,0.));
        diffuseColor.rgb *= (1.-.24*crease)*(1.-.43*shadow*step(0.,scalpShade));
        roughnessFactor += .045*crease;
      #endif`)
    .replace('#include <opaque_fragment>',`
<<<<<<< here
      #ifdef USE_ROUGHNESSMAP
        vec3 wetRay = inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float skyBand = smoothstep(.04,.42,wetRay.y);
        outgoingLight += irradiance*film*(.006+.039*skyBand);
=======
      // The room's hemisphere has almost equal sky and ground intensities.
      // Restore the occlusion of the lower hemisphere by the clothed body.
      vec3 skinN = inverseTransformDirection(normal,viewMatrix);
      float lower = 1.-smoothstep(-.65,.38,skinN.y);
      outgoingLight -= reflectedLight.indirectDiffuse*lower*vec3(.245,.288,.295);
      #ifdef USE_ROUGHNESSMAP
        vec3 wetRay = inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float skyBand = smoothstep(.04,.42,wetRay.y);
        // A wide, low-intensity reflection from the same opening as the eyes.
        float pane = max(0.,dot(wetRay,normalize(vec3(.37,.29,-1.))));
        float gloss = smoothstep(.42,.65,1.-roughnessFactor);
        float glimmer = pow(pane,10.)*(.004+.022*gloss);
        outgoingLight += irradiance*(film*(.006+.039*skyBand)+glimmer);
>>>>>>> team 2
      #endif
      #include <opaque_fragment>`)
}

function eyeLight(shader,up){
  // The pigmented iris is behind the wet outer surface. Shift the sample in
  // its tangent plane while keeping specular reflections on the curved cornea.
  shader.uniforms.lidUp={value:up}
  shader.fragmentShader='uniform vec3 lidUp;\n'+shader.fragmentShader
    .replace('#include <map_fragment>',`
      vec3 V = normalize(vViewPosition);
      vec3 N = normalize(vNormal);
      vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
      vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
      vec3 T = normalize(cross(dpdy,N)*ux.x+cross(N,dpdx)*uy.x);
      vec3 B = normalize(cross(dpdy,N)*ux.y+cross(N,dpdx)*uy.y);
      vec2 uv = vMapUv-.5;
      float radius = length(uv*vec2(2.,1.));
      float depth = 1.-smoothstep(.055,.13,radius);
      vec2 refracted = uv-.014*depth*vec2(dot(T,V),2.*dot(B,V));
      vec3 pigment = texture2D(map,refracted+.5).rgb;
      // Light refracted below the brow collects in the lower iris.
      pigment *= 1.+.25*depth*smoothstep(.01,.092,refracted.y);
      float lid = 1.-.72*smoothstep(-.070,.23,dot(N,lidUp));
      float corner = 1.-.59*smoothstep(.105,.27,radius);
      corner *= 1.-.22*smoothstep(.14,.32,-dot(N,lidUp));
      diffuseColor.rgb *= pigment*lid*corner;
    `)
    .replace('#include <opaque_fragment>',`
      // A glazed opening high in the dome. Its corneal reflection stays
      // fixed in the world and dims with the ambient illumination.
      vec3 ray = inverseTransformDirection(reflect(-V,N),viewMatrix);
      float sky = smoothstep(.04,.51,ray.y);
      float pane = distance(ray,normalize(vec3(.37,.29,-1.)));
      float width = max(.007,fwidth(pane)*.57);
      float glint = 1.-smoothstep(.065-width,.065+width,pane);
      float spill = exp(-pow(pane*6.5,2.));
      float bounce = exp(-pow(distance(ray,normalize(vec3(-.68,.31,-1.)))*7.,2.));
      outgoingLight += irradiance*(lid*(.001+.011*sky)+(.63*glint+.049*spill)*min(1.,.065/width)+.039*bounce);
      #include <opaque_fragment>`)
}

function hairLight(shader,complexion){
  shader.uniforms.complexion={value:complexion}
<<<<<<< here
  // Coarser mip levels average many filaments into partly covered pixels.
  // Retain their density with distance without stippling the opaque core.
=======
  // Follow the combed guides through the same bone transforms as the hair.
  shader.vertexShader='attribute vec3 _strand; varying vec3 vStrand;\n'+shader.vertexShader
    .replace('#include <skinnormal_vertex>',`#include <skinnormal_vertex>
      #ifdef USE_SKINNING
        vStrand = normalMatrix*(skinMatrix*vec4(_strand,0.)).xyz;
      #else
        vStrand = normalMatrix*_strand;
      #endif`)
>>>>>>> team 2
  const chunk=T.ShaderChunk.lights_physical_pars_fragment.replace(
    'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
    `vec3 H = normalize(directLight.direction+geometryViewDir);
     float longitudinal = dot(H,strand);
<<<<<<< here
     float sheen = pow(max(0.,1.-longitudinal*longitudinal),17.);
     vec3 tint = mix(vec3(.055),sqrt(material.diffuseColor),.55);
     reflectedLight.directSpecular += .058*irradiance*tint*sheen;`)
  shader.fragmentShader='uniform vec3 complexion;\nvec3 strand;\n'+shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>',chunk)
    .replace('#include <map_fragment>',`#include <map_fragment>
      vec3 dy = dFdy(vViewPosition)*dFdx(vMapUv.x)-dFdx(vViewPosition)*dFdy(vMapUv.x);
      strand = dy*inversesqrt(max(1.e-22,dot(dy,dy)));
      diffuseColor.a *= 1.+1.9*smoothstep(.6,3.,length(vViewPosition));
      float rim = smoothstep(.755,.988,vMapUv.y)*(1.-step(.25,vMapUv.x));
      diffuseColor.rgb = mix(diffuseColor.rgb,complexion,.26*rim);`)
=======
     float sheen = pow(max(0.,1.-longitudinal*longitudinal),14.);
     float shifted = abs(longitudinal)-.14*max(0.,dot(H,geometryNormal));
     sheen += .67*pow(max(0.,1.-shifted*shifted),44.);
     vec3 tint = mix(vec3(.065),sqrt(material.diffuseColor),.66);
     float grazing = 1.-smoothstep(.0,.34,abs(dot(geometryNormal,geometryViewDir)));
     float back = max(0.,-dot(directLight.direction,geometryViewDir));
     float rim = grazing*back*smoothstep(-.32,.6,dot(geometryNormal,directLight.direction));
     reflectedLight.directSpecular += directLight.color*tint*coverage*(.16*dotNL*sheen+.86*rim);`)
  shader.fragmentShader='uniform vec3 complexion; varying vec3 vStrand;\nvec3 strand; float coverage;\n'+shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>',chunk)
    // The smooth volume normal already points out of the groom. A ribbon
    // turning edge-on must not flip a whole triangle of the highlight.
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      if(dot(vStrand,vStrand)>1.e-8)normal*=faceDirection;`)
    .replace('#include <map_fragment>',`#include <map_fragment>
      vec3 dy = dFdy(vViewPosition)*dFdx(vMapUv.x)-dFdx(vViewPosition)*dFdy(vMapUv.x);
      // Older meshes lack guides. Recover their strand direction from the atlas.
      vec3 guide = dot(vStrand,vStrand) > 1.e-8 ? vStrand : dy;
      strand = guide*inversesqrt(max(1.e-22,dot(guide,guide)));
      // Preserve coverage as mip levels average many filaments into a pixel.
      float edge = smoothstep(.75,.80,vMapUv.y)*(1.-step(.25,vMapUv.x));
      coverage = 1.-.72*smoothstep(.70,.91,vMapUv.y)*(1.-step(.25,vMapUv.x));
      float distanceFade = smoothstep(.6,3.,length(vViewPosition));
      diffuseColor.a *= mix(1.+1.9*distanceFade,.42+.34*distanceFade,edge);
      float rim = pow(smoothstep(.79,.992,vMapUv.y),1.65)*edge;
      diffuseColor.rgb = mix(diffuseColor.rgb,complexion,.71*rim);`)
>>>>>>> team 2
}

function surface(src,far,folds,up,scalp){
  const role=roleOf(src),skin=skins.has(role),strands=hair.has(role),eye=/^eye[lr]?$/.test(role)
  const m=far?new T.MeshStandardMaterial():new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,src)
  // StandardMaterial.copy resets defines, including the physical specular path.
  if(!far)m.defines.PHYSICAL=''
  m.metalness=0;m.metalnessMap=null
  if(far)m.normalMap=m.roughnessMap=null
  if(skin){
    m.roughness=m.roughnessMap?1:role==='nails'?.37:.55
    if(!far){
<<<<<<< here
      m.specularIntensity=.67
      m.onBeforeCompile=s=>skinLight(s,folds,scalp)
      m.customProgramCacheKey=()=>'skin6'
=======
      m.specularIntensity=role==='head'?.82:.67
      m.onBeforeCompile=s=>skinLight(s,folds,scalp)
      m.customProgramCacheKey=()=>'skin8'
>>>>>>> team 2
    }
  }else if(strands){
    const small=role==='lash'||role==='brow'
    m.side=T.DoubleSide;m.alphaTest=small?.025:far?.085:.19
    m.alphaToCoverage=false;m.roughness=.59
    m.transparent=small;m.depthWrite=!small;m.forceSinglePass=true
<<<<<<< here
    if(!far)m.specularIntensity=.12
    if(!small&&m.map&&!far){
      const tone=m.userData.complexion=new T.Color()
      m.onBeforeCompile=s=>hairLight(s,tone)
      m.customProgramCacheKey=()=>'hair6'
=======
    if(m.map)m.map.anisotropy=4
    if(!far)m.specularIntensity=.12
    if(!small&&m.map&&!far){
      const tone=m.userData.complexion=new T.Color()
      m.defaultAttributeValues={_strand:[0,0,0]}
      m.onBeforeCompile=s=>hairLight(s,tone)
      m.customProgramCacheKey=()=>'hair7'
>>>>>>> team 2
    }
  }else if(eye){
    m.roughness=.16
    if(!far){
      m.specularIntensity=.77
      if(m.map){
        m.onBeforeCompile=s=>eyeLight(s,up)
        m.customProgramCacheKey=()=>'eye2'
      }
    }
  }else if(role==='teeth'||role==='tongue'){
    m.roughness=role==='teeth'?.31:.39
    if(role==='tongue'&&!m.map)m.color.set(0x702e31)
    if(!far)m.specularIntensity=.44
  }else if(['shirt','pants','shoes'].includes(role)){
    m.side=T.DoubleSide;m.roughness={shirt:.84,pants:.79,shoes:.65}[role]
    if(m.map&&role==='shoes')m.color.set(0xffffff)
  }
  return m
}

<<<<<<< here
function tint(m,look){
=======
function tint(m,look,who){
>>>>>>> team 2
  const role=roleOf(m)
  if(skins.has(role)){
    m.color.set(look.skin)
    if(m.map)m.color.multiplyScalar(1/.655)
    if(role==='nails')m.color.lerp(new T.Color(0xffe4dc).multiplyScalar(m.map?1/.655:1),.20)
  }else if(hair.has(role)){
    m.userData.complexion?.set(look.skin)
<<<<<<< here
    m.color.set(role==='lash'?'#261d1d':look.hair)
=======
    const brown=who==='nia'&&role==='hairlong'&&look.hair===looks.Nia.hair
    m.color.set(role==='lash'?'#261d1d':brown?'#402924':look.hair)
>>>>>>> team 2
    if(m.map)m.color.multiplyScalar(1/.434)
  }else if(role==='shirt'||role==='pants'){
    m.color.set(look[role])
    if(m.map)m.color.multiplyScalar(1.14)
  }
}

export async function loadHuman(who,look={},{quality='high',from=base}={}){
  const url=String(from).replace(/\/?$/,'/')+who+'.glb?v='+revision
  const key=quality+'|'+url
  if(!files.has(key))files.set(key,{pending:read(url,quality==='low'),users:0})
  const entry=files.get(key)
  let file
  ++entry.users
  try{file=await entry.pending}catch(err){if(files.get(key)===entry)files.delete(key);throw err}
  const model=clone(file.scene),root=new T.Group()
  // File +Z becomes Egg -Z. Bone-local landmarks are unchanged.
  model.rotation.y=Math.PI;root.add(model);root.updateMatrixWorld(true)
  const bones={},rest={},faces=[],meshes=[],parts=[],materials=new Map(),skeletons=new Map()
  const scalp={value:0},folds=new T.Vector4(0,0,0,0),up=new T.Vector3(0,1,0)
  const marks=model.userData.marks||{},current={...looks[who==='nia'?'Nia':'Leo'],...look}
  let near=true,head=true,hasFar=false,disposed=false
  model.traverse(o=>{
    if(o.isBone){
      bones[o.name]=o
      rest[o.name]={p:o.position.clone(),q:o.quaternion.clone(),at:root.worldToLocal(o.getWorldPosition(new T.Vector3()))}
    }
    if(!o.isSkinnedMesh)return
    const far=o.name.startsWith('Far_')||o.parent.name.startsWith('Far_')
    hasFar||=far
    const src=o.material,role=roleOf(src),id=src.uuid+far
    if(!materials.has(id))materials.set(id,surface(src,far,folds,up,scalp))
    o.material=materials.get(id)
    // SkeletonUtils makes one copy per primitive. Share the palette of identical skins.
    const s=o.skeleton,shared=skeletons.get(s.bones[0])
    if(shared&&shared.boneInverses===s.boneInverses)o.skeleton=shared
    else skeletons.set(s.bones[0],s)
    o.castShadow=o.receiveShadow=true;o.frustumCulled=false
    meshes.push(o)
    parts.push({o,far,role,isHead:headParts.has(role)||o.name==='Head'||o.parent.name==='Head'})
    if(o.morphTargetDictionary&&Object.keys(o.morphTargetDictionary).length)faces.push(o)
  })
  const face=parts.find(p=>p.role==='head'&&!p.far)?.o
  if(face?.morphTargetDictionary){
    const w=name=>face.morphTargetInfluences[face.morphTargetDictionary[name]]||0
    const squint=s=>Math.max(w('eyeSquint'+s),w('cheekSquint'+s),w('eyeBlink'+s)*.4)
    const smile=s=>Math.max(w('mouthSmile'+s),w('noseSneer'+s))
    face.onBeforeRender=()=>folds.set(Math.max(w('browInnerUp'),w('browOuterUpLeft'),w('browOuterUpRight')),
      squint('Right'),squint('Left'),Math.max(smile('Left'),smile('Right')))
  }
  if(bones.head){
    const axis=up.clone().transformDirection(bones.head.matrixWorld.clone().invert())
    for(const {o,role,far} of parts)if(!far&&role==='eye'){
      o.onBeforeRender=(renderer,scene,camera)=>up.copy(axis).transformDirection(bones.head.matrixWorld).transformDirection(camera.matrixWorldInverse)
    }
  }
  function show(){
    const style=current.style,cut=['long','bob','bun','curly'].includes(style)?'hairlong':'hairshort'
    scalp.value=style==='bald'?-1:cut==='hairlong'?.13:0
    for(const {o,far,role,isHead} of parts){
      const scalp=role==='hairshort'||role==='hairlong'||role==='hair'
      o.visible=(!hasFar||far!==near)&&(head||!isHead)&&(!scalp||style!=='bald'&&(role==='hair'||role===cut))
    }
  }
  function setLook(next){
    Object.assign(current,next)
<<<<<<< here
    for(const m of materials.values())tint(m,current)
=======
    for(const m of materials.values())tint(m,current,who)
>>>>>>> team 2
    show()
  }
  // Correct only opposing muscle combinations. Keep the requested weights
  // intact so releasing a lid (or lips) restores the underlying articulation.
  const shapes=[...new Set(faces.flatMap(m=>Object.keys(m.morphTargetDictionary)))]
  const weights=Object.create(null),opposes={jawOpen:'mouthClose'},affected={mouthClose:['jawOpen']}
  for(const side of ['Left','Right']){
    const blink='eyeBlink'+side
    affected[blink]=['eyeWide','eyeSquint','eyeLookUp','eyeLookDown','eyeLookIn','eyeLookOut'].map(k=>k+side)
    for(const k of affected[blink])opposes[k]=blink
  }
  for(const k of shapes)weights[k]=0
  function apply(k){
    const w=weights[k]*(1-(weights[opposes[k]]||0))
    for(const m of faces){const i=m.morphTargetDictionary[k];if(Number.isInteger(i))m.morphTargetInfluences[i]=w}
  }
  function shape(name,value){
    if(!(name in weights))return
    weights[name]=Number.isFinite(value)?T.MathUtils.clamp(value,0,1):0
    apply(name)
    if(affected[name])for(const k of affected[name])apply(k)
  }
  setLook(look)
  return {who,root,model,bones,rest,marks,faces,meshes,look:current,shapes,shape,setLook,
    setDetail(level){if(near!==(level!=='far')){near=level!=='far';show()}},
    setHead(visible){if(head!==visible){head=visible;show()}},
    dispose(){
      if(disposed)return
      disposed=true;root.removeFromParent()
      for(const m of materials.values())m.dispose()
      for(const s of new Set(meshes.map(o=>o.skeleton)))s.dispose()
      if(!--entry.users){files.delete(key);file.dispose()}
    }}
}
