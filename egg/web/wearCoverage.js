import * as T from './vendor/three.module.min.js'

import {sleeveTape} from './garmentHang.js'

// A resident can borrow a long sleeve while another wears the same body
// with a short sleeve. Keep the rig, index and muscle buffers shared.
export function wearCoverage(parts,skeleton,who){
  const nia=who==='nia',hip=nia?.87528:.9378,s=nia?.924:1
  const limits={value:new T.Vector3(0,-1,.082)},wrapped=new WeakMap()
  const planes={value:Array.from({length:4},()=>new T.Vector4())}
  const lift={value:new T.Vector2()}
  let lengths=null,tape,guard=0
  const arm=skeleton.bones.map(b=>/arm|hand|thumb|middle_|ring_|index_|pinky|elbow|wrist|shoulder/.test(b.name))
  const meshes=parts.filter(p=>['arms','shirt'].includes(p.role)).map(p=>p.o)
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  const distances=new Map()
  function wrap(m){
    // A change of skin can replace the atlas compiler on the same material.
    if(wrapped.get(m)===m.onBeforeCompile)return false
    const build=m.onBeforeCompile,key=m.customProgramCacheKey()
    // Soft tissue wraps the fitted shirt without replacing its opening.
    // Refreshing the head must not append the same coverage hook twice.
    if(wrapped.has(m)&&key.includes('-wear-opening-2')){
      wrapped.set(m,build)
      return false
    }
    m.customProgramCacheKey=()=>key+'-wear-opening-2'
    m.onBeforeCompile=function(shader,renderer){
      build.call(this,shader,renderer)
      // A late atlas binding can inherit a surface already fitted below.
      if(shader.vertexShader.includes('attribute vec2 wearZone;'))return
      shader.uniforms.wearLimits=limits
      shader.uniforms.wearCuff=planes
      shader.uniforms.wearLift=lift
      shader.vertexShader='attribute vec2 wearZone; uniform vec3 wearLimits; uniform vec4 wearCuff[4]; uniform vec2 wearLift; varying float wearOpening;\n'+
        shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          float innerEdge=1.-smoothstep(.165,.224,abs(position.x+.015));
          float bias=step(1.,wearLimits.x)*(.004-.009*innerEdge);
          float beyond=position.y-wearLimits.x-bias;
          float trouser=min(wearLimits.y-position.y,position.y-wearLimits.z);
          // A raised arm lifts the shoulder muscle further than the shirt above
          // it. The strip of skin under that side of the collar sinks and ends sooner.
          float shrug=(position.x>-.016?wearLift.x:wearLift.y)*smoothstep(.045,.085,abs(position.x+.011))*smoothstep(1.25,1.30,position.y);
          wearOpening=mix(max(wearZone.y-.017*shrug,trouser),.020-beyond,wearZone.x);
          // Recess the last centimetre just under the fitted cuff. Cutting
          // in the fragment shader gives a clean edge at all three LODs.
          if(wearCuff[position.x>-.016?0:2].w<=0.)
            transformed-=normal*wearZone.x*(.009*smoothstep(.001,.021,beyond));
          // Keep the base shorts under the hanging skirt. Recess the
          // sports layer at the thigh while leaving the bare knee alone.
          float underskirt=step(.508,wearLimits.y)*step(.995,-wearZone.y);
          transformed-=normal*underskirt*.025*smoothstep(.58,.64,position.y);
          float legMask=(1.-wearZone.x)*(1.-smoothstep(.70,.80,position.y));
          float turned=1.-smoothstep(0.,.032,wearLimits.y-position.y);
          float ankle=1.-smoothstep(.004,.061,position.y-wearLimits.z);
          transformed-=normal*legMask*(.018*turned+.017*ankle);
          float taper=1.-smoothstep(.001,.021,wearZone.y);
          transformed-=normal*(1.-wearZone.x)*taper*.016*smoothstep(1.25,1.30,position.y);
          transformed-=normal*(1.-wearZone.x)*shrug*.013*(1.-smoothstep(.012,.050,wearZone.y));`)
      // The rim and the cut-away edge are expressed in the same posed
      // upper-arm frame. Keep two centimetres of overlap inside the facing.
      // The body also applies its elbow and deltoid displacement after skinning.
      // Fit the opening to that final surface before projection.
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
        if(wearCuff[position.x>-.016?0:2].w>0.&&wearZone.x>.5&&abs(position.y-wearLimits.x)<.108){
          int index=position.x>-.016?0:2;
          vec4 root=wearCuff[index],axis=wearCuff[index+1];
          vec3 fromShoulder=transformed-root.xyz;
          float along=dot(axis.xyz,fromShoulder);
          float dist=along-root.w;
          vec3 radius=fromShoulder-axis.xyz*along;
          float r=max(.001,length(radius));
          float front=radius.z/r;
          float room=axis.w+.004*front*front+.005*smoothstep(.004,.044,dist);
          float pressure=1.-smoothstep(-.004,.079,dist);
          transformed-=radius*pressure*max(0.,r-room)/r;
          wearOpening=dist+.021;
        }
        #include <project_vertex>`)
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
    contact(points,reach){
      lift.value.set(T.MathUtils.smoothstep(reach.x,.08,.75),T.MathUtils.smoothstep(reach.y,.08,.75))
      if(!lengths&&!tape)return
      for(let i=0;i<2;i++){
        const base=points[3+5*i],end=points[4+5*i]
        const root=planes.value[i*2],axis=planes.value[i*2+1]
        const hang=tape?(i?reach.w:reach.z)||0:0
        if(!lengths&&!hang){root.set(0,0,0,0);continue}
        const slide=(nia?.014:.018)+(nia?.0055:.0065)*T.MathUtils.smoothstep(i?reach.y:reach.x,.36,.94)
        const active=lengths?lengths[i]-slide:tape[i]*.001
        root.set(base.x,base.y,base.z,hang?T.MathUtils.lerp(active,tape[i]*.001,hang):active)
        axis.set(end.x-base.x,end.y-base.y,end.z-base.z,0).normalize()
        // Keep the inner arm inside the turned facing during take-up.
        const raised=T.MathUtils.smoothstep(i?reach.y:reach.x,.01,.14)
        const swing=T.MathUtils.smoothstep(-axis.z,.075,.15)
        axis.w=guard+.08*hang*(lengths?1-Math.max(raised,swing):1)
        if(nia&&lengths)axis.w-=.002*swing*hang
      }
    },
    set(long,next){
      const has=cuts=>next.some(e=>cuts.includes(e.file.meta.cut))
      const slim=next.some(e=>e.file.meta.id==='slim-jeans')
      const top=next.find(e=>!e.omitTop&&e.file.meta.hides.includes('shirt'))?.file.meta
      tape=sleeveTape(top,nia)
      lengths=top?.press===5?(top.cut==='shortknit'?(nia?[.147,.142]:[.165,.158]):
        top.cut==='knit'||top.cut==='hood'?(nia?[.183,.174]:[.193,.186]):(nia?[.174,.166]:[.185,.177])):null
      guard=nia?.037:.042
      for(const plane of planes.value)plane.set(0,0,0,0)
      const short=top?.cut==='shortknit'?(nia?1.138:1.231):
        top?.cut==='summer'?(nia?1.101:1.203):(nia?1.109:1.209)
      limits.value.set(long?(nia?.807:.866):top?.press>=3?short:hip+s*(top?.cut==='shortknit'?.287:.252),
        has(['summer','gown','skirt','bell'])?hip-.364*s:has(['shorts','kit'])?hip-.345*s+.020:slim?.127:-1,has(['boot'])?.108:.072)
    },
    dispose(){depth.dispose();for(const point of distances.values())point.dispose()}
  }
}
