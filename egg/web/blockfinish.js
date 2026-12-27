// Use the shared surface bank in the viewer. Headless tools can run without its decoder.
import * as T from './vendor/three.module.min.js'
import {reliefFor,reliefHeader,reliefShading} from './blockrelief.js'
import {surfaceCanvas} from './blockart.js'
let bank
// The scene owns texture quality, loading and disposal. The lab can also opt in.
export function useBlockMaterials(surfaces){bank=surfaces}
const materials={
  wood:'oak',stone:'stone',earth:'soil',brick:'plaster',bond:'brick',cloth:'linen',
  metal:'steel',tile:'tile',mortar:'concrete',soil:'soil',trim:'steel',leaf:'grass'
}
const aliases={'oak plank':'oak','walnut plank':'walnut','charred wood':'ash',cedar:'teak',bamboo:'pine',
  basalt:'granite',cobblestone:'stone','brushed steel':'steel',zinc:'aluminum',parquet:'plank',
  'slate tile':'slate','clay plaster':'plaster','sage plaster':'plaster',limewash:'plaster',
  'dark concrete':'concrete','white concrete':'concrete',felt:'wool',moss:'grass',gravel:'stone'}
function finishLayer(name,k){
  if(bank&&k.sample)return k.material
  if(!bank||!materials[name]||k.clear)return null
  if(name==='tile'&&k.family==='roof')return 'slate'
  if(k.material==='hammered bronze'&&name==='metal')return 'brass'
  if(k.name==='leaves'&&name==='earth')return 'grass'
  if(name==='bond')return k.material==='white brick'?'whitebrick':'brick'
  if(['mortar','soil','leaf','trim','brick'].includes(name))return materials[name]
  if(bank.knownSurface?.(k.material))return k.material
  const surface=aliases[k.material]||k.material
  return bank.names.includes(surface)&&!['glass','ice','brick'].includes(surface)?surface:materials[name]
}
function sharedFinish(layer,film,double,profile){
  const m=bank.material(layer,{indoor:true,color:0xffffff,wear:profile===6?.42:.095,scale:profile===1?.69:undefined}).clone()
  if(profile===6&&layer==='steel')m.metalness=.62
  m.vertexColors=true
  if(double)m.side=T.DoubleSide
  const prepare=m.onBeforeCompile.bind(m)
  m.onBeforeCompile=shader=>{
    prepare(shader)
    // Removing a block can change an instance ID. Keep grain anchored across the joint.
    shader.vertexShader=shader.vertexShader.replace('vSurfacePos=transformed*surfaceSize;',`vSurfacePos=transformed*surfaceSize;
      #ifdef USE_INSTANCING
        vSurfacePos+=instanceMatrix[3].xyz;
        vSurfaceSeed=0.;
      #endif`)
    if(profile===4||profile===16)shader.uniforms.surfaceAngle={value:new T.Vector2(0,1)}
    shader.uniforms.blockProfile={value:profile}
    shader.fragmentShader=reliefHeader+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+reliefShading)
    shader.uniforms.blockRain=film
    shader.fragmentShader='uniform float blockRain;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      float wet=blockRain*(.16+.84*max(0.,inverseTransformDirection(normal,viewMatrix).y));
      roughnessFactor=mix(roughnessFactor,.07,wet);
      diffuseColor.rgb*=1.-.25*wet;`)
  }
  m.customProgramCacheKey=()=> 'egg-block-surfaces-2'
  return m
}
const settings={
  wood:[.57,.025,.012],stone:[.84,.01,.021],earth:[.96,0,.033],brick:[.89,.01,.028],cloth:[.95,0,.013],
  metal:[.31,.67,.008],hammer:[.41,.65,.045],tile:[.39,.04,.013],mortar:[.95,0,.026],soil:[1,0,.04],
  trim:[.39,.59,.005],leaf:[.81,0,.018],glass:[.08,.17,0],water:[.12,.33,.006],light:[.33,.04,0]
}
// The periodic lattice is shared by all finishes and all views on this page.
let lattice
function grain(ctx,size,kind){
  const metal=kind==='metal',wood=kind==='wood',cloth=kind==='cloth',hammer=kind==='hammer'
  const raw=ctx.createImageData(size,size)
  let state=165783
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
  // Seamless low frequency noise from five octaves of periodic lattice gradients.
  if(!lattice){
    lattice=new Float32Array(65536)
    for(let i=0;i<lattice.length;i++)lattice[i]=rand()-.5
  }
  state=87323
  const noise=(x,y,n)=>{
    const a=Math.floor(x),b=Math.floor(y),s=x-a,t=y-b,m=n-1,i=a&m,j=(a+1)&m,k=(b&m)*256,l=((b+1)&m)*256
    return ((1-s)*lattice[k+i]+s*lattice[k+j])*(1-t)+((1-s)*lattice[l+i]+s*lattice[l+j])*t
  }
  for(let y=0;y<size;y++){
    const v=y/size,row=rand()
    for(let x=0;x<size;x++){
      const u=x/size,i=(y*size+x)*4
      let h=0
      if(metal)h=243-22*row-15*noise(u*8,v*128,8)-11*rand()
      else if(cloth)h=241-20*((x>>1^y>>1)&1)-24*rand()
      else if(wood){
        const ring=128*v+8*noise(u*4,v*4,4)+3*noise(u*8,v*8,8)+noise(u*16,v*16,16)
        h=237+36*noise(u*4,ring,128)+23*noise(u*8,ring*2,256)-5*Math.cos(ring*Math.PI*.5)-18*rand()
        if(Math.cos(ring*6.283)>.84)h-=14
      }else{
        for(let j=4;j<=128;j*=2)h+=noise(u*j,v*j,j)*(hammer?(j===32?125:1):27)
        h+=239-rand()*(kind==='earth'?43:18)
      }
      raw.data[i]=raw.data[i+1]=raw.data[i+2]=h;raw.data[i+3]=255
    }
  }
  ctx.putImageData(raw,0,0)
  if(kind==='bond'){
    ctx.fillStyle='rgba(75,65,58,.4)'
    const w=size/6,h=size/15
    for(let i=0;i<15;i++){
      ctx.fillRect(0,i*h,size,1.45)
      for(let j=0;j<6;j++)ctx.fillRect((j+i%2*.5)*w,i*h,1.65,h)
    }
  }
}
function surfaceShader(shader){
  // Anchor pores and grain across neighbours. Isolate the per-cell transform for moving parts.
  shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
    #if defined(USE_INSTANCING) && defined(USE_MAP)
      vec3 centre=instanceMatrix[3].xyz*2.;
      vec2 offset=vec2(centre.x+centre.z,centre.y+centre.z);
      vMapUv=(vMapUv+offset)*.333333;
      #ifdef USE_BUMPMAP
        vBumpMapUv=vMapUv;
      #endif
    #endif`)
  // A wet horizontal face traps water in the pores before a vertical face does.
  shader.uniforms.film=this.userData.film
  shader.fragmentShader='uniform float film;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    #ifdef USE_MAP
      float up=max(0.,inverseTransformDirection(normal,viewMatrix).y);
      float coverage=smoothstep(.41,.93,texture2D(map,vMapUv).g);
      float wetness=film*(.17+.83*up*up)*(.52+.48*coverage);
      roughnessFactor=mix(roughnessFactor,.055,wetness);
      diffuseColor.rgb*=1.-.29*wetness;
    #endif`)
}
function glassShader(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float rim=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
    #ifndef USE_ENVMAP
      float sky=smoothstep(-.06,.14,ray.y);
      vec3 light=mix(vec3(.043,.064,.048),vec3(.39,.53,.63),sky);
      outgoingLight=mix(outgoingLight,light,.67);
    #endif
    diffuseColor.a=mix(diffuseColor.a,.87,rim);
    outgoingLight*=vec3(.94,.982,.983)+.06*max(ray.y,0.);
    outgoingLight+=vec3(.13,.18,.22)*rim;
    #include <opaque_fragment>`)
}
function waterShader(shader){
  glassShader(shader)
  shader.uniforms.current=this.userData.current
  shader.vertexShader='varying vec2 river;\n'+shader.vertexShader.replace('#include <project_vertex>',`
    river=(instanceMatrix*vec4(transformed,1.)).xz;
    #include <project_vertex>`)
  shader.fragmentShader='varying vec2 river;uniform float current;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec2 phase=texture2D(map,river*.176).rg*3.1;
    vec2 ripple=vec2(sin(dot(river,vec2(7.,14.))+current+phase.x),cos(dot(river,vec2(-11.,6.))+current*1.3-phase.y));
    vec2 d=ripple*.023+sin(river.yx*37.+ripple*1.3+current)*.017;
    normal=normalize(normal+mat3(viewMatrix)*vec3(d.x,0.,d.y));`)
}
export function finishes(texture,keep){
  const mats=new Map(),maps=new Map(),film={value:0},current={value:0}
  function material(name,k={},art=null){
    if(name==='metal'&&k.material==='hammered bronze'&&!bank)name='hammer'
    const layer=!art&&finishLayer(name,k)
    if(layer){
      const double=name==='cloth'||name==='leaf',profile=reliefFor(name,k),key='shared/'+layer+'/'+double+'/'+profile
      if(!mats.has(key))mats.set(key,keep(sharedFinish(layer,film,double,profile)))
      return mats.get(key)
    }
    const clear=name==='glass'||name==='water',light=name==='light'
    const opacity=clear||k.clear&&k.form!=='window'?k.clear||(name==='water'?.66:.23):1
    const id=name+'/'+opacity+'/'+(light?k.color:art?JSON.stringify(art):'')
    if(mats.has(id))return mats.get(id)
    const [roughness,metalness,bumpScale]=settings[name]||settings.stone
    const surface=({mortar:'stone',trim:'metal',soil:'earth',leaf:'earth',water:'stone',tile:'stone',brick:'stone'})[name]||name
    let map=null
    if(art){
      map=keep(new T.CanvasTexture(surfaceCanvas(art)));map.colorSpace=T.SRGBColorSpace
      map.magFilter=T.NearestFilter
    }else if(bumpScale){
      if(!maps.has(surface)){
        const size=surface==='wood'?320:256
        const t=texture(size,size,c=>grain(c,size,surface))
        t.wrapS=t.wrapT=T.RepeatWrapping;maps.set(surface,t)
      }
      map=maps.get(surface)
    }
    const m=keep(new T.MeshStandardMaterial({vertexColors:true,map,bumpMap:art?null:map,bumpScale,roughness,metalness,
      ...(light?{emissive:k.color||0xffe5bc,emissiveIntensity:.65}:{}),
      ...(opacity<1?{transparent:true,depthWrite:false,opacity,side:clear?T.FrontSide:T.DoubleSide,forceSinglePass:true,envMapIntensity:1.3}:{}),
      ...(name==='cloth'||name==='leaf'?{side:T.DoubleSide}:{})
    }))
    if(k.name==='frosted glass'){m.roughness=.55;m.envMapIntensity=.78}
    m.userData.film=film;m.userData.current=current
    if(clear)m.onBeforeCompile=name==='water'?waterShader:glassShader
    else if(!art)m.onBeforeCompile=surfaceShader
    mats.set(id,m)
    return m
  }
  material.continuous=!!bank
  material.weather=(rain,time)=>{
    film.value=rain?1:0
    current.value=time
  }
  return material
}
