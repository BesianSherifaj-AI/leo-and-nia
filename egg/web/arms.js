// The worker owns both palm centres. Solve the wrists behind those points, in world metres.
import {phoneGrip} from './phonegrip.js'
import {Vector3,Quaternion,Matrix4} from './vendor/three.module.min.js'
import {segmentDistance2} from './limits.js'
import {gripFor} from './motion/grip.js'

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
function fingers(body,key,sign,f,n,palm){
  const {bones,rest}=body,across=vec().crossVectors(f,n),fan=vec().crossVectors(f,across).multiplyScalar(sign)
  const digits=[]
  const local=vec(),aim=vec(),bow=vec(),dir=vec(),basis=vec(),q=quat(),parent=quat(),turn=quat()
  // Pad centre on the distal phalanx. A rig can give a measured point,
  // otherwise use the final link as a scale for the remaining fingertip.
  function press(d,goal,handQ,centre,scale,radial=false){
    const [base]=d.joints
    const {lengths,axes}=d
    local.copy(goal).sub(centre).applyQuaternion(q.copy(handQ).invert()).divideScalar(scale)
    local.add(palm).sub(base.bone.position)
    const [a,c,e]=lengths,l=Math.max(local.length(),(goal.reachFloor||0)*(a+c+e))
    if(l<.012||l>a+c+e+.027)return
    // Solve to the pad with the distal link curled. Its bend follows the
    // middle joint and relaxes to zero as the target approaches full reach.
    const flex=clamp((a+c+e-l)/.022)*(goal.flex??(d.index===0?.26:.58))
    const b=Math.sqrt(c*c+e*e+2*c*e*Math.cos(flex))
    const lead=Math.atan2(e*Math.sin(flex),c+e*Math.cos(flex))
    const dist=clamp(l,Math.abs(a-b)+.0001,a+b-.0001)
    aim.copy(local).normalize()
    // The thumb opens beside the palm. Bending it over the back of the
    // hand like an index finger pinches the web on the space bar.
    if(radial)bow.copy(across).multiplyScalar(sign).addScaledVector(n,-.12)
    else bow.copy(n).negate()
    bow.addScaledVector(aim,-bow.dot(aim))
    if(bow.lengthSq()<1e-6)return
    bow.normalize()
    const along=(a*a-b*b+dist*dist)/(2*dist),depth=Math.sqrt(Math.max(0,a*a-along*along))
    dir.copy(aim).multiplyScalar(along).addScaledVector(bow,depth)
    parent.identity()
    for(let i=0;i<3;i++){
      const joint=d.joints[i],v=tmp.copy(dir)
      if(i){
        const theta=lead-(i===2?flex:0),cs=Math.cos(theta),sn=Math.sin(theta)
        v.copy(aim).multiplyScalar((dist-along)*cs+depth*sn)
          .addScaledVector(bow,(dist-along)*sn-depth*cs)
      }
      q.multiplyQuaternions(parent,joint.q)
      turn.setFromUnitVectors(basis.copy(axes[i]).applyQuaternion(q),v.normalize())
      q.premultiply(turn)
      turn.copy(parent).invert().multiply(q)
      joint.bone.quaternion.slerp(turn,clamp(goal.weight))
      parent.copy(q)
    }
  }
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
    const pad=marker(body.marks?.[name.toLowerCase()+'Tip'+key],vec().set(0,rest[ids[2]].p.length()*.73,0))
    const axes=[rest[ids[1]].p.clone(),rest[ids[2]].p.clone(),pad],lengths=axes.map(v=>v.length())
    for(const axis of axes)axis.normalize()
    digits.push({joints,axes,lengths,name,field:name.toLowerCase(),index:['Thumb','Index','Middle','Ring','Pinky'].indexOf(name),
      spread,relaxed,lastCurl:-1,lastSpread:-1})
  }
  const side=sign>0?'right':'left'
  return (motor,j,held,handQ,centre,scale)=>{
    const grip=held&&!motor?.curl?gripFor(held):null
    const spread=clamp(motor?.spread??grip?.spread??.22)
    for(const d of digits){
      const angle=j?.[side+d.name]??j?.[side+'Hand']
      const override=motor?.fingers?.[d.field]??motor?.fingers?.[d.index]
      const pad=motor?.pads?.[d.field]??motor?.nib?.pads?.[d.field]??motor?.hover?.[d.field]
      const c=clamp(override??motor?.curl?.[d.field]??grip?.curl[d.index]??(angle==null?d.relaxed:angle/90))
      // These local rotations travel with the wrist. World-space contacts
      // must solve every frame and invalidate the first free pose after lift.
      const contact=pad?0:motor?.contact||0
      if(!pad&&d.lastCurl===c&&d.lastSpread===spread&&contact===d.contact)continue
      d.contact=contact
      d.lastCurl=pad?-1:c
      d.lastSpread=spread
      if(d.name==='Thumb'){
        for(const a of d.joints)a.bone.quaternion.copy(a.q).slerp(a.open,spread).slerp(a.closed,c)
        if(pad)press(d,pad,handQ,centre,scale,motor.keyNormal?.y===-1||!!motor.phone||motor.nib?.board)
        continue
      }
      const [base,mid,tip]=d.joints
      // PIP leads the closure. The last joint follows the middle one through the tendon.
      const [a,b,e]=d.lengths
      // Straight phalanges are tangents of the padded grip cylinder.
      // Consecutive tangents meet at the joint, so short digits stop first.
      const diameter=contact/scale+.014
      const stop=(x,y)=>Math.atan(x/diameter)+Math.atan(y/diameter)
      const pip=Math.min(c*(1.88-.22*c),contact?stop(a,b):Infinity)
      const dip=Math.min(pip*(.52+.13*c),contact?stop(b,e):Infinity)
      const mcp=Math.min(c*(1.06+.14*c),contact?stop(.045,a):Infinity)
      base.bone.quaternion.setFromAxisAngle(fan,d.spread*spread*(1-c))
        .multiply(spin.setFromAxisAngle(across,mcp)).multiply(base.q)
      mid.bone.quaternion.setFromAxisAngle(mid.hinge,pip).multiply(mid.q)
      tip.bone.quaternion.setFromAxisAngle(tip.hinge,dip).multiply(tip.q)
      if(pad)press(d,pad,handQ,centre,scale)
    }
  }
}

function makeArm(body,side,sign,leg){
  const {bones,rest,marks}=body,k=sign===1?'_r':'_l'
  const clav=bones['clavicle'+k],upper=bones['upperarm'+k],lower=bones['lowerarm'+k],hand=bones['hand'+k]
  if(!clav||!upper||!lower||!hand)return ()=>{}
  const collar=rest[clav.name],shoulder=rest[upper.name].p,elbow=rest[lower.name].p,wrist=rest[hand.name].p
  const broad=body.who==='leo'&&body.model?.userData.fit
  const middle=rest['middle_01'+k]?.p??vec().set(0,.10,0)
  const palm=marker(marks?.['palm'+k],middle.clone().multiplyScalar(.5))
  const radial=rest['index_01'+k]?.p.clone().sub(rest['pinky_01'+k]?.p??vec())??vec().set(1,0,0)
  const normal=marker(marks?.['palmNormal'+k],radial.cross(middle).multiplyScalar(sign)).normalize()
  const forward=middle.clone().addScaledVector(normal,-middle.dot(normal)).normalize()
  const handBind=frame(quat(),forward,normal).invert(),poseDigits=fingers(body,k,sign,forward,normal,palm)
  const hinge=vec().crossVectors(elbow,wrist.clone().applyQuaternion(rest[lower.name].q)).normalize()
  if(hinge.lengthSq()<.5)hinge.set(sign,0,0)
  const upperAxis=elbow.clone().normalize(),lowerAxis=wrist.clone().normalize()
  const upperBind=frame(quat(),upperAxis,hinge).invert()
  const lowerBind=frame(quat(),lowerAxis,hinge.applyQuaternion(rest[lower.name].q.clone().invert())).invert()
  const upperTwist=bones['upperarm_twist'+k],lowerTwist=bones['lowerarm_twist'+k]
  const base=vec(),clavDir=vec(),socket=vec(),target=vec(),axis=vec(),pole=vec(),joint=vec()
  const aDir=vec(),bDir=vec(),bend=vec(),handDir=vec(),palmN=vec(),goal=vec(),glide=vec()
  const parentQ=quat(),clavQ=quat(),upperQ=quat(),lowerQ=quat(),handQ=quat(),inv=quat()
  const right=vec(),back=vec(),unit=vec(),lastPole=vec(),lastHand=quat()
  let posed=false,wasRelaxed=false,release=1,poleRate=0
  const chain=[clav,upper,lower,hand],from=chain.map(()=>quat()),fromClav=vec()
  const hip=vec(),knee=vec(),candidate=vec(),best=vec(),trial=vec()
  let scale,a,b,hint,directed,supination,swing,resting,keys,picking,bellows,quiet,prevRoll=0,prevUpper=0

  function solve(end,length,dt){
    axis.subVectors(end,socket)
    const distance=axis.length()
    if(distance>1e-6)axis.divideScalar(distance)
    else axis.set(0,0,-1)
    const d=clamp(distance,Math.abs(a-length)+.0001*scale,a+length-.0001*scale)
    const along=(a*a-length*length+d*d)/(2*d)
    const out=axis.dot(right),front=clamp(-axis.dot(back)),lift=clamp(axis.y)
    // A palm-up reach tucks the elbow in against the ribs.
    // A hanging elbow points behind the hip. Keep the lateral clearance
    // for a reach, but release it as the arm passes the trouser seam.
    const free=resting*clamp((-axis.y-.52)/.34)
    pole.copy(right).multiplyScalar((.31+.45*front)*(1-.47*swing)*(1-.92*free)*(1-.87*keys)+.83*lift-supination*(.47+.41*front+.56*lift))
      .addScaledVector(back,.94-.55*lift-.39*front-.48*supination)
    pole.addScaledVector(right,(body.who==='nia'?-.37:-.092)*quiet)
    pole.y-=.32+.63*front+.35*clamp(-out)+.48*supination
    // Carry the picking forearm over the upper bout, clear of the soundboard.
    if(bellows)pole.lerp(tmp.copy(right).multiplyScalar(1.25).addScaledVector(back,-.32),bellows)
    if(picking){
      tmp.copy(right).multiplyScalar(.83).addScaledVector(back,-.84)
      tmp.y=-.49
      pole.lerp(tmp,picking)
    }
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
    const radius=Math.sqrt(Math.max(0,a*a-along*along))
    // Rotate about shoulder-to-wrist, conserving both link lengths. Search
    // the nearest clear elbow on its circle only in a folded, loaded pose.
    if(dt&&leg&&!keys&&radius>.012&&knee.y>Math.min(socket.y,end.y)-.32){
      const cut=.112*scale
      const gap=dir=>{
        candidate.copy(socket).addScaledVector(axis,along).addScaledVector(dir,radius)
        return segmentDistance2(candidate,end,hip,knee)
      }
      let distance=gap(pole)
      if(distance<cut*cut){
        best.copy(pole)
        for(let i=1;i<=9&&distance<cut*cut;i++)for(const sign of [-1,1]){
          trial.copy(pole).applyAxisAngle(axis,i*sign*.19)
          const d=gap(trial)
          if(d>distance){distance=d;best.copy(trial)}
        }
        pole.copy(best)
      }
    }
    if(dt&&lastPole.lengthSq()>.5&&!keys&&!picking){
      tmp.copy(lastPole).addScaledVector(axis,-lastPole.dot(axis))
      if(tmp.lengthSq()>.01){
        tmp.normalize()
        const angle=Math.atan2(bend.crossVectors(tmp,pole).dot(axis),tmp.dot(pole))
        // Brake as the bend plane reaches its goal. A change of pole or
        // obstacle sample can otherwise reverse the elbow in one tick.
        const speed=clamp(angle/(dt+(directed?0:.012)),-7.5,7.5)
        const brake=directed?640:118
        poleRate+=clamp(speed-poleRate,-brake*dt,brake*dt)
        pole.copy(tmp).applyAxisAngle(axis,poleRate*dt)
      }
    }
    joint.copy(socket).addScaledVector(axis,along).addScaledVector(pole,radius)
  }

  return (p,dt)=>{
    const point=sign>0?p.hand:p.left
    hint=p.elbows?.[side]
    directed=finite(p.goals?.[side+'Elbow'])
    const motor=p.motor?.[side],j=p.joints,held=sign>0?p.held:p.heldLeft||(p.brace===side&&p.held)
    // The fitted body relaxes each free arm after IK. On the first frame
    // of work inherit that actual pose instead of jumping back to the
    // last solver target. Finish the handoff before the first contact.
    const free=!held&&!hint&&!p.ground&&!p.ride&&!p.crouch&&!p.motor?.instrument&&
      !motor?.busy&&!p.goals?.[side]&&!p.gesture?.[side]&&!p.held&&!p.heldLeft&&!p.brace
    if(wasRelaxed&&!free&&dt){
      release=0
      fromClav.copy(clav.position)
      for(let i=0;i<chain.length;i++)from[i].copy(chain[i].quaternion)
    }
    wasRelaxed=free&&((p.motor?.pose?.stance||0)>.4||!!p.motor?.approach)&&!!(body.model?.userData?.fit?.studio||body.settle)
    // A freely swinging elbow tracks near the ribs, with room for the loaded arm.
    swing=held||motor?.busy||hint||p.gesture?.[side]||p.goals?.[side]?0:clamp(p.motor?.drive||0)
    bellows=p.motor?.instrument==='accordion'?motor?.keyed:0
    picking=sign>0&&(p.motor?.instrument==='guitar'||p.motor?.instrument==='bass')?motor?.keyed||0:0
    keys=motor?.keyNormal?.y===-1?motor.keyed||0:0
    resting=held||motor?.busy||hint||p.gesture?.[side]||p.goals?.[side]?0:1
    supination=clamp(motor?.normal?.y||0)
    const yaw=(p.yaw||0)+(p.motor?.approach?.yaw||0)+(j?.torsoYaw||0)*rad+(p.motor?.turn||0)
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
    // Support the shoulder at the clavicle. A reach owns the whole girdle.
    const support=broad&&!j?.[side+'Wrist']&&!j?.torsoYaw?hang*resting*(1-swing)*(p.motor?.pose?.stance||0):0
    // Settle the shoulder girdle over the ribs only in unoccupied stance.
    quiet=resting*hang*(1-swing)*(p.motor?.pose?.stance||0)*(j?.torsoYaw||j?.[side+'Wrist']?0:1)
    // The narrower bind needs its full collar span as the free wrist
    // passes the hip on the way into a crouch.
    const glideX=.005*support-(body.who==='nia'?.004:.019)*quiet
    base.addScaledVector(right,glideX*scale)
    clavDir.copy(unit).multiplyScalar(width).addScaledVector(back,-scale*.10*clamp(-axis.dot(back),-.08,.52))
    clavDir.addScaledVector(back,-scale*.009*hang*relax)
    // Share elevation with the shoulder girdle after the arm clears the
    // first 30 degrees. Keep its bind length and leave twist to the helpers.
    const elevation=Math.atan2(Math.hypot(axis.x,axis.z),-axis.y)
    const liftAngle=clamp((elevation-.524)/3,0,.55)
    const span=Math.hypot(clavDir.x,clavDir.z)
    clavDir.y+=span*Math.tan(liftAngle)-scale*((.005+.019*relax)*hang-.005*support)
    if(motor?.prepare)clavDir.addScaledVector(back,-motor.prepare*scale)
    clavDir.normalize()
    socket.copy(base).addScaledVector(clavDir,width)
    solve(target,b+palm.length()*scale)

    handDir.subVectors(target,joint).normalize()
    if(finite(motor?.normal)&&palmN.copy(motor.normal).lengthSq()>.0001)palmN.normalize()
    else{
      const twist=(j?.[side+'Wrist']||0)*rad
      palmN.copy(right).multiplyScalar(-Math.cos(twist)).setY(-Math.sin(twist))
    }
    // In a loose hang the thumbs lead slightly. A wrist command, a
    // support or any working grip owns the whole orientation immediately.
    const loose=resting*hang*(1-swing)*relax
    if(loose&&!j?.[side+'Wrist']&&!motor?.support&&!motor?.keyed&&!motor?.nib){
      palmN.addScaledVector(back,.44*loose).normalize()
      handDir.addScaledVector(back,.19*loose).normalize()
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
    if(motor?.nib){
      const nib=motor.nib
      palmN.lerp(tmp.copy(nib.normal),nib.weight).normalize()
      tmp.copy(nib.forward).addScaledVector(palmN,-tmp.dot(palmN))
      handDir.lerp(tmp.normalize(),nib.weight).normalize()
    }
    if(motor?.salute){
      tmp.copy(right).multiplyScalar(-.84).setY(.54)
      tmp.addScaledVector(palmN,-tmp.dot(palmN))
      handDir.lerp(tmp.normalize(),motor.salute).normalize()
    }
    if(motor?.pressing){
      // Splay across the face instead of turning the fingertips through it.
      tmp.copy(right).multiplyScalar(-.64).setY(.77)
      tmp.addScaledVector(palmN,-tmp.dot(palmN))
      handDir.lerp(tmp.normalize(),motor.pressing*.8).normalize()
    }
    if(motor?.follow)handDir.applyAxisAngle(palmN,clamp(motor.follow,-.11,.11))
    if(motor?.keyed&&finite(motor.axis)){
      tmp.copy(motor.axis).addScaledVector(palmN,-palmN.dot(motor.axis))
      if(tmp.lengthSq()>.01)handDir.lerp(tmp.normalize(),clamp(motor.keyed)).normalize()
    }
    const pads=/^phone\d+$/.test(held)?phoneGrip(p,sign,handDir,palmN,target):null
    frame(handQ,handDir,palmN).multiply(handBind)
    // A nearly end-on palm is ambiguous. Rotate around the contact mark
    // before solving the wrist, without displacing keys or the tool tip.
    if(posed&&dt&&!motor?.keyed&&!motor?.nib&&!motor?.musicAim){
      lastHand.rotateTowards(handQ,dt*9)
      handQ.copy(lastHand)
      handDir.copy(forward).applyQuaternion(handQ)
      palmN.copy(normal).applyQuaternion(handQ)
    }else lastHand.copy(handQ)
    posed=true
    goal.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(target)

    let glideY=0
    if(quiet){
      // Preserve a small bend without ever shortening an arm segment.
      const length=Math.sqrt(a*a+b*b+2*a*b*Math.cos(.28-.097*relax))
      const down=Math.sqrt(Math.max(0,length*length-(goal.x-socket.x)**2-(goal.z-socket.z)**2))
      glideY=clamp(quiet*(goal.y+down-socket.y),-.025*scale,.025*scale)
      base.y+=glideY;socket.y+=glideY
    }
    // Rotate the clavicle toward the wrist, then translate its base for any remaining
    // difference between the engine's anthropometry and this rig. Never scale a link.
    axis.subVectors(goal,socket)
    // A vertical stroke needs room to steer the point with the elbow.
    // Reserve 62 degrees of flexion and share the reach with the clavicle.
    const board=motor?.nib?.board?motor.nib.weight:0
    const full=a+b-.002*scale
    const reach=board?full+board*(Math.sqrt(a*a+b*b+2*a*b*Math.cos(62*rad))-full):full
    const extension=axis.length()-reach
    const ramp=(.004+.026*swing)*scale
    const excess=extension>ramp?extension:Math.max(0,extension+ramp)**2/(4*ramp)
    clavDir.multiplyScalar(width).addScaledVector(axis.normalize(),excess).normalize()
    socket.copy(base).addScaledVector(clavDir,width)
    glide.subVectors(goal,socket)
    // Near extension, a millimetre of wrist travel can snap the elbow straight.
    // Engage the shoulder gradually over the last few centimetres of reach.
    const crouch=p.motor?.approach?.crouch??p.crouch??0
    const extra=glide.length()-reach,range=(.004+.024*swing+.074*clamp(crouch/.085))*scale
    const shift=extra>range?Math.min(extra,.115*scale):Math.max(0,extra+range)**2/(4*range)
    glide.normalize().multiplyScalar(shift);socket.add(glide)
    glide.y+=glideY
    clav.position.copy(glide).addScaledVector(right,glideX*scale)
      .applyQuaternion(inv.copy(parentQ).invert()).divideScalar(scale).add(collar.p)
    clavQ.premultiply(spin.setFromUnitVectors(unit,clavDir))
    clav.quaternion.copy(inv).multiply(clavQ)
    if(leg){
      hip.copy(leg.socket).applyMatrix4(body.root.matrixWorld)
      knee.copy(leg.bend).applyMatrix4(body.root.matrixWorld)
    }
    solve(goal,b,dt);lastPole.copy(pole)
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
    // Spread pronation along the shaft. Limit the remainder left at the
    // wrist so the cuff cannot pinch into a ring during a power grip.
    const helper=lowerTwist?.parent===lower
    const share=helper?.49:.69
    lowerQ.multiply(spin.setFromAxisAngle(lowerAxis,clamp(share*roll,-1.39,1.39)))
    lower.quaternion.copy(upperQ).invert().multiply(lowerQ)
    hand.quaternion.copy(lowerQ).invert().multiply(handQ)
    if(helper)lowerTwist.quaternion.setFromAxisAngle(lowerAxis,clamp((.86-share)*roll,-1.12,1.12)).multiply(rest[lowerTwist.name].q)
    if(upperTwist?.parent===upper){
      inv.copy(rest[upper.name].q).invert().multiply(upper.quaternion)
      const u=Math.atan2(inv.x*upperAxis.x+inv.y*upperAxis.y+inv.z*upperAxis.z,inv.w)
      prevUpper=unwrap(2*u,prevUpper)
      upperTwist.quaternion.setFromAxisAngle(upperAxis,-.40*releaseTwist(prevUpper)).multiply(rest[upperTwist.name].q)
    }
    if(release<1){
      // Lift the forearm with the guitar, finishing by the first pluck
      // even when the score gives a shorter approach.
      const guitar=p.motor?.instrument==='guitar'&&motor?.keyed!=null
      const duration=guitar?.23:p.motor?.approach?.12:.142
      release=dt?Math.min(1,release+dt/duration):1
      if(guitar)release=Math.max(release,motor.keyed)
      const weight=p.motor?.approach?(1-release)**2:1-release*release*(3-2*release)
      clav.position.lerp(fromClav,weight)
      for(let i=0;i<chain.length;i++)chain[i].quaternion.slerp(from[i],weight)
    }
    poseDigits(pads?{...motor,pads,phone:true}:motor,j,held,handQ,target,scale)
  }
}

const halfTurn=Math.PI-.35
function unwrap(angle,previous){
  const d=angle-previous
  const next=Math.abs(d)<Math.PI?angle:previous+Math.atan2(Math.sin(d),Math.cos(d))
  return Math.abs(next)>2*halfTurn?next-Math.sign(next)*2*Math.PI:next
}
// Repeated turns cannot wind up the skin indefinitely. Ease a full revolution
// back to the principal angle as the hand comes round to neutral.
function releaseTwist(angle){
  const t=clamp(Math.abs(angle)/halfTurn-1)
  return angle-Math.sign(angle)*2*Math.PI*t
}

export function createArms(body,legs){
  const right=makeArm(body,'right',1,legs?.[1]),left=makeArm(body,'left',-1,legs?.[0])
  return {update(p,info){right(p,info?.dt);left(p,info?.dt)}}
}
