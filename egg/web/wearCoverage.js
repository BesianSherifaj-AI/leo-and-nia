import * as T from './vendor/three.module.min.js'

// A resident can borrow a long sleeve while another wears the same body
// with a short sleeve. Keep the rig, index and muscle buffers shared.
export function wearCoverage(parts,skeleton,who){
  const nia=who==='nia',hip=nia?.87528:.9378,s=nia?.924:1
  const limits={value:new T.Vector2(0,-1)},wrapped=new WeakSet()
  const arm=skeleton.bones.map(b=>/arm|hand|thumb|middle_|ring_|index_|pinky|elbow|wrist|shoulder/.test(b.name))
  const meshes=parts.filter(p=>['arms','shirt'].includes(p.role)).map(p=>p.o)
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const distance=new T.MeshDistanceMaterial()
  function wrap(m){
    if(wrapped.has(m))return
    wrapped.add(m)
    const build=m.onBeforeCompile,key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+'-wear-opening-1'
    m.onBeforeCompile=function(shader,renderer){
      build.call(this,shader,renderer)
      shader.uniforms.wearLimits=limits
      shader.vertexShader='attribute vec2 wearZone; uniform vec2 wearLimits; varying float wearOpening;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          float beyond=position.y-wearLimits.x;
          float trouser=min(wearLimits.y-position.y,position.y-.092);
          wearOpening=mix(max(wearZone.y,trouser),.020-beyond,wearZone.x);
          // Recess the last centimetre just under the fitted cuff. Cutting
          // in the fragment shader gives a clean edge at all three LODs.
          transformed-=normal*wearZone.x*(.013*smoothstep(-.008,.012,beyond));`)
      shader.fragmentShader='varying float wearOpening;\n'+shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(wearOpening<0.) discard;')
    }
    m.needsUpdate=true
  }
  for(const o of meshes){
    const g=o.geometry,{position:p,skinIndex:j,skinWeight:w}=g.attributes
    if(!g.hasAttribute('wearZone')){
      const data=new Float32Array(p.count*2)
      for(let i=0;i<p.count;i++){
        let a=0
        for(let k=0;k<4;k++)if(arm[j.getComponent(i,k)])a+=w.getComponent(i,k)
        const x=Math.abs(p.getX(i)+.011)
        const neck=(nia?1.407:1.534)-.051*s-.51*(p.getZ(i)-(nia?.003:.011))+.15*x
        data[2*i]=a>.26?1:0
        data[2*i+1]=Math.min(p.getY(i)-neck+.02,.12-x)
      }
      g.setAttribute('wearZone',new T.BufferAttribute(data,2))
    }
    o.customDepthMaterial=depth
    o.customDistanceMaterial=distance
  }
  wrap(depth);wrap(distance)
  return {
    refresh(){for(const o of meshes)wrap(o.material)},
    set(long,next){
      const has=cuts=>next.some(e=>cuts.includes(e.file.meta.cut))
      const top=next.find(e=>!e.omitTop&&e.file.meta.hides.includes('shirt'))?.file.meta
      limits.value.set(long?(nia?.807:.866):hip+s*(top?.cut==='shortknit'?.287:.252),
        has(['summer','gown','skirt','bell'])?hip-.105:has(['shorts','kit'])?hip-.345*s+.020:-1)
    },
    dispose(){depth.dispose();distance.dispose()}
  }
}
