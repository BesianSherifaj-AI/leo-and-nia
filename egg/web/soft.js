import {Vector3,Quaternion,Matrix3,Matrix4,BufferAttribute} from './vendor/three.module.min.js'
import {gravity} from './weight.js'

// Damped Hz, amplitude decay /s, travel limit (m), fraction of landing speed.
// Calf: Behling et al. doi:10.1371/journal.pone.0256296, Table 1. Power decays
// twice as fast as amplitude. The rest are tuning choices for clothed movement:
// less support at the waist, more at the hips and limbs, longer free hair tips.
const tuning={
  belly:[7.8,23,.007,.16],chest:[8.5,25,.006,.14],glute:[9,26,.006,.16],
  thigh:[10,29,.005,.18],calf:[10.5,30.35,.005,.21],upperarm:[10,28,.004,.12],
  cheek:[11,34,.0018,.045],hip:[8.8,27,.004,.105],cloth:[5.6,19,.0045,.085]
}
const vec=()=>new Vector3(),unit=n=>Math.max(0,Math.min(n,1))
const filter=42 // /s, suppress velocity steps from interpolated viewer snapshots

// Older skins have no separate cheek, hip or shirt hem joints. Two bytes per
// vertex, shared by all wearers, feather a pair of virtual joints. Add their
// offsets after face morphs and before skinning. Never touch the face controls.
const uniforms=new WeakMap()
function surface(mesh,centres,radii,toRoot){
  const {geometry:g,material:m}=mesh
  if(!g.getAttribute('softWeight')){
    const pos=g.attributes.position,v=vec(),d=vec(),weights=new Uint8Array(pos.count*2)
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(toRoot)
      for(let side=0;side<2;side++){
        const w=unit(1-d.subVectors(v,centres[side]).divide(radii).lengthSq())
        weights[2*i+side]=Math.round(255*w*w*(3-2*w))
      }
    }
    g.setAttribute('softWeight',new BufferAttribute(weights,2,true))
  }
  if(!uniforms.has(m)){
    const pair=[vec(),vec()],compile=m.onBeforeCompile,key=m.customProgramCacheKey()
    uniforms.set(m,pair)
    m.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer)
      shader.uniforms.softOffset={value:pair}
      shader.vertexShader='attribute vec2 softWeight; uniform vec3 softOffset[2];\n'+shader.vertexShader
        .replace('#include <skinning_vertex>',`transformed += softWeight.x * softOffset[0] + softWeight.y * softOffset[1];
          #include <skinning_vertex>`)
    }
    m.customProgramCacheKey=()=>key+'-soft1'
    m.needsUpdate=true
  }
  return uniforms.get(m)
}

// Sample the dressed torso once, in 25 mm slices below the neck. In motion
// its front and back follow the chest, independently of the turning head.
function torsoDepth(shirt,neck,rootInv){
  if(!shirt||!neck)return
  const matrix=new Matrix4().multiplyMatrices(rootInv,shirt.matrixWorld)
  const pos=shirt.geometry.attributes.position,p=vec()
  const front=new Float32Array(16),back=new Float32Array(16)
  for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).applyMatrix4(matrix).sub(neck.at)
    if(Math.abs(p.x)>.125)continue
    const j=Math.round(-p.y*40),profile=p.z>0?back:front
    if(j>=0&&j<profile.length)profile[j]=Math.max(profile[j],Math.abs(p.z)+.006)
  }
  for(const a of [front,back]){
    const raw=a.slice()
    for(let i=0;i<a.length;i++)a[i]=Math.max(.066,raw[i],(raw[i-1]||0)-.01,(raw[i+1]||0)-.01)
  }
  return {front,back}
}

export function createSoft({root,bones,rest,meshes=[]},{firm=false}={}){
  const springs=[],parents=new Set(),strands=[]
  const studio=meshes.some(m=>m.geometry?.attributes?._shorts)
  function include(node){
    if(!node||node===root||parents.has(node))return
    include(node.parent)
    parents.add(node)
  }
  function spring(parent,bind,[hz,decay,limit,transfer],rigid=false){
    include(parent)
    const s={parent,bind,hz:hz*(rigid?1.28:1),decay:decay*(rigid?1.4:1),
      limit:limit*(rigid?.68:1),transfer:transfer*(rigid?.78:1),
      last:vec(),velocity:vec(),previous:new Matrix3(),filtered:vec(),x:vec(),v:vec(),drive:0}
    springs.push(s)
    return s
  }
  for(const [name,bone] of Object.entries(bones)){
    if(!name.startsWith('soft_'))continue
    const [,part,side]=name.split('_')
    if(!tuning[part])continue
    const s=spring(bone.parent,rest[name].p,tuning[part],firm&&part!=='cloth')
    s.bone=bone
    if(part==='chest'||part==='belly'){
      // Expand in the dressed model's bind frame. Store in parent space
      // once, so even a bent or turning torso breathes along its own axes.
      const local=new Matrix4().copy(bone.parent.matrixWorld).invert().multiply(root.matrixWorld)
      s.tidal=part==='belly'?vec().set(0,0,-.00135):
        vec().set(side==='l'?-.0004:.0004,.0006,-.0016)
      s.tidal.applyMatrix3(new Matrix3().setFromMatrix4(local))
    }
    if(!['upperarm','thigh','calf'].includes(part))continue
    s.side=side==='r'?'right':'left'
    s.arm=part==='upperarm'
    s.calf=part==='calf'
    s.joint=bones[(s.arm?'lowerarm_':s.calf?'foot_':'calf_')+side]
    s.hand=bones['hand_'+side]
    // The helper's local Y need not run along the limb. Shorten the nearest
    // principal axis, and keep the scale determinant exactly one.
    const axis=(s.joint?.position||s.bind).clone().applyQuaternion(rest[name].q.clone().invert())
    const a=axis.toArray().map(Math.abs)
    s.axis=a.indexOf(Math.max(...a))
  }

  const near=meshes.filter(m=>!m.name.startsWith('Far_')&&!m.parent?.name.startsWith('Far_'))
  const find=role=>near.find(m=>m.material?.name?.toLowerCase().replace(/\.\d+$/,'')===role)
  const shirt=find('shirt'),rootInv=new Matrix4().copy(root.matrixWorld).invert()
  function layer(part,mesh,parent,centres,radii){
    if(!mesh||!parent||bones['soft_'+part+'_l']&&bones['soft_'+part+'_r'])return
    const toRoot=new Matrix4().multiplyMatrices(rootInv,mesh.matrixWorld)
    const offsets=surface(mesh,centres,radii,toRoot)
    const local=new Matrix4().multiplyMatrices(rootInv,parent.matrixWorld)
    const toMesh=new Matrix3().setFromMatrix4(toRoot.invert().multiply(local))
    local.invert()
    for(const [i,side] of ['l','r'].entries()){
      if(bones['soft_'+part+'_'+side])continue
      const s=spring(parent,centres[i].applyMatrix4(local),tuning[part],firm&&part!=='cloth')
      s.offset=offsets[i]
      s.toMesh=toMesh
    }
  }
  const pair=(x,y,z)=>[vec().set(-x,y,z),vec().set(x,y,z)]
  if(rest.eye_l&&rest.eye_r){
    const cheeks=[rest.eye_l.at.clone(),rest.eye_r.at.clone()]
    // Keep both lids and the lip line out of the mask.
    for(const c of cheeks)c.set(c.x+Math.sign(c.x)*.020,c.y-.044,c.z+.007)
    layer('cheek',find('head'),bones.head,cheeks,vec().set(.018,.026,.034))
  }
  if(rest.pelvis){
    const waist=rest.pelvis.at.y
    const pants=find('pants')
    layer('hip',pants,bones.pelvis,pair(.168,waist-.05,-.018),vec().set(.066,.084,.115))
    // Studio stores shorts and tank on one mesh. Fit the moving strip
    // above the waistband, including the character's lateral weight shift.
    let seam=waist
    const shorts=shirt?.geometry.attributes._shorts,lower=shorts?shirt:pants
    if(lower){
      const pos=lower.geometry.attributes.position,point=vec()
      const toRoot=new Matrix4().multiplyMatrices(rootInv,lower.matrixWorld)
      for(let i=0;i<pos.count;i++)if(!shorts||shorts.getX(i)>.5)
        seam=Math.max(seam,point.fromBufferAttribute(pos,i).applyMatrix4(toRoot).y)
    }
    const hem=pair(.098,seam+.037,-.012)
    if(shorts)for(const c of hem)c.x+=rest.pelvis.at.x
    layer('cloth',shirt,bones.spine_01,hem,vec().set(.127,.035,.21))
  }

  const head=bones.head,headInv=new Matrix4(),skull=vec(),neck=vec()
  const chest=bones.spine_03||root,forward=vec().set(0,0,-1),facing=vec(),up=vec().set(0,1,0),vertical=vec()
  const torso=torsoDepth(shirt,rest.neck_01,rootInv)
  const headBind=new Matrix4(),relative=new Matrix4(),turn=new Quaternion(),hanging=new Quaternion()
  if(head){
    for(const first of head.children){
      const group=/^hair_(.+)_01$/.exec(first.name)?.[1]
      if(!group)continue
      const back=group.startsWith('back'),side=group.split('_').at(-1)
      const chain=[],q=new Quaternion(),end=vec()
      for(let i=1;i<=3;i++){
        const name='hair_'+group+'_0'+i,bone=bones[name]
        if(!bone||bone.parent!==(chain.at(-1)?.bone||head))break
        const {p,q:rot}=rest[name]
        const segment=p.clone().applyQuaternion(q)
        end.add(segment)
        q.multiply(rot)
        // Exported bones have no tail marker. Extend the last link along
        // the previous segment by its bind length.
        const next=rest['hair_'+group+'_0'+(i+1)]?.p
        const dir=next?next.clone().applyQuaternion(q):segment
        const length=dir.length()
        if(length<1e-5)break
        const s=spring(head,end.clone().add(dir),[5-.55*i,15-i,.014*i,.22+.04*i],firm)
        Object.assign(s,{bone,dir:dir.normalize(),length,q:q.clone(),start:end.clone(),hair:true,drop:i/3})
        chain.push(s)
      }
      if(chain.length)strands.push({chain,shoulder:bones['upperarm_'+side],sign:back?-1:1,
        profile:back?torso?.back:torso?.front})
    }
    if(strands.length){
      head.updateWorldMatrix(true,false)
      const center=rest.head.at.clone()
      center.y+=.05
      skull.copy(center).applyMatrix4(root.matrixWorld).applyMatrix4(headInv.copy(head.matrixWorld).invert())
      include(bones.neck_01)
      include(chest)
      for(const {shoulder} of strands)include(shoulder)
      forward.transformDirection(root.matrixWorld).transformDirection(headInv.copy(chest.matrixWorld).invert())
      up.transformDirection(root.matrixWorld).transformDirection(headInv)
      headBind.multiplyMatrices(headInv,head.matrixWorld)
    }
  }

  const pos=vec(),vel=vec(),acc=vec(),force=vec(),old=vec(),inverse=new Matrix3()
  const direction=vec(),other=vec(),base=vec(),normal=vec(),span=vec(),outward=vec()
  const rotation=new Quaternion(),parentQ=new Quaternion()
  function comb(){
    headInv.copy(head.matrixWorld).invert()
    if(bones.neck_01)neck.setFromMatrixPosition(bones.neck_01.matrixWorld).applyMatrix4(headInv)
    facing.copy(forward).transformDirection(chest.matrixWorld).transformDirection(headInv)
    vertical.copy(up).transformDirection(chest.matrixWorld).transformDirection(headInv)
    turn.setFromRotationMatrix(relative.multiplyMatrices(headInv,chest.matrixWorld).multiply(headBind)).normalize()
    // A broad lock sweeps out a thicker envelope as its root turns. Reserve
    // up to the half-width of the lock for the fibres around the guide.
    const sweep=torso?.045*unit(1.8*Math.sqrt(Math.max(0,1-turn.w*turn.w))):0
    for(const {chain,shoulder,sign,profile} of strands){
      // A tangent plane along the shoulder keeps front locks in front and
      // back locks behind, even when a head turn crosses the shoulder axis.
      outward.copy(facing).multiplyScalar(sign)
      if(shoulder){
        span.setFromMatrixPosition(shoulder.matrixWorld).applyMatrix4(headInv).sub(neck).normalize()
        outward.addScaledVector(span,-span.dot(outward)).normalize()
      }
      base.copy(chain[0].start)
      parentQ.identity()
      let previous
      for(const s of chain){
        // Use relative lag along each link. A shoulder deflecting the upper
        // link carries its children instead of pulling them back through it.
        // A loose end drapes down the torso. Let the twist of the scalp
        // die out along the chain, including the frame used for skinning.
        hanging.identity().slerp(turn,s.drop)
        other.copy(s.dir).applyQuaternion(hanging).multiplyScalar(s.length)
        direction.copy(s.x)
        if(previous)direction.sub(previous.x)
        previous=s
        // Limit bend, project out of the skull and shoulders, then
        // rotate only. Neither local offsets nor segment lengths can drift.
        direction.clampLength(0,.32*s.length).add(other).setLength(s.length)
        normal.copy(base).add(direction).sub(skull)
        const radius=normal.length()
        if(radius<.087)direction.addScaledVector(normal,(.087-radius)/(radius||1)).setLength(s.length)
        normal.subVectors(base,neck)
        let clearance=.066
        if(profile){
          const row=unit(-(normal.dot(vertical)+direction.dot(vertical))*40/15)*15
          const j=Math.min(14,Math.floor(row))
          clearance=profile[j]+(profile[j+1]-profile[j])*(row-j)
        }
        const margin=clearance+sweep*unit(1.25*s.drop)-normal.dot(outward)
        const depth=direction.dot(outward)
        if(bones.neck_01&&depth<margin){
          // Soften near full extension. A hard stop there snaps the tangent
          // around when a turning head takes a root behind the shoulder.
          const r=margin/s.length
          const offset=r<.60?margin:s.length*(.98-.38*Math.exp((.60-r)/.38))
          direction.addScaledVector(outward,-depth)
          if(direction.lengthSq()<1e-12)direction.copy(vertical).negate().addScaledVector(outward,vertical.dot(outward))
          direction.setLength(Math.sqrt(s.length*s.length-offset*offset))
          direction.addScaledVector(outward,offset)
        }
        base.add(direction)
        rotation.setFromUnitVectors(other.normalize(),direction.normalize()).multiply(hanging).multiply(s.q)
        s.bone.quaternion.copy(parentQ.invert()).multiply(rotation)
        parentQ.copy(rotation)
      }
    }
  }

  let lastDt=0,paused=false,wasAir=false,fall=0,contact=false,hold=0,lastSize=0,volume=0
  function update(dt,p={},info={}){
    if(!(dt>0)||!Number.isFinite(dt)||info.alive===false){
      paused=true
      return
    }
    // The spine owns the phase. Holding a breath keeps the current expansion.
    if(p.face?.breath!==false&&Number.isFinite(info.breathVolume))
      volume=Math.max(-1.05,Math.min(1.05,info.breathVolume))
    root.updateWorldMatrix(true,false)
    for(const parent of parents)parent.updateWorldMatrix(false,false)
    const size=root.scale.x,reset=!lastDt||dt>.12||size!==lastSize
    // As in touch.js, mass scales with size cubed. With support stiffness
    // proportional to area, frequency scales as sqrt(area / mass).
    const tissueSize=Math.max(.7,Math.min(1.25,size)),rate=1/Math.sqrt(tissueSize)
    const speed=p.motor?.landing||0,grounded=!p.air
    const hit=(!contact&&speed>0)||(wasAir&&grounded)
    const landing=hit&&!reset&&!paused&&hold<=0?Math.min(6,Math.max(speed,fall)):0
    const smoothing=Math.exp(-filter*dt),tighten=1-Math.exp(-16*dt)
    for(const s of springs){
      const matrix=s.parent.matrixWorld
      pos.copy(s.bind).applyMatrix4(matrix)
      inverse.setFromMatrix4(matrix).invert()
      const rebase=reset||pos.distanceToSquared(s.last)>((.1+7*dt)*size)**2
      vel.subVectors(pos,s.last).multiplyScalar(1/dt)
      acc.subVectors(vel,s.velocity).multiplyScalar(2/(dt+lastDt))
      if(!s.ready||rebase||paused)acc.set(0,0,0)
      // The landing velocity includes the vertical stop already seen by the
      // anchor. Consume that impulse once, even across blended snapshots.
      if(landing||hold>0)acc.y=0
      s.last.copy(pos)
      s.velocity.copy(vel)
      s.ready=!rebase&&!paused
      // The second difference is centred on the previous sample. Use its
      // axes too, otherwise a turn introduces a frame-rate dependent force.
      acc.clampLength(0,32).applyMatrix3(s.previous)
      s.previous.copy(inverse)
      if(s.side){
        let target
        if(s.arm){
          const hand=p.motor?.[s.side]
          let flex=0
          if(s.joint&&s.hand){
            direction.copy(s.hand.position).applyQuaternion(s.joint.quaternion).normalize()
            const bend=1-direction.dot(other.copy(s.joint.position).normalize())
            flex=unit((bend-.3)/1.3)
          }
          const effort=hand?.effort??unit((hand?.load||0)/2.5)
          target=unit(.42*flex+(.55+.45*flex)*effort)
        }else{
          const foot=p.feet?.[s.side],support=unit(1.7*(foot?.support??.5))
          const push=unit(-(foot?.roll||0)/.32),drive=unit(p.motor?.drive||0)
          // Touch already apportions load by the measured centre of mass.
          // Older snapshots only have foot support, speed and crouch.
          const measured=p.motor?.[s.side]?.legEffort
          const thigh=measured??(unit((p.crouch||0)/.3)+.28*drive+.14*push)*support
          const calf=.68*push*support+(measured==null?.23*drive*support:.39*measured)
          target=!support||p.air||p.seatContact||p.ride||p.ground&&measured==null?0:unit(s.calf?calf:thigh)
        }
        s.drive+=((rebase?1:tighten)*(target-s.drive))
        // The Studio thigh carries proximal twist with up to 64% weight.
        // Its fibres already provide the bulge. Preserve a small volume-
        // conserving contraction without dragging the shorts up the hip.
        const radial=1+(s.arm?.058:s.calf?.024:studio?.012:.035)*s.drive
        s.bone.scale.setScalar(radial).setComponent(s.axis,1/(radial*radial))
      }
      // Contraction changes both stiffness and damping (Wakeling & Nigg,
      // doi:10.1152/jappl.2001.90.2.412). Gains here are animation tuning.
      const tempo=s.hair?1:rate
      const w=2*Math.PI*s.hz*(1+.14*s.drive)*tempo,l=s.decay*(1+.22*s.drive)*tempo,k=w*w+l*l
      // Keep the calibrated static sag in world metres across scales.
      const acceleration=gravity*tempo*tempo
      force.set(0,-acceleration,0).applyMatrix3(inverse).sub(acc).multiplyScalar(1/k)
      if(rebase){
        s.x.copy(force)
        s.v.set(0,0,0)
        s.filtered.set(0,0,0)
      }else{
        // Exact unit-mass spring with an exponentially relaxing acceleration
        // input. The transient particular solution is C exp(-filter*t).
        const e=Math.exp(-l*dt),b=e*Math.sin(w*dt)/w,a=e*Math.cos(w*dt)+l*b,d=a-2*l*b
        const c=1/(k+filter*(filter-2*l))
        old.copy(s.x).sub(force)
        other.subVectors(acc,s.filtered)
        s.x.copy(force).addScaledVector(old,a).addScaledVector(s.v,b).addScaledVector(other,(smoothing-a+filter*b)*c)
        s.v.multiplyScalar(d).addScaledVector(old,-k*b).addScaledVector(other,(k*b+filter*(d-smoothing))*c)
        s.filtered.lerp(acc,1-smoothing)
        if(landing)s.v.add(direction.set(0,-s.transfer*landing,0).applyMatrix3(inverse))
      }
      if(s.offset){
        // The bind surface already hangs under gravity. Apply only its
        // transient relative motion, leaving the authored pose exact at rest.
        s.offset.set(0,acceleration/k,0).applyMatrix3(inverse).add(s.x).clampLength(0,s.limit).applyMatrix3(s.toMesh)
      }else if(s.hair)s.x.clampLength(0,s.limit)
      else{
        // The Studio bind already includes gravity. Subtract the static
        // equilibrium in the moving frame, retaining acceleration and impact.
        const offset=studio?s.bone.position.set(0,acceleration/k,0).applyMatrix3(inverse).add(s.x)
          :s.bone.position.copy(s.x)
        if(s.tidal)offset.addScaledVector(s.tidal,volume)
        offset.clampLength(0,s.limit).add(s.bind)
      }
    }
    if(strands.length)comb()
    hold=landing?.055:hold-dt
    wasAir=!grounded
    contact=speed>0
    fall=wasAir?Math.max(0,-(p.vy||0)):0
    lastDt=dt
    lastSize=size
    paused=false
  }
  return {update}
}
