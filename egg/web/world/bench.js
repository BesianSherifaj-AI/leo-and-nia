import {seat,seatScrew,headPosition} from './fastening.js'
import {swing,drive} from './tool-contact.js'

// A stationary, level workpiece. Item metadata comes from the kit, never from the action.
const kinds=['nail','screw','hammer','driver']
// Mass and half sizes of the placed pieces, in metres. The hammer strikes with its underside and the
// driver turns with its lower end, so the heights match the reach used in benchStep.
const pieces={
  wood:{kg:2.1,half:[.15,.03,.1]},
  nail:{kg:.01,half:[.012,.05,.012]},
  screw:{kg:.01,half:[.012,.05,.012],tip:'cross'},
  hammer:{kg:.5,half:[.02,.045,.2]},
  driver:{kg:.15,half:[.018,.12,.018],tip:'cross'}
}
const names={wood:'wooden block',nail:'nail',screw:'screw',hammer:'hammer',driver:'screwdriver'}
// A clamp holds until it is released. fixed is a time, and this one never comes.
const ALWAYS=1e12
const jaws=[-1,1].map(side=>({name:'clamp',shape:'box',at:[5+side*4.3,3.53,5],size:[.6,2.5,1.5],tilt:[0,0,0],color:'#3b4a57',moves:'still',axis:'y',glow:false}))
export const isBenchPiece=t=>Object.hasOwn(pieces,t?.benchKind||'')
// The physical side of a placed piece, rebuilt from its kind alone.
export const benchItem=t=>({benchKind:t.benchKind,...structuredClone(pieces[t.benchKind]),...(t.clamped?{fixed:ALWAYS}:{})})
// Nails and screws are always numbered, the others from the second one on.
export function benchName(s,kind){
  const base=names[kind],taken=new Set(s.things.map(t=>t.name.toLowerCase())),numbered=kind==='nail'||kind==='screw'
  for(let n=1;;n++){const name=numbered||n>1?base+' '+n:base;if(!taken.has(name))return name}
}
// Both return the reason when it cannot be done.
export function clampWood(s,id){
  const t=s.things.find(t=>t.id===id),b=s.items[id]
  if(t?.benchKind!=='wood'||!b)return 'Only a wooden block can be clamped.'
  if(b.hidden)return 'The '+t.name+' is stored away. Take it out first.'
  if(Object.values(s.people).some(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(id)))return 'Somebody has the '+t.name+'. Put it down first.'
  if(Math.hypot(b.vx||0,b.vy||0,b.vz||0)>.05)return 'The '+t.name+' is still moving. Wait until it lies still.'
  if(t.clamped)return ''
  Object.assign(t,{clamped:true,parts:[...t.parts,...structuredClone(jaws)]});t.done=t.parts.length
  Object.assign(b,{fixed:ALWAYS,vx:0,vy:0,vz:0});s.thingRev=(s.thingRev||0)+1
  return ''
}
export function releaseWood(s,id){
  const t=s.things.find(t=>t.id===id)
  if(t?.benchKind!=='wood')return 'Only a wooden block can be clamped.'
  if(!t.clamped)return ''
  delete t.clamped;t.parts=t.parts.filter(p=>p.name!=='clamp');t.done=t.parts.length
  if(s.items[id])delete s.items[id].fixed
  s.thingRev=(s.thingRev||0)+1
  return ''
}
// The host may pick up anything: a block leaves its clamp, a nail or screw leaves its block.
export function freePiece(s,id){
  if(s.things.some(t=>t.id===id&&t.clamped))releaseWood(s,id)
  if(own(s.fasteners,id))delete s.fasteners[id]
}
// Places for more than one nail or screw along the block, the middle first.
const seats=w=>[0,.05,-.05,.1,-.1].filter(x=>!x||Math.abs(x)+.02<=w.half[0])
function seatOn(s,woodId,w){
  const free=x=>!Object.values(s.fasteners||{}).some(r=>r.woodId===woodId&&Math.hypot(r.point[0]-x,r.point[2])<.012)
  return [seats(w).find(free)??0,w.half[1],0]
}
const called=(s,id)=>s.things?.find(t=>t.id===id)?.name||id
const own=(o,id)=>o&&Object.hasOwn(o,id)&&!Object.hasOwn(Object.prototype,id)
export const isBenchTool=t=>kinds.includes(t?.benchKind)
const slot=hand=>hand==='left'?'heldLeft':'held'
const vec=(p,w)=>[p.x-w.x,p.y-w.y,p.z-w.z]
function moveHead(s,id,row){
  const w=s.items[row.woodId],b=s.items[id]
  if(!w||!b)return
  const [x,y,z]=headPosition(row)
  Object.assign(b,{x:w.x+x,y:w.y+y,z:w.z+z,vx:0,vy:0,vz:0})
}
export function followFasteners(s){
  if(!s.fasteners)return
  for(const [id,row] of Object.entries(s.fasteners)){
    if(!own(s.items,id)||!own(s.items,row.woodId))delete s.fasteners[id]
    else moveHead(s,id,row)
  }
}
export function benchStep(s,n,p,a,end){
  const {tool,target,hand}=a,fail=msg=>end(false,msg)
  const obj=own(s.items,tool)&&s.items[tool]
  if(!isBenchTool(obj)||obj.hidden||p[slot(hand)]!==tool||p.fall||p.away||p.ride||p.brace)return fail('Hold the tool with one hand first.')
  const k=obj.benchKind,seating=k==='nail'||k==='screw'
  const id=seating?tool:target,row=own(s.fasteners,id)&&s.fasteners[id]
  const woodId=seating?target:row?.woodId,w=own(s.items,woodId)&&s.items[woodId]
  if(!own(s.items,id)||!w||w.benchKind!=='wood'||w.hidden||!Number.isFinite(w.half?.[1])||w.half[1]<=0)
    return fail('Need a fixed wooden workpiece.')
  if(!(w.fixed>s.time))return fail('The '+called(s,woodId)+' is not clamped and would slip. Ask the host to clamp it, then try again.')
  if(![w.x,w.y,w.z].every(Number.isFinite))return fail('Invalid workpiece position.')
  if(seating&&row||!seating&&(!row||!!row.nailId!==(k==='hammer')))return fail('Wrong tool for this fastening.')
  if(Object.values(s.people).some(q=>[q.held,q.heldLeft,q.belt,q.pocket].includes(woodId)||
    !seating&&[q.held,q.heldLeft,q.belt,q.pocket].includes(id)))return fail('Workpiece occupied.')
  const head=seating?a.seat??=seatOn(s,woodId,w):headPosition(row)
  const lift=k==='hammer'?.12*Math.min(1,Math.max(0,(.5-a.t)/.1)):0
  const offset=seating?0:k==='hammer'?.045:.12
  const goal={x:w.x+head[0],y:w.y+head[1]+lift+offset,z:w.z+head[2]}
  if(Math.hypot(goal.x-p.x,goal.z-p.z)>.85||Math.abs(goal.y-p.y-1.15)>.75)return fail('Move closer to the bench.')
  const palm=p[hand==='left'?'left':'hand']
  const pos=vec(palm,w);pos[1]-=offset
  const gap=Math.hypot(...pos.map((x,i)=>x-head[i]))
  if(!seating&&!Number.isSafeInteger((row.lastStrike??row.lastTurn)+1))return fail('Invalid contact sequence.')
  if(a.t>=.4&&k==='hammer'&&a.prev&&a.prev[1]>head[1]&&pos[1]<=head[1]+1e-7){
    const to=[pos[0],Math.min(pos[1],head[1]),pos[2]]
    if(!(obj.kg>0&&obj.kg<=20))return fail('Unknown hammer mass.')
    const next=swing(row,row.lastStrike+1,a.prev,to,a.t-a.prevTime,obj.kg)
    s.fasteners[id]=next
    return end(next.depthM>row.depthM,'Nail depth '+(next.depthM*1000).toFixed(2)+' mm')
  }
  if(a.t>.4&&seating&&gap<.012){
    if(Object.values(s.fasteners||{}).some(x=>x.woodId===woodId&&Math.hypot(x.point[0]-head[0],x.point[2]-head[2])<.012))return fail('Seat occupied.')
    const base={woodId,point:head,axis:[0,-1,0],lengthM:Math.min(.05,2*w.half[1])}
    const fresh=k==='nail'?seat({...base,nailId:id,headRadiusM:.006,resistanceN:200}):
      seatScrew({...base,screwId:id,pitchM:.002,tip:obj.tip||'cross'})
    p[slot(hand)]=null
    ;(s.fasteners??={})[id]=fresh
    moveHead(s,id,fresh)
    return end(true,'Seated '+called(s,id))
  }
  if(a.t>.55&&k==='driver'&&gap<=.001){
    const next=drive(row,row.lastTurn+1,pos,[0,-1,0],obj.tip||'cross',a.reverse?-Math.PI:Math.PI)
    s.fasteners[id]=next
    if(a.reverse&&next.depthM===0&&next.depthM<row.depthM)delete s.fasteners[id]
    return end(next.depthM!==row.depthM,'Screw depth '+(next.depthM*1000).toFixed(2)+' mm')
  }
  if(a.t>1.2)return fail('Tool did not reach the contact point.')
  a.prev=pos;a.prevTime=a.t
  const t=Math.min(1,a.t/.35)
  // Down to a low block like the pickup does: bend and turn to it. Leaving the action straightens up again.
  const bend=Math.min(.8,Math.max(0,1.02-(w.y+head[1]+offset-p.y)))
  if(bend>a.bend){
    const turn=Math.atan2(goal.x-p.x,p.z-goal.z)-a.yaw
    p.crouch=a.bend+(bend-a.bend)*t;a.contactBend=true
    p.yaw=a.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*t
  }
  for(const key of ['x','y','z'])palm[key]=a.origin[key]+(goal[key]-a.origin[key])*t
}
