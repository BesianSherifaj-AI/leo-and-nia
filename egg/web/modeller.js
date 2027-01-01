import {openDesk} from './deskstate.js'
import {activeDesk,withDesk} from './deskstations.js'
import {resolve,saveAsset} from './shelf.js'
import {printerCommand} from './printer.js'
import {runModel} from './modellerRun.js'
import {importPrintSTL} from './modellerIO.js'
import {lookup} from './material-data.js'
import {fail,num,vec} from './modellerMesh.js'
import {count} from './modellerProfiles.js'
import {modelInk,modelSprite} from './modellerStamp.js'
const locks=new WeakMap(),copy=x=>JSON.parse(JSON.stringify(x))
const fresh=()=>({name:'Untitled',source:'',strokes:[],inputs:[],base:null})
const drafts=s=>s.modelDrafts??={}
function draft(s,by){
  const all=drafts(s)
  if(!Object.hasOwn(all,by))Object.defineProperty(all,by,{value:{edit:fresh(),undo:[],redo:[],rev:0},enumerable:true,writable:true})
  return all[by]
}
export function modelDoc(s,by){
  const d=draft(s,by),{inputs,...edit}=d.edit
  const library=Object.values(s.work?.shelf||{}).filter(q=>q.data?.model).map(({ref,name,by,parent})=>({ref,name,by,parent}))
  return {...edit,failedSource:d.failedSource,model:d.model,rev:d.rev,by,undo:d.undo.length,redo:d.redo.length,library,notice:d.notice||'',view:d.view||{}}
}
export function openModel(s,by){
  const doc=modelDoc(s,by)
  return openDesk(s,'model',doc,by,doc.name)
}
function history(list,edit){
  const next=[...list,edit].slice(-20)
  while(next.length>1&&JSON.stringify(next).length>180000)next.shift()
  return next
}
function sourceFor(parts,ref){
  return parts.map((p,i)=>'show(use('+JSON.stringify(ref)+', '+i+'), '+JSON.stringify(p.name)+')').join('\n')
}
function importedEdit(parts,name){
  if(!Array.isArray(parts)||!parts.length||parts.length>96||JSON.stringify(parts).length>290000)fail('Invalid or oversized import.')
  return {...fresh(),inputs:parts,source:sourceFor(parts,'import'),name:String(name||'Imported').slice(0,40)}
}
function checkModelSize(model){
  if(model&&JSON.stringify(model).length>330000)fail('Too much mesh data. Reduce detail or part count.')
}
// A seated Linux transfer supplies only STL bytes. Keep the author's open draft intact.
export async function printSTL(s,by,file,step,check){
  if(step.size!=null)fail('Omit size. The printer uses the STL millimetres.')
  const material=String(step.material??'pla').toLowerCase()
  if(!['pla','abs','petg'].includes(material))fail('Choose PLA, ABS or PETG for the printer.')
  const edit=importedEdit(importPrintSTL(file.stl,material),step.name||file.name)
  const {source,inputs,name}=edit
  const model=await runModel({source,inputs,materials:{[material]:lookup(material)}})
  check()
  checkModelSize(model)
  // Stage the shelf entry until the live printer accepts the size and stock reservation.
  const staged={...s,work:{...s.work}}
  const asset=saveAsset(staged,by,{name,kind:'solid',data:{nodes:[],model,edit,stlMM:true}})
  const text=printerCommand(staged,by,{op:'print',kind:'solid',name:asset.ref})
  if(text.startsWith('Cannot '))fail(text)
  s.work.shelf=staged.work.shelf;s.work.next=staged.work.next;s.work.rev++
  return 'Saved '+asset.ref+' in '+material.toUpperCase()+'. '+text
}
function available(s){
  return Object.fromEntries(Object.values(s.work?.shelf||{}).filter(a=>a.data?.model).map(a=>[a.ref,a.data.model]))
}
export function modelBusy(s,by){return !!locks.get(s)?.has(by)}
export async function modelCommand(s,by,cmd,run=runModel){
  const d=draft(s,by)
  let active=locks.get(s)
  if(!active){active=new Set();locks.set(s,active)}
  if(active.has(by))return {ok:false,text:'Model is still checking your last edit.'}
  active.add(by)
  const result=(ok,text)=>{
    if(s.modelDrafts?.[by]===d){
      d.notice=String(text).slice(0,540)
      withDesk(s,pc,()=>{
        if(!s.desk||s.desk.app==='model'&&s.desk.by===by||s.desk===desk)openModel(s,by)
      })
    }
    return {ok,text}
  }
  const desk=s.desk,pc=activeDesk(s)
  try{
    const {op}=cmd,edit=d.edit,ref=saved(s,cmd.ref)
    if(cmd.rev!=null&&cmd.rev!==d.rev)fail('Draft changed. Reopen Model before editing.')
    if(op==='inspect'||op==='open')return result(true,d.model?.text||'Empty Model. Create a shape, draw or open a version.')
    if(op==='view'){
      const {az,el,zoom,layer}=cmd
      d.view={az:num(az,-3600,3600),el:num(el,-90,90),zoom:num(zoom,.25,8),layer:count(layer??0,0,95)}
      return result(true,'View updated.')
    }
    if(op==='save'){
      if(!d.model)fail('Build a model first.')
      const name=String(cmd.name||edit.name).trim()
      const asset=saveAsset(s,by,{name,kind:'solid',base:edit.base,data:{nodes:[],model:d.model,edit:{...edit,name}}})
      s.work.rev++;d.changed=false;d.edit={...edit,name,base:asset.ref};d.rev++
      return result(true,'Saved '+asset.ref+' · '+name+(asset.parent?' from '+asset.parent:'')+'. Everyone can open a copy.')
    }
    if(op==='stamp'){
      const id=ref||edit.base,sprite=modelSprite(s,id),a=resolve(s,id)
      if(s.album.length>=120)fail('Album is full. Free a page first.')
      s.album.push({id:++s.serial,title:a.name,by,at:Math.round(s.time),ask:null,lines:modelInk(sprite),modelRef:id})
      s.heavy++
      return result(true,'Added a transparent print of '+id+' to the album.')
    }
    if(op==='give'){
      const q=resolve(s,ref||edit.base)
      if(!q.data.model||!Object.hasOwn(s.people,cmd.to))fail('Choose a saved Model and a resident.')
      const inbox=s.modelGifts??={}
      inbox[cmd.to]=[...(inbox[cmd.to]||[]),{ref:q.ref,by}].slice(-16)
      return result(true,'Shared '+q.ref+' with '+cmd.to+'. Their draft is unchanged.')
    }
    if(op==='print'){
      const id=ref||edit.base
      if(!id||!ref&&d.changed)fail('Save the current version before printing it.')
      if(!resolve(s,id).data.model)fail('Choose a Model version.')
      const text=printerCommand(s,by,{op:'print',kind:'solid',name:id,size:cmd.size,x:cmd.x,z:cmd.z})
      return result(!text.startsWith('Cannot '),text)
    }
    let next={...edit},undo=history(d.undo,edit),redo=[]
    if(op==='new')next=fresh()
    else if(op==='undo'||op==='redo'){
      const list=d[op]
      if(!list.length)fail('Nothing to '+op+'.')
      next=list.at(-1)
      if(op==='undo'){undo=list.slice(0,-1);redo=history(d.redo,edit)}
      else redo=list.slice(0,-1)
    }else if(op==='load'||op==='unpack'||op==='combine'){
      const a=resolve(s,ref)
      if(!a.data.model)fail('Choose a saved Model version.')
      if(op==='load')next={...copy(a.data.edit),base:ref}
      else{
        const fragment=sourceFor(a.data.model.parts,ref)
        next=op==='unpack'?{...fresh(),source:fragment,base:ref,name:a.name}:{...edit,source:edit.source+'\ncapture()\n'+fragment}
      }
    }else if(op==='import'){
      if(by!=='You')fail('Only the host can import a file.')
      next=importedEdit(cmd.parts,cmd.name)
    }else if(op==='build'){
      if(typeof cmd.source!=='string'||!cmd.source.trim())fail('Give Model some code.')
      next.source=cmd.source
      if(cmd.clearStrokes)next.strokes=[]
      if(cmd.name)next.name=String(cmd.name).slice(0,40)
    }else if(op==='layer'){
      const index=count(cmd.index,0,d.model.parts.length-1)
      const label=String(cmd.label||'').trim(),material=String(cmd.material||'').trim()
      if(!label||!material||label.length>48||material.length>48)fail('Give a layer name and finish of 1–48 letters.')
      const move=vec(cmd.move||[0,0,0])
      next.source+='\nlayer('+index+', '+JSON.stringify(label)+', '+JSON.stringify(material)+', '+JSON.stringify(move)+')'
      next.strokes=edit.strokes.map(q=>q.part===index?{...q,at:q.at.map((v,i)=>v+move[i])}:q)
    }else if(op==='draw'){
      count(cmd.points?.length,3,128)
      const points=cmd.points.map(p=>vec(p,2))
      next.source+='\ncapture()\nshow(extrude('+JSON.stringify(points)+', '+num(cmd.depth,.01,2400)+'), "Outline")'
    }else if(op==='brush'){
      const {mode,at,r,power,part}=cmd
      if(!d.model)fail('Choose a model first.')
      next.strokes=[...edit.strokes,{mode,at:vec(at),r:num(r,.001,2400),power:num(power??.4,-1,1),part:count(part,0,d.model.parts.length-1)}]
    }else fail('Unknown Model action.')
    const model=next.source?await run({source:next.source,inputs:next.inputs,strokes:next.strokes,library:available(s),materials:s.materials||{},resolveMaterials:!!s.materials}):null
    if(s.modelDrafts?.[by]!==d)fail('The draft was closed during the build.')
    checkModelSize(model)
    d.edit=next;d.model=model;d.undo=undo;d.redo=redo;d.rev++;delete d.failedSource
    // The very same shape once more is still the saved one.
    if(op!=='build'||next.source!==edit.source||next.strokes!==edit.strokes)d.changed=op!=='load'
    return result(true,model?.text||'Empty Model.')
  }catch(e){
    if(cmd?.op==='build'&&typeof cmd.source==='string'&&cmd.source.length<=16000&&(!cmd.rev||cmd.rev===d.rev))d.failedSource=cmd.source
    return result(false,String(e.message||e))
  }
  finally{active.delete(by)}
}
// A saved object is found by its library id, or by the name it was given. The newest one of that name counts.
function saved(s,ref){
  const shelf=s.work?.shelf
  if(!ref||!shelf||Object.hasOwn(shelf,ref))return ref
  const word=String(ref).trim().toLowerCase()
  return Object.values(shelf).findLast(a=>a.data?.model&&(a.ref.toLowerCase()===word||a.name.toLowerCase()===word))?.ref||ref
}
export function modelTurn(s,n,a,r){
  const op=r.do.slice(6)
  let cmd={op,ref:r.name}
  try{
    if(op==='build')cmd={op,source:r.program,name:r.name}
    if(op==='save')cmd={op,name:r.name}
    if(op==='give')cmd={op,to:r.name}
    if(['draw','brush','print','view','layer'].includes(op)&&r.program&&(op!=='print'||!r.name||/^\s*\{/.test(r.program)))cmd={...JSON.parse(r.program),op,ref:r.name}
  }catch{a.computerError='Model needs a JSON object for '+op+'.';a.log.push(a.computerError);return}
  modelCommand(s,n,cmd).then(({ok,text})=>{
    const d=s.modelDrafts?.[n]
    // Whoever looks at a finished draft again and again does not know that it is still unsaved.
    if(ok&&d?.model&&d.changed&&['build','inspect','undo','redo','layer','draw','brush','combine'].includes(op))
      text+=' Not saved yet. {"do":"model save","name":"NAME"} keeps it, then {"do":"model print","name":"NAME"} makes the real thing.'
    else if(ok&&op==='save')text+=' {"do":"model print","name":'+JSON.stringify(r.name||d?.edit?.name||'NAME')+'} makes the real thing.'
    a.told=text;a.log=[...a.log,text].slice(-5);a.computerError=ok?'':text
  })
}
export function modelContext(s,n){
  const d=modelDoc(s,n)
  return {draft:(d.failedSource??d.source).slice(0,6000),failed:d.failedSource!=null,version:d.base,summary:d.model?.text,notice:d.notice,layers:d.model?.parts.map(p=>p.name),
    library:d.library.slice(-32).map(a=>({id:a.ref,title:a.name,by:a.by})),gifts:s.modelGifts?.[n]||[]}
}
