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

function light(shader,folds,identity,portrait,grain,windowAxis){
  if(portrait)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_maps>',diffuseProbe)
  shader.uniforms.portraitSkin={value:portrait?1:0}
  shader.uniforms.windowAxis={value:windowAxis}
  shader.uniforms.expression={value:folds}
  if(grain){
    shader.uniforms.poreMap={value:grain}
    shader.fragmentShader='#define PORE_DETAIL\nuniform sampler2D poreMap;\n'+shader.fragmentShader
  }
  shader.uniforms.variation={value:identity}
  shader.vertexShader='varying vec3 skinRest; varying vec3 localKey; uniform vec3 windowAxis;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    skinRest=position*1000.-vec3(0.,1600.,0.);
    localKey=windowAxis*mat3(modelMatrix);
    #ifdef USE_SKINNING
      localKey=localKey*mat3(skinMatrix);
    #endif
    localKey=normalize(localKey);`)
  shader.fragmentShader=`
    varying vec3 skinRest;
    varying vec3 localKey;
    uniform vec2 expression[6];
    uniform vec4 variation;
    uniform float portraitSkin;
    uniform vec3 windowAxis;
    vec3 skinBroad;
    float skinCurve,skinThin,film;
    float ridge(float t,float w){return exp2(-t*t/(w*w));}
    // A short ray in bind space puts the soft penumbra on the unlit
    // side even when the head turns across the room's window.
    float shelterOf(vec3 center,vec3 radius){
      vec3 p=(center-skinRest)/radius;
      vec3 d=normalize(localKey/radius);
      float along=max(0.,dot(p,d));
      vec3 miss=p-along*d;
      return smoothstep(.05,1.1,along)*(1.-smoothstep(.42,2.45,dot(miss,miss)));
    }
  `+shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',keyLight)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      film=0.;skinThin=0.;
      float cavityDepth=0.;
      #ifdef USE_ROUGHNESSMAP
        film=texelRoughness.r;
        skinThin=texelRoughness.b;
        cavityDepth=texelRoughness.a*portraitSkin;
      #endif
      float x=abs(skinRest.x),y=skinRest.y;
      float left=smoothstep(-3.,3.,skinRest.x);
      float faceMask=smoothstep(72.,113.,skinRest.z)*smoothstep(-119.,-94.,y);
      float age=variation.x;
      float living=portraitSkin*faceMask;
      float cheekArea=ridge(y+23.,20.)*ridge(x-39.,19.);
      float rose=.75*ridge(y+24.,18.)*ridge(x-35.,21.)*max(0.,variation.w);
      float fineSkin=living*max(0.,variation.w)*(1.-film)
        *max(ridge(x-39.,25.)*ridge(y+38.,34.),ridge(x,29.)*ridge(y+90.,18.));
      float socket=ridge(y+2.,11.)*ridge(x-29.,20.);
      // The colour plates are already occluded at the sockets. Compensate
      // the soft fill there without introducing radiance in an unlit room.
      diffuseColor.rgb*=1.+living*(vec3(.40,.285,.183)+cheekArea*vec3(.013,-.059,-.039)
        +socket*vec3(.22,.18,.13)+film*vec3(.12,.11,.12)+rose*vec3(.045,-.062,-.121));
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
        float amount=mix(.42,.94,living)*(1.-.45*socket)*(1.-.47*fineSkin);
        detailSlope=(fine.rg+.34*broad.rg)*amount;
        pore=(fine.b+.51*broad.b)*amount;
        diffuseColor.rgb*=1.+.30*pore;
        roughnessFactor-=.14*pore;
      #endif
      float closeUp=1.-smoothstep(.24,.89,length(fwidth(skinRest)));
      float groove=sin(3.15*skinRest.x+.73*sin(.36*y+.39*skinRest.x)+.18*y);
      detailSlope.x+=.31*groove*lipWet*closeUp;
      float lidArc=sqrt(max(0.,1.-pow(min(abs(x-30.)/16.,.999),2.)));
      float roll=ridge(y-2.1-5.8*lidArc,1.07)*ridge(x-30.,14.);
      float lower=ridge(y+3.2+3.7*lidArc,1.34)*ridge(x-30.,13.);
      float trough=ridge(y+10.8-.016*(x-29.)*(x-29.),1.14)*ridge(x-26.,11.);
      float socketShade=.14*roll+.24*lower+.027*socket+.17*trough;
      // Soft orbital roll and warm shadow of the infraorbital fold.
      float pouch=ridge(y+7.1-.016*(x-30.)*(x-30.),2.48)*ridge(x-29.,14.);
      float shadowArc=ridge(y+10.6-.016*(x-30.)*(x-30.),2.61)*ridge(x-27.,14.);
      diffuseColor.rgb*=1.+living*(pouch*vec3(.038,-.017,-.045)-
        shadowArc*vec3(.056,.128,.147));
      float supra=ridge(y-7.2+.016*(x-31.)*(x-31.)-.089*(x-31.),.76)*ridge(x-29.,13.);
      socketShade+=supra*.54;
      float lowerFold=ridge(y+9.2-.018*(x-30.)*(x-30.),.57)*ridge(x-29.,15.);
      socketShade+=lowerFold*(.07+.14*smile+.07*age);
      float lowerLine=ridge(y+1.8+3.04*lidArc-.054*(x-30.),.61)*ridge(x-30.,15.);
      float unpainted=living*max(variation.w,0.);
      // A soft occlusion band sits under the lash roots. It follows the
      // lid on closure and carries no coloured cosmetic pigment.
      float tarsal=ridge(y-1.15-4.13*lidArc-.057*(x-30.),1.31)*ridge(x-31.,17.);
      float contactArc=ridge(y+3.16-.012*(x-29.)*(x-29.)-.054*(x-29.),1.46)*ridge(x-30.,19.);
      diffuseColor.rgb*=1.-unpainted*(.14*tarsal+.085*lower+contactArc*vec3(.16,.215,.22));
      diffuseColor.rgb*=1.-living*lowerLine*mix(vec3(.36,.40,.43),vec3(.15,.19,.20),unpainted);
      float forehead=smoothstep(15.,31.,y)*ridge(x,46.);
      diffuseColor.rgb*=1.+forehead*living*vec3(.25,.24,.15);
      diffuseColor.rgb*=1.-living*socketShade*mix(vec3(.77,1.,1.),vec3(.57),unpainted);
      // Soft contact between the nose wing and the upper cheek.
      float canthal=ridge(x-16.6,2.7)*ridge(y+1.5,1.25)*living;
      float wetRim=ridge(y+1.65+2.86*lidArc-.056*(x-30.),.36)*ridge(x-29.,13.)*living;
      diffuseColor.rgb*=1.-canthal*vec3(.04,.25,.21);
      float wing=ridge(x-15.+.25*(y+40.),1.78)*ridge(y+39.,5.);
      diffuseColor.rgb*=1.-living*wing*.11;
      if(y>18.){
        float a=y-.004*x*x-.8*sin(x*.19);
        crease=(ridge(a-26.,.62)+.84*ridge(a-33.,.66)+.54*ridge(a-40.,.52))*ridge(x,36.)*(brow+age*.66);
      }
      crease+=ridge(x-4.-.013*(y-9.)*(y-9.),1.08)*ridge(y-15.,9.)*(1.39*frown+age*.17);
      float crow=x-43.;
      crease+=(ridge(y+.41*crow+2.,.52)+ridge(y+.13*crow,.43)+ridge(y-.23*crow-1.,.45))
        *ridge(crow-8.,6.)*(squint+.78*age);
      // Let the furrow die into the cheek about 8 mm above the corner.
      float foldEnd=smoothstep(7.8,14.,y+61.8);
      crease+=ridge(x-15.+(y+35.)*.54,2.24)*ridge(y+46.,13.)*(.21*smile*foldEnd+sneer*.36+age*.22);
      float bag=y+9.4-.019*(x-29.)*(x-29.);
        crease+=age*ridge(x-29.,12.)*(.65*ridge(bag,.76)+.43*ridge(bag+2.,.65));
        float fold=x-24.+.29*(y+64.)+.009*(y+64.)*(y+64.);
        crease+=age*age*(.63*ridge(fold,1.55)*ridge(y+74.,12.)
          +.65*ridge(x-26.+.34*(y+55.),1.68)*ridge(y+54.,14.));
      crease+=sneer*ridge(x-9.,8.)*(ridge(y+26.-.29*x,.62)+.69*ridge(y+30.-.34*x,.45));
      crease+=chin*ridge(x,16.)*(.83*ridge(y+78.-.006*x*x,.92)
        +.31*ridge(y+86.+1.1*sin(x*.64),.82));
      crease*=faceMask;
      crease*=portraitSkin;
      diffuseColor.rgb*=1.-living*age*(.13*socket+.07*cheekArea);
      diffuseColor.rgb*=1.-min(.27,.19*crease);
      roughnessFactor=clamp(roughnessFactor+.024*crease,.28,.86);
      // Smooth wet line below the cornea, aligned to the lower lid channel.
      film=max(film,smoothstep(.46,.94,film)*faceMask);
      roughnessFactor=mix(roughnessFactor,.30,.57*film);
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
      normal=normalize(mix(normal,skinBroad,.51*fineSkin));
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
      // Light scattered through the lower lip softens the wet seam.
      // The deeper mouth lining remains in shadow when the lips part.
      float lipContact=ridge(y+60.3-.0025*x*x,3.85)*ridge(x,30.)
        *smoothstep(119.,133.,skinRest.z)*unpainted;
      outgoingLight+=lipContact*(.38*reflectedLight.indirectDiffuse
        +irradiance*vec3(.018,.008,.006))*(1.-cavityDepth);
      // Clamp the reflected window on the rolled wet edge. Adjacent lip
      // triangles can face almost opposite directions at the line of contact.
      vec3 glossy=reflectedLight.indirectSpecular+reflectedLight.directSpecular;
      outgoingLight-=min(outgoingLight,glossy*glossy/(glossy+vec3(.053)))*min(1.,vermilion*2.1);
      outgoingLight+=living*(reflectedLight.indirectDiffuse*(.052+.061*socket)+
        irradiance*film*(.003+.032*lidGleam));
      // The cheek pad diffuses the grazing key over the lower cheek.
      float dimpleShade=ridge(x-29.,4.5)*ridge(y+59.,5.);
      float smileArc=ridge(x-18.+.48*(y+37.),4.2)*ridge(y+47.,14.)*foldEnd;
      float rollLight=ridge(x-22.+.48*(y+37.),4.8)*ridge(y+48.,16.);
      outgoingLight+=reflectedLight.indirectDiffuse*living*rollLight*(.06+.21*smile);
      float malar=max(0.,variation.w);
      float foldTone=mix(1.,smile,malar);
      outgoingLight*=1.-living*(.035*dimpleShade*foldTone+(.034*foldTone+.056*smile)*smileArc);
      // Scattered light in the shallow dimple comes from the adjoining
      // cheek. Avoid multiplying the normal shadow by the old depression.
      float softCorner=smile*living*max(0.,variation.w)*ridge(x-30.,6.5)*ridge(y+58.,7.);
      float lipTurn=unpainted*ridge(x-23.,5.4)*ridge(y+60.,3.8);
      outgoingLight+=lipTurn*(.25*reflectedLight.indirectDiffuse
        +irradiance*vec3(.017,.008,.005))*(1.-cavityDepth);
      outgoingLight+=softCorner*reflectedLight.indirectDiffuse*.46;
      float pad=living*ridge(x-38.,17.)*ridge(y+51.,28.)*(1.-film);
      float cheekLift=ridge(x-38.,18.)*ridge(y+21.,12.);
      float hollow=ridge(x-48.,17.)*ridge(y+51.,18.);
      float cheekPlane=mix(1.,.91+.09*smile,malar);
      outgoingLight*=1.+living*((.14*cheekPlane+.19*smile)*cheekLift-(.10*cheekPlane+.08*smile)*hollow);
      outgoingLight+=reflectedLight.indirectDiffuse*pad*(.092+.14*smile);
      // Broad warm return from the high cheek under the outer lid.
      float cheekRoll=ridge(x-34.,16.)*ridge(y+17.,9.);
      outgoingLight+=unpainted*(cheekLift*reflectedLight.indirectDiffuse*vec3(.20,.083,.056)
        +cheekRoll*reflectedLight.directDiffuse*vec3(.15,.055,.043));
      // Round the cheekbone into the lateral face without cutting a line
      // into the skin near the corner of the mouth.
      outgoingLight*=1.-.073*unpainted*ridge(x-47.,14.)*ridge(y+40.,11.);
      // Resolve the broad skylight as a soft source even if the local
      // probe has been filtered down to a few diffuse texels. Its energy
      // and colour still fall with the illumination at this particular face.
      vec3 skyAxis=transformDirection(windowAxis,viewMatrix);
      vec3 halfSky=normalize(skyAxis+geometryViewDir);
      float lift=clamp(dot(normal,halfSky),0.,1.);
      float facingSky=dot(skinBroad,skyAxis);
      vec3 available=clamp(irradiance*.31+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.04)),0.,1.4);
      float wetHighlight=pow(lift,110.)*.05+pow(lift,27.)*.007;
      float glossNoise=clamp(1.+1.12*pore,.4,1.5);
      float faceSheen=pow(lift,37.)*(.067+.106*ridge(x,13.)+.105*cheekArea)*(1.-vermilion);
      outgoingLight+=available*living*(faceSheen*glossNoise+wetHighlight*film);
      // Redistribute the broad probe into a window and a diffuse fill.
      // Only the available indirect energy is used. Direct sun, lamps and
      // the occlusion of those lights remain in the room lighting pass.
      float softKey=clamp((facingSky+.22)/1.22,0.,1.);
      vec3 fill=reflectedLight.indirectDiffuse;
      float neckLine=ridge(y+157.,55.)*ridge(x,78.)*smoothstep(-12.,42.,skinRest.z);
      float faceArea=portraitSkin*smoothstep(-125.,-84.,y);
      float bounced=softKey*softKey*(1.73-.43*softKey);
      float bridgeZ=163.-4.*variation.w;
      float noseShadow=shelterOf(vec3(0.,-36.,bridgeZ-5.),vec3(11.,8.,10.))
        *ridge(y+42.,9.)*ridge(x,15.);
      float shelter=socket*.16+ridge(y+46.,4.)*ridge(x,13.)*.17
        +ridge(y+76.,4.)*ridge(x,17.)*.27+.28*noseShadow;
      float fringe=smoothstep(48.,66.,y+.004*x*x);
      float occlusion=living*shelter+faceArea*fringe*.23;
      outgoingLight+=fill*faceArea*((1.72*bounced-.65)*(1.-.48*occlusion)-occlusion);
      outgoingLight*=1.-.37*cavityDepth;
      float lowLight=1.-smoothstep(.37,.99,dot(available,vec3(.21,.69,.1)));
      float throatBounce=1.+lowLight*(1.-.6*variation.w);
      // Skin under the jaw receives a broad bounce from the chest. The
      // taller cut on the longer neck exposes more of the shaded underside.
      float shortCut=max(0.,-variation.w);
      throatBounce*=1.-.72*shortCut*smoothstep(123.,141.,-y);
      outgoingLight+=fill*neckLine*vec3(1.10,1.19,.98)*(.67+.65*softKey)*throatBounce;
      outgoingLight+=available*skinThin*portraitSkin*vec3(.115,.023,.011)
        *(.35+.65*max(0.,-facingSky));
      outgoingLight+=reflectedLight.indirectDiffuse*living*vec3(.25,.12,.061)
        *pow(1.-max(0.,dot(normal,geometryViewDir)),2.);
      // A broad oil lobe and a narrow wet lip edge use the actual probe.
      // Keep the irregular reflection broken up by the vermilion grooves.
      // Break the film up at the roots and leave one small pool at the duct.
      float shineLine=wetRim*(.56+.21*sin(1.73*x)+.18*sin(3.84*x));
      outgoingLight+=available*(shineLine*.054+canthal*.073)*film;
      // The rolled edge turns away from the key just below the tear film.
      // The lower roll picks up a little light returning from the cheek.
      float lidContact=unpainted*ridge(y+3.25-.012*(x-29.)*(x-29.)-.054*(x-29.),.91);
      float lidRoll=ridge(y+4.85-.014*(x-29.)*(x-29.)-.067*(x-29.),1.13);
      outgoingLight*=1.-unpainted*lidRoll*ridge(x-30.,15.)*vec3(.058,.093,.11);
      // A soft translucent margin between the tear trough and the cornea.
      float waterLine=ridge(y+3.53-.012*(x-29.)*(x-29.)-.059*(x-29.),.51)*ridge(x-30.,14.);
      outgoingLight+=unpainted*waterLine*available*vec3(.075,.040,.032);
      outgoingLight+=lidContact*ridge(x-30.,17.)*(.069*fill+.013*available*vec3(1.,.46,.35));
      float lipBand=ridge(y+68.+.42*sin(1.4*x),1.63)*ridge(x,11.)*living;
      vec3 reflected=reflect(-geometryViewDir,normal);
      float glimmer=pow(clamp(dot(reflected,normalize(vec3(-.24,.53,.97))),0.,1.),12.);
      outgoingLight+=available*lipBand*film*(.008+.059*glimmer)*max(.1,.46+groove*.64+2.3*pore);
      float oil=living*ridge(y+25.,34.)*ridge(x,15.);
      float skinFacing=clamp(dot(normal,geometryViewDir),0.,1.);
      float grazing=pow(1.-skinFacing,3.);
      // The lower jaw shelters the upper throat from the diffuse sky.
      // Use the same bind coordinates on both sides of the neck ring.
      float underJaw=ridge(y+112.,11.)*ridge(x,54.)*smoothstep(8.,52.,skinRest.z)
        *(1.-smoothstep(79.,119.,skinRest.z));
      float chinShadow=shelterOf(vec3(0.,-81.,107.),vec3(52.,32.,44.))
        *smoothstep(96.,113.,-y)*smoothstep(12.,50.,skinRest.z)*(1.-smoothstep(116.,148.,-y));
      outgoingLight+=glossy*(.41*oil+.045*lipWet)+fill*grazing*.135;
      outgoingLight*=1.-min(.58,.41*underJaw+.28*chinShadow)*vec3(.91,1.,1.04);
      float reflectedChest=shortCut*ridge(y+124.,13.4)*ridge(x,42.)*ridge(skinRest.z-80.,21.);
      outgoingLight+=reflectedChest*fill*vec3(.83,.94,1.02);
      // Avoid adding a second bounce where a lamp already reaches the throat.
      float litThroat=smoothstep(.19,.60,dot(outgoingLight,vec3(.21,.69,.10)));
      float collar=shortCut*ridge(y+132.,15.)*ridge(x,51.)*ridge(skinRest.z-78.,35.);
      outgoingLight*=1.-.29*litThroat*collar;
      // From the mastoid to the sternum, only the slope of the two
      // tendons catches the side light. Continue over the shared ring.
      float throat=portraitSkin*smoothstep(91.,119.,-y)*(1.-smoothstep(164.,195.,-y))
        *smoothstep(18.,60.,skinRest.z)*(1.-smoothstep(89.,119.,skinRest.z));
      float tendon=x-37.-.35*(y+111.);
      float sternum=ridge(y+173.,12.)*ridge(x,16.);
      float larynx=ridge(y+135.,9.)*ridge(x,10.);
      float reliefLight=(ridge(tendon+4.,6.)-ridge(tendon-4.,6.))*sign(skinRest.x)*localKey.x;
      outgoingLight*=1.+throat*(.106*reliefLight-.095*sternum
        +(.045+.043*shortCut)*(larynx-ridge(y+144.,7.)*ridge(x,11.)));
      // The short cut leaves the lateral forehead and upper cheeks
      // exposed. Avoid doubling warm transmitted light at this angle.
      float sideWash=shortCut*portraitSkin*smoothstep(54.,95.,skinRest.z)*ridge(x-50.,17.)
        *(ridge(y-42.,20.)+ridge(y+30.,17.));
      outgoingLight*=1.+sideWash*vec3(-.123,.059,.155);
      outgoingLight+=fill*sideWash*(1.-softKey)*vec3(.054,.079,.122);
      float beardBed=portraitSkin*shortCut*ridge(x,30.)*ridge(y+95.,13.)*smoothstep(88.,131.,skinRest.z);
      outgoingLight*=1.-beardBed*vec3(.36,.41,.45);
      // The room raises camera exposure when the sky fades. As the
      // pendant takes over, retain contrast and limit the broad warm wash.
      #if NUM_HEMI_LIGHTS > 0
        float skyLevel=dot(hemisphereLights[0].skyColor,vec3(.21,.69,.10));
        float lampShare=1.-smoothstep(.16,.59,skyLevel);
        float keyBalance=.69+.54*bounced;
        vec3 adaptation=mix(vec3(.68,.71,.65),vec3(.53,.61,.54),faceArea);
        adaptation+=neckLine*vec3(.022,.095,.096);
        adaptation+=beardBed*vec3(-.072,.008,.061);
        adaptation+=living*vec3(-.012,-.018,.026);
        // Preserve the cooler surface reflection over warm, thin skin.
        adaptation+=living*ridge(x,14.)*ridge(y+33.,13.)*vec3(.004,.009,.061);
        outgoingLight*=mix(vec3(1.),adaptation*mix(1.,keyBalance,faceArea),lampShare);
        // When the pendant is overhead the rolled lower lip reflects
        // light into the upper rim. Keep the contact itself visible.
        float upperRim=max(0.,variation.w)*living*ridge(y+60.4-.0031*x*x,4.15)
          *(1.-smoothstep(19.,27.,x))*smoothstep(121.,131.,skinRest.z);
        float shaded=1.-smoothstep(.025,.16,dot(outgoingLight,vec3(.21,.69,.10)));
        outgoingLight+=upperRim*shaded*lampShare*(.72*fill
          +available*diffuseColor.rgb*vec3(.435,.325,.262));
        // The cheek pad also returns light into the hollow above the corner.
        float jawBounce=max(0.,variation.w)*living*ridge(x-35.,14.)*ridge(y+54.,9.)
          *smoothstep(21.,30.,x)*(1.-film);
        float dim=1.-smoothstep(.045,.27,dot(outgoingLight,vec3(.21,.69,.10)));
        outgoingLight+=jawBounce*dim*lampShare*(.87*fill
          +available*diffuseColor.rgb*vec3(.44,.37,.31));
        // The underside of the columella picks up the warmer return
        // from the philtrum while the recessed nostrils remain in shade.
        float septum=living*ridge(x,7.)*ridge(y+44.,5.5)*smoothstep(119.,135.,skinRest.z);
        outgoingLight+=septum*lampShare*dim*(.68*fill+.36*available*diffuseColor.rgb);
      #endif
      outgoingLight+=irradiance*lipWet*lidGleam*(.002+.014*closeUp*(.5+.5*groove));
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
      float jawHair=smoothstep(22.,36.,x)*smoothstep(76.-.61*x,90.-.61*x,-y);
      jawHair=max(jawHair,smoothstep(81.-.23*x,89.-.23*x,-y));
      float whiskers=ridge(y+51.8+.29*x,5.2)*smoothstep(1.,7.,x)*(1.-smoothstep(22.,32.,x));
      float tuft=ridge(y+78.,5.2)*ridge(x,10.);
      float coverage=max(max(whiskers,tuft),jawHair);
      coverage*=smoothstep(52.,81.,skinRest.z)*(1.-smoothstep(93.,118.,-y))*(1.-smoothstep(.035,.34,film));
      vec3 strand=mix(skinRest,growth,.72);
      float arc=strand.x+sign(strand.x)*.8*max(0.,129.-strand.z);
      vec2 field=vec2(arc,-.79*strand.y+.38*max(0.,135.-strand.z));
      float hairs=mix(texture2D(follicles,vec2(field.x-.17*field.y,field.y)/32.).r,
        texture2D(follicles,vec2(field.x-.63*field.y,field.y)/29.).r,whiskers);
      // A second layer follows the two halves of the upper lip. Spacing
      // opens up at the philtrum, revealing skin between the hair roots.
      vec2 tuftUV=vec2(abs(strand.x)+.57*strand.y,.72*strand.y);
      float topLayer=texture2D(follicles,tuftUV/41.+.29).r;
      hairs=max(hairs,1.57*topLayer*whiskers);
      diffuseColor.rgb*=1.-.16*whiskers*coverage;
      float grey=smoothstep(.51,1.,variation.x)*smoothstep(9.,45.,x);
      float strandCover=min(.91,coverage*hairs*(.75+.14*whiskers+.32*variation.z)*(1.-.62*grey));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.024,.016,.011),strandCover);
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
  const windowAxis=m.userData.windowAxis=new T.Vector3(-.86,.53,-.66).normalize()
  const palette=portrait?(m.userData.makeup=new Float32Array(12)):null
  if(quality!=='low'){
    const grain=quality==='high'||quality==='cinema'?microrelief(m):null
    m.onBeforeCompile=shader=>{
      light(shader,folds,variation,portrait,grain,windowAxis)
      if(stubble)follicles(shader,stubble)
      if(palette){
        shader.uniforms.makeup={value:palette}
        shader.fragmentShader='uniform vec4 makeup[3];\n'+shader.fragmentShader
          .replace('float lipWet=lipBed*film;',`
            float lipWet=lipBed*film;
            // The wet border and the lid fold move with the painted skin.
            // Mix before lighting to retain pores, lip grooves and shadows.
            float lipstick=smoothstep(.055,.34,film)*ridge(y+64.,12.)*living*(1.-smoothstep(20.,28.,x));
            float shadow=ridge(y-6.+.014*(x-30.)*(x-30.),3.8)*ridge(x-33.,12.)*living;
            diffuseColor.rgb=mix(diffuseColor.rgb,makeup[0].rgb,.72*lipstick*makeup[0].a);
            diffuseColor.rgb=mix(diffuseColor.rgb,makeup[1].rgb,.28*cheekArea*living*makeup[1].a);
            diffuseColor.rgb=mix(diffuseColor.rgb,makeup[2].rgb,.56*shadow*makeup[2].a);`)
      }
    }
    m.customProgramCacheKey=()=>'photographic-skin-v7-'+portrait+'-'+!!stubble+'-'+!!grain
  }
  return m
}

export function eyeMaterial(map,nia=false){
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
        // The centre of the iris atlas is on the bone's optical axis.
        vec2 uv=vMapUv-.5, radial=uv*vec2(2.,1.);
        float radius=length(radial);
        float depth=1.-smoothstep(.088,.132,radius*irisScale);
        vec2 slope=vec2(dot(T,V),dot(B,V))+2.6*radial*max(dot(N,V),0.);
        vec2 refracted=irisScale*(uv-.015*depth*vec2(slope.x,2.*slope.y));
        vec3 pigment=texture2D(map,refracted+.5).rgb;
        float height=dot(N,lidUp);
        float blink=mix(closure.x,closure.y,eyeSide);
        float top=height+.11*pow(abs(radial.x)/.22,2.);
        float lid=1.-.66*smoothstep(-.10,.34,top+.47*blink);
        lid*=1.-.29*smoothstep(.14,.37,-height);
        float corner=1.-${nia?'.55':'.68'}*smoothstep(.127,.275,radius);
        ${nia?`
        // The outer canthus shelters the sclera even at full aperture.
        // Shade the globe before adding the moving tear-film reflection.
        float endShade=smoothstep(.09,.237,abs(radial.x));
        float rimShade=smoothstep(.065,.34,-height);
        lid*=1.-.045*endShade-.025*rimShade;
        // The translucent limbus crosses the refracted edge of the iris.
        // Blur in radius, independent of the bright spot on the cornea.
        float band=(length(refracted*vec2(2.,1.))-.118)/.012;
        pigment=mix(pigment,vec3(.146,.102,.075),.22*exp(-band*band));
        pigment*=mix(vec3(1.13,1.091,1.08),vec3(1.09,1.06,1.04),depth);`:''}
        // Light returning from the recessed iris is strongest below the pupil.
        float fibre=smoothstep(.035,.07,radius)*(1.-smoothstep(.089,.116,radius));
        pigment*=1.+.63*depth*smoothstep(.01,.42,-height)+.29*fibre;
        float rim=smoothstep(.084,.108,radius*irisScale)*(1.-smoothstep(.11,.128,radius*irisScale));
        pigment*=1.-${nia?'.16':'.26'}*rim;
        float canthus=smoothstep(.165,.265,radial.x*mix(1.,-1.,eyeSide));
        pigment=mix(pigment,vec3(.51,.205,.166),.89*canthus);
        pigment*=mix(vec3(1.065,1.026,.978),vec3(1.),depth);
        diffuseColor.rgb*=pigment*lid*corner*mix(.87,1.16,depth);`)
      .replace('#include <opaque_fragment>',`
        // The direct disc is reflected by a small wet surface. Keep its
        // halo below the window reflection at close viewing distances.
        vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
        outgoingLight-=spec*spec/(spec+vec3(.54));
        #if NUM_HEMI_LIGHTS > 0
          // An overhead lamp is screened by the brow and upper lid. Shade
          // the sclera separately from the specular image on the cornea.
          float overhead=1.-smoothstep(.16,.59,dot(hemisphereLights[0].skyColor,vec3(.21,.69,.10)));
          float cover=smoothstep(-.37,.16,top);
          outgoingLight*=1.-overhead*(${nia?'.075+.19*cover+.025':'.23+.31*cover+.12'}*(1.-depth));
        #endif
        vec3 ray=inverseTransformDirection(reflect(-V,normal),viewMatrix);
        // Blend a broad, soft window into the actual room reflection.
        vec2 r=ray.xy;
        float sky=smoothstep(-.13,.73,ray.y);
        vec2 offset=r-vec2(.194,.172);
        // The reflected sky window remains stationary in world space.
        // Reversing the observer leaves the world-space window stationary.
        vec2 dist=abs(offset);
        float spill=exp(-dot(dist,dist)*32.);
        float bounce=exp(-32.*dot(r-vec2(-.35,.145),r-vec2(-.35,.145)));
        float aa=clamp(length(fwidth(r)),.003,.16);
        float pane=exp(-dot(offset,offset)/(.00191+.23*aa*aa));
        float room=clamp(dot(irradiance+reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.004)),
          vec3(.24,.59,.17)),0.,1.35);
        float meniscus=1.-smoothstep(.006,.028+aa*.12,abs(height+.245-1.28*radial.x*radial.x));
        float film=(1.-blink)*mix(lid,1.,.42);
        float glint=.22*pane*smoothstep(.24,.7,abs(ray.z));
        // Resolve the dominant source on the curved cornea. A room lamp
        // has a position in view space, so its reflection travels across
        // the iris as either the observer or the resident moves.
        vec3 key=normalize(vec3(-.34,.42,.84));
        float energy=0.;
        #if NUM_DIR_LIGHTS > 0
          for(int source=0;source<NUM_DIR_LIGHTS;source++){
            vec3 dir=directionalLights[source].direction;
            float score=length(directionalLights[source].color)*smoothstep(.06,.8,dot(dir,V));
            if(score>energy){key=dir;energy=score;}
          }
        #endif
        #if NUM_POINT_LIGHTS > 0
          for(int lamp=0;lamp<NUM_POINT_LIGHTS;lamp++){
            vec3 delta=pointLights[lamp].position+vViewPosition;
            float power=length(pointLights[lamp].color)*smoothstep(.1,.87,dot(normalize(delta),V))/max(.03,dot(delta,delta));
            if(power>energy){key=normalize(delta);energy=power;}
          }
        #endif
        vec3 reflectedRay=reflect(-V,N);
        // A broad light extends down towards the horizon. Weight its
        // visible lower half when the upper lid shadows the cornea.
        vec3 visibleKey=normalize(key+V*.63);
        vec2 lens=reflectedRay.xy-visibleKey.xy;
        vec2 box=abs(lens)*vec2(.91,1.16);
        float windowDist=length(max(box-vec2(.053,.039),0.));
        float high=1.-smoothstep(.0,.094+aa*.32,windowDist);
        float frame=smoothstep(.002,.022+aa*.09,abs(lens.x-.017));
        glint+=1.33*high*(.72+.28*frame)*smoothstep(.6,.93,dot(reflectedRay,visibleKey));
        ${nia?`
        // Include the diffuse sky in the wet cornea at oblique views.
        vec3 skyPane=normalize(vec3(-.42,.36,.58)+V);
        float paneAngle=1.-clamp(dot(reflectedRay,skyPane),0.,1.);
        glint+=.27*exp(-paneAngle*214.);
        // A side pane crosses the cornea as the viewer moves around the
        // face. Use the world reflection so the glint slides across the iris.
        vec2 sideRay=vec2(ray.x-.57,ray.y-.147);
        float oblique=exp(-dot(sideRay,sideRay)/(.005+.25*aa*aa));
        glint+=.35*oblique*depth*(1.-smoothstep(.035,.104,radius))*smoothstep(.22,.56,abs(ray.z));`:''}
        #if NUM_HEMI_LIGHTS > 0
          glint+=.64*overhead*pane;
          ${nia?`
          // The top of the pendant is cut off by the brow. Its broad
          // lower diffuser still reflects just below the moving lid.
          vec3 diffuser=normalize(key+V*1.46);
          float arc=1.-clamp(dot(reflectedRay,diffuser),0.,1.);
          glint+=overhead*min(1.,energy)*exp(-arc*154.)*1.35;`:''}
        #endif
        outgoingLight+=room*film*(vec3(.67,.83,1.)*(.008*sky+.042*spill+.013*bounce)
           +glint*vec3(.91,.98,1.)+.039*meniscus+.091*canthus);
        // light.js replaces this fallback with the real room panels.
        vec3 beforePanel=outgoingLight;
        outgoingLight+=room*mix(lid,1.,.75)*vec3(.12,.10,.08)*pane;
        outgoingLight=mix(beforePanel,outgoingLight,.076*film);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey=()=>'wet-eye-v8-'+nia
  return m
}
