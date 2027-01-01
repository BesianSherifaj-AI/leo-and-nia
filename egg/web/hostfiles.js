// The owner's own files in a resident's turn. Only the worker knows the grant, never the save: the server tells it a
// name and a time, and checks every step again itself. What a file says lives in one private turn and nowhere else.
const ops=['hostfiles','hostread']
export const isHostStep=step=>ops.includes(step?.op)
export const only='This task has used the files of your host. Until it ends you can only list, read, answer him with say, or leave.'
const answered='Answered your host in private.'

// A turn that holds file text keeps nothing of it: no plan, note, title, lesson, drawing or public step. The words
// meant for the host stay in say, and only this turn's private line carries them.
export function narrow(kind,r){
  const kept={},words=[r.say||r.reply]
  for(const key of ['do','then','seconds','mode','unmeasured','closeFromRecord','keepSteps'])if(r[key]!==undefined)kept[key]=r[key]
  if(r.problem)kept.problem='The answer could not be used.'
  if(kept.mode&&!['pass','decline','pause','later'].includes(kept.mode))kept.mode='later'
  const steps=Array.isArray(r.steps)?r.steps:[]
  if(kind==='act'){
    for(const step of steps)if(step.do==='say')words.push(step.text)
    kept.steps=steps.filter(step=>step.do==='start'&&step.activity==='computer').slice(0,1).map(()=>({do:'start',activity:'computer'}))
    if(kept.then==='cannot')kept.think=answered
  }else if(kept.do==='leave'){}
  else if(steps.length===1&&isHostStep(steps[0])){kept.do='pc';kept.steps=[steps[0]]}
  else if(steps.length||!['pc','linux'].includes(kept.do)){kept.do='pc';kept.steps=[{op:'error',why:only}]}
  else kept.steps=[]
  const say=words.filter(v=>typeof v==='string'&&v.trim()).join(' ')
  if(say)kept.say=say
  return kept
}

export function createHostFiles({now,api}){
  let grant=null
  const pages=new Map()
  const live=n=>grant&&now()<grant.until&&grant.resident===n.toLowerCase()?grant:null
  return {
    // The server's word about the one open folder. Anything else than a full grant closes it here too.
    set(v){
      grant=v&&typeof v.resident==='string'&&typeof v.label==='string'&&v.seconds>0?{resident:v.resident,label:v.label,until:now()+v.seconds}:null
      if(!grant)pages.clear()
    },
    facts:(n,filed)=>{const g=live(n);return g?{path:'/host/'+g.label,minutes:Math.max(1,Math.ceil((g.until-now())/60)),...(filed?{private:true}:{})}:undefined},
    page:(n,top)=>pages.get(n)?.top===top?pages.get(n).text:undefined,
    async run(n,pc,guest,top,step,valid){
      if(!isHostStep(step)){pages.set(n,{top,text:step?.why===only?only:'That step could not be used.'});return {ok:false,told:'Nothing was opened.'}}
      let r
      try{r=await api('resident-pc',{...step,pc,guest})}catch{r={ok:false,why:'The files of your host are unavailable.'}}
      if(!valid())return
      pages.set(n,{top,text:String((r?.ok?r.text:r?.why)||'No answer.').slice(0,6000)})
      // The name of the file is left out as well. It can say as much as the file.
      return {ok:!!r?.ok,told:r?.ok?(step.op==='hostread'?'Read a file of your host.':'Listed a folder of your host.'):'A file step was refused.'}
    },
    forget:n=>pages.delete(n),
    // Stop closes the folder as well. The server may not hear this at once, so it is closed here first.
    end(n){
      pages.delete(n)
      if(!live(n))return
      const pc=grant.resident
      grant=null
      Promise.resolve().then(()=>api('resident-pc',{op:'hostend',pc})).catch(()=>{})
    }
  }
}
