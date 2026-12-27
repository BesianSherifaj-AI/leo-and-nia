import {solids} from '../places.js'

// joinery-kitchen builds the vessel at (-.356, .936, .023) in a stand
// rotated by PI. The handle loops sit 171 mm either side of its axis.
const kitchen=solids.kitchen
export const stirPot={x:kitchen.x+.356,y:.936,z:kitchen.z-.023}
export const stirStation={x:stirPot.x,z:kitchen.z-kitchen.rz-.25,yaw:Math.PI}
// At the apex of the handle the loop runs along Z. Place the palm centre
// one tube radius plus a 16 mm palm pad outside it, along the grip normal.
const clearance=.009+.016
const left={x:stirPot.x+.171+.6*clearance,y:stirPot.y+.123+.8*clearance,z:stirPot.z}
const deg=180/Math.PI
const clamp=(x,b)=>Math.max(-b,Math.min(b,x))
function smooth(t){
  t=Math.max(0,Math.min(t,1))
  return t*t*(3-2*t)
}
function reach(from,to,t,lift){
  // Clear the front edge of the counter before extending either forearm.
  const u=smooth(t),h=smooth(t*1.6)
  return {x:from.x+(to.x-from.x)*u,y:from.y+(to.y-from.y)*h+lift*4*u*(1-u),z:from.z+(to.z-from.z)*u}
}
const grips={
  right:{normal:{x:.96,y:.28,z:0},curl:[.57,.57,.72,.74,.76]},
  left:{normal:{x:-.6,y:-.8,z:0},curl:[.53,.62,.66,.69,.71]}
}
export function stirGrip(p,side){
  const a=p.action
  if(a?.op!=='cook'||!a.spoon)return null
  const t=a.t-a.began,grip=grips[side]
  if(t>=.64)return grip
  if(t<=.17)return null
  const u=smooth((t-.17)/.42),close=smooth((t-.39)/.25)
  const sign=side==='right'?-1:1
  const x=sign*Math.cos(p.yaw)*(1-u)+grip.normal.x*u,y=grip.normal.y*u
  const z=sign*Math.sin(p.yaw)*(1-u)+grip.normal.z*u,d=Math.hypot(x,y,z)
  const loose=[.26,.19,.25,.31,.37]
  return {normal:{x:x/d,y:y/d,z:z/d},curl:grip.curl.map((v,i)=>loose[i]+(v-loose[i])*close)}
}

// Only the active cook step owns these contacts. Keep the spoon in the pot
// until the reaching fingers close. All positions here are in room metres.
export function stir(p,a,t,dt){
  const start=a.stirFrom??={hand:p.hand,left:p.left}
  const u=smooth(t/.64),j=p.joints??={}
  j.torsoPitch=-9*u
  const phase=Math.max(0,t-.64)*3.4,dx=.046*Math.sin(phase),dz=-.046*Math.cos(phase)
  j.torsoYaw=u*dx*47
  j.torsoPitch-=u*dz*24
  if(!p.face?.gaze){
    j.headYaw=-j.torsoYaw
    // The action's joints are released by the engine even on interruption.
    // Leave base pitch and any resident-selected gaze untouched.
    const dx=stirPot.x-p.x,dz=stirPot.z-p.z
    const eye=p.y+(1.6-(p.crouch||0))*(p.size||1)
    const pitch=(Math.atan2(stirPot.y+.1-eye,Math.hypot(dx,dz))-p.pitch)*deg-j.torsoPitch
    const target=clamp(pitch*.68,49)
    j.headPitch=(j.headPitch||0)+clamp(target-(j.headPitch||0),dt*120)
    j.eyePitch=(j.eyePitch||0)+clamp(clamp(pitch-target,24)-(j.eyePitch||0),dt*210)
  }
  const tip={x:stirPot.x+dx,y:stirPot.y+.062,z:stirPot.z+dz}
  // A rigid inclined shaft pivots slightly at the grip. A quieter elbow
  // pole lets the forearm trace the circle without rolling the shoulders.
  const x=-.053-.22*dx,z=-.071-.22*dz
  const grip={x:tip.x+x,y:tip.y+Math.sqrt(.224**2-x*x-z*z),z:tip.z+z}
  a.spoon={tip,grip}
  p.hand=reach(start.hand,{x:grip.x-.021,y:grip.y-.006,z:grip.z},t/.64,.054)
  p.left=reach(start.left,left,t/.61,.084)
  if(u===1){
    p.elbows??={}
    p.elbows.right={x:p.x-.284+.18*dx,y:p.y+1.105+.18*dz,z:p.z+.152+.38*dz}
  }
}
