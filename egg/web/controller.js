import {jointLimits,send,say,context,enqueue,halt,reset} from './engine.js'
import {goalOf,verify,conflict,grounded,visualQuestion,practiceContext} from './goals.js'
import {plan} from './drawing.js'
export {plan}

function observe(s,n,c,capture){
  const m=s.minds[n]
  const shot=m.vision?capture(n,m.assist):null
  if(shot)c.eyeFrame={geometry:'B · Relief Revised',width:512,height:360,at:c.seconds}
  if(shot?.visibleNow&&m.assist){
    c.sightSource='eye image with depth-tested object labels'
    c.visibleNow=shot.visibleNow
    // Keep the model's last frame separate from approximate navigation and motor targeting.
    const past=m.observations??={}
    for(const [id,v] of Object.entries(past))if(c.seconds-v.at>180)delete past[id]
    for(const [id,v] of Object.entries(c.visibleNow)){
      if(Number.isFinite(v.x)){
        const {x,y,z,at}=v
        past[id]={x,y,z,at};m.map[id]={x,y,z,at}
      }
    }
    c.lastSeen=Object.fromEntries(Object.entries(past).filter(([id])=>!c.visibleNow[id]))
  }else{
    c.sightSource=shot?'eye image alone':m.assist?'approximate geometry only, no eye image':'vision and location assist off'
    if(m.assist){
      if(!s.practiceRoom)c.navigationEstimates={nearby:c.visibleNow,earlier:c.lastSeen}
      delete c.visibleNow
      delete c.lastSeen
    }
  }
  return shot?.eye??shot
}
export function controller(s,api,capture,update,speech){
  let model={ready:false,options:[]},paused=false,epoch=0
  const residents=Object.keys(s.minds)
  const pending={}, next={}, busy={},last={},frames={}
  function later(n,channel,delay=0){pending[n]=channel;next[n]=s.time+delay}
  const grace={}
  function idle(n){if(pending[n]||busy[n]||s.minds[n].requests[s.minds[n].current]?.status==='executing')grace[n]=s.time+12
    delete pending[n];next[n]=s.time+14+(n==='Nia'?3:0)}
  function publish(n,channel,text){
    if(!text)return
    const p=s.people[n],row=say(s,n,channel,text)
    if(frames[n]?.trace)frames[n].trace.delivered=row.text
    // The room caption handles speaking time. A private reply only moves the mouth.
    if(channel==='Room')speech(n,row.text)
    else{p.speaking=true;setTimeout(()=>{p.speaking=false},Math.min(4500,600+text.length*40))}
  }
  function freshSight(n,channel,trace){
    const now=context(s,n,channel)
    try{observe(s,n,now,capture)}
    catch{
      delete now.visibleNow
      now.sightSource='eye capture unavailable'
    }
    if(trace)trace.deliverySight={at:now.seconds,source:now.sightSource,visibleNow:now.visibleNow}
    return now
  }
  function settle(n,r){
    const m=s.minds[n],out=r.measured
    const v=verify(s,n,r,r.goal?.kind==='locate'?freshSight(n,m.current,frames[n]?.trace):null)
    r.verification=v
    if(frames[n]?.trace?.requestId===r.id)frames[n].trace.verification={...v}
    const failed=!out?.ok
    const follow=r.follow&&(!r.goal||r.goal.kind==='movement'&&!Number.isFinite(r.goal.amount))
    const retry=failed?!r.reconsidered&&!(r.goal&&v.matched):follow||r.goal&&!v.matched
    if(retry&&r.turns<(r.goal?.kind==='clean-draw'?12:6)){
      if(failed)r.reconsidered=true
      r.status='active'
      later(n,m.current,.4)
    }else{
      r.status=v.matched?(r.goal?'completed':'action ended'):'blocked'
      if(!s.practiceRoom&&!r.goal&&visualQuestion(r.text,'')){
        const now=freshSight(n,m.current,frames[n]?.trace)
        publish(n,m.current,grounded(r.text,'',now))
        r.status='answered'
      }else if(r.goal||r.report||failed){
        const reason=failed&&out?.result&&v.detail!==out.result?' '+out.result:''
        publish(n,m.current,v.detail+reason)
      }
      idle(n)
    }
    if(m.last)m.last.status=r.status
    update()
  }
  for(const n of residents){
    idle(n)
    const m=s.minds[n],req=m.requests[m.current]
    if(req&&['thinking','waiting','active'].includes(req.status)){
      req.status='waiting';later(n,m.current,1)
    }
  }
  function stop(n){
    if(!s.minds[n])return
    const m=s.minds[n],req=m.requests[m.current]
    if(req&&['thinking','waiting','active','executing'].includes(req.status))req.status='stopped'
    if(m.last)m.last.status='stopped'
    m.rev++;halt(s,n);idle(n);delete last[n];update()
  }
  function chat(channel,text){
    if(s.practiceRoom&&channel!=='Room')throw Error('Use the practice conversation.')
    const msg=send(s,channel,text)
    for(const n of residents)if(channel==='Room'||channel===n){
      const m=s.minds[n]
      const goal=goalOf(text,n,channel,s.people[n])
      if(goal&&(!s.practiceRoom||['movement','joint','raise'].includes(goal.kind)))m.requests[channel].goal=goal
      m.last=null;m.error=''
      later(n,channel);delete last[n]
    }
    update()
    return msg
  }
  async function act(n,channel){
    const m=s.minds[n],p=s.people[n],ver=m.rev,stamp=epoch,req=m.requests[channel]
    const current=!!req&&['waiting','active'].includes(req.status)
    const valid=()=>epoch===stamp&&s.minds[n]===m&&ver===m.rev
    busy[n]=true
    delete pending[n]
    if(current)req.status='thinking'
    let trace
    try{
      let c=context(s,n,channel)
      const eye=observe(s,n,c,capture)
      if(s.practiceRoom)c={...practiceContext(c),sightSource:eye?'eye camera':'camera off'}
      c.jointLimits=jointLimits
      if(current&&c.request){
        c.request.goal=req.goal?{...req.goal}:undefined
        c.request.outcomes=(req.outcomes||[]).slice(-6)
        if(req.verification)c.feedback={...req.verification}
      }
      trace={resident:n,channel,session:s.session,at:c.seconds,requestId:current?req.id:null,model:model.model,context:c}
      frames[n]={eye,trace}
      update()
      const result=await api('turn',{context:c,eye})
      if(!valid())return
      const actions=Array.isArray(result.actions)?result.actions:[]
      if(result._adapter){
        trace.adapter=result._adapter
        delete result._adapter
      }
      trace.output=result
      const key=JSON.stringify(actions)
      const repeated=actions.length&&last[n]?.key===key?(last[n].count+1):1
      last[n]={key,count:repeated}
      if(current)req.turns++
      const bounded=repeated>2||(current&&req.turns>(req.goal?.kind==='clean-draw'?12:6))
      const answer=typeof result.reply==='string'?result.reply.trim().slice(0,650):''
      const issue=result.issue||conflict(current?req.goal:null,actions,p)
      const episode={at:c.seconds,intent:String(result.intent||'').slice(0,150),status:bounded?'loop stopped':issue?'blocked':actions.length?'attempted':answer?'answered':'quiet'}
      const bucket=m.episodes[channel===n?'direct':'Room']
      bucket.push(episode);if(bucket.length>32)bucket.shift()
      m.last={...episode,channel,requestId:current?req.id:null}
      m.error=''
      if(bounded){
        if(current){
          req.status='limit reached'
          if(req.goal)publish(n,channel,'I stopped after repeated attempts. I can’t verify the full result.')
        }
        idle(n)
      }else if(issue){
        trace.rejected=issue
        if(current){
          req.measured={ok:false,at:s.time,op:'validation',result:issue}
          ;(req.outcomes??=[]).push(req.measured)
          if(req.outcomes.length>96)req.outcomes.shift()
          req.status='executing'
        }else idle(n)
      }else if(actions.length){
        enqueue(s,n,plan(actions))
        // Hold all motor replies until the engine has finished the entire batch.
        if(current){
          delete req.measured
          req.status='executing'
          req.follow=!!result.checkAgain&&actions.at(-1).op!=='give'
          req.report=!!answer
        }
        idle(n)
      }else if(current&&req.goal){
        const v=verify(s,n,req,req.goal.kind==='locate'?freshSight(n,channel,trace):null)
        req.verification=trace.verification=v
        if(!v.matched&&!req.reconsidered&&req.turns<3){
          req.reconsidered=true;req.status='active';later(n,channel,.4)
        }else{
          req.status=v.matched?'completed':'blocked'
          publish(n,channel,v.detail)
          idle(n)
        }
        m.last.status=req.status
      }else{
        const question=current?req.text:''
        let now=c
        if(!s.practiceRoom&&visualQuestion(question,answer)&&s.time-c.seconds>.25){
          // A model turn may take seconds. A moved or hidden object invalidates its earlier label.
          now=freshSight(n,channel,trace)
        }
        if(now===c&&!s.practiceRoom)now={...c,self:context(s,n,channel).self}
        const report=grounded(question,answer,now)
        publish(n,channel,report)
        if(current)req.status=report?'answered':'no response'
        idle(n)
      }
    }catch(e){
      if(valid()){
        m.error=e.message
        if(trace)trace.error=e.message
        if(current)req.status='error'
        idle(n)
      }
    }finally{delete busy[n];update()}
  }
  function step(){
    if(paused)return
    for(const n of residents){
      const p=s.people[n],m=s.minds[n],req=m.requests[m.current]
      if(p.action||p.queue.length||busy[n])continue
      if(req?.status==='executing')settle(n,req)
      else if(m.last?.status==='attempted'){m.last.status='action ended';update()}
      const offer=Object.entries(s.people).find(([,peer])=>peer.offer===n)
      const id=offer?offer[0]+offer[1].held+(p.held?' occupied':' free'):null
      if(!id)m.offerSeen=null
      if(!model.ready)continue
      if(pending[n]){
        if(s.time>=next[n])act(n,pending[n])
      }else if(!p.offer&&m.initiative&&id&&m.offerSeen!==id){
        // Free time belongs to life.js. Only an outstretched hand needs eyes here.
        m.offerSeen=id
        act(n,'Room')
      }
    }
  }
  function pause(value){
    paused=value
    if(value){
      epoch++
      for(const n of residents)if(busy[n]){
        const m=s.minds[n],r=m.requests[m.current]
        if(r?.status==='thinking'){r.status='waiting';later(n,m.current)}
      }
    }
    update()
  }
  function change(kind){
    epoch++
    reset(s,kind)
    for(const n of residents){
      if(kind!=='Skills'){delete s.minds[n].observations;delete frames[n];delete last[n];idle(n)}
      else if(busy[n]){
        const m=s.minds[n],r=m.requests[m.current]
        if(r?.status==='thinking'){r.status='waiting';later(n,m.current)}
      }
    }
    update()
  }
  // The server owns the model. A change mid-turn repeats that turn with the new one.
  function setModel(value){
    if(value.model!==model.model||value.device!==model.device||value.ready!==model.ready){
      epoch++
      for(const n of residents){
        const m=s.minds[n],r=m.requests[m.current]
        if(r?.status==='thinking'){r.status='waiting';later(n,m.current)}
      }
    }
    model=value;update()
  }
  // True while the host's request owns the body.
  function engaged(n){
    const m=s.minds[n],r=m.requests[m.current]
    return !!busy[n]||!!pending[n]&&model.ready||r?.status==='executing'||!!s.people[n].offer||s.time<(grace[n]||0)
  }
  function status(n){
    const m=s.minds[n],p=s.people[n]
    if(!m||!p)return 'Unavailable'
    return paused?'Paused':busy[n]?'Thinking':p.action?.scan?'Searching':p.action?p.action.op:pending[n]?(model.ready?'Listening':'Queued'):p.offer?'Offering':m.error?'Error':!model.ready?'Offline':m.initiative?'Observing':'Available'
  }
  return {s,frames,step,chat,stop,change,pause,status,engaged,setModel,busy:n=>!!busy[n],release(n){grace[n]=0},get model(){return model},get paused(){return paused}}
}
