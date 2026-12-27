import {bodyPose,looseHands} from '../../web/bodies.js'
import {applyImpulse,createStage,createWorld,enqueue,halt,hold,release,snapPose,tick} from '../../web/engine.js'
import {createFace} from '../../web/face.js'
import {adultJoints,jointRange} from '../../web/joints.js'
import {createMotion} from '../../web/motion.js'
import {between} from '../../web/remote.js'
import {Quaternion,Vector3} from '../../web/vendor/three.module.min.js'
import {movementRig} from './movement-rig.mjs'

const names=['Leo','Nia'],sides=['left','right'],stepSize=1/60,deg=180/Math.PI
const footTolerance=.03,segments=['pelvis','spine_01','spine_02','spine_03','neck_01','head']
const parts=['clavicle','upperarm','lowerarm','hand','thigh','calf','foot','ball']
const peaks={spine_01:250,spine_02:250,spine_03:250,neck_01:400,head:400,
  upperarm:900,lowerarm:1200,hand:1000,thigh:600,calf:900}
const weights={pelvis:.184,spine_02:.27,head:.08}
for(const k of ['_l','_r'])Object.assign(weights,{['hand'+k]:.008,['lowerarm'+k]:.023,
  ['thigh'+k]:.09,['calf'+k]:.055,['foot'+k]:.02})
const massWeights=Object.entries(weights),totalWeight=Object.values(weights).reduce((a,b)=>a+b,0)
const bonePart=name=>name.replace(/_[lr]$/,'')
const newPoint=()=>new Vector3()
const finite=v=>Number.isFinite(v?.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const scalar=(x,a,b)=>Math.max(a,Math.min(b,x))
const hasContact=(p,side)=>p.feet?.[side]?.support===1&&!p.air&&!p.ride&&!p.ground&&!p.sitProgress&&!p.fall
const skip=new Set(['bag','sense','queue','action','gait','lower','seatAnchor','pass','touch','quiet'])
const bulky=new Set(['playing','cells','notes','points','strokes','path','script','ops','log','next','options','moves','keys','changes','routine','now','arms','list','legs','jobs','job','state','plan','under','lines','frames','thing'])
const small=v=>v===undefined||v===null||v===false||v===0||v===''||
  typeof v==='object'&&!Object.keys(v).length

// Public body fields as emitted by the worker, without the network connection.
function snapshot(s,stance){
  const people={}
  for(const n of names){
    const p=s.people[n]
    const q=people[n]=Object.fromEntries(Object.entries(p).filter(([k,v])=>!skip.has(k)&&!small(v)))
    for(const k of ['x','y','z','yaw','pitch','crouch'])q[k]=p[k]||0
    if(p.action)q.action=Object.fromEntries(Object.entries(p.action).filter(([k])=>!bulky.has(k)))
    if(p.lower)q.lower={bend:p.lower.bend,nib:p.lower.nib,medium:p.lower.medium,pigment:p.lower.pigment}
  }
  return structuredClone({time:s.time,people,stance})
}

function rng(seed){
  return ()=>{
    seed=(seed+0x9e3779b9)>>>0
    let v=Math.imul(seed^(seed>>>16),0x21f0aaad)
    v=Math.imul(v^(v>>>15),0x735a2d97)
    return ((v^(v>>>15))>>>0)/4294967296
  }
}

// Undo the heel-to-toe pivot so an honest roll does not look like a shoe slipping.
function footprint(f){
  const roll=f.roll||0,slope=f.slope||0,pivot=f.pivot||0
  const forward=pivot*(Math.cos(slope)-Math.cos(roll))
  return {x:f.x-Math.sin(f.yaw)*forward,y:f.y+pivot*(Math.sin(roll)-Math.sin(slope)),
    z:f.z+Math.cos(f.yaw)*forward}
}

function pointSegmentDistance(v,a,b){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
  const t=scalar(((v.x-a.x)*x+(v.y-a.y)*y+(v.z-a.z)*z)/(x*x+y*y+z*z),0,1)
  return Math.hypot(v.x-a.x-t*x,v.y-a.y-t*y,v.z-a.z-t*z)
}

function supportGap(com,feet){
  const points=[]
  for(const foot of feet){
    const sin=Math.sin(foot.yaw),cos=Math.cos(foot.yaw)
    for(const side of [-.055,.055])for(const forward of [-.06,.17]){
      points.push({x:foot.x+side*cos+forward*sin,z:foot.z+side*sin-forward*cos})
    }
  }
  points.sort((a,b)=>a.x-b.x||a.z-b.z)
  const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x)
  function half(list){
    const result=[]
    for(const p of list){
      while(result.length>=2&&cross(result.at(-2),result.at(-1),p)<=0)result.pop()
      result.push(p)
    }
    result.pop()
    return result
  }
  const hull=half(points).concat(half(points.reverse()))
  let gap=0
  for(const [i,a] of hull.entries()){
    const b=hull[(i+1)%hull.length]
    gap=Math.max(gap,-cross(a,b,com)/Math.hypot(b.x-a.x,b.z-a.z))
  }
  return gap
}

function reachFailure(stage,n,p,side){
  const g=p.goals?.[side],hand=side==='left'?p.left:p.hand
  if(!g?.live||!finite(hand))return 0
  return Math.abs(distance(g,hand)-stage.inspect(n,side).error)
}

function trial(seed,speed){
  const random=rng(seed)
  const s=createWorld(),wide=seed%5===0
  const settings=s.settings??={}
  settings.speed=speed
  s.people.You.away=true
  if(!wide){
    s.practiceRoom=true
    s.items={}
  }
  s.rng=seed
  const labels={}
  for(const [i,n] of names.entries()){
    const p=s.people[n]
    Object.assign(p,{x:(i?1:-1)*(1.12+random()*.35),z:1.45+random()*.65,
      yaw:(random()-.5)*Math.PI*2})
    snapPose(s,n)
    labels[n]='spawn'
  }
  function run(n,label,...actions){
    labels[n]=label
    enqueue(s,n,actions)
  }
  function set(n,i,which){
    const p=s.people[n],r=random(),sign=i?1:-1
    switch(which%8){
      case 0:return run(n,'run reverse',{op:'go',how:'run',near:.02,to:{x:p.x+sign*(.2+r*.9),z:p.z-1.7+r*.5}})
      case 1:return run(n,'turn through a half circle',{op:'turn',amount:sign*(165+r*15)})
      case 2:return run(n,'fold with conflicting leg targets',{op:'body',frames:[
        {time:.48,crouch:.65,turn:sign*(45+75*r),step:.25-r*.5,side:sign*.22,
          joints:{leftHip:125,rightHip:110,leftKnee:130,rightKnee:145,rightAnkle:-42,leftElbow:148}},
        {time:.36,crouch:.17,turn:sign*-80,joints:{leftHip:-24,rightHip:34,leftAnkle:29,torsoPitch:45}}]})
      case 3:return run(n,'sit then get up',{op:'sitdown',seconds:.3},{op:'getup'})
      case 4:return run(n,'jump and walk',{op:'jump',how:'high'},{op:'walk',amount:sign*(.45+r)})
      case 5:return run(n,'high palm and head turn',{op:'raise',target:i?'left':'right',amount:1.86+r*.11},
        {op:'pose',joint:'headYaw',amount:sign*130})
      case 6:return run(n,'backwards diagonal',{op:'walk',amount:-1.15-r},{op:'sidestep',amount:sign*(.4+r)})
      case 7:return run(n,'reach with elbow limits',{op:'move',keys:[
        {t:.2,values:{left:[-.15,1,-2],right:[1.8,.22,-.65],torsoYaw:45}},
        {t:.6,values:{rightElbow:182,leftShoulder:-85,leftShoulderOut:128,torsoYaw:-45}},
        {t:.95,values:{right:[-.86,-.45,.72],left:[.25,-.16,.32]}}]})
    }
  }
  const event=(name,evs)=>{
    const p=s.people[name],i=names.indexOf(name),side=i?'left':'right'
    const sign=i?1:-1
    let cancelled=0
    function stop(){
      if(p.action||p.queue.length||p.goals)cancelled++
      halt(s,name)
      release(s,name)
    }
    for(const ev of evs){
      if(ev===0)set(name,i,seed+i)
      if(ev===1){
        labels[name]='opposed live targets'
        const g={x:p.x-sign*(.32+.42*random()),y:p.y+.21+2.15*random(),z:p.z+.78,palm:'back',
          fingers:[1,0,1,0,1],spread:1,ease:.11}
        if(seed%17===0)Object.assign(g,{x:sign*80000,y:34000,z:-56000})
        if(seed%19===0)Object.assign(g,{x:p.x,y:p.y-2.2,z:p.z})
        if(seed%23===0)Object.assign(g,{x:p.x+sign*.21,y:p.y+1.415,z:p.z,palm:[1e-9,1,1e-9]})
        hold(s,name,side,g)
        hold(s,name,side+'Elbow',[p.x-sign*.4,p.y+.3,p.z+.12])
      }
      if(ev===2){
        labels[name]='cancel reverse'
        stop()
        run(name,'reverse after cancellation',{op:'turn',amount:-sign*(65+100*random())},
          {op:'go',near:.04,to:{x:p.x+sign*.4,z:p.z+.75}})
      }
      if(ev===3){
        labels[name]='cancel near ground'
        stop()
        hold(s,name,side+'Foot',[p.x-sign*.85,p.y-.2,p.z+.5])
        hold(s,name,side,[p.x,p.y+.64,p.z])
      }
      if(ev===4){
        labels[name]='teleport and settle'
        stop()
        Object.assign(p,{x:sign*(1.65+random()),y:0,z:.8+random(),yaw:p.yaw+sign*(2.9+random()*.5),vy:0,air:false,ground:false})
        delete p.fall
        snapPose(s,name)
      }
      if(ev===5){
        labels[name]='impulse and chosen recovery'
        applyImpulse(s,name,{x:sign*(50+random()*220),z:50*random()})
      }
      if(ev===6)run(name,'chosen recovery',{op:'getup'})
    }
    return cancelled
  }
  return {s,event,labels}
}

const at=(b,v)=>v.setFromMatrixPosition(b.matrixWorld)
function createObserver(body){
  const {bones,rest,marks}=body
  const joints=[...segments,...Object.keys(bones).filter(k=>parts.includes(bonePart(k))||
    /^(thumb|index|middle|ring|pinky)_0[123]_[lr]$/.test(k))].filter(k=>bones[k])
  const a=newPoint(),b=newPoint(),c=newPoint(),d=newPoint(),angular=newPoint(),pelvisBefore=newPoint()
  const translations=joints.filter(n=>n!=='pelvis'&&rest[n].p.lengthSq()>1e-10).map(n=>{
    const bone=bones[n]
    return {n,bone,length:a.setFromMatrixPosition(bone.matrixWorld)
      .distanceTo(b.setFromMatrixPosition(bone.parent.matrixWorld))}
  }).filter(link=>link.length>1e-5)
  const delta=new Quaternion(),hipInverse=new Quaternion(),hipBind=bones.pelvis.getWorldQuaternion(new Quaternion())
  const q=new Map(joints.map(n=>[n,bones[n].quaternion.clone()]))
  const rates=new Map(joints.map(n=>[n,newPoint()]))
  const savedFeet={},lastFeet={}
  body.shape=()=>{}
  let time,lastDt,motion,face,prior
  function reset(){
    time=undefined
    lastDt=0
    prior=null
    for(const [n,j] of Object.entries(bones)){
      j.position.copy(rest[n].p)
      j.quaternion.copy(rest[n].q)
    }
    for(const side of sides){
      delete savedFeet[side]
      delete lastFeet[side]
    }
    body.root.position.set(0,0,0)
    body.root.rotation.set(0,0,0)
    body.root.updateMatrixWorld(true)
    motion=createMotion(body,{defer:true})
    face=createFace(body,{name:body.who})
  }
  function inspect(p,info,stance,record){
    const pose=looseHands(bodyPose(p,1))
    motion.update(pose,info)
    face.update(pose,info)
    body.settle(pose)
    motion.finish(pose,info)
    body.root.updateMatrixWorld(true)
    const dt=time===undefined?0:info.s.time-time
    time=info.s.time
    for(const {n,bone,length} of translations){
      record(n+' length factor',at(bone,a).distanceTo(at(bone.parent,b))/length,1.003)
    }
    for(const n of joints){
      const target=bones[n].quaternion,previous=q.get(n),range=jointRange(n),peak=peaks[bonePart(n)]||range?.speed
      record(n+' unit quaternion',Math.abs(1-target.length()),.00002)
      if(info.sameTime&&peak){
        const arc=2*Math.acos(scalar(Math.abs(previous.dot(target)),0,1))*deg
        record(n+' movement at zero simulated time',arc,.0001)
      }else if(dt>1e-8&&peak){
        delta.copy(previous).invert().premultiply(target)
        const sign=delta.w<0?-1:1
        angular.set(sign*delta.x,sign*delta.y,sign*delta.z)
        const length=angular.length(),arc=2*Math.atan2(length,Math.abs(delta.w))*deg
        record(n+' deg/s',arc/dt,peak)
        const last=rates.get(n)
        angular.multiplyScalar(length>1e-10?arc/(length*dt):0)
        if(lastDt&&range)record(n+' deg/s²',angular.distanceTo(last)/(.5*(lastDt+dt)),range.acceleration)
        last.copy(angular)
      }
      previous.copy(target)
    }
    if(dt>1e-8)lastDt=dt
    bones.pelvis.getWorldQuaternion(hipInverse).invert()
    for(const [i,side] of sides.entries()){
      const k=i?'_r':'_l',foot=p.feet?.[side]
      at(bones['upperarm'+k],a)
      at(bones['lowerarm'+k],b)
      at(bones['hand'+k],c)
      record(side+' elbow flexion',b.sub(a).angleTo(c.sub(at(bones['lowerarm'+k],d)))*deg,150)
      at(bones['thigh'+k],a)
      at(bones['calf'+k],b)
      at(bones['foot'+k],c)
      b.sub(a)
      const knee=b.angleTo(c.sub(at(bones['calf'+k],d)))*deg
      record(side+' knee flexion',knee,145)
      const thigh=b.applyQuaternion(hipInverse).applyQuaternion(hipBind)
      const flex=Math.atan2(-thigh.z,-thigh.y)*deg
      const spread=Math.atan2(Math.abs(thigh.x),Math.hypot(thigh.y,thigh.z))*deg
      record(side+' hip flexion',flex,adultJoints.hip.x[1])
      record(side+' hip extension',-flex,-adultJoints.hip.x[0])
      record(side+' hip spread',spread,adultJoints.hip.z[1])
      const hand=bones['hand'+k],palm=marks['palm'+k]
      if(palm)a.fromArray(palm).applyMatrix4(hand.matrixWorld)
      else at(hand,a)
      const chest=at(bones.spine_03,b),waist=at(bones.spine_01,c)
      record(side+' palm in ribcage',Math.max(0,.135-pointSegmentDistance(a,waist,chest)),.015)
      if(p.air||p.ride||p.fall||p.ground||p.sitProgress||!foot||!marks['sole'+k])lastFeet[side]=undefined
      else if(foot.support===1){
        const actual=a.fromArray(marks['sole'+k]).applyMatrix4(bones['foot'+k].matrixWorld)
        const target=footprint(foot),roll=foot.roll||0,pivot=foot.pivot||0
        const [x,y,z,yaw,slope]=foot.plant||[target.x,target.y,target.z,foot.yaw,foot.slope||0]
        const fore=pivot*(Math.cos(slope)-Math.cos(roll))
        const published={x:x+Math.sin(yaw)*fore,y:y+pivot*(Math.sin(slope)-Math.sin(roll)),z:z-Math.cos(yaw)*fore}
        // At the ankle limit the heel rises beyond the commanded pitch.
        // Compare ground to ground. Keep all horizontal error, and test
        // both penetration and clearance at the lowest bearing marker.
        if(!slope&&marks['heel'+k]&&marks['ball'+k]&&marks['toe'+k]){
          actual.y=Math.min(actual.y,
            c.fromArray(marks['heel'+k]).applyMatrix4(bones['foot'+k].matrixWorld).y,
            c.fromArray(marks['ball'+k]).applyMatrix4(bones['ball'+k].matrixWorld).y,
            c.fromArray(marks['toe'+k]).applyMatrix4(bones['ball'+k].matrixWorld).y)
          published.y=y
        }
        b.copy(actual).sub(published).add({x,y,z})
        const ref=lastFeet[side]
        if(stance[side]&&ref?.stance===stance[side])record(side+' rendered stance drift',distance(b,ref.pos),footTolerance)
        else lastFeet[side]={stance:stance[side],pos:b.clone()}
        if(stance[side])record(side+' rendered sole from worker',distance(actual,published),footTolerance)
        savedFeet[side]={x:b.x,y:b.y,z:b.z,yaw}
      }else if(!stance[side])lastFeet[side]=undefined
    }
    const heading=prior?p.yaw-prior.yaw:0
    const still=prior&&dt>1e-8&&distance(prior,p)<.004&&Math.cos(heading)>.999968&&
      at(bones.pelvis,a).distanceTo(pelvisBefore)/dt<.08&&sides.every(side=>
        hasContact(prior,side)&&hasContact(p,side)&&prior.feet[side].contact===p.feet[side].contact)
    at(bones.pelvis,pelvisBefore)
    prior=p
    if(!still||p.air||p.ride||p.fall||p.sitProgress||p.ground||p.action||p.goals||p.crouch>.04||
       (p.motor?.drive||0)>.01||sides.some(side=>!hasContact(p,side)||!stance[side]))return
    // Project an adult segment mass estimate onto the two shoes' support polygon.
    const com=a.set(0,0,0)
    for(const [n,w] of massWeights)com.addScaledVector(at(bones[n],b),w)
    com.multiplyScalar(1/totalWeight)
    if(savedFeet.left&&savedFeet.right)record('standing centre of mass outside shoes',
      supportGap(com,[savedFeet.left,savedFeet.right]),.001)
  }
  function jointsAt(){
    return Object.fromEntries(['pelvis','spine_03','thigh_l','calf_l','foot_l','thigh_r','calf_r','foot_r',
      'upperarm_l','lowerarm_l','hand_l','upperarm_r','lowerarm_r','hand_r'].map(n=>[
      n,{at:at(bones[n],a).toArray(),q:bones[n].quaternion.toArray()}
    ]))
  }
  return {inspect,reset,jointsAt}
}

export function measurements(){
  const worst=[],maxima={},counts={},peaks={},stats={viewer:0,worker:0,cancels:0}
  return {worst,maxima,counts,peaks,stats,
    add(seed,speed,name,label,time,metric,value,limit){
      const level=Number.isFinite(value)?value:Infinity
      maxima[metric]=Math.max(maxima[metric]||0,level)
      if(level<=limit+1e-6)return
      counts[metric]=(counts[metric]||0)+1
      const factor=level/limit
      const row={seed,speed,name,label,time,metric,value,limit,factor}
      if(!peaks[metric]||factor>peaks[metric].factor)peaks[metric]=row
      if(worst.length===20&&factor<=worst.at(-1).factor)return
      const same=worst.findIndex(row=>row.seed===seed&&row.name===name&&row.label===label&&row.metric===metric)
      if(same>=0){
        if(worst[same].factor>=factor)return
        worst.splice(same,1)
      }
      worst.push(row)
      worst.sort((a,b)=>b.factor-a.factor)
      if(worst.length>20)worst.pop()
    }}
}

export async function createStress(){
  const observers=Object.fromEntries(await Promise.all(names.map(async n=>[n,createObserver(await movementRig(n))])))
  return function stress(seed,speed,out,{long=false,select,capture}={}){
    const {s,event,labels}=trial(seed,speed),stage=createStage(s)
    for(const n of names)observers[n].reset()
    const feet=Object.fromEntries(names.map(n=>[n,{}]))
    const stance=Object.fromEntries(names.map(n=>[n,{}]))
    let serial=0,wall=0,frame=0
    const events=new Map([0,.36,.72,1.02,1.26,1.55,2.05].map((t,i)=>[Math.ceil(t/stepSize),i]))
    const end=Math.round((long?180:2.95)/stepSize),period=long?180:Infinity
    let next=snapshot(s,stance),prev=next,oldView=0
    const observe=(n,metric,value,limit,stamp=s.time)=>{
      out.add(seed,speed,n,labels[n],stamp,metric,value,limit)
    }
    function emit(layer,n,time,p,contact){
      if(!capture||!select?.(layer,n,time))return
      const {x,y,z,yaw,air,ground,crouch,sitProgress,fall,motor,feet}=p
      capture({layer,n,time,phase:labels[n],x,y,z,yaw,air,ground,crouch,sitProgress,
        fall:fall?.phase,op:p.action?.op,drive:motor?.drive,drop:motor?.drop,feet,contact,
        joints:layer==='viewer'?observers[n].jointsAt():null})
    }
    for(let step=0;step<end;step++){
      const i=events.get(step%period)
      if(i!==undefined){
        for(const n of names){
          const cancelled=event(n,[i])
          if(i===2||i===3)out.stats.cancels+=cancelled
          if(i===4){
            feet[n]={}
            stance[n]={}
          }
        }
      }
      tick(s,stepSize)
      out.stats.worker+=names.length
      for(const n of names){
        const p=s.people[n]
        for(const side of sides){
          const f=p.feet?.[side],supported=hasContact(p,side)
          observe(n,'worker '+side+' foot finite',finite(f)?0:Infinity,1)
          if(!supported){
            delete feet[n][side]
            delete stance[n][side]
            continue
          }
          const now=footprint(f),old=feet[n][side]
          const id=f.contact||null
          if(old){
            observe(n,'worker '+side+' consecutive support motion',distance(now,old.last),footTolerance)
          }
          if(old&&old.id===id){
            observe(n,'worker '+side+' stance drift',distance(now,old.anchor),footTolerance)
            old.last=now
          }else{
            feet[n][side]={id,anchor:now,last:now}
            stance[n][side]=++serial
          }
        }
        for(const side of sides)observe(n,'worker '+side+' reach error mismatch',reachFailure(stage,n,p,side),.006)
        observe(n,'worker cancellation queue leak',p.queue.length,24)
        for(const label of ['hand','left'])observe(n,'worker '+label+' finite',finite(p[label])?0:Infinity,1)
        emit('worker',n,s.time,p,stance[n])
      }
      wall+=stepSize/speed
      if(wall+1e-9<.03)continue
      wall-=.03
      prev=next
      next=snapshot(s,stance)
      for(const alpha of frame++%6===0?[.28,.77,.77,1]:[.57,1]){
        const view=between(prev,next,alpha),dt=(view.time-oldView)/speed
        const info={s:{...s,...view},dt,t:view.time/speed,alive:true,sameTime:dt===0}
        oldView=view.time
        for(const n of names){
          out.stats.viewer++
          const contact={}
          for(const side of sides){
            if(prev.stance[n][side]===next.stance[n][side])contact[side]=next.stance[n][side]
            else if(alpha===1)contact[side]=next.stance[n][side]
          }
          observers[n].inspect(view.people[n],{...info,name:n},contact,
            (metric,value,limit)=>observe(n,metric,value,limit,view.time))
          emit('viewer',n,view.time,view.people[n],contact)
        }
      }
    }
    return out
  }
}

export function report(out){
  return out.worst.map(r=>[r.seed,r.speed,r.name,r.label,r.time.toFixed(3),r.metric,
    Number.isFinite(r.value)?r.value.toFixed(4):String(r.value),r.limit].join(' | ')).join('\n')
}
