import {eyePoint} from '../senses.js'
import {gazeAngles} from '../express.js'

// Match the helmet pivot in arenaKit, including a turned or lowered head.
function helmet(s,n){
  const p=s.people[n],eye=eyePoint(s,n),{headYaw:a,headPitch:b}=gazeAngles(p,eye)
  const back=.092*Math.cos(b)+.001*Math.sin(b)
  return {x:eye.x-back*Math.sin(a),y:eye.y+.001*Math.cos(b)-.092*Math.sin(b),z:eye.z+back*Math.cos(a)}
}

// The feet are already staggered by stride. Settle over the rear shoe,
// then transfer weight to the lead shoe through the submitted stroke.
export const guardDepth=.058
export function highGuard(s,n,lead,pulse,dt){
  const p=s.people[n],m=p.motor,settled=Math.min(1,p.crouch/guardDepth)
  m.advance+=(-.089*settled+.132*pulse-m.advance)*(1-Math.exp(-17*dt))
  // Keep the staggered feet down. The two guards transfer weight on
  // their own beat and commit to the striking side during a punch.
  const load=settled*(1-pulse)*Math.sin(4.3*s.time+(s.arena.match.players[0]===n?0:1.8))
  m.shift+=lead*(.029*pulse-.009*settled+.013*load)
  m.drop+=.006*(settled+load)
  m.lean+=.029*load
  const head=helmet(s,n),sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
  return (goals,sign,target,u)=>{
    const hand=sign<0?'left':'right',front=sign===lead
    const r=sign*(front?.199:.214),v=front?.315:.296
    const hold={x:head.x+cs*r+sn*v,y:head.y-(front?.053:.069),z:head.z+sn*r-cs*v}
    for(const k of ['x','y','z'])target[k]=hold[k]+u*(target[k]-hold[k])
    // A low pole keeps the forearm upright, folding beside the ribs.
    goals[hand+'Elbow']={x:p.x+cs*sign*.228+sn*.14,y:head.y-.36,z:p.z+sn*sign*.228-cs*.14}
  }
}

function separate(h,v,r,p,sign){
  const x=h.x-v.x,y=h.y-v.y,z=h.z-v.z,d=Math.hypot(x,y,z)
  if(d>=r)return false
  const push=r-d
  h.x+=push*(d?x/d:sign*Math.cos(p.yaw))
  h.y+=push*(d?y/d:0)
  h.z+=push*(d?z/d:sign*Math.sin(p.yaw))
  return true
}

// Shared hand IK bounds the bare palm. Project the padded surface too,
// iterating where the two guards and a ducking helmet meet at once.
export const gloveSpace=.225 // two 112 mm shells, with 1 mm of clearance
const helmetSpace=.28 // allow for a moving eye pivot between worker updates
export function guardContact(s,n,other){
  const p=s.people[n],q=s.people[other],own=helmet(s,n),opp=helmet(s,other)
  clear(p,q,own,opp)
  // The second boxer's head may have moved into a previously solved
  // glove during a duck. Resolve that contact before publishing the pose.
  if([q.hand,q.left].some(h=>Math.hypot(h.x-own.x,h.y-own.y,h.z-own.z)<helmetSpace))clear(q,p,opp,own)
}
function clear(p,q,own,opp){
  for(let i=0;i<12;i++){
    let moved=false
    for(const side of [-1,1]){
      const h=side<0?p.left:p.hand
      moved=separate(h,side<0?p.hand:p.left,gloveSpace,p,side)||moved
      moved=separate(h,q.hand,gloveSpace,p,side)||moved
      moved=separate(h,q.left,gloveSpace,p,side)||moved
      moved=separate(h,own,helmetSpace,p,side)||moved
      moved=separate(h,opp,helmetSpace,p,side)||moved
    }
    if(!moved)break
  }
}
