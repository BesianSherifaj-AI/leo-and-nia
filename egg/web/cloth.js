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
      float thread=smoothstep(.055,.48,sampledDiffuseColor.r-sampledDiffuseColor.b);
      float twill=sampledDiffuseColor.g;
      float plain=mix(twill,.715,.83*tailored);
      vec3 base=diffuse*plain;
      float edgeWear=smoothstep(.63,.93,twill)*(1.-tailored);
      base+=vec3(.011,.013,.016)*edgeWear;
      diffuseColor.rgb=mix(base,vec3(.44,.238,.092),.27*(1.-tailored)*thread);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.63,.66,.65)*plain,sport*stripe*.81);
      diffuseColor.rgb*=1.-sport*.34*smoothstep(.921,.94,v);
    `
    shader.fragmentShader=header+'uniform float sport,tailored;\n'+shader.fragmentShader
      .replace('#include <map_fragment>','#include <map_fragment>\n'+finish)
  }
  m.customProgramCacheKey=()=>shirt?'jersey3':'denim3'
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
      pants.morphTargetInfluences[press]=zone(hip,knee,.41,.71,.101)
      pants.morphTargetInfluences[shin]=zone(knee,ankle,.10,.43,.080)
    }
  }
  const l=side('_l'),r=side('_r')
  return ()=>{l();r()}
}
