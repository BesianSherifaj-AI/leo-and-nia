// A pose corrective on the welded surface. An inverted skin matrix cannot
// recover a smooth fold when the shoulder turns through almost 180 degrees.
// Fit the last few millimetres in the posed frame, after the four skin weights.
import {DataTexture,FloatType,RGBAFormat,Matrix4,Vector3,Quaternion} from './vendor/three.module.min.js'
import {nextTask} from './picture-tasks.js'
import {adultJoints} from './joints.js'

const width=512,plans=new WeakMap()
const maxRoll=adultJoints.forearm.y[1]*Math.PI/180
function ease(x,a,b){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// One record per anatomical sample, even across an armhole or UV cut.
// Only triangles that touch the active region contribute to the solve.
function* topology(surfaces,rig,k){
  const V=()=>new Vector3()
  const joint=name=>V().setFromMatrixPosition(rig.boneInverses[rig.bones.findIndex(b=>b.name===name+k)].clone().invert())
  const s=joint('upperarm'),e=joint('lowerarm'),w=joint('hand')
  const shaftDirection=e.clone().sub(s).divideScalar(e.distanceToSquared(s))
  const side=k==='_l'?1:-1,axis=w.clone().sub(e).normalize(),p=V()
  const limb=rig.bones.map(b=>Number(b.name.endsWith(k)&&/upperarm|lowerarm|hinge_elbow/.test(b.name)))
  const nodes=[],weld=new Map(),faces=[]
  for(const [m,g] of surfaces.entries()){
    const {position,skinIndex,skinWeight}=g.attributes,index=g.index.array
    const id=new Int32Array(position.count).fill(-1)
    for(let i=0;i<id.length;i++){
      if(i&&i%512===0)yield
      p.fromBufferAttribute(position,i)
      if(side*(p.x+.011)<.017||p.y<e.y-.226||p.y>s.y+.147)continue
      const key=p.x+','+p.y+','+p.z
      let j=weld.get(key)
      if(j==null){
        let arm=0
        for(let t=0;t<4;t++)arm+=limb[skinIndex.getComponent(i,t)]*skinWeight.getComponent(i,t)
        const shell=ease((p.x+.011)*side,.043,.112)*ease(p.y,s.y+.106,s.y+.057)
        const cap=shell*ease(p.distanceTo(s),.249,.178)*ease(p.y,s.y-.233,s.y-.174)
        const dist=p.distanceTo(e),a=p.clone().sub(e).dot(axis)
        const hinge=ease(dist,.207,.085)*ease(arm,.04,.69)
        const shaft=ease(a,.19,.11)*ease(a,-.112,.011)*ease(arm,.16,.82)*ease(dist,.216,.155)
        j=nodes.length
        weld.set(key,j)
        // The belly is a separate voluntary shape. Keep the hinge
        // operator below it even on the shorter upper arm.
        const distal=ease(p.clone().sub(s).dot(shaftDirection),.535,.77)
        nodes.push({m,i,p:p.clone(),cap,distal,hinge:Math.max(hinge,shaft),edges:new Set(),trim:new Set(),copies:[]})
      }
      nodes[j].copies.push([m,i]);id[i]=j
    }
    for(let i=0;i<index.length;i+=3){
      if(i&&i%3072===0)yield
      const a=id[index[i]],b=id[index[i+1]],c=id[index[i+2]]
      if(a<0||b<0||c<0)continue
      faces.push(a,b,c)
      if(m===1)for(const [r,s] of [[a,b],[b,c],[c,a]]){
        // Only the directed boundary of the cloth is the actual cut.
        if(!nodes[s].trim.delete(r))nodes[r].trim.add(s)
      }
      nodes[a].edges.add(b).add(c);nodes[b].edges.add(a).add(c);nodes[c].edges.add(a).add(b)
    }
  }
  yield
  const used=nodes.filter(n=>n.cap||n.hinge)
  const included=new Set(used)
  for(const n of used)for(const j of n.edges)included.add(nodes[j])
  const compact=[...included]
  compact.forEach((v,i)=>v.id=i)
  const mesh=[]
  for(let j=0;j<faces.length;j+=3){
    if(j&&j%6144===0)yield
    const a=nodes[faces[j]].id,b=nodes[faces[j+1]].id,c=nodes[faces[j+2]].id
    if(a!=null&&b!=null&&c!=null)mesh.push(a*3,b*3,c*3)
  }
  const edge=[],onSeam=v=>v.copies.some(([m])=>m!==v.m)
  for(const v of used)if(onSeam(v)){
    for(const j of v.trim)nodes[j].prev=v
  }
  for(const v of used)if(v.prev&&v.trim.size===1&&onSeam(v)&&v.cap>.005){
    const next=nodes[v.trim.values().next().value]
    if(next.id!=null&&v.prev.id!=null)edge.push(v.id*3,v.prev.id*3,next.id*3)
  }
  const bands=[],weights=[],columns=[],offset=[0],dest=[[],[]]
  const n=used.length,cap=new Float32Array(n),elbow=new Float32Array(n),distal=new Float32Array(n)
  for(const v of used){
    if(v.id&&v.id%512===0)yield
    cap[v.id]=v.cap;elbow[v.id]=v.hinge;distal[v.id]=v.distal
    let sum=0
    for(const j of v.edges){
      const a=nodes[j]
      const length=v.p.distanceTo(a.p)
      if(v.id<a.id&&v.cap>.02&&a.cap>.02)bands.push(3*v.id,3*a.id,.002+1.52*length)
      const w=1/Math.sqrt(.000016+length*length)
      weights.push(w);sum+=w;columns.push(3*a.id)
    }
    for(let j=offset[v.id];j<weights.length;j++)weights[j]/=sum
    offset.push(weights.length)
    for(const [m,i] of v.copies)dest[m].push(v.id,i)
  }
  // Compact the original sparse shape fields once, keeping indices unchanged.
  const rest=new Float32Array(compact.length*3),skin=new Float32Array(compact.length*4)
  const joints=new Uint16Array(skin.length),edits=[]
  for(const [i,v] of compact.entries()){
    if(i&&i%1024===0)yield
    const a=surfaces[v.m].attributes
    v.p.toArray(rest,i*3)
    for(let l=0;l<4;l++){
      skin[i*4+l]=a.skinWeight.getComponent(v.i,l)
      joints[i*4+l]=a.skinIndex.getComponent(v.i,l)*16
    }
  }
  for(const [m,g] of surfaces.entries()){
    const add=(index,array)=>{
      if(array.length)edits.push({m,index,array:new Float32Array(array)})
    }
    for(const [j,d] of g.morphAttributes.position.entries()){
      if(j%8===0)yield
      const change=[]
      for(const v of compact)if(v.m===m){
        const a=d.array,t=3*v.i
        if(a[t]||a[t+1]||a[t+2])change.push(3*v.id,a[t],a[t+1],a[t+2])
      }
      add(j,change)
    }
    const fibre=Array.from({length:60},()=>[])
    for(const a of [g.attributes._musclea,g.attributes._muscleb])if(a){
      for(const v of compact)if(v.m===m){
        const i=v.i
        if(a.getX(i)||a.getY(i)||a.getZ(i))fibre[a.getW(i)].push(3*v.id,a.getX(i),a.getY(i),a.getZ(i))
      }
    }
    fibre.forEach((change,j)=>add(-1-j,change))
  }
  const slots=['upperarm','lowerarm','lowerarm_twist'].map(name=>16*rig.bones.findIndex(b=>b.name===name+k))
  const stations=[],tangent=e.clone().sub(s).normalize().add(axis).normalize()
  for(const v of used){
    const u=p.copy(v.p).sub(e).dot(tangent)
    const w=ease(u,-.162,-.073)*ease(u,.196,.087)*ease(v.hinge,.054,.61)
    if(w)stations.push(v.id*3,17+u*100,w)
  }
  return {bands:new Float32Array(bands),edge:new Uint32Array(edge),thorax:16*rig.bones.findIndex(b=>b.name==='spine_03'),side,s,e,w,slots,stations:new Float32Array(stations),rest,skin,joints,edits,dest:dest.map(a=>new Uint32Array(a)),n,cap,elbow,distal,
    mesh:new Uint32Array(mesh),weights:new Float32Array(weights),columns:new Uint32Array(columns),offset:new Uint32Array(offset)}
}

function relaxStep(plan,x,work){
  const {n,weights,columns,offset}=plan
  for(let i=0;i<n;i++){
    let u=0,v=0,w=0
    for(let j=offset[i];j<offset[i+1];j++){
      const a=weights[j],k=columns[j]
      u+=a*x[k];v+=a*x[k+1];w+=a*x[k+2]
    }
    const k=3*i
    work[k]=.25*x[k]+.75*u;work[k+1]=.25*x[k+1]+.75*v;work[k+2]=.25*x[k+2]+.75*w
  }
}
function relax(plan,x,work,count){
  work.set(x)
  for(let l=0;l<count;l++){
    relaxStep(plan,x,work)
    const t=x;x=work;work=t
  }
  return x
}
function normals(f,p,a){
  a.fill(0)
  for(let i=0;i<f.length;i+=3){
    const j=f[i],k=f[i+1],l=f[i+2]
    const x=p[k]-p[j],y=p[k+1]-p[j+1],z=p[k+2]-p[j+2]
    const u=p[l]-p[j],v=p[l+1]-p[j+1],w=p[l+2]-p[j+2]
    const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u
    for(let n=i;n<i+3;n++){
      const r=f[n]
      a[r]+=X;a[r+1]+=Y;a[r+2]+=Z
    }
  }
  for(let i=0;i<a.length;i+=3){
    const inv=1/Math.max(1.e-10,Math.sqrt(a[i]**2+a[i+1]**2+a[i+2]**2))
    a[i]*=inv;a[i+1]*=inv;a[i+2]*=inv
  }
}

// A bend transports the original section of the arm around a short curve.
// Let pronation start slowly near the ulna and roll into the distal helper.
// These transforms are only a corrective target. No bone is written here.
function elbowArc(plan){
  const {e,s,w,slots,stations}=plan
  const upper=e.clone().sub(s).normalize(),lower=w.clone().sub(e).normalize()
  const q=new Quaternion(),turn=new Quaternion(),spin=new Quaternion()
  const a=new Vector3(),b=new Vector3(),center=new Vector3()
  const ms=slots.map(()=>new Matrix4()),frames=Array.from({length:39},()=>new Matrix4())
  const radii=new Vector3(),d=new Vector3(),anchor=new Vector3(),r=new Quaternion(),p=new Quaternion()
  const cut=.103*e.distanceTo(s)/.30
  return (matrix,x,live)=>{
    for(let i=0;i<ms.length;i++)ms[i].fromArray(matrix,slots[i])
    const [up,lo,tw]=ms
    const U=a.copy(upper).transformDirection(up),L=b.copy(lower).transformDirection(lo)
    center.copy(e).applyMatrix4(up)
    const bend=U.angleTo(L)
    if(bend>1.91)return
    // Build the no-roll frame by parallel transport across the hinge.
    q.setFromRotationMatrix(up)
    const neutral=turn.setFromUnitVectors(d.copy(lower).applyQuaternion(q),L).multiply(q)
    const relative=spin.copy(neutral).invert().multiply(r.setFromRotationMatrix(tw))
    const roll=2*Math.atan2(relative.x*lower.x+relative.y*lower.y+relative.z*lower.z,relative.w)
    const angle=Math.max(-maxRoll,Math.min(maxRoll,Math.atan2(Math.sin(roll),Math.cos(roll))))
    const influence=.96*(1-ease(bend,1.56,1.91))
    radii.setScalar(1+.135*ease(bend,.64,1.64))
    for(let j=0;j<frames.length;j++){
      const u=(j-17)*.01,t=Math.min(1,Math.max(0,.5+.5*u/cut))
      const h=Math.max(0,cut-Math.abs(u)),f=h*h/(4*cut)
      // Subtract the same arc in bind, so the neutral contour survives.
      const A=Math.min(0,u)-f,B=Math.max(0,u)+f
      anchor.copy(e).addScaledVector(upper,A).addScaledVector(lower,B)
      d.copy(center).addScaledVector(U,A).addScaledVector(L,B)
      p.copy(q).slerp(neutral,t).multiply(r.setFromAxisAngle(lower,angle*ease(u,-.053,.181)))
      // The rounded hinge is shorter than its two straight tangents.
      // Spread muscle across that lost length, with no extra bulge at extension.
      const m=frames[j].makeRotationFromQuaternion(p).scale(radii)
      m.setPosition(d.sub(anchor.applyMatrix4(m)))
    }
    // Give the inner crook a soft radius when it closes. The back of
    // the ulna retains its small bony point on the opposite side.
    const across=d.subVectors(L,U).normalize()
    const pad=.008*ease(bend,1.17,1.54)
    for(let j=0;j<stations.length;j+=3){
      const k=stations[j],u=stations[j+1],weight=stations[j+2]*influence
      const l=Math.floor(u),f=u-l,A=frames[l].elements,B=frames[l+1].elements
      const X=live[k],Y=live[k+1],Z=live[k+2]
      const t0=(u-17)/4.8
      const tissue=pad*weight*Math.exp(-t0*t0)*ease(live[k+2]-e.z,.004,.043)
      for(let t=0;t<3;t++){
        const m=A[t]*X+A[t+4]*Y+A[t+8]*Z+A[t+12]
        const n=B[t]*X+B[t+4]*Y+B[t+8]*Z+B[t+12]
        x[k+t]+=weight*(m+f*(n-m)-x[k+t])
      }
      x[k]+=tissue*across.x;x[k+1]+=tissue*across.y;x[k+2]+=tissue*across.z
    }
  }
}


function* bendPlan(geo,bind,side,passes){
  const plan=yield* topology(geo,bind,side)
  const {rest,n}=plan
  const x=rest.slice(),a=rest.slice(),normal=new Float32Array(rest.length),radius=new Float32Array(n)
  // Retain the amount of local relief lost by the same filter at bind.
  let smooth=x,work=a
  for(let pass=0;pass<passes;pass++){
    relaxStep(plan,smooth,work)
    const swap=smooth;smooth=work;work=swap
    if(pass%2===1)yield
  }
  normals(plan.mesh,rest,normal)
  for(let i=0;i<n;i++)for(let j=3*i;j<3*i+3;j++)radius[i]+=(rest[j]-smooth[j])*normal[j]
  // Recover only broad convex volume. Reintroducing each vertex's
  // individual curvature would restore the elbow spike along with it.
  for(let i=0;i<n;i++)x[3*i]=Math.max(-.003,Math.min(.014,radius[i]))
  x.fill(0,3*n)
  const low=relax(plan,x,a,4)
  for(let i=0;i<n;i++)radius[i]=low[i*3]
  plan.radius=radius
  return plan
}
function solver(plan,meshes,contraction,passes){
  const {rest,skin,joints,edits,n,cap,elbow,distal,dest,radius}=plan
  const v=()=>new Float32Array(rest.length)
  const arc=elbowArc(plan),live=v(),toRibs=new Matrix4(),cavity=new Float32Array(n)
  const build=meshes.map(o=>o.morphTargetDictionary.body_build)
  const seam=v(),smoothSeam=v()
  const bell=(x,w)=>Math.exp(-(x*x)/(w*w))
  const base=v(),x=v(),a=v(),normal=v(),strength=new Float32Array(n)
  return (matrix,lift,bend,buffer)=>{
    live.set(rest)
    x.set(rest)
    for(const {m,index,array:d} of edits){
      const c=index<0?contraction[-1-index]:meshes[m].morphTargetInfluences[index]
      if(!c)continue
      const carry=index<0||index===build[m]
      for(let j=0;j<d.length;j+=4){
        const t=d[j]
        if(carry){
          live[t]+=d[j+1]*c;live[t+1]+=d[j+2]*c;live[t+2]+=d[j+3]*c
        }
        x[t]+=d[j+1]*c;x[t+1]+=d[j+2]*c;x[t+2]+=d[j+3]*c
      }
    }
    for(let i=0,t=0;i<x.length;i+=3,t+=4){
      const u=x[i],v=x[i+1],w=x[i+2]
      let X=0,Y=0,Z=0
      for(let j=t;j<t+4;j++){
        const o=joints[j],f=skin[j]
        if(!f)continue
        X+=f*(matrix[o]*u+matrix[o+4]*v+matrix[o+8]*w+matrix[o+12])
        Y+=f*(matrix[o+1]*u+matrix[o+5]*v+matrix[o+9]*w+matrix[o+13])
        Z+=f*(matrix[o+2]*u+matrix[o+6]*v+matrix[o+10]*w+matrix[o+14])
      }
      x[i]=X;x[i+1]=Y;x[i+2]=Z
    }
    base.set(x)
    if(bend>.001)arc(matrix,x,live)
    const q=relax(plan,x,a,passes)
    normals(plan.mesh,q,normal)
    for(let i=0;i<n;i++){
      const t=i*3,h=cap[i]*lift,b=elbow[i]*bend*(distal[i]+lift*(1-distal[i]))
      const alpha=strength[i]=Math.min(1,h+b)
      const inflate=Math.min(.012,Math.max(-.003,radius[i]))*(.37+.67*elbow[i])
      for(let j=t;j<t+3;j++)q[j]=base[j]+alpha*(q[j]+inflate*normal[j]-base[j])
    }
    // Follow the curved fold between latissimus and pectoral as the
    // axilla opens. Measure in the rib frame even while the spine turns.
    const inv=toRibs.fromArray(matrix,plan.thorax).invert().elements
    const amount=ease(lift,.51,.95)
    cavity.fill(0)
    if(amount)for(let i=0;i<n;i++)if(cap[i]>.005){
      const k=i*3,X=q[k],Y=q[k+1],Z=q[k+2]
      const h=inv[1]*X+inv[5]*Y+inv[9]*Z+inv[13]-plan.s.y
      const z=inv[2]*X+inv[6]*Y+inv[10]*Z+inv[14]
      const x=plan.side*(inv[0]*X+inv[4]*Y+inv[8]*Z+inv[12]-plan.s.x)
      const gate=cap[i]*amount*bell(x+.019,.073)*bell(z,.069)
      const arc=h-.079-.58*z+4.5*z*z
      const hollow=gate*bell(arc,.034)
      const lip=gate*bell(arc+.043,.033)
      const tendon=gate*bell(arc-.043,.028)
      const dx=plan.side*(-.016*hollow+.007*lip+.003*tendon)
      const dy=.038*gate*bell(h+.053,.085)
      for(let j=0;j<3;j++)q[k+j]+=dx*inv[j*4]+dy*inv[j*4+1]
      cavity[i]=.39*hollow+.26*gate*bell(arc,.016)-.115*lip-.068*tendon
    }
    // A triangle between the axillary fold and the moving humerus
    // can stretch well beyond its neighbours. Distribute that strain
    // along the original edges instead of pulling on the armhole alone.
    if(lift>.025)for(let pass=0;pass<8;pass++){
      const bands=plan.bands
      for(let j=0;j<bands.length;j+=3){
        const r=bands[j],s=bands[j+1],limit=bands[j+2]
        const x=q[s]-q[r],y=q[s+1]-q[r+1],z=q[s+2]-q[r+2]
        const d=x*x+y*y+z*z
        if(d<=limit*limit)continue
        const adjust=.45*(1-limit/Math.sqrt(d))
        const u=adjust*lift*cap[r/3],v=adjust*lift*cap[s/3]
        q[r]+=u*x;q[r+1]+=u*y;q[r+2]+=u*z
        q[s]-=v*x;q[s+1]-=v*y;q[s+2]-=v*z
      }
    }
    // A short final fairing step keeps normal inflation from reversing
    // very short edges on the inner bend.
    const fine=relax(plan,q,a,1)
    for(let i=0;i<n;i++)for(let k=3*i;k<3*i+3;k++)q[k]+=strength[i]*(fine[k]-q[k])
    if(lift>.03){
      // Now fair along the cut itself. Spread its adjustment into the
      // surrounding jersey and skin, keeping all UV copies coincident.
      const {edge}=plan
      seam.fill(0)
      for(let pass=0;pass<14;pass++){
        for(let i=0;i<edge.length;i+=3){
          const t=edge[i],b=edge[i+1],c=edge[i+2]
          for(let j=0;j<3;j++)smoothSeam[t+j]=.4*seam[t+j]+.3*(q[b+j]+seam[b+j]+q[c+j]+seam[c+j]-2*q[t+j])
        }
        for(let i=0;i<edge.length;i+=3)for(let j=edge[i];j<edge[i]+3;j++)seam[j]=smoothSeam[j]
      }
      for(let pass=0;pass<4;pass++){
        const spread=relax(plan,seam,a,1)
        for(let i=0;i<edge.length;i+=3)for(let j=edge[i];j<edge[i]+3;j++)spread[j]=smoothSeam[j]
        seam.set(spread)
      }
      for(let i=0;i<n;i++)for(let k=3*i;k<3*i+3;k++)q[k]+=seam[k]*.94*lift*ease(cap[i],.003,.36)
    }
    normals(plan.mesh,q,normal)
    for(let m=0;m<2;m++){
      const ids=dest[m],d=buffer[m]
      for(let j=0;j<ids.length;j+=2){
        const i=ids[j],t=3*i,r=8*ids[j+1]
        d[r+3]=cavity[i]
        d[r+7]=strength[i]*.84
        for(let k=0;k<3;k++){
          d[r+k]=q[t+k]-base[t+k]
          d[r+4+k]=normal[t+k]
        }
      }
    }
  }
}

export function armFold(arms,shirt,contraction){
  if(!arms||!shirt)return
  const objects=[arms,shirt],geo=objects.map(o=>o.geometry),rig=arms.skeleton
  const bind={bones:rig.bones,boneInverses:rig.boneInverses}
  if(!plans.has(geo[0]))plans.set(geo[0],new WeakMap())
  const shirts=plans.get(geo[0])
  if(!shirts.has(geo[1]))shirts.set(geo[1],{})
  const groups=shirts.get(geo[1])
  const matrix=new Float32Array(16*rig.bones.length),temp=new Matrix4()
  const passes=arms.name.startsWith('Near')?18:8
  const sides=['_l','_r'].map(k=>{
    const index=arms.morphTargetDictionary
    const w=arms.morphTargetInfluences
    const weight=name=>w[index['body_'+name+k]]||0
    let solve
    const key=k+'/'+passes
    const entry=groups[key]??={work:bendPlan(geo,bind,k,passes)}
    function advance(){
      if(entry.plan)return true
      const step=entry.work.next()
      if(!step.done)return false
      entry.plan=step.value;entry.work=null
      return true
    }
    return {advance,amount(){
      this.lift=Math.max(weight('shoulder130'),.57*weight('shoulder90'))*(1-ease(weight('cross'),.02,.33))
      const curl=this.curl=ease(weight('elbow90'),.69,.97)
      const raise=ease(Math.max(weight('liftElbow'),weight('shoulder90'),weight('shoulder130')),.11,.61)
      this.bend=Math.max(curl,raise)*(1-ease(weight('cross'),.02,.33))
      return Math.max(this.lift,this.bend)
    },fit(buffer){
      if(Math.max(this.lift,this.bend)<.01)return
      while(!advance()){}
      solve??=solver(entry.plan,objects,contraction,passes)
      solve(matrix,this.lift,this.bend,buffer)
    }}
  })
  const maps=objects.map((o,i)=>{
    const state=o.userData.armFold={active:{value:false},texture:{value:null},
      detail:{value:new Float32Array(4)},flex:{value:new Float32Array(2)}}
    const bone=o.applyBoneTransform
    o.applyBoneTransform=function(j,v){
      bone.call(this,j,v)
      if(state.active.value){
        const d=state.texture.value.image.data,k=j*8
        v.x+=d[k];v.y+=d[k+1];v.z+=d[k+2]
      }
      return v
    }
    return state
  })
  // Shadow and colour passes can ask for the identical pose repeatedly.
  // Compare only bones which can influence this patch and its boundary.
  const slots=[]
  for(const [i,b] of rig.bones.entries())if(/spine|clavicle|upperarm|lowerarm|shoulder|elbow|wrist|hand/.test(b.name))slots.push(i)
  const last=new Float32Array(matrix.length)
  const channels=[...objects.map(o=>o.morphTargetInfluences),contraction]
  const memo=channels.map(w=>new Float32Array(w.length))
  let buffer,valid=false
  function fresh(){
    if(!valid)return false
    for(const i of slots)for(let k=i*16;k<i*16+16;k++)if(Math.abs(last[k]-matrix[k])>1.e-5)return false
    for(let j=0;j<channels.length;j++){
      const a=channels[j],b=memo[j]
      for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>.0001)return false
    }
    return true
  }
  return {async prepare(){
    for(const side of sides)while(!side.advance())await nextTask()
  },update(){
    if(!arms.visible)return
    const on=Math.max(sides[0].amount(),sides[1].amount())>.01
    const detail=maps[0].detail.value
    detail[0]=contraction[6];detail[1]=contraction[36]
    detail[2]=sides[0].lift;detail[3]=sides[1].lift
    maps[0].flex.value[0]=sides[0].curl;maps[0].flex.value[1]=sides[1].curl
    for(const m of maps)m.active.value=on
    if(!on)return
    buffer??=maps.map((m,i)=>{
      const h=Math.ceil(geo[i].attributes.position.count*2/width),array=new Float32Array(width*h*4)
      m.texture.value=new DataTexture(array,width,h,RGBAFormat,FloatType)
      return array
    })
    for(let i=0;i<rig.bones.length;i++)temp.multiplyMatrices(rig.bones[i].matrixWorld,rig.boneInverses[i])
      .premultiply(arms.bindMatrixInverse).multiply(arms.bindMatrix).toArray(matrix,16*i)
    if(fresh())return
    last.set(matrix)
    for(let j=0;j<channels.length;j++)memo[j].set(channels[j])
    valid=true
    buffer[0].fill(0);buffer[1].fill(0)
    for(const side of sides)side.fit(buffer)
    for(const m of maps)m.texture.value.needsUpdate=true
  },dispose(){for(const m of maps)m.texture.value?.dispose()}}
}

export function shadeFold(s,state){
  if(!state)return
  s.uniforms.foldMap=state.texture;s.uniforms.foldActive=state.active
  const skin=s.fragmentShader.includes('float returnLight=access')
  if(skin){
    s.uniforms.armTone=state.detail;s.uniforms.crook=state.flex
    s.fragmentShader='#define FOLD_DETAIL\nvarying float armPocket; uniform vec4 armTone; uniform vec2 crook;\n'+s.fragmentShader
      .replace('float returnLight=access','access*=1.-armPocket;\nfloat returnLight=access')
    s.vertexShader='varying float armPocket;\n'+s.vertexShader
  }
  s.vertexShader=`
    uniform highp sampler2D foldMap;
    uniform bool foldActive;
    vec4 foldAt(int part){
      int i=gl_VertexID*2+part;
      return texelFetch(foldMap,ivec2(i%${width},i/${width}),0);
    }
  `+s.vertexShader.replace('#include <skinning_vertex>',`
    #include <skinning_vertex>
    ${skin?'armPocket=0.;':''}
    if(foldActive){
      vec4 fold=foldAt(0);
      transformed+=fold.xyz;
      ${skin?'armPocket=fold.w;':''}
    }`)
    .replace('#include <skinnormal_vertex>',`
      #include <skinnormal_vertex>
      if(foldActive){
        vec4 shapeNormal=foldAt(1);
        objectNormal=mix(objectNormal,shapeNormal.xyz,shapeNormal.w);
      }`)
}
