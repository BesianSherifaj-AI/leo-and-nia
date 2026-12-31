// Viewer only. Use the merged public snapshot (room.s), never room.h or a
// resident's writing. The wall and valley are current exhibits. Short-lived
// shared activities stay in this tab until a reset or the history fills up.
import {gallerySlots,lots,plot} from './places.js'

const tail=(a,n)=>Array.isArray(a)?a.slice(-n):[]
const idOK=n=>Number.isSafeInteger(n)&&n>0
const observed=(at,time)=>Number.isFinite(at)&&at>=0&&at<=time+.01 // worker rounds to hundredths
const resident=n=>/^\p{L}[\p{L}\p{N}' -]{0,15}$/u.test(n)&&!/^(you|host)$/i.test(n)
const newer=(a,b)=>b.at-a.at||(a.id<b.id?1:a.id>b.id?-1:0)
const hex=c=>typeof c==='string'&&/^#[a-f\d]{6}$/i.test(c)
const count=(n,what)=>n+' '+what+(n===1?'':'s')
const title=v=>typeof v==='string'?v.slice(0,80).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim():''

// A palette is a count of recorded blocks or ink segments, not an estimate
// of visible area. Never retain geometry, style strings or other record fields.
function measure(rows,drawing){
  if(!Array.isArray(rows)||!rows.length||rows.length>(drawing?2600:plot.cells**3))return null
  const colors=new Map()
  let total=0
  for(const r of rows){
    if(!Array.isArray(r))return null
    if(drawing){
      if(r.length<6||r.length>8||!r.slice(0,4).every(v=>Number.isFinite(v)&&v>=0&&v<=1)||!Number.isFinite(r[5])||r[5]<=0)return null
      if(r[6]==='eraser'||/^#ffffff$/i.test(r[4]))continue
    }else if(r.length!==4||!r.slice(0,3).every(v=>Number.isInteger(v)&&v>=0&&v<plot.cells))return null
    const raw=r[drawing?4:3]
    if(!hex(raw))return null
    const color=raw.toLowerCase()
    colors.set(color,(colors.get(color)||0)+1)
    total++
  }
  if(!total)return null
  return {colors:[...colors].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([color])=>color),
    detail:count(total,drawing?'ink segment':'block')+' · '+count(colors.size,'color')}
}

// A pairing alone is an invitation. Check for a possible final move on an
// alternating board. The worker can clear the whole round after 14 seconds.
const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
function round(g,names,time){
  if(!observed(g?.over,time)||g.private||g.secret||!Array.isArray(g.pair)||g.pair.length!==2||!Array.isArray(g.cells)||g.cells.length!==9)return
  const [a,b]=g.pair,c=g.cells
  if(a===b||!names.has(a)||!names.has(b)||!c.every(v=>v===''||v===a||v===b))return
  const x=c.filter(v=>v===a).length,y=c.filter(v=>v===b).length
  if(x+y<5||x<y||x>y+1)return
  const last=x===y?b:a,wins=lines.filter(([i,j,k])=>c[i]&&c[i]===c[j]&&c[i]===c[k])
  if(!wins.length&&x+y<9)return
  if(g.last&&(g.last.by!==last||g.last.at!==g.over||!Number.isInteger(g.last.cell)))return
  if(!c.some((v,i)=>v===last&&(!g.last||g.last.cell===i+1)&&wins.every(line=>line.includes(i))))return
  return {id:'game:'+g.over,kind:'game',at:g.over,by:[a,b],title:'Tic-tac-toe',detail:'Finished a round · '+count(x+y,'square')+' marked'}
}

function shared(rows){
  const groups=new Map()
  for(const {by,id,kind,at,title,detail} of rows.sort(newer)){
    const names=[...by].sort()
    for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
      const pair=[names[i],names[j]],key=pair.join('&')
      if(!groups.has(key)&&groups.size<12)groups.set(key,{pair,entries:[]})
      const entries=groups.get(key)?.entries
      if(entries&&entries.length<8){
        const credit=kind==='gallery'||kind==='world'?'Shared credit'+(by.length>2?' with '+names.find(n=>!pair.includes(n)):'')+' · ':''
        entries.push({id,kind,at,title,detail:credit+detail})
      }
    }
  }
  return [...groups.values()]
}

export function createDiscovery({together=true,creations=true}={}){
  let time=-1,head=0,encounters=[],pairs=[],works=[],cache=new WeakMap()
  function clear(){
    time=-1;head=0;encounters=[];pairs=[];works=[];cache=new WeakMap()
  }
  function update(s){
    if(!together&&!creations||!Number.isFinite(s?.time)||s.time<0||!s.minds)return false
    const names=new Set(Object.keys(s.minds).filter(n=>resident(n)&&(!s.people||Object.hasOwn(s.people,n))).slice(0,30))
    const events=together?tail(s.events,24):[],last=events.at(-1)?.id
    const previous=JSON.stringify([pairs,works])
    // The worker's event window rolls forward but never empties on its own.
    if(s.time<time||idOK(last)&&last<head||together&&head&&Array.isArray(s.events)&&!events.length)clear()
    time=s.time
    const current=new Map()
    for(const drawing of [true,false]){
      const kind=drawing?'gallery':'world',places=drawing?gallerySlots:lots
      for(const q of tail(s[kind],places.length)){
        if(!idOK(q?.id)||q.secret||q.private||!observed(q.at,time)||typeof q.by!=='string'||q.by.length>54)continue
        const by=q.by.split(' & '),slot=drawing?q.slot:q.lot
        if(by.length>3||new Set(by).size!==by.length||!by.every(n=>names.has(n))||!creations&&by.length<2)continue
        if(!Number.isInteger(slot)||slot<0||slot>=places.length)continue
        // remote.js replaces these large arrays only on new worker revisions.
        const rows=drawing?q.lines:q.cells
        if(!Array.isArray(rows)||!rows.length)continue
        if(!cache.has(rows))cache.set(rows,measure(rows,drawing))
        const stats=cache.get(rows)
        if(!stats)continue
        const id=kind+':'+q.id,place=(drawing?'Gallery frame ':'Valley lot ')+(slot+1)
        current.set(id,{id,kind,by,at:q.at,title:title(drawing?q.title:q.name)||place,detail:place+' · '+stats.detail,colors:stats.colors})
      }
    }
    const exhibits=[...current.values()].sort(newer)
    if(creations)works=exhibits
    if(together){
      const seen=new Map(encounters.filter(e=>e.by.every(n=>names.has(n))).map(e=>[e.id,e]))
      const game=round(s.game,names,time)
      if(game)seen.set(game.id,game)
      for(const e of events){
        // The activity engine emits this exact event only on a reciprocal hit.
        // Keep the checked names alone, never the event text or a dedication.
        if(e?.kind!=='fun'||e.secret||e.private||!idOK(e.id)||e.id<=head||!observed(e.at,time)||!names.has(e.who))continue
        if(typeof e.text!=='string'||e.text.length>27||!e.text.startsWith('high-fived '))continue
        const mate=e.text.slice(11)
        if(!names.has(mate)||mate===e.who)continue
        const id='fun:'+e.id
        seen.set(id,{id,kind:'fun',at:e.at,by:[e.who,mate],title:'High five',detail:'Both joined in'})
      }
      if(idOK(last))head=last
      encounters=[...seen.values()].sort(newer).slice(0,48)
      pairs=shared([...encounters,...exhibits])
    }
    return previous!==JSON.stringify([pairs,works])
  }
  return {update,clear,together:()=>structuredClone(pairs),creations:()=>structuredClone(works)}
}
