// Fit the two colour atlases to the same skin at the portrait ring.
import {finishPortrait} from './surface.js'
import {Color,Vector4} from './vendor/three.module.min.js'

// The portrait and body use different atlases. Fade their last few mm to a
// shared diffuse swatch, the same roughness and the authored ring normals.
export function skinBounce(m,part,fit,who){
  if(m.userData.eggBounce)return
  m.userData.eggBounce=true
  if(part!=='Arms'||!m.userData.studioMap)finishPortrait(m,fit)
  const previous=m.onBeforeCompile,key=m.customProgramCacheKey(),arm=part==='Arms'
  const surface=arm||part==='Neck'
  const tint=m.userData.eggTint={value:new Color(1,1,1)}
  const male=who==='leo'
  const ring=male?1.477:1.466
  const seam=arm?ring*fit.portraitScale+fit.portraitOffset[1]:ring
  const neck=new Color(fit.skin.neck)
  const mul=new Color(1,1,1)
  if(arm&&!m.userData.studioMap){
    const ref=new Color(fit.skin.face)
    mul.setRGB(neck.r/ref.r,neck.g/ref.g,neck.b/ref.b)
    if(m.map)mul.multiplyScalar(.6584/.96)
  }else mul.copy(neck)
  m.onBeforeCompile=function(s,r){
    previous.call(this,s,r)
    let f=s.fragmentShader
    if(surface){
      // Work in rest metres on every LOD. Texture masks move with the fingers.
      s.uniforms.eggRing={value:seam}
      s.uniforms.eggTone={value:mul}
      s.uniforms.eggFrame={value:arm?new Vector4(0,0,0,1):new Vector4(...fit.portraitOffset,fit.portraitScale)}
      s.vertexShader='varying vec3 eggRest;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\neggRest=position;')
      f=`uniform float eggRing;
        uniform vec3 eggTone;
        uniform vec4 eggFrame;
        varying vec3 eggRest;
        float eggGrain(vec2 at){
          vec2 q=floor(at),e=smoothstep(vec2(.0),vec2(1.),fract(at));
          vec4 cell=q.x+vec4(0.,1.,0.,1.)+157.*(q.y+vec4(0.,0.,1.,1.));
          vec4 r=fract(cell*.1031);
          r*=r*33.19+fract(cell*.059)*26.93;
          r=fract(r*(r+.91));
          return mix(mix(r.x,r.y,e.x),mix(r.z,r.w,e.x),e.y)-.5;
        }
      `+f
      f=f.replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        float eggJoin=(1.-smoothstep(.005,.014,abs(eggRest.y-eggRing)))*(1.-smoothstep(.08,.133,abs(eggRest.x)));
        vec3 collarPosition=eggRest*eggFrame.w+eggFrame.xyz;
        vec2 collarAxis=collarPosition.xz-vec2(-.011,.018);
        vec2 collarUV=vec2(.056*atan(collarAxis.x,collarAxis.y),collarPosition.y+.25*length(collarAxis));
        float visibility=1.-smoothstep(.00065,.0035,length(fwidth(collarUV)));
        if(eggJoin>0.){
          float grain=visibility*eggGrain(collarUV*1280.);
          float mottling=eggGrain(collarUV*292.);
          vec3 patchTone=eggTone*(1.+grain*.153+mottling*vec3(.046,.076,.086));
          diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*patchTone,eggJoin);
          roughnessFactor=mix(roughnessFactor,.55+.12*grain,eggJoin);
        }
      `)
      if(f.includes('skinBroad=normal;')){
        f=f.replace('#include <lights_physical_fragment>',`
          normal=normalize(mix(normal,skinBroad,.64*eggJoin));
          ${arm?`skinThin=.48*smoothstep(.134,.19,abs(eggRest.x))*(1.-smoothstep(${male?'.785,.843':'.734,.784'},eggRest.y))*smoothstep(.53,.61,eggRest.y);`:''}
          #include <lights_physical_fragment>`)
      }
    }
    if(!arm){
      s.uniforms.eggTint=tint
      f='uniform vec3 eggTint;\n'+f.replace('#include <lights_physical_fragment>',
        'diffuseColor.rgb*=eggTint;\n#include <lights_physical_fragment>')
    }
    s.fragmentShader=f
  }
  m.customProgramCacheKey=()=>key+'-collar4-'+part+(arm?who:'')
}
