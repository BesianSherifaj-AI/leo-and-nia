const root=a=>{while(a?.under)a=a.under;return a}
const progress=new WeakSet()

export function markWorkProgress(s,n){
  const m=s.minds[n],a=m?.doing
  if(a?.sent!==undefined&&!m.aside)progress.add(root(a))
}

export function advanceWorkSession(a,elapsed){
  if(!a?.mine||!(elapsed>0))return
  const task=root(a)
  task.sessionSeconds=(task.sessionSeconds||0)+elapsed
  if(progress.delete(task))task.sessionProgress=task.sessionSeconds
}

export function sessionLimit(m){
  const a=m.doing,task=root(a)
  if(!a?.mine||a.endless||task.endless||['rest','nap'].includes(a.kind)||!(task.sessionSeconds>=1500))return false
  const row=task.row&&m.tasks.find(r=>r.id===task.row)
  const requested=task.host||row?.must||row?.sourceKind==='owner'||row?.sourceKind==='stream'||task.request&&task.ask||task.viewer
  return !requested||task.sessionSeconds-(task.sessionProgress??-Infinity)>=300
}

export function renewWorkSession(a){
  const task=root(a)
  delete task.sessionSeconds
  delete task.sessionProgress
  progress.delete(task)
}
