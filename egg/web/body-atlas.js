import {shadeFold} from './arm-fold.js'
import * as T from './vendor/three.module.min.js'

// A texel per vertex stores (column, row, position count, normal count).
// Each list follows in target order, with the weight index in alpha. Even
// half floats represent every address component and index exactly.
const shared=new WeakMap(),pending=new WeakMap(),width=1024
function* pack(g,batch=Infinity){
  const {position,normal=[]}=g.morphAttributes,n=g.attributes.position.count
  const stride=Number.isFinite(batch)?Math.max(1,batch):n
  const counts=new Uint16Array(n*2),offsets=new Uint32Array(n)
  function* visit(layers,kind,data){
    for(let t=0;t<layers.length;t++){
      // For mixed glTF targets Three repeats the base normal wherever
      // NORMAL was omitted. That is a placeholder, never a relative delta.
      if(kind&&layers[t]===g.attributes.normal)continue
      const a=layers[t].array
      for(let start=0;start<n;start+=stride){
        const end=Math.min(n,start+stride)
        for(let i=start,j=3*start;i<end;i++,j+=3){
          if(!a[j]&&!a[j+1]&&!a[j+2])continue
          if(!data){counts[2*i+kind]++;continue}
          const k=4*offsets[i]++
          data[k]=a[j];data[k+1]=a[j+1];data[k+2]=a[j+2];data[k+3]=t
        }
        yield
      }
    }
  }
  yield* visit(position,0);yield* visit(normal,1)
  let end=n
  for(let i=0;i<n;i++){
    offsets[i]=end
    end+=counts[2*i]+counts[2*i+1]
    if(i&&i%stride===0)yield
  }
  const height=Math.ceil(end/width)
  if(height>2048)return
  const half=typeof Float16Array==='function'
  const data=new (half?Float16Array:Float32Array)(width*height*4)
  for(let i=0;i<n;i++){
    data[4*i]=offsets[i]%width;data[4*i+1]=Math.floor(offsets[i]/width)
    data[4*i+2]=counts[2*i];data[4*i+3]=counts[2*i+1]
    if(i&&i%stride===0)yield
  }
  yield* visit(position,0,data);yield* visit(normal,1,data)
  if(shared.has(g))return shared.get(g)
  const map=new T.DataTexture(half?new Uint16Array(data.buffer):data,width,height,
    T.RGBAFormat,half?T.HalfFloatType:T.FloatType)
  map.name='Body deformations';map.needsUpdate=true
  const view=Object.create(g)
  view.morphAttributes={}
  // Three caches the shared vertex buffers by geometry id. Their lifetime
  // is the source GLB's, even when the view is the first one rendered.
  view.addEventListener=g.addEventListener.bind(g)
  const entry={map,view,users:0}
  shared.set(g,entry)
  return entry
}

// A whole near arm can span several frames on a busy machine. Share
// unfinished work too when two copies of the same resident load together.
async function prepare(g,pause){
  const steps=pack(g,2048)
  let start=performance.now()
  for(let step=steps.next();;step=steps.next()){
    if(step.done)return step.value
    if(performance.now()-start>3){await pause();start=performance.now()}
  }
}

const palette=`
uniform highp sampler2D bodyAtlas;
uniform float bodyWeights[68];
vec4 bodyEntry(int i){
  return texelFetch(bodyAtlas,ivec2(i%${width},i/${width}),0);
}
vec3 bodyDelta(bool normals){
  ivec4 head=ivec4(bodyEntry(gl_VertexID));
  int start=head.y*${width}+head.x+(normals?head.z:0);
  int count=normals?head.w:head.z;
  vec3 sum=vec3(0.);
  for(int i=0;i<count;i++){
    vec4 d=bodyEntry(start+i);
    sum+=bodyWeights[int(d.w)]*d.xyz;
  }
  return sum;
}`

function candidate(o){
  if(!o.isSkinnedMesh||!/^(Near|Mid|Far)_(Arms|Shirt)$/.test(o.name)||
     o.customDepthMaterial||!o.material.isMeshStandardMaterial)return
  const g=o.geometry,{position,normal=[],color}=g.morphAttributes
  if(!position?.length||position.length>68||position.length!==o.morphTargetInfluences?.length||
     color||!g.morphTargetsRelative||[...position,...normal].some(a=>
       !a.isBufferAttribute||a.normalized||a.itemSize!==3||a.count!==g.attributes.position.count))return
  return g
}

function request(g,pause){
  if(!pending.has(g))pending.set(g,prepare(g,pause).finally(()=>pending.delete(g)))
  return pending.get(g)
}

// Pack the immutable glTF deltas while the portrait is loading. Binding the
// texture still waits for the finished garment, fold and material callbacks.
export async function prepackBody(model,pause){
  for(const tier of ['Near','Mid','Far'])for(const part of ['Arms','Shirt']){
    const mesh=model.getObjectByName(tier+'_'+part)
    const g=mesh&&candidate(mesh)
    if(!g||shared.has(g))continue
    // alignPrograms can still pad the older shirt's morph arrays.
    if(mesh.name==='Near_Shirt'&&mesh.morphTargetInfluences.length<28&&!g.hasAttribute('_musclea'))continue
    await request(g,pause)
  }
}

export function compactBody(o,pause){
  const g=candidate(o)
  if(!g)return
  if(shared.has(g))return bind(o,g,shared.get(g))
  if(pause)return request(g,pause).then(entry=>bind(o,g,entry))
  const steps=pack(g)
  let step
  do{step=steps.next()}while(!step.done)
  return bind(o,g,step.value)
}

function bind(o,g,entry){
  if(!entry)return
  entry.users++
  const cpu=Object.create(o),vertex=o.getVertexPosition
  cpu.geometry=g
  o.getVertexPosition=vertex.bind(cpu)
  o.geometry=entry.view
  const uniforms={bodyAtlas:{value:entry.map},bodyWeights:{value:o.morphTargetInfluences}}
  const depth=o.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  let source,surface,dead=false
  function refresh(){
    if(dead||o.material===surface)return
    surface?.dispose()
    source=o.material
    // The seam mesh keeps the original shader. A separate material id
    // uploads this wearer's weights even for consecutive identical bodies.
    const {id,uuid}=new T.Material()
    surface=o.material=Object.create(source,{id:{value:id},uuid:{value:uuid}})
    surface._listeners=undefined
    surface.onBeforeCompile=depth.onBeforeCompile=function(shader,renderer){
      const {fragmentShader,vertexShader}=shader
      source.onBeforeCompile(shader,renderer)
      if(this===depth){
        // Opaque shadow casters have no surface samplers or atlas UVs.
        // Only offsets that change geometry belong in this pass.
        shader.fragmentShader=fragmentShader
        shader.vertexShader=shader.uniforms.tension?
          'attribute vec4 _musclea, _muscleb; uniform float tension[60];\n'+
          vertexShader.replace('#include <skinning_vertex>',`
            transformed+=_musclea.xyz*tension[int(_musclea.w)]+_muscleb.xyz*tension[int(_muscleb.w)];
            #include <skinning_vertex>`):vertexShader
      }
      shadeFold(shader,o.userData.armFold)
      Object.assign(shader.uniforms,uniforms)
      shader.vertexShader=shader.vertexShader
        .replace('#include <morphtarget_pars_vertex>',palette)
        .replace('#include <morphtarget_vertex>','transformed+=bodyDelta(false);')
        .replace('#include <morphnormal_vertex>','objectNormal+=bodyDelta(true);')
    }
    surface.customProgramCacheKey=depth.customProgramCacheKey=()=>source.customProgramCacheKey()+'-bodyAtlas1'+(o.userData.armFold?'-armFold':'')
    depth.needsUpdate=true
  }
  refresh()
  return {refresh,bytes:entry.map.image.data.byteLength,dispose(){
    if(dead)return
    dead=true
    if(o.material===surface)o.material=source
    o.customDepthMaterial=undefined
    o.geometry=g;o.getVertexPosition=vertex
    surface.dispose();depth.dispose()
    if(!--entry.users){entry.map.dispose();shared.delete(g)}
  }}
}
