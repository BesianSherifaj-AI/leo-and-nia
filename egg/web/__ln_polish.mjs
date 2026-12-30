// Private Studio V4. Only after the existing preview verified the exact bytes,
// four opaque materials, garment coverage, skin and hierarchy. No game hooks.
import * as T from './vendor/three.module.min.js'
import {scalpVertex,setScalpPaint} from './scalp-paint.js'

const specs = {
  Leo:{
    sha:'d12c658ad8a9df0e1c6814cc903bf00feb9043aef62a61a3fbc666fee6d2741c',
    count:[16112,572860,61322,67020],eye:[34,1674.36],skin:[138,92,64],
    // Offsets of the original curve guides. Each ring has three indexed vertices.
    groups:[[0,52650,27,'crown'],[52650,57150,15,'brow'],[57150,59475,15,'lash'],
      [59475,64695,9,'beard'],[64695,67020,15,'locks']]
  },
  Nia:{
    sha:'99d834f62b39f504de8aa42904c3f8b83ca6f69e57c5094932efa9ca8df7af65',
    count:[16112,800707,70281,76545],eye:[32.53,1560.64],skin:[153,103,76],
    groups:[[0,180,15,'glint'],[180,2505,15,'lash'],[2505,7005,15,'brow'],
      [7005,59655,27,'crown'],[59655,76545,15,'locks']]
  }
}
const names=['Studio outfit','Face and hands','Features','Hair']
const active=new WeakMap()
const undyed={value:new T.Vector4(0,0,0,0)}
const hairRoot=s=>s===specs.Leo?'vec3(.052,.027,.016)':'vec3(.043,.023,.016)'
const requireOk=(x,msg)=>{if(!x)throw Error('Private Studio '+msg)}
const gl=n=>n.toFixed(6)
const once=(s,token,insert)=>{
  requireOk(s.split(token).length===2,'shader chunk '+token)
  return s.replace(token,token+'\n'+insert+'\n')
}

// Resolve a smooth shading normal for roots on the face. This small, transient
// palette holds directions only, with no face pixels or copied attributes.
function roots(skin,hair,profile){
  const {position:p,normal:n}=skin.geometry.attributes
  const q=hair.geometry.attributes.position
  const table=new Map()
  const cells=x=>Math.floor(x*200)
  const label=(x,y,z)=>x+128*(z+128*y)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(Math.abs(x)>.09||Math.abs(y-profile.eye[1]*.001)>.16||z<-.04)continue
    const cell=label(cells(x),cells(y),cells(z))
    let group=table.get(cell)
    if(!group)table.set(cell,group=[])
    group.push(i)
  }
  // Every root receives the nearest actual surface normal. A root far from
  // skin (e.g. a projected brow tip) uses the smooth cap normal instead.
  const width=32,data=new Float32Array(width*width*4)
  const root=new T.Vector3(),a=new T.Vector3(),norm=new T.Vector3()
  let count=0,matched=0
  const base={}
  for(const [first,end,stride,kind] of profile.groups){
    if(kind!=='beard'&&kind!=='brow')continue
    base[kind]=count
    for(let i=first;i<end;i+=stride){
      requireOk(count<width*width,'root count')
      root.set(0,0,0)
      for(let j=0;j<3;j++)root.add(a.fromBufferAttribute(q,i+j))
      root.multiplyScalar(1/3)
      const cx=cells(root.x),cy=cells(root.y),cz=cells(root.z)
      let best=.005**2,nearest=-1
      for(let x=cx-1;x<=cx+1;x++)for(let y=cy-1;y<=cy+1;y++)for(let z=cz-1;z<=cz+1;z++){
        const group=table.get(label(x,y,z))
        if(!group)continue
        for(const k of group){
          const d=root.distanceToSquared(a.fromBufferAttribute(p,k))
          if(d<best){best=d;nearest=k}
        }
      }
      if(nearest>=0){
        norm.fromBufferAttribute(n,nearest)
        if(norm.lengthSq()>.5){
          norm.normalize().toArray(data,4*count)
          data[4*count+3]=1
          matched++
        }
      }
      count++
    }
  }
  const texture=new T.DataTexture(data,width,width,T.RGBAFormat,T.FloatType)
  texture.generateMipmaps=false
  texture.minFilter=texture.magFilter=T.NearestFilter
  texture.needsUpdate=true
  return {texture,base,count,matched}
}

// The same bind-space tones on the original skin and its fine guide roots.
// Millimetres relative to eye level. No screen noise or extra texture.
function skinShader(s){
  const leo=s===specs.Leo
  return `
  vec3 lnLocal(vec3 P){return vec3(abs(P.x),P.y-${gl(s.eye[1])},P.z);}
  float lnSoft(vec2 d){
    float t=max(0.,1.-dot(d,d));
    return t*t;
  }
  // Smooth, low contrast colour variation. The lattice stays on the surface.
  float lnFleck(vec2 v){
    vec2 f=fract(v);
    f=f*f*(3.-2.*f);
    vec4 h=fract(dot(floor(v),vec2(.1031,.1787))+vec4(0.,.1031,.1787,.2818));
    h=fract(h*(h+17.17));
    return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y)-.5;
  }
  // Soft root density follows each groom's measured arch in the bind pose.
  float lnBrow(vec3 p){
    float x=p.x;
    float arc=${leo?'9.8+3.4*smoothstep(18.,46.,x)-5.7*smoothstep(45.,63.,x)':'15.6+5.9*smoothstep(10.,44.,x)-6.1*smoothstep(45.,64.,x)'};
    float outer=smoothstep(40.,63.,x);
    float band=1.-smoothstep(1.1,${leo?'6.5':'5.5'}-2.4*outer,abs(p.y-arc));
    return smoothstep(11.,21.,x)*(1.-smoothstep(48.,61.,x))*band*smoothstep(23.,45.,p.z);
  }
  float lnCheek(vec3 p){
    return lnSoft((p.xy-vec2(45.,-43.))/vec2(33.,31.))*smoothstep(18.,52.,p.z);
  }
  vec3 lnSkin(vec3 P){
    vec3 p=lnLocal(P);
    float face=smoothstep(3.,56.,p.z)*smoothstep(-162.,-98.,p.y);
    float cheek=lnSoft((p.xy-vec2(46.,-32.))/vec2(35.,31.));
    float nose=lnSoft((p.xy-vec2(0.,-36.))/vec2(19.,21.));
    float socket=lnSoft((p.xy-vec2(${gl(s.eye[0])},4.))/vec2(30.,19.));
    float lip=lnSoft((p.xy-vec2(0.,${leo?'-74.':'-70.'}))/vec2(34.,15.));
    float grain=lnFleck((P.xy+P.z*vec2(.46,-.39))*.23);
    vec3 tone=vec3(.985,.953,.944);
    tone+=face*((cheek+.66*nose)*vec3(.084,-.032,-.013)-socket*vec3(.082,.105,.110)
      -lip*vec3(.025,.226,.129)+grain*vec3(.031,.018,.015));
    tone+=lnCheek(p)*vec3(.013,.045,.032);
    tone=mix(tone,vec3(.225,.179,.155),lnBrow(p)*(.73+.10*grain));
    return tone;
  }`
}

// The buffer is indexed. The material labels below come from original guide
// runs, never pixel colour thresholds or projected screen coordinates.
function hairVertex(profile,roots){
  const classes={crown:0,locks:1,brow:2,lash:3,beard:4,glint:5}
  const code=profile.groups.map(([i,end,stride,kind])=>{
    const first=roots.base[kind]
    return `if(gl_VertexID<${end}){
      int lnIndex=gl_VertexID-${i};
      lnKind=${classes[kind]}.;
      lnStrand=lnIndex/${stride};
      lnTip=float((lnIndex%${stride})/3)/${stride/3-1}.;
      ${first===undefined?'':('lnRoot='+first+'+lnStrand;')}
    }`
  }).join(' else ')
  return `
  int lnRoot=-1;
  int lnStrand=0;
  float lnKind=0.;
  float lnTip=0.;
  ${code}
  vec3 lnP=1000.*position;
  vec3 lnD=vec3(lnP.x,lnP.y-${gl(profile.eye[1])},lnP.z+13.);
  vec3 lnCap=normalize(lnD/vec3(84.*84.,116.*116.,104.*104.));
  if(lnRoot>=0){
    vec4 d=texelFetch(lnGuideNormal,ivec2(lnRoot%32,lnRoot/32),0);
    if(d.w>.5)lnCap=normalize(mix(lnCap,d.xyz,lnKind>3.5?.98:.76));
  }
  // Prevent subpixel facet blackouts on the triangular strands. Preserve
  // enough actual root-to-tip normals to read the existing locks.
  float lnWeight=lnKind<.5?.34:lnKind<1.5?.10:.025;
  objectNormal=normalize(mix(lnCap,objectNormal,lnWeight));
  vLnGuide=vec3(lnKind,lnTip,fract(float(lnStrand)*.6180339));
  `
}

function hairFragment(s){
  const tone=`vec3(${s.skin.map(n=>gl(n/255)).join(',')})*lnSkin(vLnRest)`
  return `
  float lnK=vLnGuide.x,lnEnd=vLnGuide.y;
  float lnVar=vLnGuide.z-.5;
  if(lnK<1.5){
    vec3 hair=mix(${hairRoot(s)},lnHairDye.rgb,lnHairDye.a);
    float loose=smoothstep(.5,1.,lnK);
    float belowEar=smoothstep(43.,110.,${gl(s.eye[1])}-vLnRest.y);
    float edge=loose*belowEar*smoothstep(.20,1.,lnEnd);
    vec3 fibre=hair;
    float fill=.065+.045*loose;
    if(lnHairDye.a>0.){
      vec3 weights=vec3(.2126,.7152,.0722);
      float naturalLight=dot(${hairRoot(s)},weights);
      fill*=naturalLight/max(naturalLight,dot(hair,weights));
    }else{
      // Lower the contrast of isolated, subpixel tips against the collar.
      fibre=mix(hair,vec3(.142,.087,.055),loose*.11+edge*.59);
    }
    diffuseColor.rgb=fibre*(.96+lnVar*.19+.10*lnEnd);
    totalEmissiveRadiance+=diffuseColor.rgb*fill;
  }else if(lnK<2.5){
    vec3 lnTone=${tone};
    float root=lnBrow(lnLocal(vLnRest));
    // Beyond the natural arch a protruding end approaches the local skin tone.
    float depth=root*(.56-.26*lnEnd+.06*lnVar);
    diffuseColor.rgb=mix(lnTone,vec3(.064,.030,.017),depth);
    totalEmissiveRadiance+=.017*diffuseColor.rgb;
  }else if(lnK<3.5){
    diffuseColor.rgb=vec3(.068,.035,.024)*(.98+.12*lnVar+.22*lnEnd);
    totalEmissiveRadiance+=diffuseColor.rgb*.12;
  }else if(lnK<4.5){
    // No opaque black dots on the cheekbone. In the beard area a little
    // warm contrast survives, strongest along the jaw and upper lip.
    vec3 lnTone=${tone};
    float below=${gl(s.eye[1])}-vLnRest.y;
    float moustache=(1.-smoothstep(19.,35.,abs(vLnRest.x)))*smoothstep(49.,67.,below);
    float jaw=smoothstep(48.,96.,below);
    float side=smoothstep(54.,73.,abs(vLnRest.x))*(1.-smoothstep(0.,40.,vLnRest.z));
    float amount=max(max(moustache*.80,jaw),.62*side);
    diffuseColor.rgb=mix(lnTone,vec3(.080,.042,.027),.006+amount*(.18+.025*lnVar));
    totalEmissiveRadiance+=diffuseColor.rgb*.016;
  }else{
    totalEmissiveRadiance+=diffuseColor.rgb*.16;
  }`
}

function prepareShader(shader,i,s,root,dye){
  const hair=i===3,skin=i===1
  if(skin)scalpVertex(shader)
  const common='varying vec3 vLnRest;\n'+(hair?'varying vec3 vLnGuide;\n':'')
  let vs=common+shader.vertexShader,fs=common+shader.fragmentShader
  vs=once(vs,'#include <begin_vertex>','vLnRest=1000.*position;')
  if(hair){
    shader.uniforms.lnGuideNormal={value:root.texture}
    vs='uniform highp sampler2D lnGuideNormal;\n'+vs
    vs=once(vs,'#include <beginnormal_vertex>',hairVertex(s,root))
    // Tube interiors use the same continuous cap lighting across facets.
    fs=once(fs,'#include <normal_fragment_maps>','normal=normalize(vNormal);')
  }
  if(skin||hair){
    shader.uniforms.lnHairDye=dye
    fs='uniform vec4 lnHairDye;\n'+skinShader(s)+'\n'+fs
  }
  const shade=skin?`
    diffuseColor.rgb*=lnSkin(vLnRest);
    vec3 root=mix(${hairRoot(s)},lnHairDye.rgb,lnHairDye.a);
    diffuseColor.rgb=mix(diffuseColor.rgb,root*.88,scalpCover);
    totalEmissiveRadiance+=diffuseColor.rgb*vec3(.018,.014,.012);
  `:hair?hairFragment(s):`
    // Keep the original pupils and catchlights. Desaturate only the iris
    // pigment and temper the fill toward the upper eyelid.
    float lnEye=1.-smoothstep(14.,18.,length(vec2(abs(vLnRest.x)-${gl(s.eye[0])},vLnRest.y-${gl(s.eye[1])})));
    lnEye*=smoothstep(40.,59.,vLnRest.z);
    vec3 lnEyeColour=diffuseColor.rgb;
    float lnBright=smoothstep(.78,.99,lnEyeColour.r);
    float lnIris=smoothstep(.03,.085,max(lnEyeColour.r,lnEyeColour.g))*(1.-smoothstep(.32,.59,lnEyeColour.g));
    float lnLid=smoothstep(-2.,6.,vLnRest.y-${gl(s.eye[1])});
    float lnValue=dot(lnEyeColour,vec3(.213,.715,.072));
    vec3 lnMuted=vec3(1.04,1.,.91)*lnValue;
    float lnTint=${s===specs.Nia?'.39*smoothstep(.008,.044,lnEyeColour.g-lnEyeColour.r)':'0.'};
    vec3 lnPigment=mix(lnEyeColour,lnMuted,lnTint);
    diffuseColor.rgb=mix(lnEyeColour,lnPigment*(1.-.12*lnLid),lnEye*lnIris);
    totalEmissiveRadiance+=lnEye*diffuseColor.rgb*(.095+.10*lnIris+.205*lnBright);
  `
  fs=once(fs,'#include <color_fragment>',shade)
  fs=once(fs,'#include <roughnessmap_fragment>',skin?
    'roughnessFactor=.77;':hair?'roughnessFactor=.78;':'roughnessFactor=mix(.86,.48,lnEye);')
  if(skin||hair)fs=once(fs,'#include <aomap_fragment>',`
    // Bounce only available skylight into cheek hollows. A dark room remains dark.
    float lnFall=1.-smoothstep(.045,.29,dot(reflectedLight.directDiffuse,vec3(.213,.715,.072)));
    reflectedLight.indirectDiffuse*=1.+lnCheek(lnLocal(vLnRest))*lnFall*${s===specs.Leo?'.31':'.14'};
    reflectedLight.directSpecular*=${skin?'.54':'.32'};
    reflectedLight.indirectSpecular*=.49;
  `)
  shader.vertexShader=vs
  shader.fragmentShader=fs
}

export function installStudioPolish(scene,spec,hairDye=undyed){
  const s=specs[spec?.body]
  requireOk(s&&spec.version==='v4'&&s.sha===spec.sha256&&T.REVISION==='180','identity')
  const meshes=[]
  scene.traverse(m=>{if(m.isMesh)meshes.push(m)})
  requireOk(meshes.length===4&&new Set(meshes.map(m=>m.material)).size===4,'parts')
  for(const [i,m] of meshes.entries()){
    const g=m.geometry,mat=m.material
    requireOk(m.isSkinnedMesh&&m.skeleton===meshes[0].skeleton&&m.skeleton.bones.length===53&&
      g.index&&g.attributes.position.count===s.count[i]&&g.attributes.normal.count===s.count[i]&&
      mat.isMeshStandardMaterial&&mat.name===names[i]&&mat.vertexColors&&mat.opacity===1&&mat.visible&&
      mat.colorWrite&&mat.depthTest&&mat.depthWrite&&!mat.transparent&&!mat.alphaTest&&!mat.alphaMap&&
      mat.side===T.DoubleSide&&!mat.flatShading&&!mat.map,'material')
  }
  requireOk(!active.has(scene),'already installed')
  const root=roots(meshes[1],meshes[3],s)
  setScalpPaint(meshes[1].geometry,'detailed',spec.body.toLowerCase())
  const changed=[]
  // Leave the outfit and all existing geometry attributes as supplied.
  for(let i=1;i<4;i++){
    const m=meshes[i].material,compile=m.onBeforeCompile,cache=m.customProgramCacheKey
    const prior=cache.call(m)
    changed.push({m,compile,cache})
    m.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer)
      prepareShader(shader,i,s,root,hairDye)
    }
    m.customProgramCacheKey=()=>prior+'-studio-polish-4-face4-'+spec.body+'-'+i
    m.needsUpdate=true
  }
  const material=meshes[3].material
  const release=()=>{
    if(!active.delete(scene))return
    material.removeEventListener('dispose',release)
    root.texture.dispose()
    for(const {m,compile,cache} of changed){
      m.onBeforeCompile=compile
      m.customProgramCacheKey=cache
      m.needsUpdate=true
    }
  }
  active.set(scene,release)
  material.addEventListener('dispose',release)
  return {roots:root.count,matched:root.matched,release}
}

// Pass this callback to attach. The existing failure path restores the
// original model on a mismatch or preparation failure.
export function studioPrepare(prepare,spec){
  requireOk(typeof prepare==='function','prepare')
  return async scene=>{
    installStudioPolish(scene,spec)
    return await prepare(scene)
  }
}
