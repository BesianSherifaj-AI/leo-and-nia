import {DataTexture,RepeatWrapping,LinearFilter,LinearMipmapLinearFilter} from './vendor/three.module.min.js'

// Two small shared swatches keep yarn detail independent of panel size.
// RG are normal slopes, B is roughness and A is the colour of the yarn.
const samples=new Map()
function swatch(knit){
  if(samples.has(knit))return samples.get(knit)
  const size=256,h=new Float32Array(size*size),data=new Uint8Array(size*size*4)
  const tau=Math.PI*2
  let seed=137
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296-.5}
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i*tau/size,y=j*tau/size,k=j*size+i
    const phase=knit?32*x+1.75*Math.sin(24*y):24*x+32*y+.15*Math.sin(4*y)
    const yarn=knit?Math.cos(phase)*.69+.31*Math.sin(48*y):
      Math.cos(phase)*.72+.28*Math.sin(64*x+.41*Math.sin(32*y))
    h[k]=yarn+.17*random()
    data[4*k+2]=Math.round(184+21*yarn+20*random())
    data[4*k+3]=Math.round(160+(knit?15:31)*yarn+25*random())
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i
    data[4*k]=128+32*(h[j*size+((i-1)&255)]-h[j*size+((i+1)&255)])
    data[4*k+1]=128+32*(h[((j-1)&255)*size+i]-h[((j+1)&255)*size+i])
  }
  const tex=new DataTexture(data,size,size)
  tex.wrapS=tex.wrapT=RepeatWrapping
  tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true
  samples.set(knit,tex)
  return tex
}

// The three cuts share one set of UVs. Use the cloth in its bind frame so
// the raglan, edge piping and knit detail stay attached when an arm twists.
export function cloth(m,shirt,far){
  const sport=m.userData.sport={value:0},tailored=m.userData.tailored={value:0}
  m.map.anisotropy=4
  if(!far){
    m.sheen=shirt?.24:.14
    m.sheenRoughness=.80
    m.sheenColor.set(shirt?0x908a7f:0x777c85)
    m.specularIntensity=shirt?.33:.39
    m.normalScale.setScalar(shirt?.76:.83)
  }
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{sport,tailored})
    const header='varying vec3 panel;\n'
    shader.vertexShader=header+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npanel=position;')
    const finish=shirt?`
      float h=panel.y, x=abs(panel.x);
      float lineX=.103+.043*smoothstep(1.10,1.297,h)-.063*smoothstep(1.30,1.45,h);
      float d=x-lineX, aa=max(.00045,fwidth(d)*.63);
      float stripe=1.-smoothstep(-aa,aa,abs(d)-.00196);
      float insert=smoothstep(-aa,aa,d)*step(vMapUv.y,.877);
      float piped=stripe*step(vMapUv.y,.877);
      diffuseColor.rgb*=1.-sport*insert*.36;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.72,.69)*sampledDiffuseColor.g,sport*piped*.82);
      float cuff=step(.732,vMapUv.y);
      diffuseColor.rgb*=1.-cuff*(.12*sport+.19*(tailored-sport));
      float rib=x*2180.;
      float weave=cos(rib)*(1.-smoothstep(.65,3.14,fwidth(rib)));
      diffuseColor.rgb*=1.+.048*weave*(tailored-sport);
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
      float plain=mix(twill,.715,.83*tailored);
      vec3 base=diffuse*plain;
      float edgeWear=smoothstep(.63,.93,twill)*(1.-tailored);
      base+=vec3(.011,.013,.016)*edgeWear;
      diffuseColor.rgb=mix(base,vec3(.48,.182,.038),.29*(1.-tailored)*thread);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.66,.65)*plain,sport*stripe*.81);
      diffuseColor.rgb*=1.-sport*.34*smoothstep(.921,.94,v);
    `
    shader.fragmentShader=header+'uniform float sport,tailored;\n'+shader.fragmentShader
      .replace('#include <map_fragment>','#include <map_fragment>\n'+finish)
    if(!far&&m.normalMap){
      shader.uniforms.yarnTile={value:swatch(shirt)}
      shader.fragmentShader='uniform sampler2D yarnTile;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          vec4 yarnDetail=texture2D(yarnTile,vMapUv*${shirt?'vec2(19.,18.)':'vec2(22.,24.)'});
          diffuseColor.rgb*=1.+(yarnDetail.a-.627)*(${shirt?'0.97':'1.56'}-.35*tailored);
          roughnessFactor=clamp(roughnessFactor+(yarnDetail.b-.722)*.68,.44,1.);
        `)
        .replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          normal=normalize(normal+tbn*vec3((yarnDetail.rg-.502)*1.02,0.));
        `)
    }
  }
  m.customProgramCacheKey=()=>shirt?'jersey4':'denim4'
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
      const len=b.lengthSq(),scale=Math.sqrt(len)/.403
      if(scale<1e-6)return 0
      let depth=0
      for(let i=0;i<sites.length;i++){
        v.setFromMatrixPosition(sites[i].matrixWorld)
        if(i===7)v.lerp(w,.53)
        if(i===8)v.lerp(d.setFromMatrixPosition(upper.matrixWorld),.23)
        d.copy(v).sub(a)
        const t=Math.max(lo,Math.min(hi,d.dot(b)/len))
        const contact=i<5?.022:i===7?.039:i===8?.055:.026
        depth=Math.max(depth,radius+contact-d.addScaledVector(b,-t).length()/scale)
      }
      const t=Math.min(1,depth/.026)
      return t*t*(3-2*t)
    }
    return ()=>{
      w.setFromMatrixPosition(hand.matrixWorld)
      if(lap!=null)pants.morphTargetInfluences[lap]=support()
      pants.morphTargetInfluences[press]=zone(hip,knee,.41,.71,.101)
      pants.morphTargetInfluences[shin]=zone(knee,ankle,.10,.43,.080)
    }
  }
  const l=side('_l'),r=side('_r')
  return ()=>{l();r()}
}
