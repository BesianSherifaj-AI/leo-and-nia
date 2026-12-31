// What goes to the mind store when work is put aside, taken up again or finished. The engine's own
// saved state still carries the work itself; these rows are what the resident reads when they return.
const PENDING=240,text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const machineOps=new Set(['operate','collect'])

// Rows wait here, inside the save, until the store confirms them.
export function queueMind(m,row){
  m.mindPending??=[]
  if(m.mindPending.length>=PENDING)m.mindPending.splice(0,m.mindPending.length-PENDING+1)
  m.mindSeq=(m.mindSeq||0)+1
  m.mindPending.push({...row,seq:m.mindSeq})  // The store takes a row with one number and time only once.
}
export const mindBatch=m=>(Array.isArray(m.mindPending)?m.mindPending:[]).slice(0,32)
export function mindAck(m,count){if(count>0)m.mindPending.splice(0,Math.min(count,m.mindPending.length))}

// A body result at a machine, in the form the resident would write the step.
export function stepOf(r){
  if(r.op==='collect')return {do:'operate',what:'printer',op:'take'}
  if(r.op==='operate'&&r.machine&&r.cmd?.op)return {do:'operate',what:r.machine,...r.cmd}
  return null
}
const top=a=>{while(a?.under)a=a.under;return a}
const workOf=(m,row)=>(m.practice||[]).filter(r=>r.task===row.id&&machineOps.has(r.op))
export function machineOf(m,row,state){
  const used=workOf(m,row).map(stepOf).filter(Boolean).at(-1)?.what
  const a=top(state)
  return used||(a?.job?.workshop||a?.workshop?'workshop':a?.kind&&a.kind!=='task'?a.kind:'')
}
const line=r=>text(r.result,200)
// The steps the plan still holds, as the resident wrote them.
function waiting(state){
  const out=[]
  for(let a=state;a;a=a.under)for(const j of [a.job,...(a.jobs||[])]){const label=j?.text||(j?.wait?'wait '+Math.round(j.wait)+' seconds':'');if(label)out.push(text(label,80))}
  return out.slice(0,6)
}

// Put aside: what was confirmed, what is still open, what comes next.
export function checkpoint(s,n,row,state,{status='suspended',station='',dry=false}={}){
  const m=s.minds[n],a=top(state),work=workOf(m,row)
  const ok=work.filter(r=>r.ok),last=work.at(-1),left=waiting(state)
  const log=(a?.log||[]).slice(-4).map(l=>text(String(l).replace(/^- /,''),160))
  const confirmed=ok.map(line),results=[...new Set([...confirmed,...log.filter(l=>!confirmed.some(c=>l.includes(c.slice(0,60))))])].slice(-8)
  const parts=[]
  if(ok.length)parts.push('Confirmed: '+ok.slice(-3).map(line).join(' | '))
  else if(log.length)parts.push('So far: '+log.slice(-2).join(' | '))
  if(last&&!last.ok)parts.push('Last refusal: '+line(last))
  if(station)parts.push('Machine when you left: '+text(station,220))
  parts.push(left.length?'Still to do: '+left.join(', '):state?.nextStep?'Next: '+text(state.nextStep,160):'')
  const record={type:'task',id:row.id,status,machine:machineOf(m,row,state),kind:a?.kind||'task',title:text(row.text||a?.idea,160),
    summary:text(parts.filter(Boolean).join('. ').replace(/\.\./g,'.'),700),
    checkpoint:{left,turn:a?.turn||0,next:text(state?.nextStep,160),steps:ok.map(stepOf).filter(Boolean).slice(-12)},results,at:Math.round(s.time),...(row.secret?{secret:true}:{})}
  if(!dry)queueMind(m,record)
  return record
}

// Finished: close the context, and keep the sequence if the machine confirmed every step of it.
export function close(s,n,row,status){
  const m=s.minds[n]
  if(!row.ctx)return
  queueMind(m,{type:'task',id:row.id,status:'done',summary:text(row.result,300),at:Math.round(s.time)})
  delete row.ctx
}
export function skill(s,n,row){
  const m=s.minds[n],work=workOf(m,row)
  // The time that passed between two confirmed steps belongs to the sequence: a print has to finish first.
  const steps=[]
  let before=null
  for(const r of work.filter(r=>r.ok)){
    const step=stepOf(r);if(!step)continue
    const gap=before==null?0:r.at-before
    if(gap>3)steps.push({do:'wait',seconds:Math.min(60,Math.ceil(gap))})
    steps.push(step);before=r.at
  }
  if(!steps.length||!work.at(-1).ok)return null
  const record={type:'skill',machine:steps.at(-1).what,intent:text(row.instruction||row.text,240),steps:steps.slice(-12),result:line(work.at(-1)),at:Math.round(s.time),...(row.secret?{secret:true}:{})}
  queueMind(m,record)
  return record
}

// What a turn may carry from the store, already cut to size. Nothing else of the store reaches a prompt.
export function recallView(found,resume,names={}){
  if(!found||found.off)return null
  const out={}
  if(resume?.summary)out.resume={title:text(resume.title,120),summary:text(resume.summary,700),results:(resume.results||[]).slice(-4).map(r=>text(r,200)),version:resume.version}
  const waitingRows=(found.tasks||[]).filter(t=>t.id!==resume?.id).slice(0,3).map(t=>({title:text(t.title,100),machine:text(t.machine,24)}))
  if(waitingRows.length)out.tasks=waitingRows
  // A sequence too long to show whole is not shown: half of it with the final result would mislead.
  const whole=(found.skills||[]).filter(k=>k.steps.length<=8)
  if(whole.length)out.skills=whole.slice(0,1).map(k=>({machine:k.machine,intent:text(k.intent,120),steps:k.steps,result:text(k.result,160),uses:k.uses}))
  if(found.social?.length)out.social=found.social.slice(0,3).map(r=>({kind:r.kind,text:text(r.text,200),mine:!!r.mine,by:names[r.by]||'',status:r.status}))
  return Object.keys(out).length?out:null
}
