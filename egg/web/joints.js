// Adult active ranges in degrees. Segment limits use the same values at
// both ends of the pose pipeline. Rates are animation budgets (degrees/s
// and degrees/s²), independent of the simulation clock.
const joint=(x,y,z,speed,acceleration)=>Object.freeze({
  x:Object.freeze(x),y:Object.freeze(y),z:Object.freeze(z),speed,acceleration
})
export const adultJoints=Object.freeze({
  neck:joint([-60,60],[-80,80],[-45,45],400,8000),
  lumbar:joint([-18,13],[-10,10],[-10,10],250,6000),
  thoracic:joint([-20,15],[-22,22],[-15,15],250,6000),
  upperSpine:joint([-20,15],[-24,24],[-16,16],250,6000),
  collarbone:joint([-15,30],[-25,25],[-10,15],500,14000),
  shoulder:joint(controls.leftShoulder,[-90,90],[-45,180],900,36000),
  elbow:joint([0,150],[0,0],[0,0],1200,48000),
  forearm:joint([0,0],[-85,85],[0,0],1200,48000),
  // Writing and a fitted handshake need the loaded wrist at -70 degrees.
  wrist:joint(controls.leftWrist,[-20,35],[0,0],1000,42000),
  fingerMcp:joint([-25,90],[0,0],[-25,25],1600,64000),
  fingerPip:joint([0,110],[0,0],[0,0],1600,64000),
  fingerDip:joint([0,45],[0,0],[0,0],1600,64000),
  thumbCmc:joint([0,50],[-30,60],[-15,55],1600,64000),
  // The marker contact solver needs more MCP flexion than the thumb control.
  thumbMcp:joint([-10,60],[0,0],[-10,10],1600,64000),
  thumbIp:joint([-15,80],[0,0],[0,0],1600,64000),
  // The telescope stance needs the inward arc to keep the loaded soles planted.
  hip:joint([-20,125],[-45,45],[-30,40],600,24000),
  // Recovery and two-handed carrying need this bend to keep the feet planted.
  knee:joint(controls.leftKnee,[-25,25],[0,0],900,36000),
  ankle:joint([-50,20],[-15,15],[-20,30],850,35000),
  toe:joint([-40,70],[0,0],[-10,10],850,35000)
})

const rad=Math.PI/180
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const unit=x=>clamp(x,0,1)
// Hug entry and withdrawal need this elevation-dependent extension.
export const shoulderExtension=elevation=>50-30*unit(elevation/90)
export const hipFlexion=knee=>90+(adultJoints.hip.x[1]-90)*unit(knee/55)
export const linkDistance=(a,b,flex)=>Math.sqrt(Math.max(0,a*a+b*b+2*a*b*Math.cos(flex*rad)))
export function limbDistance(distance,upper,lower,maxFlex){
  return clamp(distance,linkDistance(upper,lower,maxFlex),upper+lower)
}

const spine={spine_01:adultJoints.lumbar,spine_02:adultJoints.thoracic,spine_03:adultJoints.upperSpine,
  neck_01:adultJoints.neck,head:adultJoints.neck}
const limbs={clavicle:adultJoints.collarbone,upperarm:adultJoints.shoulder,lowerarm:adultJoints.elbow,
  hand:adultJoints.wrist,thigh:adultJoints.hip,calf:adultJoints.knee,foot:adultJoints.ankle,ball:adultJoints.toe,
  lowerarm_twist:adultJoints.forearm}
function range(name){
  const limb=limbs[name.slice(0,-2)]||spine[name]
  if(limb)return limb
  const digit=/^(index|middle|ring|pinky|thumb)_0([123])_[lr]$/.exec(name)
  if(!digit)return
  return adultJoints[(digit[1]==='thumb'?['thumbCmc','thumbMcp','thumbIp']:['fingerMcp','fingerPip','fingerDip'])[digit[2]-1]]
}
export const jointRange=range

// Legacy controls keep their slower practice speeds. The physical envelope
// is shared by scored moves, direct poses and the fitted skeleton.
import {jointLimits as controls,jointTarget as controlTarget,driveAngle as driveControl} from './limits.js'
import {shiftShoe} from './motion/targets.js'
import {contactChains} from './motion/reach.js'
import {createClearance} from './motion/clearance.js'
const axes={}
for(const side of ['left','right']){
  for(const part of ['Shoulder','Elbow','Wrist','Hip','Knee','Ankle']){
    const spec=adultJoints[part.toLowerCase()]
    axes[side+part]=spec.x
  }
}
export const jointLimits={...controls,...axes}
export function jointTarget(j,k,value){
  if(!Number.isFinite(value))return 0
  if(!Object.hasOwn(axes,k))return controlTarget(j,k,value)
  let [lo,hi]=axes[k]
  if(k.endsWith('Shoulder'))lo=-shoulderExtension(j[k+'Out']||0)
  else if(k.endsWith('Hip'))hi=hipFlexion(j[k.slice(0,-3)+'Knee']||0)
  else if(k.endsWith('Wrist')){
    const loss=12*unit(((j[k.slice(0,-5)+'Elbow']||0)-110)/35)
    lo+=loss;hi=Math.min(hi,80-loss)
  }
  return clamp(value,lo,hi)
}
export function driveAngle(rates,k,current,target,dt){
  // Translate the practice controller's origin for channels with a longer
  // end range. Neither the stored rate nor the acceleration changes units.
  const [lo,hi]=jointLimits[k],goal=clamp(target,lo,hi)
  const [a,b]=controls[k],origin=clamp(clamp(0,goal-b,goal-a),current-b,current-a)
  return clamp(driveControl(rates,k,current-origin,goal-origin,dt)+origin,lo,hi)
}
export function constrainJoints(p,clear=true){
  const j=p.joints,m=p.motor
  if(clear&&m?.limit)delete m.limit
  let changed=false
  for(const k in j){
    if(!Object.hasOwn(jointLimits,k))continue
    const old=j[k],v=jointTarget(j,k,old)
    if(old===v)continue
    j[k]=v;changed=true
    if(m)m.limit='My '+k.replace(/([A-Z])/g,' $1').toLowerCase()+' cannot go farther in this pose. '+
      (Number.isFinite(old)?Math.abs(old-v).toFixed(1)+' degrees short.':'Invalid angle.')
  }
  return changed
}

// Express local rotations in the anatomical frame of the fitted bind.
// Imported glTF bone rolls are different even on opposite sides of one body.
const supportPace=1.2 // m/s
const supportSlack=.012 // m a loaded shoe may give while the trunk catches up
// Leaving a ladder, a seat or the ground, one shoe carries the body from the
// first frame, and a hand that draws needs still ground.
const stepsDown=p=>!!p?.fall||['climb','ride','off','getup','run','dance','dribble'].includes(p?.action?.op)||
  !!p?.lower||p?.action?.op==='draw'||p?.action?.how==='run'
export function createJointPass(body){
  const {root,bones,rest}=body,base=[],distal=[],digits=[]
  const vec=()=>root.position.clone(),quat=()=>root.quaternion.clone()
  const world=root.getWorldQuaternion(quat()).invert()
  const turn=quat(),inv=quat(),trial=quat(),e=root.rotation.clone(),axis=vec(),normal=vec(),dir=vec()
  const soles=[],pelvis=bones.pelvis,clearance=createClearance(body,shoulderExtension)
  for(const [name,bone] of Object.entries(bones)){
    const spec=jointRange(name),bind=rest[name]
    if(!spec||!bind)continue
    const j={name,bone,spec,last:bind.q.clone(),speed:spec.speed*rad,accel:spec.acceleration*rad,x:0,y:0,z:0}
    j.p=bind.p;j.scale=bind.scale||bone.scale.clone()
    const k=name.slice(-2)
    if(spine[name]||spec===adultJoints.hip||spec===adultJoints.ankle||spec===adultJoints.toe){
      j.parent=bone.parent.getWorldQuaternion(quat()).premultiply(world)
      j.inverse=j.parent.clone().invert()
      j.bind=bind.q;j.unbind=bind.q.clone().invert()
    }
    if(spec===adultJoints.hip){
      j.upper=rest['calf'+k].p.clone().normalize()
      j.lower=rest['foot'+k].p.clone().normalize()
      j.knee=bones['calf'+k]
      j.sign=k==='_r'?1:-1
    }
    if(spec===adultJoints.elbow||spec===adultJoints.knee){
      j.proximal=bind.p.clone().normalize()
      j.distal=rest[(spec===adultJoints.elbow?'hand':'foot')+k].p.clone().normalize()
    }
    if(spec===adultJoints.ankle&&body.marks?.['sole'+k]){
      const marks=[]
      for(const name of ['heel','ball','toe'])if(body.marks[name+k])
        marks.push({link:name==='heel'?bone:bones['ball'+k],at:vec().fromArray(body.marks[name+k])})
      soles.push({side:k==='_l'?'left':'right',bone,mark:vec().fromArray(body.marks['sole'+k]),marks})
    }
    const lower=/^(thigh|calf|foot|ball|spine)_/.test(name)
    if(lower)base.push(j)
    else if(/^(index|middle|ring|pinky|thumb)_/.test(name))digits.push(j)
    else distal.push(j)
  }
  // Speeds are measured at the interval midpoint. Budget the remaining
  // stopping distance even if the next displayed interval is much shorter.
  function stopArc(left,accel,dt){
    if(left<=0||!dt||left<=.5*accel*dt*dt)return left
    return dt*(Math.sqrt(2*accel*left)-.5*accel*dt)
  }
  function project(j,target){
    const {spec,parent,inverse}=j
    if(spec===adultJoints.shoulder){
      clearance.avoid(j.bone)
    }else if(j.upper){
      // Flexion and abduction describe the femur, not the file's local Euler angles.
      axis.copy(j.upper).applyQuaternion(target).applyQuaternion(parent)
      const flex=Math.atan2(-axis.z,-axis.y),out=Math.asin(clamp(axis.x,-1,1))*j.sign
      const knee=dir.copy(j.lower).applyQuaternion(j.knee.quaternion).angleTo(j.upper)
      const x=clamp(flex,j.lowX,Math.min(j.highX,hipFlexion(knee/rad)*rad))
      const z=clamp(out,j.lowZ,j.highZ)
      if(x===flex&&z===out)return
      normal.set(j.sign*Math.sin(z),-Math.cos(z)*Math.cos(x),-Math.cos(z)*Math.sin(x))
      target.premultiply(turn.setFromUnitVectors(axis.applyQuaternion(inverse),normal.applyQuaternion(inverse)))
    }else if(parent){
      turn.copy(parent).multiply(target).multiply(j.unbind).multiply(inverse)
      e.setFromQuaternion(turn,'YXZ')
      const x=clamp(e.x,spec.x[0]*rad,spec.x[1]*rad)
      const y=clamp(e.y,spec.y[0]*rad,spec.y[1]*rad)
      const z=clamp(e.z,spec.z[0]*rad,spec.z[1]*rad)
      if(x===e.x&&y===e.y&&z===e.z)return
      target.copy(inverse).multiply(turn.setFromEuler(e.set(x,y,z))).multiply(parent).multiply(j.bind)
    }else if(j.distal){
      axis.copy(j.distal).applyQuaternion(target)
      const over=axis.angleTo(j.proximal)-j.highX
      if(over>1e-10){
        normal.crossVectors(axis,j.proximal).normalize()
        target.premultiply(turn.setFromAxisAngle(normal,over))
      }
    }
  }
  // Integrate the shortest rotation vector. Retain its direction so a
  // reversal, not just a change in speed, needs time to brake.
  function advance(j,dt,budgetTime){
    const {last,bone}=j,target=bone.quaternion
    if(target.dot(last)<0)target.set(-target.x,-target.y,-target.z,-target.w)
    turn.multiplyQuaternions(target,inv.copy(last).conjugate())
    const sin=Math.sqrt(turn.x*turn.x+turn.y*turn.y+turn.z*turn.z)
    const arc=2*Math.atan2(sin,turn.w),budget=j.accel*budgetTime
    const n=Math.max(1,Math.ceil((Math.sqrt(1+8*arc/(budget*dt))-1)/2))
    const brake=arc/(n*dt)+.5*(n-1)*budget
    const speed=Math.min(brake,j.speed),gain=sin>1e-12?speed/sin:0
    const x=j.x,y=j.y,z=j.z
    const dx=turn.x*gain-x,dy=turn.y*gain-y,dz=turn.z*gain-z
    const change=Math.sqrt(dx*dx+dy*dy+dz*dz)
    const f=change>budget?budget/change:1
    j.x+=f*dx;j.y+=f*dy;j.z+=f*dz
    if(f===1&&speed*dt>=arc-1e-10)return
    const rate=Math.sqrt(j.x*j.x+j.y*j.y+j.z*j.z),half=.5*rate*dt
    const t=rate>1e-12?Math.sin(half)/rate:0
    target.set(j.x*t,j.y*t,j.z*t,Math.cos(half)).multiply(last)
    if(!j.parent&&!j.distal&&j.spec!==adultJoints.shoulder)return
    // A geodesic between two valid orientations can leave the cone.
    // Solve for a velocity inside the cone and the acceleration ball.
    for(let iteration=0;iteration<12;iteration++){
      trial.copy(target)
      project(j,target)
      if(target.equals(trial))break
      turn.multiplyQuaternions(target,inv.copy(last).conjugate())
      const r=Math.sqrt(turn.x*turn.x+turn.y*turn.y+turn.z*turn.z)
      const g=(turn.w<0?-1:1)*2*Math.atan2(r,Math.abs(turn.w))/(dt*(r||1))
      const vx=turn.x*g,vy=turn.y*g,vz=turn.z*g
      const size=Math.sqrt(vx*vx+vy*vy+vz*vz)
      const l=size>j.speed?j.speed/size:1
      const ax=vx*l-x,ay=vy*l-y,az=vz*l-z
      const amount=Math.sqrt(ax*ax+ay*ay+az*az)
      const u=amount>budget?budget/amount:1
      j.x=x+ax*u;j.y=y+ay*u;j.z=z+az*u
      if(u===1&&l===1)break
      const w=Math.sqrt(j.x*j.x+j.y*j.y+j.z*j.z),h=w*dt*.5
      const t=w>1e-12?Math.sin(h)/w:0
      target.set(j.x*t,j.y*t,j.z*t,Math.cos(h)).multiply(last)
    }
  }
  const error=vec(),point=vec(),delta=vec(),held=vec()
  let firm=0 // s of firm contact that remain after such a move
  // The pull of a loaded shoe on the pelvis. It changes at the speed of a
  // body, so a footprint left out of reach cannot fling the trunk when the
  // other foot takes over.
  function ease(count,step){
    error.divideScalar(count)
    if(step){
      delta.subVectors(error,held)
      const far=delta.length(),most=Math.max(supportPace*step,far-supportSlack)
      if(far>most)error.copy(held).addScaledVector(delta,most/far)
    }
    held.copy(error)
  }
  function support(p,step){
    if(!p?.feet||!pelvis||p.air||p.ride){held.set(0,0,0);return}
    let count=0,rise=-Infinity,rock=0
    error.set(0,0,0)
    for(const {side,bone,mark,marks} of soles){
      const f=p.feet[side]
      if(f?.support!==1)continue
      bone.updateWorldMatrix(true,false)
      point.copy(mark).applyMatrix4(bone.matrixWorld)
      delta.subVectors(f,point)
      if(!Number.isFinite(delta.lengthSq()))continue
      error.add(delta);count++
      if(f.slope||!marks.length)continue
      const floor=f.y-(f.lift||0)+(f.pivot||0)*Math.sin(f.roll||0)
      const contact=point.y
      rise=Math.max(rise,floor-point.y)
      let previous=bone
      for(const {link,at} of marks){
        if(link!==previous){link.updateWorldMatrix(false,false);previous=link}
        rise=Math.max(rise,floor-point.copy(at).applyMatrix4(link.matrixWorld).y)
        rock=Math.max(rock,contact-point.y+floor-f.y)
      }
    }
    if(!count){held.set(0,0,0);return}
    // Keep the lowest loaded heel or toe on the support under ankle limits.
    if(rise>-Infinity)error.y=Math.max(error.y,rise*count)
    ease(count,step)
    if(error.lengthSq()<1e-10)return
    // Translate the whole articulated chain to its loaded contact. During
    // double support the equal-weight solution minimizes both sole errors.
    pelvis.parent.getWorldQuaternion(inv).invert()
    for(const {side} of soles){
      const f=p.feet[side]
      if(!f)continue
      // Rock over the metatarsals without moving a loaded footprint.
      // Only the airborne foot travels with the compensating hip motion.
      if(f.support===1){
        if(rock>.0001)shiftShoe(p,side,0,rock,0,rock)
      }else shiftShoe(p,side,error.x,error.y,error.z)
    }
    pelvis.position.add(error.applyQuaternion(inv).multiplyScalar(1/root.scale.x))
  }
  // Place the shoulder after the forearm has used its own rotation budget.
  distal.sort((a,b)=>Number(a.spec===adultJoints.shoulder)-Number(b.spec===adultJoints.shoulder))
  const phases={base,distal,digits,all:[...base,...distal,...digits]}
  const byName=Object.fromEntries(phases.all.map(j=>[j.name,j]))
  const contacts=contactChains(body,byName,shoulderExtension,adultJoints.forearm.y)
  let ready=false,session,previousDt=0
  const apply=(dt,world,p,phase='all')=>{
    if(world!=null&&session!==world){session=world;ready=false;previousDt=0}
    const step=dt>1e-8&&Number.isFinite(dt)?dt:0
    const budget=previousDt?(step+previousDt)*.5:step
    if(phase==='distal'||phase==='all')clearance.reset()
    const boardGrip=phase==='distal'&&p?.motor?.right?.nib?.board&&p.action?.op==='draw'
    for(const j of phases[phase]){
      const {bone}=j
      if(!bone.position.equals(j.p)){
        const d=bone.position.lengthSq()
        if(!Number.isFinite(d)||Math.abs(d-j.p.lengthSq())>1e-8)bone.position.copy(j.p)
      }
      if(!bone.scale.equals(j.scale))bone.scale.copy(j.scale)
      const target=j.bone.quaternion
      const length=target.lengthSq()
      if(!Number.isFinite(length)||length<1e-9)target.copy(j.last)
      else if(Math.abs(length-1)>1e-10)target.normalize()
      if(j.want)j.want.copy(target)
      if(j.old){j.old.copy(j.last);j.rate.set(j.x,j.y,j.z)}
      if(j.upper||j.distal){
        const dt=ready?step:0,a=j.accel*.78
        const spec=j.spec
        if(j.upper){
          dir.copy(j.upper).applyQuaternion(j.last).applyQuaternion(j.parent)
          const x=Math.atan2(-dir.z,-dir.y),z=Math.asin(clamp(dir.x,-1,1))*j.sign
          j.lowX=x-stopArc(x-spec.x[0]*rad,a,dt)
          j.highX=x+stopArc((spec.x[1]-.0001)*rad-x,a,dt)
          j.lowZ=z-stopArc(z-spec.z[0]*rad,a,dt)
          j.highZ=z+stopArc(spec.z[1]*rad-z,a,dt)
        }else{
          const x=dir.copy(j.distal).applyQuaternion(j.last).angleTo(j.proximal)
          j.highX=x+stopArc((spec.x[1]-.0001)*rad-x,a,dt)
        }
      }
      if(boardGrip&&j.name==='upperarm_r')clearance.align(bone,p.hand)
      project(j,target)
      if(ready&&step){
        if(!target.equals(j.last)||j.x||j.y||j.z)advance(j,step,budget)
      }else if(ready&&dt===0)target.copy(j.last)
      else j.x=j.y=j.z=0
      j.last.copy(target)
    }
    if(phase==='base'||phase==='all'){
      firm=stepsDown(p)?.6:Math.max(0,firm-step)
      support(p,ready&&!firm?step:0)
    }
    if(ready&&(phase==='base'||phase==='distal'))contacts(p,phase,step,budget,project)
    if(phase==='base'||phase==='distal')return
    if(step)previousDt=step
    ready=true
  }
  // Probe the next finger pose without committing the velocity or last pose.
  apply.predictDigit=(bone,dt,world,hold)=>{
    const j=byName[bone.name]
    if(!j||!ready||world!=null&&world!==session||!(dt>1e-8)||!Number.isFinite(dt))return
    const {x,y,z}=j
    if(hold){bone.quaternion.copy(j.last);return}
    project(j,bone.quaternion)
    advance(j,dt,previousDt?(dt+previousDt)*.5:dt)
    j.x=x;j.y=y;j.z=z
  }
  return apply
}
