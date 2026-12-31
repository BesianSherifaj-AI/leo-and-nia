// Keep unreadable records out of physics and snapshots without throwing the originals away.
import {isMachine,checkAssembly} from './circuits.js'
import {looks,member} from './cast.js'
import {shapes,bindForms} from './forms.js'
import {kinds,TOP} from './grid.js'
import {layers,inkOpacity} from './strokes.js'
import {lots} from './places.js'

const warned=new Set()
export function drawingError(label,error){
  if(warned.has(label))return
  warned.add(label)
  if(warned.size>256)warned.delete(warned.values().next().value)
  const detail=label+' could not be drawn: '+error.message
  console.warn(detail,error.stack||'')
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('drawing-error',{detail}))
}
const vector=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite)
const point=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
export function validInk(l){
  if(!Array.isArray(l)||l.length<6||!l.slice(0,4).every(Number.isFinite)||!Number.isFinite(l[5]))return false
  const m=l[7]
  if(!m?.shape)return typeof l[4]==='string'
  m.layer=layers.includes(m.layer)?m.layer:'main'
  m.opacity=inkOpacity(m.opacity)
  return vector(m.pressure,2)&&Number.isFinite(m.width)&&m.width>0&&
    Array.isArray(m.shape)&&m.shape.length&&m.shape.every(p=>Array.isArray(p)&&p.length&&p.every(q=>vector(q,2)))
}
export function validLook(o){
  return o&&typeof o==='object'&&!Array.isArray(o)&&['hair','skin','shirt','pants','tag'].every(k=>o[k]==null||typeof o[k]==='string'&&/^#[a-f0-9]{6}$/i.test(o[k]))&&
    (o.style==null||typeof o.style==='string')&&(o.size==null||Number.isFinite(o.size)&&o.size>0)
}
export function pruneDrawingOrders(s){
  if(!s.drawingOrders)return false
  const groups=Object.keys(s.drawingOrders)
  if(!groups.length)return false
  const used=new Set(),keep=id=>{if(id!=null)used.add(String(id))}
  function work(a){for(;a;a=a.under)keep(a.sharedOrder)}
  for(const m of Object.values(s.minds||{})){
    work(m.doing)
    for(const row of m.tasks||[])if(['active','waiting','paused'].includes(row.status)){keep(row.sharedOrder);work(row.state)}
    for(const row of m.orders||[])keep(row.sharedOrder)
    for(const q of m.asks||[])keep(q.sharedOrder)
    for(const q of m.pending||[])keep(q.data?.sharedOrder)
  }
  let removed=false
  for(const id of groups)if(!used.has(id)){delete s.drawingOrders[id];removed=true}
  return removed
}
export function recoverSaved(s){
  function aside(label,value,error=Error('invalid saved data')){
    const bad=s.damaged??={}
    let key=label
    for(let i=2;Object.hasOwn(bad,key);i++)key=label+' #'+i
    bad[key]=value
    drawingError(key,error)
  }
  function keep(owner,key,label,ok){
    const list=owner?.[key]
    if(list===undefined)return
    if(!Array.isArray(list)){aside(label,list);owner[key]=[];return}
    const rest=list.filter((v,i)=>{
      let error
      try{if(ok(v))return true}catch(e){error=e}
      aside(label+' '+(v?.id??i)+(v?.title?' '+v.title:''),v,error)
      return false
    })
    if(rest.length!==list.length)owner[key]=rest
  }
  for(const [name,c] of Object.entries(s.cast||{})){
    if(!c||typeof c!=='object'||Array.isArray(c)){aside('Look '+name,c);s.cast[name]=member(name,{look:looks[name]||looks.You})}
    else if(!validLook(c.look)){
      aside('Look '+name,c.look??null)
      const safe={...looks[name]||looks.You}
      for(const [k,v] of Object.entries(c.look||{}))if(validLook({[k]:v}))safe[k]=v
      c.look=safe
    }
  }
  const oldCell=c=>Array.isArray(c)&&c.length>=4&&c.slice(0,3).every(Number.isFinite)&&typeof c[3]==='string'
  keep(s,'world','Valley piece',w=>{
    if(!w||!lots[w.lot]||typeof w.name!=='string'||!Array.isArray(w.cells))return false
    keep(w,'cells','Valley '+w.name+' cell',oldCell)
    return w.cells.length>0
  })
  // Work in progress has indices into cells. Never renumber a damaged plan.
  if(s.plot&&(!Array.isArray(s.plot.cells)||!s.plot.cells.every(oldCell))){
    aside('Building plot',s.plot);s.plot=null
  }
  const types=s.grid?.types||{}
  for(const [id,d] of Object.entries(types))if(!id.startsWith('@')||d?.id!==id||!d.version||!d.name||!d.form||!Array.isArray(d.rules)){
    aside('Block type '+id,d);delete types[id]
  }
  const cells=s.grid?.cells||{}
  for(const [k,c] of Object.entries(cells)){
    if(/^-?\d+,\d+,-?\d+$/.test(k)&&Number(k.split(',')[1])<TOP&&Array.isArray(c)&&typeof c[0]==='string'&&
      (c[0].startsWith('@')?Object.hasOwn(types,c[0]):Object.hasOwn(kinds,c[0]))&&
      (c[1]==null||Number.isInteger(c[1])&&c[1]>=0&&c[1]<6))continue
    aside('Block '+k,c);delete cells[k]
  }
  keep(s,'forms','Shape',f=>{
    if(!point(f)||![f.w,f.h,f.d].every(n=>Number.isFinite(n)&&n>0))return false
    if(f.shape==='custom'){bindForms(s,[f]);return true}
    return Object.hasOwn(shapes,f.shape)
  })
  const ids=new Set((Array.isArray(s.things)?s.things:[]).map(t=>t?.id).filter(Boolean))
  keep(s,'things','Thing',t=>{
    if(t?.id&&t.made&&/^[0-9a-f]{64}$/.test(t.made.hash)&&vector(t.half)&&t.half.every(v=>v>0)&&
      Number.isFinite(t.kg)&&t.kg>0&&Number.isFinite(t.madeSize)&&t.madeSize>0&&Array.isArray(t.parts)&&Array.isArray(t.does)){
      ids.delete(t.id)
      return true
    }
    if(!t?.id||!Array.isArray(t.parts)||!t.parts.length)return false
    if(isMachine(t)){
      checkAssembly(t,s.work?.shelf)
      // Older Move wrote velocity over the version. Keep its wiring and charge.
      if(t.v!==2){t.v=2;t.speedMps=0}
    }else if(!t.parts.every(p=>vector(p?.at)&&vector(p.size)&&vector(p.tilt)))return false
    if(t.food&&!Array.isArray(t.food.parts))return false
    ids.delete(t.id)
    return true
  })
  for(const id of ids){
    if(s.items?.[id]){aside('Item '+id,s.items[id]);delete s.items[id]}
    for(const p of Object.values(s.people))for(const key of ['held','heldLeft','belt','pocket','ride'])if(p[key]===id)p[key]=null
  }
  keep(s,'paint','Spray',p=>point(p)&&vector([p.nx,p.ny,p.nz])&&Number.isFinite(p.r))
  keep(s,'lines','Wall stroke',validInk)
  keep(s.boards?.garden,'lines','Garden stroke',validInk)
  for(const key of ['gallery','album'])keep(s,key,key,p=>{
    // Early gallery pages predate the numbered frames and still carry a story.
    if(!Array.isArray(p?.lines)||key==='gallery'&&p.slot!=null&&!Number.isInteger(p.slot))return false
    keep(p,'lines',key+' '+p.id+' '+p.title+' stroke',validInk)
    return true
  })
}
