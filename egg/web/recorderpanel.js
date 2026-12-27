import {dateMessage,msg} from './lang.js'
import {h,text,button,row,note} from './ui.js'

const stamp=value=>{
  const date=new Date(value)
  return Number.isNaN(date.valueOf())?msg('unknown'):dateMessage(date,{hour:'2-digit',minute:'2-digit',second:'2-digit'})
}
const label=row=>[row.event,row.op,row.kind,row.phase].filter(Boolean).join(' · ')

export function recorderPanel(c,room){
  const diagnosis=h('div.recorder-diagnosis'),timeline=h('div.recorder-timeline'),detail=h('pre.note.recorder-detail'),status=h('p.note')
  let loading=false,loaded=false,rows=[]
  const showDiagnosis=async()=>{
    try{
      const result=await room.api('blackbox-diagnose',{hours:1}),items=result.issues||[]
      diagnosis.replaceChildren(...items.length?items.map(item=>h('p',null,h('b',null,item.rule),h('small',null,item.time+' · '+item.detail))):[note(msg('No rule based diagnosis found in the last hour.'))])
    }catch(e){diagnosis.replaceChildren(note(msg('Diagnosis unavailable: {error}',{error:e.message})))}
  }
  const inspect=row=>text(detail,JSON.stringify(row,null,2))
  const draw=()=>{
    const events=rows.filter(item=>item.event!=='pose'&&item.event!=='meter'),groups=new Map()
    for(const item of events){const key=item.name||item.page||item.operation||'Engine';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item)}
    const times=events.map(item=>new Date(item.at).valueOf()).filter(Number.isFinite),first=times.length?Math.min(...times):0,span=Math.max(1,(times.length?Math.max(...times):first)-first)
    timeline.replaceChildren(...groups.size?[...groups].map(([name,items])=>{
      const marks=items.slice(-500).map(item=>{
        const x=new Date(item.at).valueOf(),left=Number.isFinite(x)?Math.max(1,Math.min(99,100*(x-first)/span)):0
        const description=msg('{time} · {event}',{time:stamp(item.at),event:label(item)})
        return button('',()=>inspect(item),'recorder-mark',{title:description,'aria-label':description,style:{left:left+'%'}})
      })
      return h('div.recorder-row',null,h('b',null,name),h('div.recorder-track',null,...marks))
    }):[note(msg('No recorder rows found in the last hour.'))])
  }
  const refresh=async()=>{
    if(loading)return
    loading=true;text(status,msg('Reading the last hour…'))
    try{
      await showDiagnosis()
      const result=await room.api('blackbox-timeline',{hours:1});rows=result.rows||[];draw()
      text(status,msg('{count} recent rows · timeline excludes compact pose and meter samples',{count:rows.length}))
      loaded=true
    }catch(e){text(status,msg('Recorder unavailable: {error}',{error:e.message}))}finally{loading=false}
  }
  const report=async()=>{
    try{const result=await room.api('blackbox-report',{hours:24});text(status,msg('Report saved to {path}',{path:result.path}))}
    catch(e){text(status,msg('Could not save report: {error}',{error:e.message}))}
  }
  c.bind(()=>{if(!loaded)void refresh()})
  return [h('h2',null,msg('Recorder')),note(msg('Rule based diagnosis appears above the event lanes. Click a mark to inspect its sanitized row.')),
    diagnosis,row(button(msg('Refresh'),refresh),button(msg('Save report'),report,'main')),status,timeline,detail]
}
