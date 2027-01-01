// A quiet check of a resident's own last steps. It counts what the engine already measured and says
// one sentence when something keeps going wrong. It never moves the body and never chooses a step.
// It is a watcher over a work log, nothing more: no claim about an inner life is made here.
const SAME_CAUSE=300      // one advice for one cause in five minutes
const WINDOW=540          // what counts as recent
const STALL=240           // seconds of work without a confirmed step
const CROWDED=30000       // characters of one turn's context
const REFLECT_EVERY=600   // at most one model reflection in ten minutes
// Work whose own name is a help topic everywhere. For all other work the list of steps is the help there is.
const TOPICS=new Set(['computer','invent','garden','write','cook'])
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const top=a=>{while(a?.under)a=a.under;return a}
const keyOf=r=>[r.op,r.machine||'',r.cmd?.op||r.target||''].join('|')
// Numbers change from one refusal to the next (“9 free of 240”, “10 free of 240”); the refusal is the same.
const plain=v=>text(v,80).toLowerCase().replace(/\d+/g,'#')
const sameWords=(a,b)=>plain(a)===plain(b)

// The same step refused the same way, with no success of that step in between.
function sameRefusal(m,now){
  const rows=(m.practice||[]).filter(r=>r&&Number.isFinite(r.at)&&now-r.at<=WINDOW)
  const last=rows.at(-1)
  if(!last||last.ok!==false)return null
  let times=0
  for(let i=rows.length-1;i>=0;i--){
    const r=rows[i]
    if(keyOf(r)!==keyOf(last))continue
    if(r.ok||!sameWords(r.result,last.result))break
    times++
  }
  if(times<2)return null
  const step=last.op==='operate'?last.cmd?.op+' at the '+last.machine:last.op==='collect'?'take at the printer':last.op+(last.target?' '+text(last.target,30):'')
  return {cause:'same refusal',key:'refusal|'+keyOf(last)+'|'+plain(last.result).slice(0,60),times,
    evidence:{step,times,result:text(last.result,240),machine:last.machine||(last.op==='collect'?'printer':''),at:last.at},
    advice:'The step '+step+' was refused '+times+' times with the same answer: “'+text(last.result,160)+'” Doing it again will not change that. Do what the refusal asks first, or choose another way.',
    suggest:'change'}
}
function stalled(s,m){
  const a=m.doing,task=top(a)
  if(!a?.mine||!(task.sessionSeconds>0))return null
  const idle=task.sessionSeconds-(task.sessionProgress??0)
  if(idle<STALL||(a.turn||0)<3)return null
  return {cause:'no progress',key:'stall|'+(task.row||a.kind),times:1,evidence:{kind:a.kind,idle:Math.round(idle),turns:a.turn||0},
    advice:'About '+Math.round(idle/60)+' minutes at this without one confirmed step. Look up how it is done (wait "help '+(TOPICS.has(a.kind)?a.kind:'operations')+'"), try a different approach, or put it aside for now.',suggest:'skill'}
}
// An order waits while free work of one's own goes on.
function clash(s,m,now){
  const a=m.doing,task=top(a),row=task?.row&&m.tasks.find(r=>r.id===task.row)
  if(!a||row?.must||task.host)return null
  const waiting=m.tasks.find(r=>r.must&&(r.status==='waiting'||r.status==='paused')&&!r.manual&&now-(r.left??r.at??now)>120)
  if(!waiting)return null
  return {cause:'conflicting goals',key:'clash|'+waiting.id,times:1,evidence:{doing:a.kind,order:text(waiting.text,160),waiting:Math.round(now-(waiting.left??waiting.at))},
    advice:'An order has been waiting for '+Math.round((now-(waiting.left??waiting.at))/60)+' minutes while you do something of your own: “'+text(waiting.text,120)+'”. Decide which comes first.',suggest:'pause'}
}
function crowded(m){
  const loads=m.observer?.loads||[]
  if(loads.length<3||!loads.slice(-3).every(n=>n>CROWDED))return null
  return {cause:'context overload',key:'crowded|'+(top(m.doing)?.row||''),times:3,evidence:{characters:loads.slice(-3)},
    advice:'Your last three turns carried more than you can hold at once. Put this work aside and come back to it: you will get a short summary instead of the whole history.',suggest:'restart'}
}

// The size of each turn's context, for the overload check.
export function noteLoad(m,characters){
  const o=m.observer??={}
  o.loads=[...(o.loads||[]),Math.round(characters)].slice(-3)
}

// One look. Returns a new advice, or nothing. What it found before is kept on the mind and in the store.
export function observe(s,n){
  const m=s.minds[n],now=s.time,o=m.observer??={}
  o.told??={}
  for(const key of Object.keys(o.told))if(now-o.told[key].at>WINDOW*2)delete o.told[key]
  // A step that was refused and then worked: the advice was taken, or the world changed. Either way it is over.
  if(o.advice&&o.advice.cause==='same refusal'){
    const last=(m.practice||[]).at(-1)
    if(last?.ok&&last.at>=o.advice.at&&keyOf(last)===o.advice.step){
      const done={...o.advice,outcome:'recovered'};delete o.advice
      return {closed:done}
    }
  }
  const found=sameRefusal(m,now)||clash(s,m,now)||stalled(s,m)||crowded(m)
  if(!found)return null
  const before=o.told[found.key]
  if(before&&now-before.at<SAME_CAUSE){
    // The same thing again after it was said: count it, say nothing new.
    if(found.times>before.times){before.times=found.times;before.ignored=(before.ignored||0)+1;return {ignored:{...found,ignored:before.ignored}}}
    return null
  }
  o.told[found.key]={at:now,times:found.times,ignored:0}
  // One advice per kind of trouble in five minutes, however many different steps show it.
  o.causes??={}
  if(now-(o.causes[found.cause]??-Infinity)<SAME_CAUSE)return null
  o.causes[found.cause]=now
  o.advice={cause:found.cause,text:found.advice,machine:found.evidence.machine||'',result:found.evidence.result||'',suggest:found.suggest,at:now,turns:2,
    step:found.cause==='same refusal'?found.key.split('|').slice(1,4).join('|'):''}
  return {advice:found}
}

// What the next turn carries, at most twice for one advice.
export function adviceFor(m){
  const a=m.observer?.advice
  if(!a||a.turns<=0)return null
  a.turns--
  return {cause:a.cause,text:a.text,machine:a.machine,result:a.result,suggest:a.suggest}
}
export const mayReflect=(m,now)=>now-(m.observer?.reflected??-Infinity)>=REFLECT_EVERY
export const limits={SAME_CAUSE,WINDOW,STALL,CROWDED,REFLECT_EVERY}
