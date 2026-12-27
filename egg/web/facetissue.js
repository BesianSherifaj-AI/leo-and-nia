// The portrait has no separate targets at the temple, mandibular angle,
// throat or nostril rim. Add their millimetre-scale motion in bind space.
// Use the existing materials and vertex pass, with no new texture or mesh.
const bindings=new WeakMap()
// At contact, the fitted wet margins are the hard stop. Project the central
// seam back onto that target while letting the cheek and lip corners move.
// Read indices from the actual partition (lashes have a different order).
function contact(dict,skin){
  const {eyeBlinkLeft:l,eyeBlinkRight:r,viseme_PP:pp}=dict||{}
  if(!Number.isInteger(l)||!Number.isInteger(r))return ''
  const seal=skin&&Number.isInteger(pp)?`
    float sealWeight=morphTargetInfluences[${pp}];
    if(sealWeight>0.&&abs(coord.y+66.)<18.&&coord.z>112.){
      float seam=(1.-smoothstep(11.,23.,abs(coord.x)))*(1.-smoothstep(5.,16.,abs(coord.y+66.)));
      float closedY=tissueBind.y+getMorph(gl_VertexID,${pp},0).y*sealWeight;
      transformed.y=mix(transformed.y,closedY,seam*sealWeight);
    }`:''
  return `
    #if defined(USE_MORPHTARGETS) && !defined(USE_INSTANCING_MORPH)
    vec3 coord=position*1000.-vec3(0.,1600.,0.);
    int lidIndex=coord.x>0.?${l}:${r};
    float closure=morphTargetInfluences[lidIndex];
    if(closure>0.&&abs(coord.y)<18.&&coord.z>85.){
      vec2 orbitDist=(vec2(abs(coord.x),coord.y)-vec2(30.,0.))/vec2(17.,8.);
      float rimLock=1.-smoothstep(.94,1.66,length(orbitDist));
      vec3 fit=tissueBind+closure*getMorph(gl_VertexID,lidIndex,0).xyz;
      transformed=mix(transformed,fit,rimLock*closure);
    }
    ${seal}
    #endif
  `
}
const tissue=`
  vec3 fp=position*1000.-vec3(0.,1600.,0.);
  vec2 fxy=vec2(abs(fp.x),fp.y);
  int fi=fp.x>0.?0:1;
  vec4 tension=muscleTone[fi];
  float fs=sign(fp.x);
  float faceFront=smoothstep(50.,117.,fp.z);
  vec2 fj=(fxy-vec2(54.,-62.))/vec2(14.,22.);
  vec2 ft=(fxy-vec2(64.,11.))/vec2(11.,26.);
  vec2 fn=(fxy-vec2(14.,-39.))/vec2(6.,7.);
  float jawPad=exp(-dot(fj,fj))*tension.x*smoothstep(6.,58.,fp.z);
  float fan=exp(-dot(ft,ft))*tension.y*smoothstep(0.,54.,fp.z);
  float ala=exp(-dot(fn,fn))*tension.z*faceFront;
  vec2 band=(fxy-vec2(28.+.25*(fp.y+124.),-121.))/vec2(5.,34.);
  float sheet=exp(-dot(band,band))*tension.w*smoothstep(5.,60.,fp.z);
  vec2 throat=vec2(fp.x/16.,(fp.y+155.-11.*muscleTone[2].x)/17.);
  float lift=exp(-dot(throat,throat))*muscleTone[2].x*smoothstep(8.,52.,fp.z);
  vec2 fl=(fxy-vec2(13.,-64.))/vec2(12.,10.);
  float purse=exp(-dot(fl,fl))*faceFront*muscleTone[2].y;
  float curl=exp(-dot(fl,fl))*faceFront*muscleTone[2].w;
  vec2 cheekAt=(fxy-vec2(41.,-28.))/vec2(17.,14.);
  float padLift=exp(-dot(cheekAt,cheekAt))*faceFront*muscleTone[3][fi];
  vec2 foldAt=(fxy-vec2(33.,-13.))/vec2(14.,5.);
  float bunch=exp(-dot(foldAt,foldAt))*faceFront*muscleTone[3][fi];
  // A contracting cheek raises the lateral canthus more than the centre
  // of the tarsal plate. Preserve the fitted plate at full closure below.
  vec2 rimAt=(fxy-vec2(30.,-5.))/vec2(12.,5.);
  float rimArc=exp(-dot(rimAt,rimAt))*faceFront*muscleTone[3][fi];
  transformed.y+=.001*rimArc*(1.75*rimAt.x*rimAt.x-.91);
  // The corners follow the dental arch. Redistribute peak corner tension
  // across the centre instead of stretching the wet line to a point.
  vec2 commissure=(fxy-vec2(23.,-65.))/vec2(10.,10.);
  float cornerEase=exp(-dot(commissure,commissure))*faceFront*muscleTone[3][fi];
  float midLift=(1.-smoothstep(6.,23.,fxy.x))*(1.-smoothstep(5.,16.,abs(fp.y+65.)))
                *smoothstep(115.,137.,fp.z)*mix(muscleTone[3].w,muscleTone[3].z,smoothstep(-7.,7.,fp.x));
  transformed+=.001*vec3(-fs*cornerEase,2.35*midLift-1.93*cornerEase,.67*cornerEase);
  transformed+=.001*vec3(fs*(1.95*jawPad+.84*fan+1.12*ala)-.83*purse,
    -.38*jawPad+.54*ala-1.7*sheet+4.2*lift+1.44*padLift,
    .66*jawPad+.94*sheet+2.8*lift+1.7*fs*purse+2.3*curl+1.82*padLift+.76*bunch);
`
const tongue=`
  float blade=smoothstep(.075,.131,position.z);
  transformed.x+=.004*muscleTone[2].z*blade;
`
// Compression follows the moving alae and inferior orbital rim in the
// head's existing crease pass. The material uses this for colour and normals.
const folds=`
  float bridge=y+30.+.025*(x-7.)*(x-7.);
  crease+=sneer*ridge(x-9.,7.)*(.93*ridge(bridge,.74)+.62*ridge(bridge-3.,.64));
  crease+=sneer*ridge(x,12.)*(.92*ridge(bridge-8.,1.18)+.57*ridge(bridge-12.,.9));
  crease+=frown*ridge(y-14.,10.)*(.8*ridge(x-3.8-.15*(y-11.),.93)+.46*ridge(x-7.5,.94));
  crease+=squint*ridge(x-31.,13.)*(.76*ridge(bag,.78)+.36*ridge(bag+2.7,.66));
  crease+=smile*ridge(x-38.,12.)*(.86*ridge(bag+4.,1.1)+.52*ridge(bag+6.,.8));
  crease+=smile*ridge(x-49.,7.)*(ridge(y+.45*crow+2.,.87)+.81*ridge(y-.14*crow-.4,.74));
  crease+=brow*ridge(x-18.,19.)*.54*ridge(y-24.+.006*(x-18.)*(x-18.),.72);
  crease+=smile*ridge(x-32.,5.)*.48*ridge(y+60.+.6*(x-32.),1.);
`
export function createTissue(body){
  if(bindings.has(body))return bindings.get(body)
  const tone=new Float32Array(16),seen=new Set()
  for(const mesh of body.head?.meshes||[]){
    const m=mesh.material
    if(!m||seen.has(m)||!['Head','Neck','Tongue','Lash'].includes(m.name))continue
    seen.add(m)
    const base=m.onBeforeCompile,key=m.customProgramCacheKey()
    const dict=body.head.faces?.find(o=>o.material===m)?.morphTargetDictionary
    const lock=contact(dict,m.name==='Head')
    m.customProgramCacheKey=()=>key+'-tissue2-'+m.name+'-'+[dict?.eyeBlinkLeft,dict?.eyeBlinkRight,dict?.viseme_PP]
    m.onBeforeCompile=function(shader,renderer){
      base.call(this,shader,renderer)
      shader.uniforms.muscleTone={value:tone}
      const at='#include <morphtarget_vertex>'
      const pull=m.name==='Tongue'?tongue:m.name==='Lash'?'':tissue
      shader.vertexShader='uniform vec4 muscleTone[4];\n'+shader.vertexShader.replace(at,
        'vec3 tissueBind=transformed;\n'+at+'\n'+pull+lock)
      if(m.name==='Head'&&shader.fragmentShader.includes('float bag=y+9.4'))
        shader.fragmentShader=shader.fragmentShader.replace('crease*=faceMask;',folds+'crease*=faceMask;')
    }
    m.needsUpdate=true
  }
  const update=(v,info)=>{
    const breath=Number.isFinite(info.breathVolume)?info.breathVolume:0
    // Resting support at the mandibular angle slackens as the jaw opens.
    const rest=(.018+.003*breath)*(1-(v.jawOpen||0))
    for(let i=0;i<2;i++){
      const s=i?'Right':'Left',k=4*i
      tone[k]=Math.max(rest,v['jawClench'+s]||0)
      tone[k+1]=Math.max(rest*.7,v['temple'+s]||0)
      tone[k+2]=Math.min(1,(v['nostril'+s]||0)+.19*breath)
      tone[k+3]=v['neckTension'+s]||0
      tone[12+i]=Math.min(1,(v['mouthSmile'+s]||0)+(v['mouthLaugh'+s]||0))
      tone[14+i]=Math.min(1,1.85*(v['mouthLaugh'+s]||0)+.35*(v['mouthUpperUp'+s]||0))*tone[12+i]
    }
    tone[8]=.5*((v.throatLeft||0)+(v.throatRight||0))
    tone[9]=((v.lipProtrudeLeft||0)-(v.lipProtrudeRight||0))*(1-(v.viseme_PP||0))
    tone[10]=((v.tongueSideLeft||0)-(v.tongueSideRight||0))*(v.tongueOut||0)
    tone[11]=v.mouthPucker||0
  }
  bindings.set(body,update)
  return update
}
