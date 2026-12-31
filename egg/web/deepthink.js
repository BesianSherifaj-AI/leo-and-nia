const pictures=new Set(['none','eyes','board','easel','phone','screen'])
const limit=1100,queueLimit=6

export function request(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('A longer thought needs a question and a picture.')
  const question=typeof value.question==='string'?value.question.replace(/\s+/g,' ').trim():''
  if(typeof value.picture!=='string')throw Error('A longer thought needs a question and a picture.')
  const picture=value.picture.trim()
  if(!question||question.length>240||/[\u0000-\u001f]/.test(question))throw Error('The longer-thought question must be 1 to 240 plain characters.')
  if(!pictures.has(picture)&&!(/^(?:photo|drawing|model):[^:\u0000-\u001f]{1,80}$/.test(picture)))throw Error('Choose none, eyes, board, easel, phone, screen, or a named photo, drawing or model.')
  return {question,picture}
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

export function createDeepThoughts({s,model,ready=()=>!s.paused,defer,canSee,capture,send,reserve,busy,spend,refund,done,failed,changed,now=()=>Date.now()}){
  const active=new Map(),queues=new Map()
  let serial=0
  const cancelled=job=>job.stopped||active.get(job.name)!==job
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
    if(job.paid){refund(s,job.name,job.paid);job.paid=0}
    if(!job.stopped)failed(job.name,job.request,error)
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
      if(job.request.picture!=='none'&&!canSee(name,model()))throw Error('The loaded model cannot see pictures. No focus was spent.')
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
      const image=job.request.picture==='none'?null:await bounded(capture(name,job.request.picture),job,deadline)
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      if(!ready())return void queue.unshift(job)
      if(job.request.picture!=='none'&&!image)throw Error('The requested picture is unavailable. No focus was spent.')
      const paid=spend(s,name,'thought',{picture:job.request.picture!=='none'})
      if(!paid?.ok){
        if(paid?.reason)throw Error(paid.reason)
        const cost=paid?.cost??(job.request.picture==='none'?8:10),missing=paid?.missing??cost,seconds=Number(paid?.seconds)||0
        throw Error('Longer thought costs '+cost+' focus points; '+missing+' missing, available in '+seconds.toFixed(1)+' seconds.')
      }
      job.paid=paid.cost
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      if(now()>=deadline)throw Error('Longer thought reached its '+job.seconds+' second limit.')
      job.requestAbort=new AbortController()
      const raw=await bounded(send(name,job.request,image,Math.max(0,deadline-now()),sent=>{
        if(active.get(name)===job&&!job.stopped){job.generating=sent;changed()}
      },job.requestAbort.signal),job,deadline+3000)
      job.requestAbort=null
      if(cancelled(job))throw Error(job.reason||'Longer thought cancelled.')
      const answer=sentence(raw)
      if(!answer)throw Error('The model returned no complete longer thought.')
      job.paid=0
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
    const seconds=model()?.provider==='local'?300:150
    queue.push({id:++serial,name,request:req,seconds,deadline:now()+seconds*1000,paid:0,stopped:false,timer:null})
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
    if(job){job.stopped=true;job.reason=reason;if(job.paid){refund(s,name,job.paid);job.paid=0}job.cancel?.(reason);job.requestAbort?.abort();clearTimer(job)}
    changed()
  }
  const state=name=>{
    const job=active.get(name)
    if(job&&!job.stopped)return job.generating?'thinking':'waiting'
    return queues.get(name)?.length?'waiting':'idle'
  }
  return {submit,cancel,cancelAll:reason=>{for(const name of new Set([...active.keys(),...queues.keys()]))cancel(name,reason)},active:name=>active.has(name),queued:name=>queues.get(name)?.length||0,state}
}
