// The one-file figures have joint weights but no muscle attributes. Fit fields
// once, in GLB bind space. human.js already binds a private tension palette to
// each wearer. Positions, inverse binds and landmark coordinates stay unchanged.
import {MeshDepthMaterial,MeshDistanceMaterial,RGBADepthPacking,Vector3,BufferAttribute,MathUtils} from './vendor/three.module.min.js'
import {fibrePositions} from './fibres.js'
import {muscleNames} from './muscles.js'

// Sectors run from the front (+Z in the file) around the outer side of the
// limb. Each sample blends the two adjacent regions, as in the baked rig.
const regions=[
  ['upperarm','lowerarm',['biceps','brachialis','triceps','biceps']],
  ['lowerarm','hand',['brachioradialis','forearm_extensors','forearm_extensors','forearm_flexors']],
  ['thigh','calf',['rectus_femoris','vastus_lateralis','biceps_femoris','semitendinosus','adductors','vastus_medialis']],
  ['calf','foot',['tibialis','soleus','gastrocnemius','soleus']]
]
const shoulder=['deltoid_front','deltoid_middle','deltoid_back','deltoid_front']
const tau=2*Math.PI,capEnd=.28,capStart=-.09
const vector=()=>new Vector3()

// Weight is greatest through the shaft, not at either joint. Slabs near
// one and two thirds locate the actual centre of the skin: the bone can be
// well off-centre. Use that same axis for a sleeve or trouser over the skin.
function fit(mesh,side,[start,end,names],samples){
  const {skeleton,geometry,bindMatrix}=mesh,p=geometry.attributes.position
  const index=name=>skeleton.bones.findIndex(b=>b.name===name+side)
  const pivot=id=>vector().setFromMatrixPosition(skeleton.boneInverses[id].clone().invert()).applyMatrix4(bindMatrix.clone().invert())
  const id=index(start),origin=pivot(id),axis=pivot(index(end)).sub(origin),length=axis.length()
  axis.normalize()
  const sign=side==='_l'?1:-1,out=vector().set(0,0,1).cross(axis).normalize().multiplyScalar(sign)
  const front=vector().crossVectors(axis,out).multiplyScalar(sign),v=vector()
  const mid=[.35,.65].map(t=>{
    let l=Infinity,r=-Infinity,back=Infinity,face=-Infinity
    for(const i of samples[id]){
      v.fromBufferAttribute(p,i).sub(origin)
      if(Math.abs(v.dot(axis)/length-t)>.1)continue
      const x=v.dot(out),z=v.dot(front)
      l=Math.min(l,x);r=Math.max(r,x);back=Math.min(back,z);face=Math.max(face,z)
    }
    const center=origin.clone().addScaledVector(axis,t*length)
    return l<r?center.addScaledVector(out,(l+r)/2).addScaledVector(front,(back+face)/2):center
  })
  axis.subVectors(mid[1],mid[0]).normalize()
  origin.copy(mid[0]).addScaledVector(axis,-.35*length)
  out.set(0,0,1).cross(axis).normalize().multiplyScalar(sign)
  front.crossVectors(axis,out).multiplyScalar(sign)
  const slot=name=>muscleNames.indexOf(name)+(sign===1?0:muscleNames.length)
  const cap=start==='upperarm'?shoulder.map(slot):null
  // The thick end of a calf or forearm sits toward the knee or elbow.
  const bias=cap ? .64 : (start==='calf'||start==='lowerarm') ? .46 : 0
  return {bone:start+side,origin,axis,length,front,out,slots:names.map(slot),cap,bias}
}

// A few faces on the seams have near-collinear vertices. A smooth sheet
// sampled independently at all three points can fold such a sliver. Keep
// the middle sample on the linear interpolation of its longest edge.
function protectSlivers(g,a,b){
  const p=g.attributes.position,ids=g.index.array
  const u=vector(),v=vector(),w=vector()
  for(let t=0;t<ids.length;t+=3){
    let i=ids[t],j=ids[t+1],k=ids[t+2]
    if((!a.getW(i)&&!b.getW(i))||a.getW(i)!==a.getW(j)||a.getW(i)!==a.getW(k)||
      b.getW(i)!==b.getW(j)||b.getW(i)!==b.getW(k))continue
    u.fromBufferAttribute(p,i);v.fromBufferAttribute(p,j);w.fromBufferAttribute(p,k)
    const ij=u.distanceToSquared(v),ik=u.distanceToSquared(w),jk=w.distanceToSquared(v)
    if(ik>ij&&ik>=jk)[j,k]=[k,j]
    else if(jk>ij)[i,k]=[k,i]
    u.fromBufferAttribute(p,i);v.fromBufferAttribute(p,j).sub(u);w.fromBufferAttribute(p,k).sub(u)
    const size=v.lengthSq(),mix=w.dot(v)/size
    if(!size||w.addScaledVector(v,-mix).lengthSq()>=.01*size)continue
    for(const d of [a,b]){
      u.fromBufferAttribute(d,i).lerp(v.fromBufferAttribute(d,j),mix)
      d.setXYZ(k,u.x,u.y,u.z)
    }
  }
}

function bake(mesh,fields){
  const g=mesh.geometry,{position:p,normal:n,skinIndex:j,skinWeight:w}=g.attributes
  const lookup=mesh.skeleton.bones.map(b=>fields.get(b.name))
  const displacement=()=>new BufferAttribute(new Float32Array(4*p.count),4)
  // Unit normal corrections use normalized shorts, preserving full precision for positions.
  const tiltField=()=>new BufferAttribute(new Int16Array(3*p.count),3,true)
  let a,b,na,nb
  const radial=vector(),tangent=vector(),normal=vector(),delta=vector(),tilt=vector()
  for(let i=0;i<p.count;i++){
    let field,weight=.2
    for(let k=0;k<4;k++){
      const candidate=lookup[j.getComponent(i,k)],share=w.getComponent(i,k)
      if(candidate&&share>weight){field=candidate;weight=share}
    }
    if(!field||!field.cap&&weight<=.5)continue
    const {origin,axis,length,front,out,cap,bias}=field
    radial.fromBufferAttribute(p,i).sub(origin)
    const t=radial.dot(axis)/length,atCap=cap&&t<capEnd
    if(t<=(atCap?capStart:0)||t>=1||!atCap&&weight<=.5)continue
    radial.addScaledVector(axis,-t*length)
    const radius=radial.length()
    if(radius<.001)continue
    const x=radial.dot(out)/radius,z=radial.dot(front)/radius
    if(atCap&&x<=-.45)continue
    if(!a){a=displacement();b=displacement();na=tiltField();nb=tiltField()}
    const slots=atCap?cap:field.slots
    tangent.copy(out).multiplyScalar(z).addScaledVector(front,-x)
    const sector=(Math.atan2(x,z)/tau+1)*slots.length,k=Math.floor(sector),u=sector-k
    const blend=u*u*(3-2*u),slope=6*u*(1-u)*slots.length/(tau*radius)

    // Smooth contraction vanishes at both attachments. A peak 6% radial
    // strain at full effort is capped to 2% by ordinary movement. Along the
    // axis, slide towards the belly so d(slide)/ds = -2*radial strain.
    // This preserves volume to first order inside a fully weighted segment.
    const midline=MathUtils.smoothstep(Math.abs(p.getX(i))/length,0,.14)
    // The crown of the deltoid straddles the upper arm and clavicle.
    const gain=midline*(atCap?MathUtils.smoothstep(weight,.2,.8):MathUtils.smoothstep(weight,.5,.95))
    let strain,change,slide
    if(atCap){
      // Smooth shoulder cap over the upper arm. Spare the armpit and keep
      // the joint, clavicle and sleeve anchors on their original paths.
      const phase=tau*(t-capStart)/(capEnd-capStart)
      const strength=.055*gain*MathUtils.smoothstep(x,-.45,.05)
      strain=.5*strength*(1-Math.cos(phase))
      change=.5*strength*tau*Math.sin(phase)/((capEnd-capStart)*length)
      slide=0
    }else{
      // Warp the station, retaining the derivative in the radial strain.
      // This moves the widest part without sliding the wrist or Achilles.
      const start=cap?capEnd:0,u=(t-start)/(1-start),span=(1-start)*length
      const phase=tau*(u+bias*u*(1-u)),rate=1+bias*(1-2*u)
      // Account for the rate multiplier so the shifted peak stays below 6%.
      const strength=(cap ? .048 : bias ? .052 : .06)*gain
      const s1=Math.sin(phase),s2=Math.sin(2*phase),wave=Math.cos(2*phase)-Math.cos(phase)
      strain=.5*strength*rate*wave
      change=.5*strength*(rate*rate*tau*(s1-2*s2)-2*bias*wave)/span
      slide=strength*span*(s1-.5*s2)/tau
    }
    delta.copy(radial).multiplyScalar(strain).addScaledVector(axis,slide)
    normal.fromBufferAttribute(n,i)
    const axial=normal.dot(axis),along=change*normal.dot(radial)-(atCap?0:2*strain*axial)
    const across=slope*delta.dot(normal)
    function write(d,h,slot,mix,angular){
      d.setXYZW(i,delta.x*mix,delta.y*mix,delta.z*mix,slot)
      // First-order inverse transpose of this displacement field. Retain
      // the source shading normal, including hard edges and cloth seams.
      tilt.copy(radial).multiplyScalar(-strain*mix*normal.dot(radial)/(radius*radius))
      tilt.addScaledVector(tangent,-strain*mix*normal.dot(tangent)+angular)
      tilt.addScaledVector(axis,-along*mix)
      tilt.addScaledVector(normal,-tilt.dot(normal))
      h.setXYZ(i,tilt.x,tilt.y,tilt.z)
    }
    write(a,na,slots[k%slots.length],1-blend,across)
    write(b,nb,slots[(k+1)%slots.length],blend,-across)
  }
  if(!a)return
  protectSlivers(g,a,b)
  g.setAttribute('_musclea',a).setAttribute('_muscleb',b).setAttribute('_fibera',na).setAttribute('_fiberb',nb)
}

export function fitLimbFibres(skin,shirt,pants){
  // Partition once. A normalized vertex can have only one influence > .6.
  const {skinIndex:j,skinWeight:w}=skin.geometry.attributes
  const fields=new Map(),samples=skin.skeleton.bones.map(()=>[])
  for(let i=0;i<w.count;i++)for(let k=0;k<4;k++)if(w.getComponent(i,k)>.6){
    samples[j.getComponent(i,k)].push(i)
    break
  }
  for(const side of ['_l','_r'])for(const group of regions){
    const field=fit(skin,side,group,samples)
    fields.set(field.bone,field)
  }
  for(const mesh of [skin,shirt,pants])bake(mesh,fields)
}

// These approved meshes have no morph targets. Keep applyBoneTransform a
// pure skeletal transform and add the same two deltas to CPU vertex queries.
// The geometry is cached across clones, so only the instance owns this hook.
export function bindRigPasses(mesh,values,release){
  const {position,_musclea:a,_muscleb:b}=mesh.geometry.attributes
  if(!a)return
  const delta=vector()
  mesh.getVertexPosition=function(i,out){
    out.fromBufferAttribute(position,i)
    out.addScaledVector(delta.fromBufferAttribute(a,i),values[a.getW(i)])
    out.addScaledVector(delta.fromBufferAttribute(b,i),values[b.getW(i)])
    return this.applyBoneTransform(i,out)
  }
  const depth=mesh.customDepthMaterial=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
  const distance=mesh.customDistanceMaterial=new MeshDistanceMaterial()
  for(const material of [depth,distance]){
    material.onBeforeCompile=shader=>fibrePositions(shader,values)
    material.customProgramCacheKey=()=>'rig-fibre-shadow-1'
    release.push(()=>material.dispose())
  }
}
