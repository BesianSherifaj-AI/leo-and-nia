// Reading attention has no effect on the body, the world or the resident's choices.
import {candidates} from './agent.js'
import {ambient,heard,smells} from './senses.js'
import {focusDetail,rememberView,planLook} from './focus.js'

const pageSize=10
const short=(text,max=56)=>text.length>max?text.slice(0,max-1)+'…':text
const age=(s,at)=>Math.max(0,Math.round(s.time-at))+'s ago'
const recent=(s,at,seconds)=>Number.isFinite(at)&&at<=s.time+.5&&s.time-at<seconds
// A recent event has no world ID. Name its content and time, never its place in a queue.
function key(...parts){
  let a=5381,b=0
  for(const c of JSON.stringify(parts)){const x=c.codePointAt(0);a=Math.imul(a,33)^x;b=Math.imul(b,31)+x}
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36)
}
// A resting resident is asked every step. The name of an unchanged row is kept beside it.
const names=new WeakMap()
function named(row,kind,at,text,where){
  const [x,y,z]=where||[],q=names.get(row)
  if(q&&q.kind===kind&&q.at===at&&q.text===text&&Object.is(q.where,where?true:where)&&Object.is(q.x,x)&&Object.is(q.y,y)&&Object.is(q.z,z))return q.id
  const id=kind+':'+key(at,text,where)
  names.set(row,{kind,at,text,where:where?true:where,x,y,z,id})
  return id
}
function changes(s,n){
  const m=s.minds[n],b=s.people[n]?.sense,rows=new Map()
  function add(row,kind,source,at,text,where){
    if(typeof text!=='string'||!text||!Number.isFinite(at))return
    const id=named(row,kind,at,text,where),label=source+' '+age(s,at)
    // Only public news is already known without focusing on the source.
    const notice=kind==='thought:report'?text:kind==='sound'?'You heard something.':
      kind==='body:impact'?'You felt an impact.':'You felt something.'
    rows.set(id,{id,at,label,notice,facts:[label+' — '+text]})
  }
  for(const h of heard(s,n))add(h,'sound','Heard',h.at,h.what,h.from&&[h.from.x,h.from.y,h.from.z])
  for(const f of b?.felt||[])if(recent(s,f.at,30))add(f,'body:felt','Felt',f.at,f.text)
  const i=b?.body?.impact
  if(i?.part&&i.other&&recent(s,i.at,30))add(i,'body:impact','Impact',i.at,contact(i))
  // Reported changes are distinct from evidence of seeing or hearing their source.
  for(const r of m.news||[])if(recent(s,r.at,30))add(r,'thought:report','World report',r.at,r.text)
  return [...rows.values()].reverse().sort((a,b)=>b.at-a.at)
}
const latest=rows=>rows.slice(0,2).map(({id,at,notice})=>({id,at,text:notice}))
// With since, the list may be left out when nothing is as new as that.
function newer(s,n,since){
  const m=s.minds[n],b=s.people[n]?.sense,fresh=q=>q?.at>=since
  return (m?.heard||[]).some(fresh)||(b?.felt||[]).some(fresh)||fresh(b?.body?.impact)||(m.news||[]).some(fresh)
}
export const interrupts=(s,n,since)=>since!==undefined&&!newer(s,n,since)?[]:latest(changes(s,n))

const contact=c=>c.part+' against '+(c.heat?c.heat+' ':'')+c.other+
  (Number.isFinite(c.forceN)?', estimated '+c.forceN+' N':' (force unknown)')
const point=q=>q&&[q.x,q.y,q.z].every(Number.isFinite)?'Position (m) '+[q.x,q.y,q.z].map(v=>v.toFixed(2)).join(', '):''
function body(s,n){
  const p=s.people[n],b=p.sense,u=b?.body,out=[],joints=Object.entries(p.joints||{})
  function add(id,label,...facts){
    facts=facts.filter(Boolean)
    if(facts.length)out.push({id:'body:'+id,label,facts})
  }
  const angles=pattern=>joints.filter(([k,v])=>pattern.test(k)&&Number.isFinite(v)).map(([k,v])=>k+' '+Math.round(v)+'°').join(', ')
  for(const side of ['right','left']){
    const right=side==='right',item=right?p.held:p.heldLeft
    add(side+'Hand',side+' hand',point(right?p.hand:p.left),item?'Holding '+item:'Empty grip',
      angles(new RegExp('^'+side+'(Shoulder|Elbow|Wrist|Hand|Thumb|Index|Middle|Ring|Pinky)')))
    const foot=p.feet?.[side]
    add(side+'Foot',side+' foot',point(foot),angles(new RegExp('^'+side+'(Hip|Knee|Ankle)')),
      Number.isFinite(foot?.support)?'Support '+foot.support:'')
  }
  for(const c of u?.contacts||[])if(c.part&&c.other)add('contact:'+key(c.part,c.other),c.part+' contact',contact(c))
  const base=[p.yaw,p.pitch].every(Number.isFinite)?'Base heading '+Math.round(p.yaw*180/Math.PI)+'°, pitch '+Math.round(p.pitch*180/Math.PI)+'°':''
  add('head','head and eyes',base,angles(/^(torso|head|eye)/),Number.isFinite(p.face?.head?.turn)?'Head turn '+p.face.head.turn+'°':'')
  add('torso','torso',angles(/^torso/),Number.isFinite(p.crouch)?'Crouch '+p.crouch.toFixed(2)+' m':'',u?.balance&&'Balance '+u.balance,
    Number.isFinite(u?.loadKg)?'Carrying about '+u.loadKg.toFixed(2)+' kg':'')
  for(const [part,v] of Object.entries(u?.fatigue||{}))if(Number.isFinite(v))add('effort:'+key(part),part+' effort','Estimated fatigue '+Math.round(v*100)+'%')
  add('inside','internal sensations',Number.isFinite(b?.warm)?'Felt temperature about '+b.warm.toFixed(1)+' °C':'',
    Number.isFinite(b?.food)?'Fullness '+Math.round(b.food)+'%':'',Number.isFinite(b?.wet)?'Wetness '+Math.round(b.wet*100)+'%':'',
    Number.isFinite(s.minds[n].mood?.energy)?'Energy '+Math.round(s.minds[n].mood.energy)+'%':'')
  if(b?.taste?.text&&recent(s,b.taste.at,150))add('taste:'+key(b.taste.at,b.taste.text),'taste','Tasted '+age(s,b.taste.at)+' — '+b.taste.text)
  add('nose','smell',...smells(s,n))
  return out
}

function perception(s,n){
  const m=s.minds[n],events=changes(s,n),seen=candidates(s,n),sounds=ambient(s,n),physical=body(s,n)
  const thought=m.thought?[{id:'thought:'+key(m.thought),label:'my last thought',facts:['My own thought (time unknown) — '+m.thought]}]:[]
  // Include a way into every available sense even in a room full of objects.
  const groups=[seen.filter(t=>t.id.startsWith('person:')),seen.filter(t=>t.id.startsWith('thing:')),sounds,physical,thought]
  const all=new Map()
  for(const row of [...groups.map(g=>g[0]),...events,...groups.flat()])if(row&&row.id.length<=96)all.set(row.id,row)
  return {all,events,seen,sounds,physical}
}
const slots=m=>Array.from({length:4},(_,i)=>typeof m.working?.[i]==='string'?m.working[i]:'')
const lastPage=all=>Math.max(0,Math.ceil(all.size/pageSize)-1)
function targets(m,all,events){
  const last=lastPage(all),page=Number.isInteger(m.attentionPage)?Math.max(0,Math.min(last,m.attentionPage)):0
  const ids=new Set([...all.keys()].slice(page*pageSize,(page+1)*pageSize))
  if(all.has(m.focus))ids.add(m.focus)
  for(const row of events.slice(0,2))ids.add(row.id)
  const out=[...ids].map(id=>({id,label:short(all.get(id).label)}))
  if(page>0)out.push({id:'page:'+(page-1),label:'Previous targets '+page+'/'+(last+1)})
  if(page<last)out.push({id:'page:'+(page+1),label:'More targets '+(page+2)+'/'+(last+1)})
  return out
}
// Loose things stand under what they lie on. A cut list says how much it leaves out.
function inSight(seen,focus){
  const names=(rows,most)=>{
    const count=new Map()
    for(const q of rows){const name=short(q.label,25);count.set(name,(count.get(name)||0)+1)}
    const all=[...count].map(([name,c])=>c>1?c+' × '+name:name)
    return all.slice(0,most).join(', ')+(all.length>most?', '+(all.length-most)+' more':'')
  }
  const groups=new Map()
  for(const q of seen)if(q.on)groups.set(q.on,[...(groups.get(q.on)||[]),q])
  const rest=seen.filter(q=>!q.on&&q.id!==focus)
  return [...[...groups].map(([on,rows])=>on+': '+names(rows,6)+'.'),rest.length&&(groups.size?'Others: ':'')+names(rest,3)+'.'].filter(Boolean).join(' ')
}
function detail(focus,row){
  if(!focus)return []
  if(!row)return ['Unavailable now. The source is out of reach, changed or no longer sensed.']
  const source=row.at!=null||focus.startsWith('thought:')?'':focus.startsWith('sound:')?'Hearing now — ':
    focus.startsWith('body:')?'Body now — ':'In sight now — '
  return row.facts.slice(0,4).map((v,i)=>short((i?'':source)+v,320))
}
export function attention(s,n,decision=false){
  const m=s.minds[n],{all,events,seen,sounds,physical}=perception(s,n),focus=m.focus||null
  const summary=rows=>rows.filter(q=>q.id!==focus).slice(0,3).map(q=>short(q.label,25)).join(', ')
  const sight=inSight(seen,focus),audio=summary(sounds),sensations=summary(physical.filter(q=>/^body:(contact:|nose$|taste:)/.test(q.id)))
  const fringe=[
    m.vision===false?'Vision off':sight&&'Also in view (only what you see now) — '+sight,
    m.hearing===false?'Hearing off':audio&&'Other sounds — '+audio,
    sensations&&'Also sensed — '+sensations
  ].filter(Boolean)
  if(decision)rememberView(s,n,seen)
  const facts=detail(focus,all.get(focus))
  const lines=focusDetail(s,n,seen,all.get(focus),facts)
  if(decision){delete m.fixation.result;delete m.fixation.start}
  return {targets:targets(m,all,events),focus,detail:lines,fringe,interrupts:latest(events),working:slots(m)}
}

// All edits in one reply are checked before either takes effect. An enum from an
// earlier prompt alone cannot establish that a sound, face or contact is still here.
// A note that finds no free slot is not kept, and its owner hears that through tell.
// It is no fault of the rest of the answer: the eyes still move and other notes are saved.
export function applyAttention(s,n,edits,offered,enqueue,tell){
  const m=s.minds[n]
  if(edits===undefined)return []
  if(!m||!Array.isArray(edits)||edits.length>2)return ['Expected up to two attention edits.']
  const issues=[],unkept=[],patch={},written=new Set()
  let plan
  for(const edit of edits){
    if(!edit||typeof edit!=='object'||Array.isArray(edit)){issues.push('Invalid attention edit.');continue}
    const fields=Object.keys(edit),{focus,slot,text}=edit
    if(fields.length===1&&typeof edit.eyes==='string'){
      if(written.has('focus'))issues.push('Only one focus edit is possible.')
      written.add('focus')
      plan=planLook(s,n,edit.eyes,candidates(s,n),enqueue)
      if(plan.error)issues.push(plan.error)
    }else if(fields.length===1&&fields[0]==='focus'&&typeof focus==='string'){
      if(written.has('focus'))issues.push('Only one focus edit is possible.')
      written.add('focus')
      if(!focus){patch.focus=null;patch.attentionPage=0;continue}
      if(!offered?.targets?.some(q=>q.id===focus)){issues.push('That focus was not offered.');continue}
      const {all}=perception(s,n)
      if(/^page:\d+$/.test(focus)&&Number(focus.slice(5))<=lastPage(all))patch.attentionPage=Number(focus.slice(5))
      else if(all.has(focus))patch.focus=focus
      else issues.push('That focus is no longer available.')
    }else if(fields.length===1&&typeof edit.note==='string'&&[...edit.note].length<=120){
      patch.working??=slots(m)
      const free=patch.working.indexOf('')
      if(patch.working.includes(edit.note))continue
      if(free<0)unkept.push('All four private slots are full, so that note was not kept. To replace one, begin note with its number and a space.')
      else patch.working[free]=edit.note
    }else if(fields.length===2&&fields.includes('slot')&&fields.includes('text')&&Number.isInteger(slot)&&slot>=0&&slot<4&&typeof text==='string'&&[...text].length<=120){
      if(written.has(slot))issues.push('Only one edit per working slot is possible.')
      written.add(slot)
      patch.working??=slots(m);patch.working[slot]=text
    }else issues.push('Use one offered focus or a working slot 0–3 with up to 120 characters.')
  }
  if(!issues.length){
    if(enqueue&&'focus' in patch){
      const row=patch.focus&&candidates(s,n).find(q=>q.id===patch.focus)
      if(row)plan=planLook(s,n,'look '+row.id,[row],enqueue)
      else if(m.fixation){
        // Changing mental focus alone leaves the gaze where it was. Stop
        // tracking the person but keep the last point in space.
        const g=s.people[n].face?.gaze
        if(g?.byEyes)delete g.peer
        const {seen,previous,twist,zoom,goal,hold}=m.fixation
        m.fixation={since:s.time,seen,previous,twist,zoom,goal,hold}
      }
    }
    plan?.apply?.()
    Object.assign(m,patch)
  }
  if(!tell)return [...issues,...unkept]
  unkept.forEach(text=>tell(text))
  return issues
}
