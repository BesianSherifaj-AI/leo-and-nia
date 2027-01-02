// One clock per transfer, shared by the shoe, pelvis and contralateral arm.
// Reference points, not captured samples: Silder et al., J Biomech 41 (2008),
// tables 2–3 https://uwnmbl.engr.wisc.edu/pubs/jb08_silder.pdf and the swing
// timing of Arnold et al. https://pmc.ncbi.nlm.nih.gov/articles/PMC2795577/
// and https://pmc.ncbi.nlm.nih.gov/articles/PMC1866234/ (Fig. 1).
import * as capture from './motion/capture.js'
const unit=x=>Math.max(0,Math.min(1,x)),rad=Math.PI/180
export const ease5=x=>x*x*x*(10+x*(-15+6*x))
// C1 interpolation with zero tangent at an extremum. Knots are 1/8 step apart.
function curve(q,t){
  const f=unit(t)*8,i=Math.min(7,Math.floor(f)),u=f-i
  const a=q[i],b=q[i+1],d=b-a,prev=a-(q[i-1]??a),next=(q[i+2]??b)-b
  const m=d*prev>0?2*d*prev/(d+prev):0,n=d*next>0?2*d*next/(d+next):0
  return a+u*(m+u*(3*d-2*m-n+u*(m+n-2*d)))
}
// Integrate the velocity ramp analytically. The last step knows the exact
// stopping point even if a frame straddles the start of braking.
export function travel(a,t){
  const distance=Math.abs(a.amount),ramp=Math.min(.31,distance/a.pace),end=distance/a.pace+ramp
  if(t>=end)return distance
  const u=Math.max(0,Math.min(t,end-t))
  const x=u<ramp?u**3/(ramp*ramp)*(1-.5*u/ramp):u-.5*ramp
  return t>end*.5?distance-x*a.pace:x*a.pace
}
export function period(speed,spin,across,back,small,count){
  const pace=Math.max(.39,Math.min(.62,.731-.165*speed))
  const run=unit((speed-1.92)/1.1)
  // Tiny left/right cadence asymmetry belongs to the step, never to wall time.
  const variation=1+.012*Math.sin(count*2.42+.8)+(small?-.022:0)
  return Math.max(.235,Math.min(.62,(pace*(1-run)+.307*run)*variation
    -.054*Math.min(3,Math.abs(spin))-.115*across-.07*back))
}
const pitch=[0,-9,-18,-17,-9,-1,7,11,11]
const lift=[0,.014,.034,.054,.052,.033,.017,.009,0]
const jog=[0,.054,.135,.186,.162,.104,.047,.015,0]
const heel=[1,.29,0,0,0,0,0,0,0]
const toe=[0,0,0,0,0,.012,.105,.45,1]
const body=[1,.91,.52,.15,0,.11,.38,.68,1]
const rotation=[-1,-.97,-.72,-.36,.05,.45,.78,.965,1]
const arm=[-1,-.975,-.81,-.48,-.045,.34,.68,.92,1]
const loadKnee=[11,17,20,17,12,11,13,17,24]
const flexKnee=[27,40,53,61,57,45,29,15,11]
// Keep measured phase, but let the stance solver choose contact and distance.
export function recorded(channel,t,mix){
  return t+(curve(capture[channel],t)-t)*mix
}
export function runPace(a,speed,d,dt){
  // Use braking distance on the final leg. Give the foot planner the
  // remaining distance so it can place the last shoe before the stop.
  a.runLeft=Math.max(0,d)
  a.runSpeed=Math.min(speed,(a.runSpeed||0)+dt*8.2,Math.sqrt(16*a.runLeft))
  return a.runSpeed
}
// A body takes a moment to come round and to gather pace. Both states live
// on the action, so a new errand starts from rest.
export function turnPace(a,left,most,dt){
  const want=Math.max(-most,Math.min(most,left*10)),rate=a.turnRate||0
  a.turnRate=rate+Math.max(-32*dt,Math.min(32*dt,want-rate))
  const step=a.turnRate*dt
  return step*left>0?Math.sign(left)*Math.min(Math.abs(step),Math.abs(left)):0
}
// Walk on through a shallow corner and slow down for a sharp one.
export function walkPaceNow(a,speed,left,turn,dt){
  const off=Math.abs(turn),through=off>1.15?0:speed*Math.min(1,1.21-.6*off)
  const pace=a.paceNow??.3,aim=Math.min(through,Math.sqrt(10*Math.max(0,left))+.02)
  return a.paceNow=Math.max(Math.min(pace+5*dt,aim),pace-13*dt,0)
}
const smoothLift=t=>{const u=unit(t/.42);return u*u*(3-2*u)}
export function transfer(a,t,length,rise,small){
  const run=a.run||0,push=a.push||0,side=a.side==='left'?1:-1
  const stride=unit(length/1.16),energy=unit(length/.46+.3*Math.abs(Math.sin(a.dest.yaw-a.start.yaw)))
  const hard=unit(Math.abs(rise)/.24),power=push*(1-.55*hard)
  const sideGain=small?1.06:1,amp=power*(.76+.24*stride)
  const drive=amp*unit(length/.84)*(a.first?ease5(unit(t/.65)):1)
  const low=unit((1.32-(a.speed||0))/.7),fast=unit(((a.speed||0)-1.32)/.39)
  const arc=Math.sin(Math.PI*t)**2
  // The ankle has already rotated over the metatarsals when it leaves support.
  const carry=1-ease5(unit(t/.45)),swing=curve(pitch,t)*rad*(1-.52*run)*(.43+.57*smoothLift(t))
  const roll=(a.release||0)*carry+amp*(swing-.53*run*Math.sin(Math.PI*unit(t/.83))**2)
  // The heel is still rising as pressure leaves the toes.
  const pushOff=t<.875?curve(toe,t):.45+(t-.875)*(3.38+8.16*(t-.875))
  const tilt=(a.strike||0)*curve(heel,t)-.204*amp*pushOff
  const clearance=curve(lift,t)*(1-run)+curve(jog,t)*run
  const weight=curve(body,t)*.95+curve(capture.walkDrop,t)*.05
  const pump=curve(arm,t)*.53+.47*(curve(capture.walkArm,t)*(1-run)+curve(capture.jogArm,t)*run)
  const height=(.007+.027*energy)*arc*(1-power)+power*clearance*(.66+.34*stride)+hard*.069*arc
  return {
    roll,tilt,height,arc,
    // Hip, shoulder and wrist peaks are intentionally offset. The signed
    // angles reverse continuously when the other shoe begins its swing.
    turn:-side*curve(rotation,t)*amp*(.081+.029*run)*sideGain,
    arm:side*pump*drive*(.209+.051*run),
    elbow:run*curve(capture.jogElbow,t)*rad*.64+(1-run)*drive*(curve(capture.walkElbow,t)-14)*rad*.35,
    rebound:curve(capture.jogDrop,t),
    bank:side*arc*amp*.049*sideGain,
    nod:amp*(weight-.5)*.024,
    drive,
    drop:drive*(.023+weight*(.029-.012*low+.035*fast-.005*run)),
    stance:curve(loadKnee,t)+run*21*arc,
    flex:(curve(flexKnee,t)*(1-.22*arc)+.22*arc*curve(capture.walkKnee,t))*(1-.09*low)*(1-run)+curve(capture.jogKnee,t)*run
  }
}
