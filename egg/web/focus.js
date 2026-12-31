// The resident chooses the subject. Only the mechanics of looking, visual
// persistence and short orienting reflexes run between decisions.
import {eyePoint,eyesOpen,sightLine,heard} from './senses.js'
import {gazeAngles} from './express.js'
import {zoomValue} from './eyeframe.js'

const rad=Math.PI/180,clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
const point=q=>({x:q.x,y:q.y,z:q.z})
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)
const direction=(a,b)=>({yaw:Math.atan2(b.x-a.x,a.z-b.z),pitch:Math.atan2(b.y-a.y,Math.hypot(b.x-a.x,b.z-a.z))})
const clean=t=>String(t||'').trim().replace(/\s+/g,' ').slice(0,96)
const from=(p,yaw,pitch,d)=>({x:p.x+d*Math.sin(yaw)*Math.cos(pitch),y:p.y+d*Math.sin(pitch),z:p.z-d*Math.cos(yaw)*Math.cos(pitch)})
const visual=id=>id?.startsWith('thing:')||id?.startsWith('person:')
const rayTo=(a,b)=>{const {yaw,pitch}=direction(a,b);return from(a,yaw,pitch,1)}
const material={ball:'pebbled rubber',football:'stitched leather',pen:'plastic',block:'painted wood',spray:'metal',eraser:'felt',orange:'dimpled peel',apple:'smooth skin'}
const surfaceName=id=>id?.slice(6).replace(/\d+$/,'')
const movingTarget=(s,id)=>{
  if(id?.startsWith('person:')){
    const n=id.slice(7),p=s.people[n]
    if(p&&!p.away)return eyePoint(s,n)
  }else if(id?.startsWith('thing:')){
    const k=id.slice(6),b=s.items[k]
    if(b&&!b.hidden&&!Object.values(s.people).some(p=>p.pocket===k))return point(b)
    const t=s.things.find(t=>t.id===k&&t.big)
    if(t)return {x:t.x,y:t.y??.85,z:t.z}
  }
}

// Short-lived spatial memory never looks up a remembered object's live pose.
export function rememberView(s,n,seen){
  const m=s.minds[n],old=m.fixation?.seen||[],active=m.focus
  const lens=sightLine(s,n)
  const observed=seen.filter(t=>t.atPoint&&(!active||t.id===active||!visual(active)))
    .sort((a,b)=>eccentricity(lens,a.atPoint)-eccentricity(lens,b.atPoint)).slice(0,1+Math.round(4*strength(s,n)))
  const recent=observed.map(t=>({id:t.id,label:clean(t.label),...point(t.atPoint),at:s.time}))
  const retained=old.filter(t=>s.time>=t.at&&s.time-t.at<90&&!recent.some(q=>q.id===t.id))
  const f=m.fixation??={since:s.time}
  f.seen=[...recent,...retained].slice(0,16)
}
function eccentricity(lens,q){
  const {depth,right,up}=lens.project(q)
  return Math.atan2(Math.hypot(right,up),depth)/rad
}
export function strength(s,n){
  const m=s.minds[n],f=m.fixation
  const noise=heard(s,n).filter(h=>s.time-h.at<4).reduce((a,h)=>a+(h.level??.3),0)
  const age=Math.max(0,s.time-(f?.since??s.time))
  return clamp((.9+(f?.interest||0))*Math.exp(-age/(f?.hold?150:55))-.09*noise,.05,1)
}

// Infer the public direction from visible eyes. No access to the other
// resident's subject, remembered coordinates, notes or intended action.
function gazeRay(s,n,who,lens){
  const q=s.people[who]
  if(!q||q.away||q.asleep||q.face?.lids>=.92||q.face?.v?.eyeBlinkLeft>=.92&&q.face?.v?.eyeBlinkRight>=.92)return
  const at=eyePoint(s,who),d=distance(lens.eye,at)
  if(d>4||!lens.sees(at,who))return
  const {headYaw,headPitch,yaw,pitch}=gazeAngles(q,at)
  if(distance(from(at,headYaw,headPitch,1),rayTo(at,lens.eye))>1.1)return
  return {at,yaw,pitch,d}
}
function shared(s,n,who,seen){
  const lens=sightLine(s,n),g=gazeRay(s,n,who,lens)
  if(!g)return
  const ray=from(g.at,g.yaw,g.pitch,1)
  let best,score=.085
  for(const row of seen){
    const q=row.atPoint
    if(!q||row.id==='person:'+who)continue
    const d=distance(g.at,q)
    if(d<.1)continue
    const error=distance(ray,rayTo(g.at,q))
    if(error<score&&sightLine(s,who).sees(q,row.id.startsWith('person:')?row.label:null)){
      best=row;score=error
    }
  }
  return {best,ray:g}
}

export function focusDetail(s,n,seen,chosen,facts){
  const m=s.minds[n],f=m.fixation,lens=sightLine(s,n)
  const nearest=lens.open&&seen.filter(t=>t.atPoint).map(t=>[t,eccentricity(lens,t.atPoint)]).sort((a,b)=>a[1]-b[1])[0]
  const central=nearest&&nearest[1]<4+7*strength(s,n)?nearest[0]:null
  const row=chosen||(m.focus||f?.task?null:central),id=row?.id
  const subject=f?.task||row?.label||m.focus||(!lens.open?'eyes shut':lens.pitch>1?'up overhead':lens.pitch< -1?'down below':'straight ahead')
  const line='Gaze '+Math.round(strength(s,n)*100)+'% — '+clean(subject)+(f?.hold?' (held)':'')
  const out=[line,...facts]
  if(row?.atPoint){
    if(!chosen)out.push('In sight now — '+row.facts.filter(Boolean).join('. ').slice(0,240))
    const kind=surfaceName(id),t=s.things.find(o=>o.id===id.slice(6))
    const surface=material[kind]||t?.material?.name||(typeof t?.material==='string'?t.material:null)
    if(surface)out.push('Surface — '+clean(surface))
    if(id.startsWith('person:')){
      const follow=shared(s,n,id.slice(7),seen)
      if(follow?.best)out.push('Gaze appears directed toward '+clean(follow.best.label)+'.')
      else if(follow){
        const ray=follow.ray,delta=wrap(ray.yaw-lens.yaw)
        out.push('Eyes point '+(Math.abs(delta)>2.8?'this way':delta>0?'to your right':'to your left')+
          (Math.abs(ray.pitch)<.23?'':ray.pitch>0?', upward':', down')+'.')
      }
    }
  }
  const wanted=f?.search?.toLowerCase()
  const lost=f?.seen?.find(t=>(wanted?t.label.toLowerCase().includes(wanted):t.id===m.focus)&&
    s.time>=t.at&&s.time-t.at<90&&!seen.some(q=>q.id===t.id))
  if(lost)out.push('Last seen '+lost.label+' '+Math.round(s.time-lost.at)+'s ago at '+[lost.x,lost.y,lost.z].map(v=>v.toFixed(1)).join(', ')+' m. May have moved.')
  if(f?.result)out.splice(1,0,f.result)
  if(f?.start){
    const p=s.people[n],walked=Math.hypot(p.x-f.start.x,p.z-f.start.z)
    out.splice(1,0,'Moved '+walked.toFixed(2)+' m from the starting point.'+(walked<1.42?' Short of the requested step.':''))
  }
  // Leave room for the chosen source's full evidence, even on a busy turn.
  return out.length<=4?out:[...out.slice(0,3),out.slice(3).join('. ').slice(0,320)]
}

function release(p,f){
  if(p.face?.gaze?.byEyes)p.face.gaze=f?.previous??null
  if(f?.twist!=null&&p.joints?.torsoYaw===f.twist)delete p.joints.torsoYaw
}
const look=(p,q)=>{p.face??={v:{}};p.face.gaze={...q,byEyes:true}}
const fail=text=>({error:text})
// Validate first. applyAttention commits this only after any accompanying
// private note has also passed validation.
export function planLook(s,n,command,seen,enqueue){
  const m=s.minds[n],p=s.people[n],lens=sightLine(s,n),prev=m.fixation
  let [op,...rest]=clean(command).split(' '),zoomChange
  if(op==='zoom'){
    zoomChange=rest.shift()
    if(!zoomChange||zoomChange!=='in'&&zoomChange!=='out'&&!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(zoomChange)||Number.isFinite(Number(zoomChange))&&(Number(zoomChange)<.7||Number(zoomChange)>8))return fail('Zoom is 1 to 8, or use zoom in/out; 0.7 is the wide limit.')
  }else if(op==='look'&&rest.length>1&&rest.at(-2)==='zoom'){
    zoomChange=rest.at(-1);rest=rest.slice(0,-2)
    if(zoomChange!=='in'&&zoomChange!=='out'&&(!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(zoomChange)||Number(zoomChange)<.7||Number(zoomChange)>8))return fail('Zoom is 1 to 8, or use zoom in/out; 0.7 is the wide limit.')
  }
  const arg=rest.join(' '),f={since:s.time,seen:prev?.seen||[],view:'wide',zoom:zoomValue(prev?.zoom??1,zoomChange??prev?.zoom??1)}
  const active=seen.find(t=>t.id===m.focus)
  const match=arg?seen.filter(t=>t.id===arg||t.label.toLowerCase()===arg.toLowerCase()):[]
  let row=arg?match[0]:active,goal,move,focus=null
  if(!['open','close','release','hold'].includes(op)&&!lens.open)return fail('No sight now. Check your eyes and vision.')
  if(match.length>1)return fail('Several things match. Use one visible ID.')
  if(op==='close'||op==='open'){
    f.result=op==='close'?'Eyes closed.':'Lids released.'
  }else if(op==='release'){
    f.result='Released the fixation.'
  }else if(op==='hold'){
    f.hold=true;f.task=arg||active?.label||'current task';f.interest=.28;focus=arg?null:m.focus
    goal=prev?.goal
  }else if(op==='around'||op==='search'){
    if(op==='search'&&!arg)return fail('Name what to search for.')
    f.view='around';f.search=arg;f.task=arg?'search for '+arg:'survey'
    f.result='Survey requested. Check each direction yourself.'
  }else if(op==='aim'){
    const [right,up]=rest.map(Number)
    if(rest.length!==2||!Number.isFinite(right+up)||Math.abs(right)>100||Math.abs(up)>75)
      return fail('Aim with two angles in degrees, right −100 to 100 and up −75 to 75.')
    goal={yaw:wrap(p.yaw+right*rad),pitch:up*rad}
    f.task='aim '+right+'° right, '+up+'° up'
  }else if(['ceiling','floor','away','left','right','ahead'].includes(op)){
    const turn=op==='left'?-52:op==='right'||op==='away'?52:0
    goal={yaw:wrap(p.yaw+turn*rad),pitch:op==='ceiling'?1.24:op==='floor'?-1.24:0}
    f.task=op==='ceiling'?'overhead':op==='floor'?'downward':op
  }else if(['mirror','phone','camera','telescope'].includes(op)){
    if(op==='telescope'){
      if(!s.scope||Math.hypot(p.x-5.6,p.z+.75)>1.15)return fail('Move to the telescope and set it first.')
    }else if(op!=='camera'&&!instrument(s,n,op))return fail('No usable '+op+' here.')
    f.view=op;f.task=op
  }else if(op==='zoom'){
    if(arg&&!row)return fail('That target is no longer visible. Look around or use a visible ID.')
    if(row){focus=row.id;goal=point(row.atPoint);f.label=row.label}
    else if(prev?.goal)goal=prev.goal
    f.view=prev?.view||'wide'
    f.task=arg?'zoom on '+(row?.label||arg):prev?.task||'zoom'
    f.result='Lens zoom '+f.zoom.toFixed(1)+'x.'
    f.interest=.16
  }else if(['closer','read','look','follow','glance','stare','contact','share','back'].includes(op)){
    if(arg&&!row||!row&&!['closer','read','back'].includes(op))return fail('That target is no longer visible. Look around or use a visible ID.')
    if(op==='share'||op==='contact'){
      if(!row.id.startsWith('person:'))return fail('Choose someone whose eyes you see.')
      if(op==='share'){
        const g=shared(s,n,row.id.slice(7),seen)
        if(!g)return fail('I cannot see the direction of their eyes.')
        row=g.best
        if(!row){goal={yaw:g.ray.yaw,pitch:g.ray.pitch};f.result='Following their direction. The exact target is uncertain.'}
      }
    }
    if(row){
      focus=row.id;goal=point(row.atPoint)
      f.label=row.label
      if(['follow','contact','stare'].includes(op)||op==='closer'&&row.id.startsWith('person:'))f.track=row.id
      if(op==='contact'){f.view='closer';f.contact=true;f.result='Looking at their eyes. They choose whether to look back.'}
    }
    if(op==='closer'||op==='read'){
      f.view=op
      if(!row&&prev?.goal)goal=prev.goal
    }
    if(op==='glance'){
      f.until=s.time+1.25;f.returnTo=m.focus
      if(prev?.goal&&!prev.until)f.resume={goal:prev.goal,track:prev.track,hold:prev.hold,zoom:prev.zoom,label:prev.label,previous:prev.previous,since:prev.since}
    }
    if(op==='stare')f.hold=true
    if(op==='back'){
      if(!enqueue||p.action||p.queue?.length||p.seated||p.ride||p.brace||p.fall)return fail('Cannot step back while busy or seated.')
      move=[{op:'walk',amount:-1.5}];f.view='whole';f.start={x:p.x,z:p.z}
    }
    f.interest=f.hold ? .28 : .16
  }else return fail('Unknown eye command. Use help eyes.')
  if(goal)f.goal=goal
  if(!['hold','close','release'].includes(op))f.requested=true
  return {apply(){
    if(move)enqueue(s,n,move)
    release(p,prev)
    if(op==='close'||op==='open'){p.face??={v:{}};p.face.lids=op==='close'?1:null}
    if(goal){
      f.previous=p.face?.gaze??null;look(p,goal)
      if(f.track?.startsWith('person:'))p.face.gaze.peer=f.track.slice(7)
    }
    m.focus=focus;m.fixation=f
  }}
}

// A step of the body has turned head and trunk to something. An older fixation lets go
// of the eyes, and the next question shows what they meet there.
export function restEyes(s,n){
  const m=s.minds[n],p=s.people[n],prev=m.fixation
  release(p,prev)
  m.focus=null
  m.fixation={since:s.time,seen:prev?.seen||[],view:'wide',zoom:zoomValue(prev?.zoom??1,prev?.zoom??1),requested:true}
}

export function instrument(s,n,kind){
  const p=s.people[n]
  // Only poses supplied by the physical device can choose a remote viewpoint.
  // An answer from the model never supplies coordinates.
  const lens=kind==='phone'?p.phone?.lens:p.camera?.lens
  if(kind==='mirror'){
    const mirror=p.mirror
    if(!mirror||!sightLine(s,n).sees(mirror)||![mirror.yaw,mirror.width,mirror.height].every(Number.isFinite))return
    const eye=eyePoint(s,n),nx=Math.sin(mirror.yaw),nz=-Math.cos(mirror.yaw)
    const depth=(eye.x-mirror.x)*nx+(eye.z-mirror.z)*nz
    if(depth<.05||Math.abs((eye.x-mirror.x)*nz-(eye.z-mirror.z)*nx)>.02||Math.abs(eye.y-mirror.y)>.02)return
    const width=Math.min(mirror.width,mirror.height*512/360)
    if(width<.05)return
    return {x:eye.x-2*depth*nx,y:eye.y,z:eye.z-2*depth*nz,yaw:mirror.yaw,pitch:0,
      near:depth+.002,mirror:true,field:2*Math.atan(.48*width/depth)/rad}
  }
  if(lens&&[lens.x,lens.y,lens.z,lens.pitch,lens.yaw].every(Number.isFinite)&&distance(lens,eyePoint(s,n))<1.3)
    return {...point(lens),yaw:lens.yaw,pitch:clamp(lens.pitch,-1.55,1.55)}
}

export function eyeRequest(s,n){
  const m=s.minds[n],f=m.fixation,view=f?.view||'wide'
  const optic=['phone','mirror','camera'].includes(view)?instrument(s,n,view):undefined
  if((view==='phone'||view==='mirror')&&!optic)return null
  if(view==='telescope'&&(!s.scope||Math.hypot(s.people[n].x-5.6,s.people[n].z+.75)>1.15))return null
  let field=view==='read'?12:view==='closer'?18:36
  if(f?.goal?.x!=null){
    const d=distance(f.goal,eyePoint(s,n)),face=m.focus?.startsWith('person:')
    const span=face ? (f.contact ? .43 : .66) : f.label==='clock' ? 1.55 : f.label==='computer' ? .82 : /board/.test(f.label)?4.65:0
    if(span&&view==='closer')field=clamp(2*Math.atan(span/(2*d))/rad,7,80)
    if(view==='read')field=clamp(2*Math.atan((/board/.test(f.label)?1.17:.25)/d)/rad,6,72)
    if(view==='whole')field=clamp(2*Math.atan(2.35/d)/rad,30,90)
  }
  return {view,field,optic,scope:view==='telescope'?s.scope:undefined,zoom:zoomValue(1,f?.zoom??1)}
}
export function legend(view){
  if(view==='around')return 'Four views clockwise, top left to bottom right — ahead, right, behind, left.'
  if(view==='telescope')return 'Through the telescope.'
  return (['mirror','phone','camera'].includes(view)?view+' — ':'')+'Left is wide. Right magnifies the same centre, not a second scene.'
}

export function stepFocus(s,n,dt){
  const p=s.people[n],m=s.minds[n],f=m?.fixation
  if(!p||!m||p.away||p.asleep)return
  if(f&&s.time<f.since){release(p,f);delete m.fixation;return}
  if(f?.until!=null&&s.time>=f.until){
    release(p,f);m.focus=f.returnTo||null;m.fixation={since:s.time,seen:f.seen,...f.resume}
    if(f.resume){
      look(p,f.resume.goal)
      if(f.resume.track?.startsWith('person:'))p.face.gaze.peer=f.resume.track.slice(7)
    }
    return
  }
  const g=p.face?.gaze
  if(f?.goal&&g?.byEyes&&!g.reflex){
    if(f.track){
      const q=eyesOpen(s,n)&&movingTarget(s,f.track)
      if(q&&sightLine(s,n).sees(q,f.track.slice(f.track.indexOf(':')+1))){
        Object.assign(g,q);f.goal=q
      }else{delete f.track;delete g.peer;f.result='Lost sight. Holding the last visible point.'}
    }
    // The existing neck and binocular solver leads with the eyes. Allow the
    // trunk to catch up only when no pose or body action owns that joint.
    const j=p.joints??={}
    if(!p.action&&!p.seated&&!p.ride&&!p.lean&&!p.brace&&(j.torsoYaw==null||j.torsoYaw===f.twist)&&s.time-f.since>.14){
      const yaw=g.x==null?g.yaw:direction(eyePoint(s,n),g).yaw
      const target=clamp(wrap(yaw-p.yaw)/rad*.26,-32,32)
      if(Math.abs(target)>3||f.twist!=null)j.torsoYaw=f.twist=(f.twist||0)+(target-(f.twist||0))*(1-Math.exp(-6*dt))
    }
  }
  if(f?.reflex&&s.time>=f.reflex.until){
    if(g?.reflex)p.face.gaze=f.reflex.before
    delete f.reflex
  }
  if(f?.hold||p.face?.steady||g&&!g.byEyes||!eyesOpen(s,n)||f?.reflex)return
  reflex(s,n,p,m)
}

// Only a measured sound level or a fast object crossing the current field
// can interrupt fixation. No words, timers or object names select a subject.
function reflex(s,n,p,m){
  const f=m.fixation
  if(!f||s.time-(f.checked??-1)<.115)return
  f.checked=s.time
  if(s.time-(f.lastStartle??-Infinity)<1.6||s.time-f.since<.4)return
  const a=heard(s,n).findLast(h=>h.level>=.73&&h.from&&s.time-h.at<.19)
  let q
  if(a){
    const bearing=direction(eyePoint(s,n),a.from)
    q={yaw:p.yaw+clamp(wrap(bearing.yaw-p.yaw),-1.2,1.2),pitch:clamp(bearing.pitch,-.6,.6)}
  }else{
    const lens=sightLine(s,n)
    for(const b of Object.values(s.items)){
      if(b.hidden||Math.hypot(b.vx||0,b.vy||0,b.vz||0)<3||distance(lens.eye,b)>4||!lens.sees(b))continue
      q=point(b);break
    }
  }
  if(!q)return
  f.lastStartle=s.time;f.reflex={before:p.face?.gaze??null,until:s.time+.23}
  look(p,q);p.face.gaze.reflex=true
}
