import {shiftPalm} from './motion/targets.js'
// The worker owns both palm centres. Solve the wrists behind those points, in world metres.
import {phoneGrip} from './phonegrip.js'
import {Vector3,Quaternion,Matrix4} from './vendor/three.module.min.js'
import {segmentDistance2,jointCurl} from './limits.js'
import {gripFor} from './motion/grip.js'
import {adultJoints,linkDistance,shoulderExtension} from './joints.js'
import {keyTop} from './deskkeys.js'

const vec=()=>new Vector3(),quat=()=>new Quaternion(),rad=Math.PI/180
const turns=[-1,1]
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi))
const finite=v=>Number.isFinite(v?.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
const fingerLimits=[adultJoints.fingerMcp,adultJoints.fingerPip,adultJoints.fingerDip]
const thumbLimits=[adultJoints.thumbCmc,adultJoints.thumbMcp,adultJoints.thumbIp]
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
  const local=vec(),aim=vec(),bow=vec(),dir=vec(),basis=vec(),axis=vec(),cross=vec(),q=quat(),parent=quat(),turn=quat()
  const offset=vec(),tip=vec()
  const neutralPose=[quat(),quat(),quat()],bestPose=[quat(),quat(),quat()],askedPose=[quat(),quat(),quat()],originalPose=[quat(),quat(),quat()]
  const feedback={offset,turn:0}
  let minTurn,maxTurn
  const range=(angle,limits)=>clamp(angle,limits[0]*rad,limits[1]*rad)
  function hingeAngle(axis,source,target){
    return Math.atan2(cross.crossVectors(source,target).dot(axis),source.dot(target)-source.dot(axis)*target.dot(axis))
  }
  function pressTripod(d,goal,handQ,centre,scale){
    // All three hinges flex in the plane set by spreading the knuckle.
    // Solve that plane, then keep the fingertip on the shaft while sharing
    // the grip's bend between its middle and distal joints.
    const [base,mid,tip]=d.joints,[a,c,e]=d.lengths
    local.copy(goal).sub(centre).applyQuaternion(q.copy(handQ).invert()).divideScalar(scale)
      .add(palm).sub(base.bone.position)
    const x=local.dot(f),y=local.dot(n),z=sign*local.dot(across)
    let asked=Math.atan2(z,x),u=Math.hypot(x,z)
    if(Math.abs(asked)>Math.PI/2){
      asked-=Math.sign(asked)*Math.PI
      u=-u
    }
    const [mcp,pip,dip]=d.limits
    minTurn=Math.max(minTurn,asked-mcp.z[1]*rad)
    maxTurn=Math.min(maxTurn,asked-mcp.z[0]*rad)
    const spread=range(asked,mcp.z),distance=Math.hypot(u,y),direction=Math.atan2(y,u)
    if(distance<1e-7)return
    let knuckle=0,middle=0,distal=0,best=Infinity
    for(let i=0;i<=18;i++){
      const curl=dip.x[1]*rad*(1-i/18)
      const b=Math.sqrt(c*c+e*e+2*c*e*Math.cos(curl))
      const elbow=Math.acos(clamp((distance*distance-a*a-b*b)/(2*a*b),-1,1))
      const h=range(direction-Math.atan2(b*Math.sin(elbow),a+b*Math.cos(elbow)),mcp.x)
      const g=range(elbow-Math.atan2(e*Math.sin(curl),c+e*Math.cos(curl)),pip.x)
      const miss=(a*Math.cos(h)+c*Math.cos(h+g)+e*Math.cos(h+g+curl)-u)**2+
        (a*Math.sin(h)+c*Math.sin(h+g)+e*Math.sin(h+g+curl)-y)**2
      const score=miss+1e-6*(curl-.58*g)**2
      if(score<best){knuckle=h;middle=g;distal=curl;best=score}
    }
    const weight=clamp(goal.weight??1)
    turn.setFromAxisAngle(fan,spread).multiply(q.setFromAxisAngle(across,knuckle)).multiply(base.q)
    base.bone.quaternion.slerp(turn,weight)
    mid.bone.quaternion.slerp(turn.setFromAxisAngle(mid.hinge,middle).multiply(mid.q),weight)
    tip.bone.quaternion.slerp(turn.setFromAxisAngle(tip.hinge,distal).multiply(tip.q),weight)
  }
  // Pad centre on the distal phalanx. A rig can give a measured point,
  // otherwise use the final link as a scale for the remaining fingertip.
  function press(d,goal,handQ,centre,scale,radial=false,tripod=false,keyboard=false){
    const [base]=d.joints
    const {lengths,axes}=d
    local.copy(goal).sub(centre).applyQuaternion(q.copy(handQ).invert()).divideScalar(scale)
    local.add(palm).sub(base.bone.position)
    const [a,c,e]=lengths,l=Math.max(local.length(),(goal.reachFloor||0)*(a+c+e))
    if(l<.012||!keyboard&&l>a+c+e+.027)return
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
      v.normalize()
      const spec=d.limits[i]
      if(i===0&&d.index!==0){
        const flex=range(Math.asin(clamp(v.dot(n),-1,1)),spec.x)
        const asked=Math.atan2(sign*v.dot(across),v.dot(f)),spread=range(asked,spec.z)
        if(tripod){
          minTurn=Math.max(minTurn,asked-spec.z[1]*rad)
          maxTurn=Math.min(maxTurn,asked-spec.z[0]*rad)
        }
        turn.setFromAxisAngle(fan,spread).multiply(q.setFromAxisAngle(across,flex)).multiply(joint.q)
      }else if(d.index===0){
        // The saddle turns the thumb's flexion plane toward the contact.
        q.multiplyQuaternions(parent,joint.q)
        basis.copy(axes[i]).applyQuaternion(q)
        axis.crossVectors(basis,v)
        const max=Math.max(spec.x[1],spec.y[1],spec.z[1])*rad
        const angle=Math.min(max,Math.atan2(axis.length(),basis.dot(v)))
        turn.setFromAxisAngle(axis.normalize(),angle).multiply(q).premultiply(q.copy(parent).conjugate())
      }else{
        basis.copy(axes[i]).applyQuaternion(q.multiplyQuaternions(parent,joint.q))
        axis.copy(joint.hinge).applyQuaternion(parent)
        const flex=range(hingeAngle(axis,basis,v),spec.x)
        turn.setFromAxisAngle(joint.hinge,flex).multiply(joint.q)
      }
      joint.bone.quaternion.slerp(turn,clamp(goal.pressWeight??goal.weight??1))
      parent.multiply(joint.bone.quaternion)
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
        return {bone:bones[id],q,hinge,desired:q.clone()}
      })
    }
    const thumb=dirs=>chain(dirs.map(([a,b,c])=>f.clone().multiplyScalar(a).addScaledVector(n,b).addScaledVector(across,c*sign).normalize()))
    const joints=name==='Thumb'?thumb([[.79,.50,.34],[.96,.25,.10],[.99,.12,-.08]]):chain([f,f,f])
    if(name==='Thumb'){
      const open=thumb([[.26,.46,.85],[.54,.31,.78],[.72,.29,.61]])
      const opposed=thumb([[.28,.96,.09],[.73,.41,-.55],[.28,-.09,-.96]])
      joints.forEach((joint,i)=>{
        joint.open=open[i].q
        joint.closed=opposed[i].q
        if(!i)return
        q.copy(joint.closed).multiply(turn.copy(joint.q).conjugate())
        if(q.w<0)q.set(-q.x,-q.y,-q.z,-q.w)
        joint.hinge.set(q.x,q.y,q.z).normalize()
        joint.flex=range(2*Math.atan2(Math.hypot(q.x,q.y,q.z),q.w),thumbLimits[i].x)
      })
    }
    const pad=marker(body.marks?.[name.toLowerCase()+'Tip'+key],vec().set(0,rest[ids[2]].p.length()*.73,0))
    const axes=[rest[ids[1]].p.clone(),rest[ids[2]].p.clone(),pad],lengths=axes.map(v=>v.length())
    for(const axis of axes)axis.normalize()
    digits.push({joints,axes,lengths,name,field:name.toLowerCase(),index:['Thumb','Index','Middle','Ring','Pinky'].indexOf(name),
      limits:name==='Thumb'?thumbLimits:fingerLimits,
      spread,relaxed,lastCurl:-1,lastSpread:-1})
  }
  function gripStop(a,b,diameter){return Math.atan(a/diameter)+Math.atan(b/diameter)}
  function tipWorld(d,handQ,centre,scale){
    tip.copy(d.axes[2]).multiplyScalar(d.lengths[2])
    for(let i=2;i>=0;i--){
      const bone=d.joints[i].bone
      tip.applyQuaternion(bone.quaternion).add(bone.position)
    }
    return tip.sub(palm).applyQuaternion(handQ).multiplyScalar(scale).add(centre)
  }
  function fitHover(d,pad,handQ,centre,scale,predict){
    // Measure clearance after the same rate limit the rendered pose will use.
    // An unloaded finger may curl toward a nearer target while the palm travels.
    const low=keyTop+.005,high=keyTop+.014
    const error=()=>{
      for(const joint of d.joints)predict(joint.bone)
      const y=tipWorld(d,handQ,centre,scale).y
      return Math.max(low-y,y-high,Math.abs(tip.x-pad.x)-.026,0)
    }
    for(let i=0;i<3;i++)originalPose[i].copy(bestPose[i].copy(d.joints[i].bone.quaternion))
    let best=error()
    function consider(){
      for(let i=0;i<3;i++)askedPose[i].copy(d.joints[i].bone.quaternion)
      const miss=error()
      if(miss>=best)return
      best=miss
      for(let i=0;i<3;i++)bestPose[i].copy(askedPose[i])
    }
    if(best>.0002){
      for(const amount of [.008,-.008,.016,-.016,.024,-.024]){
        for(let i=0;i<3;i++)d.joints[i].bone.quaternion.copy(neutralPose[i])
        press(d,{...pad,y:pad.y+amount},handQ,centre,scale,d.index===0,false,true)
        consider()
        if(best<=.0002)break
      }
    }
    if(best>.0002)for(const i of [0,1])for(const bend of [-.20,.20,-.40,.40]){
      for(let k=0;k<3;k++)d.joints[k].bone.quaternion.copy(originalPose[k])
      d.joints[i].bone.quaternion.premultiply(turn.setFromAxisAngle(i?d.joints[i].hinge:across,bend))
      consider()
      if(best<=.0002)break
    }
    if(best>.0002){
      for(const joint of d.joints)predict(joint.bone,true)
      consider()
    }
    for(let i=0;i<3;i++)d.joints[i].bone.quaternion.copy(bestPose[i])
  }
  const side=sign>0?'right':'left'
  return (motor,j,held,handQ,centre,scale,preview=false,predictDigit,hoverFit=false)=>{
    const grip=held&&!motor?.curl?gripFor(held):null
    const spread=clamp(motor?.spread??grip?.spread??.22)
    let contacts=0
    const preparing=predictDigit&&!hoverFit&&motor?.seatedKeys&&Object.values(motor.hover||{}).some(pad=>pad.pressWeight!=null)
    let low=Infinity,high=-Infinity
    minTurn=-Infinity
    maxTurn=Infinity
    offset.set(0,0,0)
    for(const d of digits){
      const command=jointCurl(j,side,d.name)
      if(preview&&command==null)continue
      const override=motor?.fingers?.[d.field]??motor?.fingers?.[d.index]
      const pad=motor?.pads?.[d.field]??motor?.nib?.pads?.[d.field]??motor?.hover?.[d.field]
      const hover=hoverFit&&motor?.hover?.[d.field]===pad&&pad?.weight>=.98
      const c=clamp(override??motor?.curl?.[d.field]??grip?.curl[d.index]??command??d.relaxed)
      // These local rotations travel with the wrist. World-space contacts
      // must solve every frame and invalidate the first free pose after lift.
      const contact=pad?0:motor?.contact||0
      if(!pad&&d.lastCurl===c&&d.lastSpread===spread&&contact===d.contact){
        for(const joint of d.joints)joint.bone.quaternion.copy(joint.desired)
        continue
      }
      d.contact=contact
      d.lastCurl=pad?-1:c
      d.lastSpread=spread
      if(d.name==='Thumb'){
        const [base,mid,tip]=d.joints
        base.bone.quaternion.copy(base.q).slerp(base.open,spread).slerp(base.closed,c)
        mid.bone.quaternion.setFromAxisAngle(mid.hinge,mid.flex*c).multiply(mid.q)
        tip.bone.quaternion.setFromAxisAngle(tip.hinge,tip.flex*c).multiply(tip.q)
        if(hover)for(let i=0;i<3;i++)neutralPose[i].copy(d.joints[i].bone.quaternion)
        if(pad)press(d,pad,handQ,centre,scale,motor.keyNormal?.y===-1||!!motor.phone||motor.nib?.board,false,motor.seatedKeys)
      }else{
        const [base,mid,tip]=d.joints
        // Straight phalanges are tangents of the padded grip cylinder.
        // Consecutive tangents meet at the joint, so short digits stop first.
        const [a,b,e]=d.lengths
        const diameter=contact/scale+.014
        const pip=range(Math.min(c*(1.88-.22*c),contact?gripStop(a,b,diameter):Infinity),fingerLimits[1].x)
        const dip=range(Math.min(pip*(.52+.13*c),contact?gripStop(b,e,diameter):Infinity),fingerLimits[2].x)
        const mcp=range(Math.min(c*(1.06+.14*c),contact?gripStop(.045,a,diameter):Infinity),fingerLimits[0].x)
        base.bone.quaternion.setFromAxisAngle(fan,range(d.spread*spread*(1-c),fingerLimits[0].z))
          .multiply(spin.setFromAxisAngle(across,mcp)).multiply(base.q)
        mid.bone.quaternion.setFromAxisAngle(mid.hinge,pip).multiply(mid.q)
        tip.bone.quaternion.setFromAxisAngle(tip.hinge,dip).multiply(tip.q)
        if(hover)for(let i=0;i<3;i++)neutralPose[i].copy(d.joints[i].bone.quaternion)
        if(pad){
          if(motor.nib?.upright)pressTripod(d,pad,handQ,centre,scale)
          else press(d,pad,handQ,centre,scale,false,!!motor.nib&&pad.weight>.18,motor.seatedKeys)
        }
      }
      if(hover)fitHover(d,pad,handQ,centre,scale,predictDigit)
      if(!pad)for(const joint of d.joints)joint.desired.copy(joint.bone.quaternion)
      const surfacePad=motor?.keyNormal&&(motor.pads?.[d.field]||motor.seatedKeys&&motor.hover?.[d.field]?.pressWeight!=null)||
        motor?.nib&&!motor.nib.board&&motor.nib.pads?.[d.field]
      if(preparing&&pad&&!surfacePad&&pad.weight>=.98){
        for(const joint of d.joints)predictDigit(joint.bone)
        const y=tipWorld(d,handQ,centre,scale).y
        low=Math.min(low,y);high=Math.max(high,y)
      }
      if(!surfacePad||pad.weight<.98)continue
      // The palm can settle along a keyboard or desk as the finger pads
      // meet their contacts. There is no need to lengthen a phalanx.
      if(predictDigit&&!hoverFit)for(const joint of d.joints)predictDigit(joint.bone)
      tipWorld(d,handQ,centre,scale)
      local.subVectors(pad,tip)
      const weight=motor?.musicAim?(.0006+local.length()):1
      offset.addScaledVector(local,weight)
      contacts+=weight
    }
    if(contacts)offset.divideScalar(contacts)
    if(preparing&&low<keyTop+.003&&high<keyTop+.016)
      offset.y=Math.max(offset.y,Math.min(keyTop+.003-low,keyTop+.016-high,.006))
    feedback.turn=minTurn<=maxTurn?clamp(0,minTurn,maxTurn):(minTurn+maxTurn)*.5
    return feedback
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
  const upperLength=elbow.length(),lowerLength=wrist.length(),palmLength=palm.length(),collarLength=collar.p.length()
  const clavWidth=shoulder.length(),minBend=linkDistance(upperLength,lowerLength,adultJoints.elbow.x[1])
  const minPalmBend=linkDistance(upperLength,lowerLength+palmLength,adultJoints.elbow.x[1])
  const boardBend=linkDistance(upperLength,lowerLength,79),flatBend=linkDistance(upperLength,lowerLength,62)
  const upperBind=frame(quat(),upperAxis,hinge).invert()
  const lowerBind=frame(quat(),lowerAxis,hinge.applyQuaternion(rest[lower.name].q.clone().invert())).invert()
  const upperTwist=bones['upperarm_twist'+k],lowerTwist=bones['lowerarm_twist'+k]
  const base=vec(),clavDir=vec(),socket=vec(),target=vec(),axis=vec(),pole=vec(),joint=vec()
  const aDir=vec(),bDir=vec(),bend=vec(),handDir=vec(),palmN=vec(),goal=vec(),glide=vec(),end=vec()
  const parentQ=quat(),clavQ=quat(),upperQ=quat(),lowerQ=quat(),handQ=quat(),inv=quat()
  const right=vec(),back=vec(),unit=vec(),lastPole=vec(),lastAxis=vec(),lastHand=quat()
  const bindParent=clav.parent.getWorldQuaternion(quat()).invert().multiply(body.root.getWorldQuaternion(quat()))
  const bindRear=vec().set(0,0,1).applyQuaternion(bindParent),bindOut=vec().set(sign,0,0).applyQuaternion(bindParent)
  const rear=vec(),outward=vec(),armDirection=vec(),transport=quat()
  const girdleUp=vec(),girdleBack=vec(),wantedDir=vec(),wantedNormal=vec(),neutral=vec(),ulnar=vec()
  const chestLow=vec(),chestLine=vec(),closest=vec(),clearance=vec(),actualPalm=vec()
  const candidateForearm=vec(),candidateNormal=vec(),candidateUlnar=vec()
  const contactPalm=vec(),planned=vec(),contactQ=quat(),contactScale=vec()
  const entry=[clav,upper,lower,hand].map(bone=>({bone,from:quat()}))
  let entering=false,entryTime=0
  let strings,floorSupport,boardGrip,posed=false,poleRate=0
  const hip=vec(),knee=vec(),candidate=vec(),best=vec(),trial=vec()
  let scale,a,b,hint,directed,supination,swing,resting,keys,picking,bellows,quiet,precise,budget,prevRoll=0,prevUpper=0,continuous,roll
  let contactShape,contactHeld,settled

  function clearTorso(point,padding=0){
    closest.subVectors(point,chestLow)
    const along=clamp(chestLine.dot(closest)/(chestLine.lengthSq()||1))
    closest.copy(chestLow).addScaledVector(chestLine,along)
    clearance.subVectors(point,closest)
    const radius=.135*scale+padding
    if(clearance.lengthSq()>=radius*radius)return false
    if(clearance.lengthSq()<1e-8)clearance.copy(outward)
    point.copy(closest).add(clearance.setLength(radius))
    return true
  }

  function orientWrist(){
    bDir.subVectors(end,joint).normalize()
    bend.crossVectors(pole,axis).normalize()
    // Transport the requested palm to the forearm to separate roll from wrist motion.
    const aimed=tmp.copy(wantedNormal).applyQuaternion(transport.setFromUnitVectors(wantedDir,bDir))
    neutral.copy(bend).multiplyScalar(-sign)
    const angle=Math.atan2(armDirection.crossVectors(neutral,aimed).dot(bDir),neutral.dot(aimed))
    continuous=boardGrip?angle:unwrap(angle,prevRoll)
    roll=clamp(releaseTwist(continuous),adultJoints.forearm.y[0]*rad,adultJoints.forearm.y[1]*rad)
    neutral.applyAxisAngle(bDir,roll)
    ulnar.crossVectors(neutral,bDir).multiplyScalar(sign)
    const wrist=adultJoints.wrist
    const flex=clamp(Math.atan2(wantedDir.dot(neutral),wantedDir.dot(bDir)),wrist.x[0]*rad,wrist.x[1]*rad)
    const bendSide=clamp(Math.asin(clamp(wantedDir.dot(ulnar),-1,1)),wrist.y[0]*rad,wrist.y[1]*rad)
    handDir.copy(bDir).multiplyScalar(Math.cos(flex)*Math.cos(bendSide))
      .addScaledVector(neutral,Math.sin(flex)*Math.cos(bendSide)).addScaledVector(ulnar,Math.sin(bendSide))
    palmN.copy(neutral).applyQuaternion(transport.setFromUnitVectors(bDir,handDir))
    frame(handQ,handDir,palmN).multiply(handBind)
  }

  function bendArm(){
    aDir.subVectors(joint,socket).normalize()
    frame(upperQ,aDir,bend).multiply(upperBind)
    frame(lowerQ,bDir,bend).multiply(lowerBind)
    upper.quaternion.copy(clavQ).invert().multiply(upperQ)
    // Pronation belongs to the forearm. The twist helper distributes it in the skin.
    lowerQ.premultiply(spin.setFromAxisAngle(bDir,roll))
    lower.quaternion.copy(upperQ).invert().multiply(lowerQ)
    hand.quaternion.copy(lowerQ).invert().multiply(handQ)
    if(lowerTwist?.parent===lower)
      lowerTwist.quaternion.setFromAxisAngle(lowerAxis,-.14*roll).multiply(rest[lowerTwist.name].q)
  }

  function centerPalm(target){
    for(let i=0;i<4;i++){
      tmp.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(target)
      if(goal.distanceToSquared(tmp)<.00015**2)break
      goal.copy(tmp)
      solve(goal,b,0,true)
      lastPole.copy(pole)
      lastAxis.copy(axis)
      orientWrist()
    }
  }

  function orientationError(pole,along,radius,d,length){
    candidateForearm.copy(axis).multiplyScalar(d-along).addScaledVector(pole,-radius).divideScalar(length)
    candidateNormal.crossVectors(pole,axis).multiplyScalar(-sign)
    candidateUlnar.copy(wantedNormal).applyQuaternion(transport.setFromUnitVectors(wantedDir,candidateForearm))
    const angle=Math.atan2(tmp.crossVectors(candidateNormal,candidateUlnar).dot(candidateForearm),candidateNormal.dot(candidateUlnar))
    const roll=clamp(angle,adultJoints.forearm.y[0]*rad,adultJoints.forearm.y[1]*rad)
    candidateNormal.applyAxisAngle(candidateForearm,roll)
    candidateUlnar.crossVectors(candidateNormal,candidateForearm).multiplyScalar(sign)
    const flex=Math.atan2(wantedDir.dot(candidateNormal),wantedDir.dot(candidateForearm))
    const side=Math.asin(clamp(wantedDir.dot(candidateUlnar),-1,1))
    return (angle-roll)**2+
      (flex-clamp(flex,adultJoints.wrist.x[0]*rad,adultJoints.wrist.x[1]*rad))**2+
      (side-clamp(side,adultJoints.wrist.y[0]*rad,adultJoints.wrist.y[1]*rad))**2+
      (boardGrip?2*Math.max(0,.67-candidateForearm.dot(wantedDir))**2:0)
  }

  function legGap(dir,along,radius){
    candidate.copy(socket).addScaledVector(axis,along).addScaledVector(dir,radius)
    return segmentDistance2(candidate,end,hip,knee)
  }
  function behindShoulder(dir,along,radius){
    armDirection.copy(axis).multiplyScalar(along).addScaledVector(dir,radius).multiplyScalar(1/a)
    const spread=Math.asin(clamp(armDirection.dot(outward),0,1))/rad
    return armDirection.dot(rear)-Math.sin(shoulderExtension(spread)*rad)
  }

  function solve(desired,length,dt,carry=false,retune=false){
    axis.subVectors(desired,socket)
    const distance=axis.length()
    if(distance>1e-6)axis.divideScalar(distance)
    else if(lastAxis.lengthSq()>.5)axis.copy(lastAxis)
    else axis.set(0,-1,0)
    const d=clamp(distance,(length===b?minBend:minPalmBend)*scale,a+length-.0001*scale)
    end.copy(socket).addScaledVector(axis,d)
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
      let distance=legGap(pole,along,radius)
      if(distance<cut*cut){
        best.copy(pole)
        for(let i=1;i<=9&&distance<cut*cut;i++)for(const sign of turns){
          trial.copy(pole).applyAxisAngle(axis,i*sign*.19)
          const d=legGap(trial,along,radius)
          if(d>distance){distance=d;best.copy(trial)}
        }
        pole.copy(best)
      }
    }
    if((dt||carry)&&lastPole.lengthSq()>.5){
      tmp.copy(lastPole).applyQuaternion(transport.setFromUnitVectors(lastAxis,axis))
      tmp.addScaledVector(axis,-tmp.dot(axis))
      if(tmp.lengthSq()>.01){
        tmp.normalize()
        if(carry||boardGrip||precise&&(strings||floorSupport))pole.copy(tmp)
        else{
          const angle=Math.atan2(bend.crossVectors(tmp,pole).dot(axis),tmp.dot(pole))
          // Brake before the elbow reaches a new bend plane.
          const max=directed?9.5:7.5
          const speed=clamp(angle/(dt+(directed?0:.012)),-max,max)
          const brake=directed?640:118
          poleRate+=clamp(speed-poleRate,-brake*dt,brake*dt)
          pole.copy(tmp).applyAxisAngle(axis,poleRate*dt)
        }
      }
    }
    if(dt!=null&&length===b){
      // Try rotating the elbow within its circle before giving up palm reach.
      if(boardGrip&&dt&&radius>.018*scale){
        // The wrist, shaft and fingertip pads share one grip. Start at the
        // previous elbow plane and use the closest plane that can hold it.
        const baseError=orientationError(pole,along,radius,d,length)
        let error=baseError,arc=0
        if(baseError>1e-9){
          const angle=Math.PI/24
          for(let i=1;i<24;i++)for(const side of turns){
            const x=side*i*angle
            trial.copy(pole).applyAxisAngle(axis,x)
            if(behindShoulder(trial,along,radius)>0)continue
            const next=orientationError(trial,along,radius,d,length)+.000015*x*x
            if(next<error){error=next;arc=x}
          }
          for(let k=1;k<=4;k++){
            const mid=arc
            for(const side of turns){
              const x=mid+side*angle/(1<<k)
              trial.copy(pole).applyAxisAngle(axis,x)
              if(behindShoulder(trial,along,radius)>0)continue
              const next=orientationError(trial,along,radius,d,length)+.000015*x*x
              if(next<error){error=next;arc=x}
            }
          }
        }
        const move=clamp(arc,-budget,budget)
        pole.applyAxisAngle(axis,move)
        budget-=Math.abs(move)
      }
      else if(precise&&(!carry||retune)&&radius>.018*scale){
        // An available elbow plane can preserve a key or tool grip with
        // the same link lengths and a straighter wrist.
        let error=orientationError(pole,along,radius,d,length)
        if(error>.0004){
          best.copy(pole)
          for(let i=1;i<=12&&error>.0004;i++)for(const side of turns){
            trial.copy(pole).applyAxisAngle(axis,side*i*Math.PI/18)
            if(behindShoulder(trial,along,radius)>0)continue
            const next=orientationError(trial,along,radius,d,length)
            if(next<error){error=next;best.copy(trial)}
          }
          const arc=Math.atan2(tmp.crossVectors(pole,best).dot(axis),pole.dot(best))
          const move=clamp(arc,-budget,budget)
          pole.applyAxisAngle(axis,move)
          budget-=Math.abs(move)
        }
      }
      let worst=behindShoulder(pole,along,radius)
      if(worst>0){
        best.copy(pole)
        for(let i=1;i<=12&&worst>0;i++)for(const side of turns){
          trial.copy(pole).applyAxisAngle(axis,side*i*Math.PI/12)
          const next=behindShoulder(trial,along,radius)
          if(next<worst){worst=next;best.copy(trial)}
        }
        if(worst<=0){
          // Approach the actual shoulder boundary along the elbow circle.
          let hi=Math.atan2(tmp.crossVectors(pole,best).dot(axis),pole.dot(best))
          let lo=hi-Math.sign(hi)*Math.PI/12
          for(let i=0;i<7;i++){
            const mid=(lo+hi)*.5
            trial.copy(pole).applyAxisAngle(axis,mid)
            if(behindShoulder(trial,along,radius)>0)lo=mid
            else hi=mid
          }
          pole.applyAxisAngle(axis,hi)
        }else pole.copy(best)
        if(worst>0){
          armDirection.copy(axis).multiplyScalar(along).addScaledVector(pole,radius).multiplyScalar(1/a)
          const posterior=armDirection.dot(rear)
          armDirection.addScaledVector(rear,-posterior)
          if(armDirection.lengthSq()<1e-8)armDirection.set(0,-1,0).projectOnPlane(rear)
          armDirection.normalize()
          let lo=0,hi=posterior
          for(let i=0;i<12;i++){
            const mid=(lo+hi)*.5
            const spread=Math.asin(clamp(armDirection.dot(outward)*Math.sqrt(1-mid*mid),0,1))/rad
            if(mid>Math.sin(shoulderExtension(spread)*rad))hi=mid
            else lo=mid
          }
          const allowed=lo
          armDirection.setLength(Math.sqrt(1-allowed*allowed)).addScaledVector(rear,allowed)
          joint.copy(socket).addScaledVector(armDirection,a)
          // Keep a feasible hinge angle when even the best pole cannot reach.
          axis.subVectors(desired,joint).normalize()
          const cosine=clamp(axis.dot(armDirection),-1,1)
          const limit=Math.cos(adultJoints.elbow.x[1]*rad)
          if(cosine<limit){
            axis.addScaledVector(armDirection,-cosine)
            if(axis.lengthSq()<1e-8)axis.copy(outward).projectOnPlane(armDirection)
            axis.setLength(Math.sqrt(1-limit*limit)).addScaledVector(armDirection,limit)
          }
          end.copy(joint).addScaledVector(axis,length)
          axis.subVectors(end,socket).normalize()
          pole.copy(armDirection).projectOnPlane(axis).normalize()
          if(pole.lengthSq()<.5)pole.copy(rear).projectOnPlane(axis).normalize()
          return
        }
      }
    }
    joint.copy(socket).addScaledVector(axis,along).addScaledVector(pole,radius)
  }

  function update(p,dt,predictDigit){
    const point=sign>0?p.hand:p.left
    hint=p.elbows?.[side]
    directed=finite(p.goals?.[side+'Elbow'])
    const motor=p.motor?.[side],j=p.joints,held=sign>0?p.held:p.heldLeft||(p.brace===side&&p.held)
    const engage=!!(p.motor?.approach||motor?.support||motor?.keyed)
    if(engage&&!entering){
      for(const j of entry)j.from.copy(j.bone.quaternion)
      entryTime=posed&&dt?0:1
    }
    entering=engage
    floorSupport=!!motor?.support
    strings=p.motor?.instrument==='guitar'||p.motor?.instrument==='bass'
    boardGrip=motor?.nib?.upright?motor.nib.weight:0
    precise=!!(motor?.keyed||motor?.nib||motor?.support)
    budget=dt>0&&posed?dt*(boardGrip?7:strings?6:12):Infinity
    // A freely swinging elbow tracks near the ribs, with room for the loaded arm.
    swing=held||motor?.busy||hint||p.gesture?.[side]?.at||p.goals?.[side]?0:clamp(p.motor?.drive||0)
    bellows=p.motor?.instrument==='accordion'?motor?.keyed:0
    picking=sign>0&&strings?motor?.keyed||0:0
    keys=motor?.keyNormal?.y===-1?motor.keyed||0:0
    resting=held||motor?.busy||hint||p.gesture?.[side]?.at||p.goals?.[side]?0:1
    supination=clamp(motor?.normal?.y||0)
    const yaw=(p.yaw||0)+(p.motor?.approach?.yaw||0)+(j?.torsoYaw||0)*rad+(p.motor?.turn||0)
    right.set(Math.cos(yaw)*sign,0,Math.sin(yaw)*sign);back.set(-Math.sin(yaw),0,Math.cos(yaw))
    const parent=clav.parent.matrixWorld
    parent.decompose(tmp,parentQ,unit);scale=unit.y
    rear.copy(bindRear).applyQuaternion(parentQ)
    outward.copy(bindOut).applyQuaternion(parentQ)
    a=upperLength*scale;b=lowerLength*scale
    base.copy(collar.p).applyMatrix4(parent)
    clavQ.copy(parentQ).multiply(collar.q)
    unit.copy(shoulder).applyQuaternion(clavQ).normalize()
    const width=clavWidth*scale
    socket.copy(base).addScaledVector(unit,width)
    if(finite(point))target.copy(point)
    else{
      target.copy(socket).addScaledVector(right,.054*scale).addScaledVector(back,-.025*scale)
      target.y-=.572*scale
    }
    chestLow.setFromMatrixPosition(bones.spine_01?.matrixWorld??parent)
    chestLine.setFromMatrixPosition(parent).sub(chestLow)
    clearTorso(target,.005*scale)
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
    const glideX=.005*support-((body.who==='nia'?.004:.019)-.003*(1-relax))*quiet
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
    solve(target,b+palmLength*scale)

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
    if(finite(motor?.gripAxis))handDir.lerp(tmp.copy(motor.gripAxis).normalize(),motor.gripAxis.weight).normalize()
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
    handDir.projectOnPlane(palmN)
    if(handDir.lengthSq()<1e-6)handDir.copy(back).projectOnPlane(palmN)
    if(handDir.lengthSq()<1e-6)handDir.copy(right).projectOnPlane(palmN)
    handDir.normalize()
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
    wantedDir.copy(handDir)
    wantedNormal.copy(palmN)
    goal.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(target)

    if(quiet){
      // Preserve a small bend without ever shortening an arm segment.
      const length=Math.sqrt(a*a+b*b+2*a*b*Math.cos(.28-.097*relax))
      const down=Math.sqrt(Math.max(0,length*length-(goal.x-socket.x)**2-(goal.z-socket.z)**2))
      const settleY=clamp(quiet*(goal.y+down-socket.y),-.035*scale,.035*scale)
      clavDir.y+=settleY/width
      clavDir.normalize()
      socket.copy(base).addScaledVector(clavDir,width)
    }
    // Let the clavicle rotate toward the reach and glide along the rib cage.
    axis.subVectors(goal,socket)
    // A vertical stroke needs room to steer the point with the elbow.
    // Reserve 62 degrees of flexion and share the reach with the clavicle.
    const board=motor?.nib?.board?motor.nib.weight:0
    const full=a+b-.002*scale
    const reach=board?full+board*((motor.nib.upright?boardBend:flatBend)*scale-full):full
    const extension=axis.length()-reach
    const ramp=(.004+.026*swing)*scale
    const excess=Math.min(width,extension>ramp?extension:Math.max(0,extension+ramp)**2/(4*ramp))
    clavDir.multiplyScalar(width).addScaledVector(axis.normalize(),excess).normalize()
    girdleUp.crossVectors(rear,outward).multiplyScalar(sign)
    girdleBack.crossVectors(unit,girdleUp).normalize().multiplyScalar(sign)
    girdleUp.crossVectors(girdleBack,unit).multiplyScalar(sign)
    const collarRange=adultJoints.collarbone
    const lift=clamp(Math.asin(clamp(clavDir.dot(girdleUp),-1,1)),collarRange.x[0]*rad,collarRange.x[1]*rad)
    const turn=clamp(Math.atan2(clavDir.dot(girdleBack),clavDir.dot(unit)),collarRange.y[0]*rad,collarRange.y[1]*rad)
    clavDir.copy(unit).multiplyScalar(Math.cos(lift)*Math.cos(turn))
      .addScaledVector(girdleBack,Math.cos(lift)*Math.sin(turn)).addScaledVector(girdleUp,Math.sin(lift))
    socket.copy(base).addScaledVector(clavDir,width)
    glide.subVectors(goal,socket)
    // Near extension, a millimetre of wrist travel can snap the elbow straight.
    // Engage the shoulder gradually over the last few centimetres of reach.
    const crouch=p.motor?.approach?.crouch??p.crouch??0
    const extra=glide.length()-reach,range=(.004+.024*swing+.074*clamp(crouch/.085))*scale
    const shift=Math.min(.032*scale,extra>range?extra:Math.max(0,extra+range)**2/(4*range))
    glide.normalize().multiplyScalar(shift)
    // When the hands meet at the far side of an embrace, the shoulder
    // blades wrap forward along the rib cage to keep the elbows supple.
    const close=p.motor?.close||0
    if(close){
      tmp.subVectors(goal,socket).sub(glide)
      const distance=tmp.length(),span=linkDistance(a,b,84)
      if(distance>span)glide.addScaledVector(tmp.divideScalar(distance),Math.min(.049*scale,distance-span)*close)
      if(glide.lengthSq()>(.055*scale)**2)glide.setLength(.055*scale)
    }
    clav.position.copy(glide).addScaledVector(right,glideX*scale)
      .applyQuaternion(inv.copy(parentQ).invert()).divideScalar(scale).add(collar.p)
    clav.position.setLength(collarLength)
    socket.copy(clav.position).applyMatrix4(parent).addScaledVector(clavDir,width)
    clavQ.premultiply(spin.setFromUnitVectors(unit,clavDir))
    clav.quaternion.copy(inv).multiply(clavQ)
    if(leg){
      hip.copy(leg.socket).applyMatrix4(body.root.matrixWorld)
      knee.copy(leg.bend).applyMatrix4(body.root.matrixWorld)
    }
    solve(goal,b,dt||0)
    lastPole.copy(pole)
    lastAxis.copy(axis)
    orientWrist()
    // Limiting orientation moves the pad offset. Keep the elbow plane
    // and solve for the new wrist so a feasible pad stays on its contact.
    centerPalm(target)
    // The furthest attainable palm can be behind the projected target.
    // If that put it inside the chest, spend the remaining reach outward.
    for(let i=0;i<3;i++){
      actualPalm.copy(palm).applyQuaternion(handQ).multiplyScalar(scale).add(end)
      if(!clearTorso(actualPalm,.005*scale))break
      if(i===2){
        actualPalm.copy(socket).addScaledVector(outward,.19*scale)
        actualPalm.y-=.22*scale
      }
      goal.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(actualPalm)
      solve(goal,b,0,true)
      lastPole.copy(pole)
      lastAxis.copy(axis)
      orientWrist()
    }
    bendArm()
    // A swinging hand cannot lead a fully extended elbow. Leave the
    // position of every grip and explicit hand request untouched.
    if(resting&&finite(point)){
      const d=tmp.subVectors(goal,socket).length()
      if(d>a+b){
        tmp.multiplyScalar((a+b-d)/d)
        shiftPalm(p,sign>0?'hand':'left',tmp)
      }
    }
    const shape=pads?{...motor,pads,phone:true}:motor
    contactShape=pads||motor?.pads||motor?.nib||motor?.hover?shape:null
    contactHeld=held
    if(contactShape){
      actualPalm.copy(palm).applyQuaternion(handQ).multiplyScalar(scale).add(end)
      const last=motor?.seatedKeys?6:motor?.nib||motor?.musicAim?4:2
      let turned=0
      // The palm settles between keys at a hand's pace. A lagging finger must not toss the others off the board.
      const was=motor?.seatedKeys?settled??=vec():null
      if(was)planned.copy(end)
      for(let i=0;i<=last;i++){
        const {offset:move,turn}=poseDigits(shape,j,held,handQ,actualPalm,scale,false,motor?.seatedKeys&&i<last?predictDigit:undefined)
        if(i===last)break
        const retune=!!motor?.nib&&!motor.nib.upright&&Math.abs(turn)>.015
        if(retune){
          // The pen remains in place. Turn the palm to give the fingers
          // a feasible angle on the shaft instead of forcing their spread.
          const next=clamp(turned+turn*Math.sqrt(motor.nib.weight),-.63,.63)
          if(Math.abs(next-turned)<.002)break
          wantedDir.applyAxisAngle(wantedNormal,-sign*(next-turned))
          turned=next
          orientWrist()
          goal.copy(palm).applyQuaternion(handQ).multiplyScalar(-scale).add(target)
        }else{
          if(move.lengthSq()<.0005**2){
            if(motor?.seatedKeys)poseDigits(shape,j,held,handQ,actualPalm,scale)
            break
          }
          const step=motor?.seatedKeys?.027:picking?.009:.015
          if(move.lengthSq()>step*step)move.setLength(step)
          goal.copy(end).addScaledVector(move,motor?.seatedKeys?.5:1)
          if(was&&dt)for(const [k,speed] of [['x',.7],['y',.3],['z',.7]]){
            const middle=planned[k]+was[k]
            goal[k]=clamp(goal[k],middle-speed*dt,middle+speed*dt)
          }
        }
        solve(goal,b,0,true,retune)
        lastPole.copy(pole)
        lastAxis.copy(axis)
        orientWrist()
        bendArm()
        actualPalm.copy(palm).applyQuaternion(handQ).multiplyScalar(scale).add(end)
      }
      if(was)was.subVectors(end,planned)
      else settled=null
      if(motor?.nib?.board&&turned){
        centerPalm(target)
        bendArm()
        actualPalm.copy(palm).applyQuaternion(handQ).multiplyScalar(scale).add(end)
        poseDigits(shape,j,held,handQ,actualPalm,scale)
      }
    }else poseDigits(shape,j,held,handQ,target,scale)
    // The palm path starts at rest. Give the forearm and shoulder the
    // same lead-in when a new support or instrument takes the hand.
    if(entering&&entryTime<1){
      entryTime=Math.min(1,entryTime+dt/(strings?.27:.15))
      const u=entryTime*entryTime*(3-2*entryTime)
      if(resting&&finite(point)){
        hand.updateWorldMatrix(true,false)
        actualPalm.copy(palm).applyMatrix4(hand.matrixWorld)
      }
      for(const j of entry)j.bone.quaternion.slerp(j.from,1-u)
      if(resting&&finite(point)){
        hand.updateWorldMatrix(true,false)
        tmp.copy(palm).applyMatrix4(hand.matrixWorld).sub(actualPalm)
        shiftPalm(p,sign>0?'hand':'left',tmp)
      }
    }
    prevRoll=continuous
    if(upperTwist?.parent===upper){
      inv.copy(rest[upper.name].q).invert().multiply(upper.quaternion)
      const u=Math.atan2(inv.x*upperAxis.x+inv.y*upperAxis.y+inv.z*upperAxis.z,inv.w)
      prevUpper=unwrap(2*u,prevUpper)
      upperTwist.quaternion.setFromAxisAngle(upperAxis,-.40*releaseTwist(prevUpper)).multiply(rest[upperTwist.name].q)
    }
  }
  update.contacts=(p,predictDigit)=>{
    if(!contactShape)return
    hand.updateWorldMatrix(true,false)
    contactPalm.copy(palm).applyMatrix4(hand.matrixWorld)
    hand.matrixWorld.decompose(tmp,contactQ,contactScale)
    const hoverFit=contactShape.seatedKeys&&!!predictDigit
    if(hoverFit||contactPalm.distanceToSquared(actualPalm)>.0004**2||Math.abs(contactQ.dot(handQ))<.999998)
      poseDigits(contactShape,p.joints,contactHeld,contactQ,contactPalm,contactScale.y,false,hoverFit?predictDigit:undefined,hoverFit)
  }
  update.preview=j=>poseDigits(null,j,null,null,null,1,true)
  return update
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
  return {
    update(p,info){
      right(p,info?.dt,info?.predictDigit)
      left(p,info?.dt,info?.predictDigit)
    },
    contacts(p,predictDigit){
      right.contacts?.(p,predictDigit)
      left.contacts?.(p,predictDigit)
    },
    preview(j){
      right.preview?.(j)
      left.preview?.(j)
    }
  }
}
