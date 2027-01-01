const pictures=new Set(['none','eyes','board','easel','phone','screen'])
const limit=1100,deepLimit=2600,queueLimit=6,resumeWithin=1800
const noteLimit=480,maxNotes=5

export function request(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('A longer thought needs a question and a picture.')
  const question=typeof value.question==='string'?value.question.replace(/\s+/g,' ').trim():''
  if(typeof value.picture!=='string')throw Error('A longer thought needs a question and a picture.')
  const picture=value.picture.trim()
  if(!question||question.length>240||/[\u0000-\u001f]/.test(question))throw Error('The longer-thought question must be 1 to 240 plain characters.')
  if(!pictures.has(picture)&&!(/^(?:photo|drawing|model):[^:\u0000-\u001f]{1,80}$/.test(picture)))throw Error('Choose none, eyes, board, easel, phone, screen, or a named photo, drawing or model.')
  if(value.mode!==undefined&&value.mode!=='deep')throw Error('The only mode of a longer thought is deep.')
  return value.mode==='deep'?{question,picture,mode:'deep'}:{question,picture}
}

export function sentence(value,max=limit){
  let text=String(value||'').replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'').replace(/\s+/g,' ').trim()
  if(text.length<=max)return text
  const cut=text.slice(0,max),ends=[...cut.matchAll(/[.!?…](?=["'”’)}\]]?(?:\s|$))/g)]
  if(ends.length)return cut.slice(0,ends.at(-1).index+1).trim()
  return cut.slice(0,max-1).trimEnd()+'…'
}

export function modelPicture(canvas,piece){
  const cells=Array.isArray(piece?.cells)?piece.cells.slice(0,430):[]
  if(!canvas||!cells.length)return null
  canvas.width=640;canvas.height=448
  const g=canvas.getContext('2d',{willReadFrequently:true}),have=new Set(cells.map(c=>c.slice(0,3).join(','))),size=10
  g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height)
  const face=(pts,color)=>{g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=color;g.fill();g.strokeStyle='#27323a';g.lineWidth=.65;g.stroke()}
  const shade=(color,factor)=>{
    const m=/^#([\da-f]{6})$/i.exec(color||'')
    if(!m)return color||'#c8c8c8'
    const n=parseInt(m[1],16),r=Math.min(255,Math.round(((n>>16)&255)*factor)),b=Math.min(255,Math.round((n&255)*factor)),v=Math.min(255,Math.round(((n>>8)&255)*factor))
    return `rgb(${r},${v},${b})`
  }
  const ordered=[...cells].sort((a,b)=>a[0]+a[2]+a[1]-(b[0]+b[2]+b[1]))
  for(const [x,y,z,color] of ordered){
    if(![x,y,z].every(Number.isFinite))continue
    const cx=320+(x-z)*size*.68,top=356-(x+z)*size*.34-y*size*.68
    const a=[cx,top],b=[cx+size*.68,top+size*.34],c=[cx,top+size*.68],d=[cx-size*.68,top+size*.34]
    if(!have.has([x,y+1,z].join(',')))face([a,b,c,d],color)
    if(!have.has([x,y,z-1].join(',')))face([a,b,[cx,top+size*1.36],d],shade(color,.78))
    if(!have.has([x-1,y,z].join(',')))face([a,d,[cx-size*.68,top+size*1.02],[cx,top+size*1.36]],shade(color,.62))
  }
  return canvas.toDataURL('image/jpeg',.92)
}

export function createDeepThoughts({s,model,ready=()=>!s.paused,defer,canSee,capture,send,reserve,busy,spend,refund,done,failed,changed,deep,now=()=>Date.now()}){
  const active=new Map(),queues=new Map()
  let serial=0
  const cancelled=job=>job.stopped||active.get(job.name)!==job||s.minds?.[job.name]!==job.mind
  const interrupted=d=>({state:'interrupted',question:d.question,picture:d.picture,at:s.time,paid:d.paid,notes:d.notes})
  function wait(ms,job){
    return new Promise((resolve,reject)=>{
      if(cancelled(job))return reject(Error(job.reason||'Longer thought cancelled.'))
      const timer=setTimeout(()=>{
        job.timer=null
        job.cancel=null
        if(cancelled(job))reject(Error(job.reason||'Longer thought cancelled.'))
        else resolve()
      },ms)
      job.timer=timer
      job.cancel=reason=>{clearTimeout(timer);job.timer=null;job.cancel=null;reject(Error(reason||'Longer thought cancelled.'))}
    })
  }
  async function bounded(promise,job,deadline){
    const left=deadline-now()
    if(left<=0)throw Error('Longer thought reached its '+job.seconds+' second limit.')
    return Promise.race([promise,new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        if(job.timer===timer)job.timer=null
        job.cancel=null
        reject(Error('Longer thought reached its '+job.seconds+' second limit.'))
      },left)
      job.timer=timer
      const cancel=reason=>{clearTimeout(timer);job.timer=null;job.cancel=null;reject(Error(reason||'Longer thought cancelled.'))}
      job.cancel=cancel
      const clear=()=>{clearTimeout(timer);if(job.timer===timer)job.timer=null;if(job.cancel===cancel)job.cancel=null}
      Promise.resolve(promise).finally(clear).catch(()=>{})
    })])
  }
  function clearTimer(job){if(job.timer){clearTimeout(job.timer);job.timer=null}}
  function reject(job,error){
    // After a world reset the name belongs to somebody new: nothing of the old session is written there.
    if(s.minds?.[job.name]!==job.mind){job.paid=0;return}
    const m=job.mind
    if(job.deep&&job.accepted&&job.stopped){
      // An accepted session that was interrupted keeps its charge and may go on later without another.
      m.deep=interrupted(m.deep)
      job.paid=0
      failed(job.name,job.request,'It was interrupted. Ask the same question in mode deep again to go on; that costs nothing more.')
      return
    }
    if(job.paid){refund(s,job.name,job.deep?{amount:job.paid,field:'energy'}:job.paid);job.paid=0}
    // A failed session is over, and a short rest keeps a broken model from being asked again and again.
    if(job.deep&&job.accepted&&!job.stopped)m.deep={state:'cooling',question:job.request.question,until:s.time+Math.min(60,deep.settings().cooldown),ended:s.time}
    else if(job.deep&&m?.deep?.state==='thinking')delete m.deep
    if(!job.stopped)failed(job.name,job.request,error+(job.deep&&job.accepted?' The energy was given back.':''))
  }
  function accept(job){
    const {name,request,resume}=job
    if(job.deep){
      const paid=resume?{ok:true,cost:resume.paid||0}:spend(s,name,'deep')
      if(!paid?.ok)throw Error(paid?.reason||'Deep thinking costs '+paid?.cost+' energy; '+Math.ceil(paid?.missing??0)+' missing. No energy was spent.')
      job.paid=paid.cost
      job.accepted=true
      job.mind.deep={state:'thinking',question:request.question,picture:request.picture,started:s.time,limit:job.seconds,paid:job.paid,notes:job.notes}
      changed()
      return
    }
    const paid=spend(s,name,'thought',{picture:request.picture!=='none'})
    if(!paid?.ok){
      if(paid?.reason)throw Error(paid.reason)
      const cost=paid?.cost??(request.picture==='none'?8:10),missing=paid?.missing??cost,seconds=Number(paid?.seconds)||0
      throw Error('Longer thought costs '+cost+' focus points; '+missing+' missing, available in '+seconds.toFixed(1)+' seconds.')
    }
    job.paid=paid.cost
  }
  async function run(name){
    if(active.has(name))return
    if(!ready())return defer?.(name,()=>run(name))
    const queue=queues.get(name),job=queue?.shift()
    if(!job){queues.delete(name);return}
    active.set(name,job);changed()
    const deadline=job.deadline
    let lane
    try{
      if(now()>=deadline)throw Error('Longer thought reached its '+job.seconds+' second limit while queued.')
      // The first note records the picture. Never replay an expired eye frame.
      const req=job.notes?.length?{...job.request,picture:'none'}:job.request
      if(req.picture!=='none'&&!canSee(name,model()))throw Error('The loaded model cannot see pictures. No focus was spent.')
      lane=reserve?.(name)
      if(lane){
        // Later residents may already be marked busy while waiting for us.
        await bounded(lane.ready,job,deadline)
        if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
        if(now()>=deadline)throw Error('Longer thought reached its '+job.seconds+' second limit while queued.')
      }else while(ready()&&(busy()||[]).some(at=>now()-at>=10000)){
        if(now()>=deadline)throw Error('Longer thought reached its '+job.seconds+' second limit while other answers were open.')
        await wait(Math.min(250,deadline-now()),job)
      }
      if(!ready())return void queue.unshift(job)
      if(job.deep&&deep.context&&!job.context){
        job.context=await bounded(deep.context(name),job,deadline)
        if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      }
      const image=req.picture==='none'?null:await bounded(capture(name,req.picture),job,deadline)
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      if(!ready())return void queue.unshift(job)
      if(req.picture!=='none'&&!image)throw Error('The requested picture is unavailable. No focus was spent.')
      if(!job.accepted)accept(job)
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      if(now()>=deadline)throw Error('Longer thought reached its '+job.seconds+' second limit.')
      job.requestAbort=new AbortController()
      const raw=await bounded(send(name,req,image,Math.max(0,deadline-now()),sent=>{
        if(active.get(name)===job&&!job.stopped){job.generating=sent;changed()}
      },job.requestAbort.signal,job.deep?{...job.context,notes:job.notes}:undefined),job,deadline+3000)
      job.requestAbort=null
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      if(job.deep&&typeof raw?.partial==='string'){
        const note=sentence(raw.partial,noteLimit)
        if(!note||job.notes.length>=maxNotes)throw Error('The model returned an invalid deep thinking step.')
        job.mind.deep.notes=job.notes=[...job.notes,note]
        job.generating=false
        // Keep this session and its deadline. The finally block gives back the
        // model place before run() queues the next step at background priority.
        queue.unshift(job)
        return
      }
      const answer=sentence(typeof raw==='string'?raw:raw?.answer,job.deep?deepLimit:limit)
      if(!answer)throw Error('The model returned no complete longer thought.')
      job.paid=0
      if(job.deep)s.minds[name].deep={state:'cooling',question:job.request.question,until:s.time+deep.settings().cooldown,ended:s.time}
      done(name,{...job.request,answer,at:now()})
    }catch(error){reject(job,error?.message||String(error))}
    finally{
      job.requestAbort?.abort()
      lane?.release()
      clearTimer(job)
      if(active.get(name)===job)active.delete(name)
      changed()
      if(queues.get(name)?.length)void run(name)
    }
  }
  function submit(name,value){
    let req
    try{req=request(value)}catch(error){failed(name,{question:'',picture:'none'},error.message);return false}
    const queue=queues.get(name)||[]
    if(queue.length+(active.has(name)?1:0)>=queueLimit){failed(name,req,'Six longer thoughts are already queued.');return false}
    let seconds=model()?.provider==='local'?300:150,resume=null
    if(req.mode==='deep'){
      // Everything that can refuse is checked before a single point is spent.
      const set=deep?.settings(),m=s.minds?.[name]
      let old=m?.deep
      const no=why=>{failed(name,req,why+' No energy was spent.');return false}
      if(!set?.on)return no('Deep thinking is turned off in host settings.')
      if(queue.some(j=>j.deep)||active.get(name)?.deep)return no('A deep thinking session is already running.')
      // A session the game was closed on counts as interrupted.
      if(old?.state==='thinking')m.deep=interrupted(old)
      old=m?.deep
      if(old?.state==='cooling'&&old.until>s.time)return no('Deep thinking is cooling down for '+Math.ceil(old.until-s.time)+' more seconds.')
      // The question is shown shortened in places, so its beginning is enough to go on with the same session.
      const same=old?.question===req.question||req.question.length>=20&&old?.question?.startsWith(req.question.replace(/…$|\.\.\.$/,'').trim())
      if(old?.state==='interrupted'&&s.time-old.at<=resumeWithin&&same){
        resume=old
        req={...req,question:old.question}
        if(old.notes?.length&&old.picture)req.picture=old.picture
      }else{
        const have=Number(m?.mood?.energy)
        if(!s.settings?.freeEnergy&&Number.isFinite(have)&&have+1e-9<set.cost)return no('Deep thinking costs '+set.cost+' energy and you have '+Math.floor(have)+'. Rest or eat first.')
      }
      seconds=set.seconds
    }
    queue.push({id:++serial,name,mind:s.minds?.[name],request:req,seconds,deadline:now()+seconds*1000,paid:0,stopped:false,timer:null,
      ...(req.mode==='deep'?{deep:true,resume,notes:resume?.notes||[]}:{})})
    queues.set(name,queue)
    void run(name)
    changed()
    return true
  }
  function cancel(name,reason='The world changed before your longer thought finished.'){
    const queued=queues.get(name)||[]
    queues.delete(name)
    for(const job of queued){job.stopped=true;reject(job,reason)}
    const job=active.get(name)
    if(job){job.stopped=true;job.reason=reason;if(job.paid&&!(job.deep&&job.accepted)){refund(s,name,job.paid);job.paid=0}job.cancel?.(reason);job.requestAbort?.abort();clearTimer(job)}
    changed()
  }
  const state=name=>{
    const job=active.get(name)
    if(job&&!job.stopped)return job.generating?'thinking':'waiting'
    return queues.get(name)?.length?'waiting':'idle'
  }
  // For the resident's own view: where a deep session stands.
  function progress(name){
    const d=s.minds?.[name]?.deep
    if(!d)return null
    if(d.state==='thinking'&&!active.get(name)?.deep&&!(queues.get(name)||[]).some(j=>j.deep)){
      // Saved as running, but nothing runs: the game was closed in the middle of it.
      s.minds[name].deep=interrupted(d)
      return {state:'interrupted',question:d.question}
    }
    if(d.state==='thinking')return {state:'thinking',elapsed:Math.max(0,Math.round(s.time-d.started)),limit:d.limit}
    if(d.state==='interrupted')return s.time-d.at<=resumeWithin?{state:'interrupted',question:d.question}:null
    if(d.state==='cooling')return d.until>s.time?{state:'cooling',left:Math.ceil(d.until-s.time)}:null
    return null
  }
  return {progress,submit,cancel,cancelAll:reason=>{for(const name of new Set([...active.keys(),...queues.keys()]))cancel(name,reason)},active:name=>active.has(name),queued:name=>queues.get(name)?.length||0,state}
}
