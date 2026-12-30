import {gazeAngles} from './express.js'
import {gravity as G} from './weight.js'

// Shader palette order. One contiguous bank for the left side, then the right.
export const muscleNames=Object.freeze([
  'deltoid_front','deltoid_middle','deltoid_back','pectoralis','latissimus','trapezius',
  'biceps','triceps','brachialis','forearm_flexors','forearm_extensors','brachioradialis',
  'abdominals','external_oblique','internal_oblique','erector','gluteus_maximus','gluteus_medius',
  'adductors','rectus_femoris','vastus_lateralis','vastus_medialis','biceps_femoris',
  'semitendinosus','gastrocnemius','soleus','tibialis','neck_front','neck_back','hand'
])
const N=muscleNames.length,sides=['left','right'],rad=Math.PI/180
const unit=x=>Math.min(1,Math.max(0,x)),num=x=>Number.isFinite(x)?x:0
const point=p=>p&&Number.isFinite(p.x+p.y+p.z)
const sideOK=s=>s==='both'||sides.includes(s)
const label=i=>sides[+(i>=N)]+' '+muscleNames[i%N].replaceAll('_',' ')
const indices=(i,side)=>side==='both'?[i,i+N]:[side==='left'?i:i+N]

// The renderer has the final IK chains. The headless worker uses the solved
// contact points and segment lengths from the motor, including its joint limits.
function chain(skeleton,k){
  const {byName:bones,marks}=skeleton||{}
  if(!bones)return null
  const links=['upperarm','lowerarm','hand','thigh','calf','foot'].map(name=>bones[name+k])
  if(!links.every(b=>b?.matrixWorld?.elements))return null
  const points=links.map(()=>({x:0,y:0,z:0}))
  const mark=marks?.['palm'+k]
  if(Array.isArray(mark)&&mark.length===3&&mark.every(Number.isFinite))points.push({x:0,y:0,z:0})
  return ()=>{
    links[2].updateWorldMatrix(true,false)
    links[5].updateWorldMatrix(true,false)
    for(let i=0;i<6;i++){
      const e=links[i].matrixWorld.elements,p=points[i]
      p.x=e[12];p.y=e[13];p.z=e[14]
    }
    if(points[6]){
      const e=links[2].matrixWorld.elements,[x,y,z]=mark,p=points[6]
      p.x=e[0]*x+e[4]*y+e[8]*z+e[12]
      p.y=e[1]*x+e[5]*y+e[9]*z+e[13]
      p.z=e[2]*x+e[6]*y+e[10]*z+e[14]
    }
    return points
  }
}
// Project the moment onto the hinge. A load can require extension instead
// of flexion, e.g. with the upper arm held overhead. At full extension the
// hinge plane is ambiguous, so use the horizontal lever for bracing.
function bend(a,b,c,hinge,grip){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,u=c.x-b.x,v=c.y-b.y,w=c.z-b.z
  const dot=x*u+y*v+z*w,lower=u*u+v*v+w*w,square=(x*x+y*y+z*z)*lower
  if(hinge){
    const cross=Math.sqrt(Math.max(0,square-dot*dot))
    // A nearly straight elbow can change the sign of its inferred hinge
    // axis in a single frame. Fade from bracing into the signed projection
    // between about 1 and 7 degrees, independent of the wearer's stature.
    const s=square>1e-12?unit((cross/Math.sqrt(square)-.02)/.10):0
    const blend=s*s*(3-2*s),factor=blend?blend/cross:0
    hinge.lever=factor*(v*dot-y*lower)+(1-blend)*Math.hypot(u,w)
    // The wrist defines the axis even when the loaded hand turns.
    if(grip){
      const dx=grip.x-b.x,dy=grip.y-b.y,dz=grip.z-b.z
      hinge.grip=factor*(v*(x*dx+y*dy+z*dz)-y*(u*dx+v*dy+w*dz))+(1-blend)*Math.hypot(dx,dz)
    }
  }
  return square>1e-12?Math.acos(Math.max(-1,Math.min(1,dot/Math.sqrt(square)))):0
}

export function createMuscles({who,skeleton}={}){
  const values=new Float32Array(2*N),fatigue=new Float32Array(2*N)
  // A shortened biceps changes contour even when supported. Keep that
  // passive deformation out of the resident's strain and fatigue estimates.
  const active=new Float32Array(2*N),shortening=new Float32Array(2)
  // Keep exertion available to the resident at its full measured scale.
  // The skin responds to ordinary movement with only part of the fitted lift.
  const contraction=new Float32Array(2*N)
  const demand=new Float32Array(2*N),intent=new Float32Array(2*N),time=new Float64Array(2*N)
  const chains=[chain(skeleton,'_l'),chain(skeleton,'_r')]
  const socket={x:0,y:0,z:0},hinge={lever:0}
  const previous=new Float32Array(16)
  let ready=false
  function tense(name,side,v,seconds=Infinity){
    const i=muscleNames.indexOf(name)
    if(i<0||!sideOK(side)||!Number.isFinite(v)||v<0||v>1||
      !(seconds===Infinity||Number.isFinite(seconds)&&seconds>0))return false
    for(const at of indices(i,side)){intent[at]=v;time[at]=v?seconds:0}
    return true
  }
  function speed(i,angle,dt){
    const delta=angle-previous[i]
    previous[i]=angle
    return ready?Math.max(-1,Math.min(1,delta/(dt*6))):0
  }
  function update(dt,p={},load){
    if(!Number.isFinite(dt)||dt<=0)return
    const m=p.motor||{},j=p.joints||{},a=p.action,feet=p.feet
    const yaw=num(p.yaw),sn=Math.sin(yaw),cs=Math.cos(yaw)
    const size=num(p.size)||1,bodyKg=num(p.sense?.body?.bodyKg)||70*size**3
    const carriedKg=num(p.sense?.body?.loadKg)||(num(load?.left)+num(load?.right))
    const forward=q=>(q.x-num(p.x))*sn-(q.z-num(p.z))*cs
    const right=q=>(q.x-num(p.x))*cs+(q.z-num(p.z))*sn
    const pitch=num(m.lean)-num(j.torsoPitch)*rad,twist=num(j.torsoYaw)*rad+num(m.turn)
    const crouch=num(p.crouch),seated=p.seated||p.ground||p.ride
    const hipF=num(m.advance)-(seated?0:.194*unit(crouch/.64)*(1-num(p.sitProgress)))
    const baseF=hipF+.49*Math.sin(pitch),bank=num(m.fallRoll)+num(m.shift)
    const aim=gazeAngles(p),turn=aim.headYaw-yaw-num(j.torsoYaw)*rad
    const neck=aim.headPitch-num(j.torsoPitch)*rad,look=Math.atan2(Math.sin(turn),Math.cos(turn))
    const support=num(feet?.left?.support)+num(feet?.right?.support)
    const projected=a?.op==='muscle'&&a.muscle===undefined&&Number.isInteger(a.muscleIndex)&&a.muscleIndex>=0&&a.muscleIndex<N
    const selected=projected?a.muscleIndex:a?.op==='muscle'?muscleNames.indexOf(a.muscle):-1
    for(let k=0;k<2;k++){
      const side=sides[k],sign=k?1:-1,i=N*k,h=m[side]||{},foot=feet?.[side]
      const kg=Math.max(0,Number.isFinite(load?.[side])?load[side]:num(h.load))
      const bones=chains[k]?.(),palm=bones?.[2]??(k?p.hand:p.left),elbow=bones?.[1]??p.elbows?.[side]
      const shoulder=bones?.[0],lift=num(j[side+'Shoulder'])*rad+pitch,out=num(j[side+'ShoulderOut'])*rad
      const sf=shoulder?forward(shoulder):baseF-.21*sign*Math.sin(twist)
      const sr=shoulder?right(shoulder):num(m.shift)+.21*sign*Math.cos(twist)
      const ef=point(elbow)?forward(elbow)-sf:.29*Math.sin(lift)
      const er=point(elbow)?sign*(right(elbow)-sr):.29*Math.sin(out)*Math.cos(lift)
      const angle=num(j[side+'Elbow'])*rad
      const hf=point(palm)?forward(palm)-sf:ef+.29*Math.sin(lift+angle)
      const hr=point(palm)?sign*(right(palm)-sr):er+.29*Math.sin(out)*Math.cos(lift+angle)
      // Gravitational moments in Nm about the shoulder and elbow. Count
      // upper arm and forearm at their centres and the object at the grip.
      const upper=bodyKg*.028,lower=bodyKg*.022,gravity=G*(1-unit(num(h.support)))
      const contact=bones?.[6],gf=contact?forward(contact)-sf:hf,gr=contact?sign*(right(contact)-sr):hr
      const front=gravity*(kg*gf+.5*lower*hf+.5*(lower+upper)*ef)/46
      const outer=gravity*(kg*gr+.5*lower*hr+.5*(lower+upper)*er)/46
      socket.x=num(p.x)+sr*cs+sf*sn
      socket.y=num(p.y)+.925+.49*Math.cos(pitch)-crouch-num(m.drop)
      socket.z=num(p.z)+sr*sn-sf*cs
      hinge.lever=Math.hypot(hf-ef,hr-er)
      const flexion=point(elbow)&&point(palm)?bend(shoulder??socket,elbow,palm,hinge,contact):angle
      // Palm and elbow contacts alone do not specify the solved hinge.
      // Where there is no rig, use only an explicitly supplied joint angle.
      const curl=unit(((bones?flexion:angle)-.36)/1.96)
      shortening[k]+=(curl*curl*(3-2*curl)-shortening[k])*(1-Math.exp(-24*dt))
      const elbowNm=gravity*(kg*(contact?hinge.grip:hinge.lever)+.5*lower*hinge.lever)
      const v=8*k
      const curlRate=speed(v,flexion,dt),sweep=speed(v+1,ef/.29,dt),raise=speed(v+2,er/.29,dt)
      const flex=unit(elbowNm/27)+.52*unit(curlRate),extend=unit(-elbowNm/31)+.53*unit(-curlRate)
      const wrist=num(j[side+'Wrist'])*rad,wristRate=speed(v+3,wrist,dt)
      const fingers=h.curl
      const grasp=fingers?(num(fingers.thumb)+num(fingers.index)+num(fingers.middle)+num(fingers.ring)+num(fingers.pinky))*.2:0
      const grip=unit(kg*.105+.91*unit((grasp-.26)/.74)+num(j[side+'Hand'])/120)
      const effort=num(h.effort)
      demand[i]=unit(front)+.44*unit(sweep)+.15*effort
      demand[i+1]=unit(outer)+.46*unit(raise)+.14*effort
      demand[i+2]=unit(-front)+.45*unit(-sweep)
      demand[i+3]=.52*unit(front)+.48*unit(-outer)+.37*unit(-raise)
      demand[i+4]=.52*unit(-front)+.38*unit(-raise)+.27*kg/8
      demand[i+5]=.44*Math.abs(outer)+.27*Math.abs(front)+kg*.047+.16*effort
      demand[i+6]=flex
      demand[i+7]=extend+.12*effort+.1*kg/8
      demand[i+8]=.81*flex+.1*effort
      demand[i+9]=.9*grip+.45*unit(wristRate)+.24*unit(wrist)
      demand[i+10]=.32*grip+.47*unit(-wristRate)+.24*unit(-wrist)
      demand[i+11]=.6*flex+.45*grip
      const rotation=sign*(twist+.42*speed(v+4,twist,dt)),sideLoad=sign*bank
      const backMoment=G*(bodyKg*.54*.30*Math.sin(pitch)+kg*(sf+gf-hipF))/130
      demand[i+12]=.52*Math.abs(pitch)+.48*unit(-backMoment)+.17*effort
      demand[i+13]=unit(rotation)+unit(-sideLoad)+.25*Math.abs(backMoment)
      demand[i+14]=unit(-rotation)+unit(sideLoad)+.19*Math.abs(backMoment)
      demand[i+15]=unit(backMoment)+.25*Math.abs(bank)+kg*.02
      const hip=bones?.[3],knee=bones?.[4]??p.knees?.[side],ankle=bones?.[5]??foot
      const af=point(ankle)?forward(ankle):0
      // Normal stance omits explicit knees. Solve the motor's two .403 m
      // links in the sagittal plane, including ankle height over the sole.
      const dy=.806-crouch-num(m.drop)-(point(foot)?foot.y-num(p.y):0)
      const distance2=dy*dy+(af-hipF)**2
      const kf=point(knee)?forward(knee):(af+hipF)*.5+
        dy*Math.sqrt(Math.max(0,.403**2/Math.max(.001,distance2)-.25))
      const share=p.air||p.ride?0:support?num(foot?.support)/support:!feet&&(bones||crouch)?.5:0
      const force=p.sense?.body?.contacts?.find(c=>c.part===side+' foot')?.forceN??
        share*(bodyKg+carriedKg)*(G+Math.min(30,num(m.landing)/.12))*(seated?.24:1)
      const kneeMoment=force*(kf-af)/125,hipMoment=force*(af-(hip?forward(hip):hipF))/145
      const kneeAngle=bones?bend(hip,knee,ankle):num(j[side+'Knee'])*rad+crouch*2.6
      const kneeRate=speed(v+5,kneeAngle,dt),hipRate=speed(v+6,kf-hipF,dt)
      const leg=num(h.legEffort),roll=num(foot?.roll)-num(foot?.slope)+num(j[side+'Ankle'])*rad
      // The heel rises about the ball of the foot. Older contacts can omit
      // the pivot, so estimate its lever from the loaded plantar flexion.
      const push=unit((-roll-.025)/.25)
      const lever=Math.max(0,num(foot?.pivot),.135*push)
      const calf=force*(.045+lever)/105+.24*push
      const quads=unit(kneeMoment)+.5*unit(-kneeRate)+.42*leg
      const hamstrings=unit(-kneeMoment)+.47*unit(kneeRate)+.23*unit(hipMoment)
      demand[i+16]=unit(hipMoment)+.52*leg+.39*unit(-hipRate)
      demand[i+17]=.29*leg+share*unit(Math.abs(bank)*4+num(m.drive)*.37)
      demand[i+18]=.25*leg+.43*unit(-sideLoad)+.22*unit(-hipMoment)
      demand[i+19]=.78*quads+.45*unit(hipRate)
      demand[i+20]=quads
      demand[i+21]=.89*quads+.15*leg
      demand[i+22]=hamstrings+.13*leg
      demand[i+23]=.84*hamstrings+.24*unit(hipMoment)
      demand[i+24]=calf+.18*leg
      demand[i+25]=.85*calf+.2*quads
      demand[i+26]=.54*unit(roll)+.21*unit(-kneeRate)+.14*(1-share)*num(m.drive)
      const nod=speed(v+7,neck,dt)
      demand[i+27]=.45*unit(neck)+.72*unit(-sign*look)+.32*unit(nod)
      demand[i+28]=.47*unit(-neck)+.56*unit(sign*look)+.29*unit(-nod)+.16*Math.abs(pitch)
      demand[i+29]=grip
    }
    ready=true
    const rise=1-Math.exp(-dt*18),fall=1-Math.exp(-dt*9)
    for(let i=0;i<values.length;i++){
      const k=i%N,physical=unit(num(demand[i]))
      const commanded=k===selected&&(a.side==='both'||a.side===sides[+(i>=N)])
      if(commanded)intent[i]=time[i]=0
      const voluntary=commanded?unit(num(projected?a.muscleLevel:a.level)):intent[i]
      const target=Math.max(physical,voluntary)
      // A loaded muscle may be working hard without a deliberate display.
      // A raised chin has a much smaller range of motion than the limbs.
      const natural=Math.min(1/3,physical*(k===27?1:.56))
      const shape=Math.max(natural,voluntary)
      // Split a short hold at its actual expiry, even on a slow frame.
      if(time[i]>0&&time[i]<dt){
        const t=time[i]
        active[i]+=(target-active[i])*(1-Math.exp(-t*(target>active[i]?18:9)))
        active[i]+=(physical-active[i])*(1-Math.exp(-(dt-t)*(physical>active[i]?18:9)))
        contraction[i]+=(shape-contraction[i])*(1-Math.exp(-t*(shape>contraction[i]?18:9)))
        contraction[i]+=(natural-contraction[i])*(1-Math.exp(-(dt-t)*(natural>contraction[i]?18:9)))
      }else{
        active[i]+=(target-active[i])*(target>active[i]?rise:fall)
        contraction[i]+=(shape-contraction[i])*(shape>contraction[i]?rise:fall)
      }
      const use=values[i]=active[i]
      // Same exertion/recovery constants as the worker's touch estimates.
      fatigue[i]=unit(fatigue[i]+Math.min(dt,1)*(use*use*(1-fatigue[i])/24-(1-use)*fatigue[i]/14))
      if(time[i]>0&&Number.isFinite(time[i])){
        time[i]-=dt
        if(time[i]<=1e-8)intent[i]=time[i]=0
      }
    }
    for(let k=0;k<2;k++){
      const i=k*N
      values[i+6]=Math.max(values[i+6],.57*shortening[k])
      values[i+8]=Math.max(values[i+8],.32*shortening[k])
      contraction[i+6]=Math.max(contraction[i+6],Math.min(1/3,.5*shortening[k]))
      contraction[i+8]=Math.max(contraction[i+8],.18*shortening[k])
    }
  }
  function info(name,side){
    if(!ready)return 'No muscle measurements yet.'
    const i=muscleNames.indexOf(name)
    const at=i>=0&&sideOK(side)?indices(i,side):null
    const peak=a=>a.reduce((best,v,k)=>v>a[best]?k:best,0)
    const strain=at||[peak(active)],tired=at||[peak(fatigue)]
    const describe=(a,keys)=>keys.map(k=>label(k)+' '+Math.round(100*a[k])+'% ('+
      (a[k]<.005?'none':a[k]<.3?'low':a[k]<.65?'moderate':'high')+')').join(', ')
    return 'Estimated strain '+describe(active,strain)+'. Estimated fatigue '+describe(fatigue,tired)+'.'
  }
  return {names:muscleNames,values,contraction,tense,update,info}
}

// No render loop is needed for a resident to sense their own effort. Keep the
// filters out of saves and snapshots. The timed action itself is plain data.
const observers=new WeakMap()
export function muscleAction(a){
  if(!muscleNames.includes(a.muscle)||!sideOK(a.side))throw Error('Choose a listed muscle and left, right or both.')
  if(!Number.isFinite(a.seconds)||a.seconds<.1||a.seconds>20)throw Error('Choose 0.1 to 20 seconds.')
  const level=a.cmd==='relax'?0:a.level
  if(!['tense','relax'].includes(a.cmd)||!Number.isFinite(level)||level<0||level>1||a.cmd==='relax'&&'level' in a)
    throw Error('Choose tense with effort from 0 to 1 or relax.')
  return {op:'muscle',target:'',muscle:a.muscle,side:a.side,level,seconds:a.seconds}
}
export function muscleInfo(p){
  return observers.get(p)?.info()||'No muscle measurements yet.'
}
export function observeMuscles(p,dt){
  let controller=observers.get(p)
  if(!controller){controller=createMuscles();observers.set(p,controller)}
  controller.update(dt,p,{left:p.motor?.left?.load,right:p.motor?.right?.load})
  const a=p.action
  if(a?.op==='muscle'&&a.t+1e-8>=a.seconds)
    return (a.level?'Tensed at '+Math.round(a.level*100)+'%':'Released voluntary effort')+
      ' for '+a.seconds+' s. '+controller.info(a.muscle,a.side)
}
