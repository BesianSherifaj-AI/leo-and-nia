// Sensor updates are cheap. Only one decision can be in flight for a resident.
// A reply consumes exactly the changes it saw, never later arrivals.
const sides=['left','right'];
export const loads=s=>sides.map(k=>s?.[k]?.holding||'').join('/');
export function createAttention(now){
  let previous,events=[],revision=0,wake=0,ack=0,last=-Infinity,blockedUntil=0;
  const seen=new Map();
  function signal(kind,detail,hidden=false,interrupt=true){
    const key=Number(hidden)+kind+detail,t=now();
    if(kind!=='grip'&&t-(seen.get(key)??-Infinity)<1.25)return;
    if(seen.size>=64)seen.clear();
    seen.set(key,t);
    events.push({id:++revision,at:t,kind,detail,hidden});
    if(interrupt)wake=revision;
    if(events.length>24)events.shift();
  }
  function observe(s,hidden=false,handling=false){
    const touch=(s.contacts||[]).filter(c=>c.material!=='floor'&&c.material!=='trigger')
      .map(c=>c.part+' on '+c.material);
    const current={grip:loads(s),contact:[...new Set(touch)].sort().slice(0,4).join(', '),
      blocked:s.blocked||'',slip:sides.filter(k=>s[k]?.holding&&s[k].slipSpeed>.055).join(' ')};
    if(previous)for(const k in current)if(current[k]!==previous[k]){
      const show=x=>k==='grip'?x.split('/').map(v=>v||'empty').join(' / '):x||'none';
      // Routine fingertip contact and acquiring a grip are part of a reach.
      // A loss, slip, impact or obstruction still prompts a fresh assessment.
      const gain=k==='grip'&&previous.grip.split('/').every((v,i)=>!v||v===current.grip.split('/')[i]);
      const handOnly=k==='contact'&&touch.every(c=>/ (palm|thumb|index|middle|ring|little|hand) on /.test(c));
      signal(k,show(previous[k])+' → '+show(current[k]),hidden,!(handling&&(gain||handOnly)));
    }
    previous=current;
  }
  function batch(hidden){
    last=now();
    const changes=events.filter(e=>e.id>ack&&(!e.hidden||hidden)&&now()-e.at<=12);
    return {cut:revision,items:changes.slice(-5).map(e=>[e.kind,e.detail])};
  }
  return {observe,signal,batch,
    ready:()=>wake>ack&&now()>=blockedUntil&&now()-last>=.75,
    ack:cut=>{ack=cut;blockedUntil=0;},
    retry:at=>{blockedUntil=at;},
    recent:hidden=>events.filter(e=>!e.hidden||hidden).slice(-5),
    reset(){events=[];previous=undefined;revision=wake=ack=blockedUntil=0;last=-Infinity;seen.clear();}
  };
}

// The resident can keep a motion in progress. Repeating it must not reset
// the distance, the approach deadline or the handoff state machine.
export function continuing(prev,choice){
  if(!prev||prev.type!==choice?.type)return false;
  switch(prev.type){
    case 'walk':return ['forward','right'].every(k=>(prev[k]||0)===(choice[k]||0));
    case 'turn':return prev.yaw===choice.yaw;
    case 'approach':case 'pickup':case 'offer':return prev.target===choice.target;
    case 'draw_circle':case 'erase_ink':case 'accept':return true;
    default:return false;
  }
}
