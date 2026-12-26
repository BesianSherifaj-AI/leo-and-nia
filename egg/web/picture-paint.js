// Compact programs for ordinary paint and packed shadow depth. Keep authored
// material callbacks, skinned colour, procedural surfaces and glass on Three.
import * as T from './vendor/three.module.min.js'
import {soft} from './light.js'

const header=`precision highp float;
precision highp int;
precision highp sampler2DArray;
#define texture2D texture
#define texture2DGradEXT textureGrad
#define varying in
`
const vertex=`
precision highp float;
in vec3 position,normal,color;
in vec2 uv;
uniform mat4 projectionMatrix,modelViewMatrix,modelMatrix;
uniform mat3 normalMatrix,chart;
uniform vec3 tint;
out vec3 P,V,N,C;
out vec2 UV;
in mat4 instanceMatrix;
in vec3 instanceColor;
uniform bool batch,vertexTint;
#ifdef BONES
#define USE_SKINNING
in vec4 skinIndex,skinWeight;
#include <skinning_pars_vertex>
#endif
void main(){
  vec4 p=vec4(position,1.);
  vec3 n=normal;
  C=vertexTint?color*tint:tint;
  #ifdef BONES
    vec3 transformed=position,objectNormal=normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    p=vec4(transformed,1.);n=objectNormal;
  #endif
  if(batch){
    mat3 b=mat3(instanceMatrix);
    p=instanceMatrix*p;
    n=b*(n/max(vec3(1e-9),vec3(dot(b[0],b[0]),dot(b[1],b[1]),dot(b[2],b[2]))));
    C*=instanceColor;
  }
  V=-(modelViewMatrix*p).xyz;
  P=(modelMatrix*p).xyz;
  N=normalMatrix*n;
  UV=(chart*vec3(uv,1.)).xy;
  gl_Position=projectionMatrix*vec4(-V,1.);
}`
const fragment=header+`
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_MAX_MIP 7.0
#define CUBEUV_TEXEL_WIDTH 0.0026041666667
#define CUBEUV_TEXEL_HEIGHT 0.001953125
#include <packing>
#include <cube_uv_reflection_fragment>
struct DirectionalLight {vec3 direction,color;};
struct HemisphereLight {vec3 direction,skyColor,groundColor;};
struct PointLight {vec3 position,color;float distance,decay;};
struct DirectionalLightShadow {float shadowIntensity,shadowBias,shadowNormalBias,shadowRadius;vec2 shadowMapSize;};
uniform DirectionalLight directionalLights[3];
uniform HemisphereLight hemisphereLights[1];
uniform PointLight pointLights[NUM_POINT_LIGHTS];
uniform DirectionalLightShadow directionalLightShadows[2];
uniform mat4 directionalShadowMatrix[2];
uniform sampler2D directionalShadowMap[2];
uniform sampler2D albedo,emission,environment;
uniform mat4 viewMatrix;
uniform vec3 glow,haze;
uniform float density,opacity,rough,metal,cut,night;
uniform bool unlit,receiveShadow,early,flutes;
in vec3 P,V,N,C;
in vec2 UV;
out vec4 result;
${soft}
float shade(vec3 n){
  vec4 a=directionalShadowMatrix[0]*vec4(P+n*directionalLightShadows[0].shadowNormalBias,1.);
  vec2 edge=abs(a.xy-.5);
  float t=smoothstep(.39,.49,max(edge.x,edge.y));
  if(directionalLightShadows[1].shadowMapSize.x<16.)t=0.;
  float visibility=1.;
  if(t<1.)visibility=daylightShadow(directionalShadowMap[0],directionalLightShadows[0],a);
  if(t>0.){
    vec4 b=directionalShadowMatrix[1]*vec4(P+n*directionalLightShadows[1].shadowNormalBias,1.);
    visibility=mix(visibility,daylightShadow(directionalShadowMap[1],directionalLightShadows[1],b)*
      smoothstep(.02,.18,dot(mat3(viewMatrix)*n,directionalLights[0].direction)),t);
  }
  return visibility;
}
vec3 diffuse,f0,eye,n;
float a2;
vec3 direct(vec3 l,vec3 power){
  float nl=max(0.,dot(n,l));
  vec3 h=normalize(l+eye);
  float d=max(0.,dot(h,n));
  float t=d*d*(a2-1.)+1.;
  float spec=.25*a2/max(.00002,t*t);
  return (diffuse+f0*spec)*power*(nl*.31830989);
}
void main(){
  if(early){
    vec3 l=normalize(mat3(viewMatrix)*vec3(-.65,.9,.45));
    vec3 rgb=C*(.45+.64*max(0.,dot(normalize(N),l)));
    result=vec4(pow(clamp(rgb,.0,1.),vec3(.4545)),1.);return;
  }
  vec4 surface=texture(albedo,UV);
  float alpha=opacity*surface.a;
  if(alpha<cut)discard;
  vec3 base=C*surface.rgb;
  vec3 light=glow*texture(emission,UV).rgb;
  vec3 outColor=base;
  if(!unlit){
    n=normalize(N)*(gl_FrontFacing?1.:-1.);
    if(flutes){
      float u=atan(P.x,P.z)*(336./6.283185307);
      float pixel=max(fwidth(u),.0001);
      float f=fract(u)-.5;
      float groove=1.-smoothstep(.414-.5*pixel,.414+.5*pixel,abs(f));
      float edge=smoothstep(.28,.49,abs(f))*sign(f);
      float detail=1.-smoothstep(.42,1.28,pixel);
      vec3 tangent=mat3(viewMatrix)*normalize(vec3(P.z,0.,-P.x));
      n=normalize(n+.31*edge*detail*tangent);
      base*=mix(.933,.64+.36*groove+.026*cos(3.14159265*(u-.5)),detail);
    }
    eye=normalize(V);
    float r=clamp(rough+.3*length(fwidth(n)),.09,1.);
    a2=r*r*r*r;
    f0=mix(vec3(.04),base,metal);
    diffuse=base*(1.-metal);
    vec3 worldN=n*mat3(viewMatrix);
    float sun=receiveShadow?shade(worldN):1.;
    outColor=direct(directionalLights[0].direction,directionalLights[0].color*sun)
            +direct(directionalLights[2].direction,directionalLights[2].color);
    vec3 local=vec3(0.);
    for(int i=0;i<NUM_POINT_LIGHTS;i++){
      vec3 delta=pointLights[i].position+V;
      float d2=dot(delta,delta);
      float range=pointLights[i].distance;
      if(d2>=range*range||dot(n,delta)<=0.)continue;
      float t=d2/(range*range),fade=1.-t*t;
      float amp=fade*fade/max(.01,pow(d2,.5*pointLights[i].decay));
      local+=direct(normalize(delta),amp*pointLights[i].color);
    }
    vec3 ambient=mix(hemisphereLights[0].groundColor,hemisphereLights[0].skyColor,.5+.5*worldN.y);
    vec3 bounce=textureCubeUV(environment,worldN,1.).rgb;
    vec3 ray=normalize(mix(reflect(-eye,n),n,r*r))*mat3(viewMatrix);
    vec3 reflection=textureCubeUV(environment,ray,r).rgb;
    float f=pow(1.-max(0.,dot(n,eye)),5.);
    outColor+=diffuse*(.31831*ambient+bounce)+mix(f0,vec3(max(.04,1.-r)),f)*reflection;
    // The reflected warm room must not illuminate the far landscape.
    float outside=night*smoothstep(6.8,8.2,length(P.xz));
    outColor*=mix(vec3(1.),vec3(.145,.285,.62),outside);
    outColor+=light+local;
  }
  float fog=1.-exp(-density*density*V.z*V.z);
  result=vec4(mix(outColor,haze,fog),alpha*(1.-smoothstep(.36,.92,max(light.r,max(light.g,light.b)))));
}`

const shadowVertex=`
precision highp float;
precision highp sampler2DArray;
in vec3 position;
in vec2 uv;
out vec2 UV;
uniform mat4 modelViewMatrix,projectionMatrix;
in mat4 instanceMatrix;
uniform bool batch;
#ifdef BONES
#define USE_SKINNING
in vec4 skinIndex,skinWeight;
uniform int stride;
uniform highp sampler2DArray morphTargetsTexture;
uniform float morphTargetInfluences[128],morphTargetBaseInfluence;
#include <skinning_pars_vertex>
#endif
void main(){
  vec3 transformed=position;
  UV=uv;
  #ifdef BONES
    if(stride>0){
      ivec3 dim=textureSize(morphTargetsTexture,0);
      int point=gl_VertexID*stride;
      ivec2 xy=ivec2(point%dim.x,point/dim.x);
      transformed*=morphTargetBaseInfluence;
      for(int i=0;i<min(128,dim.z);i++){
        float w=morphTargetInfluences[i];
        if(w!=0.)transformed+=w*texelFetch(morphTargetsTexture,ivec3(xy,i),0).xyz;
      }
    }
    #include <skinbase_vertex>
    #include <skinning_vertex>
  #endif
  vec4 p=vec4(transformed,1.);
  if(batch)p=instanceMatrix*p;
  gl_Position=projectionMatrix*modelViewMatrix*p;
}`
const shadowFragment=header+`
#include <packing>
uniform sampler2D mask;
uniform float cut;
in vec2 UV;
out vec4 result;
void main(){
  if(cut>0.&&texture(mask,UV).a<cut)discard;
  result=packDepthToRGBA(gl_FragCoord.z);
}`
const value=x=>({value:x})
const identity=new T.Matrix3(),black=new T.Color(0)
const plain=T.Material.prototype.onBeforeCompile
export function simple(m,o){
  if(o.isSkinnedMesh)return !m.isMeshPhysicalMaterial&&!o.morphTargetInfluences&&
    m.isMeshStandardMaterial&&!m.normalMap&&!m.roughnessMap&&
    (m.onBeforeCompile===plain||['sleeve2','seam2'].includes(m.customProgramCacheKey()))
  return o.isMesh&&!o.isBatchedMesh&&!o.morphTargetInfluences&&
    (m.isMeshBasicMaterial||m.isMeshStandardMaterial)&&m.onBeforeCompile===plain&&
    !m.normalMap&&!m.roughnessMap&&!m.metalnessMap&&!m.alphaMap&&!m.aoMap&&!m.bumpMap&&
    !m.displacementMap&&!m.envMap&&!m.transmission&&!m.wireframe&&!m.lightMap&&!m.flatShading
}
export function createPaint(dark){
  const white=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1)
  white.needsUpdate=true
  const variants=new WeakMap(),depths=new Map(),owned=new Set()
  function depth(o,m){
    const attrs=o.geometry.morphAttributes
    const stride=attrs.color?3:attrs.normal?2:attrs.position?1:0
    if(o.customDepthMaterial&&!owned.has(o.customDepthMaterial)||!o.isSkinnedMesh&&stride||
       (attrs.position?.length||0)>128||m.displacementMap||m.alphaMap)return
    const cut=m.alphaTest>0?m.alphaTest:0
    const key=(o.isSkinnedMesh?'bones'+stride:o.isInstancedMesh?'batch':'plain')+(cut?'/'+m.id:'')
    let d=depths.get(key)
    if(!d){
      d=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:shadowVertex,fragmentShader:shadowFragment,
        defines:o.isSkinnedMesh?{BONES:1}:{},
        uniforms:{batch:value(!!o.isInstancedMesh),stride:value(stride),mask:value(cut?m.map||white:white),cut:value(cut),
          ...(!stride&&o.isSkinnedMesh?{morphTargetsTexture:value(null)}:{})}})
      d.name='EggShadow';depths.set(key,d);owned.add(d)
    }
    o.customDepthMaterial=d
    return d
  }
  function get(o,m,early=false){
    if(!early&&!simple(m,o))return m
    let pair=variants.get(m)
    const i=o.isSkinnedMesh?2:o.isInstancedMesh?1:0
    if(!pair){
      pair=[];variants.set(m,pair)
      const drop=()=>{for(const p of pair)if(p){p.dispose();owned.delete(p)}variants.delete(m);m.removeEventListener('dispose',drop)}
      m.addEventListener('dispose',drop)
    }
    if(pair[i])return pair[i]
    const p=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:vertex,fragmentShader:fragment,
      defines:i===2?{BONES:1}:{},lights:true,uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),
        night:dark,flutes:value(!!m.userData.flutes),batch:value(i===1),vertexTint:value(!!m.vertexColors),early:value(false),
        albedo:value(white),emission:value(white),environment:value(null),tint:value(m.color),chart:value(identity),
        rough:value(1),metal:value(0),opacity:value(1),cut:value(0),glow:value(new T.Color()),unlit:value(!!m.isMeshBasicMaterial),
        haze:value(black),density:value(0)}})
    p.name='EggPaint';p.defaultAttributeValues={color:[1,1,1],instanceColor:[1,1,1],uv:[0,0],normal:[0,1,0]}
    p.forceSinglePass=true
    pair[i]=p;owned.add(p)
    return p
  }
  function bind(p,m,scene,early=false){
    const u=p.uniforms
    if(u.early.value!==early){u.early.value=early;p.uniformsNeedUpdate=true}
    if(early){u.tint.value=m.color||black;return}
    if(m.map?.matrixAutoUpdate)m.map.updateMatrix()
    u.chart.value=m.map?.matrix||identity;u.albedo.value=m.map||white;u.emission.value=m.emissiveMap||white
    u.environment.value=scene.environment
    u.tint.value=m.color;u.opacity.value=m.opacity;u.cut.value=m.alphaTest
    u.glow.value.copy(m.emissive||black).multiplyScalar(m.emissiveIntensity??0)
    u.rough.value=m.roughness??1;u.metal.value=m.metalness||0
    u.haze.value=scene.fog?.color||black;u.density.value=m.fog?scene.fog?.density||0:0
    p.side=m.side;p.depthTest=m.depthTest;p.depthWrite=m.depthWrite;p.transparent=m.transparent
    p.blending=m.blending;p.polygonOffset=m.polygonOffset;p.polygonOffsetFactor=m.polygonOffsetFactor
    p.polygonOffsetUnits=m.polygonOffsetUnits;p.colorWrite=m.colorWrite
  }
  return {get,depth,bind,white,dispose(){for(const m of owned)m.dispose();white.dispose()}}
}
