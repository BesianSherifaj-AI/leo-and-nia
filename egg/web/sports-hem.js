import {BufferAttribute,BufferGeometry,Mesh,Material,Vector3,Matrix4,DynamicDrawUsage} from './vendor/three.module.min.js'

// The Studio exporter sorts the split UV and material copies of a point
// together. Weld them for the edge walk only. Opposite half-edges cancel,
// including the waist join between the two fabrics.
function openings(g){
  const {array:p,count}=g.attributes.position,ix=g.index.array
  const id=new Uint32Array(count),edges=new Set()
  for(let i=1;i<count;i++){
    const k=i*3
    id[i]=p[k]===p[k-3]&&p[k+1]===p[k-2]&&p[k+2]===p[k-1]?id[i-1]:i
  }
  for(let i=0;i<ix.length;i++){
    const a=id[ix[i]],b=id[ix[i%3===2?i-2:i+1]]
    if(!edges.delete(b*count+a))edges.add(a*count+b)
  }
  const next=new Map(),rings=[]
  for(const edge of edges)next.set(Math.floor(edge/count),edge%count)
  if(next.size!==edges.size)return []
  while(next.size){
    const ring=[]
    let i=next.keys().next().value
    while(next.has(i)){
      ring.push(i)
      const j=next.get(i)
      next.delete(i)
      i=j
    }
    if(i!==ring[0]||ring.length<3)return []
    rings.push(ring)
  }
  return rings
}

// Millimetres across and above the cut, then the roll of the normal.
// Both returns tuck into the dressed surface. The original seam stays
// continuous below this strip even in the deepest shoulder bend.
const profile=[[-4,-2,-1.52],[-3.5,1.65,-.24],[3.5,1.45,.21],[4,-2,1.52]]
  .map(([w,h,a])=>({width:w*.001,height:h*.001,cos:Math.cos(a),sin:Math.sin(a)}))

// Sample only the seam and the two triangles immediately straddling each
// edge. A weighted bone transform at the centre alone cannot follow the
// surface tangent when the arm lifts over the head.
function sampler(mesh,ids){
  const {geometry:g,skeleton:s}=mesh,{position,skinIndex,skinWeight}=g.attributes
  const points=ids.map(()=>new Vector3()),count=points.length
  const base=new Float32Array(3*count),deformed=new Float32Array(3*count)
  const joints=new Map(),matrices=[],weights=new Float32Array(4*count)
  for(let j=0;j<count;j++){
    const i=ids[j]
    for(let k=0;k<3;k++)base[j*3+k]=position.array[i*3+k]
    for(let k=0;k<4;k++){
      const bone=skinIndex.array[i*4+k]
      if(!joints.has(bone))joints.set(bone,new Matrix4())
      matrices.push(joints.get(bone).elements)
      weights[j*4+k]=skinWeight.array[i*4+k]
    }
  }
  const changes=[]
  for(const [index,m] of (g.morphAttributes.position||[]).entries()){
    const a=m.array,delta=new Float32Array(3*count)
    let nz=0
    for(let j=0;j<count;j++){
      const i=ids[j]*3
      for(let k=0;k<3;k++)if(a[i+k]){delta[j*3+k]=a[i+k];nz++}
    }
    if(nz)changes.push({index,delta})
  }
  return {points,update(){
    for(const [i,m] of joints)m.multiplyMatrices(s.bones[i].matrixWorld,s.boneInverses[i])
      .premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix)
    deformed.set(base)
    for(const {index,delta} of changes){
      const w=mesh.morphTargetInfluences[index]
      if(w)for(let k=0;k<delta.length;k++)deformed[k]+=delta[k]*w
    }
    for(let j=0;j<count;j++){
      const x=deformed[j*3],y=deformed[j*3+1],z=deformed[j*3+2]
      let X=0,Y=0,Z=0
      for(let k=j*4;k<j*4+4;k++){
        const e=matrices[k],w=weights[k]
        X+=w*(e[0]*x+e[4]*y+e[8]*z+e[12])
        Y+=w*(e[1]*x+e[5]*y+e[9]*z+e[13])
        Z+=w*(e[2]*x+e[6]*y+e[10]*z+e[14])
      }
      const fold=mesh.userData.armFold
      if(fold?.active.value){
        const d=fold.texture.value.image.data,i=8*ids[j]
        X+=d[i];Y+=d[i+1];Z+=d[i+2]
      }
      points[j].set(X,Y,Z)
    }
  }}
}

// Find the third corner of the face on each side, across the UV splits.
// The two primitives wind their shared edges in opposite directions.
function opposite(mesh,ring,reverse){
  const p=mesh.geometry.attributes.position,ix=mesh.geometry.index.array
  const lookup=new Map(),ref=new Int32Array(p.count)
  for(const v of ring){
    if(!lookup.has(v.rest.x))lookup.set(v.rest.x,[])
    lookup.get(v.rest.x).push(v)
  }
  for(let i=0;i<p.count;i++){
    const candidates=lookup.get(p.getX(i))
    if(!candidates)continue
    for(const v of candidates)if(p.getY(i)===v.rest.y&&p.getZ(i)===v.rest.z)ref[i]=v.index+1
  }
  const opposite=[]
  for(let i=0;i<ix.length;i++)if(ref[ix[i]]){
    const a=ring[ref[ix[i]]-1],b=ring[ref[ix[i%3===2?i-2:i+1]]-1]
    if(!b)continue
    const edge=reverse?b:a
    if(edge.next===(reverse?a:b))opposite[edge.index]=ix[i%3===0?i+2:i-1]
  }
  return opposite
}

export function sportsHem(shirt,arms){
  if(!shirt?.geometry.hasAttribute('_shorts')||shirt.name!=='Near_Shirt'||!arms)return null
  const src=shirt.geometry,rings=openings(src)
  if(rings.length!==5)return null
  const ids=rings.flat(),count=4*ids.length,g=new BufferGeometry()
  const position=new Float32Array(3*count),normal=new Float32Array(3*count),indices=[]
  const seam=ids.map((id,index)=>({index,cuff:src.attributes._shorts.getX(id),
    rest:new Vector3().fromBufferAttribute(src.attributes.position,id),
    edge:new Vector3(),mid:new Vector3(),up:new Vector3()}))
  let start=0
  for(const ring of rings){
    for(let i=0;i<ring.length;i++){
      const v=seam[start+i]
      v.next=seam[start+(i+1)%ring.length]
      v.prev=seam[start+(i+ring.length-1)%ring.length]
      const a=v.index*4,b=v.next.index*4
      for(let k=0;k<3;k++)indices.push(a+k,b+k,b+k+1,a+k,b+k+1,a+k+1)
    }
    start+=ring.length
  }
  const inside=opposite(shirt,seam,false),outside=opposite(arms,seam,true)
  if(seam.some(v=>inside[v.index]==null||outside[v.index]==null))return null
  const cloth=sampler(shirt,ids.concat(inside)),skin=sampler(arms,outside)
  for(const v of seam){
    v.p=cloth.points[v.index]
    v.inward=cloth.points[v.index+ids.length]
    v.outward=skin.points[v.index]
    // The mesh samples vary from 1 to 26 mm apart. Use rest distances so
    // the smoothing weights stay attached to the same patch during motion.
    v.window=[]
    let sum=0,q=v.prev.prev
    for(let d=-2;d<=2;d++,q=q.next){
      const w=Math.exp(-v.rest.distanceToSquared(q.rest)/(2*.010**2))
      v.window.push({q,w});sum+=w
    }
    for(const sample of v.window)sample.w/=sum
  }
  g.setIndex(indices)
  g.setAttribute('position',new BufferAttribute(position,3).setUsage(DynamicDrawUsage))
  g.setAttribute('normal',new BufferAttribute(normal,3).setUsage(DynamicDrawUsage))
  for(const [key,attr] of Object.entries(src.attributes)){
    if(key==='position'||key==='normal'||key.startsWith('skin'))continue
    const {array,itemSize:size,normalized}=attr,out=new array.constructor(count*size)
    let cursor=0
    for(const i of ids)for(let j=0;j<4;j++)for(let k=0;k<size;k++)out[cursor++]=array[i*size+k]
    g.setAttribute(key,new BufferAttribute(out,size,normalized))
  }
  // The folded returns sit under the cut edge. Keep this separate trim
  // distinct from the cloth panels for contact queries and picking.
  const base=shirt.material,{id,uuid}=new Material()
  const binding=Object.create(base,{id:{value:id},uuid:{value:uuid}})
  binding.name='Binding'
  // Along the return the edge falls away from the key light. This stays
  // attached to the folded profile when the underlying cloth stretches.
  const roll=new Float32Array(count)
  for(let i=0;i<count;i+=4)roll.set([.51,.86,.96,.55],i)
  g.setAttribute('returnShade',new BufferAttribute(roll,1))
  binding._listeners=undefined
  binding.onBeforeCompile=function(s,r){
    base.onBeforeCompile(s,r)
    s.vertexShader='attribute float returnShade; varying float bindingShade;\n'+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nbindingShade=returnShade;')
    s.fragmentShader='varying float bindingShade;\n'+s.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight*=bindingShade;\n#include <opaque_fragment>')
  }
  binding.customProgramCacheKey=()=>base.customProgramCacheKey()+'-folded'
  const hem=new Mesh(g,binding)
  hem.name='Near_Hem'
  hem.frustumCulled=false
  hem.castShadow=shirt.castShadow
  hem.receiveShadow=shirt.receiveShadow
  shirt.add(hem)
  const along=new Vector3(),across=new Vector3(),work=new Vector3()
  hem.userData.fit=()=>{
    if(!shirt.visible)return
    cloth.update();skin.update()
    for(const v of seam){
      along.subVectors(v.next.p,v.p)
      across.subVectors(v.inward,v.outward)
      v.edge.crossVectors(along,across).normalize()
    }
    for(const v of seam){
      v.mid.set(0,0,0);v.up.set(0,0,0)
      for(const {q,w} of v.window){
        v.mid.addScaledVector(q.p,w)
        v.up.addScaledVector(q.edge,w).addScaledVector(q.prev.edge,w)
      }
      v.up.normalize()
    }
    for(const v of seam){
      along.subVectors(v.next.mid,v.prev.mid)
      across.crossVectors(v.up,along).normalize()
      const side=Math.min(.0028,Math.max(-.0028,work.subVectors(v.mid,v.p).dot(across)))
      const rise=Math.max(-.00035,Math.min(.00035,work.dot(v.up)))
      // Relax short, compressed spans tangentially without letting a stitch
      // drift off the garment when the shoulder changes direction.
      along.crossVectors(across,v.up)
      const bend=work.addVectors(v.prev.p,v.next.p).addScaledVector(v.p,-2).dot(along)
      work.copy(v.p).addScaledVector(along,Math.max(-.00125,Math.min(.00125,bend*.32)))
      // The cuff already turns in above the knee. Extend the returns
      // below that lip without adding an uncovered side to the shorts.
      for(let j=0;j<4;j++){
        const f=profile[j],k=3*(4*v.index+j),x=side+f.width
        const y=rise+f.height+(v.cuff?(j===0||j===3?-.0014:.00075):0)
        position[k]=work.x+across.x*x+v.up.x*y
        position[k+1]=work.y+across.y*x+v.up.y*y
        position[k+2]=work.z+across.z*x+v.up.z*y
        normal[k]=v.up.x*f.cos+across.x*f.sin
        normal[k+1]=v.up.y*f.cos+across.y*f.sin
        normal[k+2]=v.up.z*f.cos+across.z*f.sin
      }
    }
    g.attributes.position.needsUpdate=g.attributes.normal.needsUpdate=true
  }
  hem.userData.fit()
  return hem
}

