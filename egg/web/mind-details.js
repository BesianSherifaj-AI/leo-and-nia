// Owner-only summary of observations and steps already recorded by the world.
export function rememberPerception(m,kind,text,at){
  if(!m||!['saw','heard','noticed'].includes(kind)||typeof text!=='string'||!text.trim()||!Number.isFinite(at)||at<=0)return
  if(!m.perception||!Number.isFinite(m.perception.at)||at>=m.perception.at)m.perception={kind,text:text.trim().slice(0,500),at}
}
export function mindDetails(m){
  const a=m.doing,step=q=>typeof q?.text==='string'?q.text:typeof q?.do==='string'?[q.do,typeof q.to==='string'?q.to:''].filter(Boolean).join(' '):''
  const order=(m.orders||[]).find(q=>q.must&&q.state==='waiting')||(m.orders||[]).find(q=>q.state==='waiting')
  const oldSee=typeof a?.see==='string'&&a.see.trim()?{kind:'noticed',text:a.see,at:null}:null
  return {perception:m.perception||oldSee,action:{now:step(a?.job)||(a?.kind||''),next:order?.text||step(a?.jobs?.[0])||''}}
}
