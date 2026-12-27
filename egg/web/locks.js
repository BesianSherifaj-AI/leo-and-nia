// The worker supplies who. Never accept an identity from the command payload.
import {landmarks,solids,surfaces,arenaObject} from './places.js'
import {frameOf} from './forms.js'
import {thingSize} from './things.js'
export const reply=(ok,text,more)=>({ok,text,...more})
const fixed=new Set(['egg','the egg','you','leo','nia','bed','sofa','board','wall','floor','ceiling','desk','printer','door','shell','big board','garden board','easel','couch','shelf','stairs','chair','walls','rug','furniture',...Object.keys({...landmarks,...solids,...surfaces})])
const own=(o,k)=>Object.hasOwn(o||{},k)
export const immutable=(s,id)=>typeof id!=='string'||!id||fixed.has(id.trim().toLowerCase())||[...Object.keys(s.people||{}),...Object.keys(s.cast||{})].some(n=>n.toLowerCase()===id.toLowerCase())
export const target=(s,id)=>id==='arena'?arenaObject(s):s.things?.find(t=>t.id===id)||s.forms?.find(t=>t.id===id)
export const position=(s,t)=>own(s.items,t.id)?s.items[t.id]:s.gear?.[t.id]?.x!=null?s.gear[t.id]:t
export const objectWidth=t=>t.w||t.big||thingSize(t)*(t.editScale||1)
export function bounds(s,t){
  if(t.shape&&t.w)return frameOf(t)
  const p=position(s,t),r=objectWidth(t)/2
  if(t.made&&t.half){
    const [x,y,z]=p.half||t.half
    return {lo:[p.x-x,p.y-y,p.z-z],hi:[p.x+x,p.y+y,p.z+z]}
  }
  return {lo:[p.x-r,(p.y||0)-(t.big?0:r),p.z-r],hi:[p.x+r,(p.y||0)+(t.big?2*r:r),p.z+r]}
}
export function zoneLock(s,box){
  return s.locks?.areas?.find(a=>a.lo.every((v,i)=>v<box.hi[i]&&a.hi[i]>box.lo[i]))
}
export function denied(s,who,box,id){
  const l=s.locks
  if(!l)return ''
  if(who!=='You'&&l.denied?.includes(who))return 'The host paused your building rights.'
  const by=id&&own(l.items,id)&&l.items[id]
  if(by&&(by==='You'||who!==by&&who!=='You'))return id+' is locked by '+by+'.'
  const a=box&&zoneLock(s,box)
  return a?'The host locked the area “'+a.name+'”.':''
}
export function isLocked(s,id){
  const t=target(s,id)
  return immutable(s,id)||!!denied(s,null,t&&bounds(s,t),id)
}
export function bump(s){s.editorRev=(s.editorRev||0)+1}
const locks=s=>s.locks??={items:{},areas:[],denied:[]}
export function lockThing(s,who,id,on=true){
  const t=target(s,id)
  if(immutable(s,id)||!t)return reply(false,'Choose an editable object. People, furniture and landmarks stay fixed.')
  if(who!=='You'){
    if(t.by!==who)return reply(false,'You may lock only your own work.')
    const why=denied(s,who,bounds(s,t),id)
    if(why)return reply(false,why)
  }
  const l=locks(s)
  if(on)Object.defineProperty(l.items,id,{value:who,enumerable:true,configurable:true,writable:true})
  else delete l.items[id]
  bump(s);return reply(true,id+(on?' locked by '+who:' unlocked')+'.')
}
export function lockArea(s,who,name,a,b){
  if(who!=='You')return reply(false,'Only the host can change area locks.')
  if(typeof name!=='string'||!name.trim()||name.length>64)return reply(false,'Give this area a short name.')
  const l=locks(s),rest=l.areas.filter(v=>v.name!==name)
  if(a==null&&b==null){
    if(rest.length===l.areas.length)return reply(false,'There is no area with that name.')
  }else{
    const p=[a?.x,a?.y??-100,a?.z],q=[b?.x,b?.y??100,b?.z]
    if(![...p,...q].every(Number.isFinite)||p.some((v,i)=>v===q[i]))return reply(false,'Choose two opposite corners with space between them.')
    rest.push({name,lo:p.map((v,i)=>Math.min(v,q[i])),hi:p.map((v,i)=>Math.max(v,q[i]))})
  }
  l.areas=rest;bump(s);return reply(true,name+(a?' locked.':' unlocked.'))
}
export function setRights(s,who,name,allow){
  if(who!=='You'||!own(s.people,name)||name==='You'||typeof allow!=='boolean')return reply(false,'Only the host can set a resident’s building rights.')
  const l=locks(s);l.denied=l.denied.filter(n=>n!==name)
  if(!allow)l.denied.push(name)
  bump(s);return reply(true,name+(allow?' can build again.':' cannot edit the world now.'))
}
