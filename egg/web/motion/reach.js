import {shiftPalm,shiftShoe} from './targets.js'

// Recover reachable contacts after individual angular limits are applied.
// Work in the chain parent's coordinates. All scratch storage is rig-local.
export function contactChains(body,joints,extension,twistRange){
  const v=()=>body.root.position.clone().set(0,0,0),q=()=>body.root.quaternion.clone().identity()
  const tmp=v(),rotation=q(),goal=v(),end=v(),aim=q(),pose=q(),inv=q(),step=v(),cross=v(),axis=v()
  const glide=v(),origin=v(),rotationBefore=q(),bestPosition=v()
  const m=new Float64Array(36),r=new Float64Array(6),basis=[v().setX(1),v().setY(1),v().setZ(1)]
  // Bind-space directions for the clavicle, wrist and forearm.
  function anatomy(k,links){
    const [clav,upper,elbow,hand]=links,sign=k==='_r'?1:-1,rest=body.rest
    const local=clav.bone.parent.getWorldQuaternion(q()).invert().multiply(body.root.getWorldQuaternion(q()))
    const rear=v().setZ(1).applyQuaternion(local),out=v().setX(sign).applyQuaternion(local)
    const along=upper.p.clone().normalize(),home=along.clone().applyQuaternion(rest[clav.name].q)
    const up=v().crossVectors(rear,out).multiplyScalar(sign)
    const back=v().crossVectors(home,up).normalize().multiplyScalar(sign)
    up.crossVectors(back,home).multiplyScalar(sign)
    const bind=rest[elbow.name].q,fore=elbow.distal
    const hinge=v().crossVectors(elbow.proximal,tmp.copy(fore).applyQuaternion(bind)).normalize()
    hinge.applyQuaternion(inv.copy(bind).invert())
    const inner=hinge.clone().multiplyScalar(-sign),ulnar=v().crossVectors(inner,fore).multiplyScalar(sign)
    const normal=v().fromArray(body.marks['palmNormal'+k]||[0,0,1]).normalize()
    const forward=(rest['middle_01'+k]?.p||hand.p).clone().projectOnPlane(normal).normalize()
    const asin=x=>Math.asin(Math.max(-1,Math.min(1,x)))
    const rad=Math.PI/180
    const limit=(x,range)=>Math.min(range[1]*rad,Math.max(range[0]*rad,x))
    return (j,Q)=>{
      if(j===clav){
        tmp.copy(along).applyQuaternion(Q)
        const a=asin(tmp.dot(up)),b=Math.atan2(tmp.dot(back),tmp.dot(home))
        const lift=limit(a,j.spec.x),turn=limit(b,j.spec.y)
        if(a===lift&&b===turn)return
        axis.copy(home).multiplyScalar(Math.cos(lift)*Math.cos(turn))
          .addScaledVector(back,Math.cos(lift)*Math.sin(turn)).addScaledVector(up,Math.sin(lift))
      }else if(j===upper){
        const C=clav.bone.quaternion
        tmp.copy(elbow.proximal).applyQuaternion(Q).applyQuaternion(C)
        const spread=asin(Math.max(0,tmp.dot(out)))/rad
        const x=Math.sin(extension(spread)*rad)
        if(tmp.dot(rear)<=x)return
        axis.copy(tmp).projectOnPlane(rear).setLength(Math.sqrt(1-x*x)).addScaledVector(rear,x)
        tmp.applyQuaternion(inv.copy(C).invert())
        axis.applyQuaternion(inv)
      }else if(j===hand){
        tmp.copy(forward).applyQuaternion(Q)
        const a=Math.atan2(tmp.dot(inner),tmp.dot(fore)),b=asin(tmp.dot(ulnar))
        const flex=limit(a,j.spec.x),side=limit(b,j.spec.y)
        if(a===flex&&b===side)return
        axis.copy(fore).multiplyScalar(Math.cos(flex)*Math.cos(side))
          .addScaledVector(inner,Math.sin(flex)*Math.cos(side)).addScaledVector(ulnar,Math.sin(side))
      }else{
        tmp.copy(fore).applyQuaternion(Q)
        cross.crossVectors(elbow.proximal,tmp).normalize()
        if(cross.lengthSq()<.5)return
        axis.copy(hinge).applyQuaternion(Q)
        const roll=Math.atan2(glide.crossVectors(cross,axis).dot(tmp),axis.dot(cross))
        const delta=limit(roll,twistRange)-roll
        if(delta)Q.premultiply(rotation.setFromAxisAngle(tmp,delta))
        return
      }
      Q.premultiply(rotation.setFromUnitVectors(tmp,axis))
    }
  }
  const chains=[]
  for(const k of ['_l','_r'])for(const arm of [false,true]){
    const marker=body.marks?.[(arm?'palm':'sole')+k]
    if(!marker)continue
    const links=(arm?['clavicle','upperarm','lowerarm','hand']:['thigh','calf','foot']).map(name=>joints[name+k])
    if(!links.every(Boolean))continue
    const nodes=links.map((j,i)=>{
      j.want=q()
      if(!arm)return {j,frame:q(),start:v()}
      j.old=q();j.rate=v()
      return {j,start:v(),frame:q(),best:q(),omega:v(),weight:i===0?.4:1}
    })
    const cols=[]
    if(arm)for(const node of nodes){
      for(const dir of basis)cols.push({node,dir,h:new Float64Array(6)})
    }
    chains.push({bound:arm&&anatomy(k,links),nodes,cols,arm,tip:v().fromArray(marker),side:k==='_l'?'left':'right',base:links[0].bone.parent})
  }
  // Damped least squares in endpoint space. Solve the small symmetric
  // system by elimination, with diagonal damping at extended limbs.
  function solve(n){
    for(let i=0;i<n;i++){
      const d=1/m[i*6+i]
      for(let j=i+1;j<n;j++){
        const a=m[j*6+i]*d
        for(let k=i+1;k<n;k++)m[j*6+k]-=a*m[i*6+k]
        r[j]-=a*r[i]
      }
    }
    for(let i=n-1;i>=0;i--){
      for(let k=i+1;k<n;k++)r[i]-=m[i*6+k]*r[k]
      r[i]/=m[i*6+i]
    }
  }
  function evaluate(nodes,tip){
    end.set(0,0,0);pose.identity()
    for(const node of nodes){
      const bone=node.j.bone
      node.frame.copy(pose)
      end.add(tmp.copy(bone.position).applyQuaternion(pose))
      node.start.copy(end)
      pose.multiply(bone.quaternion)
    }
    end.add(tmp.copy(tip).applyQuaternion(pose))
  }
  // Intersect the angular speed sphere with the acceleration sphere
  // about the incoming velocity, always relative to the original frame.
  function projectRate(j,dt,budget){
    const out=j.bone.quaternion
    rotation.multiplyQuaternions(out,inv.copy(j.old).invert())
    const a=Math.hypot(rotation.x,rotation.y,rotation.z)
    const gain=(rotation.w<0?-1:1)*2*Math.atan2(a,Math.abs(rotation.w))/(dt*(a||1))
    step.set(rotation.x,rotation.y,rotation.z).multiplyScalar(gain)
    if(step.lengthSq()>j.speed*j.speed)step.setLength(j.speed)
    step.sub(j.rate)
    if(step.lengthSq()>budget*budget*j.accel*j.accel)step.setLength(j.accel*budget)
    step.add(j.rate)
    const w=step.length(),h=.5*dt*w,s=Math.sin(h)/(w||1)
    out.set(step.x*s,step.y*s,step.z*s,Math.cos(h)).multiply(j.old)
    j.x=step.x;j.y=step.y;j.z=step.z
  }
  function recover(chain,target,dt,budget,lock,project){
    const {nodes,cols,tip,base}=chain
    base.updateWorldMatrix(true,false)
    goal.copy(target).applyMatrix4(inverse.copy(base.matrixWorld).invert())
    aim.identity()
    for(const {j} of nodes)aim.multiply(j.want)
    // The angular residual is measured at the end of a 13 cm tool.
    const n=lock?6:3,weight=.13
    const collar=nodes[0].j.bone.position
    origin.copy(collar)
    let best=Infinity
    for(let iteration=0;iteration<=(lock?12:10);iteration++){
      evaluate(nodes,tip)
      tmp.subVectors(goal,end)
      r[0]=tmp.x;r[1]=tmp.y;r[2]=tmp.z
      let score=tmp.lengthSq()
      if(lock){
        rotation.multiplyQuaternions(aim,inv.copy(pose).invert())
        const s=(rotation.w<0?-2:2)*weight
        r[3]=s*rotation.x;r[4]=s*rotation.y;r[5]=s*rotation.z
        score+=r[3]**2+r[4]**2+r[5]**2
      }
      if(!iteration&&score<(lock?.00008:.005)**2)return
      if(score<best){
        for(const {j,best} of nodes)best.copy(j.bone.quaternion)
        bestPosition.copy(collar)
        best=score
      }
      if(score<(lock?.00005:.001)**2||iteration===(lock?12:10))break
      m.fill(0)
      for(let i=0;i<n;i++)m[6*i+i]=.00005
      for(const node of nodes)node.omega.set(0,0,0)
      for(const {node,dir,h} of cols){
        const j=node.j
        axis.copy(dir).applyQuaternion(node.frame)
        if(j.distal){
          // The elbow flexes about the hinge. It cannot yaw sideways.
          tmp.copy(j.distal).applyQuaternion(j.bone.quaternion)
          cross.crossVectors(j.proximal,tmp).normalize().applyQuaternion(node.frame)
          tmp.applyQuaternion(node.frame)
          const twist=axis.dot(tmp)
          axis.projectOnVector(cross).addScaledVector(tmp,twist)
        }
        axis.multiplyScalar(node.weight)
        cross.crossVectors(axis,tmp.subVectors(end,node.start))
        h[0]=cross.x;h[1]=cross.y;h[2]=cross.z
        if(lock){h[3]=axis.x*weight;h[4]=axis.y*weight;h[5]=axis.z*weight}
        for(let i=0;i<n;i++)for(let k=0;k<n;k++)m[i*6+k]+=h[i]*h[k]
      }
      // The scapula may glide tangentially over the ribs. The normal
      // component is unavailable and the collar mount keeps its radius.
      {
        axis.copy(collar).normalize()
        const a=.0225,x=axis.x,y=axis.y,z=axis.z
        m[0]+=a*(1-x*x);m[1]-=a*x*y;m[2]-=a*x*z
        m[6]-=a*x*y;m[7]+=a*(1-y*y);m[8]-=a*y*z
        m[12]-=a*x*z;m[13]-=a*y*z;m[14]+=a*(1-z*z)
      }
      solve(n)
      {
        glide.set(r[0],r[1],r[2]).projectOnPlane(axis).multiplyScalar(.0225)
        glide.add(collar).sub(origin).clampLength(0,lock?.009:.023)
        collar.copy(origin).add(glide).setLength(origin.length())
      }
      for(const {node,dir,h} of cols){
        let a=0
        for(let i=0;i<n;i++)a+=h[i]*r[i]
        node.omega.addScaledVector(dir,a*node.weight)
      }
      for(const {j,omega} of nodes){
        const out=j.bone.quaternion
        if(j.distal){
          tmp.copy(j.distal).applyQuaternion(out)
          cross.crossVectors(j.proximal,tmp).normalize()
          const twist=tmp.dot(omega)
          omega.projectOnVector(cross).addScaledVector(tmp,twist)
        }
        const angle=omega.length()
        if(angle>1e-10)out.premultiply(rotation.setFromAxisAngle(omega.multiplyScalar(1/angle),Math.min(.16,angle)))
        for(let i=0;i<8;i++){
          rotationBefore.copy(out)
          project(j,out)
          chain.bound(j,out)
          const moved=Math.abs(rotationBefore.dot(out))<1-1e-13
          projectRate(j,dt,budget)
          if(!moved&&i>0)break
        }
      }
    }
    collar.copy(bestPosition)
    for(const {j,best} of nodes){
      j.bone.quaternion.copy(best)
      projectRate(j,dt,budget)
      j.last.copy(j.bone.quaternion)
    }
  }
  const inverse=body.root.matrixWorld.clone()
  const waist=v(),ribs=v(),cleared=v()
  // A falling palm reaches around the ribs like any other. Clear its goal
  // to the same surface the arm solver aims at, never to a point inside.
  function outsideRibs(chain,target){
    const {base}=chain,low=body.bones.spine_01
    cleared.copy(target)
    if(!low)return cleared
    base.updateWorldMatrix(true,false)
    waist.setFromMatrixPosition(low.matrixWorld)
    ribs.setFromMatrixPosition(base.matrixWorld).sub(waist)
    tmp.subVectors(cleared,waist)
    const along=Math.max(0,Math.min(1,ribs.dot(tmp)/(ribs.lengthSq()||1)))
    tmp.addScaledVector(ribs,-along)
    const radius=.14*(body.root.scale.x||1)
    if(tmp.lengthSq()>=radius*radius)return cleared
    if(tmp.lengthSq()<1e-8){
      // On the spine itself, leave towards this arm's own shoulder.
      tmp.copy(chain.nodes[0].j.bone.position).applyMatrix4(base.matrixWorld).sub(waist).projectOnPlane(ribs)
      if(tmp.lengthSq()<1e-8)return cleared
    }
    return cleared.copy(waist).addScaledVector(ribs,along).add(tmp.setLength(radius))
  }
  return (p,phase,dt,budget,project)=>{
    // A paused frame still carries the same unspent movement. Only
    // the iterative contact solve needs a positive time interval.
    if(!p)return
    for(const chain of chains){
      const {arm,side,base,nodes,tip}=chain
      if(arm!==(phase==='distal'))continue
      const key=side==='left'?'left':'hand'
      const m=p.motor?.[side],target=arm?p[key]:p.feet?.[side]
      if(!target||!Number.isFinite(target.x))continue
      if(arm&&m?.nib?.board){
        if(dt)recover(chain,target,dt,budget,true,project)
        continue
      }
      if(arm){
        // Reaching for a door is still free motion until the seat takes over.
        const boarding=p.action?.op==='ride'&&!p.ride
        // A swinging arm needs a few frames to stop when work begins. Its palm
        // stays where the arm really is, instead of being ahead of it.
        const working=m?.busy&&!boarding
        if(!working)chain.swing=4
        else if(dt&&chain.swing>0)chain.swing--
        if(working&&!chain.swing||m?.keyed||m?.nib||p.motor?.instrument||p.motor?.close||
          p.goals?.[side]||p.gesture?.[side]?.at||p[side==='left'?'heldLeft':'held'])continue
        if((p.fall||p.motor?.fall)&&!p.motor?.approach){
          if(dt)recover(chain,outsideRibs(chain,target),dt,budget,false,project)
          continue
        }
      }else if(target.support===1)continue
      // Carry only the unspent part of the angular command to the
      // swing trajectory. Keep any residual IK error independent.
      let limited=false
      for(const {j} of nodes)if(Math.abs(j.want.dot(j.last))<.99999999){limited=true;break}
      if(!limited)continue
      base.updateWorldMatrix(true,false)
      evaluate(nodes,tip)
      goal.copy(end).applyMatrix4(base.matrixWorld)
      aim.identity()
      end.set(0,0,0)
      for(const {j} of nodes){
        end.add(tmp.copy(j.bone.position).applyQuaternion(aim))
        aim.multiply(j.want)
      }
      end.add(tmp.copy(tip).applyQuaternion(aim)).applyMatrix4(base.matrixWorld)
      goal.sub(end)
      if(arm)shiftPalm(p,key,goal)
      else shiftShoe(p,side,goal.x,goal.y,goal.z)
    }
  }
}
