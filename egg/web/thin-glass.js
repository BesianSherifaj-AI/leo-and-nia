// Thin walls composite over the final image. Only a heavy foot needs a
// displaced sample, taken from a small rectangle of the existing render target.
import * as T from './vendor/three.module.min.js'

const tileSize=new T.Vector2(352,224)
let tile,lightCard
// The room probe supplies broad light. A small photographic light card
// retains details below the probe resolution, like sash bars and a lamp.
export function glassLight(){
  if(!lightCard&&typeof document!=='undefined'){
    lightCard=new T.TextureLoader().load(new URL('./textures/glass-light.png',import.meta.url).href)
    lightCard.colorSpace=T.SRGBColorSpace
    lightCard.name='Glass / conservatory light'
  }
  return lightCard??null
}
const point=new T.Vector3(),origin=new T.Vector2()
export function releaseGlassTile(){
  tile?.dispose()
  tile=null
  lightCard?.dispose()
  lightCard=null
}

export function captureFoot(renderer,scene,camera,geometry,material){
  const u=material.surfaceUniforms,rect=u.footRect.value,rt=renderer.getRenderTarget()
  rect.set(0,0,0,0)
  if(!rt?.isWebGLRenderTarget||rt.isWebGLCubeRenderTarget||!camera.isPerspectiveCamera||
    rt.width<tileSize.x||rt.height<tileSize.y||rt.scissorTest||rt.textures.length!==1)return
  point.set(0,geometry.userData.opticalCenter??.008,0).applyMatrix4(this.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
  if(point.z>-.15||point.z< -2.65)return
  point.applyMatrix4(camera.projectionMatrix)
  if(Math.abs(point.x)>1.1||Math.abs(point.y)>1.1)return
  const x=T.MathUtils.clamp(Math.round((point.x+1)*rt.width*.5-tileSize.x*.5),0,rt.width-tileSize.x)
  const y=T.MathUtils.clamp(Math.round((point.y+1)*rt.height*.5-tileSize.y*.5),0,rt.height-tileSize.y)
  const buffers=renderer.properties.get(rt),resolved=buffers.__webglFramebuffer
  const multi=buffers.__webglMultisampledFramebuffer
  if(!resolved||Array.isArray(resolved)||rt.samples&&!multi)return
  if(!tile||tile.type!==rt.texture.type){
    tile?.dispose()
    tile=new T.FramebufferTexture(tileSize.x,tileSize.y)
    tile.type=rt.texture.type
    tile.minFilter=tile.magFilter=T.LinearFilter
  }
  const gl=renderer.getContext()
  try{
    // WebGL requires identical source and destination bounds for an MSAA
    // resolve. Restore both bindings immediately so Three's cache stays valid.
    if(multi){
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,resolved)
      const right=x+tileSize.x,top=y+tileSize.y
      gl.blitFramebuffer(x,y,right,top,x,y,right,top,gl.COLOR_BUFFER_BIT,gl.NEAREST)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,resolved)
    }
    renderer.copyFramebufferToTexture(tile,origin.set(x,y))
    u.footMap.value=tile
    rect.set(x,y,tileSize.x,tileSize.y)
  }finally{
    if(multi)gl.bindFramebuffer(gl.FRAMEBUFFER,multi)
  }
}

// x is the rolled lip, y is the thick base, z is the inside surface.
export const glassInputs=`
#ifdef THIN_GLASS
  #ifdef GLASS_SHELL
    varying vec4 vGlassEdge;
  #else
    const vec4 vGlassEdge=vec4(0.);
  #endif
  uniform float glassStyle,glassDay;
  uniform sampler2D glassCard;
  #ifdef GLASS_FOOT
    uniform sampler2D footMap;
    uniform vec4 footRect;
  #endif
#endif
`

export const thinFragment=`
#ifdef THIN_GLASS
  #ifdef BATCH_ART
    float style=surfaceFinish.w-20.;
  #else
    float style=glassStyle;
  #endif
  vec3 V=normalize(vViewPosition);
  float facing=clamp(abs(dot(normal,V)),0.,1.);
  float incidence=1.-facing;
  float fresnel=.04+.96*pow(incidence,5.);
  float attenuation=smoothstep(.28,.83,incidence);
  float foil=clamp(fwidth(facing),.006,.14);
  float stripe=1.-smoothstep(.017,.035+foil,abs(facing-.36));
  float filament=1.-smoothstep(.003,.018+foil,abs(facing-.49));
  float lip=vGlassEdge.x,base=min(1.,vGlassEdge.y),inside=vGlassEdge.z;
  bool pane=style==0.;
  bool bottle=style==2.;
  bool smoke=style==3.;
  bool drink=style==4.||style==6.;
  float stem=max(0.,vGlassEdge.w);
  float immersed=clamp(-vGlassEdge.w,0.,1.);
  float footBand=max(0.,vGlassEdge.y-1.);
  float back=0.;
  #ifdef FLIP_SIDED
    back=1.;
  #endif
  if(pane&&min(chartSize.x,chartSize.y)>.000001){
    vec2 d=min(vSurfaceUV,1.-vSurfaceUV)/max(vec2(.000001),chartSize);
    float pitch=max(.00001,min(length(viewDx),length(viewDy)));
    float edge=min(d.x,d.y);
    float edgeAngle=dot(vSurfaceUV,vec2(1.4,1.));
    float caustic=.5+.32*cos(edgeAngle*5.)+.18*cos(edgeAngle*21.);
    lip=1.-smoothstep(.00028-pitch*.5,.00102+pitch*.5,edge*pitch);
    lip+=.48*(1.-smoothstep(.0001,.00044+pitch,abs(edge*pitch-.0025)));
    lip*=.18+.63*caustic;
    base=(.46+.54*caustic)*(1.-smoothstep(.00038,.0022+pitch*.5,edge*pitch));
  }else if(!pane&&!drink){
    lip=max(lip,.115*smoothstep(80.,290.,surfaceCurve));
  }
  vec3 ray=inverseTransformDirection(reflect(-V,normal),viewMatrix);
  vec3 reflected=vec3(.3);
  #ifdef ENVMAP_TYPE_CUBE_UV
    reflected=textureCubeUV(envMap,envMapRotation*ray,.067).rgb*envMapIntensity;
  #endif
  // Cylindrical projection keeps window jambs vertical on a straight
  // drinking glass. A curved shoulder bends the same source naturally.
  float azimuth=atan(ray.x,ray.z+.000001);
  vec2 cardUV=vec2(.5+.221*azimuth,.44+.53*asin(clamp(ray.y,-1.,1.)));
  vec3 card=texture2D(glassCard,clamp(cardUV,.001,.999)).rgb;
  vec2 border=min(cardUV,1.-cardUV);
  card*=smoothstep(.0,.066,min(border.x,border.y));
  float windowSide=smoothstep(.4,.64,cardUV.x);
  float roomLight=clamp(dot(reflectedLight.indirectDiffuse,vec3(.3,.5,.2)),.045,1.);
  vec3 source=mix(vec3(1.1,.84,.59)*(7.8-6.53*glassDay),
      mix(vec3(.39,1.12,2.6),vec3(3.3,4.22,5.8),glassDay),windowSide);
  float arch=dot(card,vec3(.24,.65,.11));
  // The clear sky contributes much more radiance than reflected greenery.
  float foliage=clamp((card.g-card.b)*4.2,0.,1.)*windowSide;
  card=mix(card,vec3(arch)*vec3(.43,.72,.96),foliage*.91);
  float peripheral=smoothstep(.015,.43,incidence);
  vec3 glint=card*source*(.23+.87*peripheral);
  float upright=1.-smoothstep(.02,.26,abs(normal.y));
  // Cylindrical sidewalls reflect the window only at the glancing edge.
  if(!bottle&&!smoke){
    glint*=1.-upright*(.86-.71*smoothstep(.36,.72,incidence));
    glint*=.89+.42*smoothstep(.08,.9,arch);
  }
  #if NUM_POINT_LIGHTS > 0
    // Nearby lamps subtend a finite angle, especially at the bottom of a bowl.
    vec3 specRay=reflect(-V,normal);
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      vec3 lampVector=pointLights[i].position+vViewPosition;
      float bulbDistance=max(.037,length(lampVector));
      vec3 fromLight=specRay-lampVector/bulbDistance;
      vec3 lensDist=fromLight*vec3(1.,.51,1.);
      float gap=dot(lensDist,lensDist);
      float size=.0016/(bulbDistance*bulbDistance)+.001;
      glint+=pointLights[i].color*(.14/(1.+gap/size*2.)+3.33*(1.-smoothstep(.07,1.4,gap/size)))
             *(1.-smoothstep(.62,1.7,bulbDistance));
    }
  #endif
  // At the far wall only a small fraction of a highlight returns through
  // the near wall. Its image is strongest low in the curved bowl.
  glint*=mix(1.,.064+.69*smoothstep(.16,.69,abs(normal.y)),back);
  glint*=mix(1.,.43,inside);
  glint+=min(vec3(2.5),reflectedLight.directSpecular*1.7)*(1.-inside*.85);
  float luster=clamp(max(max(glint.r,glint.g),glint.b),0.,1.);
  // Thin front and back surfaces together transmit over 92% at normal incidence.
  float layer=mix(1.,.57,back)*mix(1.,.19+.21*attenuation,inside);
  float depth=1./max(.28,facing);
  float pigment=bottle?.43:smoke?.39:style==5.?.255:style==6.?.94:0.;
  float absorption=1.-exp(-pigment*depth);
  vec3 tint=bottle?vec3(.001,.026,.002):smoke?vec3(.072,.053,.041):diffuseColor.rgb;
  vec3 through=tint*(.23+roomLight*.84+min(1.,reflected.g)*.45);
  if(bottle){
    through*=.065+.65*pow(facing,4.);
    through+=vec3(.001,.023,.001)*smoothstep(.49,.9,facing)*max(.15,reflected.g);
  }
  vec3 body=mix(reflected,through,smoothstep(0.,.24,absorption)*.92);
  float alpha=clamp(fresnel+.74*absorption+.14*luster,.032,.96);
  float roll=smoothstep(.11,.74,incidence);
  body+=arch*vec3(.049,.116,.21)*(.7+1.7*roll);
  alpha=max(alpha,.075*arch+.28*roll);
  // Secondary image on the opposite side of the curved, hollow bowl.
  if(!pane&&!drink){
    vec3 other=inverseTransformDirection(normal,viewMatrix);
    float sky=1.-smoothstep(.0,.1,abs(ray.y+.39-.18*other.x));
    float side=smoothstep(.23,.76,abs(other.x));
    float sweep=max(0.,other.y+.7)*.18+.12*sky;
    glint+=vec3(.38,.56,.81)*sweep*side*(.46+roll);
    float lobes=1.-smoothstep(.0,.14,abs(abs(ray.x)-.76));
    glint+=vec3(1.,.69,.3)*lobes*sky*side*(1.48-glassDay);
  }
  body=mix(body,vec3(.018,.039,.033),attenuation*.87);
  alpha=max(alpha,.53*attenuation+.09*filament);
  if(stem>0.){
    float shaft=1.-smoothstep(.03,.145,abs(facing-.84));
    float spark=1.-smoothstep(.0,.12,abs(facing-.58));
    body=mix(body,vec3(.001,.005,.004)+reflected*(.08+1.24*shaft)+vec3(1.,.82,.58)*spark,stem);
    alpha=max(alpha,.91*stem);
  }
  body=mix(body,bottle?vec3(.002,.018,.003):vec3(.015,.041,.033),.72*base);
  float bevelGloss=base*(1.-smoothstep(.06,.69,abs(normal.y)));
  glint+=bevelGloss*(card*source*.19+reflected*.24);
  alpha=max(alpha,base*.71);
  #ifdef GLASS_FOOT
    if((base>.001||drink)&&footRect.z>0.){
      vec2 st=(gl_FragCoord.xy-footRect.xy)/footRect.zw;
      vec2 shift=vec2(-normal.x*.251,.22*normal.y+.36-.65*footBand);
      vec2 bend=st+shift;
      if(drink){
        // Cylindrical lens, not a translated copy. Invert the view across
        // the diameter, compress the margins and turn up rays at the heel.
        float turn=smoothstep(.78,.99,immersed);
        bend.x=.5-.334*sin(normal.x*1.83);
        bend.y=.127+.79*st.y+.183*turn+.147*facing-.022*back;
      }
      float valid=smoothstep(.0,.058,min(min(bend.x,bend.y),min(1.-bend.x,1.-bend.y)));
      valid*=1.-smoothstep(.48,.63,max(abs(st.x-.5),abs(st.y-.5)));
      vec3 copy=texture(footMap,clamp(bend,.002,.998)).rgb;
      if(drink){
        // Dispersion at the edge of a liquid column softens very fine lines.
        vec2 fringe=vec2(.003+.013*abs(normal.x),.001);
        vec3 left=texture(footMap,clamp(bend-fringe,.002,.998)).rgb;
        vec3 right=texture(footMap,clamp(bend+fringe,.002,.998)).rgb;
        copy=mix(copy,(left+right)*.5,.39);
      }
      if(drink){
        vec3 waterHue=style==6.?vec3(1.12,.32,.033):vec3(.86,.988,1.035);
        float side=1.-smoothstep(.5,.86,abs(normal.y));
        // The image in the liquid is inverted horizontally. At the bottom,
        // rays approach the critical angle and return more light.
        body=mix(body,copy*waterHue*(.44+.83*facing),valid*side*.985);
        float nearBase=smoothstep(.69,.98,immersed);
        body+=nearBase*side*(.019+.044*facing)*vec3(.55,.73,.79)*waterHue;
        float lens=exp(-80.*pow(abs(immersed-.86-.096*facing),2.));
        glint+=lens*abs(normal.x)*vec3(.54,.71,1.)*1.56;
        body+=pow(abs(normal.x),5.)*card*source*side*.42;
        glint*=.16;
        alpha=max(alpha,valid*side*.98);
      }else{
        body=mix(body,copy*(bottle?vec3(.017,.28,.039):vec3(.67,.82,.87)),base*valid*.95);
        alpha=max(alpha,.93*base*valid);
      }
    }
  #endif
  if(drink){
    float meniscus=smoothstep(.62,.94,abs(normal.y));
    vec3 pool=style==6.?vec3(.41,.098,.012):vec3(.19,.275,.31);
    body=mix(body,reflected*vec3(.42,.53,.58)+pool*.52,meniscus*.59);
    alpha=mix(alpha,.29+.29*lip,meniscus);
    float ring=smoothstep(.18,.5,lip);
    float ripple=.5+.5*cos(29.*normal.x+3.*normal.z);
    glint+=mix(vec3(1.,.61,.26),vec3(.79,.94,1.),glassDay)*ring*(.23+2.88*ripple*ripple);
    lip*=.22+.54*ripple;
  }
  if(vGlassEdge.y>=1.){
    // Light trapped in a thick bottom returns at the internal bevels.
    float bevel=1.-smoothstep(.012,.065+foil,abs(footBand-.78));
    float top=1.-smoothstep(.015,.095+foil,abs(footBand-.12));
    float bevelLight=bevel*(.26+.96*abs(normal.x))+.74*top;
    float seam=1.-smoothstep(.026,.08+foil,abs(footBand-.64));
    body*=1.-.91*seam;
    vec3 bounce=texture2D(glassCard,vec2(.5+normal.x*.42,.18+.64*footBand)).rgb;
    glint+=vec3(.74,.87,1.)*bevelLight*(bottle?.19:1.25);
    glint+=bounce*(.07+1.13*bevelLight)*(bottle?.05:1.08);
    alpha=max(alpha,.96);
  }
  if(bottle){
    float field=1.-smoothstep(.009,.113,vSurfacePos.y);
    float sun=exp(-6.*pow(abs(normal.x+.63),2.));
    body*=vec3(.16,.26,.14);
    alpha=max(alpha,.84+.15*base);
    float gleam=1.-smoothstep(.0,.085,abs(normal.x+.62));
    glint+=vec3(.002,.23,.004)*gleam*field;
    body+=vec3(.001,.215,.003)*sun*field*(1.-base*.83)*(.59+.79*glassDay);
    body*=1.-.87*attenuation;
    glint*=.58-.49*base;
  }
  lip*=mix(1.,.81,upright);
  float shine=lip*(.18+.64*smoothstep(.04,.9,reflected.g+abs(normal.y)*.35));
  float spec=dot(ray,vec3(.41,.22,.53));
  shine*=.63+.42*sin(spec*19.)+.28*cos(spec*36.);
  shine=clamp(shine,0.,1.);
  glint+=lip*(vec3(.66,.86,1.)*max(0.,ray.x)*(.24+glassDay)
             +vec3(1.,.51,.16)*max(0.,-ray.x)*(1.15-.81*glassDay));
  body=mix(body,vec3(.11,.32,.29)+reflected*1.35,shine);
  alpha=max(alpha,.56*lip);
  if(pane){
    body=mix(body,vec3(.019,.19,.105),base*.58);
    float edgeFlash=.09+.91*pow(abs(cos(6.*vSurfaceUV.x+2.3*vSurfaceUV.y)),8.);
    shine*=.44+.52*edgeFlash;
    glint+=base*edgeFlash*vec3(1.16,1.59,1.37);
    body*=1.-roll*.65;
  }
  #ifdef CUT_PANE
    // The exposed cross-section has a much longer green optical path.
    if(abs(localNormal.z)<.5){
      float planeDepth=localNormal.x==0.?vSurfaceUV.y:vSurfaceUV.x;
      float polish=pow(abs(2.*planeDepth-1.),3.);
      vec3 edgeTint=mix(vec3(.008,.103,.072),vec3(.34,.92,.68),polish);
      body=edgeTint*mix(.44,1.12,smoothstep(-.9,.54,ray.y));
      alpha=.88;
      shine*=.11;
      glint=(reflected+card*source)*.27*polish;
    }else{
      vec2 d=min(vSurfaceUV,1.-vSurfaceUV);
      float corner=1.-smoothstep(.0,.06,length(d));
      glint+=vec3(1.,1.,.89)*corner*4.;
    }
  #endif
  float trace=(stripe*.19+filament*.09)*(1.-foil*4.)*mix(.6,1.,glassDay);
  alpha=max(alpha,.23*stripe);
  if(!pane&&!drink){
    // Strongest just inside a turned edge. A second narrow image of the
    // lamp follows the lower arc rather than the silhouette.
    float curve=smoothstep(.16,.62,-normal.y);
    glint+=vec3(.79,.86,1.)*(1.-smoothstep(.0,.14,abs(facing-.68)))*curve*.61;
  }
  if(!pane&&!drink&&(stem>.0||footBand>.0)){
    float facet=pow(abs(sin(4.*normal.x+6.*normal.y)),6.);
    float line=pow(abs(cos(8.*normal.x+5.*normal.z)),16.);
    glint+=(facet+line)*(.45*stem+.13*base)*mix(vec3(1.5,.87,.32),vec3(.69,.84,1.),glassDay);
  }
  vec3 result=body+(glint*(.197+.66*fresnel)+shine*mix(vec3(1.12,.72,.36),vec3(.71,.89,1.),glassDay)+trace*vec3(.67,.78,.88))/max(.16,alpha);
  outgoingLight=result+surfaceBead*vec3(.31,.35,.4);
  diffuseColor.a=clamp(alpha*layer+surfaceWet*.035,0.,.985);
  #ifdef ABSORBING_WALL
    // The far wall acts as a filter, preserving luminance detail in the
    // scenery behind coloured glass instead of painting a flat green veil.
    vec3 extinction=bottle?vec3(4.2,2.31,3.68):vec3(.76,.92,1.11);
    outgoingLight=exp(-extinction*depth*(.73+base*1.2));
    diffuseColor.a=1.;
  #endif
#endif
`

