import {clockStamp} from './clock.js'
import {sightLine} from './senses.js'
import {h,kindOf} from './item-spec.js'

const sides=['right','left'],digits=['thumb','index','middle','ring','pinky']
const names=['thumb','index','middle','ring','little finger']
const delta=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const point=p=>({x:p.x,y:p.y,z:p.z})
const hand=(p,side)=>p[side==='right'?'hand':'left']
const held=(p,side)=>p[side==='right'?'held':'heldLeft']
const fingerState=v=>v<=.23?'straight':v>=.72?'closed':'bent'
const join=rows=>rows.length<2?rows[0]:rows.slice(0,-1).join(', ')+' and '+rows.at(-1)

function fingers(p,side){
  const curl=p.motor?.[side]?.curl
  if(!curl||digits.some(d=>!Number.isFinite(curl[d])))return null
  return digits.map(d=>fingerState(curl[d]))
}
function describe(states){
  const groups=['straight','bent','closed'].map(state=>[state,names.filter((_,i)=>states[i]===state)])
  const used=groups.filter(([,list])=>list.length)
  return used.length===1?'all fingers '+used[0][0]:used.map(([state,list],i)=>
    (i===used.length-1&&i>0?'others':join(list))+' '+state).join(', ')
}
const visible=(view,q,n,size)=>view.sees(q,n)&&size/delta(view.eye,q)>=.012
function behindTorso(view,q,p){
  const dx=q.x-view.eye.x,dz=q.z-view.eye.z,px=p.x-view.eye.x,pz=p.z-view.eye.z
  const along=(px*dx+pz*dz)/(dx*dx+dz*dz)
  if(!(along>0&&along<.97))return false
  const y=view.eye.y+(q.y-view.eye.y)*along-p.y+(p.crouch||0)
  return y>.77&&y<1.47&&Math.hypot(px-dx*along,pz-dz*along)<.13
}

// The watch owns only previous samples and the six most recent visible changes.
export function createMotionWatch(s){
  const old=new Map(),recent=new Map()
  function sample(observers,actors,objects=[],showHands=false){
    for(const n of recent.keys())if(!observers.includes(n))recent.delete(n)
    const changes=[],next=new Map(),stamp=clockStamp(s,1)
    for(const n of actors){
      const p=s.people[n]
      if(!p||p.away)continue
      const previous=old.get(n),current={person:p,points:new Map()}
      next.set(n,current)
      const prior=previous?.person===p?previous.points:null
      const pieces=[['body',p,.25],['left elbow',p.elbows?.left,.08],['right elbow',p.elbows?.right,.08],
        ['left foot',p.feet?.left,.10],['right foot',p.feet?.right,.10]]
      for(const side of sides)pieces.push([side+' hand',hand(p,side),.045,side])
      for(const [part,q,size,side] of pieces){
        if(!q)continue
        const shape=side&&fingers(p,side),last=prior?.get(part),moved=last?delta(q,last.q):0
        current.points.set(part,{q:point(q),shape})
        if(moved>=.025||shape&&(showHands||last?.shape&&shape.some((v,i)=>v!==last.shape[i])))
          changes.push({n,part,q,size,shape,moved,side})
      }
    }
    for(const id of objects){
      const q=s.items?.[id]||s.things?.find(t=>t.id===id)
      if(!q||q.hidden)continue
      const key='item:'+id,previous=old.get(key),moved=previous?delta(q,previous):0
      next.set(key,point(q))
      if(moved>=.025)changes.push({part:q.name||kindOf(id),q,size:h[id]||.08,moved})
    }
    old.clear();for(const [key,value] of next)old.set(key,value)
    for(const observer of observers){
      if(!s.people[observer])continue
      const view=sightLine(s,observer)
      if(!view.open)continue
      const rows=[]
      for(const {n,part,q,size,shape,moved,side} of changes){
        if(n===observer||!visible(view,q,n,size)||side&&behindTorso(view,q,s.people[n]))continue
        const distance=delta(view.eye,q),handDetails=shape&&distance<=3&&!held(s.people[n],side)
        if(moved<.025&&!handDetails)continue
        const row=stamp+' '+(n?n+' ':'')+part+': '+[handDetails?describe(shape):'',moved>=.025?'moved '+Math.round(moved*100)+' cm':'',distance.toFixed(1)+' m away'].filter(Boolean).join(', ')
        rows.push({row,hand:!!handDetails})
      }
      rows.sort((a,b)=>Number(b.hand)-Number(a.hand))
      if(rows.length)recent.set(observer,[...rows.map(r=>r.row),...recent.get(observer)||[]].slice(0,6))
    }
  }
  return {sample,rows:n=>recent.get(n)||[]}
}

function physical(p){
  return {p,raised:sides.some(side=>hand(p,side)?.y>(p.elbows?.[side]?.y??p.y+1.2)+.15),
    palms:hand(p,'right')&&hand(p,'left')?delta(p.hand,p.left):Infinity,
    seated:!!(p.seated||p.ground),driving:p.motor?.drive||0,
    right:p.held,left:p.heldLeft,release:p.action?.release}
}

// The edge of a measured body event, rather than the name of a queued move.
export function measureEvent(s,n,old){
  const p=s.people[n]
  if(!p||p.away)return {now:null,events:[]}
  const now=physical(p),events=[]
  if(old?.p===p){
    if(now.raised&&!old.raised)events.push('raises a hand')
    const clap=p.action?.op==='emote'&&p.action.target==='clap'&&p.action.amount===1 ? .037 : .112
    if(now.palms<=clap&&old.palms>clap&&!now.right&&!now.left)events.push('claps')
    if(now.seated&&!old.seated)events.push('sits')
    if(now.driving>=.13&&old.driving<.13&&!p.ride&&!p.air)events.push('starts to walk')
    for(const id of new Set([old.right,old.left])){
      if(!id||id===now.right||id===now.left)continue
      events.push('lets go')
      const q=s.items?.[id]
      if(q&&Math.hypot(q.vx||0,q.vy||0,q.vz||0)>1)events.push('throws')
    }
  }
  return {now,events}
}
