// Keep role memory in the save. LM Studio slots are interchangeable between calls.
// Only the renderer can commit a completed, fresh turn. No partial role commits.
export const roles=['self','movement','decision','thinking'];
const bytes=data=>new TextEncoder().encode(JSON.stringify(data)).length;
const fields=fn=>Object.fromEntries(roles.map(k=>[k,fn(k)]));
const limit=1900,threshold=1440;
const cut=(text,n)=>Array.from(String(text||'').replace(/\s+/g,' ').trim()).slice(0,n).join('');
const blank=()=>({turn:0,cycles:0,notes:fields(()=>[]),recent:null});

export function roleMemory(owner){
  let lanes=[blank(),blank()];
  const due=l=>Object.values(l.notes).some(a=>a.length>=12||bytes(a)>=threshold);
  function view(hidden){
    const l=lanes[+hidden];
    return {owner,private:!!hidden,turn:l.turn+1,notes:structuredClone(l.notes)};
  }
  function accept(hidden,report,action,senses,recentResult){
    const l=lanes[+hidden];
    if(!report||report.turn!==l.turn+1||!action||report.model!=='evolution-'+owner.toLowerCase()||
      !roles.every(k=>typeof report.roles?.[k]?.note==='string'))throw Error('Unsynchronized role response');
    const load=['left','right'].map(k=>senses[k]?.grip&&senses[k].holding||'-').join('/');
    const annotations={
      self:'grip L/R '+load+' pocket '+(senses.pocket?.item||'-'),
      movement:senses.blocked?'blocked '+senses.blocked:recentResult?'result '+recentResult:
        (senses.motion||senses.posture||''),
      decision:'chose '+[action.type,action.target,action.side].filter(Boolean).join(' '),
      thinking:'in view '+Object.keys(senses.visible||{}).slice(0,6).join('/')
    };
    const notes=fields(k=>{
      const entry='#'+report.turn+' '+cut(annotations[k],54)+' | '+cut(report.roles[k].note,120);
      return [...l.notes[k],entry];
    });
    lanes[+hidden]={...l,notes,turn:report.turn,recent:report};
  }
  function compact(at){
    // Extractive summary: keep the latest complete reports and distinct sensor
    // facts / choices from older turns. Never promote a prediction to a fact.
    lanes=lanes.map(l=>{
      if(!due(l))return l;
      const notes=fields(k=>{
        const all=l.notes[k],out=[],seen=new Set();
        for(let i=all.length-1;i>=0;i--){
          const fact=all[i].split(' | ')[0],key=fact.replace(/^#\d+ /,'');
          const fresh=i>=all.length-2;
          if(!fresh&&seen.has(key))continue;
          const line=fresh?all[i]:fact;
          if(bytes([line,...out])>800||out.length>=6)continue;
          out.unshift(line);seen.add(key);
        }
        return out;
      });
      return {...l,notes,cycles:l.cycles+1,lastSync:at};
    });
  }
  function status(hidden){
    const l=lanes[+hidden];
    if(!l.recent)return null;
    return {...l.recent,cycles:l.cycles,lastSync:l.lastSync,stored:fields(k=>bytes(l.notes[k])),threshold};
  }
  function restore(data){
    lanes=[0,1].map(i=>{
      const l=data?.version===2?data?.lanes?.[i]:null;
      if(data?.owner!==owner||!Number.isSafeInteger(l?.turn)||l.turn<0||(l.turn&&!l.recent?.grounded)||
        !roles.every(k=>Array.isArray(l.notes?.[k])&&l.notes[k].length<=12&&
           l.notes[k].every(v=>typeof v==='string')&&bytes(l.notes[k])<limit+1024))return blank();
      return structuredClone(l);
    });
  }
  return {view,accept,compact,status,restore,save:()=>({owner,lanes,version:2}),due:()=>lanes.some(due)};
}

// Drain previously started observations before freezing the clock. One synchronous
// transaction disables new inference and physics without changing manual pause.
export function syncRoles(residents,at){
  if(!residents.some(a=>a.brain.needsCompression))return 'ready';
  if(residents.some(a=>a.brain.busy))return 'draining';
  for(const a of residents)a.brain.compress(at);
  return 'compressed';
}
