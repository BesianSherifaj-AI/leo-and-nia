import {arenaSpace,siteAt,siteSurvey} from './arenaSite.js'
// Session history deliberately lives outside the JSON save. Each row holds only changed objects.
import {bounds,denied,immutable,reply,target,bump,position} from './locks.js'
import {bindForms,LIMIT,inside} from './forms.js'
import {reserved} from './grid.js'
import {land,cutsArena,arenaClear,bigExtent,onArena} from './places.js'
import {thingPlacement} from './indoorPlacement.js'
import {madeLimit} from './imports.js'
import {undoSession} from './block-history.js'
const WEEK=7*86400000, histories=new WeakMap(), clone=structuredClone
const slots=['held','heldLeft','belt','pocket','ride']
function history(s,who){
  if(!histories.has(s))histories.set(s,new Map())
  const h=histories.get(s)
  if(!h.has(who))h.set(who,{past:[],future:[],order:0})
  return h.get(who)
}
function remember(h,entry){
  entry.order=++h.order
  h.past.push(entry)
  if(h.past.length+h.future.length<=200)return
  let oldest=h.past,index=0
  for(const list of [h.past,h.future])for(const [i,step] of list.entries()){
    if(step.order<oldest[index].order){oldest=list;index=i}
  }
  oldest.splice(index,1)
}
export function canEdit(s,who,id){
  if(!who)return reply(false,'Choose an editor.')
  if(id==='arena'){
    if(s.practiceRoom)return reply(false,'The arena needs outdoor land.')
    if(!s.arenaSite&&who!=='You')return reply(false,'Only the host can place an absent arena.')
    if(s.arena?.match&&!['closed','ended'].includes(s.arena.match.phase))return reply(false,'Finish or cancel the match before moving the arena.')
    const why=denied(s,who,s.arenaSite&&arenaBox(s.arenaSite),id)
    return reply(!why,why||'The arena can move.')
  }
  if(immutable(s,id))return reply(false,'People, the Egg, fixed furniture and landmarks stay locked.')
  const t=target(s,id)
  if(!t)return reply(false,'There is no object called '+id+'.')
  const why=denied(s,who,bounds(s,t),id)
  if(why)return reply(false,why)
  if(t.rider||s.items?.[id]?.hidden||Object.values(s.people||{}).some(p=>slots.some(k=>p[k]===id)))
    return reply(false,'Put it down, take it out of storage or get off first.')
  return reply(true,'You can edit '+id+'.')
}
export function bin(s,now=Date.now()){
  if(!s.bin)return []
  if(s.bin.some(e=>e.until<=now)){s.bin=s.bin.filter(e=>e.until>now);bump(s)}
  return s.bin
}
function read(s,id){
  const obj=target(s,id)
  return obj?{obj,item:s.items?.[id],device:s.work?.devices?.[id],form:s.forms?.includes(obj)||false}:null
}
const identical=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function equal(now,then){
  if(now&&then&&identical(now.obj,then.obj)&&identical(now.item,then.item))return true
  if(!now&&!then)return true
  // A loose object settles vertically after the host lets go. Keep horizontal motion,
  // ownership, a different edit, new contents and storage as real conflicts.
  if(!now?.item||!then?.item||!identical(now.obj,then.obj)||now.item.y>then.item.y+.0001)return false
  const horizontal=({y,vy,...rest})=>rest
  return identical(horizontal(now.item),horizontal(then.item))
}
function validate(s,who,next,rows,reverse){
  const {obj:t,form,item}=next,p=item||t
  if(![p.x,p.z,p.y??0].every(Number.isFinite)||Math.hypot(p.x,p.z)>land.edge||p.y>40||p.y<0)return 'Stay within the land and 0 to 40 m high.'
  if(form){
    if([t.w,t.h,t.d].some(v=>v<.04||v>24||!Number.isFinite(v)))return 'Each dimension must be 0.04 to 24 m.'
    try{bindForms(s,[t])}catch(e){return e.message}
    for(const [n,q] of Object.entries(s.people||{}))if(!q.away&&[.25,.8,1.4].some(y=>inside(t,q.x,(q.y||0)+y,q.z,.17)))return n+' is standing there.'
  }
  const box=bounds({items:item?{[t.id]:item}:{}},t)
  if(form&&cutsArena(s,box)||t.big&&onArena(s,p.x,p.z,bigExtent(t)))return arenaSpace(s,box.hi[0]-box.lo[0],box.hi[2]-box.lo[2])
  if(!form||Math.hypot(...[0,2].map(i=>Math.max(0,box.lo[i],-box.hi[i])))<land.shell)
    return thingPlacement(s,who,next,box,rows,reverse)
  if(form&&s.grid&&s.world){
    const closed=reserved(s,Math.floor(t.x*2),Math.floor(t.z*2))
    if(closed&&!(closed==='the pond'&&t.role==='bridge'&&box.lo[1]>=.08)&&!(closed==='a tree'&&box.lo[1]>=3.5))return 'Leave '+closed+' clear.'
  }
  return denied(s,who,box,t.id)
}
const arenaBox=({x,z})=>({lo:[x-arenaClear,0,z-arenaClear],hi:[x+arenaClear,7,z+arenaClear]})
function applyArena(s,who,row,reverse){
  const can=canEdit(s,who,'arena')
  if(!can.ok)return can
  const [before,next]=reverse?[row.to,row.from]:[row.from,row.to]
  if(!identical(before,s.arenaSite))return reply(false,'The arena moved since that edit.')
  if(next){
    const why=denied(s,who,arenaBox(next),'arena')
    if(why)return reply(false,why)
    if(!siteSurvey(s).fits(next.x,next.z))return reply(false,'Choose clear ground with an 11.3 m radius and a walk from the door.')
  }
  s.arenaSite=clone(next);s.heavy=(s.heavy||0)+1;bump(s)
  return reply(true,next?'Arena moved to '+next.x+', '+next.z+' m.':'Arena placement undone.',{id:'arena',ids:['arena']})
}
function apply(s,who,rows,reverse=false){
  if(rows[0]?.id==='arena')return applyArena(s,who,rows[0],reverse)
  let forms=0
  bin(s)
  for(const r of rows){
    const [before,after]=reverse?[r.to,r.from]:[r.from,r.to],now=read(s,r.id)
    if(immutable(s,r.id))return reply(false,'That ID is now protected.')
    if(!equal(now,before))return reply(false,r.id+' has changed since that edit. Nothing moved.')
    if(now){const a=canEdit(s,who,r.id);if(!a.ok)return a}
    if(after){
      const why=validate(s,who,after,rows,reverse);if(why)return reply(false,why)
      if(!now&&r.trash&&!s.bin?.some(e=>e.id===r.id&&e.until===r.trash.until))return reply(false,'This entry is no longer in the bin.')
    }
    forms+=Number(!!after?.form)-Number(!!before?.form)
  }
  if((s.forms?.length||0)+forms>LIMIT)return reply(false,'There is no room for this many forms.')
  if(rows.some(r=>r.from?.obj.made||r.to?.obj.made)){
    const changed=new Set(rows.map(r=>r.id)),kept=(s.things||[]).filter(t=>!changed.has(t.id))
    const why=madeLimit(kept,rows.map(r=>(reverse?r.from:r.to)?.obj).filter(Boolean))
    if(why)return reply(false,why)
  }
  for(const r of rows){
    const next=clone(reverse?r.from:r.to),form=(r.from||r.to).form
    const list=form?(s.forms??=[]):(s.things??=[]),i=list.findIndex(t=>t.id===r.id)
    if(i>=0)list.splice(i,1,...(next?[next.obj]:[]))
    else if(next)list.push(next.obj)
    if(next?.item)(s.items??={})[r.id]=next.item
    else if(s.items)delete s.items[r.id]
    if(s.work?.devices){
      if(!next)delete s.work.devices[r.id]
      else if(next.device&&!s.work.devices[r.id])s.work.devices[r.id]=next.device
    }
    const rev=form?'formRev':'thingRev';s[rev]=(s[rev]||0)+1
    if(r.trash){
      if(next)s.bin=s.bin.filter(e=>e.id!==r.id)
      else {r.trash.until=Date.now()+WEEK;(s.bin??=[]).push(clone(r.trash))}
    }
  }
  if(s.work?.devices)for(const r of rows){
    const d=s.work.devices[r.id];if(d)s.work.devices[r.id]={...d,body:{},pose:{}}
  }
  bump(s);return reply(true,'Changed '+rows.length+' object(s).',{ids:rows.map(r=>r.id),id:rows[0].id})
}
function commit(s,who,rows,label){
  const a=apply(s,who,rows)
  if(a.ok){const h=history(s,who);rows.label=label;h.future=h.future.filter(entry=>entry.draft);remember(h,rows)}
  return a
}
export function recordDraft(s,who,editor,before,after,label,client,field,edit){
  if(typeof editor!=='string'||!editor||!before||!after||typeof before!=='object'||typeof after!=='object')return reply(false,'Invalid draft change.')
  if(identical(before,after))return reply(true,'Draft unchanged.')
  const h=history(s,who),last=h.past.at(-1)
  h.future=h.future.filter(entry=>!entry.draft||entry.editor!==editor||entry.client!==client)
  if(field&&Number.isSafeInteger(edit)&&last?.draft&&last.editor===editor&&last.client===client&&last.field===field&&last.edit===edit&&identical(last.after,before)){
    if(identical(last.before,after))h.past.pop()
    else last.after=clone(after)
  }else remember(h,{draft:true,editor,client,before:clone(before),after:clone(after),label,field,edit})
  return reply(true,'Draft changed.')
}
export function closeDraft(s,who,editor,client){
  const h=histories.get(s)?.get(who)
  if(h)for(const side of ['past','future'])h[side]=h[side].filter(entry=>!entry.draft||entry.client!==client||editor&&entry.editor!==editor)
  return reply(true,'Draft history closed.')
}
function replay(s,who,reverse,editor,client){
  const {past,future}=history(s,who),[from,to]=reverse?[past,future]:[future,past]
  const i=from.findLastIndex(entry=>!entry.draft||entry.editor===editor&&entry.client===client)
  if(i<0)return reply(false,'Nothing to '+(reverse?'undo':'redo'),who==='You'?{hint:undoSession}:{})
  const entry=from[i]
  if(entry.draft){
    from.splice(i,1);to.push(entry)
    return reply(true,reverse?(entry.label==='wall'?'Removed the draft wall':'Undid: draft '+entry.label):'Redid: draft '+entry.label,{editor:entry.editor,draft:clone(reverse?entry.before:entry.after)})
  }
  const a=apply(s,who,entry,reverse)
  if(!a.ok&&a.text.includes('no longer in the bin'))from.splice(i,1)
  if(a.ok){const [rows]=from.splice(i,1);to.push(rows)
    if(rows.make){const site=s.grid.makes.find(m=>m.id===rows.make);if(site){site.done=!reverse;site.undone=reverse;s.heavy++}}
    const name=rows.label||(rows.make?'building':rows[0]?.id==='arena'?'arena':rows.length===1?(rows[0]?.id||'object'):'objects')
    a.text=(reverse?'Undid: ':'Redid: ')+name}
  return a
}
export const undo=(s,who,editor,client)=>replay(s,who,true,editor,client)
export const redo=(s,who,editor,client)=>replay(s,who,false,editor,client)
export function restoreThing(s,who,id){
  const e=bin(s).find(t=>t.id===id)
  if(!e)return reply(false,'That object is no longer in the seven-day bin.')
  if(who!=='You'&&who!==e.by)return reply(false,'Ask the host or the person who removed it.')
  const r=commit(s,who,[{id,from:null,to:clone(e.data),trash:clone(e)}])
  if(r.ok)r.text='Restored '+id+'.'
  return r
}
// Positions in metres, yaw and tilt in radians like the simulation, size is a uniform multiplier.
export function editThings(s,who,ops){
  if(!Array.isArray(ops)||!ops.length||new Set(ops.map(o=>o?.id)).size!==ops.length)return reply(false,'Select different objects first.')
  if(ops.some(o=>o?.id==='arena')){
    const {what='move',at={}}=ops[0]||{}
    if(ops.length!==1||what!=='move'||!at||at.y||at.tilt||at.size!=null&&at.size!==1)
      return reply(false,'Move the arena by itself on the ground at its original size.')
    const {x=s.arenaSite?.x,z=s.arenaSite?.z,yaw}=at
    if(![x,z,yaw??0].every(Number.isFinite))return reply(false,'Use finite ground coordinates.')
    const to=siteAt(x,z,yaw)
    return commit(s,who,[{id:'arena',from:clone(s.arenaSite),to}],'move arena')
  }
  const rows=[]
  for(const op of ops){
    const {id,what='move'}=op||{},at={...op?.at},a=canEdit(s,who,id)
    if(!a.ok)return a
    const from=clone(read(s,id)),to=clone(from),t=to.obj
    if(what==='remove'){
      rows.push({id,from,to:null,trash:{id,by:who,until:Date.now()+WEEK,data:from}});continue
    }
    if(!['copy','move','group'].includes(what)||!at||typeof at!=='object')return reply(false,'Choose move, copy, group or remove.')
    if(what==='copy'){
      if(t.indicatorKit||t.indicatorPart)return reply(false,'Counted indicator parts cannot be copied.')
      delete t.printJob // A copy did not come off the tray.
      if(to.device)Object.assign(to.device,{body:{},pose:{},controls:{},signals:{},faults:[]})
      const key=to.form?'formId':'thingId',prefix=to.form?'f':'t'
      do{t.id=prefix+(s[key]=(s[key]||0)+1)}while(target(s,t.id)||s.bin?.some(e=>e.id===t.id))
      t.by=who;delete t.make;delete t.group
      if(!to.form){t.on=false;t.rider=null}
      if(at.x===undefined)at.x=position(s,from.obj).x+1
    }
    if(what==='group')t.group=String(op.group||'').slice(0,64)
    else{
      for(const k of ['x','y','z','yaw','tilt','size'])if(at[k]!==undefined&&!Number.isFinite(at[k]))return reply(false,'Use a finite number for '+k+'.')
      const scale=at.size??1
      if(scale<=0||scale>100)return reply(false,'Use a positive scale up to 100.')
      for(const k of ['x','y','z'])if(at[k]!==undefined){
        t[k]=at[k];if(to.item)to.item[k]=at[k]
      }
      if(to.form){
        for(const k of ['w','h','d'])t[k]*=scale
        if(at.yaw!==undefined)t.turn=at.yaw*180/Math.PI%360
        if(at.tilt!==undefined)t.tilt=at.tilt*180/Math.PI%360
      }else{
        if(at.yaw!==undefined)t.yaw=at.yaw%(Math.PI*2)
        if(at.tilt!==undefined)t.tilt=at.tilt%(Math.PI*2)
        if(scale!==1){t.editScale=(t.editScale||1)*scale;if(t.editScale<.05||t.editScale>20)return reply(false,'Keep scale between 0.05 and 20.');if(t.big)t.big*=scale}
        if(t.made&&to.item){
          const zoom=t.editScale||1,[x,y,z]=t.half.map(v=>v*zoom)
          const a=Math.abs(Math.cos(t.yaw||0)),b=Math.abs(Math.sin(t.yaw||0)),c=Math.abs(Math.cos(t.tilt||0)),d=Math.abs(Math.sin(t.tilt||0))
          to.item.half=[a*x+b*(d*y+c*z),c*y+d*z,b*x+a*(d*y+c*z)]
          to.item.kg=t.kg*zoom**(t.made.kind==='mesh'&&t.made.volume==null?2:3)
          if(at.y===undefined)to.item.y+=to.item.half[1]-from.item.half[1]
        }
        if(to.item)Object.assign(to.item,{vx:0,vy:0,vz:0})
        if(!('speedMps' in t))t.v=0
        if('speedMps' in t)t.speedMps=0
      }
    }
    rows.push({id:t.id,from:what==='copy'?null:from,to})
  }
  return commit(s,who,rows,ops.length===1?(ops[0].what||'move')+' '+ops[0].id:'edit objects')
}
export const moveThing=(s,who,id,at)=>editThings(s,who,[{id,at}])
export const copyThing=(s,who,id,at={})=>editThings(s,who,[{id,what:'copy',at:{...at}}])
export const removeThing=(s,who,id)=>editThings(s,who,[{id,what:'remove'}])
// Terrain strokes are real walkable forms. One stroke is one history entry.
export function addStroke(s,who,forms){
  if(who!=='You'||!forms.length||forms.length>120)return reply(false,'Use a host brush stroke of 1 to 120 dabs.')
  const rows=forms.map(f=>{
    let id
    do{id='f'+(s.formId=(s.formId||0)+1)}while(target(s,id)||s.bin?.some(e=>e.id===id))
    return {id,from:null,to:{obj:{...f,id,by:who},form:true}}
  })
  return commit(s,who,rows,'terrain brush')
}
// A completed print is a single reversible edit. Never capture pre-existing neighbours.
export function rememberBuild(s,who,make){
  const rows=(s.forms||[]).filter(f=>f.make===make).map(f=>({id:f.id,from:null,to:clone(read(s,f.id))}))
  if(!rows.length)return
  const h=history(s,who);rows.make=make;h.future=h.future.filter(entry=>entry.draft);remember(h,rows)
}
