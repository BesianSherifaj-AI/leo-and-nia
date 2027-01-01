import {seat,seatScrew,headPosition} from './fastening.js'
import {swing,drive} from './tool-contact.js'

// A stationary, level workpiece. Item metadata comes from the kit, never from the action.
const kinds=['nail','screw','hammer','driver']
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
  if(!own(s.items,id)||!w||w.benchKind!=='wood'||w.hidden||!(w.fixed>s.time)||!Number.isFinite(w.half?.[1])||w.half[1]<=0)
    return fail('Need a fixed wooden workpiece.')
  if(![w.x,w.y,w.z].every(Number.isFinite))return fail('Invalid workpiece position.')
  if(seating&&row||!seating&&(!row||!!row.nailId!==(k==='hammer')))return fail('Wrong tool for this fastening.')
  if(Object.values(s.people).some(q=>[q.held,q.heldLeft,q.belt,q.pocket].includes(woodId)||
    !seating&&[q.held,q.heldLeft,q.belt,q.pocket].includes(id)))return fail('Workpiece occupied.')
  const head=seating?[0,w.half[1],0]:headPosition(row)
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
    if(Object.values(s.fasteners||{}).some(x=>x.woodId===woodId&&Math.hypot(x.point[0],x.point[2])<.012))return fail('Seat occupied.')
    const base={woodId,point:head,axis:[0,-1,0],lengthM:Math.min(.05,2*w.half[1])}
    const fresh=k==='nail'?seat({...base,nailId:id,headRadiusM:.006,resistanceN:200}):
      seatScrew({...base,screwId:id,pitchM:.002,tip:obj.tip||'cross'})
    p[slot(hand)]=null
    ;(s.fasteners??={})[id]=fresh
    moveHead(s,id,fresh)
    return end(true,'Seated '+id)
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
  for(const key of ['x','y','z'])palm[key]=a.origin[key]+(goal[key]-a.origin[key])*t
}
