import * as T from './vendor/three.module.min.js'
import {silhouettes} from './pondview.js'
import {names,material} from './materials.js'
// Keep old mat buckets unchanged. Named finishes are used only by plans.
export function finishFor(f,mats,keep,s){
  if(f.ghost){
    mats.ghost??=keep(ghost())
    return 'ghost'
  }
  if(f.role==='door'&&f.h<.05){
    mats.sill??=keep(new T.MeshStandardMaterial({color:0xced7da,roughness:.29,metalness:.45}))
    return 'sill'
  }
  if(f.mat==='glass'&&f.finish){
    mats.window??=keep(glazing(keep,f,s))
    return 'window'
  }
  if(['room','wall','tower','gable'].includes(f.role)&&['oak','pine','teak','walnut','ash'].includes(f.finish)){
    const id='siding:'+f.finish;mats[id]??=keep(siding(f.finish));return id
  }
  const key='finish:'+f.finish
  if(f.finish&&names.includes(f.finish)&&!['glass','glow','water','grass'].includes(f.finish)){
    mats[key]??=material(f.finish)
    return key
  }
  const spec=Array.isArray(s.materials)?s.materials.find(v=>v.id===f.finish):s.materials?.[f.finish]
  if(spec?.base&&names.includes(spec.base)){mats[key]??=material(spec.base,{color:spec.color,scale:spec.scale});return key}
  return Object.hasOwn(mats,f.mat)?f.mat:'plain'
}
export function visibleForms(s){
  return s.preview?.forms?[...(s.forms||[]),...s.preview.forms.map((f,i)=>({...f,id:'preview-'+i,ghost:true}))]:s.forms||[]
}
function siding(id){
  const m=material(id).clone(),compile=m.onBeforeCompile.bind(m)
  m.customProgramCacheKey=()=> 'plan-siding-2'
  m.onBeforeCompile=q=>{
    compile(q)
    q.vertexShader='varying vec3 buildingPoint;\n'+q.vertexShader.replace('#include <project_vertex>',`
      buildingPoint=(instanceMatrix*vec4(position,1.)).xyz;
      #include <project_vertex>`)
    q.fragmentShader='varying vec3 buildingPoint;\n'+q.fragmentShader
      .replace('readSurface(p.zy,dx.zy,dy.zy','readSurface(p.yz,dx.yz,dy.yz')
      .replace('readSurface(p.xy,dx.xy,dy.xy','readSurface(p.yx,dx.yx,dy.yx')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 n=abs(normalize(vSurfaceN));
        float board=(buildingPoint.x+buildingPoint.z)*6.25;
        float edge=abs(fract(board)-.5);
        float aa=max(.004,fwidth(board)*.45);
        float joint=smoothstep(.44-aa,.474+aa,edge);
        float lip=smoothstep(.4-aa,.44+aa,edge)-joint;
        float tint=.89+.23*fract(sin(floor(board)*12.47)*216.37);
        diffuseColor.rgb*=mix(1.,tint*(1.-.9*joint+.22*lip), (1.-n.y)*(1.-smoothstep(.25,.65,aa)));
        diffuseColor.rgb*=.66+.34*smoothstep(.09,.43,buildingPoint.y);`)
  }
  return m
}
function ghost(){
  const m=new T.MeshBasicMaterial({color:0x52eeff,transparent:true,opacity:.095,depthWrite:true,toneMapped:false,side:T.FrontSide})
  m.onBeforeCompile=q=>{
    q.vertexShader='varying vec3 edgePoint;\n'+q.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nedgePoint=position;')
    q.fragmentShader='varying vec3 edgePoint;\n'+q.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=(.5-abs(edgePoint))/max(fwidth(edgePoint),vec3(.00001));
      float border=min(max(p.x,p.y),min(max(p.y,p.z),max(p.x,p.z)));
      diffuseColor.a+=.59*(1.-smoothstep(.0,1.65,border));`)
  }
  return m
}
// Reuse the meadow's angular tree silhouettes as a local reflection probe. No second scene render.
function glazing(keep,pane,s){
  const m=new T.MeshStandardMaterial({color:0x667681,transparent:true,opacity:.52,metalness:.61,roughness:.07,envMapIntensity:.88,depthWrite:false})
  if(typeof document==='undefined'&&typeof OffscreenCanvas==='undefined')return m
  const c=typeof OffscreenCanvas==='undefined'?document.createElement('canvas'):new OffscreenCanvas(1536,288)
  c.width=1536;c.height=288
  silhouettes(c.getContext('2d'),c.width,c.height,new Set(s.felled||[]),pane)
  const map=keep(new T.CanvasTexture(c));map.wrapS=T.RepeatWrapping
  m.onBeforeCompile=q=>{
    q.uniforms.treeLine={value:map}
    q.fragmentShader='uniform sampler2D treeLine;\n'+q.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec2 coords=vec2(.5+atan(ray.z,ray.x)/6.283185,ray.y);
      vec4 tree=texture2D(treeLine,coords);
      vec3 horizon=mix(vec3(.26,.34,.35),vec3(.14,.29,.44),smoothstep(.0,.42,ray.y));
      vec3 mirror=mix(horizon,tree.rgb*.22,tree.a);
      float day=clamp(length(reflectedLight.indirectDiffuse+reflectedLight.indirectSpecular)*24.,.4,1.);
      outgoingLight+=day*mix(vec3(.13,.17,.092),mirror*1.6,smoothstep(-.06,.0,ray.y));
      #include <opaque_fragment>`)
  }
  return m
}
