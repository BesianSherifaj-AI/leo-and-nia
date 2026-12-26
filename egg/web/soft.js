import {Vector3,Quaternion,Matrix3,Matrix4} from './vendor/three.module.min.js'

// Damped Hz, amplitude decay /s, travel limit (m), fraction of landing speed.
// Calf: Behling et al. doi:10.1371/journal.pone.0256296, Table 1. Power decays
// twice as fast as amplitude. The rest are tuning choices for clothed movement:
// less support at the waist, more at the hips and limbs, longer free hair tips.
const tuning={
  belly:[7.8,23,.007,.16],chest:[8.5,25,.006,.14],glute:[9,26,.006,.16],
  thigh:[10,29,.005,.18],calf:[10.5,30.35,.005,.21],upperarm:[10,28,.004,.12]
}
const vec=()=>new Vector3(),unit=n=>Math.max(0,Math.min(n,1))
const filter=42 // /s, suppress velocity steps from interpolated viewer snapshots

export function createSoft({root,bones,rest},{firm=false}={}){
  const springs=[],parents=new Set(),strands=[]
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
    const s=spring(bone.parent,rest[name].p,tuning[part],firm)
    s.bone=bone
    if(part!=='upperarm'&&part!=='thigh')continue
    s.side=side==='r'?'right':'left'
    s.arm=part==='upperarm'
    s.joint=bones[(s.arm?'lowerarm_':'calf_')+side]
    s.hand=bones['hand_'+side]
    // The helper's local Y need not run along the limb. Shorten the nearest
    // principal axis, and keep the scale determinant exactly one.
    const axis=(s.joint?.position||s.bind).clone().applyQuaternion(rest[name].q.clone().invert())
    const a=axis.toArray().map(Math.abs)
    s.axis=a.indexOf(Math.max(...a))
  }

  const head=bones.head,headInv=new Matrix4(),skull=vec(),neck=vec()
  const chest=bones.spine_03||root,forward=vec().set(0,0,-1),facing=vec()
  if(head){
    for(const side of ['l','r','back']){
      const chain=[],q=new Quaternion(),end=vec()
      for(let i=1;i<=3;i++){
        const name='hair_'+side+'_0'+i,bone=bones[name]
        if(!bone||bone.parent!==(chain.at(-1)?.bone||head))break
        const {p,q:rot}=rest[name]
        const segment=p.clone().applyQuaternion(q)
        end.add(segment)
        q.multiply(rot)
        // Exported bones have no tail marker. Extend the last link along
        // the previous segment by its bind length.
        const next=rest['hair_'+side+'_0'+(i+1)]?.p
        const dir=next?next.clone().applyQuaternion(q):segment
        const length=dir.length()
        if(length<1e-5)break
        const s=spring(head,end.clone().add(dir),[5-.55*i,15-i,.014*i,.22+.04*i],firm)
        Object.assign(s,{bone,dir:dir.normalize(),length,q:q.clone(),start:end.clone(),hair:true})
        chain.push(s)
      }
      if(chain.length)strands.push({chain,shoulder:bones['upperarm_'+side],sign:side==='back'?-1:1})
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
    }
  }

  const pos=vec(),vel=vec(),acc=vec(),force=vec(),old=vec(),inverse=new Matrix3()
  const direction=vec(),other=vec(),base=vec(),normal=vec(),span=vec(),outward=vec()
  const rotation=new Quaternion(),parentQ=new Quaternion()
  function comb(){
    headInv.copy(head.matrixWorld).invert()
    if(bones.neck_01)neck.setFromMatrixPosition(bones.neck_01.matrixWorld).applyMatrix4(headInv)
    facing.copy(forward).transformDirection(chest.matrixWorld).transformDirection(headInv)
    for(const {chain,shoulder,sign} of strands){
      // A tangent plane along the shoulder keeps front locks in front and
      // back locks behind, even when a head turn crosses the shoulder axis.
      outward.copy(facing).multiplyScalar(sign)
      if(shoulder){
        span.setFromMatrixPosition(shoulder.matrixWorld).applyMatrix4(headInv).sub(neck).normalize()
        outward.addScaledVector(span,-span.dot(outward)).normalize()
      }
      base.copy(chain[0].start)
      parentQ.identity()
      for(const s of chain){
        direction.copy(s.bind).add(s.x).sub(base)
        // Limit bend, project out of the skull and shoulders, then
        // rotate only. Neither local offsets nor segment lengths can drift.
        other.copy(s.dir).multiplyScalar(s.length)
        direction.sub(other).clampLength(0,.32*s.length).add(other).setLength(s.length)
        normal.copy(base).add(direction).sub(skull)
        const radius=normal.length()
        if(radius<.087)direction.addScaledVector(normal,(.087-radius)/(radius||1)).setLength(s.length)
        const margin=.066-normal.subVectors(base,neck).dot(outward)
        const depth=direction.dot(outward)
        if(bones.neck_01&&depth<margin){
          const offset=Math.min(margin,s.length*.98)
          direction.addScaledVector(outward,-depth).setLength(Math.sqrt(s.length*s.length-offset*offset))
          direction.addScaledVector(outward,offset)
        }
        base.add(direction)
        rotation.setFromUnitVectors(s.dir,direction.normalize()).multiply(s.q)
        s.bone.quaternion.copy(parentQ.invert()).multiply(rotation)
        parentQ.copy(rotation)
      }
    }
  }

  let lastDt=0,paused=false,wasAir=false,fall=0,contact=false,hold=0,lastSize=0
  function update(dt,p={},info={}){
    if(!(dt>0)||!Number.isFinite(dt)||info.alive===false){
      if(info.alive===false)paused=true
      return
    }
    root.updateWorldMatrix(true,false)
    for(const parent of parents)parent.updateWorldMatrix(false,false)
    const size=root.scale.x,reset=!lastDt||dt>.12||size!==lastSize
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
      if(hold>0)acc.y=0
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
          target=unit(.42*flex+(.55+.45*flex)*Math.max(hand?.effort||0,unit((hand?.load||0)/2.5)))
        }else{
          const support=p.feet?.[s.side]?.support??.5
          target=p.air||p.ground||p.seatContact?0:unit((p.crouch||0)/.3)*unit(1.7*support)
        }
        s.drive+=((rebase?1:tighten)*(target-s.drive))
        const radial=1+(s.arm?.058:.035)*s.drive
        s.bone.scale.setScalar(radial).setComponent(s.axis,1/(radial*radial))
      }
      const w=2*Math.PI*s.hz*(1+.14*s.drive),l=s.decay*(1+.22*s.drive),k=w*w+l*l
      force.set(0,-9.81,0).applyMatrix3(inverse).sub(acc).multiplyScalar(1/k)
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
      if(s.hair)s.x.clampLength(0,s.limit)
      else s.bone.position.copy(s.x).clampLength(0,s.limit).add(s.bind)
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
