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

function light(shader,folds,identity,portrait){
  if(portrait)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>',diffuseProbe)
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
      float faceMask=smoothstep(80.,125.,skinRest.z)*smoothstep(-115.,-88.,y);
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
      crease*=faceMask;
      diffuseColor.rgb*=1.-living*age*(.13*socket+.07*cheekArea);
      diffuseColor.rgb*=1.-min(.27,.19*crease);
      roughnessFactor=clamp(roughnessFactor+.024*crease,.28,.86);
      // Smooth wet line below the cornea, aligned to the lower lid channel.
      film=max(film,smoothstep(.46,.94,film)*faceMask);
      roughnessFactor=mix(roughnessFactor,.34,.51*film);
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
      float vermilion=living*ridge(y+64.,12.)*ridge(x,27.);
      // Clamp the reflected window on the rolled wet edge. Adjacent lip
      // triangles can face almost opposite directions at the line of contact.
      vec3 glossy=reflectedLight.indirectSpecular+reflectedLight.directSpecular;
      outgoingLight-=min(outgoingLight,glossy*glossy/(glossy+vec3(.078)))*min(1.,vermilion*1.7);
      outgoingLight+=living*(reflectedLight.indirectDiffuse*(.155+.14*socket)+
        irradiance*film*(.003+.022*lidGleam));
      // The cheek pad diffuses the grazing key over the lower cheek.
      float pad=living*ridge(x-38.,17.)*ridge(y+51.,28.)*(1.-film);
      outgoingLight+=reflectedLight.indirectDiffuse*pad*.155;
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
      coverage*=smoothstep(52.,81.,skinRest.z)*(1.-smoothstep(105.,118.,-y))*(1.-smoothstep(.035,.34,film));
      vec3 strand=mix(skinRest,growth,.72);
      float arc=strand.x+sign(strand.x)*.8*max(0.,129.-strand.z);
      vec2 field=vec2(arc,-strand.y+.42*max(0.,135.-strand.z));
      float hairs=mix(texture2D(follicles,vec2(field.x-.17*field.y,field.y)/32.).r,
        texture2D(follicles,vec2(field.x-.63*field.y,field.y)/29.).r,whiskers);
      float grey=smoothstep(.51,1.,variation.x)*smoothstep(9.,45.,x);
      diffuseColor.rgb*=1.-min(.84,coverage*hairs*(1.04+.37*variation.z)*(1.-.62*grey));
      diffuseColor.rgb+=vec3(.19,.18,.16)*coverage*hairs*grey;
      float density=dot`)
}

export function skinMaterial({maps={},tone=0xffffff,quality='high',role,stubble}={}){
  const high=quality==='cinema'||quality==='high'
  const m=new T.MeshPhysicalMaterial({color:tone,map:maps.map||maps.color||maps.baseColor||null,
    normalMap:high?(maps.normalMap||maps.normal||null):null,
    roughnessMap:quality==='low'?null:(maps.roughnessMap||maps.rough||null),
    metalness:0,specularIntensity:.51,ior:1.4})
  m.roughness=m.roughnessMap?1:.59
  // The body maps store neutral reflectance at sRGB 212. Restore that
  // midtone before applying the host's colour in linear space.
  if(m.map&&(role==='arms'||role==='collarskin'))m.color.multiplyScalar(.96/.6584)
  if(m.map&&role==='nails')m.color.multiplyScalar(1/.6584).lerp(new T.Color(0xffe3da),.18)
  m.normalScale.setScalar(.73)
  const folds=m.userData.folds=new Float32Array(10),variation=m.userData.variation=new Float32Array(4)
  if(quality!=='low'){
    const portrait=['Head','Scalp','Neck'].includes(maps.name)
    m.onBeforeCompile=shader=>{
      light(shader,folds,variation,portrait)
      if(stubble)follicles(shader,stubble)
    }
    m.customProgramCacheKey=()=>'photographic-skin-v5-'+portrait+'-'+!!stubble
  }
  return m
}

export function eyeMaterial(map){
  const m=new T.MeshPhysicalMaterial({map,roughness:.145,specularIntensity:.66,ior:1.376})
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
        float lid=1.-.75*smoothstep(-.041,.34,height+.47*blink);
        float corner=1.-.56*smoothstep(.135,.29,radius);
        pigment*=1.+.53*depth*smoothstep(.01,.42,-height);
        float canthus=smoothstep(.212,.307,radial.x*mix(1.,-1.,eyeSide));
        pigment=mix(pigment,vec3(.51,.205,.166),.74*canthus);
        diffuseColor.rgb*=pigment*lid*corner*mix(.92,1.15,depth);`)
      .replace('#include <opaque_fragment>',`
        // The direct disc is reflected by a small wet surface. Keep its
        // halo below the window reflection at close viewing distances.
        vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        outgoingLight-=spec*spec/(spec+vec3(.108));
        vec3 ray=inverseTransformDirection(reflect(-V,normal),viewMatrix);
        // A pair of window reflections on the wet cornea. Keep the small
        // highlights resolvable when the iris covers only a handful of pixels.
        vec2 r=ray.xy;
        float sky=smoothstep(-.13,.73,ray.y);
        vec2 dist=abs(r-vec2(.222,.233));
        float spill=exp(-dot(dist,dist)*24.);
        float bounce=exp(-31.*dot(r-vec2(-.35,.145),r-vec2(-.35,.145)));
        float aa=clamp(length(fwidth(r)),.006,.14);
        float pane=1.-smoothstep(.043-aa*.5,.043+aa*.5,max(dist.x,dist.y*1.27));
        float spot=1.-smoothstep(.018-aa*.42,.018+aa*.42,length(r+vec2(.255,-.185)));
        float room=clamp(dot(irradiance+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.004)),
          vec3(.24,.59,.17)),0.,1.35);
        float meniscus=1.-smoothstep(.008,.035,abs(height+.287-.9*radial.x*radial.x));
        // The shared light rig supplies the window and lamp here. The
        // opposite glass wall also reflects sky when facing into the room.
        vec3 baseEye=outgoingLight;
        outgoingLight+=room*mix(lid,1.,.37)*(.006*sky+.024*spill+.011*bounce+.69*pane+.32*spot);
        vec3 reflection=max(vec3(0.),outgoingLight-baseEye);
        float filled=clamp(length(reflection),0.,1.);
        float skyPane=(1.-smoothstep(.055-aa*.48,.055+aa*.48,
          length(r-vec2(.194,.172))))*smoothstep(.4,.87,-ray.z);
        float glint=room*mix(lid,1.,.48)*(.047*meniscus*(1.-blink)+1.03*skyPane);
        outgoingLight=baseEye+reflection*mix(.27,.45,filled)+vec3(glint);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>'wet-eye-v3'
  return m
}
