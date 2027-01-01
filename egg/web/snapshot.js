import {muscleNames} from './muscles.js'
import {consoleTVWireFrame} from './console-tv.js'

const unseen=new Set(['bag','sense','queue','action','gait','lower','seatAnchor','pass','touch','quiet','armsHeld','setDown'])
const bulky=new Set(['playing','cells','notes','points','strokes','path','script','ops','log','next','options','moves','keys','changes','routine','now','arms','list','legs','jobs','job','state','plan','under','lines','frames','thing'])
const small=v=>v===undefined||v===null||v===false||v===0||v===''||typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length||Array.isArray(v)&&!v.length

export const compact=(k,v)=>typeof v==='number'?Math.round(v*1e4)/1e4:v
export const outline=o=>o&&Object.fromEntries(Object.entries(o).filter(([k])=>!bulky.has(k)))

// Keep the last measured player seat transfer even if it begins and ends
// between packets. This event is runtime-only and never becomes save data.
const seatPoses=new WeakMap()
export function seatPose(p){
  const pose=seatPoses.get(p)
  if(pose)return {op:pose.op,at:pose.at}
}
export function recordSeatPose(p,action){
  if(seatPoses.get(p)?.action===action)return
  seatPoses.set(p,{action,op:action.op,at:Date.now()})
}

export function personSnapshot(p){
  const out={}
  for(const k in p)if(!unseen.has(k)&&!small(p[k]))out[k]=p[k]
  out.x=p.x;out.y=p.y;out.z=p.z;out.yaw=p.yaw;out.pitch=p.pitch||0;out.crouch=p.crouch||0
  if(p.action)out.action=outline(p.action)
  if(p.action?.op==='muscle'){
    // The Stage gets palette coordinates only. Keep names, commands and
    // unrelated actions' level fields out of the public schema.
    const index=muscleNames.indexOf(p.action.muscle),level=p.action.level
    if(index>=0&&Number.isFinite(level)&&level>=0&&level<=1){
      out.action.muscleIndex=index
      out.action.muscleLevel=level
    }
  }
  if(p.lower)out.lower={bend:p.lower.bend,nib:p.lower.nib,medium:p.lower.medium,pigment:p.lower.pigment}
  return out
}

export function worldSnapshot(s,{printer,gearFor}={}){
  return {time:s.time,
    people:Object.fromEntries(Object.entries(s.people).map(([n,p])=>[n,personSnapshot(p)])),
    items:Object.fromEntries(Object.entries(s.items).map(([id,b])=>[id,{x:b.x,y:b.y,z:b.z,...(b.hidden?{hidden:true}:{})}])),
    sky:s.sky,locked:!!s.locked,printer,
    pot:s.pot?{at:s.pot.at,state:s.pot.state,by:s.pot.by}:null,
    scope:s.scope||null,boxOpen:s.boxOpen||0,scenery:!!s.scenery,score:s.score||null,
    gear:Object.fromEntries(s.things.map(t=>{
      const gear=gearFor(t),frame=consoleTVWireFrame(gear?.display?.frame)
      return [t.id,frame?{...gear,display:{...gear.display,frame}}:gear]
    })),spin:s.grid.spin,
    darts:s.grid.darts.map(({id,kind,color,x,y,z,burst,rest,at})=>({id,kind,color,x,y,z,at,...(burst?{burst}:{}),...(rest?{rest}:{})}))}
}

export function serializeSnapshot(data){return JSON.stringify(data,compact)}
