import * as T from './vendor/three.module.min.js'
import {lots,plot} from './places.js'
import {createVisibility} from './visibility.js'
import {pass} from './post.js'

const {smoothstep:smooth,clamp,lerp}=T.MathUtils,rad=Math.PI/180
const v=()=>new T.Vector3(),colour=n=>new T.Color(n)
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
  const strength=lerp(.09,4.7,sun)*(1-.94*overcast)
  const exposure=lerp(1.48,lerp(.77,.98,inside),day)*(1+.11*overcast)
  return {day,warm,strength,exposure}
}

// A small blocker search estimates separation in light space. Widen only the
// penumbra, leaving contact points sharp. Stable Poisson taps stay on the light grid.
const soft=`
float daylightShadow(sampler2D map,DirectionalLightShadow light,vec4 sc){
  vec3 p=sc.xyz/sc.w;
  if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
  p.z+=light.shadowBias;
  vec2 texel=1./light.shadowMapSize;
  if(light.shadowMapSize.x<=800.){
    vec2 d=texel*.54;
    vec4 z=vec4(unpackRGBAToDepth(textureLod(map,p.xy+d,0.)),unpackRGBAToDepth(textureLod(map,p.xy-d,0.)),
      unpackRGBAToDepth(textureLod(map,p.xy+vec2(-d.x,d.y),0.)),unpackRGBAToDepth(textureLod(map,p.xy+vec2(d.x,-d.y),0.)));
    return mix(1.,dot(step(vec4(p.z),z),vec4(.25)),light.shadowIntensity);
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
  float width=.92+min(3.7,gap/max(1.,count)*light.shadowRadius);
  float value=0.;
  for(int k=0;k<12;k++)value+=step(p.z,unpackRGBAToDepth(textureLod(map,p.xy+texel*width*taps[k],0.)));
  return mix(1.,value/12.,light.shadowIntensity);
}`
const original=T.ShaderChunk.lights_fragment_begin
const cascades=original.replace(/directLight\.color \*= .*?getShadow\( directionalShadowMap.*?;/,`
#if NUM_DIR_LIGHT_SHADOWS == 2
  #if UNROLLED_LOOP_INDEX == 0
    if(receiveShadow){
      vec2 edge=abs(vDirectionalShadowCoord[0].xy-.5);
      float blend=smoothstep(.39,.49,max(edge.x,edge.y));
      float a=blend<1.?daylightShadow(directionalShadowMap[0],directionalLightShadows[0],vDirectionalShadowCoord[0]):1.;
      float b=blend>0.?daylightShadow(directionalShadowMap[1],directionalLightShadows[1],vDirectionalShadowCoord[1]):1.;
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
  const u={forest:{value:null},sunset:{value:null},night:{value:null},room:{value:null},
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
    if(!probe||indoor<.2)return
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
      const old=gl.shadowMap.autoUpdate
      gl.shadowMap.autoUpdate=false
      cube.texture.generateMipmaps=index===5
      try{
        gl.setRenderTarget(cube,index)
        gl.render(scene,rig.children[index])
      }finally{gl.shadowMap.autoUpdate=old}
      if(++index===6){
        index=-1
        const spare=published
        published=cube;cube=spare
        u.room.value=published.texture;dirty=true;complete=true;captures++
      }
    })
  }
  return {update,ready,info:()=>({loaded,captures,interior:u.interior.value}),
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
  const lamps=[new T.PointLight(0xffcca0,0,6,2),new T.PointLight(0xffcca0,0,6,2)]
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
  const rim=new T.DirectionalLight(),buildings=buildingLights(),env=environment(gl),roomMix={value:0}
  const dir=v(),spot=v(),front=v(),offset=v(),sunset=colour(0xffac6a),noon=colour(0xffefda),moon=colour(0xa1bfff)
  const lights=[sun,far,hemi,rim,...buildings.lamps]
  // Only cutout hair or leaves benefit from sample coverage. Blended
  // eyelashes and labels need their own transparency untouched.
  const cutouts=new Set()
  let msaa=false
  function coverage(m){
    if(m.alphaToCoverage!==msaa){m.alphaToCoverage=msaa;m.needsUpdate=true}
  }
  function added({child}){
    child.traverse(o=>{
      const m=o.material
      if(m?.alphaTest>0&&!m.transparent&&!cutouts.has(m)){
        cutouts.add(m);coverage(m)
        const remove=()=>{cutouts.delete(m);m.removeEventListener('dispose',remove)}
        m.addEventListener('dispose',remove)
      }
    })
  }
  const visible=createVisibility()
  let world,frame=0,cloud,exposure,sceneState={},skyMesh,room=false,pendant
  const lastSpot=v().setScalar(Infinity),lastNear=v()
  let shadowAge=0,lastRevision,lastGeometry=0
  function attach(scene,decor){
    if(scene!==world){
      world?.removeEventListener('childadded',added);cutouts.clear()
      world=scene;scene.add(...lights);added({child:scene})
      scene.addEventListener('childadded',added)
    }
    if(decor){
      room=true
      visible.set(decor.outside)
      pendant=decor.room?.children.find(o=>o.isPointLight&&o.position.y>4.3)
      skyMesh=decor.outside?.children.find(o=>o.userData.sky)
      atmosphere(skyMesh)
    }
  }
  function prepare(scene,camera,dt,q,run){
    if(world!==scene)attach(scene)
    if(msaa!==!!q.samples){msaa=!!q.samples;cutouts.forEach(coverage)}
    const {s={},focus,practice=false,lens=false}=sceneState
    const sky=practice?{hour:10}:s.sky||{hour:10}
    dt=clamp(dt||1/60,.001,.12)
    const wet=({rain:1,snow:.78,cloudy:.62})[sky.weather]||0
    cloud=lerp(cloud??wet,wet,1-Math.exp(-dt*1.4))
    const cam=camera.position
    const inside=room&&!practice?1-smooth(Math.hypot(cam.x,cam.z,Math.max(0,cam.y-3)*1.45),5.9,8.7):0
    direction(sky,dir)
    const y=dir.y,{day,warm,strength,exposure:ev}=daylight(y,cloud,inside)
    const desired=practice?.89:ev
    exposure=lerp(exposure??desired,desired,1-Math.exp(-dt*(desired>exposure?.62:1.12)))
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
    hemi.intensity=lerp(.145,.85,day)+.26*cloud*day
    rim.position.set(-.48,.42,1).applyQuaternion(camera.quaternion)
    rim.color.setRGB(1,.917,.826).lerp(moon,(1-day)*.5)
    if(pendant&&!practice)pendant.intensity*=lerp(.63,1,day)
    rim.intensity=lerp(.12+.47*inside,.22,day)
    if(studio)rim.intensity+=.26
    camera.getWorldDirection(front)
    spot.copy(focus||cam)
    if(!focus)spot.addScaledVector(front,2.4)
    // Follow the nearest visible person without moving the wide map each step.
    let best=Infinity
    if(!studio&&!lens)for(const p of Object.values(s.people||{})){
      if(p.away||p.hidden)continue
      offset.set(p.x,p.y+1,p.z).sub(cam)
      const distance=offset.length()
      if(distance<.6||distance>10||distance>=best||offset.dot(front)<distance*.76)continue
      spot.set(p.x,p.y+1,p.z);best=distance
    }
    sun.castShadow=true;far.castShadow=!!q.far
    // An idle standing pose has only slow cloth and breathing motion.
    // Camera drift inside the padded frustum does not change light space.
    shadowAge+=dt
    const changed=visible.reframe(camera,dir)||frame===0||!room||practice||lens||lastRevision!==s.news?.n||
      lastGeometry!==gl.info.memory.geometries||lastNear.distanceToSquared(spot)>.000002||
      Object.values(s.people||{}).some(p=>!p.away&&(p.action||p.air||p.gesture||p.walk||p.held||p.heldLeft||p.ride))
    const redraw=changed||shadowAge>=(q.probe?.064:.09)
    if(redraw){
      lastRevision=s.news?.n;lastGeometry=gl.info.memory.geometries;shadowAge=0
      lastNear.copy(spot)
    }
    cascade(sun,dir,spot,studio?2.65:q.far?3.65:11,q.shadow,redraw)
    if(q.far){
      const at=focus||spot,refresh=frame%8===0||at.distanceToSquared(lastSpot)>9||changed&&frame%3===0
      cascade(far,dir,at,22,q.far,refresh)
      if(refresh)lastSpot.copy(at)
    }
    else if(far.shadow.map){far.shadow.dispose();far.shadow.map=null}
    buildings.illuminate(s,camera,day,dt)
    if(room&&scene.fog&&!practice){
      scene.fog.density*=1+.62*cloud+.52*(1-day)
      if(skyMesh?.material.uniforms?.top&&!lens){
        const {top,low}=skyMesh.material.uniforms
        top.value.lerp(colour(0x6c7a88),cloud*day*.78)
        low.value.lerp(colour(0xaab5bd),cloud*day*.65)
        scene.fog.color.copy(low.value)
      }
    }
    const key=[Math.floor((sky.light??sky.hour)*3),sky.weather,sky.lights,s.news?.n,s.world?.length,
      s.lines?.length,s.paint?.length,Math.floor(gl.info.memory.geometries/40)].join('/')
    env.update(scene,day,warm,cloud,inside,room&&!practice&&!lens&&q.probe,key,dt,run)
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
  return {sun,hemi,rim,roomMix,attach,prepare,focusDistance,ready:env.ready,
    draw(camera,render){return visible.draw(camera,dir,render)},
    cut(){exposure=undefined;frame=0},set(state){sceneState=state},info:()=>({...env.info(),exposure,cloud,culledTriangles:visible.skipped}),
    dispose(){world?.removeEventListener('childadded',added);cutouts.clear();env.dispose();for(const l of lights){l.removeFromParent();l.dispose?.()}}}
}
