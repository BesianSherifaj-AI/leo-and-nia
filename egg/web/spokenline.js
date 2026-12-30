import {msg,localize} from './lang.js'
import {text} from './ui.js'

export function createSpokenLine({root,live,retry=()=>{},stopTimer=setTimeout,clearTimer=clearTimeout,document:doc=globalThis.document}){
  const head=root.querySelector('#spoken-status')||doc.createElement('div'),list=root.querySelector('#spoken-list')||doc.createElement('div')
  head.className='spoken-head';head.setAttribute('role','status');head.setAttribute('aria-live','polite')
  if(!head.parentNode)root.append(head,list)
  const rows=[]
  let liveVisible=false,viewerNote=null
  function updateViewerNote(){
    const newest=[...rows].reverse().find(row=>row.wordsShown&&!row.quiet)
    if(newest){newest.copy.append(viewerNote);viewerNote.hidden=false}
    else if(viewerNote){viewerNote.remove();viewerNote.hidden=true}
  }
  function drop(row){
    clearTimer(row.timer);row.timer=0;row.node.remove()
    const i=rows.indexOf(row);if(i>=0)rows.splice(i,1)
    updateViewerNote();root.hidden=!head.textContent&&!rows.length&&!liveVisible
  }
  function button(label,aria,run){const b=doc.createElement('button');b.type='button';b.dataset.enLabel=label.english;text(b,label);localize(b,aria,'aria-label');b.onclick=run;return b}
  function detail(row,value){localize(row.detail,value)}
  // Keep every translated part live while a private sentence waits for review.
  const joined=(...bits)=>({toString:()=>bits.flat().filter(Boolean).join(' · ')})
  const halted=heard=>heard.stopped?.length&&msg('Stopped: {names}',{names:heard.stopped.join(', ')})
  const route=({to,secret}={})=>[to&&to!=='everyone'&&msg('→ {names}',{names:to}),secret&&msg('private')]
  function rowFor(words){
    const row=doc.createElement('section'),copy=doc.createElement('div'),body=doc.createElement('div'),small=doc.createElement('small'),actions=doc.createElement('div')
    row.className='spoken-sentence';copy.className='spoken-copy';body.className='spoken-text';small.className='spoken-detail';actions.className='spoken-actions'
    body.textContent=words;copy.append(body,small);row.append(copy,actions);list.append(row)
    const item={node:row,copy,body,detail:small,actions,ref:undefined,timer:0,held:false,wordsShown:!!words}
    rows.push(item)
    while(rows.filter(item=>!item.held).length>3)drop(rows.find(item=>!item.held))
    if(item.wordsShown){
      if(!viewerNote){viewerNote=doc.createElement('small');viewerNote.className='spoken-viewer-note';text(viewerNote,msg('Viewers may see these words.'))}
      updateViewerNote()
    }
    root.hidden=false;root.scrollTop=root.scrollHeight
    return item
  }
  function state(value){
    text(head,({opening:msg('Opening the microphone. Wait…'),on:msg('Listening. Speak now.'),writing:msg('Writing down what you said…'),off:''})[value]||'')
    head.dataset.state=value
    root.hidden=!head.textContent&&!rows.length&&!liveVisible
  }
  function words(ref,words,options={}){
    const row=rowFor(words);row.ref=ref;row.options=options;row.quiet=!!options.secret;updateViewerNote();detail(row,msg('Sending…'))
    row.timer=stopTimer(()=>{if(row.ref!==undefined){detail(row,msg('No answer from the world yet.'));row.timer=stopTimer(()=>drop(row),12000)}},4000)
    return row
  }
  function result(heard){
    const row=rows.find(item=>item.ref===heard?.ref)
    if(!row)return false
    clearTimer(row.timer);row.timer=0;row.ref=undefined;row.held=false;row.actions.replaceChildren()
    const names=(heard.who||[]).join(', ')
    if(heard.did==='sent'){
      const bits=[msg('→ {names}',{names})]
      if(row.options?.secret)bits.push(msg('private'))
      if(heard.unsure||row.options?.unsure)bits.push(msg('Not heard clearly. {names} was told so.',{names}))
      detail(row,joined(halted(heard),bits))
    }else if(heard.did==='stopped')detail(row,msg('Stopped: {names}',{names}))
    else if(heard.did==='offline'){
      detail(row,joined(halted(heard),msg('No mind is connected, so nobody moves.'),route(row.options)))
      row.actions.append(button(msg('Send again'),msg('Send again'),()=>{const words=row.body.textContent,options=row.options;drop(row);retry(words,options)}),button(msg('×'),msg('Dismiss spoken words'),()=>drop(row)))
      row.held=true
    }else if(heard.did==='empty')detail(row,msg('Nobody lives here.'))
    else if(heard.did==='refused'){row.quiet=true;updateViewerNote();detail(row,joined(halted(heard),(heard.unsure||heard.stopped?.length)&&!row.options?.secret?msg('Not sent. Check the recipient of the next order.'):msg('Not sent. Private is set to {to}, but you said {names}.',{to:row.options?.to||'',names})))}
    if(!row.held)row.timer=stopTimer(()=>drop(row),12000)
    return true
  }
  function hold(words,why,options={}){
    const row=rowFor(words);row.held=true;row.options=options;row.quiet=!!options.secret;updateViewerNote();detail(row,joined(why&&typeof why==='object'?why:msg(why),route(options)))
    row.actions.append(button(msg('Send'),msg('Send spoken words'),()=>{const words=row.body.textContent,options=row.options;drop(row);retry(words,options)}),button(msg('×'),msg('Dismiss spoken words'),()=>drop(row)))
    // The open microphone also picks up what nobody meant for them: such a row leaves by itself.
    if(options.fade){
      const like=!!options.like,group=rows.filter(item=>item.options?.fade&&!!item.options?.like===like),limit=like?2:12
      while(group.length>limit)drop(group.shift())
      row.timer=stopTimer(()=>drop(row),options.fade)
    }
    return row
  }
  function refused(words,message){const row=rowFor(words);row.quiet=true;updateViewerNote();detail(row,message);row.timer=stopTimer(()=>drop(row),12000);return row}
  function fail(message){const row=rowFor('');row.wordsShown=false;row.body.textContent='';detail(row,message);updateViewerNote();row.timer=stopTimer(()=>drop(row),12000)}
  function showLive(on){liveVisible=!!on;if(live)live.hidden=!liveVisible;root.hidden=!head.textContent&&!rows.length&&!liveVisible}
  return {state,words,result,hold,refused,fail,showLive,hasHeld:()=>rows.some(row=>row.held),dismissHeld(){for(const row of [...rows])if(row.held)drop(row)},live}
}
