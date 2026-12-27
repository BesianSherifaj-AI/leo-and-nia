// Shape-2 keeps its original UDIMs. Look up each island's rectangle once per vertex.
import * as T from './vendor/three.module.min.js'
import {skinMaterial} from './skin.js'
import {cloth,skinFinish} from './cloth.js'

// Estimate the illuminant from the actual diffuse return before the film
// curve. Every term scales existing light, so dark areas cannot emit light.
// The same operation runs on the distance atlas and the portrait.
function balanceSkin(s){
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 skinFlux=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.008));
    const vec3 skinY=vec3(.2126,.7152,.0722);
    float skinEnergy=dot(skinFlux,skinY);
    // Limit compensation for strongly coloured stage lights. A dim sky
    // opens the camera up, so compress the reflected lamp colour further.
    vec3 skinWhite=clamp(skinEnergy/max(skinFlux,vec3(.001)),.78,1.38);
    float skinDay=1.;
    #if NUM_HEMI_LIGHTS > 0
      skinDay=smoothstep(.055,.57,dot(hemisphereLights[0].skyColor,skinY));
    #endif
    // The room's film curve compresses the brightest channel first.
    // Its effect on chroma is strongest in warm light.
    float skinKey=smoothstep(.31,1.12,skinEnergy);
    // Specular highlights reflect the source directly. Balance the
    // diffuse return without whitening the reflection a second time.
    vec3 skinGlint=min(max(outgoingLight,vec3(0.)),
      reflectedLight.directSpecular+reflectedLight.indirectSpecular);
    outgoingLight=(outgoingLight-skinGlint)*mix(vec3(1.),skinWhite,mix(.91,.65,skinDay))+skinGlint;
    float skinLuma=dot(outgoingLight,skinY);
    float skinCast=smoothstep(0.,.20,(skinFlux.r-skinFlux.b)/max(.001,skinEnergy));
    float skinChroma=mix(.024,.047,skinCast)*(1.-skinDay)*(1.-smoothstep(.28,.82,skinEnergy));
    // Red travels farther under the surface. The broad return on the
    // shadow side inherits the incident light and leaves glints neutral.
    outgoingLight+=(outgoingLight-skinGlint)*vec3(.115,-.009,-.052)*(1.-smoothstep(.22,.94,skinEnergy));
    outgoingLight=mix(outgoingLight,vec3(skinLuma),skinChroma)
      *mix(1.12,.90,skinKey)*mix(.815,1.,skinDay);
    outgoingLight=max(vec3(0.),outgoingLight);
    // Tanned skin turns orange once its red channel leaves blue too far
    // behind. Ease only that excess. Lips and rouge are red, not orange.
    float tanSpan=max(1e-4,outgoingLight.r-outgoingLight.b);
    float tanExcess=smoothstep(.69,.86,tanSpan/max(1e-3,outgoingLight.r))
      *smoothstep(.06,.16,(outgoingLight.g-outgoingLight.b)/tanSpan);
    outgoingLight=mix(outgoingLight,dot(outgoingLight,skinY)*vec3(.92,1.21,.92),.24*tanExcess);
    #include <opaque_fragment>`)
}

// Share the response wherever the portrait uses the physical skin shader.
// Convert the derivative of incidence into a distance on the skin. This
// keeps a grazing light from spilling a red band over an entire joint.
function skinLight(s,head,fit){
  if(!s.fragmentShader.includes('vec3 skinBroad;'))return
  balanceSkin(s)
  // Put both rest spaces in the same millimetres before sampling grain.
  if(head){
    const [x,y,z]=fit?.portraitOffset??[0,0,0],k=fit?.portraitScale??1
    s.uniforms.dustFrame={value:new T.Vector4(1000*x,1000*(y+1.6*k-1.6),1000*z,k)}
    s.fragmentShader='uniform vec4 dustFrame;\n'+s.fragmentShader
  }
  const damp=head?'(1.-living*ridge(y+64.,14.)*ridge(x,29.))':'smoothstep(.39,.41,roughnessFactor)'
  // The portrait's lower neck and the body atlas both fade to solid
  // colour at the weld. Replace that lost grain in bind millimetres.
  const throat=head?'1.-smoothstep(-115.,-73.,skinRest.y)':'smoothstep(-43.,-6.,skinRest.y+neckLevel)'
  s.fragmentShader=s.fragmentShader
    // One grain per place: the pore plate on the face, this dust on the neck.
    .replace('mix(.42,.94,living)','.94*living')
    .replace('vec3 skinBroad;', 'vec3 skinBroad,skinBase,nxMM,nyMM,skyUp; float skew;')
    .replace('float ridge(', `
      float particle(vec2 g){
        vec2 t=fract(g),c=floor(g);
        vec4 x=c.x+vec4(0.,1.,0.,1.),y=c.y+vec4(0.,0.,1.,1.);
        vec4 a=fract(.1071*x+.1173*y);
        a*=a*37.93+fract(y*.1197+x*.0433)*53.17;
        a=fract(a*(a+19.19));
        t=t*t*(3.-2.*t);
        return mix(mix(a.x,a.y,t.x),mix(a.z,a.w,t.x),t.y)-.5;
      }
      float ridge(`)
    .replace('skinBroad=normal;',`
      // The portrait's pigment pass has its own pore and throat variables.
      {
      skinBase=skinBroad=normal;
      skyUp=viewMatrix[1].xyz;
      nxMM=dFdx(normal)/max(.01,1000.*length(dFdx(vViewPosition)));
      nyMM=dFdy(normal)/max(.01,1000.*length(dFdy(vViewPosition)));
      skew=clamp(dot(normalize(dFdx(vViewPosition)),normalize(dFdy(vViewPosition))),-.999,.999);
      float dry=${damp};
      float dustThroat=(${throat})*(1.-smoothstep(82.,121.,abs(skinRest.x)));
      // The lower scalp, throat and torso have separate charts. A second
      // scale survives minification at the back where the scalp has no pores.
      float napeGrain=(1.-smoothstep(18.,60.,skinRest.z))*(1.-smoothstep(56.,89.,abs(skinRest.x)))
        *${head?'(1.-smoothstep(-62.,-5.,skinRest.y))':'smoothstep(-81.,-17.,skinRest.y+neckLevel)'};
      vec3 dustRest=${head?'skinRest*dustFrame.w+dustFrame.xyz':'skinRest'};
      vec2 axial=dustRest.xz-vec2(-11.,18.);
      // Include the radial travel under the chin, where height alone
      // stretches a row of pores across a nearly horizontal surface.
      vec2 seed=vec2(57.*atan(axial.x,axial.y),dustRest.y+.55*length(axial));
      vec2 g1=seed*1.85;
      float aa=1.-smoothstep(.53,1.58,max(length(dFdx(g1)),length(dFdy(g1))));
      float dust=.53*particle(g1)+.30*particle(.52*g1.yx)+.25*particle(.26*g1);
      float dustPore=aa*dust*dustThroat;
      ${head?`
      // Keep the brow and cheek highlights broken at portrait distance.
      // The portrait's own pore plate does that where it is loaded.
      #ifndef PORE_DETAIL
        vec2 dustAt=skinRest.xy*1.26;
        float dustArea=1.-smoothstep(.65,1.91,max(length(dFdx(dustAt)),length(dFdy(dustAt))));
        float facePore=dustArea*(.69*particle(dustAt)+.31*particle(.42*dustAt.yx));
        dustPore+=.79*facePore*living*dry*(1.-.7*socket);
      #endif`:''}
      // Use arc length around the back. A flat projection collapses into
      // streaks behind the ear when the surface turns through it.
      vec2 napeSeed=vec2(58.*atan(axial.x,-axial.y),dustRest.y+.25*length(axial));
      float napeArea=1.-smoothstep(.82,2.31,length(fwidth(napeSeed)));
      float napeFleck=napeGrain*napeArea*(particle(napeSeed*1.28)+.48*particle(napeSeed*.58));
      float napeTone=napeGrain*particle(napeSeed*.228+vec2(18.,37.));
      dustPore+=.64*napeFleck;
      // The flat ring swatch has less red than both adjacent colour
      // plates. Restore the undertone without brightening the join.
      float collarSkin=max(dustThroat,napeGrain)*(1.-living);
      diffuseColor.rgb*=1.+.248*dustPore+napeTone*vec3(.037,.057,.068)
        +collarSkin*vec3(.026,-.016,.015);
      normal=normalize(normal+.075*vec3(dFdx(napeFleck),dFdy(napeFleck),0.));
      roughnessFactor=mix(roughnessFactor,.576,.78*napeGrain)+.16*dustPore;
      // Leave headroom at both ends so the pore signal still varies
      // across dry knees and the oilier collar instead of hitting a stop.
      float matte=.537+.70*(roughnessFactor-.57)+.063*dustPore;
      roughnessFactor=mix(roughnessFactor,clamp(matte,.45,.60),dry);
      film*=1.-dry;
      }`)
    .replace(/vec3 softN=[\s\S]*?reflectedLight.directDiffuse\+=directLight.color\*diff/,`
      float nl=dot(skinBase,lightDir);
      // Project onto an orthogonal tangent pair even at oblique views.
      float a=dot(nxMM,lightDir),b=dot(nyMM,lightDir);
      float slope=length(vec2(a,(b-a*skew)*inversesqrt(1.-skew*skew)));
      float band=1.-smoothstep(0.,max(1.e-6,1.25*slope),abs(nl));
      float shade=mix(dot(geometryNormal,lightDir),nl,.36);
      // Neutral penumbra for a finite lamp, separate from coloured scatter.
      float lit=.492*(shade+sqrt(shade*shade+.036));
      float up=max(0.,dot(lightDir,skyUp));
      // Spread the overhead component onto vertical surfaces. This keeps
      // the dorsum of the foot from flaring white beside a shaded ankle.
      lit*=1.-.34*up*up*smoothstep(.18,.95,lit);
      vec3 diff=lit*vec3(1.+.16*band,1.,1.);
      diff+=vec3(.084,.026,.012)*(1.-smoothstep(.04,.76,lit))*smoothstep(-.52,.02,nl);
      float eggBack=smoothstep(.26,.92,-dot(geometryViewDir,lightDir));
      diff+=vec3(.108,.042,.021)*skinThin*eggBack*smoothstep(.12,.8,-nl);
      // One diffuse return for an overhead source, attenuated with it.
      diff+=.116*up*(1.-smoothstep(.0,.61,lit));
      reflectedLight.directDiffuse+=directLight.color*diff`)
    .replace('.76*BRDF_GGX','.655*BRDF_GGX')
    .replace('(.011+.078*film)*shine)+.12*edge','(.071*film)*shine)+.033*edge')
    .replace('#include <lights_fragment_end>',`
      // Give the broad room probe a single direction across the whole
      // person. Keep the unlit side soft without a second coloured bounce.
      float ambientShape=1.15+.13*dot(skinBroad,transformDirection(windowAxis,viewMatrix));
      irradiance*=ambientShape;
      iblIrradiance*=ambientShape;
      #include <lights_fragment_end>`)
}

export function finishPortrait(m,fit){
  if(m.userData.shape2Portrait)return m
  m.userData.shape2Portrait=true
  const hook=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.onBeforeCompile=function(s,r){hook.call(this,s,r);skinLight(s,true,fit)}
  m.customProgramCacheKey=()=>key+'-3d'
  return m
}

async function packed(url,size,channels){
  const res=await fetch(url)
  if(!res.ok)throw Error('Cannot load '+url)
  const bytes=new Uint8Array(await res.arrayBuffer())
  if(bytes.length!==size*size*channels)throw Error('Bad surface length '+url)
  const tex=new T.DataTexture(bytes,size,size,channels===1?T.RedFormat:channels===2?T.RGFormat:T.RGBAFormat)
  if(channels===4)tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.needsUpdate=true
  return tex
}
function skinAtlas(shader,layout,targets){
  atlas(shader,layout,targets)
  // Keep the same small arm colour adjustment at every distance.
  shader.vertexShader='varying float sleeveArea;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      sleeveArea=smoothstep(.126,.204,abs(position.x))*smoothstep(.65,.87,position.y);`)
  shader.fragmentShader='varying float sleeveArea;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb*=1.+sleeveArea*vec3(-.017,.038,.001);`)
}
function atlas(shader,layout,targets){
  shader.uniforms.islands={value:new Float32Array(layout.flat())}
  shader.vertexShader='uniform vec3 islands[13]; varying vec2 chartUV;\n'+shader.vertexShader
    .replace('#include <uv_vertex>',`#include <uv_vertex>
      chartUV=uv;
      vec3 frame=islands[int(floor(uv.x)+10.*mod(floor(uv.y),2.))];
      vMapUv=frame.xy+frame.z*fract(uv)+vec2(.5*floor(.5*uv.y),0.);
      ${targets}`)
  shader.fragmentShader='varying vec2 chartUV;\n'+shader.fragmentShader
}
// Filter sub-texel grain before minification. Nothing depends on frame time.
const grain=`
  vec2 g=vMapUv*3620.;
  float fleck=particle(g);
  float cover=1.-smoothstep(.67,2.25,max(length(dFdx(g)),length(dFdy(g))));
  cover*=smoothstep(2.,38.,-neckLevel-skinRest.y);
  fleck*=cover*smoothstep(.35,.49,roughnessFactor);
  roughnessFactor=clamp(roughnessFactor+.17*fleck,.26,.91);
  diffuseColor.rgb*=1.+.147*fleck;
`
function skinSurface(m,map,relief,layout,who){
  // Use the same high-quality skinMaterial path as human.js and its portrait.
  const model=skinMaterial({maps:{name:'Neck',map,rough:relief},quality:'high'})
  if(who==='leo')skinFinish(model,'arms',who)
  m.color.copy(model.color)
  m.specularIntensity=model.specularIntensity
  m.ior=model.ior
  m.map=map
  m.roughness=1
  m.roughnessMap=m.bumpMap=relief
  m.bumpScale=.00114
  m.normalMap=null
  m.onBeforeCompile=(s,r)=>{
    model.onBeforeCompile(s,r)
    s.uniforms.portraitSkin.value=0
    // The body atlas brings its own grain, the portrait's pore plate stays off.
    s.fragmentShader=s.fragmentShader.replace('#define PORE_DETAIL\n','')
    skinAtlas(s,layout,'vBumpMapUv=vMapUv; vRoughnessMapUv=vMapUv;')
    s.fragmentShader=s.fragmentShader
      // Differentiate in metres. The default bump shader uses one screen
      // pixel as the length unit, so a close view flattens the same vein.
      .replace('#include <normal_fragment_maps>',`
        vec2 du=.65*dFdx(vMapUv),dv=.65*dFdy(vMapUv);
        vec2 delta=vec2(texture2D(bumpMap,vMapUv+du).r-texture2D(bumpMap,vMapUv-du).r,
                        texture2D(bumpMap,vMapUv+dv).r-texture2D(bumpMap,vMapUv-dv).r);
        vec2 width=vec2(length(dFdx(vViewPosition)),length(dFdy(vViewPosition)));
        vec2 grad=bumpScale*delta/max(width*1.3,vec2(.00023));
        // Rest-space relief under the throat. Both ridges fade before the
        // portrait boundary, with no colour baking or silhouette displacement.
        float depth=-neckLevel-skinRest.y;
        float dx=skinRest.x+11.;
        float track=abs(dx)-50.+.43*depth+.75*sin(.078*depth+.03*dx);
        float cord=ridge(track,8.45);
        float apple=depth-37.+.29*abs(dx);
        float voiceBox=ridge(dx,10.1)*ridge(apple,9.);
        float front=smoothstep(3.,20.,depth)*(1.-smoothstep(70.,104.,depth))*smoothstep(12.,38.,skinRest.z);
        float neck=(${who==='leo'?'2.95':'2.15'}*cord+${who==='leo'?'3.65':'1.45'}*voiceBox)*front;
        // Occluded valleys either side of the tendon receive less bounced
        // light. This term vanishes with the light, even under the chin.
        float pocket=.17*ridge(track+12.,8.)+.095*ridge(track-12.,7.8);
        pocket+=${who==='leo'?'.27':'.11'}*ridge(dx,11.)*ridge(apple-10.,6.4);
        pocket+=.14*ridge(dx,10.)*ridge(depth-78.,12.);
        float access=1.-${who==='leo'?'.68':'.49'}*front*pocket;
        #ifdef FOLD_DETAIL
        {
        // A few millimetres of relief between the deltoid and the two
        // muscle bellies. Keep the origin in the joint's bind frame.
        float bank=step(0.,skinRest.x);
        float span=${who==='leo'?'300.':'263.'};
        float along=(-skinRest.y-${who==='leo'?'193.':'306.'}+8.*bank)/span;
        float lateral=abs(dx)-(${who==='leo'?'207.':'166.'}+along*mix(${who==='leo'?'20.,13.':'27.,19.'},bank));
        float anterior=skinRest.z+3.+along*26.;
        float m=clamp(along,0.,1.);
        float effort=mix(armTone.y,armTone.x,bank);
        float liftArm=mix(armTone.w,armTone.z,bank);
        float exposed=smoothstep(-11.,31.,lateral)*smoothstep(.07,.25,m)*(1.-smoothstep(.77,.95,m));
        float divide=ridge(anterior+5.+10.*(m-.55),13.)*ridge(m-.58,.234);
        float tip=ridge((along-.42)*span+.53*abs(anterior-3.)+.22*anterior,15.);
        float channel=ridge(anterior-27.-13.*(m-.52),12.)*ridge(m-.68,.169);
        float tendon=ridge((along-.806)*span-.35*anterior,10.)*ridge(anterior-36.,29.);
        float hollow=exposed*(.72*divide+.67*tip+(.21+.41*effort)*channel+.53*effort*tendon);
        float belly=exposed*ridge(anterior-24.,21.)*ridge(m-.475,.172);
        float reliefMm=(1.-.36*liftArm)*${who==='leo'?'1.0':'.74'}*((.69+1.13*effort)*belly-1.19*hollow);
        // The tendon occupies the centre of the cubital fossa. Its
        // borders converge toward the elbow as the belly shortens.
        float bent=mix(crook.y,crook.x,bank);
        float groove=anterior-14.-39.*(along-.54);
        float cut=smoothstep(-17.,22.,lateral)*bent;
        float edgeOfBelly=ridge(groove,10.5)*ridge(along-.68,.14);
        float furrow=ridge(span*(along-.944)+.22*anterior,4.9)*ridge(anterior-39.,23.);
        float cord=ridge(groove-15.,9.4)*ridge(along-.794,.105);
        float separation=cut*((.13+.87*effort)*edgeOfBelly+.81*furrow);
        reliefMm+=cut*effort*(1.61*cord+1.35*belly)-1.65*separation;
        access*=1.-${who==='leo'?'.24':'.124'}*separation;
        grad+=.001*vec2(dFdx(reliefMm),dFdy(reliefMm))/max(width,vec2(.00016));
        // The narrow valley sees less ambient light. This only attenuates
        // the existing irradiance, following the same rule as the throat.
        access*=1.-${who==='leo'?'.263':'.18'}*hollow*(1.-.36*liftArm);
        }
        #endif
        // Convex ridges see a larger fraction of the lit hemisphere.
        float returnLight=access+.102*neck;
        grad+=.001*vec2(dFdx(neck),dFdy(neck))/max(width,vec2(.00007));
        grad+=.097*vec2(dFdx(fleck),dFdy(fleck));
        normal=perturbNormalArb(-vViewPosition,normal,clamp(grad,-.42,.42),faceDirection);
        skinBroad=normalize(mix(skinBroad,normal,.70));`)
      // Use the existing tapered hair shader on the new forearm axis.
      .replace(/const vec3 shaft=[\s\S]*?float hairs=0.;/,`
        float level=skinRest.y+1600.;
        vec2 coat=vec2(-skinRest.y,skinRest.z+abs(skinRest.x)*.24);
        if(level<685.)coat.y=skinRest.x+.27*skinRest.z;
        float grain=max(length(dFdx(coat)),length(dFdy(coat)));
        float bed=smoothstep(785.,955.,1600.+skinRest.y)*(1.-smoothstep(1165.,1280.,1600.+skinRest.y))
          *smoothstep(228.,270.,abs(skinRest.x+20.));
        bed+=.92*smoothstep(82.,201.,level)*(1.-smoothstep(456.,645.,level));
        float hairs=0.;`)
      .replace('float wide=.052*','float wide=.071*')
      .replace('film=texelRoughness.r;','film=.54*(1.-smoothstep(.32,.43,roughnessFactor));')
      .replace('skinThin=texelRoughness.b;',`
        skinThin=1.-smoothstep(0.,.5,abs(floor(chartUV.x)-2.));
        skinThin*=.36*(1.-smoothstep(740.,884.,skinRest.y+1600.));`)
      .replace('cavityDepth=texelRoughness.a*portraitSkin;',grain)
    s.fragmentShader=`const float neckLevel=${who==='leo'?'51.69':'178.86'};\n`+s.fragmentShader
    skinLight(s,false)
    s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`
      irradiance*=returnLight;
      iblIrradiance*=returnLight;
      reflectedLight.directDiffuse*=mix(access,returnLight,.32);
      #include <lights_fragment_end>`)
  }
  m.customProgramCacheKey=()=>'shape2-skin-3d'+who
  m.needsUpdate=true
}
// The single-channel distance field follows the actual borders, including the armholes.
const sewing=`
  float pitch=mix(1.32,1.,mod(floor(chartUV.y),2.));
  float code=255.*texture2D(map,vMapUv).r;
  float edge=1000.*bindingMetres;
  float side=9.*(1.-max(0.,code-128.)/127.);
  float hem=1.-smoothstep(11.4,12.8,edge);
  float binding=1.-smoothstep(4.1,5.6,side);
  vec3 mm=panel*1000.;
  // Follow circumference rather than a planar projection of the hem.
  vec2 ring=vec2(mm.z-13.,mm.x+22.);
  float a=239.*atan(ring.x,ring.y);
  if(mm.y<785.)a=149.*atan(ring.x,abs(ring.y)-92.);
  if(mm.y>1110.)a=1.71*(abs(ring.y)+mm.y+.57*mm.z);
  a=mix(a,1.75*(mm.y+.27*mm.z),binding);
  float dash=.53+.47*cos(a+step(5.7,edge)*1.9)*(1.-smoothstep(.82,3.33,fwidth(a)));
  float aa=clamp(.5*length(fwidth(mm)),.15,2.7);
  float row=min(abs(edge-3.1),abs(edge-8.1));
  row=min(row,abs(side-2.1));
  float thread=(1.-smoothstep(.15,.50+aa,row))*min(1.,.83/aa);
  float rib=cos(3.*a)*(1.-smoothstep(.37,1.31,fwidth(a)));
  float welt=exp(-pow(abs(edge-11.8)/1.05,2.))+exp(-pow(side/1.02,2.));
  diffuseColor.rgb*=1.-(.114+.086*rib)*hem-.09*binding-.19*welt+(1.09*dash-.27)*thread;
`
function sports(m,mask,layout,yarn,metric){
  m.map=m.normalMap=mask
  cloth(m,true,false)
  m.specularIntensity=.14
  const compile=m.onBeforeCompile
  m.onBeforeCompile=(s,r)=>{
    compile(s,r)
    s.uniforms.yarnTile.value=yarn
    atlas(s,layout,'vNormalMapUv=vMapUv;')
    if(metric)s.vertexShader='attribute float _binding; varying float bindingMetres;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nbindingMetres=_binding;')
    if(metric)s.fragmentShader='varying float bindingMetres;\n'+s.fragmentShader
    const stitches=metric?sewing:sewing.replace('1000.*bindingMetres','19.*min(code/128.,1.)')
    // The original cotton response uses one shared tile for all four garments.
    s.fragmentShader=s.fragmentShader
      .replace(/#include <map_fragment>[\s\S]*?#include <color_fragment>/,stitches+'\n#include <color_fragment>')
      .replace('vMapUv*vec2(19.,18.)','chartUV*vec2(5.08,6.18)*pitch')
      .replace('diffuseColor.rgb*=1.+(yarnDetail',`
        vec2 crossUV=mat2(1.45,-4.93,4.93,1.45)*chartUV*pitch;
        vec4 weft=texture2D(yarnTile,crossUV);
        yarnDetail=mix(yarnDetail,weft,.27);
        // The weave turns over the shoulder without stretching along the strap.
        vec3 n=normalize(cross(dFdx(mm),dFdy(mm)));
        vec4 strap=mix(texture2D(yarnTile,mm.xy/58.),texture2D(yarnTile,mm.xz/58.),n.y*n.y);
        yarnDetail=mix(yarnDetail,strap,.71*smoothstep(1110.,1270.,mm.y));
        diffuseColor.rgb*=1.+(yarnDetail`)
      .replace('0.97-.35*tailored','4.62-.35*tailored-.95*(pitch-1.)')
      .replace('vec3 fabricN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;',`
        float plies=clamp(max(0.,code-128.)*.051,0.,1.21)-1.04*hem-.25*welt+.212*thread*dash+.142*hem*cos(a*.24);
        vec2 metric=vec2(length(dFdx(mm)),length(dFdy(mm)));
        vec2 slope=-vec2(dFdx(plies),dFdy(plies))/max(metric,vec2(.15));
        vec3 fabricN=vec3(0.,0.,1.);`)
      .replace('normal=normalize(tbn*fabricN);','normal=normalize(tbn*fabricN+vec3(.92*clamp(slope,-.37,.37),0.));')
  }
  m.customProgramCacheKey=()=>'shape2-jersey'+(metric?'-metric':'')
  m.needsUpdate=true
}
let jersey
async function load(who,baseURL){
  const prefix=baseURL+who
  jersey??=packed(baseURL+'jersey.rgba.bin',256,4).catch(e=>{jersey=null;throw e})
  const [layout,map,relief,mask,yarn]=await Promise.all([
    fetch(baseURL+'layout.json').then(r=>r.json()),new T.TextureLoader().loadAsync(prefix+'-skin.webp'),
    packed(prefix+'-relief.rg.bin',2048,2),packed(prefix+'-tailor.r.bin',1024,1),jersey])
  map.colorSpace=T.SRGBColorSpace
  map.flipY=false
  map.generateMipmaps=false
  map.minFilter=T.LinearFilter
  return {release(){for(const tex of [map,relief,mask])tex.dispose()},
    apply(m,role,far,metric=false){
      if(role==='shirt'){
        if(!far)sports(m,mask,layout.cloth,yarn,metric)
        m.side=T.DoubleSide
      }else if(role==='arms'){
        m.userData.studioMap=true
        if(!far)skinSurface(m,map,relief,layout.skin,who)
        else{
          m.color.setScalar(1);m.map=map;m.roughness=.61
          m.onBeforeCompile=s=>{skinAtlas(s,layout.skin,'');balanceSkin(s)}
          m.customProgramCacheKey=()=>'studio-distance-3d'
        }
      }
    }}
}

// Map storage belongs to the source shape. Each wearer still gets independent
// shader uniforms for complexion, fabric dyes, load and voluntary tension.
const library=new Map()
export async function acquireSurface(who,baseURL){
  const key=baseURL+who
  let entry=library.get(key)
  if(!entry){
    entry={users:0,ready:load(who,baseURL).catch(e=>{library.delete(key);throw e})}
    library.set(key,entry)
  }
  entry.users++
  const {apply,release}=await entry.ready
  return {apply,dispose(){
    if(--entry.users===0){library.delete(key);release()}
  }}
}
