import {DataTexture,RepeatWrapping,LinearFilter,LinearMipmapLinearFilter} from './vendor/three.module.min.js'

// Two small shared swatches keep yarn detail independent of panel size.
// RG are normal slopes, B is roughness and A is the colour of the yarn.
const samples=new Map()
const size=256
function nextPaintTask(){
  if(globalThis.scheduler?.yield)return globalThis.scheduler.yield()
  if(typeof MessageChannel==='function')return new Promise(resolve=>{
    const channel=new MessageChannel()
    channel.port1.onmessage=()=>{
      channel.port1.onmessage=null
      channel.port1.close();channel.port2.close()
      resolve()
    }
    channel.port2.postMessage(0)
  })
  return new Promise(resolve=>setTimeout(resolve,0))
}
async function paint(sample,knit){
  const {h,data}=sample,tau=Math.PI*2
  let seed=137
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5}
  for(let j=0;j<size;j++){
    const y=j*tau/size
    for(let i=0;i<size;i++){
      const x=i*tau/size,k=j*size+i
      const loop=24*y+.08*Math.cos(8*x)
      const phase=knit?32*x+.34*Math.sin(loop):24*x+32*y+.15*Math.sin(4*y)
      const yarn=knit?.51*Math.cos(phase)+.38*Math.cos(2*phase+1.32*Math.cos(loop))+.11*Math.sin(loop):
        .66*Math.cos(phase)+.22*Math.sin(64*x+.41*Math.sin(32*y))+.12*Math.cos(8*x+Math.sin(2*y))
      h[k]=yarn+.17*random()
      data[4*k+2]=Math.round(184+21*yarn+20*random())
      data[4*k+3]=Math.round(160+(knit?20:33)*yarn+17*random())
    }
    if((j+1)%16===0&&j+1<size)await nextPaintTask()
  }
  for(let j=0;j<size;j++){
    for(let i=0;i<size;i++){
      const k=j*size+i
      data[4*k]=128+32*(h[j*size+((i-1)&255)]-h[j*size+((i+1)&255)])
      data[4*k+1]=128+32*(h[((j-1)&255)*size+i]-h[((j+1)&255)*size+i])
    }
    if((j+1)%16===0&&j+1<size)await nextPaintTask()
  }
  sample.texture.needsUpdate=true
}
function swatch(knit){
  if(samples.has(knit))return samples.get(knit).texture
  const h=new Float32Array(size*size),data=new Uint8Array(size*size*4)
  const tex=new DataTexture(data,size,size)
  tex.wrapS=tex.wrapT=RepeatWrapping
  tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.anisotropy=2;tex.needsUpdate=true
  const sample={texture:tex,ready:null}
  samples.set(knit,sample)
  sample.ready=paint({h,data,texture:tex},knit)
  sample.ready.catch(()=>samples.delete(knit))
  return tex
}

// Start both fixed yarn maps while the cover is still up.
export function clothReady(){
  swatch(false);swatch(true)
  return Promise.all(Array.from(samples.values(),sample=>sample.ready))
}

// The three cuts share one set of UVs. Use the cloth in its bind frame so
// the raglan, edge piping and knit detail stay attached when an arm twists.
export function cloth(m,shirt,far){
  const sport=m.userData.sport={value:0},tailored=m.userData.tailored={value:0}
  const yarnTile=!far&&m.normalMap?swatch(shirt):null
  if(yarnTile)m.userData.clothReady=samples.get(shirt).ready
  m.map.anisotropy=4
  if(!far){
    m.specularIntensity=shirt?.23:.28
    m.normalScale.setScalar(shirt?.76:.83)
  }
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{sport,tailored})
    const header='varying vec3 panel;\n'
    shader.vertexShader=header+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npanel=position;')
    const finish=shirt?`
      float h=panel.y, x=abs(panel.x);
      // Branch on uniform cut values to keep one program across outfits.
      if(sport>.5){
        float lineX=.103+.043*smoothstep(1.10,1.297,h)-.063*smoothstep(1.30,1.45,h);
        float d=x-lineX, aa=max(.00045,fwidth(d)*.63);
        float stripe=1.-smoothstep(-aa,aa,abs(d)-.00196);
        float insert=smoothstep(-aa,aa,d)*step(vMapUv.y,.877);
        float piped=stripe*step(vMapUv.y,.877);
        diffuseColor.rgb*=1.-insert*.36;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.72,.69)*sampledDiffuseColor.g,piped*.82);
      }else if(tailored>.5){
        float rib=x*2180.;
        float weave=cos(rib)*(1.-smoothstep(.65,3.14,fwidth(rib)));
        diffuseColor.rgb*=1.+.048*weave;
      }
      // The binding is knitted across the neckline. The two coverstitch
      // rows have the same pitch round the sleeve but a staggered start.
      float vt=vMapUv.y;
      vec2 footprint=fwidth(vMapUv);
      if(vt>=.732){
        diffuseColor.rgb*=1.-(.12*sport+.19*(tailored-sport));
        float bound=step(.884,vt);
        float wale=(vMapUv.x-.01)*6.2831853*208./.98;
        float width=footprint.x*6.2831853*208./.98;
        float relief=cos(wale)*(1.-smoothstep(.8,3.2,width));
        float row=min(abs(vt-.758),abs(vt-.786));
        float stitch=mix(row,abs(vt-.903),bound);
        float pixel=max(footprint.y,.0006);
        float pitch=wale*.51+step(.77,vt)*2.;
        float sewing=1.-smoothstep(.0007,.0012+pixel*.57,stitch);
        float dash=.57+.43*cos(pitch)*(1.-smoothstep(.6,3.,width*.51));
        diffuseColor.rgb*=1.+.094*bound*relief+(.28*dash-.045)*sewing*min(1.,.0025/pixel);
      }
      // Soft occlusion where the sleeve turns inwards to meet the chest.
      float axilla=(1.-smoothstep(.016,.061,abs(x-.17)))*(1.-smoothstep(.015,.077,abs(panel.z-.019)));
      diffuseColor.rgb*=1.-.38*axilla*(1.-smoothstep(.022,.089,abs(h-1.27)));
    `:`
      float u=abs(vMapUv.x-.5),v=vMapUv.y;
      if(v<.249)u=abs(u-.257895)*(38./26.);
      float edge=max(.0005,fwidth(u)*.56);
      float stripe=(1.-smoothstep(-edge,edge,min(u-.011,abs(u-.027)-.0024)))*step(.066,v)*step(v,.948);
      float thread=smoothstep(.035,.39,sampledDiffuseColor.r-sampledDiffuseColor.b);
      float twill=sampledDiffuseColor.g;
      float plain=mix(twill,.715,.34*tailored);
      vec3 base=diffuse*plain;
      float edgeWear=smoothstep(.63,.93,twill)*(1.-.46*tailored);
      base+=vec3(.011,.013,.016)*edgeWear;
      diffuseColor.rgb=mix(base,mix(vec3(.48,.182,.038),diffuse*2.1,tailored),.29*thread);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.66,.65)*plain,sport*stripe*.81);
      diffuseColor.rgb*=1.-sport*.34*smoothstep(.921,.94,v);
    `
    shader.fragmentShader=header+'uniform float sport,tailored;\n'+shader.fragmentShader
      .replace('#include <map_fragment>','#include <map_fragment>\n'+finish)
    if(!far&&m.normalMap){
      shader.uniforms.yarnTile={value:yarnTile}
      shader.fragmentShader='uniform sampler2D yarnTile;\n'+shader.fragmentShader
        .replace('#include <opaque_fragment>',`
          // Short fibres scatter the incident diffuse light at grazing
          // angles. Evaluate this once, independently of the lamp count.
          float graze=1.-abs(dot(nonPerturbedNormal,normalize(vViewPosition)));
          vec3 cotton=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
          outgoingLight+=mix(cotton,vec3(dot(cotton,vec3(.25,.65,.1))),.38)*
            (graze*graze*graze)*${shirt?'.37':'.21'};
          #include <opaque_fragment>
        `)
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          vec4 yarnDetail=texture2D(yarnTile,vMapUv*${shirt?'vec2(19.,18.)':'vec2(22.,24.)'});
          diffuseColor.rgb*=1.+(yarnDetail.a-.627)*(${shirt?'0.97':'1.56'}-.35*tailored);
          roughnessFactor=clamp(roughnessFactor+(yarnDetail.b-.722)*.54,.85,.95);
        `)
        .replace('#include <normal_fragment_maps>',`
          #ifdef USE_NORMALMAP_TANGENTSPACE
            // Combine both slopes before the single tangent-to-view transform.
            vec3 fabricN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
            fabricN.xy=fabricN.xy*normalScale+(yarnDetail.rg-.502)*.89;
            normal=normalize(tbn*fabricN);
          #else
            #include <normal_fragment_maps>
          #endif
        `)
    }
  }
  m.customProgramCacheKey=()=>shirt?'jersey6':'denim6'
}

// A trouser panel yields to contact. Drive two broad pressure zones from
// the actual palm, wrist and digits after IK. No control joint is moved.
export function contactFolds(bones,parts){
  const pants=parts.find(p=>!p.far&&p.role==='pants')?.o
  const indices=pants?.morphTargetDictionary
  if(indices?.body_press_l==null)return null
  const a=bones.pelvis.position.clone(),b=a.clone(),v=a.clone(),d=a.clone(),w=a.clone()
  function side(k){
    const hip=bones['thigh'+k],knee=bones['calf'+k],ankle=bones['foot'+k]
    const hand=bones['hand'+k]
    const sites=['thumb_03','index_03','middle_03','ring_03','pinky_03','middle_01','hand','lowerarm_twist','lowerarm'].map(n=>bones[n+k])
    const upper=bones['upperarm'+k]
    const press=indices['body_press'+k],shin=indices['body_shin'+k]
    const lap=indices['body_lap'+k]
    function support(){
      a.setFromMatrixPosition(hip.matrixWorld)
      b.setFromMatrixPosition(knee.matrixWorld).sub(a)
      const len=b.lengthSq()
      if(len<1e-8)return 0
      d.setFromMatrixPosition(sites[5].matrixWorld).lerp(w,.5).sub(a)
      const t=Math.max(.35,Math.min(.69,d.dot(b)/len))
      d.addScaledVector(b,-t).multiplyScalar(.403/Math.sqrt(len))
      // A hand beside the thigh must not dent the top of the leg.
      const above=Math.min(1,Math.max(0,(d.y-.038)/.039))
      return above*Math.min(1,Math.max(0,(.156-d.length())/.051))
    }
    function zone(from,to,lo,hi,radius){
      a.setFromMatrixPosition(from.matrixWorld)
      b.setFromMatrixPosition(to.matrixWorld).sub(a)
      const len=b.lengthSq(),length=Math.sqrt(len),scale=length/.403
      if(scale<1e-6)return 0
      // Fingers beside a straight leg graze the seam. Full compression
      // belongs to a hand bearing weight across the raised thigh.
      if(from===hip){
        d.setFromMatrixPosition(sites[5].matrixWorld).sub(w).normalize()
        const along=Math.min(d.dot(b),-b.y)/length
        radius-=.020*Math.min(1,Math.max(0,(along-.81)/.14))
      }
      let depth=0
      for(let i=0;i<sites.length;i++){
        v.setFromMatrixPosition(sites[i].matrixWorld)
        if(i===7)v.lerp(w,.53)
        if(i===8)v.lerp(d.setFromMatrixPosition(upper.matrixWorld),.23)
        d.copy(v).sub(a)
        const t=Math.max(lo,Math.min(hi,d.dot(b)/len))
        const contact=i<5?.022:i===7?.039:i===8?.055:.026
        const distanceSq=d.addScaledVector(b,-t).lengthSq()
        const limit=(radius+contact-depth)*scale
        if(distanceSq<limit*limit){
          depth=radius+contact-Math.sqrt(distanceSq)/scale
          if(depth>=.026)return 1
        }
      }
      const t=Math.min(1,depth/.026)
      return t*t*(3-2*t)
    }
    return ()=>{
      w.setFromMatrixPosition(hand.matrixWorld)
      if(lap!=null)pants.morphTargetInfluences[lap]=support()
      pants.morphTargetInfluences[press]=zone(hip,knee,.21,.71,.110)
      pants.morphTargetInfluences[shin]=zone(knee,ankle,.10,.52,.092)
    }
  }
  const l=side('_l'),r=side('_r')
  return ()=>{l();r()}
}

// Use the portrait shader's own transmission term. The binding shadow is
// measured in the same unposed frame as the cloth, so it follows a turn.
// Leo's forearm hair is finer than a texel of the arm map, so it is drawn here:
// three sparse layers of curved strokes in the rest pose, in millimetres.
const forearmHair=`
      const vec3 shaft=vec3(.5066,-.4817,.7150);
      const vec3 span=vec3(-.6891,-.7247,0.);
      const vec3 outer=vec3(.5182,-.4927,-.6991);
      vec3 onArm=vec3(abs(skinRest.x),skinRest.y+1600.,skinRest.z)-vec3(380.,1175.9,18.3);
      vec2 ring=vec2(dot(onArm,span),dot(onArm,outer));
      vec2 coat=vec2(dot(onArm,shaft),atan(ring.x,ring.y)*38.+57.*step(0.,skinRest.x));
      float grain=max(length(dFdx(coat)),length(dFdy(coat)));
      float bed=smoothstep(-40.,20.,coat.x)*(1.-smoothstep(200.,258.,coat.x))*smoothstep(-24.,8.,ring.y);
      float hairs=0.;
      for(int i=0;i<3;i++){
        float turn=.37*float(i)-.22;
        vec2 g=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*coat/vec2(12.,2.3)+float(i)*vec2(7.31,3.17);
        vec2 cell=floor(g),at=g-cell;
        vec4 own=fract(sin(dot(cell,vec2(12.9898,78.233))+4.1*float(i))*vec4(43758.5453,22578.146,19642.349,8121.77));
        float size=.52+.44*own.x,s=(at.x-(1.-size)*own.y)/size;
        float path=.5+.5*(own.z-.5)+.32*(own.w-.5)*(4.*(s-.5)*(s-.5)-.5);
        float wide=.052*(1.-.55*s),soft=max(wide,.55*grain);
        hairs=max(hairs,step(.24,fract(own.x*7.+own.w*3.))*(1.-smoothstep(.5*soft,1.5*soft,abs(at.y-path)*2.3))
          *wide/soft*smoothstep(0.,.05,s)*(1.-smoothstep(.7,1.,s)));
      }
      diffuseColor.rgb*=1.-bed*hairs*(1.-smoothstep(.75,1.5,grain))*vec3(.58,.66,.72);
`
export function skinFinish(m,role,who){
  if(!m||!['arms','neck','nails'].includes(role))return
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
  if(role==='nails'){
    m.roughness=.39
    m.specularIntensity=.62
  }
  m.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    if(!shader.fragmentShader.includes('varying vec3 skinRest;'))return
    const fragment=role==='neck'?`
      vec2 axis=skinRest.xz-vec2(0.,19.);
      float facing=axis.y/max(length(axis),1.);
      float arc=pow(max(0.,facing),1.7);
      float atCollar=mix(-136.,collarDrop,arc)+9.*max(-facing,0.);
      float hemLight=smoothstep(-4.,12.,skinRest.y-atCollar);
      diffuseColor.rgb*=.77+.23*hemLight;
    `:role==='nails'?`
      float tip=1.-smoothstep(.015,.108,abs(vMapUv.y-.858));
      float cuticle=1.-smoothstep(.013,.079,abs(vMapUv.y-.145));
      roughnessFactor=mix(roughnessFactor,.235,max(tip,cuticle*.69));
      film=.10+.52*tip+.22*cuticle;
    `:`
      float fingers=smoothstep(445.,548.,abs(skinRest.x));
      skinThin=max(skinThin,.71*fingers);
      roughnessFactor+=.044*fingers;
      ${who==='leo'?forearmHair:''}
    `
    if(role==='neck'){
      shader.uniforms.collarDrop={value:who==='leo'?-168:-191}
      shader.fragmentShader='uniform float collarDrop;\n'+shader.fragmentShader
    }
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',
      fragment+'\n#include <metalnessmap_fragment>')
  }
  m.customProgramCacheKey=()=>key+'-binding2-'+role+(role==='arms'?who:'')
}
