// What a resident reads before a free choice when the last ones led to nothing. Only facts the world
// already holds: how long they stood, who is near, what is unfinished, what they have not done lately.
// Nothing here picks, ranks or recommends an activity. Doing nothing stays a full answer.
const clean=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
const ago=t=>t<90?Math.max(1,Math.round(t))+' seconds':Math.round(t/60)+' minutes'

export function freshFacts(s,n,{since,spoken=0,quiet=0,options=[],tasks=[],near=[]}){
  const m=s.minds[n],p=s.people[n],out=[],still=s.time-(since??s.time)
  if(still>=20)out.push('You have not moved for '+ago(still)+(spoken>1?' and spoke '+spoken+' times in that time':'')+'.')
  if(quiet>1)out.push('Your last '+quiet+' free decisions led to no activity.')
  const people=Object.keys(s.people).filter(k=>k!==n&&!s.people[k].away).map(k=>({k,d:Math.hypot(s.people[k].x-p.x,s.people[k].z-p.z)}))
    .filter(q=>q.d<40).sort((a,b)=>a.d-b.d).slice(0,4)
  if(people.length)out.push('Near you: '+people.map(({k,d})=>(k==='You'?'your host':k)+' '+d.toFixed(0)+' m away'+(s.people[k].asleep?', asleep':'')).join('; ')+'.')
  if(near.length)out.push('In sight and free to use: '+near.slice(0,6).map(q=>clean(q,40)).join(', ')+'.')
  const open=[...new Set(tasks.map(q=>clean(q,90)).filter(Boolean))].slice(-3)
  if(open.length)out.push('Unfinished work of yours: '+open.join('; ')+'.')
  const beds=(s.garden||[]).filter(b=>b&&(b.water<.35||b.grown>=1))
  if(beds.length)out.push('In the garden '+beds.filter(b=>b.grown>=1).length+' beds are ripe and '+beds.filter(b=>b.water<.35&&!(b.grown>=1)).length+' are dry.')
  const low=Object.entries(m.mood||{}).filter(([k,v])=>['fun','social','create','energy'].includes(k)&&v<25).map(([k,v])=>k+' '+Math.round(v))
  if(low.length)out.push('Low gauges: '+low.join(', ')+'.')
  if(m.goal)out.push('The goal you set yourself: '+clean(m.goal,140)+(/[.!?]$/.test(clean(m.goal,140))?'':'.'))
  const done=new Set((m.recent||[]).slice(-12).map(q=>q.kind)),other=options.filter(q=>!done.has(q.kind)).slice(0,6).map(q=>clean(q.name,60))
  if(other.length)out.push('Possible here and not done by you lately: '+other.join('; ')+'.')
  return out
}
