// Each triangle is one whisker. Sample by surface area so that the density
// does not follow the much finer tessellation at the vermilion border.
import * as T from './vendor/three.module.min.js'

export const maxWhiskers=5400
const clamp=x=>Math.min(1,Math.max(0,x))
const bell=x=>Math.exp(-x*x)

export function whiskers(face){
  const src=face.geometry,index=src.index.array
  const {position,normal,skinIndex,skinWeight}=src.attributes
  let seed=714
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const anchors=[],pos=[],nrm=[],offset=[],bones=[],weights=[]
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),p=a.clone(),n=a.clone(),v=a.clone()
  const influence=new Map()
  function addWeights(id,fraction){
    for(let t=0;t<4;t++){
      const w=skinWeight.getComponent(id,t)*fraction
      if(!w)continue
      const bone=skinIndex.getComponent(id,t)
      influence.set(bone,(influence.get(bone)||0)+w)
    }
  }
  const order=Array.from({length:index.length/3},(_,i)=>3*i)
  // Prefixes must cover the whole beard when density is reduced.
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1)),t=order[i]
    order[i]=order[j];order[j]=t
  }
  triangles:for(const f of order){
    const i=index[f],j=index[f+1],k=index[f+2]
    a.fromBufferAttribute(position,i)
    if(a.y>1.592||a.z<.041)continue
    b.fromBufferAttribute(position,j).sub(a)
    c.fromBufferAttribute(position,k).sub(a)
    const samples=Math.floor(v.crossVectors(b,c).length()*4.23e5+random())
    for(let h=0;h<samples;h++){
      const r=Math.sqrt(random()),s=random()*r
      p.copy(a).addScaledVector(b,r-s).addScaledVector(c,s)
      if(pos.length===3*maxWhiskers)break triangles
      const x=Math.abs(p.x)*1000,y=1600-p.y*1000,z=p.z*1000
      if(y<13||y>105||z<68||x>66)continue
      const moustache=bell((y-50-.32*x)/5.4)*clamp(x/3)*clamp((29-x)/6)*clamp((59+.16*x-y)/2)
      const patch=bell((y-79.8)/3.3)*bell(x/8)*clamp((y-76)/2)
      const chin=clamp((y-82+.22*x)/7)
      const cheek=clamp((x-24)/19)*clamp((y-78+.74*x)/19)
      const bed=Math.max(.68*cheek,chin)*clamp((z-69)/24)*clamp((105-y)/9)
      const sideburn=clamp((x-53)/9)*clamp((66-x)/4)*clamp((z-68)/13)*
        clamp((106-z)/13)*clamp((y-12)/15)*clamp((66-y)/21)
      const density=Math.max(.89*moustache,.75*patch,.25*bed+.44*bed*clamp((y-69)/21),.58*sideburn)
      if(random()>density)continue
      n.fromBufferAttribute(normal,i).multiplyScalar(1-r)
        .addScaledVector(v.fromBufferAttribute(normal,j),r-s)
        .addScaledVector(v.fromBufferAttribute(normal,k),s).normalize()
      if(n.z<.075||n.y<-.74||n.y>.6||n.x*p.x<-.004)continue
      // Use the same blend as the skin where the jaw meets the throat.
      influence.clear()
      addWeights(i,1-r);addWeights(j,r-s);addWeights(k,s)
      const blend=[...influence].sort((u,v)=>v[1]-u[1]).slice(0,4)
      const sum=blend.reduce((a,p)=>a+p[1],0)
      for(let t=0;t<4;t++){
        bones.push(blend[t]?.[0]??0)
        weights.push((blend[t]?.[1]??0)/sum)
      }
      const sign=Math.sign(p.x),side=clamp((x-19)/24)
      const length=.00304+.00124*random()+.00036*chin+.00023*moustache
      // Seat the root just under the skin to keep a continuous silhouette.
      v.set(sign*(.73*moustache+.16*side)+.54*(random()-.5),-.87,-.51*side)
      v.addScaledVector(n,.54+.62*random()).normalize().multiplyScalar(length)
      offset.push(v.x,v.y,v.z,.000095+.00010*random())
      anchors.push(i,j,k,1-r,r-s,s)
      p.addScaledVector(n,-.000085).toArray(pos,pos.length)
      n.toArray(nrm,nrm.length)
    }
  }
  const count=pos.length/3
  const g=new T.InstancedBufferGeometry()
  function field(name,size,values,Type=Float32Array){
    const attr=new T.InstancedBufferAttribute(new Type(values),size)
    g.setAttribute(name,attr)
    return attr
  }
  const roots=field('position',3,pos).setUsage(T.DynamicDrawUsage)
  field('normal',3,nrm)
  field('tip',4,offset)
  field('skinIndex',4,bones,Uint8Array)
  field('skinWeight',4,weights)
  g.setAttribute('corner',new T.Float32BufferAttribute([-1,1,0],1))
  g.setIndex([0,1,2])
  g.boundingSphere=src.boundingSphere?.clone()||new T.Sphere(new T.Vector3(0,1.54,.1),.19)
  g.instanceCount=Math.min(count,maxWhiskers)
  const m=new T.MeshStandardMaterial({color:0x201713,roughness:.86,side:T.DoubleSide})
  m.name='Whiskers'
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 tip; attribute float corner; varying float whiskerTint;\n'+shader.vertexShader
      .replace('#include <skinning_vertex>',`
        whiskerTint=(.88+.24*fract(float(gl_InstanceID)*.618034))*(corner==0.?1.23:.81);
        vec3 edge=normalize(cross(normal,tip.xyz));
        transformed+=corner==0.?tip.xyz:.5*corner*tip.w*edge;
        #include <skinning_vertex>`)
    shader.fragmentShader='varying float whiskerTint;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=whiskerTint;')
  }
  const o=new T.SkinnedMesh(g,m)
  o.bind(face.skeleton,face.bindMatrix)
  o.name='Near_Whiskers'
  o.userData.far=false
  o.receiveShadow=true
  o.frustumCulled=false
  // Interpolate only the active deltas. No extra 87-layer morph texture.
  const neutral=new Float32Array(pos),points=new Float32Array(position.array.length)
  const binding=new Float32Array(anchors)
  const old=new Float32Array(face.morphTargetInfluences.length)
  function update(){
    if(!o.visible)return
    const values=face.morphTargetInfluences
    let changed=false
    for(let i=0;i<values.length;i++)if(old[i]!==Math.fround(values[i])){changed=true;break}
    if(!changed)return
    old.set(values)
    points.fill(0)
    for(let i=0;i<values.length;i++){
      if(!values[i])continue
      const d=src.morphAttributes.position[i].array
      for(let j=0;j<points.length;j++)points[j]+=values[i]*d[j]
    }
    const out=roots.array
    for(let i=0,j=0;i<out.length;i+=3,j+=6){
      const ia=binding[j]*3,ib=binding[j+1]*3,ic=binding[j+2]*3
      for(let t=0;t<3;t++)out[i+t]=neutral[i+t]+points[ia+t]*binding[j+3]+points[ib+t]*binding[j+4]+points[ic+t]*binding[j+5]
    }
    roots.needsUpdate=true
  }
  return {mesh:o,update,setDensity(v){g.instanceCount=Math.round(count*clamp(.84+.74*v))}}
}

// Brow ribbons carry a root-to-tip UV. Keep the facial morph and the skin
// weights intact, varying the tilt and tone independently for each stroke.
export function browFinish(mat){
  mat.roughness=.68
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 browStroke;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      browStroke=vec2(uv.y,fract(float(gl_VertexID/7)*.618034));`)
    shader.fragmentShader='varying vec2 browStroke;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb*=mix(.54,1.33,browStroke.x)*(.65+.72*browStroke.y);`)
  }
  mat.customProgramCacheKey=()=>'brow-strokes'
}
