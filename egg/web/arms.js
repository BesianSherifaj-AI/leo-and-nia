// The worker owns both palm centres. Solve the wrists behind those points, in world metres.
import {Vector3,Quaternion,Matrix4} from './vendor/three.module.min.js'

const vec=()=>new Vector3(),quat=()=>new Quaternion(),rad=Math.PI/180
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi))
const finite=v=>Number.isFinite(v?.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
const mat=new Matrix4(),y=vec(),z=vec(),tmp=vec(),spin=quat()
function frame(q,axis,reference){
  z.crossVectors(axis,reference).normalize();y.crossVectors(z,axis)
  return q.setFromRotationMatrix(mat.makeBasis(axis,y,z))
}
function marker(mark,otherwise){
  return Array.isArray(mark)?vec().fromArray(mark):finite(mark)?vec().copy(mark):otherwise
}

// Express the finger hinges in the palm frame. The bind pose is already partly curled
// and the rolled local axes of the phalanges differ across rigs and sides.
function fingers(body,key,sign,f,n){
  const {bones,rest}=body,across=vec().crossVectors(f,n),fan=vec().crossVectors(f,across).multiplyScalar(sign)
  const digits=[]
  for(const [name,spread,relaxed] of [['Index',.25,.15],['Middle',.02,.20],['Ring',-.18,.25],['Pinky',-.42,.31],['Thumb',0,.22]]){
    const ids=[1,2,3].map(i=>name.toLowerCase()+'_0'+i+key)
    if(!ids.every(id=>bones[id]))continue
    const bind=quat()
    function chain(dirs){
      const prev=quat();bind.identity()
      return ids.map((id,i)=>{
        bind.multiply(rest[id].q)
        const axis=(rest[ids[i+1]]?.p.clone()??vec().set(0,1,0)).normalize().applyQuaternion(bind)
        const aim=quat().setFromUnitVectors(axis,dirs[i]).multiply(bind)
        const q=prev.clone().invert().multiply(aim),hinge=across.clone().applyQuaternion(prev.clone().invert())
        prev.copy(aim)
        return {bone:bones[id],q,hinge}
      })
    }
    const thumb=dirs=>chain(dirs.map(([a,b,c])=>f.clone().multiplyScalar(a).addScaledVector(n,b).addScaledVector(across,c*sign).normalize()))
    const joints=name==='Thumb'?thumb([[.79,.50,.34],[.96,.25,.10],[.99,.12,-.08]]):chain([f,f,f])
    if(name==='Thumb'){
      const open=thumb([[.26,.46,.85],[.54,.31,.78],[.72,.29,.61]])
      const opposed=thumb([[.28,.96,.09],[.73,.41,-.55],[.28,-.09,-.96]])
      joints.forEach((joint,i)=>{joint.open=open[i].q;joint.closed=opposed[i].q})
    }
    digits.push({joints,name,field:name.toLowerCase(),spread,relaxed})
  }
  const side=sign>0?'right':'left'
  return (motor,j,held)=>{
    const spread=clamp(motor?.spread??(held==='cube' ? .45 : held ? .04 : .22))
    const grip=!held?null:held==='cube' ? .02 : /^(apple|orange|ball|block|football)$/.test(held) ? .46 : .78
    for(const d of digits){
      const angle=j?.[side+d.name]??j?.[side+'Hand']
      const c=clamp(motor?.curl?.[d.field]??grip??(angle==null?d.relaxed:angle/90))
      if(d.name==='Thumb'){
        for(const a of d.joints)a.bone.quaternion.copy(a.q).slerp(a.open,spread).slerp(a.closed,c)
        continue
      }
      const [base,mid,tip]=d.joints
      // PIP leads the closure. The last joint follows the middle one through the tendon.
      const pip=c*(1.88-.22*c)
      base.bone.quaternion.setFromAxisAngle(fan,d.spread*spread*(1-c))
        .multiply(spin.setFromAxisAngle(across,c*(1.06+.14*c))).multiply(base.q)
      mid.bone.quaternion.setFromAxisAngle(mid.hinge,pip).multiply(mid.q)
      tip.bone.quaternion.setFromAxisAngle(tip.hinge,pip*(.52+.13*c)).multiply(tip.q)
    }
  }
}

function makeArm(body,side,sign){
  const {bones,rest,marks}=body,k=sign===1?'_r':'_l'
  const clav=bones['clavicle'+k],upper=bones['upperarm'+k],lower=bones['lowerarm'+k],hand=bones['hand'+k]
  if(!clav||!upper||!lower||!hand)return ()=>{}
  const collar=rest[clav.name],shoulder=rest[upper.name].p,elbow=rest[lower.name].p,wrist=rest[hand.name].p
  const middle=rest['middle_01'+k]?.p??vec().set(0,.10,0)
  const palm=marker(marks?.['palm'+k],middle.clone().multiplyScalar(.5))
  const radial=rest['index_01'+k]?.p.clone().sub(rest['pinky_01'+k]?.p??vec())??vec().set(1,0,0)
  const normal=marker(marks?.['palmNormal'+k],radial.cross(middle).multiplyScalar(sign)).normalize()
  const forward=middle.clone().addScaledVector(normal,-middle.dot(normal)).normalize()
  const handBind=frame(quat(),forward,normal).invert(),poseDigits=fingers(body,k,sign,forward,normal)
  const hinge=vec().crossVectors(elbow,wrist.clone().applyQuaternion(rest[lower.name].q)).normalize()
  if(hinge.lengthSq()<.5)hinge.set(sign,0,0)
  const upperAxis=elbow.clone().normalize(),lowerAxis=wrist.clone().normalize()
  const upperBind=frame(quat(),upperAxis,hinge).invert()
  const lowerBind=frame(quat(),lowerAxis,hinge.applyQuaternion(rest[lower.name].q.clone().invert())).invert()
  const upperTwist=bones['upperarm_twist'+k],lowerTwist=bones['lowerarm_twist'+k]
  const base=vec(),clavDir=vec(),socket=vec(),target=vec(),axis=vec(),pole=vec(),joint=vec()
  const aDir=vec(),bDir=vec(),bend=vec(),handDir=vec(),palmN=vec(),goal=vec(),glide=vec()
  const parentQ=quat(),clavQ=quat(),upperQ=quat(),lowerQ=quat(),handQ=quat(),inv=quat()
  const right=vec(),back=vec(),unit=vec(),lastPole=vec()
  let scale,a,b,hint,supination,prevRoll=0,prevUpper=0

  function solve(end,length){
    axis.subVectors(end,socket)
    const distance=axis.length()
    if(distance>1e-6)axis.divideScalar(distance)
    else axis.set(0,0,-1)
    const d=clamp(distance,Math.abs(a-length)+.0001*scale,a+length-.0001*scale)
    const along=(a*a-length*length+d*d)/(2*d)
    const out=axis.dot(right),front=clamp(-axis.dot(back)),lift=clamp(axis.y)
    // A palm-up reach tucks the elbow in against the ribs.
    pole.copy(right).multiplyScalar(.31+.45*front+.83*lift-supination*(.47+.41*front+.56*lift))
      .addScaledVector(back,.94-.55*lift-.39*front-.48*supination)
    pole.y-=.32+.63*front+.35*clamp(-out)+.48*supination
    pole.addScaledVector(axis,-pole.dot(axis))
    if(pole.lengthSq()<.025){
      pole.copy(lastPole.lengthSq()?lastPole:right)
      pole.addScaledVector(axis,-pole.dot(axis))
    }
    pole.normalize()
    if(finite(hint)){
      tmp.subVectors(hint,socket);tmp.addScaledVector(axis,-tmp.dot(axis))
      const amount=clamp(tmp.length()/(.07*scale))
      pole.lerp(tmp.normalize(),amount).normalize()
    }
    joint.copy(socket).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  }

  return p=>{
    const point=sign>0?p.hand:p.left
    hint=p.elbows?.[side]
    const motor=p.motor?.[side],j=p.joints,held=sign>0?p.held:p.heldLeft||(p.brace===side&&p.held)
    supination=clamp(motor?.normal?.y||0)
    const yaw=(p.yaw||0)+(j?.torsoYaw||0)*rad+(p.motor?.turn||0)
    right.set(Math.cos(yaw)*sign,0,Math.sin(yaw)*sign);back.set(-Math.sin(yaw),0,Math.cos(yaw))
    const parent=clav.parent.matrixWorld
    parent.decompose(tmp,parentQ,unit);scale=unit.y
    a=elbow.length()*scale;b=wrist.length()*scale
    base.copy(collar.p).applyMatrix4(parent)
    clavQ.copy(parentQ).multiply(collar.q)
    unit.copy(shoulder).applyQuaternion(clavQ).normalize()
    const width=shoulder.length()*scale
    socket.copy(base).addScaledVector(unit,width)
    if(finite(point))target.copy(point)
    else{
      target.copy(socket).addScaledVector(right,.054*scale).addScaledVector(back,-.025*scale)
      target.y-=.572*scale
    }
    // Protraction and elevation move the scapula before the arm reaches full extension.
    axis.subVectors(target,socket).divideScalar(scale)
    // The shoulder girdle settles under a hanging arm. Release that depression
    // progressively on the way up, including when a working hand takes over.
    const hang=clamp((-axis.y-.22)/.30),relax=clamp(p.motor?.pose?.relax??p.posture?.relax??.62)
    clavDir.copy(unit).multiplyScalar(width).addScaledVector(back,-scale*.10*clamp(-axis.dot(back),-.08,.52))
    clavDir.addScaledVector(back,-scale*.009*hang*relax)
    clavDir.y+=scale*(.078*clamp(axis.y+.25,0,.80)-(.005+.019*relax)*hang)
    clavDir.normalize()
    socket.copy(base).addScaledVector(clavDir,width)
    solve(target,b+palm.length()*scale)

    handDir.subVectors(target,joint).normalize()
    if(finite(motor?.normal)&&palmN.copy(motor.normal).lengthSq()>.0001)palmN.normalize()
    else{
      const twist=(j?.[side+'Wrist']||0)*rad
      palmN.copy(right).multiplyScalar(-Math.cos(twist)).setY(-Math.sin(twist))
    }
    // Project the forearm into the palm plane. At an end-on reach a palm facing
    // forward favours fingers up, a palm facing across the body favours forward.
    const alignment=handDir.dot(palmN)
    handDir.addScaledVector(palmN,-alignment)
    if(handDir.lengthSq()<.14){
      const front=Math.abs(palmN.dot(back))
      tmp.set(0,front,0).addScaledVector(back,front-1)
      tmp.addScaledVector(palmN,-tmp.dot(palmN)).normalize()
      handDir.addScaledVector(tmp,.38-handDir.length())
    }
    handDir.normalize()
    if(finite(motor?.musicAim))handDir.copy(motor.musicAim)
    // End-on targets can ask the wrist to bend past a right angle. Give up
    // some of that palm tilt before moving a contact point or stretching a link.
    const limit=.85+.10*(motor?.support||0)
    if(Math.abs(alignment)>limit){
      const delta=Math.asin(clamp(alignment,-1,1))-Math.sign(alignment)*Math.asin(limit)
      spin.setFromAxisAngle(tmp.crossVectors(handDir,palmN).normalize(),delta)
      palmN.applyQuaternion(spin);handDir.applyQuaternion(spin)
    }
    frame(handQ,handDir,palmN).multiply(handBind)
    goal.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(target)

    // Rotate the clavicle toward the wrist, then translate its base for any remaining
    // difference between the engine's anthropometry and this rig. Never scale a link.
    axis.subVectors(goal,socket)
    const excess=Math.max(0,axis.length()-a-b+.002*scale)
    clavDir.multiplyScalar(width).addScaledVector(axis.normalize(),excess).normalize()
    socket.copy(base).addScaledVector(clavDir,width)
    glide.subVectors(goal,socket)
    const shift=clamp(glide.length()-a-b+.002*scale,0,.115*scale)
    glide.normalize().multiplyScalar(shift);socket.add(glide)
    clav.position.copy(glide).applyQuaternion(inv.copy(parentQ).invert()).divideScalar(scale).add(collar.p)
    clavQ.premultiply(spin.setFromUnitVectors(unit,clavDir))
    clav.quaternion.copy(inv).multiply(clavQ)
    solve(goal,b);lastPole.copy(pole)
    aDir.subVectors(joint,socket).normalize()
    bDir.subVectors(goal,joint).normalize()
    bend.crossVectors(pole,axis).normalize()
    frame(upperQ,aDir,bend).multiply(upperBind)
    frame(lowerQ,bDir,bend).multiply(lowerBind)
    upper.quaternion.copy(clavQ).invert().multiply(upperQ)

    // Transport the palm back through wrist flexion to isolate axial forearm twist.
    palmN.applyQuaternion(spin.setFromUnitVectors(handDir,bDir))
    // Split the continuous angle, not its principal value: otherwise crossing
    // the branch at ±pi flips the forearm while the palm moves only a degree.
    const angle=Math.atan2(-sign*tmp.crossVectors(bend,palmN).dot(bDir),-sign*bend.dot(palmN))
    prevRoll=unwrap(angle,prevRoll)
    const roll=releaseTwist(prevRoll)
    const share=lowerTwist?.parent===lower ? .29 : .56
    lowerQ.multiply(spin.setFromAxisAngle(lowerAxis,share*roll))
    lower.quaternion.copy(upperQ).invert().multiply(lowerQ)
    hand.quaternion.copy(lowerQ).invert().multiply(handQ)
    if(lowerTwist?.parent===lower)lowerTwist.quaternion.setFromAxisAngle(lowerAxis,(.85-share)*roll).multiply(rest[lowerTwist.name].q)
    if(upperTwist?.parent===upper){
      inv.copy(rest[upper.name].q).invert().multiply(upper.quaternion)
      const u=Math.atan2(inv.x*upperAxis.x+inv.y*upperAxis.y+inv.z*upperAxis.z,inv.w)
      prevUpper=unwrap(2*u,prevUpper)
      upperTwist.quaternion.setFromAxisAngle(upperAxis,-.40*releaseTwist(prevUpper)).multiply(rest[upperTwist.name].q)
    }
    poseDigits(motor,j,held)
  }
}

const halfTurn=Math.PI-.35
function unwrap(angle,previous){
  const d=angle-previous
  const next=previous+Math.atan2(Math.sin(d),Math.cos(d))
  return Math.abs(next)>2*halfTurn?next-Math.sign(next)*2*Math.PI:next
}
// Repeated turns cannot wind up the skin indefinitely. Ease a full revolution
// back to the principal angle as the hand comes round to neutral.
function releaseTwist(angle){
  const t=clamp(Math.abs(angle)/halfTurn-1)
  return angle-Math.sign(angle)*2*Math.PI*t
}

export function createArms(body){
  const right=makeArm(body,'right',1),left=makeArm(body,'left',-1)
  return {update(p,info){right(p);left(p)}}
}
