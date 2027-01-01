import {eyesOpen} from './senses.js'
import {gesture} from './deskgesture.js'
import {veil} from './mind.js'

const machines=['leo','nia']
const ops=new Set('click move down up drag scroll type credential key run open search read windows focus close terminal freeze restore restart start stop wait switch bring export'.split(' '))
const seat=(s,p)=>{
  if(p?.seated!=='computer'||p.away||p.asleep||p.fall)return null
  const pc=p.seatAnchor?.pc||'leo'
  return s.pcs?.[pc]?.layout?.blocked?null:pc
}
const text=v=>String(v??'').slice(0,6000)
const fail=message=>{throw Error(message)}
const safeCode=v=>Number.isInteger(v)?String(v):'unavailable'

export function liveAssets(s){
  const used=new Set(Object.keys(s.madeAssets||{}))
  for(const t of [...(s.things||[]),...(s.bin||[])]){
    for(const asset of [t.made,t.madeSound,t.madeTexture])if(asset?.hash)used.add(asset.hash)
  }
  return [...used]
}

function validate(step){
  if(step?.op==='error')fail(text(step.why))
  if(!ops.has(step?.op))fail('Unknown computer step.')
  const range=(value,min,max,label)=>{
    if(!Number.isFinite(value)||value<min||value>max)fail(label+' must be '+min+' to '+max+'.')
  }
  function point(pair){
    if(!Array.isArray(pair)||pair.length!==2)fail('Expected [x,y].')
    range(pair[0],0,1000,'x')
    range(pair[1],0,1000,'y')
  }
  if(['click','move','down','up','scroll'].includes(step.op))point([step.x,step.y])
  if(step.op==='drag'){point(step.from);point(step.to)}
  if(step.op==='wait')range(step.seconds,0,120,'Wait in seconds')
  if(step.op==='run'&&step.wait!=null)range(step.wait,0,120,'Command wait in seconds')
  if(step.op==='switch'&&!['linux','egg'].includes(step.input))fail('The monitor inputs are linux and egg.')
  const field={type:'text',run:'command',open:'what',key:'keys',search:'words',bring:'path'}[step.op]
  if(field&&(typeof step[field]!=='string'||!step[field]))fail('Missing '+field+'.')
  if(step.op==='type'&&Array.from(step.text).length>4000)fail('Type exceeds 4000 characters.')
}

function report(step,r){
  switch(step.op){
    case 'run':return (r.done?'Terminal exit code '+safeCode(r.code):'Command still running.')+'\n'+text(r.text)
    case 'terminal':return text(r.text)
    case 'read':return [r.title,r.url,text(r.text),r.more?'More text available.':'',
      ...(r.links||[]).slice(0,20).map(l=>l.text+' '+l.url)].filter(Boolean).join('\n')
    case 'search':return (r.results||[]).slice(0,8).map(l=>[l.title,l.url,l.text].join(' ')).join('\n')||'No search results.'
    case 'windows':return (r.windows||[]).slice(0,60).map(w=>[w.id,w.title,w.program,w.x,w.y,w.w,w.h,w.active?'active':''].join(' ')).join('\n')||'No windows.'
    case 'export':return 'Exported to '+step.path+'.'
    default:return step.op+' '+(r.state||'succeeded')+'.'
  }
}

// What a step was, in the words of its owner. A private text stays private.
const short=(v,n)=>{const t=String(v??'').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n-1)+'…':t}
export function stepText(step){
  if(step.op==='credential'||step.private)return 'typed private text'
  const what=step.command??step.what??step.words??step.url??step.path??step.text??step.keys??step.input??
    (Number.isFinite(step.x)?step.x+','+step.y:Number.isFinite(step.seconds)?step.seconds+' s':'')
  return short(step.op+' '+(what||''),110)
}
// The first line tells how it went, the last one what came out.
export function stepResult(line){
  // An empty shell prompt is no result.
  const rows=String(line||'').split('\n').map(v=>v.trim()).filter(v=>v&&!/^\S+@\S+ \S+ [$#]$/.test(v))
  return short(rows.length>1?rows[0]+', last line: '+rows.at(-1):rows[0],130)
}

// A seat owns a batch. A running shell job belongs to the resident even after standing up.
export function createLinuxDesktop(s,{api,canSee=()=>true,changed=()=>{},notify=()=>{},pollMs=2000,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),headers,modelRoot,spend,refund,refusal}){
  const active=new Map(),receipts=new Map(),done=new Map(),seen=new Map(),questions=new Map(),jobs=new Set()
  const poses=new Map(),inputRevision=new Map()
  let closed=false
  const send=(pc,step)=>api('resident-pc',{...step,pc})
  const current=(n,p,pc,anchor)=>!closed&&s.people[n]===p&&seat(s,p)===pc&&p.seatAnchor===anchor
  function switchInput(pc,input){
    if(!machines.includes(pc)||!['egg','linux'].includes(input))fail('Unknown computer or monitor input.')
    if(!closed&&s.pcs[pc].input!==input){
      inputRevision.set(pc,(inputRevision.get(pc)||0)+1)
      for(const [n,row] of seen)if(row.pc===pc)seen.delete(n)
      s.pcs[pc].input=input
      changed()
    }
  }
  function clearPose(pc){
    clearTimeout(poses.get(pc))
    poses.delete(pc)
    delete s.pcs[pc].gesture
  }
  function hands(pc,n,step){
    if(step.private||step.op==='credential'){clearPose(pc);return}
    const g=gesture(s,pc,n,step)
    if(!g)return
    clearTimeout(poses.get(pc))
    poses.set(pc,setTimeout(()=>clearPose(pc),Math.ceil((g.until-g.at)*1000)))
  }
  function completion(n,pc,owner,r){
    if(closed||s.minds[n]!==owner)return
    notify(n,pc+'.lan terminal '+(r.ok&&r.done?'finished, code '+safeCode(r.code)+'.':'completion could not be confirmed.'))
    changed()
  }
  function track(n,pc,id,owner){
    if(s.minds[n]!==owner)return
    const job={timer:null}
    jobs.add(job)
    async function poll(){
      if(!jobs.has(job))return
      let r
      try{r=await send(pc,{op:'job',job:id,guest:n.toLowerCase()!==pc})}catch{r={ok:false}}
      if(!jobs.has(job))return
      if(!closed&&r.ok&&!r.done&&s.minds[n]===owner){
        job.timer=setTimeout(poll,pollMs)
        return
      }
      jobs.delete(job)
      completion(n,pc,owner,r)
    }
    job.timer=setTimeout(poll,pollMs)
  }
  function cancel(n){
    questions.delete(n)
    receipts.delete(n)
    done.delete(n)
    seen.delete(n)
    for(const [pc,batch] of active)if(batch.n===n){
      active.delete(pc)
      batch.stop?.()
      clearPose(pc)
    }
  }
  function close(){
    closed=true
    for(const {n} of active.values())cancel(n)
    for(const {timer} of jobs)clearTimeout(timer)
    for(const pc of poses.keys())clearPose(pc)
    jobs.clear();receipts.clear();seen.clear();questions.clear()
  }
  async function context(n,{image=false,valid:allowed=()=>true}={}){
    const p=s.people[n],pc=seat(s,p),anchor=p?.seatAnchor
    if(closed||!machines.includes(pc)||!allowed())return {}
    const stamp={},input=s.pcs[pc].input,guest=n.toLowerCase()!==pc,owner=s.minds[n]
    const revision=inputRevision.get(pc)
    questions.set(n,stamp)
    const valid=()=>allowed()&&inputRevision.get(pc)===revision&&questions.get(n)===stamp&&s.minds[n]===owner&&current(n,p,pc,anchor)&&s.pcs[pc].input===input
    const visible=()=>image&&canSee(n)&&eyesOpen(s,n)
    const pending=receipts.get(n)
    const linux={pc,input,text:pending?.pc===pc?pending.text:''}
    const result={linux}
    let observed
    try{
      if(input==='linux'){
        const r=await send(pc,{op:'context',guest})
        if(!valid())return {}
        if(!r.ok)fail(r.why||'Computer unavailable.')
        Object.assign(linux,{state:r.state,user:r.user||pc,freeDisk:r.freeDisk,installed:r.installed,internet:r.internet})
        if(r.why)linux.text=[linux.text,text(r.why)].filter(Boolean).join('\n')
        if(!guest&&r.password)linux.password=r.password
        if(!guest&&r.hasPassword)linux.hasPassword=true
        if(r.hidden||r.state!=='on')seen.delete(n)
        if(r.hidden)linux.privateScreen=true
        if(guest&&r.hidden)fail('The owner has a private screen.')
        if(visible()&&!r.hidden&&r.installed!==false&&r.state==='on'){
          const prior=seen.get(n)
          const last=prior?.pc===pc&&prior.anchor===anchor&&prior.epoch===r.epoch?prior.n:undefined
          const shot=await send(pc,{op:'shot',n:last,width:1024,quality:82,guest,publicOnly:true})
          if(!valid())return {}
          if(!shot.ok)fail(shot.why||'Screen capture unavailable.')
          if(shot.hidden){seen.delete(n);linux.privateScreen=true;fail('The owner has a private screen.')}
          if(shot.changed===false||last!=null&&shot.n===last)linux.unchanged=true
          else if(shot.image){
            result.image=shot.image
            observed={pc,n:shot.n,anchor,epoch:r.epoch}
          }else fail('Screen capture unavailable.')
        }
      }
    }catch(e){linux.text=[linux.text,text(e.message)].filter(Boolean).join('\n')}
    if(!valid())return {}
    if(observed&&visible())seen.set(n,observed)
    else if(observed)delete result.image
    if(receipts.get(n)===pending)receipts.delete(n)
    questions.delete(n)
    return result
  }
  async function run(n,steps){
    const p=s.people[n],pc=seat(s,p),anchor=p?.seatAnchor
    if(closed||!machines.includes(pc))return {ok:false,result:'Sit at a computer first.'}
    if(active.has(pc)){
      const result='This computer is still processing another batch.'
      receipts.set(n,{pc,text:result})
      return {ok:false,result}
    }
    const batch={n},lines=[],owner=s.minds[n]
    active.set(pc,batch)
    questions.delete(n)
    let retryWaits=0
    const valid=()=>active.get(pc)===batch&&s.minds[n]===owner&&current(n,p,pc,anchor)
    const check=()=>{if(!valid())fail('Computer session ended.')}
    let ok=false
    try{
      if(!Array.isArray(steps)||!steps.length||steps.length>8)fail('Expected 1 to 8 computer steps.')
      for(const step of steps){
        check()
        validate(step)
        if(step.op==='credential'&&n.toLowerCase()!==pc)fail('Private input requires your own computer.')
        if(s.place?.name&&Object.values(step).some(v=>typeof v==='string'&&veil({place:s.place},v)!==v))
          fail('The request contains the host’s private location.')
        if(step.op==='switch'){
          switchInput(pc,step.input)
          lines.push('Monitor input '+step.input+'.')
          continue
        }
        if(step.op==='wait'){
          await new Promise(resolve=>{
            const timer=setTimeout(resolve,step.seconds*1000)
            batch.stop=()=>{clearTimeout(timer);resolve()}
          })
          check()
          lines.push('Waited '+step.seconds+' s.')
          continue
        }
        // The real internet takes focus: a search costs more than reading one page.
        let paid
        if((step.op==='search'||step.op==='read')&&spend){
          paid=spend(s,n,step.op)
          if(!paid?.ok)fail(refusal?.(paid)||'Not enough focus for this.')
        }
        if(step.op==='run'&&jobs.size>=32)fail('32 terminal jobs are still pending.')
        const printing=step.op==='bring'&&step.place==='printer'&&/\.stl$/i.test(step.path)
        const indicator=step.op==='bring'&&/\.json$/i.test(step.path)
        let request=step
        if(indicator){
          if(typeof step.place!=='string'||!/^t\d+\.[A-Za-z][\w-]{0,23}$/.test(step.place)||
            step.name!=null||step.size!=null||step.material!=null)fail('Use only the indicator JSON and a built lamp, e.g. bring world/out.json place t1.lp.')
          request={op:'bring',path:step.path,place:'indicator'}
        }else if(step.op==='bring')request={op:'bring',path:step.path,...(printing?{place:'printer'}:{used:liveAssets(s)})}
        if(step.op==='export'){
          const {exportImported}=await import('./deskexport.js')
          request={op:'export',...await exportImported(s,n,step,{headers,modelRoot})}
          check()
        }
        const onLinux=s.pcs[pc].input==='linux',monitor=inputRevision.get(pc)
        if(onLinux)hands(pc,n,step)
        const sendStep=async()=>{
          const answer=await send(pc,{...request,guest:n.toLowerCase()!==pc})
          if(!closed&&step.op==='run'){
            if(answer.ok&&!answer.done&&answer.job)track(n,pc,answer.job,owner)
            else if(!valid())completion(n,pc,owner,answer)
          }
          check()
          return answer
        }
        let r=await sendStep()
        while(!r.ok&&retryWaits<2){
          const match=typeof r.why==='string'&&r.why.match(/will retry in (\d+) s/)
          if(!match)break
          retryWaits++
          await pause(Math.min(15,Number(match[1]))*1000)
          check()
          r=await sendStep()
        }
        if(!r.ok){
          if(paid?.cost)refund?.(s,n,paid)
          fail(r.why||'Computer request failed.')
        }
        if(!onLinux&&monitor===inputRevision.get(pc)){
          switchInput(pc,'linux')
          hands(pc,n,step)
        }
        if(printing){
          const {printSTL}=await import('./modeller.js')
          check()
          lines.push(await printSTL(s,n,r,step,check))
          changed()
        }else if(indicator){
          const {bindIndicator}=await import('./workshop.js')
          check()
          lines.push(bindIndicator(s,n,step.place,r.indicator))
          changed()
        }else if(step.op==='bring'){
          const {placeImported}=await import('./imports.js')
          check()
          const placed=await placeImported(s,n,r.asset,step)
          if(!placed.ok)fail(placed.text||placed.why)
          lines.push(placed.text)
          changed()
        }else lines.push(report(request,r))
      }
      check()
      ok=true
    }catch(e){lines.push('Step '+(lines.length+1)+' failed. '+text(e.message))}
    finally{
      if(valid())receipts.set(n,{pc,text:lines.join('\n').slice(-12000)})
      done.set(n,lines.map((line,i)=>({text:stepText(steps?.[i]||{op:'step'}),told:stepResult(line)})))
      if(active.get(pc)===batch)active.delete(pc)
    }
    return {ok,result:ok?'Computer steps complete.':'Computer steps interrupted or unsuccessful.'}
  }
  // The last batch in short, once, for the memory of the task it belongs to.
  function takeRows(n){
    const rows=done.get(n)||[]
    done.delete(n)
    return rows
  }
  return {context,run,takeRows,cancel,switchInput,close}
}
