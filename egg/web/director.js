// A viewer owns its edit. Nothing here is written to a resident or the world.
import {activity,angleKey,anchor,candidates,coverage,refuge,refresh,reveal} from './shots.js'
import {songBeat} from './stagebeat.js'
import {background,body,distance,fitWork,fov,mix,safe,side,within} from './framing.js'
export {hidden,barred} from './framing.js'

export function lensOf(s,view,subject){
  if(view==='Scope')return s.scope?'Scope':'Orbit'
  const q=s.scope;return view==='Live'&&q&&q.by===subject&&s.minds?.[subject]?.doing?.kind==='stargaze'&&s.time-q.at<6?'Scope':view
}

const styles={documentary:[7.1,9.8,8.3,6.8,10.4],calm:[10.2,11.8,9.6,10.8],lively:[5.4,7.3,6.2,8.4]}
const work=new Set(['music','guitar','drums','print','draw','build','workshop','sport','football','dance','cook','computer','garden'])
const endings={draw:'paper',computer:'screen',music:'wide',guitar:'medium',drums:'wide',garden:'shoulder',
  cook:'hands',build:'crane',workshop:'medium',football:'wide',dance:'wide',walk:'window'}
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const present=p=>p&&!p.away&&!p.hidden
const caption=s=>s.caption&&s.time+1e-6>=s.caption.at&&s.time<s.caption.until?s.caption:null

// The public playhead runs in seconds. Word offsets, when supplied, are
// [start, first letter, letter count, end] or {start,end,strong}.
function speech(s,dt){
  const c=caption(s)
  if(!c)return {gap:true}
  const t=c.elapsed??s.time-c.at,seconds=c.seconds??c.until-c.at-(c.key?.9:0)
  let gap=t>=seconds,strong=false
  if(c.words?.length){
    for(let i=c.words.length-1;i>=0;i--){
      const w=c.words[i],at=w.start??w[0]
      if(at>t)continue
      const end=w.end??w[3]
      gap=end!=null?t>=end:t-at<dt
      const finished=end!=null?w:c.words[i-1]
      strong=gap&&finished&&(finished.strong||/[!?]/.test(c.text?.slice(finished[1],finished[1]+finished[2]+1)))
      break
    }
  }
  return {who:c.who,gap,soon:seconds-t>.8&&seconds-t<1.7,react:gap&&(strong||seconds-t>=.3&&seconds-t<=.8)}
}
function onBar(s,dt){
  const t=songBeat(s)
  if(!t?.bpm)return true
  const bar=(s.tune.beatsPerBar||4)*60/t.bpm
  return s.time>=t.at&&(s.time-t.at)%bar<Math.max(.045,dt*1.5)
}

// The line belongs to the conversation, not the current speaker.
function conversation(s,n,names,old,talking){
  const p=s.people[n]
  if(!talking)return []
  const members=names.filter(m=>{
    const q=s.people[m]
    return within(q)===within(p)&&Math.hypot(q.x-p.x,q.z-p.z)<4.6
  }).sort((a,b)=>{
    const d=k=>Math.hypot(s.people[k].x-p.x,s.people[k].z-p.z)
    return d(a)-d(b)
  }).slice(0,6).sort()
  if(members.length<2)return []
  if(old?.every(m=>members.includes(m)))return [...old,...members.filter(m=>!old.includes(m))]
  // For a new group, establish the line between the two who face
  // one another most directly. Sorting only settles equally good choices.
  const facing=m=>{
    const q=s.people[m],x=q.x-p.x,z=q.z-p.z,d=Math.hypot(x,z)
    return ((Math.sin(p.yaw)-Math.sin(q.yaw))*x+(Math.cos(q.yaw)-Math.cos(p.yaw))*z)/(d||1)-.18*d
  }
  const mate=members.filter(m=>m!==n).sort((a,b)=>facing(b)-facing(a))[0]
  return [n,mate,...members.filter(m=>m!==n&&m!==mate)]
}

function operator(s,v,t,dt,length,last,focusOn){
  if(v.name&&!present(s.people[v.name])&&v.type!=='gallery'&&v.type!=='valley')return
  // Reuse the viewfinder for a whole take. The callback still gets
  // independent vectors, so a saved frame cannot change on the next tick.
  const frame=v.frame??={...v,cast:[],target:[0,0,0]},previous=last?.pos,cast=frame.cast
  for(let i=0;i<v.cast.length;i++){
    const name=v.cast[i].n
    if(!present(s.people[name]))return
    cast[i]=body(s,name)
  }
  let at=v.origin
  if(cast.length)at=v.type==='crane'?v.origin:anchor(frame)
  else if(v.stride){
    const p=s.people[v.name];at=[p.x,(p.y||0)+.23,p.z]
  }else if(v.hand){
    const b=body(s,v.name)
    at=v.finger||b.p.heldLeft?b.left:b.hand
    if(!at)return
    if((v.both||v.type==='strings')&&b.left)at=mix(b.hand,b.left,v.type==='strings'?.46:.5)
    if(v.offset)at=at.map((x,i)=>x+v.offset[i])
  }else if(v.type==='ball'){
    const p=s.items?.football||s.items?.ball
    if(p)at=[p.x,p.y,p.z]
  }
  if(distance(at,v.aim)>1.15)return
  const u=ease(t/length),slow=v.type==='screen'||v.type==='reverse'||v.interview&&v.mm<=41?0:v.type==='gallery'||v.type==='valley'?1:v.detail?.34:1
  v.aim=mix(v.aim,at,1-Math.exp(-dt*(v.mode==='travel'?13:v.hand?10:8)))
  const reverse=v.sign,arc=reverse*slow*u*(v.type==='valley'?.36:v.type==='crane'?.21:.035)
  const move=v.type==='crane'?1.48*u:Math.sin(t*1.62)*.003*ease(t)*slow
  const target=frame.target
  for(let i=0;i<3;i++)target[i]=v.target[i]+v.aim[i]-v.origin[i]
  const dx=v.pos[0]-v.target[0],dz=v.pos[2]-v.target[2],push=1-u*slow*(v.type==='close'?.045:.069)
  const pos=[target[0]+(dx*Math.cos(arc)-dz*Math.sin(arc))*push,
    v.pos[1]+move+(v.aim[1]-v.origin[1])*.72,target[2]+(dx*Math.sin(arc)+dz*Math.cos(arc))*push]
  if(v.interview){
    const floor=cast[0].p.y||0
    // Follow a sitter down, including the last part of the chair transition.
    // Stopping a push at an obstruction must not tilt the shot over the eyes.
    const ceiling=target[1]+Math.hypot(pos[0]-target[0],pos[2]-target[2])*.20
    pos[1]=Math.min(floor+1.65,ceiling,Math.max(floor+1.25,pos[1]))
  }
  frame.pos=pos
  frame.mm=v.mm;frame.fov=v.fov
  if(v.mode==='ground'){
    frame.mm*=1+.32*ease(Math.min(1,(cast[0].p.crouch||0)/.62))
    frame.fov=fov(frame.mm)
  }
  fitWork(s,frame)
  if(!safe(s,frame,previous,!!previous)){
    // Stop the dolly at the last safe mark. Only cut away if that sightline
    // itself has disappeared, for example behind a freshly laid wall.
    if(!previous)return
    frame.pos=previous
    if(!safe(s,frame,null,true)){
      // The subject can sit into a tighter frame during a take. Open
      // the lens before abandoning that side of the conversation.
      if(!v.interview||frame.mm<=35)return
      frame.mm=Math.max(35,frame.mm*.9);frame.fov=fov(frame.mm)
      if(!safe(s,frame,null,true))return
      v.mm=frame.mm;v.fov=frame.fov
    }
  }
  const a=frame.pos,d=distance(a,target)||1
  const depth=p=>((p[0]-a[0])*(target[0]-a[0])+(p[1]-a[1])*(target[1]-a[1])+(p[2]-a[2])*(target[2]-a[2]))/d
  const eyes=cast.find(b=>b.n===caption(s)?.who)||cast.find(b=>b.n===v.name)||cast[0]
  const focus=eyes?depth(eyes.eye):d
  if(eyes&&v.focusName!==eyes.n){v.pull=t;v.start=v.focus??focus;v.focusName=eyes.n}
  v.focus=eyes?v.start+(focus-v.start)*ease((t-v.pull)/.72):focus
  frame.focus=v.focus;frame.blur=focusOn&&!v.overhead&&v.focus<4.8?1:0
  return frame
}

export function createDirector({style='documentary',focus=true,canBlur=()=>true,aspect=()=>globalThis.innerWidth/globalThis.innerHeight||16/9}={}){
  const lengths=Object.hasOwn(styles,style)?styles[style]:styles.documentary
  const ratio=()=>typeof aspect==='function'?aspect():aspect
  const scores=new Map(),history=new Map(),counts=new Map(),first=new Set()
  let clock=0,since=0,length=0,shot,last,serial=0,skip=false,seen,tray,urgent,axis,group=[],pending
  let reactionAt=-30
  let sky,lightAt=-99,lastListener='',winner='',eventAt=-99,gestureAt=-99,changed=false,said=-99,scan=-1,reply=''
  function watch(s,dt,voice){
    const newest=s.events?.at(-1)?.id||0,done=s.fabrication?.tray
    if(seen!=null&&newest>seen)for(const e of s.events)if(e.id>seen){
      if(e.kind==='world'||e.kind==='gallery')urgent=e
      if(scores.has(e.who))scores.get(e.who).boost+=6
      eventAt=clock
    }
    if(seen!=null&&done&&done.id!==tray){urgent={kind:'print',who:done.by};eventAt=clock}
    tray=done?.id;seen=newest
    if(voice.who)said=clock
    if(clock<scan&&!skip&&!urgent&&present(s.people[winner])&&reply===voice.who&&!s.minds?.[winner]?.doing?.finished)return
    scan=clock+.12;reply=voice.who
    const light=s.sky&&[s.sky.weather,Math.floor(s.sky.hour/3)].join('/')
    if(sky&&light!==sky)lightAt=clock
    sky=light
    const names=[]
    let high=-Infinity
    winner=''
    for(const n in s.people){
      const p=s.people[n]
      if(!present(p)||n==='You'&&!s.minds?.[n])continue
      names.push(n)
      const k=activity(s,n),m=s.minds?.[n],thought=m?.doing?.thought||m?.thought
      const a=scores.get(n)||{boost:0,time:clock,shown:-40}
      a.boost*=Math.exp(-(clock-a.time)/4);a.time=clock
      const turn=body(s,n).look,gesture=p.gesture?.at??p.gesture?.kind??p.action?.op
      const emotion=p.motor?.fall>.3||p.action?.op==='fall'||p.action?.target==='laugh'||p.face?.v?.mouthSmileLeft>.65
      if(a.k!==k||thought&&a.thought!==thought||emotion&&!a.emotion||a.away){
        if(serial){eventAt=clock;a.boost+=emotion?10:!a.k||a.away?8:a.k!==k?5:3}
        if(!first.has(n+'/'+k)){first.add(n+'/'+k);a.boost+=3}
      }
      const done=m?.doing?.finished||m?.doing?.progress>=1||['music','guitar','drums'].includes(k)&&s.tune?.by===n&&s.tune.over
      if(done&&a.k===k&&!a.done&&endings[k]){
        a.boost+=9;eventAt=clock
        urgent??={kind:'result',who:n,want:endings[k]}
      }
      a.done=done
      if(p.held&&p.held!==a.held&&a.k){a.boost+=5;eventAt=clock}
      a.held=p.held
      if(gesture&&gesture!==a.gesture){gestureAt=clock;if(serial)eventAt=clock}
      if(Math.cos(turn-a.turn)<.86||p.walk&&!a.walk)eventAt=clock
      Object.assign(a,{k,thought,gesture,emotion,turn,walk:p.walk,away:false})
      scores.set(n,a)
      const weight=(voice.who===n?20:p.speaking?9:0)+(work.has(k)?5:1)+Math.min(4,(clock-a.shown)/10)+a.boost-(p.asleep?4:0)
      if(weight>high){winner=n;high=weight}
    }
    for(const [n,a] of scores)if(!present(s.people[n]))a.away=true
    if(!winner)return
    const members=conversation(s,winner,names,axis?.slice(0,2),!!voice.who||clock-said<5||names.some(n=>scores.get(n).k==='talk'))
    if(members.join('/')!==group.join('/')){
      group=members;changed=true;pending=null
      if(!axis||!axis.slice(0,2).every(n=>group.includes(n))){
        axis=null
        if(shot){shot.axis=null;if(shot.frame)shot.frame.axis=null}
      }
    }
  }

  function prepare(s,voice){
    const special=urgent&&['world','gallery'].includes(urgent.kind)&&reveal(s,urgent,ratio())
    if(special)return {special}
    let name=urgent&&present(s.people[urgent.who])?urgent.who:winner
    let want=urgent?.kind==='print'?'layers':urgent?.want
    const reaction=!urgent&&voice.react&&group.length>1&&!changed&&clock-reactionAt>16
    if(reaction)name=group.find(n=>n!==voice.who&&n!==shot?.name&&n!==lastListener)||group.find(n=>n!==voice.who&&n!==shot?.name)||group.find(n=>n!==voice.who)
    if(!present(s.people[name]))return {}
    const k=activity(s,name),key=name+'/'+k,index=counts.get(key)||0
    if(group.length&&!want){
      want=changed||!axis?'two':reaction?['bust','close'][serial%2]:['bust','close','reverse','bust','two','close','bust','close','reverse'][serial%9]
      if(want===shot?.type)want=want==='close'?'bust':'close'
    }else if(!want&&clock-said>24&&(serial%9===7||lightAt>since)&&!work.has(k))want='window'
    if(skip&&!group.length&&!work.has(k))want=serial%2?'close':'medium'
    const options={name,k,group,axis,index,variant:serial,soft:focus!==false&&focus!=='off'&&canBlur(),aspect:ratio(),want}
    return {key,index,options,reaction,it:candidates(s,options)}
  }

  function choose(s,voice,immediate,preview,setShot){
    pending??=prepare(s,voice)
    const job=pending
    let v=job.choice||job.special
    if(v&&job.choice&&!preview){
      v=refresh(s,v)
      if(!v||v.name&&!present(s.people[v.name])||!safe(s,v)){
        pending=null
        if(immediate)return choose(s,voice,true)
        return
      }
    }
    if(!v&&job.it){
      const start=performance.now()
      for(let i=0;i<72;i++){
        const q=job.it.next()
        if(q.done){v=job.back||job.reserve;break}
        const a=q.value
        fitWork(s,a)
        const key=angleKey(a)
        if(job.back&&a.type!==job.back.type){v=job.back;break}
        if(!safe(s,a)){
          if(!immediate&&performance.now()-start>.14)return
          continue
        }
        // Return to a clear view of the cook's hands when looking down.
        // Some stations have just one angle that also fits the pot.
        const repeat=a.counter&&a.interview&&a.aspect>=1&&job.options.want!=='reverse'&&a.cast[0].pitch<-.35?12:
          a.interview?(a.type==='two'?20:30):180
        if(clock-(history.get(key)??-200)>=repeat){
          if(background(a)&&job.options.k!=='watch'){
            job.back??=a
            if(!immediate&&performance.now()-start>.14)return
            continue
          }
          v=a;break
        }
        job.reserve??=a
        if(!a.detail&&!a.interview){
          for(const tilt of [.145,-.14,.265,-.25,.4]){
            const pos=a.pos.slice()
            pos[1]+=distance(a.pos,a.target)*tilt
            const raised={...a,pos}
            if(!history.has(angleKey(raised))&&safe(s,raised)){v=raised;break}
          }
          if(v)break
        }
        if(!a.detail&&a.type!=='two'&&a.mm>50){
          const medium={...a,type:a.type==='close'?'bust':a.type,mm:Math.round(a.mm*.77)}
          medium.fov=fov(medium.mm)
          if(!history.has(angleKey(medium))&&safe(s,medium)){v=medium;break}
        }
        if(!immediate&&performance.now()-start>.14)return
      }
    }
    pending=null
    if(!v)v=job.back||job.reserve
    if(!v&&job.options){
      v=refuge(s,job.options.name,axis,job.options.aspect)
      if(!v)for(const n in s.minds){
        if(n===job.options.name||!present(s.people[n]))continue
        v=refuge(s,n,axis,job.options.aspect)
        if(v)break
      }
    }
    if(!v)return
    if(preview){
      job.choice=v;pending=job
      setShot.prepare?.(v)
      return
    }
    if(job.reaction)reactionAt=clock
    if(job.key)counts.set(job.key,job.index+1)
    for(const [key,time] of history)if(clock-time>=180)history.delete(key)
    history.set(angleKey(v),clock)
    if(group.length>=2&&!axis&&!job.special){
      const [l,r]=group
      axis=[l,r,Math.sign(side(s.people[l],s.people[r],v.pos))||1]
      v.axis=axis
    }
    if(scores.has(v.name))scores.get(v.name).shown=clock
    if(group.length&&v.name!==voice.who)lastListener=v.name
    const origin=anchor(v)
    shot={...v,origin,aim:origin,requestedMode:coverage(s,v.name),sign:serial%2?-1:1,fov:v.fov||fov(v.mm)}
    const short=v.detail||['wide','group','two','crane','window','reverse'].includes(v.type)
    length=v.type==='valley'?7.8:job.reaction||short?5.32:lengths[serial%lengths.length]
    since=clock;serial++;last=null;urgent=null;skip=false;changed=false
  }

  function update(s,dt,setShot,V){
    if(!s.people)return 'Orbit'
    clock+=dt
    const voice=speech(s,dt)
    const newVoice=voice.who&&reply!==voice.who
    if(newVoice)eventAt=clock
    watch(s,dt,voice)
    if(!winner){shot=last=pending=null;return 'Orbit'}
    const mode=coverage(s,winner)
    if(mode&&shot&&mode!==shot.mode&&mode!==shot.requestedMode){
      shot=last=pending=null
    }
    const t=clock-since,ready=t>=5-1e-7&&clock-gestureAt>.52
    const resized=shot&&Math.abs(shot.aspect-ratio())>.08
    const cue=changed||resized||urgent||t>=length||voice.react&&clock-reactionAt>16&&t>3.5||eventAt>since&&t>=5.25&&clock-eventAt<1.4
    const bar=!['music','guitar','drums'].includes(shot?.k)||onBar(s,dt)
    // A gallery selection without an event time is a direct preview.
    const preview=urgent?.kind==='gallery'&&urgent.at==null
    // Keep the same side of a conversation and cut on a new line, never
    // through the middle of a word. A two-shot already shows both speakers.
    const speaking=voice.who&&last?.cast.find(b=>b.n===voice.who)
    const facing=speaking&&Math.cos(Math.atan2(last.pos[0]-speaking.eye[0],speaking.eye[2]-last.pos[2])-speaking.yaw)
    const unheard=voice.who&&shot&&(!speaking||shot.type==='two'&&facing<.44)
    // Let a readable shared frame finish its line, including on a phone.
    const speaker=unheard&&(newVoice||voice.gap||!s.caption.words?.length&&(!speaking||facing<.40))
    const betweenLines=!voice.who&&group.length>1&&clock-said<1.8
    const finished=urgent?.kind==='result'&&voice.gap
    const due=(finished||ready&&(speaker||newVoice&&cue||voice.gap&&!betweenLines&&bar&&cue))&&!mode
    if(pending){
      const resize=pending.options&&Math.abs(pending.options.aspect-ratio())>.08
      const expired=pending.reaction&&!voice.react&&!voice.soon&&voice.gap
      const listen=voice.react&&!pending.reaction&&clock-reactionAt>16&&!changed&&group.length>1
      if(resize||expired||listen||urgent!==pending.event||pending.speaker!==voice.who||pending.winner!==winner)pending=null
    }
    if(!shot||skip||preview||due){
      choose(s,voice,!shot||skip||preview||speaker)
    }else if(!pending?.choice&&(cue||t>=length-1.25||voice.soon&&clock-reactionAt>16&&t>3.5)){
      choose(s,voice.soon?{...voice,react:true}:voice,false,true,setShot)
    }
    if(pending){pending.speaker=voice.who;pending.winner=winner;pending.event=urgent}
    const focusOn=focus!==false&&focus!=='off'&&canBlur()
    let v=shot&&operator(s,shot,clock-since,dt,length,last,focusOn)
    if(!v){
      shot=pending=null
      choose(s,voice,true)
      v=shot&&operator(s,shot,0,dt,length,null,focusOn)
    }
    if(!v){
      // In a sealed build there may be no external mark at all.
      shot=last=null
      return 'Orbit'
    }
    last=v
    setShot({pos:new V(...v.pos),target:new V(...v.target),fov:v.fov,kind:v.type==='valley'?'Valley':'Live',
      focus:v.focus,blur:v.blur,type:v.type,mm:v.mm,cut:serial,subject:v.name,cast:v.cast.map(b=>b.n)})
    return 'Live'
  }
  return {update,next(){skip=true;pending=null},get subject(){return shot?.name||winner},get label(){return shot?.type==='valley'?'The valley':''}}
}
