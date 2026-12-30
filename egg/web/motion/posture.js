// Shared by the IK renderer and sight in the simulation worker. All lengths
// here are in unscaled root space. No scene, skin or viewer state is needed.
const rad=Math.PI/180,clamp=x=>Math.max(0,Math.min(1,x))
const finite=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
// Keep a continuous slope as the shoulder starts and stops following a reach.
function ramp(x){
  const r=.12
  if(x<r)return Math.max(0,x+r)**2/(4*r)
  if(x>1-r)return 1-Math.max(0,1-x+r)**2/(4*r)
  return x
}
export function trunkPose(p,firm,studio,base,scale,volume,origin){
  const m=p.motor||{},j=p.joints||{}
  const cycle=m.cycle
  const arc=m.approach,move=arc||m
  const seat=p.sitProgress||m.stool||0,lean=move.lean||0
  const crouch=arc?.5*((p.crouch||0)+arc.crouch):p.crouch||0
  // Hinge at the hips over a low keyboard. The hands already fade out
  // for the worker's next action and the feet keep their world contacts.
  const typing=!seat&&!crouch&&!p.ground&&(m.instrument==='keyboard'||m.instrument==='desk'&&p.action?.standing)
  const desk=typing?Math.max(m.left?.keyed||0,m.right?.keyed||0):0
  const hinge=desk*Math.max(0,(firm?.43:.34)-lean-(cycle?.reach||0))
  const fall=clamp(m.fall||0),tip=m.fallRoll||0,pose=m.pose
  // The worker already blends out the standing weight bias while moving or doing precise work.
  const weight=pose?.weight||0,loose=(pose?.relax||0)*(pose?.stance||0)
  const spin=(move.turn||0)-.055*weight
  // A distant working palm draws its shoulder forward. Keep both feet bound to their world contacts.
  let reach=0,overhead=0
  if(!p.brace&&!seat&&!p.ground){
    for(const side of ['left','right']){
      const sign=side==='right'?1:-1,hand=sign>0?p.hand:p.left
      // The shoulder must already be forward when the fingers close.
      // Starting this solve only at ownership transfer jerks both knees.
      const taking=p.action?.op==='take'&&!p.action.both&&(p.action.hand||'right')===side
      const pressing=p.action?.op==='control'&&p.action.side===side
      if(!finite(hand)||!taking&&!pressing&&!(sign>0?p.held||p.lower:p.heldLeft))continue
      const sn=Math.sin(p.yaw||0),cs=Math.cos(p.yaw||0)
      const x=hand.x-p.x,z=hand.z-p.z
      const tmp={x:(x*cs+z*sn)/scale,y:(hand.y-(p.y||0))/scale,z:(z*cs-x*sn)/scale}
      const d=Math.hypot(tmp.x-sign*.19,tmp.y-1.39+crouch,tmp.z)
      const need=ramp((d-.62)/.30)*ramp((-tmp.z-.29)/.26)
      if(need>Math.abs(reach)){
        reach=sign*need
        overhead=need*ramp((tmp.y-1.68)/.26)
      }
    }
  }
  // Carry the taller rib cage over the loaded foot. Use the worker's
  // weight and stance so a stride, a reach or a deliberate lean wins.
  const balance=firm&&studio?loose*weight:0
  const shift=(move.shift||0)+.018*balance,drop=(move.drop||0)+.008*Math.abs(balance)
  const grounded=p.ground||p.action?.op==='getup'&&p.action.riseFloor!==false
  const back=grounded||p.ride?0:clamp(crouch/.64)*(.194*(1-seat))
  // The supporting hip is high, the free knee folds and the shoulders counter-rotate.
  // Under a push the pelvis follows the falling trunk, then levels against the ground.
  // As the elbows take weight the pelvis rolls back before the shoulders.
  // Roll onto the sitting bones before the thighs fold against the trunk.
  // Keep the feet in place while the load transfers from soles to pelvis.
  const fold=grounded?clamp((crouch-.31)/.31):0
  const rock=fold*fold*(3-2*fold)*(.55+.11*fall)*(1-(p.recline||0))
  const rollBack=.37*Math.sin(Math.PI*(p.recline||0))**2+rock
  const hipPitch=-(.24+.23*fall+.65*(p.recline||0))*lean-.045*loose-.68*hinge+rollBack
  const hipRoll=-.82*shift*(1-fall)+.14*weight-.30*tip+(cycle?.bank||0)
  origin.x=base.x;origin.y=base.y;origin.z=base.z;origin.x+=shift;origin.y-=crouch+drop
  // The ground flag changes before the hips move. Follow the actual
  // descent in both directions so the height correction never snaps.
  const floor=grounded?clamp(crouch/.62):0
  origin.y-=(base.y-.91)*Math.max(seat,floor)
  origin.z+=back-.18*Math.abs(reach)-.019*overhead-(m.advance||0)+.0015*volume*loose+.17*hinge
  // On a high board let the writing shoulder lead and rise, while the
  // pelvis stays over the two planted shoes.
  const nib=m.right?.nib,tool=nib?.board?nib.weight:m.boardWork||0,board=tool*(firm?.36:1)
  const lift=board*overhead
  // Side-bend the rib cage away from the raised shoulder. Keep the
  // hip orientation unchanged and use the same published pose in the viewer.
  const high=tool?(m.boardHigh??ramp((p.hand.y-p.y-1.73)/.24))*tool:0
  origin.z-=.013*board+(firm?.092:.14)*lift+.045*high
  const forward=(j.torsoPitch||0)*rad*(1-fall)-lean-.24*Math.abs(reach)+(cycle?.nod||0)-(cycle?.reach||0)-hinge-.01*lift+.13*high
  const yaw=-(j.torsoYaw||0)*rad*(1-fall)-spin+.32*reach+(cycle?.twist||0)+.08*board*reach+.04*high
  const roll=shift*1.25*(1-fall)-.16*weight+.043*balance-tip-.10*reach-.16*(m.close||0)+((m.left?.load||0)-(m.right?.load||0))*.012+.068*lift+(firm?.28:.39)*high
  Object.assign(origin,{hipPitch,spin,hipRoll,forward,yaw,roll,weight,loose,seat,floor,fall,firm,volume})
  if(m.seatSway&&seat){
    const {x,z}=m.seatSway,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const gain=seat/Math.max(.54,Math.hypot(x,z)/.17)
    origin.roll-=(x*c+z*s)*gain
    origin.forward-=(x*s-z*c)*gain
  }
  // Feet are already in world space. Express the body's approach in
  // the navigation root so the rig and the worker's eye agree.
  if(arc){
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw),u=Math.cos(arc.yaw),v=Math.sin(arc.yaw)
    const x=origin.x,z=origin.z
    origin.x=u*x-v*z+(c*arc.x+s*arc.z)/scale
    origin.z=v*x+u*z+(c*arc.z-s*arc.x)/scale
    origin.spin-=arc.yaw;origin.yaw-=arc.yaw
  }
  return origin
}
export function spineAngle(p,i,out){
  const {hipPitch,spin,hipRoll,forward,yaw,roll,weight,loose,firm,volume}=p
  const t=(i+1)/3
  // Distribute the curve around the lower back and rib cage, leaving the neck free for gaze.
  const arch=i===0?1:i===1?.54:0
  const pitch=hipPitch+(forward-hipPitch)*t+loose*((firm?.082:.102)*arch-.046*t)
  const bank=hipRoll+(roll-hipRoll)*t+.078*weight*arch
  out.x=pitch+.012*volume*t
  out.y=spin+(yaw-spin)*t
  out.z=bank
  return out
}
export function supportedHeight(p,{seat,floor,y},left,right){
  // A fully seated body is carried by the seat, so its legs do not lower it.
  if(p.seated&&seat>=1&&!p.recline)return y
  // Blend the two reach bounds through double support. A hard switch
  // between almost extended legs creates a visible snap in the shin.
  const amount=Math.max(p.motor?.approach?.bend||0,p.motor?.boarding||0),range=.024+.036*amount
  const envelope=(x,y)=>Math.min(x,y)-Math.max(0,range-Math.abs(x-y))**2/(4*range)
  const high=Math.min(y,left,right)
  const load=p.motor?.approach||p.motor?.boarding?amount:seat||floor||p.air||p.ride||p.crouch?0:clamp((p.motor?.drive||0)/.2)
  return load?high+(envelope(envelope(y,left),right)-high)*load:high
}

// Share the same stance model between the worker's eyes and the fitted rig.
export function separateRoll(p){
  const a=p.action,m=p.motor
  return m?.approach||m?.close||a?.op==='greet'||a?.op==='scope'||a?.run||a?.op==='walk'&&a.amount<0||
    p.crouch>.25||m?.drop>.12||p.ground||a?.op==='getup'
}
