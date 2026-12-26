// Each vertex reads one packed position/tangent, then looks up the same
// displacement field used by the shadow caster and the distance groom.
export const fibreVertex=`
#include <common>
#include <shadowmap_pars_vertex>
uniform highp isampler2D paths;
uniform sampler2D offsets;
uniform float pixels, widthScale, fullness, curveMix;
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
  vec2 weight=exp(-lobe*lobe*vec2(158.,58.));
  float edge=pow2(1.-max(0.,dot(N,V)));
  float back=pow2(max(0.,-dot(L,V)))*(.26+.74*edge);
  float glint=.69+.87*seed*seed;
  return tint*(.268*sinTL*wrap+.26*back)+
      (vec3(.034,.033,.031)*weight.x+sqrt(tint)*.17*weight.y)*glint*(.14+.86*wrap)*sinTL;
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
    // Close to the camera the inner locks only cast shadows.
    if(fullness<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
  #endif
  float t=position.y;
  int idx=(first+gl_InstanceID)*knots+int(t*float(knots-1)+.5);
  ivec4 packedPoint=texelFetch(paths,ivec2(idx&1023,idx>>10),0);
  vec3 p=vec3(packedPoint.xyz)/32000.;
  vec3 tangent=octa(packedPoint.w);
  #ifndef UNDERCOAT
    if(curveMix<1. && (int(t*float(knots-1)+.5)&1)==1){
      ivec3 left=texelFetch(paths,ivec2((idx-1)&1023,(idx-1)>>10),0).xyz;
      ivec3 right=texelFetch(paths,ivec2((idx+1)&1023,(idx+1)>>10),0).xyz;
      p=mix(vec3(left+right)/64000.,p,curveMix);
    }
  #endif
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
      float front=(.058+.12*smoothstep(.163,.334,y)-.037*smoothstep(.372,.5,y))*flank;
      float rear=(.112+.014*smoothstep(.19,.27,y)-.014*smoothstep(.31,.44,y))*flank;
      float tilt=1.-abs(normalize(mat3(modelMatrix)*fromChest[1].xyz).y);
      float gap=(sideOfBody>0.?front:rear)+.005*tilt;
      float delta=gap-sideOfBody*(q.z+.019);
      float amount=.5*(delta+sqrt(delta*delta+.00012))*smoothstep(.12,.19,y);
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
  #else
    radius=.000045*widthScale*(.28+fiber.z/255.)*(.15+.85*fade);
    float diameter=2.*radius*scale/px;
    coverage=min(1.,diameter)*mix(.53,1.,smoothstep(95.,160.,fiber.z));
    radius=max(.53*px/scale,radius);
  #endif
  vec3 localN=vec3(p.x,max(-.065,p.y),p.z*.77);
  if(p.y<-.08)localN.y*=.23;
  vec3 N=normalize(normalMatrix*localN);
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
  float value=.45+1.42*vHair.x;
  float depth=mix(.58,1.,smoothstep(.067,.119,vEdge.y));
  float root=mix(.52,1.09,smoothstep(.0,.57,t));
  float pale=smoothstep(.055,.54,max(max(pigment.r,pigment.g),pigment.b));
  vec3 tint=pigment*mix(value*value,.62*value,pale)*root;
  tint*=mix(1.,.65+.35*smoothstep(.0,.42,t),pale);
  float phase=2.*seed-1.;
  vec3 sky=ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    sky+=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5+.5*dot(N,hemisphereLights[0].direction));
  #endif
  float band=dot(T,normalize(V+normalize(vec3(-.44,.74,.31))));
  float broad=exp(-18.*pow2(band-.10+.07*phase));
  vec3 radiance=sky*(tint*.54+.004+broad*(.006+.066*sqrt(tint))*(.50+seed));
  #if NUM_DIR_LIGHTS > 0
    float vis;
    #pragma unroll_loop_start
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vis=1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && UNROLLED_LOOP_INDEX == 0
        DirectionalLightShadow sh=directionalLightShadows[0];
        vis=.25+.75*sunShadow(directionalShadowMap[0],sh,vDirectionalShadowCoord[0]);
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
    radiance*=.86;
  #endif
  vLit=radiance*depth;
  #endif
}`

export const fibreFragment=`
#include <common>
uniform float msaa;
varying vec3 vLit;
varying vec4 vHair;
varying vec2 vEdge;
float strandNoise(vec2 p){
  return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));
}
void main(){
  float coverage=vHair.z;
  float noise=strandNoise(gl_FragCoord.xy);
  #ifdef UNDERCOAT
    float strands=fract((vEdge.x+.024*sin(vHair.y*28.+vHair.w*19.))*17.);
    float breaking=smoothstep(.65,1.,vHair.y)*(.35+.65*strands);
    coverage*=1.-.63*breaking;
    coverage*=1.-smoothstep(.5,1.,abs(vEdge.x)+.25*strands);
    coverage=vHair.z<.001?0.:smoothstep(vHair.w-.12,vHair.w+.12,coverage);
  #else
    // Stable subpixel extinction. Offset the MSAA thresholds between
    // neighbouring fibres so overlapping fine hairs can fill every sample.
    coverage=clamp((coverage-.18*vHair.w)*1.21,0.,1.);
    coverage=smoothstep(vHair.w-.28,vHair.w+.28,coverage);
  #endif
  if(msaa<.5){if(coverage<noise)discard;coverage=1.;}
  else if(coverage<.09)discard;
  vec3 light=vLit;
  #ifdef UNDERCOAT
    light*=.53+.43*strands;
  #endif
  gl_FragColor=vec4(light,coverage);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

