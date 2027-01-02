const hash=text=>{
  let value=2166136261
  for(let i=0;i<text.length;i++)value=Math.imul(value^text.charCodeAt(i),16777619)
  return (value>>>0).toString(16).padStart(8,'0')
}
const serialize=value=>{try{return typeof value==='string'?value:JSON.stringify(value??'')}catch{return ''}}
const safeAnswer=(answer,state)=>{
  let safe=answer
  const place=String(state?.place?.name||'')
  for(const part of place.split(/[,/]/).map(word=>word.trim()).filter(word=>word.length>2))
    safe=safe.replace(new RegExp(part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu'),'home')
  return safe.replace(/\b(?:api[\s_-]*key|token|secret)\s*[:=]\s*[^\s,;]{8,}|\b(?:sk-[a-z0-9_-]{12,}|hf_[a-z0-9]{20,}|gh[pousr]_[a-z0-9]{20,}|xox[baprs]-[a-z0-9-]{20,}|AIza[a-z0-9_-]{20,})\b|\beyJ[a-z0-9_-]{10,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\b|\b[a-z0-9._-]{24,}\b/gi,'[redacted]').slice(0,1200)
}

// Retain only fixed categories. Exception text can include private context.
const questionErrors=new Map([
  ['Invalid model decision.','InvalidDecision'],
  ['Incomplete model decision.','IncompleteDecision'],
  ['Empty model decision.','EmptyDecision'],
  ['Eye picture expired before inference.','ExpiredEye'],
  ['Autonomous decision paused.','AutonomyPaused'],
  ['No decision was applied.','NoDecision'],
  ['The model changed during this decision.','ModelChanged'],
  ['Superseded decision','Superseded'],
  ['The model took too long.','Timeout'],
  ['The model took too long. It stopped sending.','Silent'],
  ['Model request stopped. The model program stopped during this turn.','ProgramStopped'],
  ['Not connected','Disconnected']
])

export function createRecorder(api,state){
  const queue=[],pending=new Map(),active=new Map(),speech=new Map(),results=new Map()
  let sending=false,lastMeter=0,lastPose=0,closed=false,flight=Promise.resolve()
  const world=()=>Number(state()?.time)||0
  function add(event,fields={}){
    if(closed)return
    queue.push({event,world:world(),...fields})
    if(queue.length>1600)queue.splice(0,queue.length-1200)
  }
  async function flush(){
    if(closed||sending||!queue.length)return
    sending=true
    const rows=queue.splice(0,128)
    flight=(async()=>{try{await api('blackbox',{rows})}catch{}finally{sending=false}})()
    await flight
  }
  const timer=setInterval(flush,500)
  function questionStart(id,name,kind,context){
    const row={name,kind,private:!!context?.private,at:performance.now()}
    pending.set(id,row)
    let promptChars=0
    // The facts of the turn in characters. A picture is not text: its bytes made a short question look ten times as long.
    try{promptChars=JSON.stringify(context||{},(_,v)=>typeof v==='string'&&v.startsWith('data:')?undefined:v).length}catch{}
    add('question',{phase:'start',id,name,kind,private:row.private,promptChars})
  }
  function questionEnd(id,value){
    const row=pending.get(id)
    if(!row)return
    pending.delete(id)
    const failed=value instanceof Error,answer=failed?'':serialize(value),sealed=row.private||value?.together?.secret===true||
      /\bhost[\s_-]?(?:files|read)\b|\/host\//i.test(answer)
    add('question',{phase:'end',id,name:row.name,kind:row.kind,private:sealed,waitMs:performance.now()-row.at,
      answerChars:failed?0:answer.length,refused:!sealed&&(value?.kind==='cannot'||value?.kind==='no'||value?.then==='cannot'||value?.mode==='decline'),
      outcome:failed?'error':'answered',...(!failed&&!sealed?{answer:safeAnswer(answer,state())}:{}),...(failed?{errorType:questionErrors.get(value.message)||value.name||'Error'}:{})})
  }
  function trackSpeech(s){
    const now=new Map()
    for(const line of [s.caption,s.caption?.other])if(line?.id!==undefined){
      const id=line.id,text=typeof line.text==='string'?line.text:''
      now.set(id,{name:line.who,characters:text.length,hash:hash(text)})
      if(!speech.has(id))add('speech',{phase:'start',id,...now.get(id)})
    }
    for(const [id,line] of speech)if(!now.has(id))add('speech',{phase:'end',id,...line})
    speech.clear();for(const [id,line] of now)speech.set(id,line)
  }
  function tick(elapsed,runtimeMs,now=performance.now()){
    const s=state()
    if(!s)return
    for(const [name,p] of Object.entries(s.people||{})){
      const m=s.minds?.[name],action=p.action||null,old=active.get(name)
      if(old?.ref!==action){
        if(old){
          const result=m?.result,changed=(m?.results||0)!==old.results
          add('action',{phase:'end',name,op:old.op,ok:changed?!!result?.ok:undefined,resultChars:changed?String(result?.result||'').length:undefined})
          active.delete(name)
        }
        if(action){
          active.set(name,{ref:action,op:action.op||'',results:m?.results||0})
          add('action',{phase:'start',name,op:action.op||''})
        }
      }
      const resultCount=m?.results||0
      if(results.get(name)!==resultCount){
        results.set(name,resultCount)
        const result=m?.result,reason=String(result?.result||'')
        if(/joint.{0,16}limit|speed.{0,16}limit|limit.{0,16}(?:joint|speed)/i.test(reason))
          add('limit',{kind:/speed/i.test(reason)?'speed':'joint',name,op:result?.op||''})
      }
      if(now-lastPose>=250)add('pose',{name,x:p.x,y:p.y,z:p.z,yaw:p.yaw,op:action?.op||''})
      if(now-lastMeter>=10_000)add('meter',{name,energy:m?.mood?.energy,focus:m?.mood?.focus})
    }
    if(now-lastPose>=250)lastPose=now
    if(now-lastMeter>=10_000)lastMeter=now
    if(elapsed*1000>75||runtimeMs>40)add('hold',{source:'engine',durationMs:Math.max(elapsed*1000,runtimeMs)})
    trackSpeech(s)
  }
  // Only the kind of wait is kept. The sentence itself stays in the resident's own diary.
  function released(name,reason){add('hold',{source:'watchdog',name,kind:/decision/.test(reason)?'thought':/offer/.test(reason)?'offer':/busy|waited/.test(reason)?'invitation':/step of/.test(reason)?'step':'pause'})}
  function host(operation,field){add('host',{operation,field})}
  function error(category,characters=0){add('error',{page:'engine',category,characters})}
  async function close(){
    if(closed)return
    closed=true;clearInterval(timer);await flight
    while(queue.length){
      const rows=queue.splice(0,128)
      try{await api('blackbox',{rows})}catch{queue.length=0}
    }
  }
  return {questionStart,questionEnd,tick,host,released,error,close,get closed(){return closed}}
}

export function watchViewer(room,page){
  let last=performance.now(),start=last,count=0,longest=0,stopped=false,raf=0,errors=[]
  const send=rows=>{void room.api('blackbox-view',{rows}).catch(()=>{})}
  function frame(now){
    if(stopped)return
    const gap=Math.max(0,now-last);last=now;count++;longest=Math.max(longest,gap)
    if(now-start>=10_000){
      const memory=performance.memory?.usedJSHeapSize
      send([{event:'viewer',page,fps:count*1000/(now-start),longestMs:longest,...(Number.isFinite(memory)?{memoryMB:memory/1048576}:{})},...errors.splice(0,64)])
      start=now;count=0;longest=0
    }
    raf=requestAnimationFrame(frame)
  }
  const keepError=(category,message)=>{if(errors.length<64)errors.push({event:'error',page,category,characters:String(message||'').length})}
  const onError=e=>keepError(e.error instanceof TypeError?'TypeError':'error',e.message)
  const onReject=e=>keepError(e.reason instanceof TypeError?'TypeError':'rejection',e.reason?.message||e.reason)
  const stop=()=>{
    if(stopped)return
    if(errors.length)send(errors.splice(0,64))
    stopped=true;cancelAnimationFrame(raf)
    removeEventListener('error',onError);removeEventListener('unhandledrejection',onReject)
  }
  addEventListener('error',onError);addEventListener('unhandledrejection',onReject)
  raf=requestAnimationFrame(frame)
  return stop
}
