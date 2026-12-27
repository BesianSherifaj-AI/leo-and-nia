import * as T from './vendor/three.module.min.js'

// A resident can borrow a long sleeve while another wears the same body
// with a short sleeve. Keep the rig, index and muscle buffers shared.
export function wearCoverage(parts,skeleton,who){
  const nia=who==='nia',hip=nia?.87528:.9378,s=nia?.924:1
  const limits={value:new T.Vector3(0,-1,.082)},wrapped=new WeakMap()
  const arm=skeleton.bones.map(b=>/arm|hand|thumb|middle_|ring_|index_|pinky|elbow|wrist|shoulder/.test(b.name))
  const meshes=parts.filter(p=>['arms','shirt'].includes(p.role)).map(p=>p.o)
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const distances=new Map()
  function wrap(m){
    // A change of skin can replace the atlas compiler on the same material.
    if(wrapped.get(m)===m.onBeforeCompile)return false
    const build=m.onBeforeCompile,key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-wear-opening-1'
    m.onBeforeCompile=function(shader,renderer){
      build.call(this,shader,renderer)
      // A late atlas binding can inherit a surface already fitted below.
      if(shader.vertexShader.includes('attribute vec2 wearZone;'))return
      shader.uniforms.wearLimits=limits
      shader.vertexShader='attribute vec2 wearZone; uniform vec3 wearLimits; varying float wearOpening;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          float innerEdge=1.-smoothstep(.165,.224,abs(position.x+.015));
          float bias=step(1.,wearLimits.x)*(.008-.018*innerEdge);
          float beyond=position.y-wearLimits.x-bias;
          float trouser=min(wearLimits.y-position.y,position.y-wearLimits.z);
          wearOpening=mix(max(wearZone.y,trouser),.020-beyond,wearZone.x);
          // Recess the last centimetre just under the fitted cuff. Cutting
          // in the fragment shader gives a clean edge at all three LODs.
          transformed-=normal*wearZone.x*(.007*smoothstep(.004,.024,beyond));
          // Keep the base shorts under the hanging skirt. Recess the
          // sports layer at the thigh while leaving the bare knee alone.
          float underskirt=step(.653,wearLimits.y)*step(.995,-wearZone.y);
          transformed-=normal*underskirt*.025*smoothstep(.58,.64,position.y);
          float legMask=(1.-wearZone.x)*(1.-smoothstep(.70,.80,position.y));
          float turned=1.-smoothstep(0.,.032,wearLimits.y-position.y);
          float ankle=1.-smoothstep(.004,.061,position.y-wearLimits.z);
          transformed-=normal*legMask*(.015*turned+.017*ankle);
          float taper=1.-smoothstep(.001,.021,wearZone.y);
          transformed-=normal*(1.-wearZone.x)*taper*.016*smoothstep(1.25,1.30,position.y);`)
      shader.fragmentShader='varying float wearOpening;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(wearOpening<0.) discard;')
    }
    wrapped.set(m,m.onBeforeCompile)
    m.needsUpdate=true
    return true
  }
  for(const o of meshes){
    const g=o.geometry,{position:p,skinIndex:j,skinWeight:w}=g.attributes
    if(!g.hasAttribute('wearZone')){
      const data=new Float32Array(p.count*2)
      for(let i=0;i<p.count;i++){
        let a=0
        for(let k=0;k<4;k++)if(arm[j.getComponent(i,k)])a+=w.getComponent(i,k)
        const x=Math.abs(p.getX(i)+.011)
        // Same angular neckline as the fitted binding in blocks.py.
        const z=p.getZ(i)+.016,c=z/Math.max(.001,Math.hypot(x,z))
        const neck=(nia?1.407+.004-.003*c:1.534)-.034
          -.057*Math.max(c,0)**1.65-.015*Math.max(-c,0)**1.55
        data[2*i]=a>.26?1:0
        data[2*i+1]=o.name?.endsWith('_Shirt')?-1:Math.min(p.getY(i)-neck+.02,.117-x)
      }
      g.setAttribute('wearZone',new T.BufferAttribute(data,2))
    }
  }
  function refresh(){
    for(const o of meshes){
      wrap(o.material)
      // Leave the depth slot free while the morph buffers await compaction.
      // Studio binds a depth material with this mesh's palette and tension.
      if(!o.customDepthMaterial&&!o.geometry.morphAttributes.position?.length)o.customDepthMaterial=depth
      const shadow=o.customDepthMaterial||depth
      let point=distances.get(shadow)
      if(!point){
        point=new T.MeshDistanceMaterial()
        // Use the depth compiler with the point light's own shader template.
        point.onBeforeCompile=(s,r)=>shadow.onBeforeCompile(s,r)
        point.customProgramCacheKey=()=>shadow.customProgramCacheKey()
        distances.set(shadow,point)
      }
      if(wrap(shadow))point.needsUpdate=true
      o.customDistanceMaterial=point
    }
  }
  return {
    refresh,
    set(long,next){
      const has=cuts=>next.some(e=>cuts.includes(e.file.meta.cut))
      const slim=next.some(e=>e.file.meta.id==='slim-jeans')
      const top=next.find(e=>!e.omitTop&&e.file.meta.hides.includes('shirt'))?.file.meta
      limits.value.set(long?(nia?.807:.866):hip+s*(top?.cut==='shortknit'?.287:.252),
        has(['summer','gown','skirt','bell'])?hip-.167:has(['shorts','kit'])?hip-.345*s+.020:slim?.15:-1,has(['boot'])?.108:.072)
    },
    dispose(){depth.dispose();for(const point of distances.values())point.dispose()}
  }
}
