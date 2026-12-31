// From what a resident wrote in brackets to places in the world. "look at Leo" follows Leo until it
// ends, "point at the piano" finds the direction, and a lean moves the real upper body.
import {animalSpot,findAnimal} from './animals.js'
import {placeOf} from './open.js'
import {worldLandmarks,boardSpots} from './places.js'
import {indoors} from './agent.js'
import {B} from './grid.js'

const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const eye=p=>({x:p.x,y:(p.y||0)+1.6-(p.crouch||0)-(p.seated?.45:0),z:p.z})
const plain=t=>String(t||'').toLowerCase().replace(/^(?:the|my|your|a|an) /,'').replace(/[’'`]s?\b/g,'').trim()

// Finds what a name means to this resident, or nothing. Returns a function, because things move.
export function whereIs(s,n,name){
  const t=plain(name),p=s.people[n]
  if(!t)return null
  const who=/^(?:host|you|viewer|camera|audience|everyone|chat)$/.test(t)?'You':Object.keys(s.people).find(k=>k!==n&&plain(k)===t)||Object.keys(s.people).find(k=>k!==n&&t.split(' ').includes(plain(k)))
  if(who&&s.people[who]&&!s.people[who].away)return ()=>s.people[who]&&!s.people[who].away?eye(s.people[who]):null
  if(/^(?:him|her|them|each other|other|friend|partner)$/.test(t)){
    const others=Object.keys(s.minds).filter(k=>k!==n&&!s.people[k].away)
    const peer=s.minds[n]?.doing?.with||(others.length===1?others[0]:null)
    if(!peer)return null
    return ()=>s.people[peer]&&!s.people[peer].away?eye(s.people[peer]):null
  }
  if(/^(?:floor|ground|feet|shoes)$/.test(t))return ()=>({x:p.x+Math.sin(p.yaw)*.7,y:p.y||0,z:p.z-Math.cos(p.yaw)*.7})
  if(/^(?:ceiling|sky|stars|clouds|sun|moon)$/.test(t))return ()=>({x:p.x+Math.sin(p.yaw)*3,y:(p.y||0)+5.5,z:p.z-Math.cos(p.yaw)*3})
  if(/^(?:(?:right |left )?hands?|palms?)$/.test(t))return ()=>t.startsWith('left')?p.left:p.hand
  const compass=/^(north|south|east|west)\b/.exec(t)?.[1]
  if(compass&&!/door/.test(t)){const [x,z]={north:[0,-1],south:[0,1],east:[1,0],west:[-1,0]}[compass];return ()=>({x:p.x+x*7,y:(p.y||0)+1.5,z:p.z+z*7})}
  const like=k=>{const q=plain(k);return q===t||q.length>2&&(t.includes(q)||q.includes(t)&&t.length>2)}
  const thing=(s.things||[]).filter(o=>like(o.name)).at(-1);if(thing)return ()=>{const q=placeOf(s,thing);return q&&{x:q.x,y:(q.y||0)+(thing.big?.6:0),z:q.z}}
  const item=Object.keys(s.items).find(k=>!s.items[k].hidden&&like(k==='ball'?'basketball':k));if(item)return ()=>s.items[item]
  const made=s.grid?.makes?.filter(m=>m.name&&like(m.name)).at(-1);if(made)return ()=>({x:(made.x+made.w/2)*B,y:2,z:(made.z+made.d/2)*B})
  const inside=Object.entries(indoors).find(([k])=>like(k));if(inside)return ()=>({x:inside[1][0],y:1,z:inside[1][1]})
  const board=/board/.test(t)&&boardSpots?.find(b=>/garden/.test(t)?b.id==='garden':b.id!=='garden');if(board)return ()=>({x:board.x,y:1.5,z:board.z})
  const pet=findAnimal(s,n,t);if(pet)return ()=>animalSpot(s,n,pet)
  const land=Object.entries(worldLandmarks(s)).find(([k])=>like(k))
  // The walls are glass. A window is the nearest way to look out.
  if(!land&&/^(?:windows?|glass|outside|view|rain|weather|landscape|horizon|hills?)$/.test(t)){
    const far=Math.hypot(p.x,p.z),x=far>1?p.x/far:Math.sin(p.yaw),z=far>1?p.z/far:-Math.cos(p.yaw)
    return ()=>({x:p.x+x*9,y:(p.y||0)+1.5,z:p.z+z*9})
  }
  return land?()=>({x:land[1].x,y:(land[1].y||0)+1,z:land[1].z}):null
}

// The same cues with real places. `missed` names what does not exist here, so it can be told.
// `busy` names the hands that hold something, their gestures are left out.
export function resolve(s,n,cues,owner=false){
  const p=s.people[n],missed=[],busy=new Set,out=[]
  for(const cue of cues){
    const q={...cue,...(owner?{owner}:{}),moves:[...(cue.moves||[])],look:[...(cue.look||[])],right:[...(cue.right||[])],left:[...(cue.left||[])]}
    const look=q.look[0]
    if(typeof look?.at==='string'&&look.at){
      const at=whereIs(s,n,look.at)?.()
      if(at)q.look=[{x:at.x,y:at.y,z:at.z,of:look.at}];else{missed.push(look.at);q.look=[]}
    }else if(look?.turn!==undefined)q.look=[{yaw:wrap(p.yaw+look.turn),pitch:look.pitch}]
    for(const side of ['right','left']){
      const hand=q[side][0]
      if(hand&&hand!=='release'&&(side==='right'?p.held:p.heldLeft||p.brace==='left'&&p.held)){
        busy.add(side);q[side]=[];continue
      }
      if(!hand?.point)continue
      const at=whereIs(s,n,hand.point)?.()
      if(!at){missed.push(hand.point);q[side]=[];continue}
      // From the middle of the chest, as far as a relaxed straight arm goes.
      const dx=at.x-p.x,dy=at.y-((p.y||0)+1.28-(p.crouch||0)),dz=at.z-p.z,yaw=p.yaw,d=Math.hypot(dx,dy,dz)||1,sign=side==='right'?1:-1
      const right=(dx*Math.cos(yaw)+dz*Math.sin(yaw))/d,ahead=(dx*Math.sin(yaw)-dz*Math.cos(yaw))/d
      q[side]=[{at:[clamp(right*.52+sign*.13,-.6,.6),clamp(dy/d*.52+.03,-.5,.6),clamp(ahead*.52,-.1,.6)],palm:'down',fingers:[.7,0,1,1,1],spread:.1}]
    }
    const lean=q.moves.filter(m=>m.part==='lean'||m.part==='bend')
    if(lean.length){q.moves=q.moves.filter(m=>!lean.includes(m));q.lean=Object.fromEntries(lean.map(m=>[m.part,m.amount]))}
    out.push(q)
  }
  return {cues:out,missed,busy:[...busy]}
}

// Once per step of the world: eyes stay on what moves, and a lean comes and goes.
export function follow(s,dt){
  for(const [n,p] of Object.entries(s.people)){
    const g=p.face?.gaze
    if(g?.of){const at=whereIs(s,n,g.of)?.();if(at){g.x=at.x;g.y=at.y;g.z=at.z}}
    const l=p.lean;if(!l)continue
    if(l.wait>0){l.wait-=dt;continue}
    if(l.left!==null)l.left-=dt
    const over=l.left!==null&&l.left<=0||p.asleep,j=p.joints??={}
    // While the body works on something else, the lean waits for it.
    if(p.action&&!['wait','face','look'].includes(p.action.op)){if(over)delete p.lean;continue}
    let still=true
    for(const [key,want] of [['torsoPitch',l.lean||0],['torsoYaw',l.bend||0]]){
      const to=over?0:clamp(want,-40,24),now=j[key]||0,step=clamp(to-now,-55*dt,55*dt)
      if(Math.abs(to-now)>.05)still=false
      j[key]=now+step
    }
    if(over&&still){delete p.lean;delete j.torsoPitch;delete j.torsoYaw}
  }
}
export function leanBy(s,n,cue,wait,voice){
  const p=s.people[n]
  if(!cue.lean||!p)return
  const word=voice?.timeline?.words?.[cue.at-1]
  const offset=!cue.at||cue.at==='start'?0:typeof word==='number'?word:word?.at??word?.start??word?.[0]
  if(Number.isFinite(offset))p.lean={...cue.lean,left:cue.seconds||null,wait:(wait||0)+offset}
}
