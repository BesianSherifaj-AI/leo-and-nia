// Metre-space rain patterns stay on the pane when the viewer moves.
// No water on the lens or inside the room.
import * as T from './vendor/three.module.min.js'

const weather=`
uniform float water,seconds,darkness;
varying vec3 worldWet;
float phaseAt(vec2 k){
  vec3 p=fract(k.xyx*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float pools(vec2 x){
  vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(phaseAt(i),phaseAt(i+vec2(1.,0.)),f.x),
    mix(phaseAt(i+vec2(0.,1.)),phaseAt(i+vec2(1.)),f.x),f.y);
}
`
const droplets=`
vec3 bead(vec2 p,float speed){
  float lane=floor(p.x),seed=phaseAt(vec2(lane,32.));
  p.y+=seed*9.+speed*(.55+seed)*seconds;
  vec2 cell=floor(p),f=fract(p)-.5;
  float size=phaseAt(cell);
  f.x+=.21*sin(3.*seed+p.y*1.8)+.065*sin(p.y*4.);
  f.y*=.64;
  float d=length(f);
  float r=.035+.19*size*size;
  float drop=1.-smoothstep(r-.03,r+.012,d);
  float tail=smoothstep(.0,.06,f.y)*(1.-smoothstep(.025,.055,abs(f.x)))*(.32-f.y);
  return vec3(f/max(.03,r)*drop,drop+tail);
}
`
function install(m,uniforms,glass){
  const previous=m.onBeforeCompile,cache=m.customProgramCacheKey()
  m.customProgramCacheKey=()=>cache+(glass?'-drops':'-wet')
  m.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec3 worldWet;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      worldWet=(modelMatrix*vec4(transformed,1.)).xyz;`)
    let code=weather+(glass?'uniform samplerCube roomImage;\nuniform float roomReady;\n'+droplets:'')+shader.fragmentShader
    if(glass){
      code=code.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 pane=vec2(7.*atan(worldWet.x,worldWet.z),worldWet.y);
        vec3 drop=vec3(0.);
        if(water>.001){
          drop=bead(pane*vec2(12.,7.),.42)+.73*bead(pane*vec2(38.,28.)+6.,0.);
          drop*=water*(1.-smoothstep(5.,15.,length(vViewPosition)));
          normal=normalize(normal+vec3(.67*drop.xy,0.));
        }
        float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
        diffuseColor.a=clamp(.081+.55*pow(grazing,3.)+.33*drop.z,.065,.64);`)
        .replace('#include <opaque_fragment>',`
          #ifdef ENVMAP_TYPE_CUBE_UV
            vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            vec3 sheen=textureCubeUV(envMap,envMapRotation*ray,.09).rgb;
            outgoingLight=mix(outgoingLight,sheen,.68);
          #endif
          // A weak double reflection through the opposite pane. The probe
          // is always the last complete cube, never the face being drawn.
          float outside=smoothstep(7.,10.,length(cameraPosition.xz));
          if(roomReady*darkness*outside>.01){
            vec3 through=inverseTransformDirection(-normalize(vViewPosition),viewMatrix);
            vec3 inside=textureLod(roomImage,through,1.75).rgb;
            outgoingLight+=min(inside,vec3(2.))*(.34+.24*grazing)*outside*darkness;
          }
          diffuseColor.a+=darkness*.037;
          outgoingLight+=vec3(.65,.77,.88)*drop.z*max(.0,drop.y);
          #include <opaque_fragment>`)
    }else{
      code=code.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float puddle=0.;
        if(water>.001){
          float wetPlace=pools(worldWet.xz*1.7)*.57+pools(worldWet.xz*.54)*.35+pools(worldWet.xz*8.)*.08;
          puddle=water*smoothstep(.52,.715,wetPlace);
          roughnessFactor=mix(roughnessFactor,.13,.24*water+.73*puddle);
          diffuseColor.rgb*=1.-water*.24-.19*puddle;
        }`).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(puddle>.03){
          vec2 q=worldWet.xz*5.;
          float age=fract(seconds*1.73+phaseAt(floor(q)));
          vec2 centre=fract(q)-.5;
          float r=length(centre);
          float wave=sin(66.*r-27.*age)*exp(-26.*abs(r-age*.43))*(1.-age);
          normal=normalize(normal+mat3(viewMatrix)*vec3(centre.x,0.,centre.y)*wave*puddle*.23);
        }`).replace('#include <opaque_fragment>',`
        if(darkness>.001){
          float distanceFromWall=max(0.,length(worldWet.xz)-6.94);
          float a=atan(worldWet.x,worldWet.z);
          float openings=1.-smoothstep(2.19,2.41,abs(a));
          float rib=smoothstep(.04,.24,abs(sin(12.*a)));
          float penumbra=mix(.37+.63*rib,1.,smoothstep(.1,3.,distanceFromWall));
          float pool=openings*exp(-distanceFromWall*.68)*penumbra;
          float footpath=exp(-distanceFromWall*.4)*exp(-19.*a*a);
          outgoingLight*=mix(vec3(1.),vec3(.13,.26,.56),darkness);
          outgoingLight+=darkness*diffuseColor.rgb*vec3(1.,.33,.1)*(.55*pool+.15*footpath);
        }
        #include <opaque_fragment>`)
    }
    shader.fragmentShader=code
  }
  m.needsUpdate=true
}
export function createWeather(darkness={value:0},roomImage={value:null},roomReady={value:0}){
  const u={darkness,roomImage,roomReady,water:{value:0},seconds:{value:0}}
  let first=true
  return {
    glass(m){m.envMapIntensity=2.1;m.forceSinglePass=true;install(m,u,true)},
    ground(outside){
      const land=outside?.children.find(m=>m.geometry?.type==='CircleGeometry'&&m.geometry.parameters.radius>30&&m.material?.map)
      if(land?.material.isMeshStandardMaterial)install(land.material,u,false)
    },
    update(s,dt){
      const rain=s.sky?.weather==='rain'?1:0
      u.water.value=T.MathUtils.lerp(u.water.value,rain,first?1:1-Math.exp(-Math.min(.12,dt)*(rain?.94:.24)))
      if(!s.paused)u.seconds.value+=Math.min(.12,dt)
      first=false
    }
  }
}
