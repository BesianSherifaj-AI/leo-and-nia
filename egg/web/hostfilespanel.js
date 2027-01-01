import {h,button,group,note,row,text} from './ui.js'
import {msg} from './lang.js'

// Share my files: the owner's folder list, the switch, the one open folder with its time, and what was opened.
// It starts off and empty. The server keeps all of it, this page only shows what the server answers.
const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
export function hostFilesPanel(c,room,{now=()=>performance.now()/1000}={}){
  let state={on:false,folders:[],grant:null,log:[]},until=0,open=false,timer,turn=0,busy=0
  const box=h('input',{type:'checkbox',onchange:()=>request({op:'filesSwitch',on:box.checked})})
  const folder=h('input',{type:'text',placeholder:msg('Full path of a folder'),spellcheck:false,'aria-label':msg('Full path of a folder')})
  const folders=h('ul.rows'),active=note(),stop=button(msg('Stop reading'),()=>request({op:'filesStop'})),problem=h('p.note',{role:'alert'}),log=h('ul.rows')
  function add(){
    if(folder.value.trim())return request({op:'filesAdd',path:folder.value}).then(ok=>{if(ok)folder.value=''})
  }
  function time(){
    const left=Math.max(0,Math.ceil(until-now())),g=left?state.grant:null
    stop.hidden=!g
    text(active,g?msg('{name} can read {folder} for {time}',{name:g.resident==='leo'?'Leo':'Nia',folder:g.label,time:clock(left)}):msg('No folder is open.'))
  }
  function show(r){
    state=r;until=r.grant?now()+r.grant.seconds:0
    box.checked=r.on
    folders.replaceChildren(...r.folders.map(f=>h('li',null,h('div',null,f.label,h('small',null,f.path)),
      ...['Leo','Nia'].map(name=>button(msg('Allow {name}',{name}),()=>request({op:'filesAllow',resident:name.toLowerCase(),label:f.label}),'',{disabled:!r.on})),
      button(msg('Remove'),()=>request({op:'filesRemove',label:f.label})))))
    log.replaceChildren(...r.log.map(q=>h('li',null,h('div',null,q.path,h('small',null,[q.at,q.resident,q.op,q.outcome,q.bytes===undefined?'':q.bytes+' B'].filter(Boolean).join(' · '))))))
    time()
  }
  async function request(data){
    const mine=++turn
    let r
    busy++
    try{r=await room.api('computer',data)}catch(e){r={ok:false,why:e.message}}finally{busy--}
    if(mine!==turn)return false
    text(problem,r?.ok?'':String(r?.why||'The files are unavailable.'))
    if(r?.ok)show(r)
    else box.checked=state.on
    return !!r?.ok
  }
  const refresh=()=>{if(open&&!busy)return request({op:'filesStatus'})}
  c.onOpen(()=>{open=true;clearInterval(timer);let beat=0;timer=setInterval(()=>{time();if(++beat%5===0)refresh()},1000);return refresh()})
  c.onClose(()=>{open=false;clearInterval(timer)})
  time()
  return group(msg('Files for residents'),
    note(msg('Nobody can open your files until you allow one folder. Reading ends after 10 minutes.')),
    h('label.switch',null,box,h('span',null,msg('Share my files'))),
    row(folder,button(msg('Add folder'),add)),folders,row(active,stop),problem,
    h('h4',null,msg('Opened files')),log)
}
