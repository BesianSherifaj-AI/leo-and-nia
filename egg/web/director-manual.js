import {body,distance,fov,hidden,barred,mix,safe,within} from './framing.js'
import {gazeAngles,gazePoint} from './express.js'
import {defaultShot} from './director-settings.js'

const angles=[0,.68,-.68,1.4,-1.4,2.2,-2.2,Math.PI]
const shoulders=[-.35,.35,-.47,.47,-.23,.23,-.6,.6]
const pairs=[.24,-.24,Math.PI+.24,Math.PI-.24,.68,-.68,2.2,-2.2]
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
const depth=(pos,target,p)=>p.reduce((sum,v,i)=>sum+(v-pos[i])*(target[i]-pos[i]),0)/distance(pos,target)
const ease=t=>t*t*(3-2*t)
const polar=(p,yaw,d,lift)=>[p[0]+Math.sin(yaw)*d,p[1]+lift,p[2]-Math.cos(yaw)*d]

function targetOf(s,ref){
  const [kind,id]=[ref.slice(0,ref.indexOf(':')),ref.slice(ref.indexOf(':')+1)]
  if(kind==='person'){
    const p=Object.hasOwn(s.people,id)&&s.people[id]
    if(!finite(p)||p.away||p.hidden)return null
    const b=body(s,id)
    return {p,at:b.eye,b}
  }
  const p=kind==='item'?Object.hasOwn(s.items||{},id)&&s.items[id]:kind==='thing'&&s.gear?.[id]
  if(!finite(p)||p.hidden)return null
  return {p,at:[p.x,p.y+(kind==='thing'?.45:.025),p.z]}
}

function mark(a,b,mode,aspect,i){
  const room=within(a.p),yaw=a.b?.yaw||0,turn=angles[i],pair=mode==='two'||mode==='shoulder'
  if(pair&&(!b||within(b.p)!==room||distance(a.at,b.at)<.43||distance(a.at,b.at)>7))return
  const cast=[a.b,mode==='two'&&b.b].filter(Boolean)
  const span=pair?distance(a.at,b.at):0
  let target=a.at.slice(),pos,mm
  if(mode==='shoulder'){
    if(!b.b)return
    const toward=Math.atan2(b.at[0]-a.at[0],a.at[2]-b.at[2])
    pos=polar(b.at,toward+shoulders[i],aspect<1?.82:.67,.11)
    target=mix(a.at,b.at,.15);mm=aspect<1?19:Math.min(44,25+span*5)
  }else if(mode==='two'){
    const line=Math.atan2(b.at[0]-a.at[0],a.at[2]-b.at[2])
    target=mix(a.at,b.at,.5);target[1]-=.15
    mm=aspect<1?Math.max(14,aspect*31):34
    pos=polar(target,line+Math.PI/2+pairs[i],Math.max(2,(span/2+.36)*mm/(10.125*aspect)),.25)
  }else{
    const close=mode==='close'
    if(a.b)target[1]-=close?.095:.31
    mm=close?43:32
    if(aspect<1)mm*=Math.max(.6,aspect)
    pos=polar(target,yaw+turn,close?(a.b?1.39:.78):a.b?2.42:1.65,a.b?.eye?(close?.14:.49):close?.21:.42)
  }
  const props=[!a.b&&a.at,mode==='two'&&!b.b&&b.at].filter(Boolean)
  return {pos,target,mm,room,aspect,cast,props,foreground:mode==='shoulder'?b.b.points:null,
    type:mode==='shoulder'?'reverse':mode,name:a.b?.n}
}

// A gaze shot uses the actual eye direction. Keep the eye outside solids
// and stop the aiming point at the near side of the first obstruction.
function gaze(s,a,aspect,held){
  const face=a.p.face,pulls=face?.pulls??face?.v
  if(!a.b||a.p.asleep||face?.lids>=.92||pulls?.eyeBlinkLeft>=.92&&pulls?.eyeBlinkRight>=.92)return
  const [x,y,z]=a.at,aim=gazeAngles(a.p,{x,y,z}),goal=gazePoint(a.p),room=within(a.p),hit=room?hidden:barred
  const ray=[Math.sin(aim.yaw)*Math.cos(aim.pitch),Math.sin(aim.pitch),-Math.cos(aim.yaw)*Math.cos(aim.pitch)]
  const along=d=>a.at.map((v,i)=>v+ray[i]*d)
  const pos=held?.pos||along(.16)
  if(pos[1]<.18||hit(s,pos,pos)||room&&Math.hypot(pos[0],pos[2])>=6.92)return
  let far=finite(goal)?Math.max(.55,Math.min(6,distance(a.at,[goal.x,goal.y,goal.z]))):4
  if(ray[1]<0)far=Math.min(far,(y-.04)/-ray[1])
  if(far<.35)return
  if(held)return !hit(s,pos,held.target)&&held
  let target=along(far)
  if(hit(s,pos,target)){
    let near=.2
    for(let i=0;i<6;i++){
      const mid=(near+far)/2
      if(hit(s,pos,along(mid)))far=mid
      else near=mid
    }
    if(near<.38)return
    target=along(near)
  }
  return {pos,target,mm:aspect<1?20:24,room,aspect,cast:[],type:'gaze',name:a.b.n}
}

export function createManualDirector({aspect,canBlur}){
  let mode,primary,secondary,held,previous,angle=0,searchAt=0,elapsed=0,rack,focus,pull,cut=0
  return {update(s,dt,setShot,V,config=defaultShot){
    const {mode:next,primary:aRef,secondary:bRef,hold,rack:toB,strength}=config
    elapsed+=dt
    const ratio=Math.max(.3,Math.min(4,aspect()||16/9))
    if(next!==mode||aRef!==primary||bRef!==secondary&&['two','shoulder'].includes(next)){
      mode=next;primary=aRef;held=previous=null;angle=0;searchAt=0;cut++
    }
    secondary=bRef
    if(!hold)held=null
    if(mode==='auto'||!aRef||!s.people)return false
    const a=targetOf(s,aRef),b=bRef&&bRef!==aRef&&targetOf(s,bRef)
    if(!a){held=previous=null;return false}
    const valid=(v,last)=>v&&safe(s,v,last?.pos,true)
    let v
    if(mode==='gaze')v=gaze(s,a,ratio,held)||gaze(s,a,ratio)
    else{
      const make=i=>mark(a,b,mode,ratio,i)
      const fresh=make(angle)
      if(held&&fresh&&held.room===fresh.room&&Math.abs(held.aspect-ratio)<.08){
        const fixed={...held,cast:fresh.cast,props:fresh.props,foreground:fresh.foreground,aspect:ratio}
        // For a prop, a held composition ends once the prop leaves the frame.
        if((a.b||distance(a.at,held.target)<.22)&&(mode!=='two'||b.b||distance(b.at,held.other)<.22)&&valid(fixed))v=fixed
      }
      if(!v&&valid(fresh,previous))v=fresh
      if(!v&&previous&&fresh&&previous.room===fresh.room){
        const stopped={...fresh,pos:previous.pos}
        if(valid(stopped))v=stopped
      }
      if(!v&&fresh&&elapsed>=searchAt){
        searchAt=elapsed+.075
        for(let i=0;i<2;i++){
          angle=(angle+1)%angles.length
          const other=make(angle)
          if(valid(other)){v=other;cut++;break}
        }
      }
    }
    if(!v){held=previous=null;focus=pull=undefined;return false}
    if(hold&&(!held||v.pos!==held.pos))held={...v,other:b?.at}
    previous=v
    const end=toB&&b&&depth(v.pos,v.target,b.at)>.25?b:a
    const focusKey=end===b?bRef:aRef,plane=Math.max(.25,depth(v.pos,v.target,mode==='gaze'&&end===a?v.target:end.at))
    if(rack!==focusKey){rack=focusKey;pull=focus==null?null:{from:focus,at:elapsed}}
    const blend=pull?Math.min(1,(elapsed-pull.at)/.9):1
    focus=pull?pull.from+(plane-pull.from)*ease(blend):plane
    if(blend===1)pull=null
    setShot({kind:'Live',type:mode,manual:true,pos:new V(...v.pos),target:new V(...v.target),mm:v.mm,fov:fov(v.mm),
      focus,blur:canBlur()?strength:0,cut,subject:v.name,cast:v.cast.map(b=>b.n)})
    return true
  }}
}
