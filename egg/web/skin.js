// Reflectance is supplied in sRGB textures. Diffusion and transmission are
// evaluated after Three has applied the room lights, attenuation and shadows.
import * as T from './vendor/three.module.min.js'

const keyLight=T.ShaderChunk.lights_physical_pars_fragment
  .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',`
    vec3 lightDir=directLight.direction;
    vec3 softN=normalize(mix(geometryNormal,skinBroad,.78));
    float red=dot(softN,lightDir);
    float green=dot(normalize(mix(geometryNormal,softN,.54)),lightDir);
    vec3 cosine=vec3(red,green,dot(geometryNormal,lightDir));
    vec3 wrap=vec3(.29,.135,.085)*(.55+.45*skinCurve);
    vec3 diff=max(vec3(0.),(cosine+wrap)/(1.+wrap));
    float back=pow(max(0.,dot(geometryViewDir,-normalize(lightDir+.25*softN))),3.);
    diff+=vec3(.57,.133,.065)*skinThin*max(0.,-red)*(.35+.9*back);
    reflectedLight.directDiffuse+=directLight.color*diff*BRDF_Lambert(material.diffuseColor);`)
  .replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',`
    vec3 Hskin=normalize(geometryViewDir+directLight.direction);
    float shine=pow(max(0.,dot(Hskin,geometryNormal)),mix(90.,212.,film));
    float edge=pow(1.-clamp(dot(skinBroad,geometryViewDir),0.,1.),4.);
    reflectedLight.directSpecular+=irradiance*(.76*BRDF_GGX(directLight.direction,geometryViewDir,geometryNormal,material)
      +vec3((.011+.078*film)*shine)+.12*edge*sqrt(material.diffuseColor));`)

// The sharp windows in the house probe can print alternating bands across
// a smooth cheek. Integrate diffuse light over the three facing hemispheres.
// Leave the changing corneal, lip and skin reflections at full resolution.
const diffuseProbe=T.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',`
    vec3 axisN=inverseTransformDirection(skinBroad,viewMatrix);
    vec3 pole=step(vec3(0.),axisN)*2.-1.;
    vec3 dxLight=getIBLIrradiance(transformDirection(vec3(pole.x,0.,0.),viewMatrix));
    vec3 dyLight=getIBLIrradiance(transformDirection(vec3(0.,pole.y,0.),viewMatrix));
    vec3 dzLight=getIBLIrradiance(transformDirection(vec3(0.,0.,pole.z),viewMatrix));
    vec3 projected=axisN*axisN;
    iblIrradiance+=dxLight*projected.x+dyLight*projected.y+dzLight*projected.z;`)

// Share one small metric pore field across head, throat and exposed limbs.
// The texture is released when the last material using it is disposed.
let relief,users=0
function microrelief(material){
  if(typeof document==='undefined')return null
  if(!relief){
    relief=new T.TextureLoader().load(new URL('./models/head-relief.png',import.meta.url).href)
    relief.wrapS=relief.wrapT=T.RepeatWrapping
    relief.anisotropy=2
  }
  users++
  const release=()=>{
    material.removeEventListener('dispose',release)
    if(!--users){relief.dispose();relief=null}
  }
  material.addEventListener('dispose',release)
  return relief
}

function light(shader,folds,identity,portrait,grain){
  if(portrait)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>',diffuseProbe)
  shader.uniforms.portraitSkin={value:portrait?1:0}
  shader.uniforms.expression={value:folds}
  if(grain){
    shader.uniforms.poreMap={value:grain}
    shader.fragmentShader='#define PORE_DETAIL\nuniform sampler2D poreMap;\n'+shader.fragmentShader
  }
  shader.uniforms.variation={value:identity}
  shader.vertexShader='varying vec3 skinRest;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    skinRest=position*1000.-vec3(0.,1600.,0.);`)
  shader.fragmentShader=`
    varying vec3 skinRest;
    uniform vec2 expression[6];
    uniform vec4 variation;
    uniform float portraitSkin;
    vec3 skinBroad;
    float skinCurve,skinThin,film;
    float ridge(float t,float w){return exp2(-t*t/(w*w));}
  `+shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',keyLight)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      film=0.;skinThin=0.;
      #ifdef USE_ROUGHNESSMAP
        film=texelRoughness.r;
        skinThin=texelRoughness.b;
        diffuseColor.rgb*=1.-.13*texelRoughness.a;
      #endif
      float x=abs(skinRest.x),y=skinRest.y;
      float left=smoothstep(-3.,3.,skinRest.x);
      float faceMask=smoothstep(80.,125.,skinRest.z)*smoothstep(-115.,-88.,y);
      float age=variation.x;
      float living=portraitSkin*faceMask;
      float cheekArea=ridge(y+23.,20.)*ridge(x-39.,19.);
      float socket=ridge(y+2.,11.)*ridge(x-29.,20.);
      // The colour plates are already occluded at the sockets. Compensate
      // the soft fill there without introducing radiance in an unlit room.
      diffuseColor.rgb*=1.+living*(vec3(.038,.041,.037)+cheekArea*vec3(.093,.015,.017)
        +socket*vec3(.065,.048,.051)+film*vec3(.12,.11,.12));
      float brow=mix(expression[0].x,expression[0].y,left);
      float frown=mix(expression[1].x,expression[1].y,left);
      float squint=mix(expression[2].x,expression[2].y,left);
      float sneer=mix(expression[3].x,expression[3].y,left);
      float smile=mix(expression[4].x,expression[4].y,left);
      float chin=mix(expression[5].x,expression[5].y,left);
      float crease=0.;
      float lipBed=faceMask*ridge(y+65.,10.)*ridge(x,23.);
      float lipWet=lipBed*film;
      float pore=0.;
      vec2 detailSlope=vec2(0.);
      #ifdef PORE_DETAIL
        // Rest-space millimetres keep the pore sizes consistent at the
        // collar and the same side of a wrinkle through a full expression.
        vec2 poreField=skinRest.xy+vec2(.38,-.31)*skinRest.z;
        vec3 fine=texture2D(poreMap,poreField/13.7).rgb-.502;
        vec3 broad=texture2D(poreMap,mat2(.77,-.64,.64,.77)*poreField/23.4).rgb-.502;
        float amount=mix(.42,.94,living)*(1.-.45*socket);
        detailSlope=(fine.rg+.34*broad.rg)*amount;
        pore=(fine.b+.51*broad.b)*amount;
        diffuseColor.rgb*=1.+.17*pore;
        roughnessFactor-=.14*pore;
      #endif
      float closeUp=1.-smoothstep(.24,.89,length(fwidth(skinRest)));
      float groove=sin(3.15*skinRest.x+.73*sin(.36*y+.39*skinRest.x)+.18*y);
      detailSlope.x+=.31*groove*lipWet*closeUp;
      float lidArc=sqrt(max(0.,1.-pow(min(abs(x-30.)/16.,.999),2.)));
      float roll=ridge(y-2.1-5.8*lidArc,1.07)*ridge(x-30.,14.);
      float lower=ridge(y+3.2+3.7*lidArc,1.1)*ridge(x-30.,13.);
      float trough=ridge(y+10.8-.016*(x-29.)*(x-29.),1.14)*ridge(x-26.,11.);
      float socketShade=.21*roll+.12*lower+.083*socket+.065*trough;
      diffuseColor.rgb*=1.-living*socketShade*vec3(.77,1.,1.);
      // Soft contact between the nose wing and the upper cheek.
      float canthal=ridge(x-16.6,2.7)*ridge(y+1.5,1.25)*living;
      float wetRim=ridge(y+1.65+2.86*lidArc-.056*(x-30.),.36)*ridge(x-29.,13.)*living;
      diffuseColor.rgb*=1.-canthal*vec3(.04,.25,.21);
      float wing=ridge(x-15.+.25*(y+40.),1.78)*ridge(y+39.,5.);
      diffuseColor.rgb*=1.-living*wing*.19;
      if(y>18.){
        float a=y-.004*x*x-.8*sin(x*.19);
        crease=(ridge(a-26.,.62)+.84*ridge(a-33.,.66)+.54*ridge(a-40.,.52))*ridge(x,36.)*(brow+age*.66);
      }
      crease+=ridge(x-4.-.013*(y-9.)*(y-9.),.87)*ridge(y-15.,9.)*(frown+age*.17);
      float crow=x-43.;
      crease+=(ridge(y+.41*crow+2.,.52)+ridge(y+.13*crow,.43)+ridge(y-.23*crow-1.,.45))
        *ridge(crow-8.,6.)*(squint+.78*age);
      crease+=ridge(x-15.+(y+35.)*.54,.89)*ridge(y+49.,16.)*(smile+sneer*.36+age*.22);
      float bag=y+9.4-.019*(x-29.)*(x-29.);
        crease+=age*ridge(x-29.,12.)*(.65*ridge(bag,.76)+.43*ridge(bag+2.,.65));
        float fold=x-24.+.29*(y+64.)+.009*(y+64.)*(y+64.);
        crease+=age*age*(.63*ridge(fold,1.55)*ridge(y+74.,12.)
          +.65*ridge(x-26.+.34*(y+55.),1.68)*ridge(y+54.,14.));
      crease+=sneer*ridge(x-9.,8.)*(ridge(y+26.-.29*x,.62)+.69*ridge(y+30.-.34*x,.45));
      crease+=chin*ridge(x,16.)*(.83*ridge(y+78.-.006*x*x,.92)
        +.31*ridge(y+86.+1.1*sin(x*.64),.82));
      crease*=living;
      diffuseColor.rgb*=1.-living*age*(.13*socket+.07*cheekArea);
      diffuseColor.rgb*=1.-min(.27,.19*crease);
      roughnessFactor=clamp(roughnessFactor+.024*crease,.28,.86);
      // Smooth wet line below the cornea, aligned to the lower lid channel.
      film=max(film,smoothstep(.46,.94,film)*faceMask);
      roughnessFactor=mix(roughnessFactor,.245,.68*film);
      // Pigmentation uses the photograph's own fine marks and facial hair.
      float beard=smoothstep(28.,65.,-y)*smoothstep(18.,38.,x)+smoothstep(73.,95.,-y);
      float density=dot(diffuseColor.rgb,vec3(.26,.62,.12));
      float freckles=ridge(y+21.,16.)*ridge(x-32.,21.)*(.55-density);
      diffuseColor.rgb*=max(.55,1.-faceMask*(.55*freckles*variation.y+.16*beard*variation.z));
    `)
    .replace('#include <normal_fragment_maps>',`
      skinBroad=normal;
      skinCurve=clamp(.002*length(fwidth(normal))/max(1.e-7,length(fwidth(vViewPosition))),0.,1.);
      #include <normal_fragment_maps>
      vec2 slope=vec2(dFdx(crease),dFdy(crease));
      vec3 dX=dFdx(-vViewPosition),dY=dFdy(-vViewPosition);
      vec3 sx=cross(dY,normal),sy=cross(normal,dX);
      vec2 dh=vec2(dot(dFdx(skinRest.xy),detailSlope),dot(dFdy(skinRest.xy),detailSlope));
      float scale=sign(dot(dX,sx))/max(1.e-12,abs(dot(dX,sx)));
      normal=normalize(normal+.00028*scale*(sx*dh.x+sy*dh.y)+vec3(slope,0.)*.13);`)
    .replace('#include <opaque_fragment>',`
      vec3 eyeReflection=reflect(-geometryViewDir,normal);
      float lidGleam=pow(max(.0,dot(eyeReflection,normalize(vec3(.24,.51,.92)))),17.);
      float vermilion=living*ridge(y+64.,12.)*ridge(x,27.);
      // Clamp the reflected window on the rolled wet edge. Adjacent lip
      // triangles can face almost opposite directions at the line of contact.
      vec3 glossy=reflectedLight.indirectSpecular+reflectedLight.directSpecular;
      outgoingLight-=min(outgoingLight,glossy*glossy/(glossy+vec3(.26)))*min(1.,vermilion*1.7);
      outgoingLight+=living*(reflectedLight.indirectDiffuse*(.052+.061*socket)+
        irradiance*film*(.003+.032*lidGleam));
      // The cheek pad diffuses the grazing key over the lower cheek.
      float pad=living*ridge(x-38.,17.)*ridge(y+51.,28.)*(1.-film);
      float cheekLift=ridge(x-44.,16.)*ridge(y+24.,12.);
      float hollow=ridge(x-48.,17.)*ridge(y+51.,18.);
      outgoingLight*=1.+living*((.069+.145*smile)*cheekLift-(.065+.08*smile)*hollow);
      outgoingLight+=reflectedLight.indirectDiffuse*pad*.052;
      // Resolve the broad skylight as a soft source even if the local
      // probe has been filtered down to a few diffuse texels. Its energy
      // and colour still fall with the illumination at this particular face.
      vec3 skyAxis=transformDirection(normalize(vec3(-.37,.89,.26)),viewMatrix);
      vec3 halfSky=normalize(skyAxis+geometryViewDir);
      float lift=clamp(dot(normal,halfSky),0.,1.);
      float facingSky=dot(skinBroad,skyAxis);
      vec3 available=clamp(irradiance*.31+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.04)),0.,1.4);
      float wetHighlight=pow(lift,110.)*.17+pow(lift,27.)*.022;
      float glossNoise=clamp(1.+1.08*pore,.4,1.5);
      float faceSheen=pow(lift,22.)*(.028+.074*ridge(x,13.)+.024*cheekArea);
      outgoingLight+=available*living*(faceSheen*glossNoise+wetHighlight*film);
      outgoingLight*=1.+living*.17*clamp(facingSky-.11,-.7,.75);
      // A broad oil lobe and a narrow wet lip edge use the actual probe.
      // Keep the irregular reflection broken up by the vermilion grooves.
      // Break the film up at the roots and leave one small pool at the duct.
      float shineLine=wetRim*(.56+.21*sin(1.73*x)+.18*sin(3.84*x));
      outgoingLight+=available*(shineLine*.29+canthal*.087)*film;
      float lipBand=ridge(y+69.+.36*sin(1.4*x),2.3)*ridge(x,17.)*living;
      vec3 reflected=reflect(-geometryViewDir,normal);
      float glimmer=pow(clamp(dot(reflected,normalize(vec3(-.24,.53,.97))),0.,1.),12.);
      outgoingLight+=available*lipBand*film*(.014+.091*glimmer)*max(.1,.69+groove*.63+2.3*pore);
      float oil=living*ridge(y+25.,34.)*ridge(x,15.);
      float skinFacing=clamp(dot(normal,geometryViewDir),0.,1.);
      float grazing=pow(1.-skinFacing,3.);
      vec3 fill=reflectedLight.indirectDiffuse;
      // The lower jaw shelters the upper throat from the diffuse sky.
      // Use the same bind coordinates on both sides of the neck ring.
      float underJaw=ridge(y+118.,46.)*ridge(x,54.)*smoothstep(8.,52.,skinRest.z)
        *(1.-smoothstep(73.,113.,skinRest.z));
      outgoingLight+=glossy*(.48*oil+1.34*lipWet)+fill*(grazing*.135-.26*underJaw);
      outgoingLight+=irradiance*lipWet*lidGleam*(.017+.049*closeUp*(.5+.5*groove));
      #ifdef USE_MAP
        // Oral lining receives mainly light scattered through the lips.
        float inner=smoothstep(.89,.898,vMapUv.y)*step(.64,vMapUv.x)*(1.-step(.97,vMapUv.y));
        float cavity=inner*portraitSkin*smoothstep(-105.,-94.,skinRest.y);
        outgoingLight=mix(outgoingLight,.52*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse),cavity);
      #endif
      #include <opaque_fragment>`)
}

function follicles(shader,map){
  shader.uniforms.follicles={value:map}
  shader.vertexShader='varying vec3 growth;\n'+shader.vertexShader.replace('#include <morphtarget_vertex>',`
    #include <morphtarget_vertex>
    growth=1000.*transformed-vec3(0.,1600.,0.);`)
  shader.fragmentShader='uniform sampler2D follicles; varying vec3 growth;\n'+shader.fragmentShader
    .replace('float density=dot',`
      // Use the deformed metric before bone rotation. A rounded vowel
      // compresses the moustache bed without widening each individual hair.
      float jawHair=smoothstep(22.,36.,x)*smoothstep(75.-.94*x,83.-.94*x,-y);
      jawHair=max(jawHair,smoothstep(81.-.23*x,89.-.23*x,-y));
      float whiskers=ridge(y+51.8+.29*x,5.7)*smoothstep(.5,5.,x)*(1.-smoothstep(22.,32.,x));
      float tuft=ridge(y+78.,5.2)*ridge(x,10.);
      float coverage=max(max(whiskers,tuft),jawHair);
      coverage*=smoothstep(52.,81.,skinRest.z)*(1.-smoothstep(93.,118.,-y))*(1.-smoothstep(.035,.34,film));
      vec3 strand=mix(skinRest,growth,.72);
      float arc=strand.x+sign(strand.x)*.8*max(0.,129.-strand.z);
      vec2 field=vec2(arc,-strand.y+.42*max(0.,135.-strand.z));
      float hairs=mix(texture2D(follicles,vec2(field.x-.17*field.y,field.y)/32.).r,
        texture2D(follicles,vec2(field.x-.63*field.y,field.y)/29.).r,whiskers);
      float grey=smoothstep(.51,1.,variation.x)*smoothstep(9.,45.,x);
      diffuseColor.rgb*=1.-min(.84,coverage*hairs*(.66+.32*variation.z)*(1.-.62*grey));
      diffuseColor.rgb+=vec3(.19,.18,.16)*coverage*hairs*grey;
      float density=dot`)
}

export function skinMaterial({maps={},tone=0xffffff,quality='high',role,stubble}={}){
  const high=quality==='cinema'||quality==='high'
  const m=new T.MeshPhysicalMaterial({color:tone,map:maps.map||maps.color||maps.baseColor||null,
    normalMap:high?(maps.normalMap||maps.normal||null):null,
    roughnessMap:quality==='low'?null:(maps.roughnessMap||maps.rough||null),
    metalness:0,specularIntensity:.72,ior:1.4})
  m.roughness=m.roughnessMap?1:.59
  // The body maps store neutral reflectance at sRGB 212. Restore that
  // midtone before applying the host's colour in linear space.
  if(m.map&&['arms','collarskin','shoulders','legs'].includes(role))m.color.multiplyScalar(.96/.6584)
  if(m.map&&role==='nails')m.color.multiplyScalar(1/.6584).lerp(new T.Color(0xffe3da),.18)
  m.normalScale.setScalar(.73)
  return finishSkin(m,quality,['Head','Scalp','Neck','Shoulders'].includes(maps.name),stubble)
}

// The split body has two new neutral skin sections. An older body loader
// passes them through as plain white materials, even with the portrait on.
export function tintExposedSkin(m,tone,quality){
  m.color.set(tone).multiplyScalar(m.map ? .96/.6584 : 1)
  if(m.isMeshPhysicalMaterial&&!m.userData.folds){
    m.specularIntensity=.72
    m.ior=1.4
    m.normalScale.setScalar(.73)
    m.roughness=m.roughnessMap?1:.59
    finishSkin(m,quality,/^shoulders/i.test(m.name))
    m.needsUpdate=true
  }
}

function finishSkin(m,quality,portrait,stubble){
  const folds=m.userData.folds=new Float32Array(12),variation=m.userData.variation=new Float32Array(4)
  if(quality!=='low'){
    const grain=quality==='high'||quality==='cinema'?microrelief(m):null
    m.onBeforeCompile=shader=>{
      light(shader,folds,variation,portrait,grain)
      if(stubble)follicles(shader,stubble)
    }
    m.customProgramCacheKey=()=>'photographic-skin-v6-'+portrait+'-'+!!stubble+'-'+!!grain
  }
  return m
}

export function eyeMaterial(map){
  const m=new T.MeshPhysicalMaterial({map,roughness:.092,specularIntensity:.88,ior:1.376})
  const lid=m.userData.lid=new T.Vector2(),up=m.userData.up=new T.Vector3(0,1,0)
  const iris=m.userData.iris={value:1}
  m.onBeforeCompile=s=>{
    s.uniforms.lidUp={value:up};s.uniforms.closure={value:lid};s.uniforms.irisScale=iris
    s.vertexShader='varying float eyeSide;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      eyeSide=step(0.,position.x);`)
    s.fragmentShader='uniform vec3 lidUp; uniform vec2 closure; uniform float irisScale; varying float eyeSide;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 V=normalize(vViewPosition);
        vec3 N=normalize(vNormal);
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
        vec3 T=normalize(cross(dy,N)*ux.x+cross(N,dx)*uy.x);
        vec3 B=normalize(cross(dy,N)*ux.y+cross(N,dx)*uy.y);
        vec2 uv=vMapUv-.5, radial=uv*vec2(2.,1.);
        float radius=length(radial);
        float depth=1.-smoothstep(.088,.132,radius*irisScale);
        vec2 slope=vec2(dot(T,V),dot(B,V))+2.6*radial*max(dot(N,V),0.);
        vec2 refracted=irisScale*(uv-.015*depth*vec2(slope.x,2.*slope.y));
        vec3 pigment=texture2D(map,refracted+.5).rgb;
        float height=dot(N,lidUp);
        float blink=mix(closure.x,closure.y,eyeSide);
        float top=height+.11*pow(abs(radial.x)/.22,2.);
        float lid=1.-.73*smoothstep(.005,.35,top+.47*blink);
        lid*=1.-.29*smoothstep(.14,.37,-height);
        float corner=1.-.56*smoothstep(.135,.29,radius);
        // Light returning from the recessed iris is strongest below the pupil.
        float fibre=smoothstep(.035,.07,radius)*(1.-smoothstep(.089,.116,radius));
        pigment*=1.+.63*depth*smoothstep(.01,.42,-height)+.29*fibre;
        float rim=smoothstep(.084,.108,radius*irisScale)*(1.-smoothstep(.11,.128,radius*irisScale));
        pigment*=1.-.39*rim;
        float canthus=smoothstep(.165,.265,radial.x*mix(1.,-1.,eyeSide));
        pigment=mix(pigment,vec3(.51,.205,.166),.89*canthus);
        diffuseColor.rgb*=pigment*lid*corner*mix(1.01,1.12,depth);`)
      .replace('#include <opaque_fragment>',`
        // The direct disc is reflected by a small wet surface. Keep its
        // halo below the window reflection at close viewing distances.
        vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        outgoingLight-=spec*spec/(spec+vec3(.31));
        vec3 ray=inverseTransformDirection(reflect(-V,normal),viewMatrix);
        // The real environment and local lights above supply the reflected
        // colour. Preserve a sharp frame inside the filtered window highlight.
        vec2 r=ray.xy;
        float sky=smoothstep(-.13,.73,ray.y);
        vec2 offset=r-vec2(.194,.172);
        // Resolve the window mullion at the front and back of the room.
        // Reversing the observer leaves the world-space window stationary.
        vec2 dist=abs(offset);
        float spill=exp(-dot(dist,dist)*32.);
        float bounce=exp(-32.*dot(r-vec2(-.35,.145),r-vec2(-.35,.145)));
        float aa=clamp(length(fwidth(r)),.003,.16);
        float pane=1.-smoothstep(.047-aa*.48,.047+aa*.48,max(dist.x*.89,dist.y*1.18));
        float bar=smoothstep(.001,.005+aa*.39,abs(offset.x-.006));
        pane*=mix(.48,1.,bar);
        float spot=1.-smoothstep(.012-aa*.42,.012+aa*.42,length(offset+vec2(.077,.026)));
        float room=clamp(dot(irradiance+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.004)),
          vec3(.24,.59,.17)),0.,1.35);
        float meniscus=1.-smoothstep(.006,.028+aa*.12,abs(height+.245-1.28*radial.x*radial.x));
        float film=(1.-blink)*mix(lid,1.,.42);
        float glint=(1.6*pane+.65*spot)*smoothstep(.24,.7,abs(ray.z));
        // A second, wider reflection of the local fill. The lens normal
        // carries it across the iris as the observer moves relative to it.
        vec2 lens=reflect(-V,N).xy-vec2(-.194,.205);
        vec2 box=abs(lens);
        float high=1.-smoothstep(.073-aa*.42,.073+aa*.42,max(box.x*.77,box.y*1.08));
        glint+=1.32*high*(.62+.38*smoothstep(.002,.013+aa*.12,abs(lens.x+.007)));
        outgoingLight+=room*film*(vec3(.67,.83,1.)*(.008*sky+.042*spill+.013*bounce)
           +glint*vec3(.91,.98,1.)+.22*meniscus+.122*canthus);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>'wet-eye-v5'
  return m
}
