// Plain state shared by the worker, host draft and renderer.
import {stations} from './places.js'
import {byId,catalogue} from './garmentList.js'
export const garments=()=>catalogue.map(g=>structuredClone(g))
export const slot=g=>g.kinds[0]
const bad=text=>({ok:false,text})
const good=text=>({ok:true,text})
const hex=s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s)
export function selection(ids,colours={}){
  if(!Array.isArray(ids)||ids.length>14)return bad('Choose a list of up to 14 pieces.')
  const worn=new Set(),values={}
  for(const id of ids){
    const g=byId.get(id)
    if(!g)return bad('Unknown piece. Open the wardrobe to see its contents.')
    const key=slot(g)
    const zones=key==='full'?['top','bottom']:[key]
    if(zones.some(k=>worn.has(k)))return bad('Only one cut fits each layer. Remove the other '+key+' first.')
    zones.forEach(k=>worn.add(k))
    const raw=colours?.[id],v=typeof raw==='string'?{color:raw}:raw||{}
    if(v.color&&!hex(v.color))return bad('Choose a colour such as #416b68.')
    if(v.pattern&&!['plain','stripes','checks'].includes(v.pattern))return bad('Choose plain, stripes or checks.')
    if(v.sleeve&&!['long','short'].includes(v.sleeve))return bad('Choose short or long sleeves.')
    const o={}
    if(v.color)o.color=v.color
    if(v.pattern)o.pattern=v.pattern
    if(v.sleeve)o.sleeve=v.sleeve
    if(v.print)o.print=String(v.print).slice(0,32)
    if(o.print&&Array.isArray(v.lines)&&v.lines.length<=4500)o.lines=v.lines
    if(Object.keys(o).length)values[id]=o
  }
  return {...good(ids.length?'Wearing '+ids.join(', ')+'.':'Back in the casual outfit.'),wear:ids.length?{ids:[...ids],colours:values}:null}
}
// Only the worker installs the renderer capability. Drafts and save parsing stay independent.
let checkLook
export function useApprovedRigs(canShow){
  if(typeof canShow!=='function')throw TypeError('Missing look validator')
  checkLook=canShow
}
export function outfitRefusal(name,look,outfit,wear=null){
  if(!checkLook)return ''
  const result=checkLook(name,{...look,outfit,wear})
  return result.ok?'':'Unsupported outfit on this rig. Clothes unchanged.'
}
export function wear(person,ids,colours,name){
  if(!person||typeof person!=='object')return bad('No resident to fit.')
  const r=selection(ids,colours)
  if(!r.ok)return r
  const reason=outfitRefusal(name,person.look,'casual',r.wear)
  if(reason)return bad(reason)
  person.look={...person.look,outfit:'casual',wear:r.wear}
  return good(r.text)
}
export function printLines(s,look){
  for(const o of Object.values(look.wear?.colours||{})){
    if(!o.print||o.lines)continue
    const art=[...s.album||[],...s.gallery||[]].find(p=>String(p.id)===o.print)
    if(art?.lines?.length<=4500)o.lines=art.lines
  }
}

// Nothing in this file schedules a change. The rack is only opened by a
// resident's explicit step. A loan transfers a piece, never the wearer's look.
export const fitting=stations.wardrobe[0]
const here=p=>p&&Math.hypot(p.x-fitting.x,p.z-fitting.z)<.48
const own=(o,k)=>Object.hasOwn(o||{},k)
const key=s=>String(s||'').trim().toLowerCase()
const tokens=s=>s.trim().split(/\s+/).filter(Boolean)
export function wardrobeView(s,n){
  const c=s.cast?.[n],p=s.people?.[n]
  if(!c)return {}
  const wearing=c.look?.wear?.ids?.filter(id=>byId.has(id)).join(', ')
  const info=wearing?{wearing}:{}
  if(!here(p)||!c.rackOpen)return info
  const rack=c.rack||{}
  const available=k=>byId.has((rack.designs?.[k]||rack.borrowed?.[k])?.id||k)
  return {...info,wardrobe:{
    contents:catalogue.map(g=>g.id+' ('+g.fabric+')').join(', '),
    designs:Object.keys(rack.designs||{}).filter(available),folded:(rack.folded||[]).filter(available),
    lent:Object.entries(rack.lent||{}).filter(([k])=>available(k)).map(([name,to])=>name+' to '+to),
    borrowed:Object.keys(rack.borrowed||{}).filter(available),
    prints:(s.album||[]).filter(a=>a.by===n).slice(-16).map(a=>a.id+' '+a.title),
    weather:s.sky?.weather||'unknown',warm:p.sense?.warm
  }}
}
export function wardrobeAction(s,n,command){
  const p=s.people?.[n],c=s.cast?.[n]
  if(!c||!here(p))return bad('Use wardrobe open to walk to the mirror first.')
  const [action,...rest]=tokens(String(command||'').slice(0,240))
  if(action==='close'){c.rackOpen=false;return good('Closed the wardrobe.')}
  const dressing=['put','wear','off','fold'].includes(action)
  if(!dressing)c.rackOpen=true
  const rack=c.rack??{designs:{},folded:[],lent:{},borrowed:{}}
  if(!dressing)c.rack=rack
  const resolve=k=>{
    const g=own(rack.borrowed,k)?rack.borrowed[k]:own(rack.designs,k)?rack.designs[k]:{id:k}
    return byId.has(g?.id)?g:null
  }
  const current=c.look.wear||{ids:[],colours:{}}
  const names=current.ids.filter(id=>byId.has(id)).map(id=>current.names?.[id]||id)
  if(action==='look'||action==='open')return good('At the mirror. Wearing '+(names.join(', ')||c.look.outfit||'casual')+'. The rack and weather are visible.')
  if(action==='design'){
    const [name,id,...opts]=rest,label=key(name),g=byId.get(id)
    if(!g||!/^\p{L}[\p{L}\p{N}_-]{0,27}$/u.test(label)||resolve(label)||own(rack.lent,label))return bad('Choose an unused one-word name and an existing cut.')
    if(Object.keys(rack.designs).length>=32)return bad('Your 32 design slots are full.')
    const style={}
    for(const v of opts){
      if(hex(v))style.color=v
      else if(['long','short'].includes(v)&&slot(g)==='top')style.sleeve=v
      else if(['plain','stripes','checks'].includes(v))style.pattern=v
      else if(v.startsWith('print=')&&slot(g)==='top'){
        const art=s.album?.find(a=>a.by===n&&String(a.id)===v.slice(6))
        if(!art?.lines?.length||art.lines.length>4500)return bad('Use the ID of one of your own saved drawings with up to 4500 strokes.')
        style.print=String(art.id);style.lines=art.lines
      }else return bad('Unknown or incompatible option '+v+'.')
    }
    rack.designs[label]={id,style}
    return good('Saved '+label+' on the rack. Your outfit is unchanged.')
  }
  const label=key(rest[0]),piece=resolve(label)
  if(!piece)return bad('Choose a piece from your rack.')
  if(own(rack.lent,label)&&s.cast[rack.lent[label]])return bad(label+' is on loan to '+rack.lent[label]+'.')
  if(action==='lend'){
    const to=rest.slice(1).join(' '),other=s.cast[to]
    if(!other||!own(s.minds,to)||to===n||own(rack.borrowed,label)||names.includes(label))return bad('Lend an unworn piece of your own to another resident.')
    const target=other.rack??={designs:{},folded:[],lent:{},borrowed:{}}
    const loan=key(n).replaceAll(' ','-')+'-'+label
    if(own(target.borrowed,loan)||own(target.designs,loan))return bad('That loan name is already in use.')
    target.borrowed[loan]={...piece,from:n,original:label}
    rack.lent[label]=to;rack.folded=rack.folded.filter(k=>k!==label)
    return good('Lent '+label+' to '+to+' as '+loan+'. They can choose it at the mirror.')
  }
  if(action==='return'){
    if(!own(rack.borrowed,label)||names.includes(label))return bad('Return a borrowed piece after taking it off.')
    const owner=s.cast[piece.from]?.rack
    if(owner)delete owner.lent[piece.original]
    delete rack.borrowed[label];rack.folded=rack.folded.filter(k=>k!==label)
    return good('Returned '+label+'.')
  }
  if(action==='fold'&&!names.includes(label)){
    c.rackOpen=true;c.rack=rack
    if(!rack.folded.includes(label))rack.folded.push(label)
    return good('Folded '+label+' away.')
  }
  let next=[...names]
  if(action==='put'||action==='wear'){
    if(action==='wear')next=[]
    for(const name of rest.map(key)){
      const item=resolve(name)
      if(!item||own(rack.lent,name)&&s.cast[rack.lent[name]])return bad(name+' is unavailable.')
      const k=slot(byId.get(item.id))
      next=next.filter(old=>{
        const v=slot(byId.get(resolve(old)?.id||current.ids[names.indexOf(old)]))
        return v!==k&&!(v==='full'&&['top','bottom'].includes(k))&&!(k==='full'&&['top','bottom'].includes(v))
      })
      next.push(name)
    }
  }else if(action==='off'||action==='fold'){
    if(!names.includes(label))return bad('You are not wearing '+label+'.')
    next=next.filter(k=>k!==label)
  }else return bad('Choose look, design, wear, put, off, fold, lend or return.')
  const ids=[],colours={},labels={}
  for(const k of next){
    const it=resolve(k)
    if(!it)return bad('That piece is no longer available.')
    ids.push(it.id);labels[it.id]=k
    const same=(current.names?.[it.id]||it.id)===k
    colours[it.id]=it.style||(same?current.colours[it.id]:null)||{}
  }
  const result=wear(c,ids,colours,n)
  if(!result.ok)return result
  c.rackOpen=true;c.rack=rack
  if(c.look.wear)c.look.wear.names=labels
  rack.folded=rack.folded.filter(k=>!next.includes(k))
  if(action==='fold'&&!rack.folded.includes(label))rack.folded.push(label)
  c.look.changingUntil=(s.time||0)+1.6
  s.castRev=(s.castRev||0)+1
  return good((action==='fold'?'Folded '+label+' away. ':'')+'Wearing '+(next.join(', ')||'casual')+'.')
}
