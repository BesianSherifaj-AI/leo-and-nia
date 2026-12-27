// The offer belongs only to the studio. It never runs on the stream or the worker.
import {h,button} from './ui.js'

// A no holds for this browser. The Voice group of a resident can bring the offer back.
const said='egg-voices'
let dialog,dismissed=false,busy=false,shown=''
try{dismissed=localStorage.getItem(said)==='later'}catch{}
export function askVoices(info,room,toast){
  dismissed=false;shown=''
  try{localStorage.removeItem(said)}catch{}
  voiceOffer(info,room,toast)
}
const mb=n=>(n/1e6).toFixed(1)+' MB'
export function voiceOffer(info,room,toast){
  if(!info)return
  const wasBusy=busy
  busy=info.busy
  if(!info.needed&&!busy&&!info.error){
    dialog?.remove();dialog=null
    if(wasBusy)toast('Natural voices are ready.')
    return
  }
  if(dismissed)return
  const key=JSON.stringify(info)
  if(shown===key)return
  shown=key
  const files=info.files||[],remote=files.filter(f=>!f.local).reduce((n,f)=>n+f.bytes,0)
  const total=files.reduce((n,f)=>n+f.bytes,0)
  const later=()=>{dismissed=true;try{if(!busy)localStorage.setItem(said,'later')}catch{};dialog.close()}
  if(!dialog){
    dialog=h('dialog',{'aria-labelledby':'voices-title',style:{position:'fixed',inset:'68px 16px auto auto',
      width:'min(440px, calc(100vw - 32px))','max-height':'calc(100vh - 90px)','overflow-y':'auto','z-index':30}})
    dialog.oncancel=later
    document.body.append(dialog)
  }
  const install=button(busy?'Preparing voices…':remote?'Download '+mb(remote):'Install local voices',async()=>{
    install.disabled=true
    try{voiceOffer(await room.api('voice-install',{token:info.token}),room,toast)}
    catch(e){install.disabled=false;toast(e.message)}
  },'main',{disabled:busy})
  const sources=h('details',null,h('summary',null,'Files and sources'),
    files.map(f=>h('p.note',{style:{'overflow-wrap':'anywhere','margin-top':'9px'}},h('strong',null,f.name+' · '+mb(f.bytes)),h('br'),f.source)))
  dialog.replaceChildren(h('form',{method:'dialog'},h('h2',{id:'voices-title'},'Natural voices'),
    h('p',null,'English and Albanian speech runs on this PC. Windows voices remain available.'),
    total>0&&h('p',null,mb(total)+' from '+[...new Set(files.map(f=>f.local?'this PC':new URL(f.source).hostname))].join(' and ')+'. Allow 800 MB on disk.'),
    total>0&&sources,info.error&&h('p',{role:'alert'},info.error),
    h('div.row',{style:{'flex-wrap':'wrap'}},button(busy?'Hide':'Keep Windows voices',later,'quiet'),h('span.grow'),info.needed&&install)))
  if(!dialog.open)dialog.show()
}
