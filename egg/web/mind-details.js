// Owner-only summary of observations and steps already recorded by the world.
export function rememberPerception(m,kind,text,at){
  if(!m||!['saw','heard','noticed'].includes(kind)||typeof text!=='string'||!text.trim()||!Number.isFinite(at)||at<=0)return
  if(!m.perception||!Number.isFinite(m.perception.at)||at>=m.perception.at)m.perception={kind,text:text.trim().slice(0,500),at}
}
export function recordHearing(m,sound,limit){
  const heard=m.heard??=[]
  heard.push(sound)
  if(limit&&heard.length>limit)m.heard=heard.slice(-limit)
  rememberPerception(m,'heard',sound.what,Date.now())
}
export function mindDetails(m,nextOrder,activity=''){
  const a=m.doing,step=q=>typeof q?.text==='string'?q.text:typeof q?.do==='string'?[q.do,typeof q.to==='string'?q.to:''].filter(Boolean).join(' '):''
  const oldSee=typeof a?.see==='string'&&a.see.trim()?{kind:'noticed',text:a.see,at:null}:null
  return {perception:m.perception||oldSee,action:{now:step(a?.job)||(a?.kind==='task'&&a.pending?'':activity),next:typeof nextOrder==='string'&&nextOrder||step(a?.jobs?.[0])}}
}
