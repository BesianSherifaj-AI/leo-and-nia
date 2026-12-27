// Each vertex reads one packed position/tangent, then looks up the same
// displacement field used by the shadow caster and the distance groom.
export const fibreVertex=`
#include <common>
#include <shadowmap_pars_vertex>
uniform highp isampler2D paths;
uniform sampler2D offsets;
uniform float pixels, widthScale, fullness, simplified, sampleEnd;
uniform int knots, first;
#ifdef DRAPED
uniform mat4 inChest,fromChest;
#endif
attribute vec4 fiber;
varying vec3 vLit;
#ifndef HAIR_DEPTH
#include <packing>
#include <lights_pars_begin>
uniform vec3 pigment;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
#endif
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
// A few fixed taps suffice at fibre scale. Varying their footprint with
// distance to the blocker would cost several extra samples per layer.
float sunShadow(sampler2D depths,DirectionalLightShadow sh,vec4 sc){
  vec3 p=sc.xyz/sc.w;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
  vec2 d=.71/sh.shadowMapSize;
  vec4 z=vec4(unpackRGBAToDepth(textureLod(depths,p.xy+d,0.)),
              unpackRGBAToDepth(textureLod(depths,p.xy-d,0.)),
              unpackRGBAToDepth(textureLod(depths,p.xy+vec2(d.x,-d.y),0.)),
              unpackRGBAToDepth(textureLod(depths,p.xy+vec2(-d.x,d.y),0.)));
  return mix(1.,dot(step(vec4(p.z+sh.shadowBias),z),vec4(.25)),sh.shadowIntensity);
}
#endif
vec3 shine(vec3 L,vec3 T,vec3 V,vec3 N,vec3 tint,float phase,float seed){
  vec3 H=normalize(V+L);
  float a=dot(T,H);
  float light=dot(N,L);
  float sinTL=sqrt(max(.001,1.-pow2(dot(T,L))));
  float wrap=.19+.81*max(0.,light);
  // Surface reflection and the broader coloured internal reflection
  // lie on opposite sides of the cuticle tilt.
  vec2 lobe=vec2(a-.072+phase*.042,a+.128+phase*.058);
  vec2 weight=exp(-lobe*lobe*vec2(97.,35.));
  float edge=pow2(1.-max(0.,dot(N,V)));
  float back=pow2(max(0.,-dot(L,V)))*(.26+.74*edge);
  float glint=.87+.31*seed*seed;
  return tint*(.31*sinTL*wrap+.48*back*vec3(1.18,.92,.66))+
      (vec3(.033,.031,.028)*weight.x+sqrt(tint)*.21*weight.y)*glint*(.14+.86*wrap)*sinTL;
}
#endif
varying vec4 vHair;
varying vec2 vEdge;
vec3 octa(int bits){
  vec2 v=vec2(bits&255,(bits>>8)&255)/127.-1.;
  vec3 n=vec3(v,1.-abs(v.x)-abs(v.y));
  if(n.z<0.)n.xy=(1.-abs(n.yx))*sign(n.xy+1.e-6);
  return normalize(n);
}
void main(){
  #if defined(UNDERCOAT) && !defined(HAIR_DEPTH)
    // Hidden inner layers still cast shadows.
    if(fullness<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
  #endif
  float t=position.y;
  int idx=(first+gl_InstanceID)*knots+int(t*float(knots-1)+.5);
  ivec4 packedPoint=texelFetch(paths,ivec2(idx&1023,idx>>10),0);
  vec3 p=vec3(packedPoint.xyz)/32000.;
  vec3 tangent=octa(packedPoint.w);
  vec3 shift=texture(offsets,vec2((7.*t+.5)/8.,(fiber.x+.5)/144.)).xyz;
  if(fiber.x<144.)p+=shift;
  #ifdef DRAPED
    // The children are spread around their guide. Enforce the last few
    // millimetres of shirt clearance between the CPU contact samples.
    if(t>.18){
      vec3 q=(inChest*vec4(p,1.)).xyz;
      float sideOfBody=fiber.w>=128.?1.:-1.;
      float y=-q.y;
      float flank=sqrt(max(0.,1.-pow2(q.x/.235)));
      float front=(.047+.115*smoothstep(.183,.32,y)-.037*smoothstep(.372,.5,y))*flank;
      front-=.013*smoothstep(.08,.16,abs(q.x))*smoothstep(.16,.25,y);
      float rear=(.112+.014*smoothstep(.19,.27,y)-.014*smoothstep(.31,.44,y))*flank;
      float tilt=1.-abs(normalize(mat3(modelMatrix)*fromChest[1].xyz).y);
      float gap=(sideOfBody>0.?front:rear)+.005*tilt;
      float delta=gap-sideOfBody*(q.z+.019);
      float amount=.5*(delta+sqrt(delta*delta+.00012))*smoothstep(.12,.19,y);
      // Let the front lengths rest on the shirt as the chest rises.
      // Keep free space for the jaw and release the ends on a bow.
      float drape=smoothstep(.105,.201,y)*(1.-smoothstep(.25,.75,tilt));
      float spread=.001+.032*pow2(.5+.5*sin(fiber.x*7.43));
      float excess=max(0.,-delta-spread);
      if(sideOfBody>0.)amount-=drape*.76*excess;
      p+=fromChest[2].xyz*(sideOfBody*amount);
    }
  #endif
  vec3 viewPos=(modelViewMatrix*vec4(p,1.)).xyz;
  vec3 T=normalize(mat3(modelViewMatrix)*tangent);
  vec3 V=normalize(-viewPos);
  vec3 side=cross(T,V);
  side*=inversesqrt(max(1.e-8,dot(side,side)));
  float scale=length(modelViewMatrix[0].xyz);
  float px=2.*max(.012,-viewPos.z)/(pixels*projectionMatrix[1][1]);
  float seed=fract(.75487766*float(gl_InstanceID)+.13);
  float fade=1.-smoothstep(.73,1.,t);
  float radius,coverage;
  #ifdef UNDERCOAT
    radius=widthScale*(.65+.65*fiber.z/255.)*(.85+.17*sin(t*3.14))*mix(.065,1.,fade);
    coverage=fullness;
    #if defined(HAIR_DEPTH) || defined(CROP) || defined(DRAPED)
      // Keep the wide interior ribbons from stamping a block on the
      // forehead as they appear at room distance or cast on the brow.
      float brow=smoothstep(.012,.06,p.z)*smoothstep(-.04,.04,p.y);
      #ifndef HAIR_DEPTH
        // When the detail layer is gone the short front locks and the
        // temples must cover the lining as well as the crown.
        brow*=1.-.83*simplified;
      #endif
      #ifdef CROP
        // Crop the coarse interior to the densely covered crown. The
        // lower taper and brow are already supported by the lining.
        float crown=smoothstep(-.026,.036,p.y);
        #ifndef HAIR_DEPTH
          crown=mix(crown,smoothstep(-.062,-.012,p.y),simplified);
        #endif
        radius*=mix(.18,.87,crown)*(1.-.74*brow);
        coverage*=crown*(1.-.96*brow);
      #endif
      #if defined(HAIR_DEPTH) && defined(DRAPED)
        radius*=1.-.78*brow;
        viewPos=(modelViewMatrix*vec4(p*(1.-.11*brow),1.)).xyz;
      #elif !defined(HAIR_DEPTH)
        radius*=1.-.87*brow;
        coverage*=1.-.91*brow;
        viewPos=(modelViewMatrix*vec4(p*(1.-.05*brow),1.)).xyz;
      #endif
    #endif
  #else
    float fine=smoothstep(75.,170.,fiber.z);
    #ifdef BEARD
      float width=.000077*(.62+.63*fiber.z/255.);
    #elif defined(CROP)
      float width=mix(.000065,.000355,fine);
    #else
      float width=mix(.000065,.00037,fine);
    #endif
    #ifndef BEARD
      float hairline=mod(fiber.w,128.)/127.;
      float emerge=smoothstep(0.,.135,t);
      width*=mix(.04+.52*hairline,1.,emerge);
      width*=mix(.53,1.,hairline);
      fine=mix(.75,1.,fine);
    #else
      fine=1.;
    #endif
    float diameter=width*widthScale*(.13+.87*fade)*scale/px;
    coverage=min(1.,diameter*1.05)*fine;
    #ifndef BEARD
      // Keep a populated core behind the soft filter as the projected
      // fibres get smaller. The fine hairline and tips retain their taper.
      float dense=smoothstep(95.,163.,fiber.z);
      coverage=max(coverage,.97*dense*fade*mix(.20,1.,hairline));
      coverage*=mix(.24+.61*hairline,1.,smoothstep(0.,.064,t));
      coverage*=mix(.37,1.,hairline+emerge*(1.-hairline));
      // Secondary fibres emerge gradually from the skin. Shared MSAA
      // masks make a row of equally dark roots look like a dotted line.
      coverage*=mix(.28,1.,smoothstep(.0,.11,t)+hairline*(1.-smoothstep(.0,.11,t)));
    #endif
    coverage*=smoothstep(0.,min(192.,sampleEnd*.25+.01),sampleEnd-float(gl_InstanceID));
    radius=(.76+.47*diameter)*px/scale;
    #ifdef CROP
      float nape=smoothstep(.018,.067,-p.y)*smoothstep(.016,.074,-p.z);
      coverage*=1.-.41*nape;
      radius*=1.-.16*nape;
    #endif
    #ifndef BEARD
      if(fiber.z<65.)coverage=min(.5,coverage*1.85);
    #endif
    #ifdef BEARD
      coverage*=1.43;
    #endif
  #endif
  vec3 localN=vec3(p.x,max(-.065,p.y),p.z*.77);
  if(p.y<-.08)localN.y*=.23;
  vec3 N=normalize(normalMatrix*localN);
  #if !defined(UNDERCOAT) && !defined(BEARD)
    // Grazing fibres need a finer outline than the locks in the interior.
    float grazing=smoothstep(.04,.38,abs(dot(N,V)));
    coverage*=mix(.96,1.,grazing);
    radius*=mix(.95,1.,grazing);
    #ifdef DRAPED
      float outline=smoothstep(.097,.123,abs(p.x))*(1.-smoothstep(.07,.19,-p.y));
      coverage*=1.-.15*outline;
      radius*=1.-.07*outline;
    #endif
  #endif
  vHair=vec4(fiber.y/255.,t,coverage,seed);
  vEdge=vec2(position.x,length(localN));
  viewPos+=side*(position.x*radius*scale);
  gl_Position=projectionMatrix*vec4(viewPos,1.);
  vec3 transformedNormal=N;
  vec4 worldPosition=modelMatrix*vec4(p,1.);
  #include <shadowmap_vertex>
  #ifndef HAIR_DEPTH
  // Interpolate lighting along each fine fibre. Discarding a subpixel
  // sample must not also waste four shadow taps and all the light lobes.
  float value=.61+1.02*vHair.x;
  float depth=mix(.58,1.,smoothstep(.067,.119,vEdge.y));
  float root=mix(.72,1.28,smoothstep(.0,.82,t));
  float pale=smoothstep(.055,.54,max(max(pigment.r,pigment.g),pigment.b));
  vec3 tint=pigment*mix(value*value,.62*value,pale)*root;
  tint*=mix(1.,.65+.35*smoothstep(.0,.42,t),pale);
  #ifdef CROP
    tint*=mix(1.38,1.,smoothstep(-.065,.055,p.y));
  #endif
  float phase=2.*seed-1.;
  vec3 sky=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    sky+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5+.5*dot(N,hemisphereLights[0].direction));
  #endif
  float band=dot(T,normalize(V+normalize(vec3(-.44,.74,.31))));
  float broad=exp(-18.*pow2(band-.10+.07*phase));
  vec3 radiance=sky*(tint*.62+.003+broad*(.005+.09*sqrt(tint))*(.82+.36*seed));
  #if NUM_DIR_LIGHTS > 0
    float vis;
    #pragma unroll_loop_start
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vis=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && UNROLLED_LOOP_INDEX == 0
        DirectionalLightShadow sh=directionalLightShadows[0];
        vis=.42+.58*sunShadow(directionalShadowMap[0],sh,vDirectionalShadowCoord[0]);
      #endif
      radiance+=directionalLights[i].color*vis*shine(directionalLights[i].direction,T,V,N,tint,phase,seed);
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
    for(int n=0;n<NUM_POINT_LIGHTS;n++){
      vec3 toLight=pointLights[n].position+(-viewPos);
      float att=getDistanceAttenuation(length(toLight),pointLights[n].distance,pointLights[n].decay);
      radiance+=pointLights[n].color*att*shine(normalize(toLight),T,V,N,tint,phase,seed);
    }
  #endif
  #ifdef UNDERCOAT
    radiance*=.97;
  #endif
  // Multiple internal reflections are absorbed fastest in dark hair.
  // Keep the reflection from the cuticle nearly neutral.
  float density=max(max(pigment.r,pigment.g),pigment.b);
  float dark=1.-smoothstep(.044,.145,density);
  float facing=max(0.,dot(V,N));
  float chestnut=smoothstep(.014,.044,density);
  float transmission=mix(.094,.386,chestnut);
  vec3 dye=mix(vec3(1.,.47,.13),vec3(1.,.79,.54),chestnut);
  vec3 absorption=mix(vec3(1.),dye*transmission,dark);
  // A broad sky reflection sweeps over the curved banks and is broken
  // up by the varying tilt of each lock. The inner roots stay dark.
  vec3 H=normalize(V+vec3(-.65,.96,.18));
  float ridge=dot(N,H)-.91+.095*dot(T,H);
  float ribbon=exp(-6.*pow2(dot(T,H)-.12));
  float bandLight=exp(-280.*ridge*ridge)*(.12+.88*ribbon);
  #ifdef CROP
    // Returning curls break the broad reflection into smaller arcs.
    bandLight*=.12+2.18*exp(-980.*ridge*ridge)*(.36+.64*ribbon);
  #endif
  float exposed=smoothstep(.018,.16,t)*smoothstep(.02,.5,facing);
  float bend=.3+.7*smoothstep(.012,.07,p.y);
  vec3 reflection=sky*(.32+.092*seed)*bandLight*exposed*bend*mix(.115,1.,chestnut);
  #ifdef DRAPED
    // The crown reflects a broader patch of sky than the loose waves.
    // Subdue its narrow white band while retaining the warm fibre colour.
    reflection*=mix(vec3(1.),vec3(.39,.317,.264),smoothstep(.012,.089,p.y));
    // A second, grazing sky reflection runs over the convex faces of
    // each wave. Local tangent keeps the highlights attached in motion.
    float bank=smoothstep(.015,.085,-p.z)*smoothstep(-.075,.045,-p.y);
    float glancing=dot(T,normalize(V+vec3(-.42,.54,.28)));
    float roll=exp(-24.*pow2(glancing-.08));
    float turn=exp(-14.*pow2(dot(T,V)+.32));
    reflection+=sky*vec3(1.,.88,.75)*bank*exposed*(.004+.069*roll+.024*turn)*(.50+.62*vHair.x);
  #endif
  vLit=(radiance*absorption+reflection*dark)*depth;
  #endif
}`

export const fibreFragment=`
#include <common>
uniform float msaa;
varying vec3 vLit;
varying vec4 vHair;
varying vec2 vEdge;
void main(){
  float coverage=vHair.z;
  #ifdef UNDERCOAT
    float strands=fract((vEdge.x+.024*sin(vHair.y*28.+vHair.w*19.))*17.);
    float breaking=smoothstep(.65,1.,vHair.y)*(.35+.65*strands);
    coverage*=1.-.63*breaking;
    coverage*=1.-smoothstep(.5,1.,abs(vEdge.x)+.25*strands);
    coverage=vHair.z<.001?0.:smoothstep(vHair.w-.12,vHair.w+.12,coverage);
  #else
    // Filter across the ribbon in pixel units. No screen-space random
    // threshold or end-on hard line when the camera moves.
    float aa=max(.001,fwidth(vEdge.x));
    float lateral=1.-smoothstep(max(.0,1.-aa),1.,abs(vEdge.x));
    coverage*=lateral;
    coverage=clamp(coverage*(1.19+.14*vHair.w),0.,1.);
  #endif
  if(coverage<(msaa<.5?.30:.065))discard;
  vec3 light=vLit;
  #ifdef UNDERCOAT
    light*=.83+.15*strands;
  #endif
  gl_FragColor=vec4(light,coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

