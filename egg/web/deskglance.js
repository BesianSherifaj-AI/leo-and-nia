import {printerState,onBed} from './printer.js'
import {menu,help,musicHelp,shellDoc} from './deskshell.js'
import {leaf,parent} from './deskdrive.js'
import {fileIndex} from './deskedit.js'
import {writers} from './deskdocs.js'
import {cameras,inbox} from './deskdevices.js'
import {readings} from './apps/monitor.js'
import {mapDoc} from './apps/map.js'
import {worldLandmarks} from './places.js'
import {refusedSheet,untouched} from './workshop.js'
import {isMachine} from './circuits.js'
import {clockText,skyText,airTemperature} from './clock.js'
import {msg,t} from './lang.js'

// Names here are from the same account and the same collections as the window.
// Keep a long library or document from swallowing its commands.
export const brief=(text,n=100)=>text.length>n?text.slice(0,n-1)+'…':text
function list(rows){
  const names=rows.filter(Boolean)
  let shown=''
  for(const [i,name] of names.entries()){
    if(shown&&shown.length+name.length>115)return shown+' (+'+(names.length-i)+' more)'
    shown+=(shown?', ':'')+brief(String(name),145)
  }
  return shown||'none'
}
const named=items=>list(items.map(f=>f.name||f.title||f.ref||f.id))
const saved=rows=>'Saved: '+list(rows)+'.'
const preview=text=>brief(String(text||'').trim().replace(/\s+/g,' '),65)
export const games=s=>fileIndex(s).filter(f=>f.graphic).map(f=>f.name)
export const titles=(s,feeds)=>[...feeds,...(s.deskPhotos||[]),...(s.gallery||[]),...(s.album||[]),...(s.photos||[]),...(s.camera?.photos||[])].map(f=>f.title||f.name).filter(Boolean)
export const skyNow=s=>s.sky?clockText(s)+' · '+(s.sky.weather||'Weather unavailable')+' · '+airTemperature(s)+' °C. '+skyText(s):'No weather reading.'
export function flightRows(s){
  const rows=s.deskQueue??s.prints??(s.printer?[s.printer]:[])
  return rows.map(({name,id,by,done,i,total,layers,elapsed,seconds,progress})=>{
    const row={name,id,by,done:done??i,total}
    // A model flies as one object. Layer progress is separate from object count.
    if(layers&&seconds>0&&Number.isFinite(elapsed))row.progress=Math.floor(elapsed/seconds*layers)/layers
    else if(Number.isFinite(progress)&&(s.deskQueue||layers||!total))row.progress=progress
    return row
  })
}
const jobLabel=f=>(f.name||f.id||'Print')+(Number.isFinite(f.progress)?' '+Math.round(f.progress*100)+'%':
  Number.isFinite(f.done)?' '+f.done+'/'+(f.total??'?'):'')+(f.by?' by '+f.by:'')
export function printerDocument(s){
  let fabrication=s.fabrication??s.printerState
  if(!fabrication&&(s.grid?.fabricator||onBed(s))){
    const m=s.grid?.fabricator
    // The world owns the grid. Older saves may lack spool or queue arrays.
    fabrication=printerState({people:s.people,grid:{fabricator:{...m,queue:m?.queue??[],spools:m?.spools??[]}}})
  }
  if(fabrication?.tray){
    const {name,id,by,count}=fabrication.tray
    fabrication={...fabrication,tray:{name,id,by,count}}
  }
  return {flights:flightRows(s),fabrication}
}
const fabricationLabel=j=>{
  const pct=Number.isFinite(j.progress)?Math.round(Math.max(0,Math.min(1,j.progress))*100)+'%':null
  const left=Number.isFinite(j.remaining)?Math.ceil(Math.max(0,j.remaining))+' s left':null
  return (j.name||j.id||'Print')+(j.by?' by '+j.by:'')+(j.count>1?' ×'+j.count:'')+(j.paused?' paused':'')+(pct?' '+pct:'')+(left?' ('+left+')':'')
}
export function printerSummary(s){
  const {flights:rows,fabrication:state}=printerDocument(s)
  const flights=rows.map(jobLabel),queue=state?.queue||[],legacy=state?.legacy||null,tray=state?.tray||null
  const parts=[]
  if(tray)parts.push('Fabricator tray: '+fabricationLabel(tray)+'.')
  if(flights.length)parts.push('Flying printer: '+flights.join(', ')+'.')
  if(legacy)parts.push('Fabricator active: '+fabricationLabel(legacy)+'.')
  if(queue.length)parts.push('Fabricator queue: '+queue.map(fabricationLabel).join(', ')+'.')
  if(state&&Number.isFinite(state.reserve))parts.push('Fabricator reserve: '+state.reserve+' units.')
  return parts.join(' ')||'No pending jobs. Queue: none.'
}
export const jobs=printerSummary

// programInfo reads the open window summary even when no new app was opened.
export function refreshPrinterWindows(s){
  let summary
  for(const desk of [s.desk,s.pcs?.nia?.desk]){
    if(desk?.app!=='printer'||desk.ui?.off)continue
    summary??=printerSummary(s)
    desk.summary=summary
    if(desk.doc)desk.doc.summary=summary
  }
}

// Desk replies are also sent to the resident's model. Keep them English there;
// only the copy already being painted on the host's desk is localized here.
const hostLabels=[
  ['Windows:','Windows'],['Open:','Open'],['Files:','Files'],['Machines:','Machines'],['Radio:','Radio'],['Block:','Block'],
  ['People:','People:'],
  ['Saved designs:','Saved designs:'],['No design saved yet.','No design saved yet.'],
  ['Built:','Built:'],['No device or machine exists yet.','No device or machine exists yet.'],
  ['(unsaved)','(unsaved)'],
  ['Apps:','Apps:'],['Pinned:','Pinned:'],['Installed:','Installed:'],['Inbox:','Inbox:'],
  ['Programs:','Programs:'],['Also here:','Also here:'],['Last:','Last:'],
  ['Reminders:','Reminders:'],['Pictures:','Pictures:'],['On map:','On map:'],
  ['No calculation yet.','No calculation yet.'],
  ['No weather reading.','No weather reading.'],['No pending jobs.','No pending jobs.'],
  ['Saved:','Saved:'],['running','running'],['stopped','stopped'],
  ['Screen','Screen'],['down','down'],['quiet {state}','quiet {state}'],['{count} strokes.','{count} strokes.'],
  ['Refused sheet ({count} lines):','Refused sheet ({count} lines):'],['{name} open in Code.','{name} open in Code.'],
  ['Showing {name}.','Showing {name}.'],['Weather unavailable','Weather unavailable']
]
export const deskglanceHostKeys=hostLabels.map(([,key])=>key)
const musicReplies=[msg('Nothing is playing'),msg('No such Music action.'),msg('This is private. Shared publishing is unavailable.'),
  msg('Paused at the start: this player cannot hold its place yet. Play will start from the beginning.'),
  msg('Playback stopped. The recording is still open.'),msg('Left the performance. The other players are still playing.'),
  msg('Music could not read the score. Open or write a part and try again.'),msg('Write or open a part first.')]
export function localizeDeskglance(value){
  let text=String(value??'')
  const stopped=/^Stopped the performance by (.+)\. It cannot be resumed from here\.$/.exec(text)
  if(stopped)return String(msg('Stopped the performance by {player}. It cannot be resumed from here.',{player:stopped[1]}))
  const reply=musicReplies.find(q=>text===q.english||text.startsWith(q.english+' Open:'))
  if(reply)text=String(reply)+text.slice(reply.english.length)
  const hint=musicHelp()
  if(text.endsWith(hint.english))text=text.slice(0,-hint.english.length)+hint
  for(const [needle,key] of hostLabels){
    if(['Screen','down','running','stopped'].includes(needle))text=text.replace(new RegExp('\\b'+needle+'\\b','g'),t(key))
    else text=text.replaceAll(needle,t(key))
  }
  for(const key of ['Forest','Ocean','Dusk','Overview','Notes','Alerts'])text=text.replaceAll(key,t(key))
  text=text.replace(/Refused sheet \((\d+) lines\):/g,(_,count)=>t('Refused sheet ({count} lines):',{count:Number(count)}))
  text=text.replace(/quiet (on|off)/g,(_,state)=>t('quiet {state}',{state:t(state==='on'?'On':'Off')}))
  text=text.replace(/(\d+) strokes\./g,(_,count)=>t('{count} strokes.',{count:Number(count)}))
  return text
}
const commands={
  home:'open app · search words · minimize · close · maximize · restore · side Overview/Notes/Alerts · shutdown · power on',
  files:help.files+' · back · delete name · page offset',
  code:'open name · new · write source · copy · paste · step · run [name] · save name · install/update/launch/uninstall/accept name · share name | who · list',
  games:'open takes the name of a saved game. It opens in Code without running.',
  terminal:'ls · pwd · cat name · files · radio · machines · whoami · time · echo text · open app · run name · clear · /cd folder · /mkdir name',
  text:'write text · append text · line number text · page number · new · save name · open name · copy · paste',
  notes:'Note text or /show index · /copy · /paste · /new · /save name · /open name',
  diary:'entry text · page number · copy · paste · save name · open name',
  database:'write fields separated by | · add row · find word · sort field · page number · save name · open name',
  slides:'write slides separated by a line --- · present · show number · next · back · stop · save name · open name',
  table:'A1–H50 value or formula (SUM AVG MIN MAX) · focus cell · page 0–4 · save name · open name',
  maker:'Makes maze games, machines are made in workshop · write maze (# . S G) · save name · open name · play · arrow keys',
  map:'find place or person (east, south in metres)',
  wiki:'read article · write text · save name · open name · copy · paste',
  model:'Use model steps such as model build. No text command here. A material is mixed in the workshop, help material tells how.',
  workshop:'Use a workshop sheet (new, add, fit, test, save, build) or edit lines on a refused sheet. help lists the parts, help KIND one of them, help material mixes a material.',
  monitor:'Live readings only.',sky:'Weather view only.',printer:'Jobs and finished tray. Use the build tools to print.'
}
export const guide=app=>commands[app]||help[app]
export const appList='Apps: '+Object.keys(menu).join(', ')+'.'
export const recipients=s=>'People: '+list([...new Set([...Object.keys(s.people||{}),'You'])])+'.'
export function workshopStatus(s){
  const designs=Object.values(s.work?.shelf||{}),built=s.things||[]
  // A machine whose lever or valve nobody has moved yet is said so, with the way to move it.
  const last=built.filter(t=>isMachine(t)&&!(t.done<t.parts.length)).at(-1),fresh=last&&!Object.keys(s.work?.devices?.[last.id]?.controls||{}).length?untouched(last):''
  return (designs.length?'Saved designs: '+named(designs)+'.':'No design saved yet.')+' '+
    (built.length?'Built: '+list(built.map(t=>t.name+' ('+t.id+')'))+(fresh||'')+(fresh&&/[}\w]$/.test(fresh)?'.':fresh?'':'.'):'No device or machine exists yet.')
}
function workshop(s,by){
  const d=s.work?.drafts?.[by],pending=refusedSheet(s,by)
  const open=d?.name||d?.thing||s.screen?.work?.name||'none'
  let text='Open: '+open+(d?.dirty?' (unsaved)':'')+'. '
  // The refusal belongs to the maker only. Never publish it in the shared desk.
  if(pending){
    const rows=pending.rows.map((q,i)=>(i+1)+' '+q)
    const fault=rows[Number(/\bline (\d+)/i.exec(pending.text)?.[1])-1]
    const lines=brief(rows.join('\n'),340)
    text+='Refused sheet ('+rows.length+' lines): '+brief(pending.text,190)+'\n'+lines+'\n'
    if(fault&&!lines.includes(fault))text+=brief(fault)+'\n'
  }
  return text+workshopStatus(s)
}
function documentState(s,p,app){
  const tab=p.tabs[app]||{},text=tab.text||'',files=p.files.filter(f=>f.type===app)
  const notes=app==='notes'?[...(s.notes2||[]),...(s.deskNotes||[]),...(p.notes||[])].slice(-30):[]
  const selected=notes.at(-1)
  let detail=preview(text||selected?.text||selected)||'blank'
  if(app==='notes')detail+=' · '+notes.length+' notes'+(notes.length?' (0–'+(notes.length-1)+')':'')
  if(app==='database')detail='Fields: '+(preview(text.split('\n')[0])||'none')+'. '+Math.max(0,text.split('\n').length-1)+' rows'
  if(app==='table')detail=(tab.focus||'A1')+' selected · '+detail
  if(app==='wiki')detail+=' · Places: '+list(Object.keys(worldLandmarks(s)))
  if(app==='slides'){
    const pages=text.split('\n---\n')
    detail='Slide '+((tab.page||0)+1)+'/'+pages.length+(tab.live?' live':'')+' · '+(preview(pages[tab.page||0])||'blank')
  }
  const changed=tab.path&&files.find(f=>f.path===tab.path)?.text!==text
  return (tab.path||'Untitled')+(changed?' (unsaved)':'')+' · '+detail+'. '+saved(files.map(f=>parent(f.path)===p.folder?leaf(f.path):'/'+f.path))
}
export function glance(s,by,p,app,doc,op=''){
  if(writers.includes(app))return documentState(s,p,app)
  const programs=()=>Object.keys(s.files||{}),m=s.monitor
  switch(app){
    case 'home':case 'settings':
      return 'Windows: '+list(p.windows)+'. '+p.theme+', '+p.side+', quiet '+(p.quiet?'on':'off')+'. '+(app==='home'||op==='pin'?appList:'Pinned: '+list(p.pins)+'.')
    case 'games':{
      const names=games(s),title=s.screen?.title
      const current=m?.graphic?(m.title||'Screen')+' · '+brief(m.error||m.status||(m.running?'running':'stopped'))+'. ':
        names.includes(title)?title+' open in Code. ':''
      return current+saved(names)
    }
    case 'code':{
      const q=typeof s.screen?.program==='string'?s.screen:s.deskWindows?.code
      const dirty=q?.program&&s.files?.[q.title]?.text!==q.program
      return 'Open: '+(q?.title||'none')+(dirty?' (unsaved)':'')+(q?.program?' · '+preview(q.program):'')+'. '+saved(programs())+' Installed: '+named(p.installed||[])+'. Inbox: '+named(p.packages||[])+'.'
    }
    case 'files':case 'terminal':{
      const f=app==='files'?(doc||shellDoc(p,'files')):shellDoc({...p,recent:false,search:''},'files')
      const match=name=>!f.search||String(name).toLowerCase().includes(f.search.toLowerCase())
      const extras=app==='files'&&!f.folder&&!f.recent?[...(s.gallery||[]),...(s.things||[]),...(s.makes||s.grid?.makes||[]),...(s.libraryIndex||[]),s.tune].filter(q=>q&&match(q.name||q.title)):[]
      const view='/'+p.folder+(f.search?' search “'+f.search+'”':f.recent?' recent':'')
      const last=app==='terminal'&&p.log?.length?' Last: '+preview(p.log.at(-1))+'.':''
      return view+' · Files: '+named(f.items)+'. Programs: '+list(programs().filter(match))+'.'+(extras.length?' Also here: '+named(extras)+'.':'')+last
    }
    case 'workshop':return workshop(s,by)
    case 'calculator':{
      const q=doc||s.deskWindows?.calculator
      return q?.expression?brief(q.expression)+' = '+(q.answer||'graph')+'.':'No calculation yet.'
    }
    case 'calendar':return 'Reminders: '+list(p.events.map((e,i)=>(i+1)+' '+e.label+' '+e.text+(e.done?' ✓':'')))+'.'
    case 'camera':case 'pictures':{
      const items=titles(s,doc?.feeds||cameras(s,by))
      return (app==='pictures'&&items.length?'Showing '+(items.includes(p.picture)?p.picture:items[0])+'. ':'')+'Pictures: '+list(items)+'.'
    }
    case 'messages':return recipients(s)+' Inbox: '+list(inbox(s,by).reverse().map(m=>m.from+' · '+preview(m.text)))+'.'
    case 'map':return 'On map: '+named([...(doc||mapDoc(s)).points].reverse())+'.'
    case 'monitor':{
      const q=doc||readings(s)
      return q.watts+' W. Machines: '+named(q.machines)+'. Radio: '+list(q.radio.map(([k,v])=>k+' = '+v))+'.'
    }
    case 'sky':return skyNow(s)
    case 'printer':return printerSummary(s)
    case 'paint':return (doc?.board||'wall')+' · '+(doc?.lines||s.sheets?.wall||s.lines||[]).length+' strokes. Saved: '+named(s.gallery||[])+'.'
    case 'blocks':return 'Block: '+(doc?.type?.name||s.deskWindows?.blocks?.type?.name||'oak')+'. Built: '+named(s.grid?.makes||s.makes||[])+'.'
    case 'music':return 'Open: '+(doc?.title||s.songbook?.drafts?.[by]?.title||s.tune?.title||'none')+'. Saved: '+named(s.songbook?.songs||doc?.songs||[])+'.'
    case 'model':return 'Open: '+(doc?.name||s.modelDrafts?.[by]?.edit?.name||'Untitled')+'. Saved: '+named(Object.values(s.work?.shelf||{}).filter(q=>q.data?.model))+'.'
  }
}
