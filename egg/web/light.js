import * as T from './vendor/three.module.min.js'
import {lamp as pointLamp,createLamps} from './lamps.js'
import {lots,plot} from './places.js'
import {createVisibility} from './visibility.js'
import {pass} from './post.js'

const {smoothstep:smooth,clamp,lerp}=T.MathUtils,rad=Math.PI/180
const v=()=>new T.Vector3(),colour=n=>new T.Color(n)
// Seconds a shadow may stand before it is drawn again. Lips and jaw of a speaker in close view move faster than the
// idle clock: an older shadow would trail the mouth over the chin.
export function shadowPause(people,lips,probe){
  if(Object.values(people||{}).some(p=>!p.away&&(p.action||p.air||p.gesture||p.walk||p.held||p.heldLeft||p.ride)))return .028
  return lips?.045:probe?.079:.094
}
export function direction(sky,out=v()){
  const {sun}=sky
  if(Number.isFinite(sun?.az)&&Number.isFinite(sun?.alt)){
    const a=sun.az*rad,h=sun.alt*rad
    return out.set(Math.sin(a)*Math.cos(h),Math.sin(h),-Math.cos(a)*Math.cos(h))
  }
  // Free clock. North is -Z. East at six, west at eighteen.
  const a=((sky.hour??12)-6)*Math.PI/12
  return out.set(Math.cos(a),.84*Math.sin(a),.543*Math.sin(a)).normalize()
}
export function daylight(y,overcast,inside){
  const day=smooth(y,-.16,.28),sun=smooth(y,-.02,.32),warm=1-smooth(y,.025,.53)
  const strength=lerp(.155,4.7,sun)*(1-.94*overcast)
  const exposure=lerp(1.48,lerp(.77,.98,inside),day)*(1+.11*overcast)
  return {day,warm,strength,exposure}
}
export function adaptExposure(from,to,dt){return lerp(from??to,to,1-Math.exp(-clamp(dt||1/60,.001,30)*(to>from?.62:1.12)))}

// A small blocker search estimates separation in light space. Widen only the
// penumbra, leaving contact points sharp. Stable Poisson taps stay on the light grid.
export const soft=`
float daylightShadow(sampler2D map,DirectionalLightShadow light,vec4 sc){
  vec3 p=sc.xyz/sc.w;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
  p.z+=light.shadowBias;
  vec2 texel=1./light.shadowMapSize;
  if(light.shadowMapSize.x<=800.){
    // Compare the four nearest steps, then blend by the place between them: a smooth edge for the same four reads.
    vec2 at=p.xy*light.shadowMapSize-.5,f=fract(at),q=(floor(at)+.5)*texel;
    vec4 lit=step(vec4(p.z),vec4(unpackRGBAToDepth(textureLod(map,q,0.)),unpackRGBAToDepth(textureLod(map,q+vec2(texel.x,0.),0.)),
      unpackRGBAToDepth(textureLod(map,q+vec2(0.,texel.y),0.)),unpackRGBAToDepth(textureLod(map,q+texel,0.))));
    return mix(1.,mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y),light.shadowIntensity);
  }
  float gap=0.;
  const vec2 taps[12]=vec2[12](vec2(-.35,.18),vec2(.13,-.39),vec2(.43,.31),vec2(-.58,-.46),
    vec2(.03,.81),vec2(.66,-.42),vec2(-.76,.49),vec2(-.19,-.95),
    vec2(.94,.03),vec2(-.98,-.09),vec2(.52,.8),vec2(.01,.02));
  float count=0.;
  for(int k=0;k<4;k++){
    float b=unpackRGBAToDepth(textureLod(map,p.xy+texel*taps[k]*3.,0.));
    if(b<p.z-.0004){gap+=p.z-b;count+=1.;}
  }
  // The wide map (1024) needs a filter broader than its own steps, or they show as teeth on a wall.
  float width=(light.shadowMapSize.x<=1100.?2.6:.92)+min(3.7,gap/max(1.,count)*light.shadowRadius);
  float value=0.;
  for(int k=0;k<12;k++)value+=step(p.z,unpackRGBAToDepth(textureLod(map,p.xy+texel*width*taps[k],0.)));
  return mix(1.,value/12.,light.shadowIntensity);
}`
const original=T.ShaderChunk.lights_fragment_begin
// This renderer has no shadowed point lights. Keep a compact loop and
// skip unpowered lamps before evaluating the skin or cloth BRDF.
const pointLights=original.replace(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_POINT_LIGHTS;[\s\S]*?#pragma unroll_loop_end/,`
  for(int i=0;i<NUM_POINT_LIGHTS;i++){
    if(max(max(pointLights[i].color.r,pointLights[i].color.g),pointLights[i].color.b)<=0.)continue;
    getPointLightInfo(pointLights[i],geometryPosition,directLight);
    if(directLight.visible)RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }`)
const localLights=pointLights.replace(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_SPOT_LIGHTS;[\s\S]*?#pragma unroll_loop_end/,`
  for(int i=0;i<NUM_SPOT_LIGHTS;i++){
    if(max(max(spotLights[i].color.r,spotLights[i].color.g),spotLights[i].color.b)<=0.)continue;
    getSpotLightInfo(spotLights[i],geometryPosition,directLight);
    if(directLight.visible)RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }`)
const cascades=localLights.replace(/directLight\.color \*= .*?getShadow\( directionalShadowMap.*?;/,`
#if NUM_DIR_LIGHT_SHADOWS == 2
  #if UNROLLED_LOOP_INDEX == 0
    if(receiveShadow){
      vec2 edge=abs(vDirectionalShadowCoord[0].xy-.5);
      float blend=directionalLightShadows[1].shadowMapSize.x<16.?0.:smoothstep(.39,.49,max(edge.x,edge.y));
      float a=blend<1.?daylightShadow(directionalShadowMap[0],directionalLightShadows[0],vDirectionalShadowCoord[0]):1.;
      // The wide map has 4 cm steps. Light that only grazes a wall would stretch them into a comb, so let it go out there.
      float b=blend>0.?daylightShadow(directionalShadowMap[1],directionalLightShadows[1],vDirectionalShadowCoord[1])*
        smoothstep(.02,.18,dot(geometryNormal,directLight.direction)):1.;
      directLight.color*=mix(a,b,blend);
    }
  #endif
#else
  directLight.color*=receiveShadow?daylightShadow(directionalShadowMap[ i ],directionalLightShadow,vDirectionalShadowCoord[ i ]):1.;
#endif`)
const opaque=T.ShaderChunk.opaque_fragment
// Preserve a source mask in a channel that opaque HDR draws otherwise set
// to one. Transparent glass and alpha-tested hair keep their coverage.
const mask=opaque+`
#if defined(STANDARD) && defined(OPAQUE) && !defined(ALPHA_TO_COVERAGE) && !defined(USE_TRANSMISSION)
  gl_FragColor.a=1.-smoothstep(.36,.92,max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b)));
#endif
`
const pars=T.ShaderChunk.shadowmap_pars_fragment
const penumbra=pars+'\n#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0\n'+soft+'\n#endif\n'
// Scope Three's two shader changes to the picture being compiled. The ID
// renderer and material hooks keep their original shader chunks.
export function litRender(draw){
  const chunks=T.ShaderChunk
  chunks.opaque_fragment=mask;chunks.lights_fragment_begin=cascades;chunks.shadowmap_pars_fragment=penumbra
  try{return draw()}finally{chunks.opaque_fragment=opaque;chunks.lights_fragment_begin=original;chunks.shadowmap_pars_fragment=pars}
}

const xAxis=v(),yAxis=v(),centre=v(),north=new T.Vector3(0,1,0)
export function snapShadow(target,dir,span,size,out=v()){
  xAxis.crossVectors(north,dir)
  if(xAxis.lengthSq()<1e-6)xAxis.set(1,0,0)
  xAxis.normalize();yAxis.crossVectors(dir,xAxis).normalize()
  const grid=2*span/size
  const snap=a=>Math.round(a/grid)*grid
  return out.copy(target).addScaledVector(xAxis,snap(target.dot(xAxis))-target.dot(xAxis))
    .addScaledVector(yAxis,snap(target.dot(yAxis))-target.dot(yAxis))
}
function cascade(light,dir,focus,span,size,refresh){
  const sh=light.shadow,c=sh.camera
  if(sh.mapSize.x!==size){
    sh.map?.dispose();sh.map=null;sh.mapSize.set(size,size);refresh=true
  }
  snapShadow(focus,dir,span,size,centre)
  const distance=span+18,far=distance*2
  if(c.right!==span||c.far!==far){
    Object.assign(c,{left:-span,right:span,bottom:-span,top:span,near:.05,far})
    c.updateProjectionMatrix()
  }
  light.position.copy(centre).addScaledVector(dir,distance)
  light.target.position.copy(centre);light.target.updateMatrixWorld()
  sh.normalBias=clamp(1.34*span/size,.002,.026)
  sh.bias=-.0008*span/size-.000018
  sh.radius=far*.006*size/span
  sh.needsUpdate=refresh||!sh.map
  sh.autoUpdate=false
}

// All three atlases have identical CubeUV layout. Crossfade *linear*
// radiance and the last complete room capture, never a half-written cube.
const blend=`varying vec2 uv0;
uniform sampler2D forest,sunset,night;
uniform samplerCube room;
uniform vec3 weights,tint;
uniform float interior;
vec3 ray(vec2 p,out float lod){
  float n=clamp(exp2(floor(log2(511.999-p.y)) - 1.),16.,128.);
  p.y-=512.-4.*n;
  float extra=floor(p.x/(3.*n));
  lod=clamp(7.-log2(n)+extra*.58,0.,6.);
  int face=int(floor(mod(p.x/n,3.))+3.*floor(p.y/n));
  vec2 a=2.*(mod(p,n)-1.)/(n-2.)-1.;
  if(face==0)return vec3(1.,a.y,a.x);
  if(face==1)return vec3(-a.x,1.,-a.y);
  if(face==2)return vec3(-a.x,a.y,1.);
  if(face==3)return vec3(-1.,a.y,-a.x);
  if(face==4)return vec3(-a.x,-1.,a.y);
  return vec3(a.x,a.y,-1.);
}
void main(){
  vec3 sky=texture2D(forest,uv0).rgb*weights.x+texture2D(sunset,uv0).rgb*weights.y+texture2D(night,uv0).rgb*weights.z;
  float lod;
  vec3 d=ray(gl_FragCoord.xy,lod);
  vec3 bounce=textureLod(room,d,lod).rgb;
  gl_FragColor=vec4(mix(sky*tint,min(bounce,vec3(4.)),interior*mix(.84,.38,smoothstep(1.,5.,lod))),1.);
}`
async function atlas(name){
  const res=await fetch(new URL('./textures/sky/'+name+'.rgb9',import.meta.url))
  if(!res.ok)throw Error('Sky texture unavailable: '+name)
  const data=new Uint32Array(await res.arrayBuffer())
  if(data.length!==384*512)throw Error('Wrong sky texture size')
  const t=new T.DataTexture(data,384,512,T.RGBFormat,T.UnsignedInt5999Type)
  t.internalFormat='RGB9_E5';t.needsUpdate=true
  return t
}
function environment(gl){
  const u={roomReady:{value:0},forest:{value:null},sunset:{value:null},night:{value:null},room:{value:null},
    weights:{value:v()},tint:{value:colour(0xffffff)},interior:{value:0}}
  const mixer=pass(blend,u),maps=['forest','sunset','night']
  const target=new T.WebGLRenderTarget(384,512,{type:gl.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false})
  target.texture.mapping=T.CubeUVReflectionMapping
  let loaded=false,disposed=false,dirty=true,stamp='',last='',index=-1,complete=false,cube,published,rig,age=0,captures=0
  const ready=Promise.all(maps.map(async k=>{
    const map=await atlas(k)
    if(disposed)map.dispose();else u[k].value=map
  })).then(()=>loaded=true).catch(e=>{console.warn(e);return false})
  function update(scene,day,warm,cloud,indoor,probe,key,dt,run){
    if(!loaded)return
    const approach=1-Math.exp(-dt*2.4)
    u.interior.value+=((probe&&complete?indoor:0)-u.interior.value)*approach
    const id=[day,warm,cloud,u.interior.value].map(x=>Math.round(x*128)).join(',')
    if(dirty||id!==stamp){
      u.weights.value.set(day*(1-warm),day*warm,1-day)
      u.tint.value.setRGB(.93,.99,1.1).lerp(colour(0xffd8bb),warm*.37)
        .lerp(colour(0xadc7ff),1-day).lerp(colour(0xd6e3ee),cloud*.6)
      u.tint.value.multiplyScalar(lerp(.092,.335,day)*(1-.22*cloud))
      run('sky',()=>mixer.draw(gl,target))
      dirty=false;stamp=id
    }
    scene.environment=target.texture
    age+=dt
    if(!probe)return
    if(index<0&&last!==key&&(!complete||age>3)){
      last=key;index=0;age=0
      if(!cube){
        cube=new T.WebGLCubeRenderTarget(128,{type:target.texture.type,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
        rig=new T.CubeCamera(.12,210,cube);rig.position.set(0,1.55,0)
        rig.coordinateSystem=gl.coordinateSystem;rig.updateCoordinateSystem();rig.updateMatrixWorld()
      }
    }
    if(index<0||!scene.children.find(l=>l.isDirectionalLight&&l.castShadow)?.shadow.map)return
    run('probe',()=>{
      const old=gl.shadowMap.autoUpdate,pending=gl.shadowMap.needsUpdate
      gl.shadowMap.autoUpdate=false;gl.shadowMap.needsUpdate=false
      cube.texture.generateMipmaps=index===5
      try{
        gl.setRenderTarget(cube,index)
        gl.render(scene,rig.children[index])
      }finally{gl.shadowMap.autoUpdate=old;gl.shadowMap.needsUpdate=pending}
      if(++index===6){
        index=-1
        const spare=published
        published=cube;cube=spare
        u.room.value=published.texture;u.roomReady.value=1;dirty=true;complete=true;captures++
      }
    })
  }
  return {update,ready,room:u.room,roomReady:u.roomReady,texture:target.texture,mixer,info:()=>({loaded,captures,interior:u.interior.value}),
    dispose(){disposed=true;for(const k of maps)u[k].value?.dispose();mixer.dispose();target.dispose();cube?.dispose();published?.dispose()}}
}

// The decorating module already owns the star catalogue, clouds and telescope.
// Its real sky coordinates also drive the attenuated solar beam and aureole.
function atmosphere(dome){
  if(!dome?.material?.uniforms?.sunDir)return
  const mat=dome.material
  if(!mat.fragmentShader.includes('vec3 q=normalize(d)'))return
  mat.fragmentShader=mat.fragmentShader.replace('gl_FragColor=vec4(c,1.);',`
    float height=max(q.y,0.);
    float airMass=1./max(.08,height+.15*pow(max(.5,height*90.+3.885),-1.253));
    float cosine=clamp(dot(q,sunDir),-1.,1.);
    float phase=.75*(1.+cosine*cosine);
    vec3 extinction=exp(-airMass*vec3(.045,.083,.157));
    vec3 scatter=(1.-extinction)*phase*vec3(.43,.635,1.);
    float beam=smoothstep(-.1,.12,sunDir.y)*(1.-min(.96,k))*clamp(1.22-cloud,.02,1.);
    float mie=.012/pow(max(.018,1.79-1.78*cosine),1.42);
    if(night>.01&&disc<.5){
      vec3 equator=frame*q;
      vec2 tile=vec2(atan(equator.z,equator.x),asin(clamp(equator.y,-1.,1.)))*145.;
      vec2 id=floor(tile);
      float star=h(id+71.);
      float d=length(fract(tile)-.18-.64*vec2(h(id),h(id+43.)));
      float width=clamp(.5*length(fwidth(tile)),.058,.36);
      float visibility=smoothstep(-.01,.18,q.y)*(1.-k)*night;
      c+=vec3(.42,.58,.95)*visibility*smoothstep(.981,1.,star)*exp(-d*d/(width*width));
    }
    if(disc<.5)c+=scatter*(1.-night)*.62+sunCol*beam*(mie+9.*smoothstep(.999978,.999995,cosine));
    gl_FragColor=vec4(c,1.-beam*smoothstep(.99993,.999995,cosine));`)
  mat.needsUpdate=true
}

// Project the reflected ray onto the room boundary before sampling a probe
// at its centre. Do this only on shiny indoor surfaces with a fixed position.
export function roomReflection(mat,amount){
  if(!mat?.isMeshStandardMaterial||mat.userData.roomReflection)return
  mat.userData.roomReflection=true
  const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>key+'-room'
  mat.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    shader.uniforms.roomMix=amount
    const code=T.ShaderChunk.envmap_physical_pars_fragment.replace('vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );',`
      vec3 origin=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz-vec3(0.,1.55,0.);
      vec3 limit=mix(vec3(-6.94,-1.55,-6.94),vec3(6.94,5.9,6.94),step(vec3(0.),reflectVec));
      vec3 hit=(limit-origin)/(reflectVec+vec3(1e-6));
      float dist=max(.0,min(min(hit.x,hit.y),hit.z));
      reflectVec=normalize(mix(reflectVec,normalize(origin+dist*reflectVec),roomMix*(1.-roughness*.65)));
      vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>','uniform float roomMix;\n'+code)
  }
  mat.needsUpdate=true
}

function buildingLights(){
  const lamps=[pointLamp(0xffcca0,0,6,2),pointLamp(0xffcca0,0,6,2)]
  let previous='',positions=[]
  function illuminate(s,camera,day,dt){
    const key=(s.world||[]).map(w=>w.id+'/'+w.lot+'/'+w.cells.length).join(',')
    if(previous!==key){
      previous=key;positions=[]
      for(const w of s.world||[]){
        const lot=lots[w.lot]
        if(!lot)continue
        const a=lot.yaw+Math.PI,unit=plot.size*plot.far
        for(const [x,y,z,c] of w.cells){
          if(c!=='#fff1a8')continue
          const dx=(x-(plot.cells-1)*.5)*unit,dz=(z-(plot.cells-1)*.5)*unit
          positions.push(v().set(lot.x+dx*Math.cos(a)+dz*Math.sin(a),(y+.5)*unit,lot.z-dx*Math.sin(a)+dz*Math.cos(a)))
        }
      }
    }
    let first,second,d1=400,d2=400
    for(const p of positions){
      const d=p.distanceToSquared(camera.position)
      if(d<d1){second=first;d2=d1;first=p;d1=d}
      else if(d<d2){second=p;d2=d}
    }
    for(const [i,p] of [first,second].entries()){
      const lamp=lamps[i],on=p&&lamp.position.equals(p)
      if(p&&!on&&lamp.intensity<.08)lamp.position.copy(p)
      lamp.intensity=lerp(lamp.intensity,on?5.5*(1-day):0,1-Math.exp(-dt*6))
    }
  }
  return {lamps,illuminate}
}

export function createLight(gl){
  const hemi=new T.HemisphereLight(),sun=new T.DirectionalLight(),far=new T.DirectionalLight(0xffffff,0)
  const rim=new T.DirectionalLight(),shared=createLamps(),buildings=buildingLights(),env=environment(gl),roomMix={value:0}
  const dir=v(),spot=v(),front=v(),offset=v(),sunset=colour(0xffac6a),noon=colour(0xffefda),moon=colour(0xa1bfff)
  const lights=[sun,far,hemi,rim,...buildings.lamps,...shared.pool]
  const windowAt=v().set(-5.1,2.42,4.32),bounceAt=v().set(.9,1.96,5.05)
  const windowTone=colour(0xfff4e0),evening=colour(0xffdcba)
  const dark={value:0},roomLights=[],glows=[]
  let windowLight,bounce
  // Only cutout hair or leaves benefit from sample coverage. Blended
  // eyelashes and labels need their own transparency untouched.
  const cutouts=new Set()
  let msaa=true
  function coverage(m){
    if(m.alphaToCoverage!==msaa){m.alphaToCoverage=msaa;m.needsUpdate=true}
  }
  const eyes=new WeakSet()
  function cornea(m){
    if(eyes.has(m)||!m.customProgramCacheKey().includes('wet-eye'))return
    eyes.add(m)
    const previous=m.onBeforeCompile
    m.onBeforeCompile=function(s,r){
      previous.call(this,s,r)
      s.uniforms.windowAt={value:windowAt};s.uniforms.bounceAt={value:bounceAt};s.uniforms.nightfall=dark
      s.fragmentShader='uniform vec3 windowAt,bounceAt;uniform float nightfall;\n'+s.fragmentShader.replace(
        /outgoingLight\+=room\*mix\(lid,[^;]+;/,`
        vec3 origin=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec3 panel=normalize(windowAt-origin);
        vec3 lamp=normalize(bounceAt-origin);
        float footprint=clamp(length(fwidth(ray)),.03,.42);
        float a=distance(ray,panel),b=distance(ray,lamp);
        // A small eye spreads its highlight over a pixel. The light in it stays the same, so it must fade.
        float windowGleam=(1.-smoothstep(.12,.21+.49*footprint,a))*pow(.165/(.165+.245*footprint),2.)*mix(1.,.34,nightfall);
        float lampGleam=(1.-smoothstep(.035,.075+.37*footprint,b))*pow(.055/(.055+.185*footprint),2.);
        outgoingLight+=mix(lid,1.,.75)*clamp(.65+room,.65,1.3)*
          (vec3(1.,.93,.8)*windowGleam*1.68+vec3(1.,.79,.57)*lampGleam*.72);
        `)
    }
  }
  function added({child}){
    child.traverse(o=>{
      const m=o.material
      if(m?.isMeshPhysicalMaterial&&m.name==='Eye')cornea(m)
      if(m?.alphaTest>0&&!m.transparent&&!cutouts.has(m)){
        cutouts.add(m);coverage(m)
        const remove=()=>{cutouts.delete(m);m.removeEventListener('dispose',remove)}
        m.addEventListener('dispose',remove)
      }
    })
  }
  const visible=createVisibility()
  let world,frame=0,cloud,exposure,sceneState={},skyMesh,room=false,pendant
  const lastSpot=v().setScalar(Infinity),lastNear=v(),lastBeam=v()
  let shadowAge=0,lastRevision,lastGeometry=0
  function attach(scene,decor){
    if(scene!==world){
      world?.removeEventListener('childadded',added);cutouts.clear()
      world=scene;scene.environment=env.texture;sun.castShadow=far.castShadow=true
      scene.add(...lights);added({child:scene})
      scene.addEventListener('childadded',added)
    }
    if(decor){
      room=true
      visible.set(decor.outside)
      for(const lamp of [...(decor.room?.children||[])])if(lamp.isPointLight){
        roomLights.push(lamp)
        scene.add(lamp)
      }
      // The highest lamp that shines is the one over the room, wherever the house hangs it.
      pendant=roomLights.filter(o=>o.intensity>0).sort((a,b)=>b.position.y-a.position.y)[0]
      ;[windowLight,bounce]=roomLights.filter(o=>o.intensity===0)
      // Large additive sprites turn into opaque-looking discs seen edge on.
      for(const o of decor.fx?.children||[])if(o.isSprite&&o.material.blending===T.AdditiveBlending&&o.scale.x>.5){
        o.scale.multiplyScalar(.26);glows.push(o)
      }
      skyMesh=decor.outside?.children.find(o=>o.userData.sky)
      atmosphere(skyMesh)
    }
  }
  function prepare(scene,camera,dt,q,run){
    if(world!==scene)attach(scene)
    // Capture and viewer pages both have coverage samples, including low.
    const {s={},focus,practice=false,lens=false}=sceneState
    const sky=practice?{hour:10}:s.sky||{hour:10}
    const fullDt=clamp(dt||1/60,.001,30)
    dt=Math.min(fullDt,.12)
    const wet=({rain:1,snow:.78,cloudy:.62})[sky.weather]||0
    cloud=lerp(cloud??wet,wet,1-Math.exp(-fullDt*1.4))
    const cam=camera.position
    const inside=room&&!practice?1-smooth(Math.hypot(cam.x,cam.z,Math.max(0,cam.y-3)*1.45),5.9,8.7):0
    direction(sky,dir)
    const y=dir.y,{day,warm,strength,exposure:ev}=daylight(y,cloud,inside)
    dark.value=1-day
    const desired=practice?.89:ev
    exposure=adaptExposure(exposure,desired,fullDt)
    if(skyMesh?.material.uniforms?.sunDir)skyMesh.material.uniforms.sunDir.value.copy(dir)
    if(dir.y<-.02){
      if(sky.moon?.alt>0)direction({sun:sky.moon},dir)
      else dir.negate()
    }
    const sunUp=dir.y
    dir.y=Math.max(.035,dir.y);dir.normalize()
    const studio=!room||practice
    if(studio&&!sky.sun)dir.set(.72,Math.max(.28,sunUp),-.7).normalize()
    sun.color.copy(noon).lerp(sunset,warm).lerp(moon,1-day)
    // Both beams go dark at the handover. The moon reflects its real phase.
    const phase=sky.moon?(sky.moon.alt>0?.18+.82*(sky.moon.lit??.5):0):1
    const beam=y>=-.02?smooth(y,-.02,.04):smooth(-y,.02,.14)*phase
    sun.intensity=strength*(studio?.78:1)*(1-.28*inside)*beam
    hemi.color.setRGB(.77,.865,1).lerp(moon,.54*(1-day))
    hemi.groundColor.setRGB(.81,.66,.51).lerp(colour(0x8493bd),1-day)
    // Eyes and cameras open up in the dark. Outside there is no lamp to help them.
    hemi.intensity=lerp(lerp(.2,.055,inside),.84,day)+.26*cloud*day
    // The direction is tied to the rear glazing, never to the camera.
    rim.position.set(4.35,3.45,-4.6)
    rim.color.setRGB(.96,.92,.84).lerp(moon,(1-day)*.82)
    rim.intensity=studio?.58:lerp(.054,.29,day)
    if(practice)for(const lamp of roomLights)lamp.intensity=0
    else if(pendant){
      pendant.intensity*=lerp(.55,1,day)
      if(!['party','ocean'].includes(sky.lights)){
        if(windowLight){
          windowLight.position.copy(windowAt)
          windowLight.color.copy(windowTone).lerp(sunset,warm*day*.65).lerp(evening,1-day)
          windowLight.intensity=lerp(Math.min(7.6,pendant.intensity*.44),6.45,day)*(1-.23*cloud)
        }
        if(bounce){
          bounce.position.copy(bounceAt)
          bounce.color.copy(pendant.color)
          bounce.intensity=lerp(pendant.intensity*.43,3.6,day)
        }
      }
      for(const sprite of glows)sprite.material.opacity=Math.min(sprite.material.opacity,.115)
    }
    camera.getWorldDirection(front)
    spot.copy(focus||cam)
    if(!focus)spot.addScaledVector(front,2.4)
    // Follow the nearest visible person without moving the wide map each step.
    let best=Infinity,lips=false
    if(!studio&&!lens)for(const p of Object.values(s.people||{})){
      if(p.away||p.hidden)continue
      offset.set(p.x,p.y+1,p.z).sub(cam)
      const distance=offset.length()
      if(distance<.6||distance>10||offset.dot(front)<distance*.76)continue
      if(p.speaking&&distance<3.5)lips=true
      if(distance>=best)continue
      spot.set(p.x,p.y+1,p.z);best=distance
    }
    sun.castShadow=far.castShadow=true
    sun.shadow.intensity=far.shadow.intensity=q.cast===false?0:1
    // An idle standing pose has only slow cloth and breathing motion.
    // Camera drift inside the padded frustum does not change light space.
    shadowAge+=dt
    const changed=frame===0||!room||practice||lens||lastRevision!==s.news?.n||
      lastGeometry!==gl.info.memory.geometries||lastNear.distanceToSquared(spot)>.04||
      lastBeam.distanceToSquared(dir)>.000016
    const redraw=changed||shadowAge>=shadowPause(s.people,lips,q.probe)
    if(redraw){
      lastRevision=s.news?.n;lastGeometry=gl.info.memory.geometries;shadowAge=0
      lastNear.copy(spot);lastBeam.copy(dir)
    }
    const span=studio?2.65:q.far?3.65:best<3.5?5.1:11
    cascade(sun,dir,spot,span,q.shadow,q.cast===false?false:redraw)
    if(q.far){
      const at=focus||spot,refresh=frame%20===0||at.distanceToSquared(lastSpot)>9||changed&&frame%8===0
      cascade(far,dir,at,22,q.far,refresh)
      if(refresh)lastSpot.copy(at)
    }
    else cascade(far,dir,spot,22,1,false)
    gl.shadowMap.autoUpdate=false
    gl.shadowMap.needsUpdate=sun.shadow.needsUpdate||far.shadow.needsUpdate
    buildings.illuminate(s,camera,day,dt)
    shared.update(scene,cam)
    if(room&&scene.fog&&!practice){
      scene.fog.density*=1+.62*cloud+.52*(1-day)
      if(skyMesh?.material.uniforms?.top&&!lens){
        const {top,low}=skyMesh.material.uniforms
        top.value.lerp(colour(0x6c7a88),cloud*day*.78)
        low.value.lerp(colour(0xaab5bd),cloud*day*.65)
        top.value.lerp(colour(0x02091c),1-day)
        low.value.lerp(colour(0x142b46),1-day)
        scene.fog.color.copy(low.value)
      }
    }
    const key=[Math.floor((sky.light??sky.hour)*3),sky.weather,sky.lights,s.news?.n,s.world?.length,
      s.lines?.length,s.paint?.length,Math.floor(gl.info.memory.geometries/40)].join('/')
    env.update(scene,day,warm,cloud,inside,room&&!practice&&!lens&&q.probe&&(inside>.2||day<.55&&cam.lengthSq()<1225),key,dt,run)
    roomMix.value=env.info().interior
    frame++
    return exposure
  }
  function focusDistance(camera,q){
    const {shot,practice,lens}=sceneState
    if(!shot||practice||lens||!q.probe||camera.isOrthographicCamera)return 0
    const d=camera.position.distanceTo(shot.target)
    if(d>=4.8)return 0
    for(const p of Object.values(sceneState.s?.people||{})){
      if(p.hidden||p.away)continue
      const eye=offset.set(p.x+.09*Math.sin(p.yaw),p.y+1.58-(p.crouch||0),p.z-.09*Math.cos(p.yaw))
      if(eye.distanceToSquared(shot.target)<.18)return Math.max(.25,eye.sub(camera.position).dot(front))
    }
    return Math.max(.25,d)
  }
  return {sun,hemi,rim,roomMix,dark,room:env.room,roomReady:env.roomReady,prepareObject:child=>added({child}),windowAt,bounceAt,attach,prepare,focusDistance,ready:env.ready,mixer:env.mixer,get scene(){return world},
    draw(camera,render){return visible.draw(camera,dir,render,sceneState.closed)},
    cut(){exposure=undefined;frame=0},set(state){sceneState=state},info:()=>({...env.info(),lamps:shared.info(),exposure,cloud,culledTriangles:visible.skipped}),
    dispose(){world?.removeEventListener('childadded',added);cutouts.clear();env.dispose();shared.dispose();for(const l of lights){l.removeFromParent();l.dispose?.()}}}
}
