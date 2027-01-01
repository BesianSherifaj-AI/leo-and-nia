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
  delete row.reuse
  if(!row.ctx)return
  queueMind(m,{type:'task',id:row.id,status:'done',summary:text(row.result,300),at:Math.round(s.time)})
  delete row.ctx
}

// ---------- Ordinary steps of the body ----------
// Machines report their own steps. For everything else the order itself is the key: these steps were
// confirmed one by one, and the engine confirmed the order. Steps that depend on where somebody stood,
// on a partner's consent or on an activity with its own turns are not kept.
const habits=new Set(['go','circle','sit','stand','sit on the ground','lie down','take','drop','put on','give','eat','use','examine','look','point',
  'put in chest','take from chest','set text','ride','get off','material','animal','control','clap','jump','hold hand at exact height','wait'])
const passive=new Set(['wait','look','examine','point'])
const LONGEST=8
const plainStep=({timing,express,tone,unknown,...step})=>step
// One judged step of a listed task. The work itself carries the list, so a save and an interruption keep it.
export function receipt(a,step,r){
  if(!step?.do||a.kind!=='task'||!a.row||a.under)return
  if(!habits.has(step.do)||step.timing){a.unkept=true;return}
  const did=a.stepReceipts??={count:0,rows:[]}
  did.count++
  did.rows=[...did.rows,{step:plainStep(step),ok:!!r?.ok,result:text(r?.result,200)}].slice(-24)
}
// ---------- Cooking ----------
// The one activity with its own turns that is kept. Its sequence is the start and what went into the pot.
// Only the engine's results count: the dish it made and the bite it measured. A dish name is the resident's own word.
const atStove={do:'start',activity:'cook'},cooks=step=>step?.do==='start'&&step.activity==='cook'
// Called with each answer at the pot, before the body begins.
export function recipeChosen(m,row,a,r){
  if(!row)return
  const step={put:r.put,seconds:r.seconds,then:r.then}
  a.potRun={step,after:m.results||0}
  trackReuse(m,row,null,[step])
}
// The remembered recipe for the turn at the pot, when the resident took up the offered sequence.
export function recipeLine(row){
  const step=row?.reuse?.machine==='body'&&row.reuse.steps[row.reuse.planned]
  return step?.put?'- This worked before for the same order: '+step.put.join(', ')+', '+step.seconds+' s, then '+step.then:''
}
// Once per life step: turns the engine's result of the pot into receipts of the task.
export function cooked(s,n){
  const m=s.minds[n],a=m.doing,task=a?.under,run=a?.kind==='cook'&&a.potRun
  if(!run||task?.kind!=='task'||!task.row||task.under)return
  const count=(m.results||0)-run.after,rows=count>0?m.practice.slice(-count).filter(r=>r.task===task.row):[]
  const pot=rows.find(r=>r.op==='cook')
  if(!pot)return
  // The dish is read while it exists. The bite comes later.
  if(pot.ok&&!run.dish)run.dish=s.things.find(t=>t.food&&t.by===n&&t.at===pot.at)?.food.state
  const bite=run.step.then==='eat it'&&rows.find(r=>r.op==='eat')
  if(pot.ok&&run.step.then==='eat it'&&!bite)return
  delete a.potRun
  const ok=pot.ok&&(!bite||bite.ok),did=task.stepReceipts??={count:0,rows:[]}
  // Raw, hard or burnt food is a dish, but no recipe to recommend.
  if(!ok||run.dish==='done just right')delete task.cooking
  did.count+=2
  did.rows=[...did.rows,{step:{...atStove},ok:true,result:''},{step:run.step,ok,result:text((pot.ok&&bite&&!bite.ok?bite:pot).result,200)}].slice(-24)
}
// Does the finished dish answer the order? Only one plain clause that names nothing beyond the pot counts.
const dishes=new Set(['soup','stew','dish','meal','food','dinner','lunch','breakfast']),filling=new Set('a an the some and with of me us please now again'.split(' '))
export function dishMade(n,row){
  const put=row.stepReceipts?.rows.findLast(r=>r.step.put&&r.ok)?.step.put
  const asked=put&&/^(?:(?:can|could|will|would) you )?(?:please )?(?:cook|make|prepare) ([\p{L} ]+)[.!?]*$/u.exec(orderWords(n,row.instruction||row.text).toLowerCase())?.[1].trim().split(/ +/).filter(w=>!filling.has(w))
  return !!asked?.length&&asked.every(w=>dishes.has(w)?!['soup','stew'].includes(w)||put.includes('water'):
    [w,w.replace(/s$/,''),w.replace(/es$/,''),w.replace(/ies$/,'y')].some(k=>put.includes(k)))
}
// The order without the name it began with. The store compares the rest word for word.
export const orderWords=(n,said)=>text(said,300).replace(new RegExp('^(?:(?:hey|hi|ok|okay)[ ,]+)?'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])[ ,.:!]*','iu'),'')
function habit(s,n,row){
  const did=row.stepReceipts,intent=orderWords(n,row.instruction||row.text)
  if(!did||did.count>did.rows.length||!intent||intent.length>240||row.goal||row.sharedOrder||workOf(s.minds[n],row).length)return null
  if(did.rows.some(r=>r.step.put)&&!dishMade(n,row))return null  // Cooked on the way to something else.
  // A start whose pot was refused is no step of the run that worked.
  const done=did.rows.filter((r,i,all)=>r.ok&&!(cooks(r.step)&&!all[i+1]?.ok)),steps=done.map(r=>r.step),last=done.at(-1)
  if(steps.length<2||steps.length>LONGEST||steps.every(q=>passive.has(q.do))||did.rows.at(-1)!==last)return null
  const record={type:'skill',machine:'body',intent,steps,result:text(done.filter(r=>r.step.do!=='wait').at(-1).result||'done',200),at:Math.round(s.time),...(row.secret?{secret:true}:{})}
  queueMind(s.minds[n],record)
  return record
}
function failedHabit(m,now){
  for(const row of m.tasks||[]){
    const reuse=row.reuse
    if(reuse?.machine!=='body')continue
    const doing=top(m.doing),did=(doing?.row===row.id?doing:top(row.state))?.stepReceipts,count=(did?.count||0)-reuse.after
    if(count<1||count>did.rows.length)continue
    const last=did.rows.at(-1)
    if(last.ok)continue
    delete row.reuse
    if(reuse.planned<reuse.steps.length)continue
    if(!did.rows.slice(-count).every((r,i)=>sameStep(r.step,reuse.steps[i])&&(r===last||r.ok)))continue
    queueMind(m,{type:'skill',machine:'body',intent:reuse.intent,steps:reuse.steps,failed:true,result:text(last.result,200),at:Math.round(now)})
    return true
  }
}

// A plan can identify the offered sequence, but only the body's receipts can say it failed.
// Machine steps have flat fields. The order of the fields in an answer does not matter.
const sameStep=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]||JSON.stringify(a[k])===JSON.stringify(b[k]))
export function trackReuse(m,row,offer,plan){
  if(!row||!plan?.length||!offer&&!row.reuse)return
  const body=(row.reuse||offer).machine==='body'
  const steps=body?plan.filter(step=>habits.has(step.do)||cooks(step)||step.put).map(step=>cooks(step)?atStove:plainStep(step)):plan.filter(step=>step.do==='operate'||step.do==='wait')
  if(!steps.length)return
  const matches=(stored,start=0)=>stored.slice(start,start+steps.length).every((step,i)=>sameStep(step,steps[i]))
  // A resident may decide on the rest in another turn of the same task.
  const prior=row.reuse
  if(prior&&prior.planned<prior.steps.length&&matches(prior.steps,prior.planned)){
    prior.planned+=steps.length
    return
  }
  delete row.reuse
  if(!offer||!matches(offer.steps))return
  // The job queue consumes the plan. Preserve the store's exact key, including the original waits.
  const doing=top(m.doing)
  row.reuse={machine:offer.machine,steps:offer.steps.slice(),planned:steps.length,after:!body?m.results||0:doing?.row===row.id?doing.stepReceipts?.count||0:0,...(body?{intent:offer.intent}:{})}
}

export function failedReuse(m,now){
  if(failedHabit(m,now))return true
  const last=m.practice?.at(-1)
  if(last?.ok!==false||!machineOps.has(last.op))return
  const row=last.task?m.tasks.find(q=>q.id===last.task):top(m.doing),reuse=row?.reuse
  if(!reuse||reuse.machine==='body'||(m.results||0)<=reuse.after)return
  delete row.reuse
  if(reuse.planned<reuse.steps.length)return  // A shared prefix alone does not identify a sequence.
  const count=m.results-reuse.after
  if(count>m.practice.length)return  // An interrupted plan lost some of its receipts.
  const work=m.practice.slice(-count).filter(r=>r.task===last.task&&machineOps.has(r.op))
  const commands=reuse.steps.filter(step=>step.do==='operate')
  if(!work.every((r,i)=>sameStep(stepOf(r),commands[i])&&(r===last||r.ok===true)))return
  queueMind(m,{type:'skill',machine:reuse.machine,steps:reuse.steps,failed:true,result:line(last),at:Math.round(last.at)})
  return true
}

// sure: the engine, not only the resident's word, says that the order was fulfilled.
export function skill(s,n,row,sure=false){
  const m=s.minds[n],work=workOf(m,row)
  if(!work.length)return sure?habit(s,n,row):null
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
  if(whole.length)out.skills=whole.slice(0,1).map(k=>({machine:k.machine,intent:text(k.intent,k.machine==='body'?240:120),steps:k.steps,result:text(k.result,160),uses:k.uses}))
  if(found.social?.length)out.social=found.social.slice(0,3).map(r=>({kind:r.kind,text:text(r.text,200),mine:!!r.mine,by:names[r.by]||'',status:r.status}))
  return Object.keys(out).length?out:null
}
