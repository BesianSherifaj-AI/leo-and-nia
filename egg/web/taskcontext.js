// What goes to the mind store when work is put aside, taken up again or finished. The engine's own
// saved state still carries the work itself; these rows are what the resident reads when they return.
import {potAside,potReturned} from './world/chem-live.js'
import {lines} from './sheet.js'
import {apply as tryOut} from './workshop.js'
import {foods} from './senses.js'
import {seeds} from './places.js'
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
// The activity in hand and the steps the plan still holds, as the resident wrote them.
const named=j=>j?.text||(j?.do?Object.values(plainStep(j)).filter(v=>['string','number'].includes(typeof v)).join(' '):j?.wait?'wait '+Math.round(j.wait)+' seconds':'')
function waiting(state,hidden=()=>false){
  const out=[]
  for(let a=state;a;a=a.under)for(const j of [a.kind!=='task'&&{text:(a.meal&&a.served?.then==='eat it'?'eat':a.kind)+(a.title||a.idea?' “'+(a.title||a.idea)+'”':'')},a.job,...(a.jobs||[])]){const all=named(j),label=all&&hidden(all)?j.do||(a.kind==='task'?'a step':a.kind):all;if(label)out.push(text(label,80))}
  return out.slice(0,6)
}

// Put aside: what was confirmed, what is still open, what comes next.
export function checkpoint(s,n,row,state,{status='suspended',station='',dry=false}={}){
  const m=s.minds[n],a=top(state),used=workOf(m,row),work=used.length?used:a?.stepReceipts?.rows||[]  // Without a machine: the steps of the body.
  const {old,hides}=letGo(row,a),receipts=a?.stepReceipts,first=(receipts?.count||0)-(receipts?.rows.length||0)
  // A result from before the forgetting is no part of the new text. What was done since then is.
  const shown=old.length?work.filter((r,i)=>!old.some(f=>(used.length?r.at<=f.at:first+i<f.steps)&&hides(f,[r.result,r.step,r.cmd]))):work
  const ok=shown.filter(r=>r.ok),last=shown.at(-1),next=old.some(f=>f.lines.includes(state?.nextStep))?'':state?.nextStep
  const left=waiting(state,l=>old.some(f=>hides(f,l)))
  const log=(a?.log||[]).filter(l=>!old.some(f=>f.lines.includes(l))).slice(-4).map(l=>text(String(l).replace(/^- /,''),160))
  const confirmed=ok.map(line).filter(Boolean),results=[...new Set([...confirmed,...log.filter(l=>!confirmed.some(c=>l.includes(c.slice(0,60))))])].slice(-8)
  const parts=[]
  if(confirmed.length)parts.push('Confirmed: '+confirmed.slice(-3).join(' | '))
  else if(log.length)parts.push('So far: '+log.slice(-2).join(' | '))
  if(last&&!last.ok)parts.push('Last refusal: '+line(last))
  if(station)parts.push('Machine when you left: '+text(station,220))
  parts.push(left.length?'Still to do when you left: '+left.join(', '):next?'Next: '+text(next,160):'')
  const record={type:'task',id:row.id,status,machine:machineOf(m,row,state),kind:a?.kind||'task',title:old.some(f=>hides(f,row.text||a?.idea))?'a task':text(row.text||a?.idea,160),
    summary:text(parts.filter(Boolean).join('. ').replace(/\.\./g,'.'),700),
    checkpoint:{left,turn:a?.turn||0,next:text(next,160),steps:ok.map(r=>r.step||stepOf(r)).filter(Boolean).slice(-12)},results,at:Math.round(s.time),...(row.secret?{secret:true}:{})}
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
// An activity with its own turns. Its sequence is the start and what went into the pot.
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
// Something newer stops the cook. The engine takes the pot off the stove with it. What is in the pot and how
// long it was cooked stay with the task: nothing cooks or burns meanwhile, and the stove is free.
// A result the engine already gave, good or bad, is not touched.
export const potKeeper=a=>a.under||a  // The task outlives a refused attempt at the stove, so the food does too.
export function setPotAside(s,n,a){
  const p=s.people[n],q=p.action,keep=a&&potKeeper(a)
  if(a?.kind!=='cook'||!a.served)return
  if(a.ate){
    // Stopped while eating: the dish exists and the bite has no result yet. He finishes it when he is back.
    if(q?.op==='eat'||p.queue.some(r=>r.op==='eat')){a.meal??=q?.food||p.held||p.heldLeft;a.mealWaits=true}
    return
  }
  potBack(s,n)
  if(q?.op==='cook'&&q.began!=null){
    if(s.pot?.by!==n)return
    // Stopped again before its food was back in the pot: the saved one still counts.
    if(!keep.pot)keep.pot={step:a.served,begun:true,parts:q.put,state:s.pot.state,heat:potAside(s,s.pot),done:q.workElapsed||0,real:q.realElapsed||0}
  }else if(q?.op==='cook'||p.queue.some(r=>r.op==='cook'))keep.pot??={step:a.served}
  else return
  keep.pot.idea??=a.idea||''
  delete a.served
}
// Does this start at the stove ask for another dish than the one that waits? An ingredient the waiting pot does not
// have says so, or an idea that shares no word with it. "The soup again" and a start without an idea go on with it.
const sameMeal=new Set('continue finish resume again waiting rest same earlier before begun started it this that food meal dish dinner lunch breakfast something cook cooking'.split(' '))
const other=new Set(['new','other','another','different','instead'])
const singular=w=>foods[w]?w:[w.replace(/s$/,''),w.replace(/es$/,''),w.replace(/ies$/,'y')].find(k=>foods[k])||w
const mealWords=v=>(text(v,300).toLowerCase().match(/[\p{L}]+/gu)||[]).map(singular).filter(w=>!filling.has(w))
export function otherDish(a,pot){
  const idea=mealWords(a.idea),known=new Set([...(pot.step.put||[]),...mealWords(pot.step.dish),...mealWords(pot.idea)])
  if(!idea.length||text(a.idea,300)===text(pot.idea,300))return false
  if(idea.some(w=>other.has(w)))return true
  const named=idea.filter(w=>foods[w]&&!dishes.has(w))
  return named.length?named.some(w=>!known.has(w)):!idea.some(w=>known.has(w)||sameMeal.has(w))
}
// The engine has put a pot of water on for the resumed cook. Now the saved food is in it again, as far as it was.
export function potBack(s,n){
  const a=s.minds[n].doing,q=s.people[n].action,pot=a?.kind==='cook'&&a.served&&potKeeper(a).pot
  if(!pot?.begun||q?.op!=='cook'||q.began==null||s.pot?.by!==n)return
  q.put=pot.parts;q.workElapsed=(q.workElapsed||0)+pot.done;q.realElapsed=(q.realElapsed||0)+pot.real
  Object.assign(s.pot,{parts:pot.parts,state:pot.state});potReturned(s,s.pot,pot.heat)
  delete potKeeper(a).pot
}
// Does the finished dish answer the order? Only one plain clause that names nothing beyond the pot counts.
const dishes=new Set(['soup','stew','dish','meal','food','dinner','lunch','breakfast']),filling=new Set('a an the some and with of me us please now again'.split(' '))
export function dishMade(n,row){
  const put=row.stepReceipts?.rows.findLast(r=>r.step.put&&r.ok)?.step.put
  const asked=put&&/^(?:(?:can|could|will|would) you )?(?:please )?(?:cook|make|prepare) ([\p{L} ]+)[.!?]*$/u.exec(orderWords(n,row.instruction||row.text).toLowerCase())?.[1].trim().split(/ +/).filter(w=>!filling.has(w))
  return !!asked?.length&&asked.every(w=>dishes.has(w)?!['soup','stew'].includes(w)||put.includes('water'):
    [w,w.replace(/s$/,''),w.replace(/es$/,''),w.replace(/ies$/,'y')].some(k=>put.includes(k)))
}
// ---------- Workshop ----------
// The sequence is the start at the computer and the one sheet that makes the whole machine.
// The engine says that it was made and for which order. The sheet must make the same machine again on an empty bench.
const atDesk={do:'start',activity:'computer'}
const SHEET=800  // A desk turn shows a line of this size whole. Half a sheet would mislead.
const closing=t=>/^(?:stand|test|save|build)\b/i.exec(t)?.[0].toLowerCase()
// Called with each answer at the desk, before it is typed. Revised and added lines become one sheet.
export function sheetChosen(m,row,a,r){
  const op=r.do==='workshop'&&r.workshop?.ops?.length===1&&r.workshop.ops[0]
  if(!row||op?.op!=='sheet')return
  const old=a.sheetRun?.rows
  let rows
  try{rows=lines(op.text,old)}catch{return}
  if(!/^new\s/i.test(rows[0])){
    if(!old)return
    if(!/^(?:revise\b|\d+\s)/i.test(String(op.text).trim()))rows=[...(rows.every(closing)?old:old.filter(t=>!closing(t))),...rows]
  }
  // Of the closing lines only the last of each kind counts.
  rows=rows.filter((t,i)=>!closing(t)||!rows.slice(i+1).some(q=>closing(q)===closing(t)))
  a.sheetRun={rows,after:m.results||0}
  if(rows.some(t=>closing(t)==='build'))trackReuse(m,row,null,[{sheet:rows.join('; ')}])
}
// The remembered sheet for the turn at the desk, when the resident took up the offered sequence.
export function sheetLine(row){
  const step=row?.reuse?.machine==='body'&&row.reuse.steps[row.reuse.planned]
  return step?.sheet?'- This worked before for the same order, as one sheet: '+step.sheet:''
}
function makesAgain(s,sheet,made){
  const world={work:{...s.work,drafts:{}},files:{...s.files}},plan=t=>JSON.stringify([t.size,t.parts,t.links])
  try{
    const thing=tryOut(world,'You',{rev:0,ops:[{op:'sheet',text:sheet}]}).job?.thing
    return !!thing&&plan(thing)===plan(made)
  }catch{return false}
}
// Once per life step: turns the engine's result of the assembly into receipts of the task.
// answers(a) says whether the made machine is what the host ordered.
export function assembled(s,n,answers){
  const m=s.minds[n],a=m.doing,task=a?.under,run=a?.kind==='computer'&&a.sheetRun
  if(!run||task?.kind!=='task'||!task.row||task.under)return
  const count=(m.results||0)-run.after,made=count>0&&m.practice.slice(-count).find(r=>r.task===task.row&&r.op==='make')
  if(!made)return
  run.after=m.results
  const sheet=run.rows.join('; ')
  if(made.ok){
    const id=/\((t\d+)\)/.exec(made.result)?.[1],thing=s.things.find(t=>t.id===id)
    // Another machine, or one that took more than its sheet, leaves no receipt. The task then stays unkept.
    if(!thing||sheet.length>SHEET||!answers({...a,fabricated:true,readControl:id})||!makesAgain(s,sheet,thing))return
    delete task.building
  }
  const did=task.stepReceipts??={count:0,rows:[]}
  did.count+=2
  did.rows=[...did.rows,{step:{...atDesk},ok:true,result:''},{step:{sheet},ok:made.ok,result:text(made.result,200)}].slice(-24)
}
// ---------- Garden ----------
// The sequence is the start at the beds and each choice there that the engine carried out.
// A bed number belongs to it only when the order names one: next time another bed is free.
const atBeds={do:'start',activity:'garden'}
const bedAsked=row=>+/\bbed (?:number )?([1-4])\b/i.exec(row.instruction||row.text||'')?.[1]||0
const bedStep=(s,row,act)=>({garden:act.op,seed:act.op==='plant'?act.target:s.garden[act.amount-1]?.seed||'',...(bedAsked(row)?{bed:act.amount}:{})})
// Called with each choice at the beds, before the body begins.
export function bedChosen(s,m,row,a,act){
  if(!row)return
  const step=bedStep(s,row,act),again=a.bedRun&&sameStep(a.bedRun.step,step)
  a.bedRun={step,bed:act.amount,after:m.results||0}
  if(!again)trackReuse(m,row,null,[step])  // Stopped before a result and chosen again: still the same step.
}
// The next remembered choice, as long as the beds allow it now.
export function bedLine(s,row,options){
  const step=row?.reuse?.machine==='body'&&row.reuse.steps[row.reuse.planned]
  if(!step?.garden||!options.some(o=>o.act&&sameStep(bedStep(s,row,o.act),step)))return ''
  return 'This worked before for the same order: '+step.garden+' '+step.seed+(step.bed?' in bed '+step.bed:'')+'.'
}
// Once per life step: turns the engine's result at a bed into receipts of the task.
export function gardened(s,n){
  const m=s.minds[n],a=m.doing,task=a?.under,run=a?.kind==='garden'&&a.bedRun
  if(!run||task?.kind!=='task'||!task.row||task.under)return
  const count=(m.results||0)-run.after,r=count>0&&m.practice.slice(-count).find(r=>r.task===task.row&&r.op===run.step.garden)
  if(!r)return
  delete a.bedRun
  const did=task.stepReceipts??={count:0,rows:[]},rows=[{step:run.step,ok:r.ok,result:text(r.result,200),bed:run.bed}]
  if(!a.bedsBegun)rows.unshift({step:{...atBeds},ok:true,result:''})
  if(r.ok){a.bedsBegun=true;delete task.gardening}
  did.count+=rows.length
  did.rows=[...did.rows,...rows].slice(-24)
}
// Do the beds as they are now answer the order? Only one plain clause that names nothing beyond them counts.
const bedWords={plant:['something','anything'],water:['garden','plant','bed','everything'],harvest:['garden','plant','bed','everything']}
const bedFilling={plant:['seed','seeds'],water:['all','dry','thirsty'],harvest:['all','ripe']}
const THIRSTY=.4
export function gardenMade(s,n,row){
  const rows=row.stepReceipts?.rows.filter(r=>r.ok&&r.step.garden)||[]
  const said=rows.length&&/^(?:(?:can|could|will|would) you )?(?:please )?(plant|water|harvest)((?: \p{L}+)*?)(?: (?:in|from) (?:the |your |our )?garden)?(?:(?: in| from)? (?:the )?bed (?:number )?[1-4])?[.!?]*$/u.exec(orderWords(n,row.instruction||row.text).toLowerCase())
  if(!said)return false
  const verb=said[1],only=bedAsked(row),did=rows.filter(r=>r.step.garden===verb&&(!only||r.bed===only))
  const asked=said[2].trim().split(/ +/).filter(w=>w&&!filling.has(w)&&!bedFilling[verb].includes(w)).map(w=>[w,w.replace(/s$/,''),w.replace(/es$/,''),w.replace(/ies$/,'y')].find(k=>seeds.includes(k)||bedWords[verb].includes(k)))
  if(!asked.length&&!only)return false
  const beds=s.garden.map((b,i)=>({b,bed:i+1})).filter(q=>q.b&&(!only||q.bed===only))
  return (asked.length?asked:[bedWords[verb][0]]).every(what=>{
    if(!what)return false
    const fits=seed=>bedWords[verb].includes(what)||seed===what,mine=did.filter(r=>fits(r.step.seed))
    if(!mine.length)return false
    if(verb==='plant')return mine.some(r=>beds.some(q=>q.bed===r.bed&&q.b.seed===r.step.seed&&q.b.by===n))
    return !beds.some(q=>fits(q.b.seed)&&(verb==='water'?q.b.grown<1&&q.b.water<THIRSTY:q.b.grown>=1))
  })
}
// ---------- Drawing ----------
// The sequence is the start, the surface and the names its maker gave to the parts that landed there.
// The engine says that the ordered picture was finished. Nobody says what it looks like.
const atSheet={do:'start',activity:'draw'}
const surface=a=>({board:'whiteboard',wall:'garden wall'})[a.place||'board']||a.place
const partsOf=(rows,named)=>[...new Set(rows.map(r=>text(named(r),40)).filter(Boolean))]
// Called once, when the engine has confirmed the ordered drawing. stands: its marks are still on the sheet.
export function drawn(s,n,a,stands){
  const task=a?.under,piece=stands&&a.picture&&s.album.find(g=>g.id===a.picture)
  if(!piece||a.mate||task?.kind!=='task'||!task.row||task.under)return  // No receipt: the task stays unkept.
  const parts=partsOf(piece.lines,l=>l[7]?.part),step={draw:surface(a),...(parts.length?{parts}:{})}
  if(JSON.stringify(step).length>SHEET)return
  delete task.sketching
  const did=task.stepReceipts??={count:0,rows:[]}
  did.count+=2
  did.rows=[...did.rows,{step:{...atSheet},ok:true,result:''},{step,ok:true,result:'Finished the drawing on the '+step.draw}].slice(-24)
}
// The engine ended a drawing that followed the remembered one. Giving up is the maker's own choice and counts for nothing.
export function undrawn(s,n,a,why){
  const task=a.under,reuse=s.minds[n].tasks.find(q=>q.id===task?.row)?.reuse,step=reuse?.machine==='body'&&reuse.steps[reuse.planned]
  if(!step?.draw||task.kind!=='task'||task.under||!a.ops?.length||a.then==='give up'||step.draw!==surface(a))return
  const parts=partsOf(a.ops,o=>o.strokes?.part)
  if(!parts.every(p=>step.parts?.includes(p))||step.parts&&!parts.length)return
  const did=task.stepReceipts??={count:0,rows:[]}
  did.count+=2
  did.rows=[...did.rows,{step:{...atSheet},ok:true,result:''},{step,ok:false,result:text(why,200)}].slice(-24)
}
export function drawingLine(row){
  const step=row?.reuse?.machine==='body'&&row.reuse.steps[row.reuse.planned]
  return step?.draw?'- This worked before for the same order: a drawing on the '+step.draw+(step.parts?' with these parts: '+step.parts.join(', '):'')+'. It can look different this time.':''
}
// The order without the name it began with. The store compares the rest word for word.
export const orderWords=(n,said)=>text(said,300).replace(new RegExp('^(?:(?:hey|hi|ok|okay)[ ,]+)?'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])[ ,.:!]*','iu'),'')
function habit(s,n,row){
  const did=row.stepReceipts,intent=orderWords(n,row.instruction||row.text)
  if(!did||did.count>did.rows.length||!intent||intent.length>240||row.goal||row.sharedOrder||workOf(s.minds[n],row).length)return null
  if(did.rows.some(r=>r.step.put)&&!dishMade(n,row))return null  // Cooked on the way to something else.
  if(did.rows.some(r=>r.step.garden)&&!gardenMade(s,n,row))return null
  // A start whose pot, machine, bed or sheet was refused is no step of the run that worked.
  const done=did.rows.filter((r,i,all)=>r.ok&&!(startOf(r.step)&&!all[i+1]?.ok)),steps=done.map(r=>r.step),last=done.at(-1)
  if(steps.length<2||steps.length>LONGEST||steps.every(q=>passive.has(q.do))||did.rows.at(-1)!==last)return null
  const record={type:'skill',machine:'body',intent,steps,result:text(done.filter(r=>r.step.do!=='wait').at(-1).result||'done',200),at:Math.round(s.time),...(row.secret?{secret:true}:{})}
  if(forgotten(row,record))return null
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
    // At the beds and at a sheet each choice comes by itself, so the refused one need not be the last.
    if(reuse.planned<reuse.steps.length&&!last.step.garden&&!last.step.draw)continue
    if(!did.rows.slice(-count).every((r,i)=>sameStep(r.step,reuse.steps[i])&&(r===last||r.ok)))continue
    queueMind(m,{type:'skill',machine:'body',intent:reuse.intent,steps:reuse.steps,failed:true,result:text(last.result,200),at:Math.round(now)})
    return true
  }
}

// A plan can identify the offered sequence, but only the body's receipts can say it failed.
// Machine steps have flat fields. The order of the fields in an answer does not matter.
const sameStep=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]||JSON.stringify(a[k])===JSON.stringify(b[k]))
const starts={cook:atStove,computer:atDesk,garden:atBeds,draw:atSheet}
const startOf=step=>step?.do==='start'?starts[step.activity]:undefined
export function trackReuse(m,row,offer,plan){
  if(!row||!plan?.length||!offer&&!row.reuse)return
  const body=(row.reuse||offer).machine==='body'
  // A start that the offered sequence does not hold is left out, except for the stove.
  const begun=step=>startOf(step)&&(cooks(step)||(row.reuse||offer).steps.some(q=>startOf(q)===startOf(step)))
  const steps=body?plan.filter(step=>habits.has(step.do)||step.put||step.sheet||step.garden||begun(step)).map(step=>startOf(step)||plainStep(step)):plan.filter(step=>step.do==='operate'||step.do==='wait')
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
  row.reuse={machine:offer.machine,steps:offer.steps.slice(),planned:steps.length,after:!body?m.results||0:doing?.row===row.id?doing.stepReceipts?.count||0:0,intent:offer.intent,result:offer.result}
}

// A word to forget also takes the sequences that the open work of this resident took up from the store,
// by the store's own rule: every word of three letters or more must occur in what the sequence says.
const said=v=>v&&typeof v==='object'?Object.values(v).map(said).join(' '):String(v??'')
const termsOf=v=>new Set(said(v).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu))
const matches=(word,v)=>{const have=termsOf(v);return [...termsOf(word)].every(w=>have.has(w))}
// The open work also notes the word and which of its lines are older, so the next checkpoint leaves those out.
export function forgetReuse(m,word,at=0){
  if(!termsOf(word).size)return
  const open=new Set([...(m.tasks||[]),top(m.doing)])
  for(const row of open)if(row){
    if(row.reuse){
      // An older save kept the sequence without the order and the result. The words of the task stand for them.
      const {machine,intent,result,steps}=row.reuse
      if(matches(word,[machine,intent??[row.instruction,row.text,row.idea],result,steps]))delete row.reuse
    }
    if(row.row||['done','failed','stopped'].includes(row.status))continue  // Listed work is noted in the list.
    const state=!row.id?m.doing:row.state||(top(m.doing)?.row===row.id?m.doing:null),a=top(state)
    const lines=[...(a?.log||[]),state?.nextStep].filter(l=>l&&matches(word,l))
    row.forgot=[...(row.forgot||[]).filter(f=>f.word!==word),{word:String(word).slice(0,120),at,lines,steps:a?.stepReceipts?.count||0}].slice(-12)
  }
}
// A run that was under way when a word was forgotten does not put it back into the store when it ends.
const forgotten=(row,record)=>(row.forgot||[]).some(f=>matches(f.word,[row.instruction,row.text,record.intent,record.steps,record.result]))
function letGo(row,a){
  return {old:[...(row.forgot||[]),...(a?.forgot||[])],hides:(f,v)=>matches(f.word,v)}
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
  if(forgotten(row,record))return null
  queueMind(m,record)
  return record
}

// What a turn may carry from the store, already cut to size. Nothing else of the store reaches a prompt.
export function recallView(found,resume,names={}){
  if(!found||found.off)return null
  const out={}
  if(resume?.summary)out.resume={title:text(resume.title,120),summary:text(resume.summary,700),results:(resume.results||[]).slice(-4).map(r=>text(r,200)),version:resume.version}
  const waitingRows=(found.tasks||[]).filter(t=>t.title&&t.id!==resume?.id).slice(0,3).map(t=>({title:text(t.title,100),machine:text(t.machine,24)}))
  if(waitingRows.length)out.tasks=waitingRows
  // A sequence too long to show whole is not shown: half of it with the final result would mislead.
  const whole=(found.skills||[]).filter(k=>k.steps.length<=8)
  if(whole.length)out.skills=whole.slice(0,1).map(k=>({machine:k.machine,intent:text(k.intent,k.machine==='body'?240:120),steps:k.steps,result:text(k.result,160),uses:k.uses,...(k.told?{told:true}:{})}))
  if(found.social?.length)out.social=found.social.slice(0,3).map(r=>({kind:r.kind,text:text(r.text,200),mine:!!r.mine,by:names[r.by]||'',status:r.status,...(r.kind==='project'&&r.private?{private:true}:{})}))
  return Object.keys(out).length?out:null
}
