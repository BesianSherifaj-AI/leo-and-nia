import {solidAt} from './grid.js'
import {solids,surfaces,trees,boardSpots} from './places.js'

// The worker and renderer use the same anatomical limits and direction conventions.
const rad=Math.PI/180, clamp=(x,limit)=>Math.max(-limit,Math.min(limit,x))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const eyeOf=(p,size=p.size||1)=>({x:p.x,y:(p.y??0)+(1.6-(p.crouch??0))*size,z:p.z})
const eyes=(s,n)=>{
  const p=s.people[n],size=s.cast?.[n]?.look?.size||1,at=eyeOf(p,size)
  at.y+=(1-size)*(p.sitProgress||0)*((p.seatContact?.y??.5)-(p.y??0))
  return at
}

export function gazeAngles(p,eye=eyeOf(p)){
  const j=p.joints||{}, head=p.face?.head||{}, goal=p.face?.gaze
  const yaw=(p.yaw||0)+(j.torsoYaw||0)*rad, pitch=(p.pitch||0)+(j.torsoPitch||0)*rad
  let aim=goal
  if(goal?.x!=null){
    const dx=goal.x-eye.x, dy=goal.y-eye.y, dz=goal.z-eye.z, flat=Math.hypot(dx,dz)
    aim=flat||dy?{yaw:flat?Math.atan2(dx,-dz):yaw,pitch:Math.atan2(dy,flat)}:null
  }
  const turn=aim?.yaw!=null?wrap(aim.yaw-yaw)*.68:(j.headYaw||0)*rad
  const nod=aim?.pitch!=null?(aim.pitch-pitch)*.68:(j.headPitch||0)*rad
  const headYaw=wrap(yaw+clamp(turn+(head.turn||0)*rad,75*rad))
  const headPitch=clamp(pitch+clamp(nod+(head.nod||0)*rad,50*rad),1.55)
  const side=aim?wrap(aim.yaw-headYaw):(j.eyeYaw||0)*rad
  const up=aim?aim.pitch-headPitch:(j.eyePitch||0)*rad
  return {yaw:wrap(headYaw+clamp(side,28*rad)),pitch:clamp(headPitch+clamp(up,25*rad),1.55),
    headYaw,headPitch}
}

// Keep bilateral controls on the same individual channels as their one-sided forms.
const paired=[
  ['brows up','brow up','browOuterUp'],['brows down','brow down','browDown'],
  ['eyes wide','eye wide','eyeWide'],['squint','squint','eyeSquint'],
  ['eyes closed','eye closed','eyeBlink'],['cheeks up','cheek up','cheekSquint'],
  ['mouth corners up','mouth corner up','mouthSmile'],['mouth corners down','mouth corner down','mouthFrown'],
  ['lips pressed','lips pressed','mouthPress'],['nose wrinkled','nose wrinkled','noseSneer'],
  ['mouth stretched','mouth stretched','mouthStretch'],['dimples','dimple','mouthDimple'],
  ['upper lip up','upper lip up','mouthUpperUp'],['lower lip down','lower lip down','mouthLowerDown']
]
const single={
  'inner brows up':'browInnerUp','lips pushed out':'mouthPucker','lips rounded':'mouthFunnel',
  'mouth closed':'mouthClose','cheeks puffed':'cheekPuff','tongue out':'tongueOut',
  'jaw open':'jawOpen','jaw left':'jawLeft','jaw right':'jawRight','jaw forward':'jawForward',
  'mouth left':'mouthLeft','mouth right':'mouthRight','upper lip rolled in':'mouthRollUpper',
  'lower lip rolled in':'mouthRollLower','upper lip raised':'mouthShrugUpper','lower lip raised':'mouthShrugLower'
}
const parts=new Map(Object.entries(single).map(([word,key])=>[word,[key]]))
for(const [both,one,key] of paired){
  parts.set(both,[key+'Left',key+'Right'])
  parts.set('left '+one,[key+'Left'])
  parts.set('right '+one,[key+'Right'])
}

// UTF-16 intervals match the plain caption offsets published by voice.py.
function wordTimes(voice){
  const text=voice.text||'', events=voice.timeline?.words||[]
  const length=voice.timeline?.seconds??Math.max(0,voice.until-voice.at)
  const spans=[...text.matchAll(/[^\p{White_Space}\u001c-\u001f]+/gu)].filter(m=>/[\p{L}\p{N}]/u.test(m[0]))
  const times=spans.map(m=>events.find(([,at,len])=>at<m.index+m[0].length&&at+len>m.index)?.[0])
  const estimated=new Set()
  // Some voices omit a word event. Interpolate only the gap between known anchors.
  for(let i=0;i<times.length;i++)if(times[i]==null){
    estimated.add(i+1)
    let j=i+1
    while(j<times.length&&times[j]==null)j++
    const before=times[i-1]??0, after=times[j]??length, from=spans[i-1]?.index??0
    times[i]=before+(after-before)*(spans[i].index-from)/Math.max(1,(spans[j]?.index??text.length)-from)
  }
  return {times,estimated}
}

const ease=.16, sides=['right','left'], axes=['turn','nod','tilt']
const controls=['lids','blink','breath','gaze']
const destination=(p,key)=>sides.includes(key)?p.gesture:axes.includes(key)?p.face.head:
  controls.includes(key)?p.face:p.face.v
const mix=(a,b,t)=>a+(b-a)*t

function render(p,key,c,now){
  const target=destination(p,key), value=c.stack.at(-1).value
  const f=Math.max(0,Math.min(1,(now-c.at)/c.duration)), t=f*f*(3-2*f)
  if(f===1||controls.includes(key))target[key]=value
  else if(sides.includes(key)){
    // The engine owns reach and contact. Snapshots cannot interpolate finger arrays.
    const hand=value||c.from
    target[key]=hand?{...hand,spread:mix(c.from?.spread??0,value?.spread??0,t),
      fingers:hand.fingers.map((_,i)=>mix(c.from?.fingers[i]??0,value?.fingers[i]??0,t))}:null
  }else target[key]=mix(c.from,value,t)
}

function advance(p,track,now){
  for(const [key,c] of Object.entries(track.channels)){
    // Cross boundaries in order even when a single slow frame spans several releases.
    while(c.stack.at(-1).end!=null&&c.stack.at(-1).end<=now){
      const end=c.stack.at(-1).end
      render(p,key,c,end)
      c.stack=c.stack.filter(a=>a.end==null||a.end>end)
      c.from=destination(p,key)[key]; c.at=end; c.duration=ease
    }
    render(p,key,c,now)
    if(c.stack.length===1&&now>=c.at+c.duration)delete track.channels[key]
  }
  track.time=now
}

function apply(p,track,{cue,turn}){
  const at=track.time, relax=cue.moves.some(m=>m.part==='relax')
  const seconds=relax?0:cue.seconds
  function set(key,value){
    const target=destination(p,key), from=target[key]===undefined?0:target[key]
    const stack=seconds?(track.channels[key]?.stack||[{value:from}]):[]
    stack.push(seconds?{value,end:at+seconds}:{value})
    const duration=seconds?Math.min(ease,.5*seconds):ease
    const c=track.channels[key]={at,from,duration,stack}
    render(p,key,c,at)
  }
  if(relax){
    // Drop old holds, including unfinished beats, but keep choices after this
    // release in the same utterance. Ease the muscles and hands back to rest.
    track.channels={}
    track.pending=track.pending.filter(e=>e.turn>=turn)
    if(track.row?.turn<turn)track.row=null
    for(const key of [...Object.keys(p.face.v),...axes])set(key,0)
    for(const key of ['lids','gaze',...sides])set(key,null)
    set('blink',true);set('breath',true)
    if(p.lean){p.lean.wait=0;p.lean.left=0}
  }
  // Activate the torso on the same word boundary as the face and hands.
  if(cue.lean)p.lean={...cue.lean,left:cue.seconds||null,wait:0}
  for(const {part,amount} of cue.moves){
    if(parts.has(part))for(const key of parts.get(part))set(key,amount)
    else if(part==='release lids')set('lids',null)
    else if(part==='blink'||part==='breath')set(part,!!amount)
    else if(part==='lids'||axes.includes(part))set(part,amount)
  }
  for(const slot of ['look',...sides])if(cue[slot]?.length){
    const value=cue[slot][0]
    set(slot==='look'?'gaze':slot,value==='release'?null:value)
  }
}

// A word that has already sounded can have a beat after the end of the clip.
// Discard unreached words when their caption is replaced or interrupted.
function endVoice(track){
  const row=track.row
  if(!row)return
  for(const e of row.pending)if(e.at-(e.cue.after||0)<=row.elapsed+1e-9)
    track.pending.push({...e,at:track.time+e.at-row.elapsed})
  track.row=null
}

function playUntil(p,track,now){
  track.pending.sort((a,b)=>a.at-b.at||a.turn-b.turn)
  while(track.pending.length&&track.pending[0].at<=now+1e-9){
    const e=track.pending.shift()
    advance(p,track,Math.max(track.time,Math.min(now,e.at)))
    apply(p,track,e)
  }
  advance(p,track,now)
}

// Start once on activation, after queue retiming. Never use p.speaking as a clock.
export function start(s,n,cues,voice=null){
  const p=s.people[n]
  if(!p||!cues?.length)return
  if(cues[0]==='release')cues=[{at:'start',moves:[{part:'relax'}]}]
  // A previously saved face may have only some of the controls.
  p.face={ease,gaze:null,lids:null,blink:true,breath:true,...p.face,v:p.face?.v||{},
    head:{turn:0,nod:0,tilt:0,...p.face?.head}}
  p.gesture={right:null,left:null,ease,...p.gesture}
  const tracks=s.expressions??={}
  const track=tracks[n]??={time:0,channels:{}}
  track.pending??=[]
  const turn=track.turn=(track.turn||0)+1
  const {times,estimated}=voice?wordTimes(voice):{times:[],estimated:new Set()}, elapsed=voice?.elapsed??0
  const pending=cues.map(cue=>({cue,turn,at:(!voice||cue.at==='start'?0:times[cue.at-1])+(cue.after||0)}))
    .filter(row=>Number.isFinite(row.at)).sort((a,b)=>a.at-b.at)
  if(voice){
    endVoice(track)
    while(pending.length&&pending[0].at<=elapsed)track.pending.push({...pending.shift(),at:track.time})
    if(pending.length)track.row={id:voice.id,key:voice.key,bound:!!s.caption,turn,elapsed,pending}
  }else for(const e of pending)track.pending.push({...e,at:track.time+e.at})
  playUntil(p,track,track.time)
  return {estimatedWords:[...estimated].filter(i=>cues.some(c=>c.at===i))}
}

export function step(s,dt){
  if(!(dt>0&&Number.isFinite(dt))||!s.expressions)return
  for(const [n,track] of Object.entries(s.expressions)){
    const p=s.people[n]
    if(!p?.face||!p.gesture){delete s.expressions[n];continue}
    track.pending??=[]
    const now=track.time+dt, row=track.row
    if(row){
      const caption=s.caption
      if(row.bound&&!caption||caption&&((row.id!=null&&caption.id!==row.id)||
          (row.key&&caption.key&&caption.key!==row.key)||(caption.who&&caption.who!==n)))endVoice(track)
      else{
        const elapsed=caption?.elapsed??row.elapsed+dt
        while(row.pending.length&&row.pending[0].at<=elapsed+1e-9){
          const e=row.pending.shift()
          track.pending.push({...e,at:now-(elapsed-e.at)})
        }
        row.elapsed=elapsed
        if(!row.pending.length)track.row=null
      }
    }
    playUntil(p,track,now)
    if(!track.row&&!track.pending.length&&!Object.keys(track.channels).length)delete s.expressions[n]
  }
}

const lids=(p,side)=>p.asleep?1:Math.max(p.face?.lids??0,p.face?.v?.['eyeBlink'+side]??0)
const closed=p=>Math.min(lids(p,'Left'),lids(p,'Right'))>=.92
const xyz=q=>q&&[q.x,q.y,q.z].every(Number.isFinite)
const fixed=q=>[q.x,q.y,q.z].map(x=>x.toFixed(2)).join(', ')

function movements(p,threshold){
  const v=p.face?.v||{}, out=[]
  const add=(name,amount)=>{
    if(amount>=threshold)out.push(name+(amount>=.72?' strongly':amount<.35?' slightly':''))
  }
  for(const [both,one,key] of paired){
    const amount=side=>key==='eyeBlink'?lids(p,side):v[key+side]||0
    const a=amount('Left'), b=amount('Right')
    if(closed(p)&&['eyeWide','eyeSquint'].includes(key))continue
    if(Math.abs(a-b)<.12&&Math.min(a,b)>=threshold)add(both,(a+b)/2)
    else{add('left '+one,a);add('right '+one,b)}
  }
  for(const [name,key] of Object.entries(single))add(name,v[key])
  return out
}

const handOps=new Set(['take','give','accept','place','throw','push','drop','draw','erase','spray','wipe','stow','retrieve','build'])
export function selfText(s,n){
  const p=s.people[n]
  if(!p)return ''
  const out=movements(p,.03)
  if(p.face?.blink===false)out.push('automatic blinking off')
  if(p.face?.breath===false)out.push('holding breath')
  if(p.face?.gaze&&!closed(p)){
    const {yaw,pitch}=gazeAngles(p,eyes(s,n))
    out.push('looking at yaw '+yaw.toFixed(2)+', pitch '+pitch.toFixed(2)+' radians')
  }
  for(const key of axes){
    const degrees=Math.round(p.face?.head?.[key]||0)
    if(degrees)out.push('head '+key+' '+degrees+'°')
  }
  for(const side of sides)if(p.gesture?.[side]){
    const right=side==='right', held=right?p.held:p.heldLeft||(p.brace==='left'&&p.held), actual=right?p.hand:p.left, a=p.action
    const motor=p.motor?.[side],busy=motor?.busy||handOps.has(a?.op)&&(a.hand||'right')===side
    const why=held?'holding '+held:busy?a?'working on '+a.op:'already in use':motor?.blocked?'touching '+motor.blocked:''
    out.push(side+' hand'+(why?' gesture blocked, '+why:'')+
      (xyz(actual)?' at world ('+fixed(actual)+') m':why?'':' gesture requested'))
  }
  return out.join(', ')
}

const fixtures=[...Object.values(solids),...Object.values(surfaces)]
const radii={apple:.11,pen:.035,eraser:.07,spray:.10,cube:.26,ball:.16,orange:.12,block:.15,football:.13}
function clearRay(s,viewer,other,a,b,d){
  // A torso hit in m.seen is insufficient. Trace the actual eye-to-face segment
  // through the worker's current collision world, including the viewer's hands.
  if(!s.grid?.cells||!Array.isArray(s.world)||!s.items)return false
  const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z
  function hit(q,r){
    if(!xyz(q))return false
    const f=((q.x-a.x)*dx+(q.y-a.y)*dy+(q.z-a.z)*dz)/(d*d)
    return f>0&&f<1&&Math.hypot(a.x+dx*f-q.x,a.y+dy*f-q.y,a.z+dz*f-q.z)<r
  }
  for(const [name,p] of Object.entries(s.people))if(!p.away){
    if(hit(p.hand,.075)||hit(p.left,.075))return false
    if(name!==viewer&&name!==other){
      const top=eyes(s,name).y
      for(let y=top;y>=p.y;y-=.27)if(hit({x:p.x,y,z:p.z},.19))return false
    }
  }
  for(const [id,q] of Object.entries(s.items))if(!q.hidden&&hit(q,radii[id.replace(/\d+$/,'')]??.12))return false
  if(!s.practiceRoom){
    for(const t of s.things||[])if(t.big&&hit(t,t.big*.55))return false
    for(let i=0;i<trees.length;i++){
      const t=trees[i]
      if(!s.grid.felled?.includes(i)&&hit({x:t.x,y:(a.y+b.y)/2,z:t.z},.22))return false
    }
  }
  const steps=Math.ceil(d/.025)
  for(let i=1;i<steps;i++){
    const f=i/steps,x=a.x+dx*f,y=a.y+dy*f,z=a.z+dz*f
    if(solidAt(s,x,y,z))return false
    if(s.practiceRoom)continue
    for(const q of fixtures)if(y<q.top&&Math.abs(x-q.x)<q.rx&&Math.abs(z-q.z)<q.rz)return false
    if(y>.68&&y<2.82)for(const q of boardSpots){
      const c=Math.cos(q.yaw),u=Math.sin(q.yaw)
      if(Math.abs((x-q.x)*c+(z-q.z)*u)<2.16&&Math.abs(-(x-q.x)*u+(z-q.z)*c+.335)<.185)return false
    }
  }
  return true
}

export function seenText(s,viewer,other){
  const p=s.people[viewer], q=s.people[other], mind=s.minds?.[viewer]
  if(!p||!q||p===q||p.away||q.away||!mind||mind.vision===false||closed(p))return ''
  const a=eyes(s,viewer), b=eyes(s,other)
  if(!xyz(a)||!xyz(b)||!Number.isFinite(p.yaw)||!Number.isFinite(q.yaw))return ''
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz)
  if(d<.08||d>8)return ''
  const {yaw,pitch}=gazeAngles(p,a), target=gazeAngles(q,b)
  const ahead=dx*Math.sin(yaw)-dz*Math.cos(yaw),right=dx*Math.cos(yaw)+dz*Math.sin(yaw)
  const depth=ahead*Math.cos(pitch)+dy*Math.sin(pitch),up=dy*Math.cos(pitch)-ahead*Math.sin(pitch)
  if(depth<.08||Math.abs(right)>depth*.98||Math.abs(up)>depth*.7)return ''
  const facing=(y,t)=>((dz*Math.cos(y)-dx*Math.sin(y))*Math.cos(t)-dy*Math.sin(t))/d
  const front=facing(target.headYaw,target.headPitch)
  if(front<.5)return ''
  // Night still has ambient fill in decor.js. Fine movement fades before gross movement.
  const h=s.practiceRoom?12:s.sky?.light??s.sky?.hour
  if(!Number.isFinite(h))return ''
  const light=Math.max(.4,Math.min(1,(h-4)/4,(22-h)/4))
  const clarity=light*Math.sqrt(front*depth/d)
  if(d>8*clarity||!clearRay(s,viewer,other,a,b,d))return ''
  const out=movements(q,.06+.06*d/clarity+.24*(1-clarity))
  const alignment=facing(target.yaw,target.pitch)
  const miss=d*Math.sqrt(Math.max(0,1-alignment*alignment))
  if(!closed(q)&&alignment>0&&miss<=.13&&d<4*clarity)out.push('looking at you')
  return out.join(', ')
}
