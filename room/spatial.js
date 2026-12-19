// One little map per mind and privacy channel. Only measured points enter
// the map. There is deliberately no scene graph, roster or object registry.
const landmarks=new Set(['stand','red','blue','yellow','board']);
const people=new Set(['Leo','Nia','You']);
const fixed=id=>landmarks.has(id);
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const rounded=p=>p.map(v=>Math.round(v*100)/100);
const labels=['ahead','front left','left','back left','behind','back right','right','front right'];
const bearing=(a,p)=>labels[(Math.round((Math.atan2(p[0]-a.pos.x,p[2]-a.pos.z)-a.angle)*4/Math.PI)+8)%8];
const valid=id=>typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,35}$/.test(id)&&!id.endsWith('Hand');
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const age=(at,t)=>Math.max(0,at-t);
function confidence(e,at){
  if(e.rejected)return .04;
  const elapsed=age(at,e.at);
  const half=people.has(e.id)?8:120;
  if(!e.pos)return .25;
  return fixed(e.id) ? .99 : Math.min(e.clue ? .6 : 1,.08+.92*2**(-elapsed/half));
}
export function createMap(a,now,signal){
  let lanes=[new Map(),new Map()],view=[new Set(),new Set()];
  const carried=id=>a.sensation?.left?.holding===id||a.sensation?.right?.holding===id;
  function put(lane,id,p,source,at=now(),partial=false){
    if(!valid(id)||!point(p)||id===a.name)return;
    const old=lanes[lane].get(id);
    if(old&&old.at>at)return;
    const pos=rounded(p),e={id,pos,at,source};
    if(partial)e.partial=true;
    const dt=at-(old?.at??0);
    if(!partial&&!old?.partial&&old?.pos&&!fixed(id)&&!carried(id)&&source==='seen'&&old.source==='seen'&&!old.rejected){
      const d=distance(pos,old.pos);
      if(dt>.05&&dt<.65&&d>.035&&d/dt<5){
        e.velocity=rounded(pos.map((x,i)=>(x-old.pos[i])/dt));
        if(!old.velocity)signal('motion',id+' moved',!!lane);
      }else if(dt<=.05&&old.velocity)e.velocity=old.velocity;
    }
    lanes[lane].set(id,e);
  }
  function survey(visible,clear,hidden,handling=false){
    const lane=+hidden,at=now(),current=new Set();
    const scanning=!!(a.motion||a.study?.active||a.nav?.active||a.reaching||handling);
    for(const [id,o] of Object.entries(visible)){
      if(!o.eyes||!valid(id))continue;
      const p=o.depth?.toArray?.()||o.depth;
      if(!point(p))continue;
      current.add(id);
      if(!view[lane].has(id)&&lanes[lane].has(id))signal('sight',id+' in view',hidden,!carried(id)&&!scanning);
      put(lane,id,p,'seen',at,!!o.partial);
    }
    for(const e of lanes[lane].values()){
      if(fixed(e.id)||current.has(e.id)||!e.pos)continue;
      // Record changes due to our own walk without asking the model to restart it.
      if(view[lane].has(e.id)){
        const detail=carried(e.id)?e.id+' out of sight but still held':e.id+' left view';
        signal('sight',detail,hidden,!carried(e.id)&&!scanning);
      }
      if(carried(e.id))continue;
      if(e.source==='felt'&&at-e.at<.3)continue;
      if(e.velocity&&!e.guess&&!e.rejected){
        e.guess=rounded(e.pos.map((x,i)=>i===1?x:x+.38*e.velocity[i]));
        e.clue='last motion';
      }
      // Check a remembered point against the *current* field of view.
      // A blocked ray or simply facing away cannot disprove the estimate.
      if(!e.rejected&&clear?.(e.guess||e.pos)){
        e.rejected=true;
        signal('sight',e.id+' absent at expected spot',hidden,!e.partial);
      }
    }
    view[lane]=current;
  }
  function sound(detail,hidden){
    if(detail.startsWith('Footsteps'))return;
    const lane=+hidden,at=now(),dir=detail.split(' · ')[1]?.split(',')[0];
    if(!labels.includes(dir))return;
    // A sound supplies a sector only. Never look up what made it.
    const plausible=[...lanes[lane].values()].filter(e=>e.pos&&!fixed(e.id)&&!people.has(e.id)&&
      !view[lane].has(e.id)&&at-e.at<=6&&!e.rejected&&
      [e.pos,e.guess].some(p=>p&&bearing(a,p)===dir));
    if(plausible.length===1){
      const e=plausible[0];
      e.clue=(e.guess?'motion + ':'')+'possible sound '+dir;
    }
  }
  function touch(side,id,p,hidden){
    if(!id||!point(p))return;
    if(!view[+hidden].has(id))put(+hidden,id,p,'felt');
  }
  function describe(hidden,includeVisible=false){
    const lane=+hidden,at=now();
    return [...lanes[lane].values()].filter(e=>includeVisible||!view[lane].has(e.id))
      .sort((x,y)=>Number(fixed(x.id))-Number(fixed(y.id))||y.at-x.at)
      .map(e=>{
        const p=e.guess||e.pos;
        const sector=p?bearing(a,p):'old viewpoint';
        const range=p?Math.round(Math.hypot(p[0]-a.pos.x,p[2]-a.pos.z)*10)/10:null;
        return {id:e.id,secondsAgo:Math.floor(age(at,e.at)),source:e.source,
          current:view[lane].has(e.id),confidence:Math.round(confidence(e,at)*100),
          clue:e.rejected?'checked empty':e.clue||'last observation',
          where:p?sector+' ~'+range+' m':sector};
      });
  }
  function save(){
    return {version:1,owner:a.name,lanes:lanes.map(m=>[...m.values()]),visible:view.map(s=>[...s])};
  }
  function restore(data,shift,frames=[]){
    lanes=[new Map(),new Map()];view=[new Set(),new Set()];
    if(data){
      if(data.owner!==a.name||data.version!==1)return;
      for(const i of [0,1])for(const item of (data.lanes?.[i]||[]).slice(-48)){
        if(!item||!valid(item.id)||!Number.isFinite(item.at)||(!point(item.pos)&&!point(item.legacy)))continue;
        const e=structuredClone(item);
        if(!point(e.guess))delete e.guess;
        if(!point(e.velocity))delete e.velocity;
        e.at+=shift;
        lanes[i].set(e.id,e);
        if(e.pos&&data.visible?.[i]?.includes?.(e.id))view[i].add(e.id);
      }
      return;
    }
    // Legacy images use torso-relative coordinates. Without the old pose
    // these are historical observations, never an absolute room position.
    for(const frame of frames)for(const [id,o] of Object.entries(frame.seen||{})){
      if(valid(id)&&point(o.point)&&Number.isFinite(frame.at)&&o.eyes)
        lanes[+!!frame.secret].set(id,{id,legacy:o.point,at:frame.at,source:'older view'});
    }
  }
  function clearRoom(){
    view=[new Set(),new Set()];
    for(const m of lanes)for(const id of m.keys())if(!fixed(id))m.delete(id);
  }
  function rememberedBearing(id,hidden){
    const lane=+hidden,e=lanes[lane].get(id);
    if(!e||!e.pos||e.rejected||view[lane].has(id)||confidence(e,now())<.45)return null;
    const point=e.guess||e.pos;
    const angle=Math.atan2(point[0]-a.pos.x,point[2]-a.pos.z)-a.angle;
    return Math.atan2(Math.sin(angle),Math.cos(angle));
  }
  return {survey,sound,touch,save,restore,describe,clearRoom,rememberedBearing};
}
