import {msg} from './lang.js'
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
    if(wasBusy)toast(msg('Natural voices are ready.'))
    return
  }
  if(dismissed)return
  const key=JSON.stringify(info)
  if(shown===key)return
  shown=key
  const files=info.files||[],remote=files.filter(f=>!f.local).reduce((n,f)=>n+f.bytes,0)
  const total=files.reduce((n,f)=>n+f.bytes,0)
  const progress=info.progress
  const later=()=>{dismissed=true;try{if(!busy)localStorage.setItem(said,'later')}catch{};dialog.close()}
  if(!dialog){
    dialog=h('dialog',{'aria-labelledby':'voices-title',style:{position:'absolute',inset:'68px 12px auto auto',margin:0,
      width:'min(400px, calc(100% - 24px))','max-height':'calc(100% - 210px)','overflow-y':'auto','z-index':30}})
    dialog.oncancel=later
    // Over the world, never over the tools. The host can keep working and decide later.
    ;(document.getElementById('stage')||document.body).append(dialog)
  }
  const install=button(busy?msg('Preparing voices…'):remote?msg('Download {size}',{size:mb(remote)}):msg('Install local voices'),async()=>{
    install.disabled=true
    try{voiceOffer(await room.api('voice-install',{token:info.token}),room,toast)}
    catch(e){install.disabled=false;toast(e.message)}
  },'main',{disabled:busy})
  const sources=h('details',null,h('summary',null,msg('Files and sources')),
    files.map(f=>h('p.note',{style:{'overflow-wrap':'anywhere','margin-top':'9px'}},h('strong',null,f.name+' · '+mb(f.bytes)),h('br'),f.source)))
  dialog.replaceChildren(h('form',{method:'dialog'},h('h2',{id:'voices-title',tabindex:-1,autofocus:true,style:{outline:'none'}},msg('Natural voices')),
    h('p',null,msg('English and Albanian speech runs on this PC. Windows voices remain available.')),
    total>0&&h('p',null,msg('{size} from {sources}. Allow 800 MB on disk.',{size:mb(total),sources:[...new Set(files.map(f=>f.local?String(msg('this PC')):new URL(f.source).hostname))].join(' and ')})),
    total>0&&sources,info.error&&h('p',{role:'alert'},info.error),
    busy&&progress?.name&&h('p',{class:'note'},progress.name+' · '+mb(progress.done)+' / '+mb(progress.size),
      h('progress',{max:Math.max(1,progress.size),value:progress.done,style:{display:'block',width:'100%'}})),
    h('div.row',{style:{'flex-wrap':'wrap'}},button(busy?msg('Hide'):msg('Keep Windows voices'),later,'quiet'),h('span.grow'),info.needed&&install)))
  if(!dialog.open)dialog.show()
}
