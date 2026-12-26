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

function light(shader,folds,identity,portrait){
  shader.uniforms.portraitSkin={value:portrait?1:0}
  shader.uniforms.expression={value:folds}
  shader.uniforms.variation={value:identity}
  shader.vertexShader='varying vec3 skinRest;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    skinRest=position*1000.-vec3(0.,1600.,0.);`)
  shader.fragmentShader=`
    varying vec3 skinRest;
    uniform vec2 expression[5];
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
      float faceMask=smoothstep(80.,125.,skinRest.z);
      float age=variation.x;
      float living=portraitSkin*faceMask;
      float cheekArea=ridge(y+23.,20.)*ridge(x-39.,19.);
      float socket=ridge(y+2.,11.)*ridge(x-29.,20.);
      // The colour plates are already occluded at the sockets. Compensate
      // the soft fill there without introducing radiance in an unlit room.
      diffuseColor.rgb*=1.+living*(vec3(.078,.067,.058)+cheekArea*vec3(.118,.042,.034)
        +socket*vec3(.15,.19,.21)+film*vec3(.12,.11,.12));
      float brow=mix(expression[0].x,expression[0].y,left);
      float frown=mix(expression[1].x,expression[1].y,left);
      float squint=mix(expression[2].x,expression[2].y,left);
      float sneer=mix(expression[3].x,expression[3].y,left);
      float smile=mix(expression[4].x,expression[4].y,left);
      float crease=0.;
      if(y>18.){
        float a=y-.004*x*x-.8*sin(x*.19);
        crease=(ridge(a-26.,.62)+.84*ridge(a-33.,.66)+.54*ridge(a-40.,.52))*ridge(x,36.)*(brow+age*.32);
      }
      crease+=ridge(x-4.-.013*(y-9.)*(y-9.),.87)*ridge(y-15.,9.)*(frown+age*.17);
      float crow=x-43.;
      crease+=(ridge(y+.41*crow+2.,.52)+ridge(y+.13*crow,.43)+ridge(y-.23*crow-1.,.45))
        *ridge(crow-8.,6.)*(squint+.37*age);
      crease+=ridge(x-15.+(y+35.)*.54,.89)*ridge(y+49.,16.)*(smile+sneer*.36+age*.22);
      crease*=faceMask;
      diffuseColor.rgb*=1.-min(.27,.19*crease);
      roughnessFactor=clamp(roughnessFactor+.024*crease,.28,.86);
      // Smooth wet line below the cornea, aligned to the lower lid channel.
      film=max(film,smoothstep(.46,.94,film)*faceMask);
      roughnessFactor=mix(roughnessFactor,.235,.67*film);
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
      normal=normalize(normal+vec3(slope,0.)*.065);`)
    .replace('#include <opaque_fragment>',`
      vec3 eyeReflection=reflect(-geometryViewDir,normal);
      float lidGleam=pow(max(.0,dot(eyeReflection,normalize(vec3(.24,.51,.92)))),17.);
      outgoingLight+=living*(reflectedLight.indirectDiffuse*(.155+.14*socket)+
        irradiance*film*(.003+.022*lidGleam));
      #ifdef USE_MAP
        // Oral lining receives mainly light scattered through the lips.
        float inner=smoothstep(.89,.898,vMapUv.y)*step(.64,vMapUv.x);
        float dark=1.-smoothstep(.04,.14,diffuseColor.r);
        float cavity=max(inner,dark*ridge(y+64.,16.)*ridge(x,25.))*portraitSkin;
        outgoingLight=mix(outgoingLight,.52*(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse),cavity);
      #endif
      #include <opaque_fragment>`)
}

export function skinMaterial({maps={},tone=0xffffff,quality='high'}={}){
  const high=quality==='cinema'||quality==='high'
  const m=new T.MeshPhysicalMaterial({color:tone,map:maps.map||maps.color||maps.baseColor||null,
    normalMap:high?(maps.normalMap||maps.normal||null):null,
    roughnessMap:quality==='low'?null:(maps.roughnessMap||maps.rough||null),
    metalness:0,specularIntensity:.51,ior:1.4})
  m.roughness=m.roughnessMap?1:.59
  m.normalScale.setScalar(.73)
  const folds=m.userData.folds=new Float32Array(10),variation=m.userData.variation=new Float32Array(4)
  if(quality!=='low'){
    m.onBeforeCompile=shader=>light(shader,folds,variation,['Head','Scalp','Neck'].includes(maps.name))
    m.customProgramCacheKey=()=>'photographic-skin-v3'
  }
  return m
}

export function eyeMaterial(map){
  const m=new T.MeshPhysicalMaterial({map,roughness:.145,specularIntensity:.66,ior:1.376})
  const lid=m.userData.lid=new T.Vector2(),up=m.userData.up=new T.Vector3(0,1,0)
  m.onBeforeCompile=s=>{
    s.uniforms.lidUp={value:up};s.uniforms.closure={value:lid}
    s.vertexShader='varying float eyeSide;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      eyeSide=step(0.,position.x);`)
    s.fragmentShader='uniform vec3 lidUp; uniform vec2 closure; varying float eyeSide;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        vec3 V=normalize(vViewPosition);
        vec3 N=normalize(vNormal);
        vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
        vec2 ux=dFdx(vMapUv),uy=dFdy(vMapUv);
        vec3 T=normalize(cross(dy,N)*ux.x+cross(N,dx)*uy.x);
        vec3 B=normalize(cross(dy,N)*ux.y+cross(N,dx)*uy.y);
        vec2 uv=vMapUv-.5, radial=uv*vec2(2.,1.);
        float radius=length(radial);
        float depth=1.-smoothstep(.088,.129,radius);
        vec2 slope=vec2(dot(T,V),dot(B,V))+2.6*radial*max(dot(N,V),0.);
        vec2 refracted=uv-.015*depth*vec2(slope.x,2.*slope.y);
        vec3 pigment=texture2D(map,refracted+.5).rgb;
        float height=dot(N,lidUp);
        float blink=mix(closure.x,closure.y,eyeSide);
        float lid=1.-.72*smoothstep(-.095,.32,height+.42*blink);
        float corner=1.-.64*smoothstep(.099,.275,radius);
        pigment*=1.+.43*depth*smoothstep(.01,.42,-height);
        diffuseColor.rgb*=pigment*lid*corner*mix(.84,1.15,depth);`)
      .replace('#include <opaque_fragment>',`
        vec3 ray=inverseTransformDirection(reflect(-V,normal),viewMatrix);
        // A pair of window reflections on the wet cornea. Keep the small
        // highlights resolvable when the iris covers only a handful of pixels.
        vec2 r=ray.xy;
        float sky=smoothstep(-.13,.73,ray.y);
        vec2 dist=abs(r-vec2(.222,.233));
        float spill=exp(-dot(dist,dist)*24.);
        float bounce=exp(-31.*dot(r-vec2(-.35,.145),r-vec2(-.35,.145)));
        float aa=clamp(length(fwidth(r)),.006,.14);
        float pane=1.-smoothstep(.082-aa*.55,.082+aa*.55,max(dist.x,dist.y*1.27));
        float spot=1.-smoothstep(.033-aa*.42,.033+aa*.42,length(r+vec2(.255,-.185)));
        float room=clamp(dot(irradiance+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.004)),
          vec3(.24,.59,.17)),0.,1.35);
        outgoingLight+=room*mix(lid,1.,.37)*(.014*sky+.045*spill+.018*bounce+.88*pane+.39*spot);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>'wet-eye-v2'
  return m
}
