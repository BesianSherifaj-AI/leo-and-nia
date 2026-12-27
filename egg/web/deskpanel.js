import {createDesktop,apps} from './desktop.js'
import {h,row,group,button,text} from './ui.js'

export function computerPanel(c,room,editor,open){
  const canvas=h('canvas',{tabindex:'0','aria-label':'Computer desktop. Focus to play. Escape releases the keys.',
    style:{width:'100%',display:'block','aspect-ratio':'16 / 9','object-fit':'contain','touch-action':'none',background:'#0c1520'}})
  const desktop=createDesktop(canvas),send=(...args)=>room.send(...args)
  const note=h('p.note',{role:'status'}),source=()=>room.s.screen?.program||''
  const release=()=>send('program','input',{type:'release'})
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
    desktop.input({x,y,type:e.type,buttons:e.buttons,down:!!e.buttons,deltaY:e.deltaY},send)
  }
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','wheel'])canvas.addEventListener(type,event,{passive:false})
  canvas.onblur=release
  canvas.onkeydown=canvas.onkeyup=e=>{
    if(desktop.app==='model'&&(e.key==='Escape'||e.ctrlKey&&e.key==='z')){e.preventDefault();desktop.input({key:e.key,type:e.type,ctrlKey:e.ctrlKey},send);return}
    if(e.key==='Escape'){canvas.blur();return}
    if(e.ctrlKey||e.metaKey||e.altKey||e.key==='Tab'||desktop.app!=='games')return
    e.preventDefault();e.stopPropagation()
    if(!e.repeat)desktop.input({key:e.key,type:e.type},send)
  }
  const pick=h('select',{'aria-label':'Application'},...apps().map(a=>h('option',{value:a.id},a.title)))
  const body=h('input',{placeholder:'Note or expression in x','aria-label':'Note or calculator expression',maxLength:3000})
  const displays=h('select',{'aria-label':'Built display'})
  let last,frame=0
  // Studio bindings refresh on slow host packets. Read fast snapshots during play.
  const animate=()=>{
    frame=0
    if(!canvas.isConnected)return
    desktop.update(room.s)
    if(!room.s.paused&&(room.s.monitor?.running||room.s.desk?.doc?.typing||room.s.work?.screen?.thing))frame=requestAnimationFrame(animate)
  }
  c.bind(()=>{
    desktop.update(room.s)
    if(!frame&&typeof requestAnimationFrame==='function')frame=requestAnimationFrame(animate)
    const screenIds=(room.s.things||[]).flatMap(t=>(t.parts||[]).filter(p=>p.kind==='screen'&&(room.s.gear?.[t.id]?.done??t.done)===t.parts.length).map(p=>t.id+'.'+p.id))
    if(last!==screenIds.join()){
      displays.replaceChildren(...['off',...screenIds].map(k=>h('option',{value:k},k)))
      last=screenIds.join()
    }
  })
  const play=()=>{
    if(room.s.monitor?.running&&room.s.monitor.title===room.s.screen?.title)send('program','app','','games')
    else if(source()||editor.text)send('program','run',source()||editor.text,room.s.screen?.title||editor.name)
    else return text(note,'Open or write a program first.')
    canvas.focus()
  }
  const copy=async()=>{
    try{await navigator.clipboard.writeText(source()||editor.text);text(note,'Code copied.')}
    catch{text(note,'Clipboard unavailable. Open the code and select it in the editor.')}
  }
  const save=()=>canvas.toBlob(blob=>{
    if(!blob)return text(note,'Picture unavailable.')
    const a=h('a',{download:'desktop.png',href:URL.createObjectURL(blob)})
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  })
  return group('Live desktop',canvas,
    row(button('Play',play,'main'),button('Stop',()=>send('program','stop')),button('Full screen',()=>canvas.requestFullscreen().then(()=>canvas.focus()).catch(e=>text(note,e.message)))),
    row(button('Open',()=>source()?open(source(),room.s.screen.title):text(note,'No source on screen.')),button('Copy code',copy),button('Save picture',save)),
    row(pick,button('Show',()=>send('program','app',body.value,pick.value))),body,
    row(displays,button('Link display',()=>send('program','display','',displays.value)),button('Previous version',()=>{
      const old=room.h.files?.[editor.name]?.history?.at(-1)
      if(old)open(old.text,editor.name)
      else text(note,'No earlier saved version.')
    })),note)
}
