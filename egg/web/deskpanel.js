import {msg} from './lang.js'
import {localizeDeskglance} from './deskglance.js'
import {createDesktop,apps} from './desktop.js'
import {help,musicHelp} from './deskshell.js'
import {h,row,group,button,text} from './ui.js'
import {eggDesk} from './deskstations.js'
import {importParts} from './studiowire.js'

// Program commands have four arguments. The other apps take one command each.
export function deskSender(room,pc){
  return (kind,...args)=>{
    if(kind==='program')return room.send(kind,args[0],args[1],args[2],args[3],pc)
    if(kind==='modelEdit'&&args[0]?.op==='import'){
      const {name,parts}=args[0]
      return importParts((...chunk)=>room.send(...chunk,pc),name||'Imported',parts)
    }
    if(['modelEdit','blockKit','music','workshop'].includes(kind))return room.send(kind,args[0],pc)
    return room.send(kind,...args)
  }
}

export function computerPanel(c,room,editor,open,pc='leo'){
  const canvas=h('canvas',{tabindex:'0','aria-label':msg('Computer desktop. Focus to play. Escape releases the keys.'),
    style:{width:'100%',display:'block','aspect-ratio':'16 / 9','object-fit':'contain','touch-action':'none',background:'#0c1520'}})
  const read=()=>eggDesk(room.s,pc),snapshot=()=>{
    if(pc==='leo')return room.s
    const {desk,screen,monitor,displayLink,work}=read()
    return {...room.s,desk,screen,monitor,displayLink,work}
  }
  const desktop=createDesktop(canvas),send=deskSender(room,pc)
  const note=h('p.note',{role:'status'}),source=()=>read().screen?.program||''
  const keys=new Set()
  let pointerHeld=false
  const input=(kind,op,event,...rest)=>{
    const sent=send(kind,op,event,...rest)
    if(sent!==false&&kind==='program'&&op==='input'){
      if(event.type==='key'){if(event.down)keys.add(event.key);else keys.delete(event.key)}
      if(event.type==='pointer')pointerHeld=event.down
    }
    return sent
  }
  const release=()=>{
    keys.clear();pointerHeld=false
    return send('program','input',{type:'release'})
  }
  let moving=0,pressed=false
  function event(e){
    if(e.type==='pointermove'&&(performance.now()<moving||!pressed&&document.activeElement!==canvas))return
    if(e.type==='pointermove')moving=performance.now()+33
    if(e.type==='pointerdown'){canvas.focus();canvas.setPointerCapture(e.pointerId);pressed=true}
    if(e.type==='pointercancel'){release();pressed=false;return}
    const r=canvas.getBoundingClientRect(),k=Math.min(r.width/1920,r.height/1080)
    const x=(e.clientX-r.left-r.width/2)/k+960,y=(e.clientY-r.top-r.height/2)/k+540
    if(e.type==='pointerup'&&pressed){pressed=false;if(y>=1008||y<0)release()}
    if(e.type==='wheel')e.preventDefault()
    desktop.input({x,y,type:e.type,buttons:e.buttons,down:!!e.buttons,deltaY:e.deltaY},input)
    if(e.type!=='pointermove')desktop.update(snapshot())
  }
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','wheel'])canvas.addEventListener(type,event,{passive:false})
  canvas.onblur=e=>{
    if((keys.size||pointerHeld)||!e?.relatedTarget?.closest('#observer,.observer-master'))release()
  }
  canvas.onkeydown=canvas.onkeyup=e=>{
    if(desktop.app==='model'&&(e.key==='Escape'||e.ctrlKey&&e.key==='z')){e.preventDefault();desktop.input({key:e.key,type:e.type,ctrlKey:e.ctrlKey},input);return}
    if(e.key==='Escape'&&!desktop.menu){canvas.blur();return}
    if(e.altKey||e.key==='Tab')return
    if(e.ctrlKey||e.metaKey){
      if(e.type==='keydown'&&['c','v'].includes(e.key.toLowerCase())&&['text','code','table','notes','wiki','diary','slides','database','maker'].includes(desktop.app)){
        send('program','app',e.key.toLowerCase()==='c'?'/copy':'/paste',desktop.app)
        e.preventDefault()
      }
      return
    }
    e.preventDefault();e.stopPropagation()
    if(!desktop.menu&&desktop.app!=='games'&&e.type==='keydown'&&e.key.length===1){
      body.focus();body.value+=e.key;return
    }
    if(!e.repeat||desktop.menu)desktop.input({key:e.key,type:e.type},input)
    desktop.update(snapshot())
  }
  const pick=h('select',{'aria-label':msg('Application')},...apps().map(a=>h('option',{value:a.id},msg(a.title))))
  const body=h('textarea',{rows:3,placeholder:msg('Action in this app. Enter to send, Shift + Enter for a new line.'),'aria-label':msg('Computer action'),maxLength:32400})
  const hints=h('p.note'),recipient=h('select',{'aria-label':msg('Give a file to')})
  const submit=()=>{if(body.value){send('program','app',body.value,desktop.app);body.value='';canvas.focus()}}
  body.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();submit()}}
  const upload=h('input',{type:'file',accept:'.txt,.md,.csv,.py,.json,.tsv','aria-label':msg('Choose a text file')})
  const uploadStatus=h('p.note.upload-status',{role:'status'},msg('No file chosen'))
  upload.onchange=()=>{const name=upload.files[0]?.name||'';uploadStatus.title=name;text(uploadStatus,name||msg('No file chosen'))}
  async function handoff(file){
    if(!file||file.size>128000||!/\.(txt|md|csv|py|json|tsv)$/i.test(file.name))return text(note,msg('Choose a text, Python, Markdown, CSV, TSV or JSON file up to 32,000 characters.'))
    try{
      const to=recipient.value,body=await file.text()
      if(body.length>32000||body.includes('\0')||body.includes('\ufffd'))throw Error(msg('Use UTF-8 text up to 32,000 characters.'))
      send('program','app',{kind:'handoff',to,name:file.name,text:body},'files')
      text(note,msg('Requested handoff to {name}.',{name:to}))
    }catch(e){text(note,msg(e.message))}
  }
  canvas.ondragover=e=>e.preventDefault()
  canvas.ondrop=e=>{e.preventDefault();handoff(e.dataTransfer.files[0])}
  const displays=h('select',{'aria-label':msg('Built display')})
  let last,frame=0,people='',seen,active
  c.onClose?.(()=>{if(frame){cancelAnimationFrame(frame);frame=0}})
  // Studio bindings refresh on slow host packets. Read fast snapshots during play.
  const animate=()=>{
    frame=0
    if(!canvas.isConnected)return
    const s=snapshot();desktop.update(s)
    if(!s.paused&&(s.monitor?.running||s.desk?.doc?.typing||s.work?.screen?.thing))frame=requestAnimationFrame(animate)
  }
  c.bind(()=>{
    desktop.update(snapshot())
    if(active!==desktop.app){active=desktop.app;pick.value=active;text(hints,active==='music'?musicHelp():msg(help[active]||'Choose an app or use the controls on the screen.'))}
    const names=Object.keys(room.s.people||{}).filter(n=>n!=='You')
    if(names.join()!==people){people=names.join();recipient.replaceChildren(...names.map(n=>h('option',{value:n},n)))}
    if(room.h?.ran&&room.h.ran!==seen&&(room.h.ran.pc||'leo')===pc){seen=room.h.ran;text(note,localizeDeskglance(seen.text||''))}
    if(!frame&&typeof requestAnimationFrame==='function')frame=requestAnimationFrame(animate)
    const screenIds=(room.s.things||[]).flatMap(t=>(t.parts||[]).filter(p=>p.kind==='screen'&&(room.s.gear?.[t.id]?.done??t.done)===t.parts.length).map(p=>t.id+'.'+p.id))
    if(last!==screenIds.join()){
      displays.replaceChildren(h('option',{value:'off'},msg('Off')),...screenIds.map(k=>h('option',{value:k},k)))
      last=screenIds.join()
    }
  })
  const play=()=>{
    const s=read()
    if(s.monitor?.running&&s.monitor.title===s.screen?.title)send('program','app','','games')
    else if(source()||editor.text)send('program','run',source()||editor.text,s.screen?.title||editor.name)
    else return text(note,msg('Open or write a program first.'))
    canvas.focus()
  }
  const copy=async()=>{
    try{await navigator.clipboard.writeText(source()||editor.text);text(note,msg('Code copied.'))}
    catch{text(note,msg('Clipboard unavailable. Open the code and select it in the editor.'))}
  }
  const save=()=>canvas.toBlob(blob=>{
    if(!blob)return text(note,msg('Picture unavailable.'))
    const a=h('a',{download:'desktop.png',href:URL.createObjectURL(blob)})
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  })
  return group(msg('{name} · Egg workspace',{name:pc==='nia'?'Nia':'Leo'}),canvas,
    row(button(msg('Play'),play,'main'),button(msg('Stop'),()=>send('program','stop')),button(msg('Full screen'),()=>canvas.requestFullscreen().then(()=>canvas.focus()).catch(e=>text(note,e.message)))),
    row(button(msg('Open'),()=>source()?open(source(),read().screen.title):text(note,msg('No source on screen.'))),button(msg('Copy code'),copy),button(msg('Save Egg picture'),save)),
    row(pick,button(msg('Show'),()=>send('program','app','',pick.value)),button(msg('Power on'),()=>send('program','app','power on','home'))),hints,body,
    row(button(msg('Send action'),submit,'main'),button(msg('Edit current'),()=>{body.value='write '+(desktop.app==='code'?source():read().desk?.doc?.text||'');body.focus()})),
    h('div.upload-row',null,recipient,upload,button(msg('Give file'),()=>handoff(upload.files[0])),uploadStatus),
    row(displays,button(msg('Link display'),()=>send('program','display','',displays.value)),button(msg('Previous version'),()=>{
      const old=room.h.files?.[editor.name]?.history?.at(-1)
      if(old)open(old.text,editor.name)
      else text(note,msg('No earlier saved version.'))
    })),note)
}
