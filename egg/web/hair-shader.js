// At a distance the skin's baked baby hairs merge into a dense band
// underneath the actual fringe. Preserve the sideburns and close view.
export const filterHairline=`
  float frontRoots=max(0.,variation.w)*(1.-smoothstep(17.,46.,azimuth));
  float footprint=max(fwidth(part),fwidth(azimuth));
  float edge=1.-smoothstep(54.,70.,part+.005*azimuth*azimuth+1.4*sin(.37*skinRest.x));
  root*=1.-frontRoots*mix(.91*edge*smoothstep(.38,1.16,footprint),.95,smoothstep(1.35,3.1,footprint));
`

// All visible layers, including the lining under the part, must respond
// to the same dye. Keep achromatic colours neutral under a coloured lamp.
export const hairLight=`
vec3 hairLight(vec3 power,vec3 tint,float density){
  vec3 strand=tint/max(.0001,max(tint.r,max(tint.g,tint.b)));
  float chroma=1.-min(strand.r,min(strand.g,strand.b));
  // Dark pigment absorbs some of the weak channels on a second pass.
  strand*=1.-.13*(1.-strand)*(1.-smoothstep(.06,.34,density));
  strand=mix(vec3(1.),strand,smoothstep(.21,.46,chroma));
  float energy=dot(power,vec3(.56,.32,.12));
  float limit=.028+.76*density+.86*sqrt(density);
  vec3 body=mix(energy*strand,power,.085);
  return body*((1.29-.27*smoothstep(.065,.4,density))*limit/(limit+energy));
}`

// Each vertex reads one packed position/tangent, then looks up the same
// displacement field used by the shadow caster and the distance groom.
export const fibreVertex=`
#include <common>
#include <shadowmap_pars_vertex>
uniform highp isampler2D paths;
uniform sampler2D offsets;
uniform float pixels, widthScale, fullness, simplified, sampleEnd;
uniform float volume;
uniform int knots, first, axes;
#ifdef DRAPED
uniform mat4 inChest,fromChest;
#endif
attribute vec4 fiber;
varying vec3 vLit;
#ifdef PONYTAIL
  varying float vTie;
#endif
#if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
  varying vec2 vSheen;
#endif
#ifndef HAIR_DEPTH
#include <packing>
#include <lights_pars_begin>
uniform vec3 pigment,rootTint;
#ifdef DRAPED
${hairLight}
#endif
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
  #if defined(DRAPED) && defined(LAYERED)
    vec2 weight=exp(-lobe*lobe*vec2(174.,78.));
  #else
    vec2 weight=exp(-lobe*lobe*vec2(97.,35.));
  #endif
  float edge=pow2(1.-max(0.,dot(N,V)));
  float back=pow2(max(0.,-dot(L,V)))*(.26+.74*edge);
  float glint=.79+.38*seed*seed;
  #ifdef DRAPED
    // Internal reflection passes through the dye. Taking a square root
    // of each colour channel independently bleaches the second lobe.
    vec3 internal=tint*inversesqrt(max(.012,max(tint.r,max(tint.g,tint.b))));
  #else
    vec3 internal=sqrt(tint);
  #endif
  return tint*(.31*sinTL*wrap+.48*back*vec3(1.18,.92,.66))+
      (vec3(.033,.031,.028)*weight.x+internal*.21*weight.y)*glint*(.14+.86*wrap)*sinTL;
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
  #if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT) && !defined(SOFT) && !defined(FLY)
    // Only body locks can write the depth core. The sparse overlay is
    // drawn by the soft pass, so skip its vertex work on this pass.
    if(volume>.5&&fiber.z<211.){gl_Position=vec4(2.,2.,2.,1.);return;}
  #endif
  float t=position.y;
  float seed=fract(.75487766*float(gl_InstanceID)+.13);
  #ifdef FLY
    float arc=t;
    t=(floor(seed*float(knots-7))+floor(t*7.+.5))/float(knots-1);
  #endif
  int idx=(first+gl_InstanceID)*knots+int(t*float(knots-1)+.5);
  ivec4 packedPoint=texelFetch(paths,ivec2(idx&1023,idx>>10),0);
  vec3 p=vec3(packedPoint.xyz)/32000.;
  vec3 tangent=octa(packedPoint.w);
  float sparse=0.;
  #if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
    sparse=volume*step(93.,fiber.z)*(1.-step(211.,fiber.z));
    if(sparse>.5){
      float clear=smoothstep(.05,.26,t)*(1.-smoothstep(.38,.91,t));
      vec3 outward=normalize(vec3(p.x,.65*max(.0,p.y),p.z*.75));
      p+=outward*(.0016*clear);
    }
  #endif
  float along=t;
  #if !defined(UNDERCOAT) && !defined(BEARD)
    if(fiber.z<65.)along*=clamp((fiber.z-10.)/52.,0.,1.);
  #endif
  vec3 shift=texture(offsets,vec2((7.*along+.5)/8.,(fiber.x+.5)/144.)).xyz;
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
      #ifdef LAYERED
      if(mod(fiber.w,128.)==124.){
        // A lock riding over the shoulder must stay above the contact
        // until it reaches the rounded outer face. Blend through the
        // crest in the moving chest frame to avoid a hard crease.
        vec3 rest=vec3(packedPoint.xyz)/32000.;
        float follow=smoothstep(.073,.132,-rest.y)*(1.-smoothstep(.17,.255,-rest.y));
        q=mix(q,rest+vec3(0.,-.018,0.),follow*.89);
        // The shoulder surface slopes down away from the neck, then
        // rounds into the chest on either side of the collar.
        float height=.147+.48*(abs(q.x)-.09)+.45*max(0.,q.z+.01);
        float over=height+4.2*pow2(q.z+.031);
        q.y+=max(0.,-over-q.y)*smoothstep(.085,.13,-rest.y)*(1.-smoothstep(.165,.214,-rest.y));
        q.z+=sideOfBody*max(0.,gap-sideOfBody*(q.z+.019))*smoothstep(.159,.218,-rest.y);
        vec3 crest=(fromChest*vec4(q,1.)).xyz;
        p=mix(crest,p,smoothstep(.175,.245,-rest.y));
      }
      #endif
    }
  #endif
  #ifdef FLY
    // These fine hairs share the actual moving knots of the surface
    // locks. Only the middle of the short free arc leaves the lock.
    vec3 outwards=normalize(vec3(p.x,max(.0,p.y),p.z*.75));
    float lift=sin(arc*3.14159);
    #ifdef CROP
      lift*=.16;
    #endif
    float reach=mix(.0027+.0062*seed,.005+.010*seed*seed,volume);
    p+=lift*(reach*outwards+.0026*sin(seed*30.+arc*3.)*cross(tangent,outwards));
  #endif
  vec3 viewPos=(modelViewMatrix*vec4(p,1.)).xyz;
  vec3 T=normalize(mat3(modelViewMatrix)*tangent);
  vec3 V=normalize(-viewPos);
  vec3 side=cross(T,V);
  side*=inversesqrt(max(1.e-8,dot(side,side)));
  vec3 across=side;
  float scale=length(modelViewMatrix[0].xyz);
  float px=2.*max(.012,-viewPos.z)/(pixels*projectionMatrix[1][1]);
  float fade=1.-smoothstep(.73,1.,t);
  #ifdef DRAPED
    fade=1.-smoothstep(.85,1.,t);
    #ifdef LAYERED
      fade=1.-smoothstep(.882,1.,t);
    #endif
  #endif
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
        #ifdef LAYERED
          radius*=smoothstep(.0,.2,t);
        #endif
        viewPos=(modelViewMatrix*vec4(p*(1.-.11*brow),1.)).xyz;
      #elif !defined(HAIR_DEPTH)
        radius*=1.-.87*brow;
        coverage*=1.-.91*brow;
        viewPos=(modelViewMatrix*vec4(p*(1.-.05*brow),1.)).xyz;
      #endif
    #endif
  #else
    #ifdef BEARD
      radius=.00056*(1.-.86*t*t);
      coverage=.96;
    #else
      float edge=mod(fiber.w,128.)/127.;
      float fine=smoothstep(100.,153.,fiber.z);
      float emergence=mix(.025+.18*edge,1.,smoothstep(.0,.116,t));
      float width=mix(.00024,.0083,fine)*(.58+.76*seed);
      #ifdef CROP
        width*=.28+.38*smoothstep(-.018,.046,p.y);
        width*=.62+.38*smoothstep(-.025,.015,p.y);
      #endif
      #ifdef LAYERED
        #ifdef CROP
          // Width here is a radius. The exposed layer is 2-4 mm wide.
          float w=fiber.z>210.?.0042:fiber.z>145.?.00235:.0015;
          width=fiber.z<100.?.00017:w*(.667+.666*seed);
          width*=mix(.34,1.,smoothstep(-.019,.056,p.y));
          fade=1.-pow(t,1.61);
          emergence=mix(.034,1.,smoothstep(.0,.34,t));
        #else
          width*=fiber.z>210.?1.1:fiber.z>145.?.74:.35;
          width*=1.+sparse*(fiber.z>145.?.28:.48)*(1.-.62*simplified);
          width*=1.+.12*smoothstep(.47,.79,t);
          // The top of the head already has a continuous lining.
          // Let fine tips and the painted strands cross the upper seam.
          width*=1.-.34*smoothstep(.049,.088,p.y);
          // Loose cheek sections taper independently of the long waves.
          width*=mix(1.,edge*(1.-.54*t*(1.-edge)),smoothstep(.13,.44,t));
          // Only widen the bottom row at the temple. The transported
          // axes follow the head when the camera looks down the part.
          if(fiber.z>210.){
            float fan=smoothstep(.054,.079,abs(p.x))*smoothstep(-.021,.034,p.z)*
                      smoothstep(-.073,-.024,p.y)*(1.-smoothstep(.05,.081,p.y));
            width*=1.+.47*fan;
          }
          if(mod(fiber.w,128.)==124.){
            float collar=smoothstep(.02,.075,-p.y)*(1.-smoothstep(.142,.215,-p.y));
            width*=1.+collar*(fiber.z>145.?.65:.26);
          }
          emergence=mix(.065,1.,smoothstep(.0,.106,t));
        #endif
      #endif
      radius=width*widthScale*emergence*(.045+.955*fade);
      #ifdef CROP
        radius*=mix(.8,1.,smoothstep(-.034,.018,p.y));
      #endif
      coverage=mix(.38,1.,smoothstep(.0,.085,t)+edge*(1.-smoothstep(.0,.085,t)));
      int off=idx+axes;
      vec3 comb=vec3(texelFetch(paths,ivec2(off&1023,off>>10),0).xyz)/32000.;
      if(fiber.z<65.){
        radius=max(.000083,.63*px/scale)*(.42+.58*fade);
        coverage=.72*fade;
      }else{
        side=mat3(modelViewMatrix)*comb/scale;
      }
    #endif
    #if defined(CROP) && !defined(LAYERED)
      // The clipped lining replaces the separated comb teeth at the nape.
      float croppedEnd=smoothstep(-.028,.018,p.y);
      coverage*=croppedEnd;
      radius*=croppedEnd;
    #endif
    #if defined(LAYERED) && defined(CROP)
      float rim=mod(fiber.w,128.)/127.;
      coverage*=mix(.07*smoothstep(.0,.47,t),1.,smoothstep(.03,.95,rim));
      // The 12 mm scissors layer blends into the short undergrowth.
      // Its tips should not stamp individual dark dashes on bare skin.
      float fringe=smoothstep(-.017,.043,p.y);
      #ifdef SCISSOR
        // Retain the thinning upper edge over the ear and feather it
        // into the sideburn. Below the ear the clipped lining takes over.
        float ear=smoothstep(.048,.071,abs(p.x))*smoothstep(-.026,.012,p.y)*
                  (1.-smoothstep(.043,.074,abs(p.z)));
        fringe=max(fringe,.40*ear);
        radius*=1.+.10*ear;
      #endif
      coverage*=.09+.91*fringe;
      radius*=mix(.13,1.,smoothstep(.07,.92,rim))*(.4+.6*fringe);
    #endif
    #ifdef FLY
      side=normalize(cross(T,V)+vec3(1e-7));
      #ifdef DRAPED
        radius=max(.000055,1.02*px/scale);
      #else
        radius=max(.000055,.64*px/scale);
      #endif
      coverage=lift*min(1.,.000068/radius)*mix(1.,.60,volume);
    #endif
    coverage*=smoothstep(0.,min(36.,sampleEnd*.12+.01),sampleEnd-float(gl_InstanceID));
  #endif
  vec3 localN=vec3(p.x,max(-.065,p.y),p.z*.77);
  if(p.y<-.08)localN.y*=.23;
  // Light follows the closed shape of the crown and drape. Interpolating
  // this field gives the same normal to crossing cards at the same place.
  vec3 envelope=vec3(p.x*.94,clamp((p.y-.009)*.90,-.017,.104),p.z*.72);
  localN=mix(localN,envelope,volume);
  vec3 N=normalize(normalMatrix*localN);
  #if !defined(UNDERCOAT) && !defined(BEARD)
    // Grazing fibres need a finer outline than the locks in the interior.
    float grazing=smoothstep(.04,.38,abs(dot(N,V)));
    coverage*=mix(.96,1.,grazing);
    radius*=mix(.95,1.,grazing);
    #if defined(CROP) && defined(LAYERED)
      // Retain the dense centre while thinning the silhouette.
      radius*=mix(.75,1.,grazing);
      coverage*=mix(.84,1.,grazing);
    #endif
    #ifdef DRAPED
      float outline=smoothstep(.097,.123,abs(p.x))*(1.-smoothstep(.07,.19,-p.y));
      coverage*=1.-mix(.15,.26,volume)*outline;
      radius*=1.-.07*outline;
    #endif
  #endif
  #ifdef PONYTAIL
    // Squeeze the two card layers at the tie and let them open below.
    vec3 knot=vec3(packedPoint.xyz)/32000.-vec3(0.,.062,-.125);
    float tie=1.-smoothstep(.036,.063,length(knot));
    vTie=dot(knot.yz,vec2(.64,.77));
    radius=mix(radius,min(radius,.0042),tie);
  #endif
  #if defined(DRAPED) && defined(LAYERED) && !defined(FLY) && !defined(UNDERCOAT)
    // Measure perpendicular to the projected strand. A wide card can
    // be a fraction of a pixel edge-on. Keep a centre pixel plus a
    // soft skirt and scale down opacity as its real width falls.
    float minimum=1.27*px/scale;
    float projected=dot(side,across)*radius;
    float support=max(0.,minimum-abs(projected));
    side=side*radius+across*(projected<0.?-support:support);
    radius=1.;
    coverage*=1.-.79*support/minimum;
  #endif
  vHair=vec4(fiber.y/255.,t,coverage,seed);
  vEdge=vec2(position.x,fiber.z);
  viewPos+=side*(position.x*radius*scale);
  gl_Position=projectionMatrix*vec4(viewPos,1.);
  vec3 transformedNormal=N;
  vec4 worldPosition=modelMatrix*vec4(p,1.);
  #include <shadowmap_vertex>
  #ifndef HAIR_DEPTH
  // Interpolate lighting along each fine fibre. Discarding a subpixel
  // sample must not also waste four shadow taps and all the light lobes.
  float value=mix(.61+1.02*vHair.x,.90+.43*vHair.x,volume);
  #ifdef LAYERED
    value+=(1.-volume)*.53*smoothstep(.43,.76,vHair.x);
  #endif
  float depth=mix(.58,1.,smoothstep(.061,.116,length(localN)));
  float root=mix(.72,1.28,smoothstep(.0,.82,t));
  float pale=smoothstep(.055,.54,max(max(pigment.r,pigment.g),pigment.b));
  vec3 tint=mix(rootTint,pigment,smoothstep(.035,.31,t))*mix(value*value,.62*value,pale)*root;
  tint*=mix(vec3(1.),vec3(1.53,1.48,1.35),volume);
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
  vec3 radiance=sky*(tint*.67+.005+broad*(.005+.09*sqrt(tint))*(.82+.36*seed));
  #if NUM_DIR_LIGHTS > 0
    float vis;
    #pragma unroll_loop_start
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vis=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && UNROLLED_LOOP_INDEX == 0
        DirectionalLightShadow sh=directionalLightShadows[0];
        float shade=sunShadow(directionalShadowMap[0],sh,vDirectionalShadowCoord[0]);
        vis=mix(.42+.58*shade,.62+.38*shade,volume);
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
    radiance*=mix(.97,.81,volume);
  #endif
  // Multiple internal reflections are absorbed fastest in dark hair.
  // Keep the reflection from the cuticle nearly neutral.
  float density=max(max(pigment.r,pigment.g),pigment.b);
  float dark=1.-smoothstep(.044,.145,density);
  float facing=max(0.,dot(V,N));
  float chestnut=smoothstep(.014,.044,density);
  float transmission=mix(.46,.56,chestnut);
  vec3 dye=mix(vec3(1.,.82,.71),vec3(1.,.85,.72),chestnut);
  vec3 absorption=mix(vec3(1.),dye*transmission,dark);
  // A broad sky reflection sweeps over the curved banks and is broken
  // up by the varying tilt of each lock. The inner roots stay dark.
  vec3 H=normalize(V+vec3(-.65,.96,.18));
  float ridge=dot(N,H)-.91+.095*dot(T,H);
  float ribbon=exp(-6.*pow2(dot(T,H)-.12));
  float bandLight=exp(-220.*ridge*ridge)*(.15+.85*ribbon);
  #ifdef CROP
    // Returning curls break the broad reflection into smaller arcs.
    bandLight*=.32+.77*exp(-320.*ridge*ridge)*(.45+.55*ribbon);
  #endif
  float exposed=smoothstep(.018,.16,t)*smoothstep(.02,.5,facing);
  float bend=.3+.7*smoothstep(.012,.07,p.y);
  vec3 reflection=sky*(.32+.092*seed)*bandLight*exposed*bend*mix(.135,.59,chestnut);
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
    #ifdef LAYERED
      float wave=exp(-19.*pow2(dot(T,H)-.18+.067*phase));
      reflection+=sky*vec3(1.,.78,.59)*(.006+.03*wave)*exposed*(.58+.74*seed);
    #endif
  #endif
  #if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
    // Interpolate the reflection angle. Evaluating the two peaks
    // after interpolation avoids stamping the tessellation into shine.
    float upper=.52+.48*smoothstep(.012,.075,p.y);
    float shineAngle=dot(T,H);
    if(volume>.5){
      vec3 drapeH=normalize(V+vec3(-.42,.25,.62));
      shineAngle=mix(shineAngle,dot(T,drapeH),1.-smoothstep(-.056,.037,p.y));
    }
    vSheen=vec2(shineAngle,sky.g*upper*(.19+.81*exposed)*depth);
    reflection*=1.-.49*upper;
    reflection+=sky*.027*exposed*upper*ribbon;
  #endif
  // Limit the amber cast of warm indoor lights on dark hair. Preserve
  // red dye by restricting the adaptation to low pigment luminance.
  float amber=smoothstep(1.74,3.1,radiance.r/max(.001,radiance.b));
  vec3 neutral=dot(radiance,vec3(.25,.55,.20))*vec3(1.11,1.,.92);
  radiance=mix(radiance,neutral,amber*dark*.55);
  // Preserve a weak, broad sky reflection on dark hair at dusk.
  vLit=(radiance*absorption+reflection*dark+sky*(.003+.005*broad))*depth;
  #ifdef DRAPED
    // Preserve the light and shadow across a wave without letting the
    // sky and the lamp give adjacent locks different dye colours.
    vLit=hairLight(vLit,tint,density);
  #endif
  #if defined(CROP) && defined(LAYERED)
    vLit=mix(vLit,sqrt(max(vec3(.0001),vLit))*.135,.29);
    float brim=1.-smoothstep(.01,.074,p.y);
    vLit+=sky*vec3(1.,.82,.68)*(.007+.019*brim+.008*broad)*(.53+seed);
    vLit+=sky*vec3(1.,.83,.68)*(.009+.007*seed)*exp(-10.*pow2(dot(T,H)+.06))*exposed;
    // Reduce isolated glints on the shorter undergrowth.
    float clipped=smoothstep(.035,.057,abs(p.x))*(1.-smoothstep(.04,.073,p.y));
    vLit=mix(vLit,.46*vLit+.31*pigment+.008*sky,clipped);
  #endif
  #endif
}`

export const fibreFragment=`
#include <common>
uniform float msaa;
uniform float volume;
uniform float simplified;
uniform sampler2D locks;
varying vec3 vLit;
#ifdef PONYTAIL
  varying float vTie;
#endif
#if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
  varying vec2 vSheen;
#endif
varying vec4 vHair;
varying vec2 vEdge;
void main(){
  float coverage=vHair.z;
  vec3 light=vLit;
  float u=vEdge.x*.5+.5;
  float bank=floor(vHair.w*8.);
  float bias=-.44;
  #if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
    float span=fwidth(vEdge.x);
    float thin=smoothstep(.13,.54,span);
    float ends=smoothstep(.32,.73,vHair.y);
    bias+=thin+.58*ends;
  #endif
  float sparse=0.;
  #if defined(DRAPED) && defined(LAYERED) && !defined(UNDERCOAT)
    sparse=volume*step(93.,vEdge.y)*(1.-step(211.,vEdge.y));
  #endif
  float row=.008+.984*vHair.y;
  #ifdef UNDERCOAT
    row*=1.-.058*volume;
  #endif
  vec4 tex=texture2D(locks,vec2((bank+u)*.125,(sparse+row)*.5),bias);
  #ifdef UNDERCOAT
    light*=mix(.53+.29*tex.r,.67,volume);
    coverage*=mix(smoothstep(.04,.56,tex.a),tex.a,volume);
  #else
    #ifndef BEARD
      if(vEdge.y<65.)tex=vec4(.8,.65,.5,1.-smoothstep(.38,1.,abs(vEdge.x)));
    #endif
    // The bevel and changes of fibre direction break up the two lobes.
    float crest=1.-vEdge.x*vEdge.x;
    if(vEdge.y<100.)coverage*=.67;
    float ridge=.32+.79*tex.r+.56*tex.g+.28*(tex.b-.5);
    #ifdef LAYERED
      ridge+=.12*(tex.g-.45);
    #endif
    #if defined(CROP) && defined(LAYERED)
      ridge=mix(.97,ridge,.64);
    #endif
    #if defined(DRAPED) && defined(LAYERED)
      // Reduce the contrast of overlapping planes close to the roots.
      float crown=1.-smoothstep(.09,.26,vHair.y);
      ridge=mix(.99,ridge,1.02+.07*crown);
      // Fade fine relief into the atlas mean as more texels fit a pixel.
      float mean=.96-.15*smoothstep(.73,.92,vHair.y);
      ridge=mix(ridge,mean,ends*(.16+.08*smoothstep(1.,6.,64.*span)));
      float shift=.28*(tex.g-.5)+.54*(tex.b-.5);
      float a=vSheen.x+shift+.043*(vHair.w-.5);
      float primary=exp(-122.*pow2(a-.076));
      float secondary=exp(-73.*pow2(a+.119));
      float fibre=.12+1.21*tex.g+.28*tex.r;
      // Only a narrow surface sparkle can escape the pigment.
      vec3 first=mix(vec3(.095,.078,.061),vec3(.115,.090,.068),volume);
      vec3 second=1.22*light+volume*vec3(.059,.036,.022);
      light+=vSheen.y*fibre*(primary*first+secondary*second);
      // Reserve the fine, brighter fibres for the surface layer.
      if(vEdge.y>100.&&vEdge.y<145.)light*=1.27+.28*crown;
      light*=1.+(1.-volume)*smoothstep(.52,.72,vHair.x)*(.37+1.06*tex.g);
      light*=1.+sparse*smoothstep(.025,.28,vHair.y)*(.16+.92*(vHair.x-.5)+.31*(tex.g-.5));
    #endif
    // The strand tone travels with the texture instead of the card
    // cross-section. Give the same fibre a gently shaded cuticle.
    float strandTone=1.+1.72*(tex.r-.60)+volume*.31*(tex.g-.5);
    light*=mix(ridge*ridge*(.75+.31*crest),strandTone,volume);
    float fray=abs(vEdge.x)+.42*(.5-tex.g)+.18*(.5-tex.b);
    float tip=mix(.84,1.,tex.g);
    coverage*=1.-smoothstep(tip,tip+.095,vHair.y);
    // Reach full sample coverage in the core of each clump. Without
    // this, identical MSAA masks leave a grey veil on bright skies.
    if(vEdge.y>110.)coverage=min(1.,1.23*coverage);
    #ifdef DRAPED
      // Retain some of the neighbouring strand at unresolved card edges.
      float oldCoverage=smoothstep(.01,.64,tex.a)*(1.-smoothstep(.39,.99,mix(fray,abs(vEdge.x),.34)));
      float bodyTips=(1.-sparse)*smoothstep(.63,.91,vHair.y);
      // Integrate the sparse layer into the screen footprint. Let the
      // single hairs carry more coverage where several share a sample.
      float fibreAlpha=tex.a+.70*sparse*sqrt(tex.a)*(1.-tex.a)*(1.-.54*simplified);
      coverage*=mix(oldCoverage,fibreAlpha*(1.+.26*bodyTips),volume);
    #else
      coverage*=smoothstep(.03,.73,tex.a)*(1.-smoothstep(.38,.90,fray));
    #endif
    #ifdef CROP
      coverage*=mix(.16,1.,smoothstep(.01,.19,vHair.y))*(1.-smoothstep(.59,1.,vHair.y));
    #endif
  #endif
  #ifdef FLY
    coverage=vHair.z*(1.-smoothstep(.14,1.,abs(vEdge.x)));
    light=vLit*1.16;
    if(coverage<.008)discard;
  #elif defined(LAYERED) && !defined(UNDERCOAT)
    // The core reserves depth once. The second draw visits the same
    // instances in order, from the dense underlayer to the fine tips.
    if(vEdge.y>210.){
      float solid=.94;
      #ifdef DRAPED
        solid=mix(.31,.99,smoothstep(.085,.29,vHair.y))*(1.-.30*smoothstep(.53,.95,vHair.y));
      #endif
      coverage=max(coverage,(1.-volume)*vHair.z*solid*(1.-smoothstep(.59,.96,abs(vEdge.x)))*
        (1.-smoothstep(.61,.97,vHair.y))*smoothstep(.01,.14,vHair.y));
      light*=.89;
    }
    #ifdef DRAPED
      // A subpixel strand cannot resolve the atlas or four discrete
      // coverage samples. Blend its projected width with a soft edge.
      float edge=1.-smoothstep(.28,1.,abs(vEdge.x));
      float line=vHair.z*edge*(1.-smoothstep(.83,1.,vHair.y));
      coverage=mix(coverage,mix(.84-.35*thin,.39-.16*sparse,volume)*line,thin*(1.-.68*volume));
      // A single depth sample at a free end also leaves a dark AO spot
      // on the surface behind it. Only broad locks should write depth.
      // Stagger the depth cutoff through the tapered tips. A single
      // threshold cuts every card across the same row of the wave.
      float end=vHair.y+.08*(vHair.w-.5)+.06*(.5-tex.g);
      float core=(vEdge.y<145.||thin>.19||sparse>.5)?1.01:mix(.84,.94,volume)+
        mix(.17,.068,volume)*smoothstep(.68,.925,end);
    #else
      const float core=.5;
    #endif
    #ifdef SOFT
      if(coverage>=core||coverage<.012)discard;
    #else
      if(coverage<core)discard;
      coverage=msaa<.5?1.:coverage;
    #endif
  #else
    if(coverage<(msaa<.5?.39:.07))discard;
  #endif
  #ifdef PONYTAIL
    // Keep the cinch registered to the guide as the tail swings.
    float wrap=1.-smoothstep(.003,.0055,abs(vTie));
    light*=1.-.79*wrap*smoothstep(.42,.51,vHair.y)*(1.-smoothstep(.65,.73,vHair.y));
  #endif
  gl_FragColor=vec4(light,coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
