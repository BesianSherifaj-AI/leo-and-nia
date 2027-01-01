// Display only. The pose and expression live in motion.js, soft.js and face.js.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {clone} from './vendor/SkeletonUtils.js'
import {finishBodySkin} from './body-skin.js'
import {compactBody,prepackBody} from './body-atlas.js'
import {nextTask} from './picture-tasks.js'
import {skinBounce} from './skin-bounce.js'
import {armFold} from './arm-fold.js'
import {sportsHem} from './sports-hem.js'
import {bindRigPasses} from './rig-fibres.js'
import {bindFibres} from './fibres.js'
import {fitPortrait,thighRoll,sportsLayer,restingArms} from './studio-body.js'
import {createMuscles} from './muscles.js'
import {looks} from './cast.js'
import {cloth,contactFolds,skinFinish} from './cloth.js'
import {createWear} from './wardrobe.js'
import {joints,prepareRig,createRigWear,createRigSettle,createScopeStance,rigShape,faceSupport} from './integrated-rig.js'
import {bindScalp,hairSwatch} from './scalp-paint.js'

const files=new Map(), base=new URL('./models/',import.meta.url).href, revision=36
let tones
// Metres round the pelvis and round the head bone, for a person of this file's own height.
// Three measures a skinned mesh once in its first pose, so the balls are set by hand and follow the bones.
// Longest reach measured: 1.32 and 0.29.
const rigBounds={body:1.5,head:.5}
// Brows, eyes, lashes, stubble and fine hair are about a quarter of the triangles of a shadow redraw.
// false leaves them out of the shadows; it brightens the outer corner of a shaded eye a little, so it stays true until the host has seen the pictures.
const fineShadows=true
const fineStrands=/^(?:Leo|Nia)_(?:brow|eye|lash|stubble|hair_fine)/
const skins=new Set(['head','neck','arms','skin','nails','collarskin','legs','shoulders'])
const hair=new Set(['hairshort','hairlong','hair','lash','brow'])
const headParts=new Set([...hair,'head','eye','eyel','eyer','iris','pupil','teeth','tongue'])
const isFacial=role=>headParts.has(role)||role==='neck'
const channels=['map','roughnessMap','normalMap','metalnessMap','alphaMap']
const roleOf=m=>m.name.toLowerCase().replace(/\.\d+$/,'')

// The preview stores each integrated GLB in two raw parts. Keep the revision
// on both URLs. Only an absent first part selects a local, one-file export.
async function loadRig(loader,url){
  const part=n=>fetch(url.replace(/\.glb(?=\?|$)/,`.glb.${n}.bin`))
  let first
  try{first=await part(1)}catch(error){
    if(error.code==='ENOENT')return loader.loadAsync(url)
    throw error
  }
  if(first.status===404)return loader.loadAsync(url)
  if(!first.ok)throw Error(`Rig part 1 failed (${first.status}) for ${url}`)
  const second=await part(2)
  if(!second.ok)throw Error(`Rig part 2 failed (${second.status}) for ${url}`)
  const [a,b]=await Promise.all([first.arrayBuffer(),second.arrayBuffer()])
  // The GLB header declares the complete byte length at offset 8.
  if(a.byteLength<12||!b.byteLength||new DataView(a).getUint32(8,true)!==a.byteLength+b.byteLength)
    throw Error('Invalid split GLB length for '+url)
  const bytes=new Uint8Array(a.byteLength+b.byteLength)
  bytes.set(new Uint8Array(a))
  bytes.set(new Uint8Array(b),a.byteLength)
  return loader.parseAsync(bytes.buffer,T.LoaderUtils.extractUrlBase(url))
}

// One copy of each geometry and texture per quality, even for a crowded world.
async function read(url,low,only,prepare){
  // Preserve the original viseme and face indices for other glTF readers.
  // Import the optional sparse channels before Three builds the geometries.
  const loader=new GLTFLoader().register(parser=>({
    name:'EggDeformations',
    beforeRoot(){
      // Resolve just the old parts that are still in use. Loading a legacy
      // haircut must not expand all the high resolution facial targets.
      const g=parser.json
      if(only)for(const scene of g.scenes)scene.nodes=scene.nodes.filter(i=>{
        const mesh=g.meshes[g.nodes[i].mesh]
        return !mesh||only.includes(partOf(roleOf(g.materials[mesh.primitives[0].material])))
      })
      for(const mesh of g.meshes){
        const extra=mesh.extras?.eggDeformations
        if(!extra)continue
        const names=mesh.extras.targetNames??=[],targets=mesh.primitives[0].targets??=[]
        const weights=mesh.weights??=[]
        for(const [key,accessors] of Object.entries(extra)){
          names.push(key)
          targets.push(accessors)
          weights.push(0)
        }
        delete mesh.extras.eggDeformations
      }
    }
  }))
  const {scene}=await (prepare?loadRig(loader,url):loader.loadAsync(url))
  prepare?.(scene)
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

// Each pair is ordered right then left, matching the sign of rest-space X.
// Read the actual blend weights after opposition and blinking are resolved.
function updateFolds(face,folds){
  const w=name=>face.morphTargetInfluences[face.morphTargetDictionary[name]]||0
  for(let i=0;i<2;i++){
    const side=i?'Left':'Right'
    folds[i]=Math.max(w('browInnerUp'),w('browInnerUp'+side),w('browOuterUp'+side))
    folds[2+i]=Math.max(w('browKnit'+side),w('browDown'+side))
    folds[4+i]=Math.max(w('eyeSquint'+side),w('cheekSquint'+side),w('eyeSmile'+side),
      .24*w('eyeBlink'+side),.46*w('mouthSmile'+side),.85*w('mouthLaugh'+side))
    folds[6+i]=Math.max(w('noseWrinkle'+side),w('noseSneer'+side))
    folds[8+i]=Math.max(w('mouthSmile'+side),w('mouthLaugh'+side),.72*folds[6+i])
  }
}

function skinLight(shader,folds,scalp){
  // The original position keeps compression attached as skin stretches.
  shader.uniforms.scalpShade=scalp
  shader.uniforms.skinFolds={value:folds}
  shader.vertexShader='varying vec2 skinRest;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      skinRest = position.xy*1000.-vec2(0.,1600.);`)
  const chunk=T.ShaderChunk.lights_physical_pars_fragment.replace(
    'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
    `float nl = dot(geometryNormal, directLight.direction);
     float wrap = max(0.,(nl+.46)/1.46);
     vec3 scattered = mix(vec3(dotNL),vec3(wrap),vec3(.60,.27,.19));
     float through = max(0.,-dot(geometryViewDir,directLight.direction));
     float rim = 1.-smoothstep(.15,.91,dot(geometryNormal,geometryViewDir));
     float transmitted = thinSkin*(.27+.73*thinSkin)*(.24+.76*rim);
     scattered += vec3(.108,.042,.021)*transmitted*smoothstep(.12,.80,-nl)*smoothstep(.26,.92,through);
     reflectedLight.directDiffuse += directLight.color*scattered*BRDF_Lambert(material.diffuseColor);`)
  const normals=T.ShaderChunk.normal_fragment_maps.replace(
    'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
    `vec4 detail = texture2D(normalMap,vNormalMapUv);
     vec3 mapN = detail.xyz*2.-1.;
     #ifdef USE_ROUGHNESSMAP
       // Alpha encodes skin height, with the same flat value on older RGB maps.
       // Central differences keep fine creases stable during camera movement.
       vec2 dx=dFdx(vNormalMapUv),dy=dFdy(vNormalMapUv);
       if(detail.a<.999 && pressure>.001){
         float u=textureGradOffset(normalMap,vNormalMapUv,dx,dy,ivec2(1,0)).a
                -textureGradOffset(normalMap,vNormalMapUv,dx,dy,ivec2(-1,0)).a;
         float v=textureGradOffset(normalMap,vNormalMapUv,dx,dy,ivec2(0,1)).a
                -textureGradOffset(normalMap,vNormalMapUv,dx,dy,ivec2(0,-1)).a;
         mapN.xy-=vec2(u,v)*(.74*pressure);
         float crease=(1.-detail.a)*pressure;
         diffuseColor.rgb*=1.-.29*crease;
         roughnessFactor+=.043*crease;
       }
     #endif`)
  shader.fragmentShader='varying vec2 skinRest; uniform vec2 skinFolds[5]; uniform float scalpShade;\n'+shader.fragmentShader
    .replace('#include <lights_physical_pars_fragment>','float thinSkin = 0.;\nfloat film = 0.;\n'+chunk)
    .replace('#include <normal_fragment_maps>',normals)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      #ifdef USE_ROUGHNESSMAP
        film = texelRoughness.r;
        thinSkin = texelRoughness.b;
        float x=abs(skinRest.x),y=skinRest.y;
        vec2 strain = y>25. ? skinFolds[0] : y>6. ? skinFolds[1] :
          y< -30. ? skinFolds[4] : x>17. ? skinFolds[2] : skinFolds[3];
        float pressure = mix(strain.x,strain.y,smoothstep(-4.,4.,skinRest.x));
        float shadow = smoothstep(.13,.57,texelRoughness.a+max(scalpShade,0.));
        diffuseColor.rgb *= 1.-.43*shadow*step(0.,scalpShade);
      #endif`)
    .replace('#include <opaque_fragment>',`
      vec3 skinN = inverseTransformDirection(normal,viewMatrix);
      float lower = 1.-smoothstep(-.65,.38,skinN.y);
      // In low ambient light retain some of the room bounce under the brow,
      // while a dark room with no illumination still gives zero radiance.
      float shade = 1.-smoothstep(.16,1.76,dot(irradiance,vec3(.30,.56,.14)));
      outgoingLight += reflectedLight.indirectDiffuse*(shade*vec3(1.12,1.04,.96)-lower*vec3(.18,.22,.24));
      // Roll off small hot highlights from the direct lights.
      vec3 hotspot = reflectedLight.directSpecular;
      outgoingLight -= hotspot*(1.-1./(1.+hotspot*(5.6-3.4*film)));
      #ifdef USE_ROUGHNESSMAP
        vec3 wetRay = inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
        float skyBand = smoothstep(.04,.42,wetRay.y);
        float pane = max(0.,dot(wetRay,normalize(vec3(.37,.29,-1.))));
        float gloss = smoothstep(.42,.65,1.-roughnessFactor);
        float glimmer = pow(pane,7.)*(.005+.015*gloss);
        float grazing = 1.-max(0.,dot(geometryViewDir,normal));
        glimmer += skyBand*(.0025+.008*grazing*grazing);
        outgoingLight += irradiance*(film*(.006+.030*skyBand+.048*pow(pane,32.))+glimmer*(1.+shade));
      #endif
      #include <opaque_fragment>`)
}

function eyeLight(shader,up){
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
      vec2 radial = uv*vec2(2.,1.);
      float radius = length(radial);
      float depth = 1.-smoothstep(.059,.131,radius);
      // Flatten the tangent directions towards the iris plane. The pigment
      // moves under the convex cornea when the eye or the viewer turns.
      vec2 slope = vec2(dot(T,V),dot(B,V)) + 2.37*radial*max(dot(N,V),0.);
      vec2 refracted = uv-.018*depth*vec2(slope.x,2.*slope.y);
      vec3 pigment = texture2D(map,refracted+.5).rgb;
      float height = dot(N,lidUp);
      float irisLight = smoothstep(-.12,.30,-height);
      pigment *= 1.+.48*depth*irisLight;
      float lid = 1.-.77*smoothstep(-.077,.245,height);
      float corner = 1.-.62*smoothstep(.110,.285,radius);
      corner *= 1.-.29*smoothstep(.14,.33,-height);
      diffuseColor.rgb *= pigment*lid*corner;
    `)
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      // The tear film curves more steeply over the centre of the cornea.
      normal = normalize(N+depth*.94*(T*radial.x+B*radial.y));`)
    .replace('#include <opaque_fragment>',`
      vec3 ray = inverseTransformDirection(reflect(-V,normal),viewMatrix);
      float sky = smoothstep(.04,.51,ray.y);
      // Opposite openings in the room. Use the nearer one so neither
      // disappears merely because the resident faces the other wall.
      vec3 opening = normalize(vec3(.41,.25,-1.));
      float pane = min(distance(ray,opening),distance(ray,opening*vec3(-1.,1.,-1.)));
      float width = max(.008,fwidth(pane)*.56);
      float glint = 1.-smoothstep(.082-width,.082+width,pane);
      float spill = exp(-pow(pane*5.4,2.));
      float bounce = exp(-pow(distance(ray,normalize(vec3(-.64,.21,-1.)))*7.5,2.));
      // A broad reflected horizon remains visible when the upper lid
      // occludes the bright opening as the head tilts down.
      float horizon = smoothstep(-.32,.01,ray.y)*(1.-smoothstep(.06,.45,ray.y));
      vec3 spark = reflectedLight.directSpecular;
      float film = corner*(.36+.64*lid);
      outgoingLight -= spark*(1.-film/(1.+spark*2.3));
      float shade = 1.-smoothstep(.16,1.76,dot(irradiance,vec3(.30,.56,.14)));
      outgoingLight += reflectedLight.indirectDiffuse*(.58*shade);
      outgoingLight += irradiance*(1.+.80*shade)*(lid*(.001+.012*sky)+film*(.014*horizon+
        .53*glint*min(1.,.082/width)+.053*spill+.069*bounce));
      #include <opaque_fragment>`)
}

function hairLight(shader,complexion){
  shader.uniforms.complexion={value:complexion}
  // Follow the combed guides through the same bone transforms as the hair.
  shader.vertexShader='attribute vec3 _strand; varying vec3 vStrand;\n'+shader.vertexShader
    .replace('#include <skinnormal_vertex>',`#include <skinnormal_vertex>
      #ifdef USE_SKINNING
        vStrand = normalMatrix*(skinMatrix*vec4(_strand,0.)).xyz;
      #else
        vStrand = normalMatrix*_strand;
      #endif`)
  const chunk=T.ShaderChunk.lights_physical_pars_fragment.replace(
    'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
    `vec3 H = normalize(directLight.direction+geometryViewDir);
     float longitudinal = dot(H,strand);
     float sheen = pow(max(0.,1.-longitudinal*longitudinal),14.);
     float shifted = abs(longitudinal)-.14*max(0.,dot(H,geometryNormal));
     sheen += .67*pow(max(0.,1.-shifted*shifted),44.);
     vec3 tint = mix(vec3(.065),sqrt(material.diffuseColor),.66);
     float grazing = 1.-smoothstep(.0,.34,abs(dot(geometryNormal,geometryViewDir)));
     float back = max(0.,-dot(directLight.direction,geometryViewDir));
     float rim = grazing*back*smoothstep(-.32,.6,dot(geometryNormal,directLight.direction));
     reflectedLight.directSpecular += directLight.color*tint*coverage*(.13*dotNL*sheen+.86*rim);`)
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
      coverage *= .36+1.07*smoothstep(.15,.65,sampledDiffuseColor.g);
      float distanceFade = smoothstep(.6,3.,length(vViewPosition));
      diffuseColor.a *= mix(1.+1.9*distanceFade,.42+.34*distanceFade,edge);
      float rim = pow(smoothstep(.748,.992,vMapUv.y),1.65)*edge;
      diffuseColor.rgb = mix(diffuseColor.rgb,complexion,.59*rim);`)
}

function surface(src,far,folds,up,scalp){
  const role=roleOf(src),skin=skins.has(role),strands=hair.has(role),eye=/^eye[lr]?$/.test(role)
  // The distant shoulders still meet the same lit neck at its cut.
  const physical=!far||role==='shoulders'
  const m=physical?new T.MeshPhysicalMaterial():new T.MeshStandardMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,src)
  // StandardMaterial.copy resets defines, including the physical specular path.
  if(physical)m.defines.PHYSICAL=''
  m.metalness=0;m.metalnessMap=null
  if(far)m.normalMap=m.roughnessMap=null
  if(skin){
    m.roughness=m.roughnessMap?1:role==='nails'?.33:.55
    if(!far){
      m.specularIntensity=role==='head'?.82:.67
      m.onBeforeCompile=s=>skinLight(s,folds,scalp)
      m.customProgramCacheKey=()=>'skin11'
    }
  }else if(strands){
    const small=role==='lash'||role==='brow'
    m.side=T.DoubleSide;m.alphaTest=small?.025:far?.085:.16
    m.alphaToCoverage=false;m.roughness=.59
    m.transparent=small;m.depthWrite=!small;m.forceSinglePass=true
    if(m.map)m.map.anisotropy=4
    if(!far)m.specularIntensity=small?.035:.12
    if(!small&&m.map&&!far){
      const tone=m.userData.complexion=new T.Color()
      m.defaultAttributeValues={_strand:[0,0,0]}
      m.onBeforeCompile=s=>hairLight(s,tone)
      m.customProgramCacheKey=()=>'hair8'
    }
  }else if(eye){
    m.roughness=.16
    if(!far){
      m.specularIntensity=.77
      if(m.map){
        m.onBeforeCompile=s=>eyeLight(s,up)
        m.customProgramCacheKey=()=>'eye6'
      }
    }
  }else if(role==='teeth'||role==='tongue'){
    m.roughness=role==='teeth'?.31:.39
    if(role==='tongue'&&!m.map)m.color.set(0x702e31)
    if(!far)m.specularIntensity=.44
  }else if(['shirt','pants','shoes'].includes(role)){
    m.side=T.DoubleSide;m.roughness={shirt:.91,pants:.89,shoes:.65}[role]
    if(m.map&&role!=='shoes'){
      cloth(m,role==='shirt',far)
    }
  }
  return m
}

const outfits={
  sporty:{leo:'#3053a1',nia:'#207e79',pants:'#41536b',shoes:'#f6faff',roughness:.90},
  evening:{leo:'#164333',nia:'#8c2344',pants:'#3e4154',shoes:'#50423c',roughness:.92}
}
function tint(m,look,who){
  const role=roleOf(m)
  if(skins.has(role)){
    m.color.set(look.skin)
    if(who==='nia'&&look.skin===looks.Nia.skin&&role!=='arms')m.color.multiply(new T.Color(1.13,1.25,1.32))
    if(m.map)m.color.multiplyScalar(1/.655)
    if(role==='nails')m.color.lerp(new T.Color(0xffe4dc).multiplyScalar(m.map?1/.655:1),.20)
  }else if(hair.has(role)){
    m.userData.complexion?.set(look.skin)
    const native=look.hair===looks[who==='nia'?'Nia':'Leo'].hair
    const brown=role==='brow'?'#35231d':who==='nia'?'#2e201d':'#37251f'
    m.color.set(role==='lash'?'#261d1d':native?brown:look.hair)
    if(m.map)m.color.multiplyScalar(1/.434)
  }else if(role==='shirt'||role==='pants'){
    const preset=outfits[look.outfit],defaults=looks[who==='nia'?'Nia':'Leo']
    const chosen=preset&&look[role]===defaults[role]?preset[role==='shirt'?who:role]:look[role]
    const original=look[role]===defaults[role]
    const jersey=who==='leo'?'#275348':'#a12e38'
    m.color.set(role==='shirt'&&original&&!preset?jersey:chosen)
    if(!preset&&role==='pants'&&look.pants===defaults.pants)m.color.multiplyScalar(who==='nia'?.91:.53)
    if(m.userData.shorts)m.userData.shorts.value.set(preset?.pants||look.pants||'#374153')
    if(m.userData.tailored)m.userData.tailored.value=Number(!!preset)
    if(m.userData.sport)m.userData.sport.value=Number(look.outfit==='sporty')
    m.roughness=role==='shirt'?(preset?.roughness??.91):.89
    if(m.map)m.color.multiplyScalar(1.14)
  }else if(role==='shoes'&&m.map){
    m.color.set(outfits[look.outfit]?.shoes??0xffffff)
  }
}

// The intermediate joints inherit the parent frame in the bind pose.
// Drive them in local space, before matrix propagation. No world-matrix
// reads during animation, no changes to the IK joints or contact points.
export function createCorrectives(bones,rest,parts,studio=false){
  const targets={}
  for(const {o,far} of parts)if((studio||!far)&&o.morphTargetDictionary){
    for(const [name,index] of Object.entries(o.morphTargetDictionary)){
      if(name.startsWith('body_'))(targets[name.slice(5)]??=[]).push([o.morphTargetInfluences,index])
    }
  }
  if(!bones.hinge_elbow_l)return ()=>{}
  const smooth=(value,lo,hi)=>{
    const t=Math.max(0,Math.min(1,(value-lo)/(hi-lo)))
    return t*t*(3-2*t)
  }
  const write=(refs,value)=>{
    if(refs)for(let i=0;i<refs.length;i++)refs[i][0][refs[i][1]]=value
  }
  const temp=new T.Vector3(),q=new T.Quaternion(),swing=new T.Quaternion()
  function hinge(name,joint,end){
    const helper=bones[name],child=bones[joint],axis=rest[end].p.clone().normalize()
    const neutral=axis.clone().applyQuaternion(rest[joint].q)
    return ()=>{
      temp.copy(axis).applyQuaternion(child.quaternion)
      swing.setFromUnitVectors(neutral,temp)
      helper.quaternion.identity().slerp(swing,.5).multiply(rest[name].q)
      return neutral.angleTo(temp)
    }
  }
  function side(k){
    const elbow=hinge('hinge_elbow'+k,'lowerarm'+k,'hand'+k)
    const knee=hinge('hinge_knee'+k,'calf'+k,'foot'+k)
    const hip=hinge('hinge_hip'+k,'thigh'+k,'calf'+k)
    const arm=bones['upperarm'+k],fore=bones['lowerarm'+k],clav=bones['clavicle'+k]
    const roll=bones['lowerarm_twist'+k],hand=bones['hand'+k]
    const socket=bones['hinge_shoulder'+k],carpus=bones['hinge_wrist'+k]
    const proximal=bones['upperarm_twist'+k]
    const start=rest[arm.name].q.clone().invert(),end=rest[hand.name].q.clone().invert()
    const along=rest[fore.name].p.clone().normalize(),distal=rest[hand.name].p.clone().normalize()
    const palm=rest['middle_01'+k].p.clone().normalize()
    const socketAxis=along.clone().applyQuaternion(rest[arm.name].q)
    const neutral=palm.clone().applyQuaternion(rest[hand.name].q)
    const bind=clav.parent.getWorldQuaternion(new T.Quaternion())
    const origin=rest[arm.name].p.clone().applyQuaternion(rest[clav.name].q).add(rest[clav.name].p)
    const relaxed=along.angleTo(temp.copy(distal).applyQuaternion(rest[fore.name].q))
    const names=['knee','sit','curl','extend','elbow','roll','wrist','lift','reach','cuff_short','cuff_long','fold','cross','step','raised','grip']
    const dst=names.map(name=>targets[name+k])
    const folded=name=>{
      const rightAngle=targets[name+'90'+k],deep=targets[name+(studio&&name==='elbow'?'140':'130')+k]
      return angle=>{
        const full=smooth(angle,Math.PI/2,(studio&&name==='elbow'?140:130)*Math.PI/180)
        write(rightAngle,smooth(angle,.49,Math.PI/2)*(1-full))
        write(deep,full)
      }
    }
    const kneeFold=folded('knee'),armFold=folded('elbow'),seatFold=folded('hip'),raise=folded('shoulder')
    const fingers=['index_01','index_02','middle_02','pinky_01'].map(name=>bones[name+k]).filter(Boolean)
    return outfit=>{
      // Include the twist share on the sleeve and the wrist side of
      // each blend. Axial roll does not belong in the elbow's hinge.
      if(socket){
        q.copy(arm.quaternion).multiply(proximal.quaternion).multiply(start)
        if(studio){
          // Let the humeral head swing around its socket without copying
          // axial roll into the scapula. Avoid a sign flip near a half turn.
          temp.copy(along).applyQuaternion(arm.quaternion)
          swing.setFromUnitVectors(socketAxis,temp)
          socket.quaternion.identity().slerp(swing,.47)
        }else socket.quaternion.identity().slerp(q,.5*smooth(Math.abs(q.w),.025,.34))
      }
      if(carpus){
        q.copy(hand.quaternion).multiply(end)
        // A half rotation has two equally short solutions at 180 degrees.
        // Follow the palm at that crossing, then ease back to the midpoint.
        if(studio){
          // At a reach the pole can change branch while the palm stays still.
          // Distribute any residual axial turn over the radius and the carpus.
          const angle=2*Math.atan2(q.x*distal.x+q.y*distal.y+q.z*distal.z,q.w)
          const turn=Math.atan2(Math.sin(angle),Math.cos(angle))
          const difference=roll.quaternion.angleTo(q)
          if(difference>1.28)roll.quaternion.setFromAxisAngle(distal,.54*turn)
          carpus.quaternion.copy(roll.quaternion).slerp(q,.55)
        }else{
          const agreement=Math.abs(roll.quaternion.dot(q))
          carpus.quaternion.copy(roll.quaternion).slerp(q,1-.5*smooth(agreement,.025,.48))
        }
      }
      elbow()
      const drop=temp.copy(arm.position).applyQuaternion(clav.quaternion).add(clav.position).sub(origin).applyQuaternion(bind)
      const depression=smooth(-drop.y,.010,.039)
      write(targets['depress'+k],depression)
      const kneeAngle=knee()
      kneeFold(kneeAngle)
      write(targets['press'+k],smooth(kneeAngle,1.81,2.24))
      write(dst[0],smooth(kneeAngle,.17,1.84))
      const hipAngle=hip()
      seatFold(hipAngle)
      write(targets['drape'+k],smooth(kneeAngle,1.25,2.03)*smooth(hipAngle,.94,1.59))
      write(dst[1],smooth(hipAngle,.42,1.28))
      write(dst[11],smooth(hipAngle,1.45,2.05))
      const bend=along.angleTo(temp.copy(distal).applyQuaternion(fore.quaternion))
      // A folded thigh can press against the long sleeve before a fully
      // flexed elbow does. The cuff slides with its matching skin boundary.
      const gather=Math.max(smooth(bend,1.02,1.82),.45*smooth(hipAngle,1.48,2.02))
      write(dst[9],outfit==='sporty'?gather:0)
      write(dst[10],outfit==='evening'?gather:0)
      write(dst[2],smooth(bend,relaxed,2.03))
      write(dst[3],smooth(bend,relaxed,.06))
      armFold(bend)
      write(dst[4],smooth(bend,relaxed,2.27))
      const twist=roll.quaternion.angleTo(rest[roll.name].q)
      write(dst[5],Math.min(1,twist*twist*.41))
      write(dst[6],smooth(neutral.angleTo(temp.copy(palm).applyQuaternion(hand.quaternion)),.12,1.04))
      temp.copy(along).applyQuaternion(arm.quaternion).applyQuaternion(clav.quaternion).applyQuaternion(bind)
      raise(Math.acos(T.MathUtils.clamp(-temp.y,-1,1)))
      write(targets['deltoid'+k],smooth(bend,.48,1.43)*(1-smooth(bend,1.82,2.39))*(1-smooth(temp.y,-.96,-.66)))
      write(dst[7],smooth(temp.y,-.58,.76))
      write(targets['liftElbow'+k],smooth(temp.y,.24,.84))
      const forward=smooth(-temp.z,.09,.95)
      write(targets['abduct'+k],smooth(k==='_l'?-temp.x:temp.x,.54,.965)*smooth(temp.y,-.57,-.20)*(1-smooth(Math.abs(temp.z),.29,.61)))
      write(targets['backswing'+k],smooth(temp.z,.36,.70))
      write(targets['scapula'+k],smooth(temp.y,.14,.95))
      write(targets['scapularBack'+k],smooth(temp.z,.22,.69))
      write(targets['recline'+k],depression*smooth(Math.abs(temp.x),.43,.8)*(1-forward))
      write(dst[8],forward)
      write(targets['inward'+k],forward*smooth(k==='_l'?temp.x:-temp.x,-.13,.45))
      write(dst[12],forward*smooth(k==='_l'?temp.x:-temp.x,-.13,.45))
      if(dst[15]){
        let tension=0
        for(const digit of fingers){
          const dot=digit.quaternion.dot(rest[digit.name].q)
          tension+=1-dot*dot
        }
        write(dst[15],smooth(tension,.012,.31))
      }
      write(dst[14],smooth(hipAngle,.52,1.39)*(1-smooth(hipAngle,1.72,2.17)))
      write(dst[13],smooth(hipAngle,.055,.46)*(1-smooth(hipAngle,.62,1.28)))
    }
  }
  const left=side('_l'),right=side('_r')
  const vertical=new T.Vector3(0,1,0).applyQuaternion(bones.spine_03.getWorldQuaternion(new T.Quaternion()).invert())
  const neckRest=rest.neck_01.q.clone().invert()
  const base=rest.spine_01.q.clone().multiply(rest.spine_02.q).multiply(rest.spine_03.q)
  return function update(outfit){
    left(outfit)
    right(outfit)
    write(targets.relief,1)
    q.copy(bones.neck_01.quaternion).multiply(neckRest)
    const turn=(q.x*vertical.x+q.y*vertical.y+q.z*vertical.z)*Math.sign(q.w)
    write(targets.neck_l,smooth(-turn,.025,.197))
    write(targets.neck_r,smooth(turn,.025,.197))
    q.copy(bones.spine_01.quaternion).multiply(bones.spine_02.quaternion).multiply(bones.spine_03.quaternion)
    write(targets.waist,smooth(q.angleTo(base),.09,.91))
  }
}

// The hands can rest on the lap or move away to work while seated.
// Measure the wrist over its own thigh, independent of world axes.
function lapPressure(bones,parts){
  const side=['_l','_r'].map(k=>{
    const wrist=bones['hand'+k],hip=bones['thigh'+k],knee=bones['calf'+k]
    const outputs=[]
    for(const {o} of parts){
      const i=o.morphTargetDictionary?.['body_lap'+k]
      if(i!=null)outputs.push([o.morphTargetInfluences,i])
    }
    const a=new T.Vector3(),b=new T.Vector3(),q=new T.Vector3()
    return seat=>{
      let load=0
      if(seat>.01){
        a.setFromMatrixPosition(hip.matrixWorld)
        b.setFromMatrixPosition(knee.matrixWorld).sub(a)
        q.setFromMatrixPosition(wrist.matrixWorld).sub(a)
        const t=T.MathUtils.clamp(q.dot(b)/b.lengthSq(),0,1)
        const distance=q.addScaledVector(b,-t).length()/b.length()
        load=seat*(1-T.MathUtils.smoothstep(distance,.32,.45))*T.MathUtils.smoothstep(t,.06,.28)*
          (1-T.MathUtils.smoothstep(t,.62,.84))
      }
      for(const [w,i] of outputs)w[i]=load
    }
  })
  let pressed=false
  return seat=>{
    if(!pressed&&seat<=.01)return
    pressed=seat>.01
    side[0](seat);side[1](seat)
  }
}

// A tucked elbow can sink into the rib cage when the torso turns or shifts
// weight. Swivel the sleeve and arm skin about the shoulder-to-wrist line.
// The two segment lengths, palm, hand orientation and all control bones stay
// fixed. Work on this instance's palette so CPU and GPU skinning agree.
function ribClearance(bones,skeletons,who,parts){
  const spine=bones.spine_02,bind=spine.matrixWorld.clone().setPosition(0,0,0).invert()
  const chest=new T.Matrix4(),toChest=new T.Matrix4(),turn=new T.Matrix4(),work=new T.Matrix4()
  const a=new T.Vector3(),b=a.clone(),axis=a.clone(),out=a.clone(),normal=a.clone(),pivot=a.clone()
  const radius=who==='nia'?.209:.235
  const shirt=parts.find(p=>!p.far&&p.role==='shirt')?.o
  const raglan=shirt?.morphTargetDictionary?.outfit_sporty
  const hand=a.clone(),leg=a.clone(),hip=a.clone(),probe=a.clone()
  const smooth=T.MathUtils.smoothstep
  function pressure(name){
    const refs=[]
    for(const {o,far} of parts){
      const index=o.morphTargetDictionary?.['body_'+name]
      if(!far&&index!=null)refs.push([o.morphTargetInfluences,index])
    }
    return value=>{
      for(let i=0;i<refs.length;i++)refs[i][0][refs[i][1]]=value
    }
  }
  const records=[...skeletons.values()].map(s=>{
    const original=s.boneInverses
    s.boneInverses=original.slice()
    return {s,original}
  })
  function palette(key,names){
    const slots=[]
    for(const {s,original} of records){
      for(const name of names){
        const bone=bones[name+key],i=s.bones.indexOf(bone)
        if(i>=0)slots.push({bone,source:original[i],dest:s.boneInverses[i]=original[i].clone()})
      }
    }
    let active=false
    function apply(select){
      // B * inverse' = turn * B * inverse, with B the current joint matrix.
      for(const slot of slots){
        const {bone,source,dest}=slot
        work.multiplyMatrices(select(slot),bone.matrixWorld)
        dest.copy(bone.matrixWorld).invert().multiply(work).multiply(source)
      }
      active=true
    }
    const uniform=()=>turn
    const segment=({bone})=>bone.name.startsWith('hinge_')?kneeShift:
      bone.name.includes('thigh')?upperSwing:lowerSwing
    return {
      reset(){
        if(active)for(const slot of slots)slot.dest.copy(slot.source)
        active=false
      },
      bend(){apply(segment)},
      swivel(origin,angle){
        normal.transformDirection(chest)
        turn.makeRotationAxis(normal,angle)
        a.setFromMatrixPosition(origin.matrixWorld)
        turn.setPosition(pivot.copy(a).applyMatrix4(turn).negate().add(a))
        apply(uniform)
      }
    }
  }
  function arm(key,sign){
    const shoulder=bones['upperarm'+key],elbow=bones['lowerarm'+key],wrist=bones['hand'+key]
    const straight=wrist.quaternion.clone()
    const thigh=bones['thigh'+key],knee=bones['calf'+key]
    const skin=palette(key,['upperarm','upperarm_twist','soft_upperarm','hinge_elbow','lowerarm','lowerarm_twist'])
    const ribs=pressure('ribs'+key),front=pressure('dimple'+key),flank=pressure('flank'+key)
    return ()=>{
      skin.reset()
      b.setFromMatrixPosition(elbow.matrixWorld).applyMatrix4(toChest)
      hand.setFromMatrixPosition(wrist.matrixWorld).applyMatrix4(toChest)
      const side=sign*b.x
      const gap=Math.hypot(hand.x,hand.z*.93)
      flank((1-smooth(gap,.188,.233))*smooth(sign*hand.x,.060,.132)*
        smooth(-hand.y,.037,.147)*(1-smooth(-hand.y,.348,.478)))
      const near=(1-smooth(Math.abs(b.z),.089,.19))*
        (1-smooth(Math.abs(b.y),.125,.296))*smooth(side,0,.074)
      // When a hand crosses in front of the sternum the short path to
      // the other shoulder passes through the chest. Guide the elbow
      // forward instead of sideways, tapering off outside the rib cage.
      const cross=(1-smooth(sign*hand.x,-.066,.068))*(1-smooth(hand.z,-.155,-.038))*
        (1-smooth(Math.abs(b.y),.18,.345))*(1-smooth(side,.088,.193))
      // A bent arm broadens above the elbow as the forearm lifts.
      const flex=.010*smooth(hand.y-b.y,.012,.096)
      const depth=radius-side+flex+(who==='nia'?.016:.015)
      // A hanging forearm has room below the sleeve. Save the deep rib
      // fold for a raised hand, where the elbow bunches the side panel.
      // The closer sport armhole needs the full allowance at the axilla.
      const hang=smooth(b.y-hand.y,.19,.256)*(1-(shirt?.morphTargetInfluences?.[raglan]||0))
        *smooth(Math.abs(wrist.quaternion.dot(straight)),.80,.95)
      ribs(near*(1-cross)*smooth(depth,-.002,.027)*(1-(who==='leo'?.44:.23)*hang))
      front(cross*(1-smooth(-b.z,.17,.26)))
      let overlap=Math.max(0,radius-side)*near
      if(hand.y<.07&&side>.068){
        // Sample the line of the forearm against the raised thigh. The
        // endpoint at the wrist has no leverage, so limit the swivel.
        hip.setFromMatrixPosition(thigh.matrixWorld).applyMatrix4(toChest)
        leg.setFromMatrixPosition(knee.matrixWorld).applyMatrix4(toChest).sub(hip)
        const length=leg.lengthSq()
        if(length>1e-6)for(let i=0;i<4;i++){
          const t=i*.235
          probe.copy(b).lerp(hand,t).sub(hip)
          const along=T.MathUtils.clamp(probe.dot(leg)/length,0,1)
          probe.addScaledVector(leg,-along)
          const move=(.128-probe.length())/(1-t)
          overlap=Math.max(overlap,move*smooth(sign*probe.x,-.012,.034)*
            (1-smooth(hand.y,.012,.07))*smooth(side,.068,.105))
        }
      }
      overlap=overlap*(1-cross)+Math.max(0,b.z+.308)*cross
      if(overlap<.0001)return
      a.setFromMatrixPosition(shoulder.matrixWorld).applyMatrix4(toChest)
      axis.copy(hand).sub(a).normalize()
      b.sub(a).projectOnPlane(axis)
      out.set(sign*(1-cross),0,-cross).normalize().projectOnPlane(axis)
      const span=b.length()*out.length()
      if(span<.003)return
      const c=T.MathUtils.clamp(b.normalize().dot(out.normalize()),-1,1)
      const arc=Math.acos(c)-Math.acos(Math.min(1,c+overlap/span))
      normal.crossVectors(b,out)
      if(normal.lengthSq()<1e-9)return
      skin.swivel(shoulder,Math.min(1.15+.70*cross,arc))
    }
  }
  // A raised, outward knee can trap the thumb under the thigh. Let the
  // trouser leg turn a few degrees inward about the hip-to-ankle axis.
  // Neither foot, the hip nor any contact point moves with this turn.
  // In a recline both knee poles can pass through the opposite leg.
  // Swing the two segments separately to avoid twisting the ankle cuff.
  const upperSwing=new T.Matrix4(),lowerSwing=new T.Matrix4(),kneeShift=new T.Matrix4()
  const rot=new T.Quaternion(),target=b.clone(),lateral=b.clone(),other=b.clone()
  function swing(matrix,joint){
    rot.setFromUnitVectors(probe.subVectors(b,joint).normalize(),out.subVectors(target,joint).normalize())
    matrix.makeRotationFromQuaternion(rot)
    matrix.setPosition(pivot.copy(joint).applyMatrix4(matrix).negate().add(joint))
  }
  function trouser(key,sign){
    const thigh=bones['thigh'+key],knee=bones['calf'+key],ankle=bones['foot'+key]
    const skin=palette(key,['thigh','calf','soft_thigh','soft_calf','hinge_knee'])
    const opposite=key==='_l'?'_r':'_l'
    function uncross(){
      a.setFromMatrixPosition(thigh.matrixWorld)
      hand.setFromMatrixPosition(ankle.matrixWorld)
      axis.subVectors(hand,a).normalize()
      if(Math.abs(axis.y)>.42)return false
      other.setFromMatrixPosition(bones['thigh'+opposite].matrixWorld)
      lateral.subVectors(a,other)
      const width=lateral.length()
      if(width<1e-6)return false
      const extended=smooth(hand.distanceTo(a)/width,3.15,3.47)
      if(!extended)return false
      lateral.multiplyScalar(1/width)
      other.setFromMatrixPosition(bones['foot'+opposite].matrixWorld)
      const apart=smooth(probe.subVectors(hand,other).dot(lateral)/width,.81,.96)
      if(!apart)return false
      b.setFromMatrixPosition(knee.matrixWorld)
      other.setFromMatrixPosition(bones['calf'+opposite].matrixWorld)
      const separation=probe.subVectors(b,other).dot(lateral)/width
      const mix=extended*apart*(1-smooth(separation,.53,.86))*(1-smooth(Math.abs(axis.y),.18,.42))
      if(mix===0)return false
      // The circle about the hip-to-ankle line keeps both lengths fixed.
      leg.subVectors(b,a).projectOnPlane(axis)
      const radius=leg.length()
      if(radius<1e-5)return false
      target.set(0,1,0).addScaledVector(lateral,-.14).projectOnPlane(axis).setLength(radius)
      target.lerp(leg,1-mix).setLength(radius).sub(leg)
      kneeShift.makeTranslation(target)
      target.add(b)
      swing(upperSwing,a)
      swing(lowerSwing,hand)
      skin.bend()
      return true
    }
    const sites=['hand','thumb_03','middle_01','index_03','middle_03','pinky_03','lowerarm'].map(n=>bones[n+key])
    const upper=bones['upperarm'+key],shoulder=a.clone(),brush=pressure('brush'+key)
    function clearance(from,radius){
      leg.subVectors(b,from)
      const len=leg.lengthSq()
      if(len<1e-6)return 0
      let press=0
      for(let i=0;i<sites.length;i++){
        probe.setFromMatrixPosition(sites[i].matrixWorld)
        // A folded leg can reach past the elbow when sitting on the ground.
        if(i===6)probe.lerp(shoulder.setFromMatrixPosition(upper.matrixWorld),.23)
        probe.applyMatrix4(toChest).sub(from)
        const t=T.MathUtils.clamp(probe.dot(leg)/len,.36,1)
        probe.addScaledVector(leg,-t)
        const pad=i===6?.061:i===0?.034:i===2?.027:.012
        const move=(radius+pad-probe.length())/t
        press=Math.max(press,move*smooth(sign*probe.x,0,.038))
      }
      return press
    }
    return ()=>{
      skin.reset()
      brush(0)
      if(uncross())return
      b.setFromMatrixPosition(knee.matrixWorld).applyMatrix4(toChest)
      const spread=smooth(sign*b.x,.105,.156)
      a.setFromMatrixPosition(thigh.matrixWorld).applyMatrix4(toChest)
      const hanging=smooth(a.y-b.y,.305,.398)
      if(hanging)brush(hanging*smooth(clearance(a,.108),.001,.037))
      if(!spread)return
      hand.setFromMatrixPosition(ankle.matrixWorld).applyMatrix4(toChest)
      axis.subVectors(hand,a).normalize()
      out.set(-sign,0,0).projectOnPlane(axis)
      const depth=Math.max(clearance(a,who==='leo'?.086:.079),clearance(hand,who==='leo'?.082:.068))
      if(!depth)return
      b.sub(a).projectOnPlane(axis)
      normal.crossVectors(b,out)
      if(normal.lengthSq()<1e-8)return
      const leverage=normal.length()
      const angle=Math.min(.18,Math.min(.054,depth)*spread/leverage)
      skin.swivel(thigh,angle)
    }
  }
  const l=arm('_l',-1),r=arm('_r',1)
  const left=trouser('_l',-1),right=trouser('_r',1)
  return ()=>{
    chest.multiplyMatrices(spine.matrixWorld,bind)
    toChest.copy(chest).invert()
    l();r();left();right()
  }
}

const isHair=role=>['hairshort','hairlong','hair'].includes(role)
const partOf=role=>isHair(role)?'hair':isFacial(role)?'head':'body'
const optional=(value,load,key)=>value!==undefined?value:load().then(m=>m[key]).catch(()=>null)

async function acquire(url,quality,release,only='',prepare){
  const key=quality+'|'+url+'|'+only
  if(!files.has(key))files.set(key,{pending:read(url,quality==='low',only,prepare),users:0})
  const entry=files.get(key)
  ++entry.users
  try{
    const file=await entry.pending
    release.push(()=>{if(!--entry.users){files.delete(key);file.dispose()}})
    return file
  }catch(err){
    if(files.get(key)===entry)files.delete(key)
    throw err
  }
}

async function createPart(factory,args,label){
  if(factory)try{
    const part=await factory(args)
    if(Array.isArray(part?.meshes))return part
    part?.dispose?.()
  }catch(e){console.warn('Using the original '+label,e)}
  return null
}

// Three specializes its shader by morph count. Both residents can use
// the same program if the smaller palette has zero-weight trailing slots.
function alignPrograms(o){
  const g=o.geometry,weights=o.morphTargetInfluences
  if(!weights||o.name.startsWith('Far_'))return
  const count={Near_Neck:28,Near_Shirt:28}[o.name]
  if(!count||weights.length>=count||o.geometry.hasAttribute('_musclea'))return
  for(const layers of Object.values(g.morphAttributes)){
    while(layers.length<count)layers.push(layers[0])
  }
  while(weights.length<count)weights.push(0)
}

// Both portraits and the archived throat share the same inverse bind matrices.
// Fit the live rest skeleton once, before recording the IK lengths. The hands
// and soles keep their original local landmarks and their world targets.
export function fitStature(model,fit){
  if(!fit?.thigh)return
  function raise(name,metres){
    const bone=model.getObjectByName(name)
    const inv=bone.parent.getWorldQuaternion(new T.Quaternion()).invert()
    bone.position.add(new T.Vector3(0,metres,0).applyQuaternion(inv))
  }
  raise('pelvis',fit.thigh+fit.shin)
  for(const id of ['01','02','03'])raise('spine_'+id,fit.vertebra)
  for(const side of ['_l','_r']){
    raise('calf'+side,-fit.thigh)
    raise('foot'+side,-fit.shin)
    for(const [part,add] of [['lowerarm',fit.upperArm],['hand',fit.forearm]]){
      const p=model.getObjectByName(part+side).position
      p.setLength(p.length()+add)
    }
    // These half-angle helpers are siblings of the joints they support.
    // A displaced pivot makes a sharp notch on the inside of a bent limb.
    for(const [helper,joint] of [['elbow','lowerarm'],['wrist','hand'],['knee','calf']]){
      const pivot=model.getObjectByName('hinge_'+helper+side)
      pivot.position.copy(model.getObjectByName(joint+side).position)
    }
  }
}

// Studio uses the fitted control coordinates, without decoding the source meshes.
async function controlFile(who){
  const {default:profiles}=await import('./studio-controls.mjs')
  const {controls,marks,rig,headScale,headDrop}=profiles[who]
  const scene=new T.Group(),bones={}
  scene.userData={marks,integratedRig:rig,fit:{headScale,headDrop}}
  for(const [key,parent] of Object.entries(joints)){
    const [p,q,scale]=controls[key],b=bones[key]=new T.Bone()
    b.name=key
    b.position.fromArray(p)
    b.quaternion.fromArray(q)
    b.scale.fromArray(scale)
    const owner=parent?bones[parent]:scene
    owner.add(b)
  }
  return {scene}
}

export async function loadHuman(who,look={},options={}){
  const {quality='high',from=base,integrated=false}=options,release=[]
  const castFineShadows=options.fineShadows??fineShadows
  const url=String(from).replace(/\/?$/,'/')+who+'.glb?v='+revision
  const bodyURL=String(from).replace(/\/?$/,'/')+'body-'+who+'.glb?v='+revision
  const rigURL=String(from).replace(/\/?$/,'/')+'rig/'+who+'.glb?v='+revision
  const custom=from!==base
  const [file,createHead,createHair,skinMaterial,swatches]=options.controlsOnly?[await controlFile(who)]:await Promise.all([
    // An approved figure either loads and passes its checks or the load fails. No other body replaces it.
    integrated?acquire(rigURL,quality,release,'',scene=>prepareRig(scene,who)):custom?acquire(url,quality,release):
      acquire(bodyURL,quality,release).catch(()=>acquire(url,quality,release)),
    optional(options.createHead,()=>import('./head.js'),'createHead'),
    optional(options.createHair,()=>import('./hair.js'),'createHair'),
    optional(options.skinMaterial,()=>import('./skin.js'),'skinMaterial'),
    options.skinMaterial!==undefined?{}:tones??=fetch(base+'tone.json').then(r=>r.json()).catch(()=>({}))
  ])
  const model=options.controlsOnly?file.scene:clone(file.scene),root=new T.Group()
  // File +Z becomes Egg -Z. Bone-local landmarks are unchanged.
  model.rotation.y=Math.PI;root.add(model);root.updateMatrixWorld(true)
  // The eye bones and the hair chains inherit this once. Skin weights
  // fade the change into the neck without moving the collar or shoulders.
  const skull=model.getObjectByName('head')
  const fit=model.userData.fit,rig=model.userData.integratedRig
  fitStature(model,fit)
  const headScale=fit?.headScale??(who==='nia'?1.16:1.012)
  const headDrop=fit?.headDrop??(who==='nia'?.012:.003)
  if(skull){
    skull.scale.setScalar(headScale)
    skull.position.add(new T.Vector3(0,-headDrop,0).applyQuaternion(skull.parent.getWorldQuaternion(new T.Quaternion()).invert()))
    root.updateMatrixWorld(true)
  }
  const bones={},rest={},faces=[],meshes=[],parts=[],materials=new Map(),skeletons=new Map()
  const scalp={value:0},folds=new Float32Array(10),up=new T.Vector3(0,1,0)
  const marks=model.userData.marks||{},current={...looks[who==='nia'?'Nia':'Leo']}
  let near=true,head=true,hasFar=false,disposed=false,detail='near'
  const hasMid=!!model.getObjectByName('Mid_Shirt')
  let asked='near'
  model.traverse(o=>{
    if(o.isBone){
      bones[o.name]=o
      // The freshly created root is identity and the entire hierarchy is
      // already current. Avoid two ancestor walks per joint on arrival.
      rest[o.name]={p:o.position.clone(),q:o.quaternion.clone(),scale:o.scale.clone(),at:new T.Vector3().setFromMatrixPosition(o.matrixWorld)}
    }
  })
  const first=model.getObjectByProperty('isSkinnedMesh',true)
  const skeleton=options.controlsOnly?{bones:Object.values(bones)}:first.skeleton
  Object.assign(skeleton,{byName:bones,rest,marks,model,root,headScale,headDrop})
  Object.assign(current,look)
  const args={who,look:current,quality,skeleton}
  const control=createMuscles(args)
  // Render the capped natural response. The controller still reports actual effort.
  const muscles={...control,values:control.contraction}
  if(fit?.studio&&typeof window!=='undefined')prepackBody(model,nextTask).catch(e=>console.warn('Atlas:',e.message))
  // The checked one-file figures bring their own face and hair.
  const portrait=rig?null:await createPart(createHead,args,'head')
  const portraitBind=fit?.studio?fitPortrait(skeleton,portrait,fit):skeleton
  const headInfo=portrait||{meshes:[],faces:[],shapes:[]}
  // Give hair the same attachment points even when only the old head exists.
  const anchor=Object.isExtensible(headInfo)?headInfo:{...headInfo}
  for(const [key,value] of Object.entries({skeleton:portraitBind,bones,bone:bones.head,model,root}))
    if(anchor[key]==null)anchor[key]=value
  const groom=rig?null:await createPart(createHair,{...args,head:anchor},'hair')
  const attached=[portrait,groom].filter(Boolean)
  const needed=(portrait?'':'head')+(groom?'':'hair')
  const original=model.getObjectByName('Near_Head')
  if(!rig&&!original&&needed){
    try{
      const archive=await acquire(url,quality,release,needed)
      archive.scene.traverse(src=>{
        if(!src.isSkinnedMesh)return
        // The separate body exports the archived bone order and inverse binds.
        if(src.skeleton.bones.length!==skeleton.bones.length||
           src.skeleton.bones.some((b,i)=>skeleton.bones[i]?.name!==b.name))
          throw Error('Incompatible fallback rig')
        const mesh=src.clone()
        const palette=fit?.studio?new T.Skeleton(skeleton.bones,portraitBind.boneInverses):skeleton
        mesh.bind(palette,src.bindMatrix)
        model.add(mesh)
      })
    }catch(err){
      for(const p of attached)p.dispose?.()
      for(const free of release)free()
      throw err
    }
  }
  let finish
  if(fit?.skin&&!custom&&typeof document!=='undefined'&&options.skinMaterial===undefined){
    try{
      const {acquireSurface}=await import('./surface.js')
      finish=await acquireSurface(who,base+'skin-2/')
      release.push(finish.dispose)
    }catch(e){console.warn('Studio maps unavailable',e)}
  }
  const unused=[],owned=new Set(attached.flatMap(p=>p.meshes))
  const skinParts=new Map()
  const pores=model.getObjectByName('Near_Legs')?.material?.map
  // The portrait owns the tone curve and lights head and arms alike in setBodySkin.
  const skinTone=()=>current.skin===looks[who==='nia'?'Nia':'Leo'].skin?fit?.skin?.face||swatches[who]||current.skin:current.skin
  function makeSkin(src,role){
    const maps={name:src.name,map:src.map,normalMap:src.normalMap,roughnessMap:src.roughnessMap}
    try{
      const limb=role==='legs'||role==='shoulders'
      const m=skinMaterial({maps,tone:skinTone(),quality,who,role})
      if(m?.isMaterial){
        // The portrait exposure callback recognises the shared body material.
        if(limb&&m.map)m.color.multiplyScalar(.96/.6584)
        m.name=limb?'Arms':src.name
        skinFinish(m,role,who)
        finishBodySkin(m,role,pores)
        if(fit?.skin&&m.name==='Arms')skinBounce(m,'Arms',fit,who)
        return m
      }
    }catch(e){console.warn('Using the original skin material',e)}
  }
  const balls=[]
  model.traverse(o=>{
    if(!o.isSkinnedMesh||owned.has(o))return
    const mid=o.name.startsWith('Mid_')
    const far=o.name.startsWith('Far_')||o.parent.name.startsWith('Far_')
    hasFar||=far
    const src=o.material,role=roleOf(src),id=src.uuid+far+mid
    if((portrait&&(partOf(role)==='head'||role==='collarskin'))||(groom&&isHair(role))){
      unused.push(o);return
    }
    if(!materials.has(id)){
      let m
      if(finish&&(role==='arms'||role==='shirt')){
        m=far?new T.MeshStandardMaterial():new T.MeshPhysicalMaterial()
        m.name=src.name
        finish.apply(m,role,far,o.geometry.hasAttribute('_binding'))
      }else if(skinMaterial&&!far&&!mid&&['arms','nails','collarskin','legs','shoulders'].includes(role)){
        m=makeSkin(src,role)
        if(m)skinParts.set(id,{src,role,tone:current.skin,meshes:[]})
      }
      m??=rig?src.clone():surface(src,far,folds,up,scalp)
      if(fit?.skin&&role==='arms')skinBounce(m,'Arms',fit,who)
      materials.set(id,m)
    }
    o.material=materials.get(id)
    sportsLayer(o)
    bindFibres(o,muscles.values)
    if(rig)bindRigPasses(o,muscles.values,release)
    skinParts.get(id)?.meshes.push(o)
    // SkeletonUtils makes one copy per primitive. Share the palette of identical skins.
    const s=o.skeleton,shared=skeletons.get(s.bones[0])
    if(shared&&shared.boneInverses===s.boneInverses)o.skeleton=shared
    else skeletons.set(s.bones[0],s)
    const isHead=o.userData.headPart===true
    o.castShadow=o.receiveShadow=true;o.frustumCulled=false
    if(rig){
      if(!castFineShadows&&fineStrands.test(o.name))o.castShadow=false
      const bone=bones[isHead?'head':'pelvis']
      if(bone){
        o.boundingSphere=new T.Sphere();o.frustumCulled=true
        balls.push({o,bone,metres:rigBounds[isHead?'head':'body']})
      }
    }
    meshes.push(o)
    parts.push({o,far,mid,role,isHead:isHead||headParts.has(role)||o.name==='Head'||o.parent.name==='Head'})
    if(!far&&isFacial(role)&&o.morphTargetDictionary)faces.push(o)
  })
  for(const o of unused)o.removeFromParent()
  for(const part of attached)for(const mesh of part.meshes){
    if(!mesh.parent)model.add(mesh)
    meshes.push(mesh)
  }
  for(const {o} of portrait?.seams||[])if(o.name==='Near_Neck')skinFinish(o.material,'neck',who)
  if(fit?.skin)for(const o of portrait?.meshes||[]){
    if(['Head','Neck','Scalp'].includes(o.material?.name))skinBounce(o.material,o.material.name,fit,who)
  }
  if(portrait)faces.push(...portrait.faces||[])
  const hem=fit?.studio&&sportsHem(model.getObjectByName('Near_Shirt'),model.getObjectByName('Near_Arms'))
  if(hem)release.push(()=>{hem.geometry.dispose();hem.material.dispose()})
  for(const mesh of meshes)alignPrograms(mesh)
  const foldsByLevel=[]
  // The distant crowd uses the baked poses only. At that scale an
  // extra arm texture would cost more than the subpixel correction.
  if(fit?.studio)for(const level of ['Near','Mid']){
    const fold=armFold(model.getObjectByName(level+'_Arms'),model.getObjectByName(level+'_Shirt'),muscles.values)
    if(fold){foldsByLevel.push(fold);release.push(()=>fold.dispose())}
  }
  const atlases=new Map()
  if(fit?.studio&&typeof window!=='undefined'){
    const foldPlans=Promise.all(foldsByLevel.map(fold=>fold.prepare()))
    const pause=nextTask
    for(const {o} of parts){
      const entry=await compactBody(o,pause)
      if(entry)atlases.set(o,entry)
    }
    await foldPlans
  }
  const face=parts.find(p=>p.role==='head'&&!p.far)?.o
  if(face?.morphTargetDictionary)face.onBeforeRender=()=>updateFolds(face,folds)
  // The pose controllers own the principal joints. Propagate the supporting
  // rotations and corrective weights before the shadow and colour passes.
  const correct=createCorrectives(bones,rest,parts.concat(portrait?.seams||[]),fit?.studio),propagate=model.updateMatrixWorld
  const pressure=contactFolds(bones,parts)
  const lap=fit?.studio?lapPressure(bones,parts):null
  let seated=0
  const stance=rig?createScopeStance(who,root):null
  const settle=rig?createRigSettle({who,root,bones,rest,marks,relax:restingArms}):fit?.studio?restingArms(bones,rest,marks):null
  const roll=fit?.studio?thighRoll(bones,rest):null
  const clear=bones.hinge_elbow_l?ribClearance(bones,skeletons,who,parts):null
  // At distance the viewer can reuse an identical idle palette. A parent
  // transform invalidates it too, even on frames with no simulation tick.
  let reuse=false
  const lastWorld=new T.Matrix4(),sphereInverse=new T.Matrix4()
  model.updateMatrixWorld=function(force){
    if(reuse&&detail==='far'&&root.matrixWorld.equals(lastWorld))return
    reuse=false
    lastWorld.copy(root.matrixWorld)
    correct(current.outfit)
    roll?.()
    propagate.call(this,force)
    clear?.()
    lap?.(seated)
    if(near)for(const fold of foldsByLevel)fold.update()
    if(near&&hem?.parent?.visible)hem.userData.fit?.()
    if(near)pressure?.()
    const scale=root.matrixWorld.getMaxScaleOnAxis()
    for(const {o,bone,metres} of balls){
      sphereInverse.copy(o.matrixWorld).invert()
      o.boundingSphere.center.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(sphereInverse)
      o.boundingSphere.radius=metres*scale/o.matrixWorld.getMaxScaleOnAxis()
    }
  }
  if(bones.head){
    const axis=up.clone().transformDirection(bones.head.matrixWorld.clone().invert())
    for(const {o,role,far} of parts)if(!far&&role==='eye'){
      o.onBeforeRender=(renderer,scene,camera)=>up.copy(axis).transformDirection(bones.head.matrixWorld).transformDirection(camera.matrixWorldInverse)
    }
  }
  const wear=(rig?createRigWear:createWear)({who,skeleton,body:{parts,model,outfits,defaults:looks[who==='nia'?'Nia':'Leo']}})
  const hairDye=rig&&{value:new T.Vector4(0,0,0,0)}
  const ribbons=rig&&parts.filter(({o})=>/^(Leo|Nia)_hair(?:_fine)?001$/.test(o.name))
    .map(({o})=>({color:o.material.color,original:o.material.color.clone()}))
  const dye=rig&&new T.Color(),defaultHair=looks[who==='nia'?'Nia':'Leo'].hair
  if(rig&&!options.controlsOnly)bindScalp(model.getObjectByName('Near_Head'),who,
    model.getObjectByName((who==='leo'?'Leo':'Nia')+'_hair001').material.color)
  function show(){
    portrait?.setVisible?.(head)
    groom?.setVisible?.(head)
    const style=current.style,cut=['long','bob','bun','curly'].includes(style)?'hairlong':'hairshort'
    scalp.value=style==='bald'?-1:cut==='hairlong'?.13:0
    for(const {o,far,mid,role,isHead} of parts){
      const scalp=role==='hairshort'||role==='hairlong'||role==='hair'
      const tier=mid?'mid':far?'far':'near'
      const visible=hasMid&&partOf(role)==='body'?tier===detail:!hasFar||far!==near
      o.visible=visible&&(head||!isHead)&&(!scalp||style!=='bald'&&(role==='hair'||role===cut))
    }
    wear.setHead(head)
  }
  function setLook(next){
    // A complete cast look can clear optional hair overrides.
    if(next!==current&&next.style&&next.hair&&next.skin){
      if(!('roots' in next))delete current.roots
      if(!('headwear' in next))delete current.headwear
      // An approved body refuses clothes, so a look without them must not keep the refusal alive.
      if(rig)for(const k of ['wear','outfit','build','face','beard','size','height','tag'])if(!(k in next))delete current[k]
    }
    Object.assign(current,next)
    if(rig){
      const dyed=hairSwatch(current.hair)&&current.hair.toLowerCase()!==defaultHair
      if(dyed)dye.set(current.hair)
      hairDye.value.set(dye.r,dye.g,dye.b,Number(dyed))
      for(const {color,original} of ribbons)color.copy(dyed?dye:original)
    }
    if('outfit' in next&&!('wear' in next))current.wear=null
    wear.setLook(current)
    if(!Object.hasOwn(outfits,current.outfit))current.outfit='casual'
    for(const {o,far,role} of parts){
      if(!['shirt','pants','arms','collarskin','legs','shoulders'].includes(role))continue
      const build=o.morphTargetDictionary?.body_build
      if(build!=null)o.morphTargetInfluences[build]=T.MathUtils.clamp(Number(current.build)||0,-.66,1)
      for(const cut of Object.keys(outfits)){
        const i=o.morphTargetDictionary?.['outfit_'+cut]
        if(i!=null)o.morphTargetInfluences[i]=Number(current.outfit===cut)
      }
    }
    // The skin factory owns the tone curve. Rebuild only when the host
    // changes that tone, never multiply it by the legacy tint a second time.
    for(const [id,m] of materials){
      if(rig)continue // approved colours. wear.setLook names every colour it cannot change
      const skin=skinParts.get(id)
      if(!skin){
        // The maps of the distant arms share a neutral midtone of sRGB 212.
        if(m.userData.studioMap){
          const ref=new T.Color(fit.skin.face),tone=new T.Color(skinTone())
          m.color.setRGB(tone.r/ref.r,tone.g/ref.g,tone.b/ref.b)
        }else if(portrait&&['arms','legs','shoulders'].includes(roleOf(m)))m.color.set(skinTone()).multiplyScalar(m.map ? .96/.6584 : 1)
        else tint(m,current,who)
        continue
      }
      if(skin.tone===current.skin)continue
      const next=makeSkin(skin.src,skin.role)
      if(!next)continue
      skin.tone=current.skin
      for(const mesh of skin.meshes){
        mesh.material=next
        bindFibres(mesh,muscles.values)
        atlases.get(mesh)?.refresh()
      }
      materials.set(id,next)
      if(m!==next)m.dispose()
    }
    for(const p of attached)p.setLook?.(current)
    // Earlier studio installs may still have the previous portrait's swatch.
    // Translate the host's custom tint to the colour of the actual head2 map.
    if(fit?.skin&&swatches[who]){
      const old=new T.Color(swatches[who]),fresh=new T.Color(fit.skin.face)
      const ratio=new T.Color(old.r/fresh.r,old.g/fresh.g,old.b/fresh.b)
      const portraits=new Set(portrait?.meshes?.map(o=>o.material))
      const custom=current.skin!==looks[who==='nia'?'Nia':'Leo'].skin
      for(const m of portraits)if(m?.userData.eggTint){
        if(custom)m.userData.eggTint.value.copy(ratio)
        else m.userData.eggTint.value.setScalar(1)
      }
    }
    portrait?.setBodySkin?.(materials)
    show()
  }
  // Correct only opposing muscle combinations. Keep the requested weights
  // intact so releasing a lid (or lips) restores the underlying articulation.
  const shapes=portrait?.shapes??[...new Set(faces.flatMap(m=>Object.keys(m.morphTargetDictionary||{})))]
  const weights=Object.create(null),opposes={jawOpen:'mouthClose'},affected={mouthClose:['jawOpen']}
  for(const side of ['Left','Right']){
    const blink='eyeBlink'+side
    affected[blink]=['eyeWide','eyeSquint','eyeHeavy','eyeStartle','eyeSmile','eyeLookUp','eyeLookDown','eyeLookIn','eyeLookOut'].map(k=>k+side)
    for(const k of affected[blink])opposes[k]=blink
  }
  for(const k of shapes)weights[k]=0
  function apply(k){
    const w=weights[k]*(1-(weights[opposes[k]]||0))
    for(const m of faces){const i=m.morphTargetDictionary[k];if(Number.isInteger(i))m.morphTargetInfluences[i]=w}
  }
  const refused=rig&&!options.controlsOnly&&rigShape(who)
  function shape(name,value){
    if(rig)return body.studioFace?body.studioFace.shape(name,value):refused?.shape?.(name,value)??false
    if(portrait)return portrait.shape?.(name,Number.isFinite(value)?T.MathUtils.clamp(value,0,1):0)
    if(!(name in weights))return
    weights[name]=Number.isFinite(value)?T.MathUtils.clamp(value,0,1):0
    apply(name)
    if(affected[name])for(const k of affected[name])apply(k)
  }
  setLook(look)
  if(!options.deferWear)await wear.ready
  for(const p of attached)p.setDetail?.('near')
  const body={who,root,model,bones,rest,marks,skeleton,muscles,head:portrait,faces,meshes,look:current,shapes,shape,setLook,
    ...(rig?{rig,faceSupport,hairDye}:{}),
    wear,
    reuseIdle(value){reuse=value&&detail==='far'},
    settle,stand:rig?(p,info)=>{settle.before(info);return stance(p,info)}:null,
    update(dt,p,info){reuse=false;if(rig)settle.pass(dt,info?.s);seated=p?.sitProgress||0;muscles.update(dt,p,info?.s);portrait?.update?.(info);groom?.update?.(dt,p,info);wear.update(dt,p,info)},
    setDetail(level){
      // The head and hair have their own middle level, even where the body has none.
      if(level===asked)return
      reuse=false
      asked=level;detail=level==='far'?'far':hasMid&&level==='mid'?'mid':'near';near=detail!=='far'
      wear.setDetail(detail)
      for(const p of attached)p.setDetail?.(level)
      show()
    },
    setHead(visible){if(head!==visible){head=visible;show()}},
    dispose(){
      if(disposed)return
      disposed=true;root.removeFromParent();wear.dispose()
      for(const atlas of atlases.values())atlas.dispose()
      for(const m of materials.values())m.dispose()
      for(const p of attached)p.dispose?.()
      for(const s of new Set(skeletons.values()))s.dispose()
      for(const free of release)free()
    }}
  try{await options.prepare?.(body.root)}
  catch(error){body.dispose();throw error}
  return body
}
