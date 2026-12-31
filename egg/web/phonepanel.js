import {playOnce} from './voicefloor.js'
import {host,thread,validPicture} from './messages.js'
import {style} from './phonestyle.js'
import {createMic} from './mic.js'
import {clearMessage,isMessage,localize,msg} from './lang.js'

const paths={
  more:'M12 4v.2M12 12v.2M12 20v.2',smile:'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M8 9v.2M16 9v.2M8 15q4 5 8 0',
  sent:'M4 12l5 5L20 6',
  back:'M15 5l-7 7 7 7',plus:'M4 12h16M12 4v16',
  call:'M5 3h4l2 5-3 3q1 3 5 5l3-3 5 2v4q0 3-5 2Q5 18 3 8Q2 3 5 3Z',
  people:'M1 20q0-7 7-7t7 7M12 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0M16 4a4 4 0 0 1 0 7M17 14q5 0 5 6',
  photo:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l6-6 6 6 3-3 3 3M16 7a1.5 1.5 0 1 0 .1 0',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v5M9 22h6',
  send:'M12 20V4M5 11l7-7 7 7',read:'M1 13l4 4L16 6M10 15l2 2L23 6',
  chat:'M5 4h14q3 0 3 3v9q0 3-3 3h-8l-6 4v-4q-3 0-3-3V7q0-3 3-3ZM7 10h10M7 14h6',
  play:'M7 4v16l13-8Z',close:'M6 6l12 12M18 6 6 18'
}
function icon(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
  svg.setAttribute('width','21');svg.setAttribute('height','21')
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
  p.setAttribute('d',paths[name]);svg.append(p);return svg
}
function el(tag,cls,words){
  const a=document.createElement(tag)
  if(cls)a.className=cls
  if(isMessage(words))a.append(localize(document.createTextNode(''),words))
  else if(words!=null)a.textContent=words
  return a
}
function button(label,cls,on,ico,words){
  const b=el('button',cls)
  b.type='button';b.onclick=on
  if(isMessage(label)){localize(b,label,'title');localize(b,label,'aria-label')}
  else{b.title=label;b.setAttribute('aria-label',label)}
  if(ico)b.append(icon(ico))
  if(words)b.append(isMessage(words)?localize(document.createTextNode(''),words):words)
  return b
}
const keyOf=users=>[host,...users].sort().join(',')
const failure=text=>Object.assign(Error(String(text)),{uiMessage:text})
const peers=m=>[m.from,...m.to].filter(t=>t!==host).sort()
async function picture(file){
  if(!file||file.size>12000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw failure(msg('Choose a PNG, JPEG or WebP under 12 MB.'))
  const bitmap=await createImageBitmap(file)
  try{
    const canvas=el('canvas'),g=canvas.getContext('2d')
    for(const size of [960,720,512,360]){
      const k=Math.min(1,size/Math.max(bitmap.width,bitmap.height))
      canvas.width=Math.max(1,Math.round(k*bitmap.width));canvas.height=Math.max(1,Math.round(k*bitmap.height))
      g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height)
      g.drawImage(bitmap,0,0,canvas.width,canvas.height)
      const data=canvas.toDataURL('image/jpeg',.82)
      if(validPicture(data))return data
    }
    throw failure(msg('This picture is too large.'))
  }finally{bitmap.close()}
}
export function sendPhoto(send,to,text,data){
  if(!validPicture(data))throw failure(msg('Select a smaller picture.'))
  const id=crypto.randomUUID(),count=Math.ceil(data.length/9000)
  for(let index=0;index<count;index++){
    if(send({action:'part',id,index,text:data.slice(index*9000,(index+1)*9000)})===false)return false
  }
  return send({action:'send',to,text,id,count})
}

export function mountPhone(root,{send,api,enable=()=>{},key='',visible=()=>true,popout,online=()=>true,note}){
  const shadow=root.shadowRoot||root.attachShadow({mode:'open'})
  const main=el('main'),nav=el('nav'),top=el('div','top'),title=el('div','title'),name=el('b','name'),sub=el('div','sub')
  const callBar=el('aside'),log=el('div','log'),footer=el('footer'),form=el('form'),field=el('textarea'),status=el('div','status'),file=el('input'),preview=el('div','preview')
  const picker=el('dialog'),viewer=el('dialog','viewer')
  let data={names:[],messages:[]},to=[],attachment,voice=false,lastClip,waitingClip,clipAudio,active=true,lastRead='',previous,recordTo
  const drafts=new Map()
  let talking=false,needsRecipient=false,sending=false
  const callKey=call=>call?.live.includes(host)&&call.live.length>1?JSON.stringify([call.at,call.live]):''
  const audience=()=>talking?data.call.live.filter(n=>n!==host):to
  const identities=()=>Object.fromEntries(audience().map(n=>[n,data.owners?.[n]]))
  const composeKey=()=>JSON.stringify([talking?callKey(data.call):keyOf(to),identities()])
  let attempt
  function saveDraft(){drafts.set(keyOf(to),{text:field.value,attachment,voice})}
  function restoreDraft(){
    const draft=talking?null:drafts.get(keyOf(to))
    field.value=draft?.text||'';attachment=draft?.attachment;voice=!!draft?.voice
    updatePreview()
  }
  const notice=text=>{
    if(isMessage(text))localize(status,text)
    else{clearMessage(status);status.textContent=text}
  }
  const chooseRecipient=()=>notice(msg('Choose a resident for this private message.'))
  const sendCall=names=>{if(!names.length)return;enable();send({action:'call',to:names})}
  const all=button(msg('Call everybody'),'all',()=>sendCall(data.names),'call',msg('Call everybody'))
  const dial=button(msg('Call'),'circle',()=>sendCall(to),'call')
  const attach=button(msg('Add picture'),'action',()=>file.click(),'plus')
  const record=button(msg('Voice note'),'action',null,'mic')
  const submit=button(msg('Send'),'circle send',null,'send')
  const more=button(msg('Call and group options'),'circle options',toggle,'more')
  const smile=button(msg('Add a smile'),'action smile',()=>{field.setRangeText('🙂',field.selectionStart,field.selectionEnd,'end');field.focus();resize()},'smile')
  function resize(){submit.hidden=!field.value.trim()&&!attachment;record.hidden=!submit.hidden;smile.hidden=!submit.hidden;field.style.height='auto';field.style.height=Math.min(field.scrollHeight+2,125)+'px'}
  function updatePreview(){
    preview.replaceChildren();resize()
    if(attachment){const img=el('img');img.src=attachment;localize(img,msg('Attached picture'),'alt');preview.append(img)}
    if(voice)preview.append(el('span','',msg('Voice note · review words before sending')))
    if(attachment||voice)preview.append(button(msg('Remove attachment'),'circle',()=>{attachment=null;voice=false;updatePreview()},'close'))
  }
  function choose(users){
    if(!users.length||users.some(n=>!data.names.includes(n)))return
    if(to.length&&!talking&&!needsRecipient)saveDraft()
    nav.hidden=true
    to=users.slice().sort()
    if(!talking&&!needsRecipient)restoreDraft()
    needsRecipient=false
    notice('');lastRead='';render(true)
  }
  function makeGroup(){
    const list=el('div','members')
    for(const n of data.names){
      const label=el('label'),input=el('input');input.type='checkbox';input.value=n;input.checked=to.includes(n)
      label.append(input,n);list.append(label)
    }
    const actions=el('div','choices')
    actions.append(button(msg('Cancel'),'',()=>picker.close(),null,msg('Cancel')),button(msg('Open chat'),'primary',()=>{
      const members=[...list.querySelectorAll(':checked')].map(t=>t.value)
      if(members.length){picker.close();choose(members)}
    },null,msg('Open chat')))
    picker.replaceChildren(el('h2','',msg('Choose people')),list,actions);picker.showModal()
  }
  function imageView(src){
    const img=el('img');img.src=src;localize(img,msg('Picture in conversation'),'alt')
    viewer.replaceChildren(img,button(msg('Close picture'),'',()=>viewer.close(),null,msg('Close')));viewer.showModal()
  }
  function bubble(m){
    const mine=m.from===host,row=el('div','row'+(mine?' mine':'')),b=el('div','message')
    if(!mine&&!Object.hasOwn(m.read,host))row.dataset.unread=m.id
    if(!mine&&to.length>1)row.append(el('span','by',m.from))
    if(validPicture(m.picture)){
      const img=el('img','photo');img.src=m.picture;localize(img,msg('Picture from {name}',{name:m.from}),'alt')
      img.tabIndex=0;img.onclick=()=>imageView(m.picture)
      img.onkeydown=e=>{if(e.key==='Enter')img.click()}
      b.append(img)
    }
    if(m.voice)b.append(button(msg('Play voice note'),'',()=>{enable();waitingClip=null;send({action:'play',id:m.id})},'play',msg('Voice note')))
    if(m.text)b.append(el('span',m.picture||m.voice?'caption':'',m.text))
    row.append(b)
    const meta=el('small','meta')
    meta.append(el('span','',m.clock||''))
    if(mine){
      const count=m.to.filter(n=>Object.hasOwn(m.read,n)).length
      if(count&&count<m.to.length)meta.append(el('span','',msg('Read by {count}',{count})))
      localize(meta,count?msg('Read'):msg('Sent'),'title')
      meta.append(icon(count?'read':'sent'))
    }
    if(m.picture)b.classList.add('attachment')
    b.append(meta)
    return row
  }
  function read(){
    if(!active||!visible()||document.hidden||!to.length||picker.open||viewer.open||!root.isConnected)return
    const bounds=log.getBoundingClientRect()
    const ids=[]
    for(const row of log.querySelectorAll('[data-unread]')){
      const r=row.getBoundingClientRect()
      if(r.bottom>bounds.top+12&&r.top<bounds.bottom-12)ids.push(+row.dataset.unread)
    }
    if(ids.length&&ids.join()!==lastRead){lastRead=ids.join();send({action:'read',ids})}
  }
  const contacts=button(msg('Show conversations'),'back',toggle,'back')
  function toggle(){
    const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<60
    nav.hidden=!nav.hidden
    contacts.setAttribute('aria-expanded',String(!nav.hidden))
    more.setAttribute('aria-expanded',String(!nav.hidden))
    if(bottom)log.scrollTop=log.scrollHeight
  }
  const portrait=el('span','portrait')
  nav.hidden=true
  function render(jump=false){
    const c=data.call,incoming=c?.ringing.includes(host),connected=c?.live.includes(host)&&c.live.length>1
    if(!needsRecipient&&!to.length&&data.names.length)to=[data.names[0]]
    if(talking!==!!connected){
      // A private draft must never become speech when someone answers.
      if(connected)saveDraft()
      talking=!!connected
      restoreDraft()
    }
    all.disabled=!!c||!data.names.length;dial.disabled=!!c||!to.length
    nav.replaceChildren()
    const counts=new Map()
    for(const m of data.messages)if(m.to.includes(host)&&!Object.hasOwn(m.read,host))counts.set(thread(m),(counts.get(thread(m))||0)+1)
    const groups=new Map(data.names.map(n=>[keyOf([n]),[n]]))
    for(const m of data.messages)if(m.to.length>1)groups.set(thread(m),peers(m))
    if(to.length)groups.set(keyOf(to),to)
    const key=keyOf(to),recent=data.messages.filter(m=>thread(m)===key)
    for(const [k,group] of groups){
      const label=group.join(', '),person=button(label,'person',()=>choose(group))
      const avatar=el('span','avatar',group.length>1?null:label[0]);if(group.length>1)avatar.append(icon('people'))
      if(k===key)avatar.classList.add('current')
      person.append(avatar,group.length>1?localize(document.createTextNode(''),msg('{count} residents',{count:group.length})):label)
      person.setAttribute('aria-pressed',String(k===key))
      const count=counts.get(k)||0
      if(count)person.append(el('span','badge',count))
      nav.append(person)
    }
    nav.prepend(button(msg('Choose people'),'group',makeGroup,'people',msg('Group')))
    nav.append(all)
    if(popout)nav.append(button(msg('Open phone in its own window'),'group',popout,null,msg('Open window')))
    portrait.textContent=to.length===1?to[0][0]:to.length||'·'
    const waiting=data.messages.filter(m=>m.to.includes(host)&&!Object.hasOwn(m.read,host)&&thread(m)!==key).length
    contacts.dataset.count=waiting||''
    localize(contacts,waiting?msg('Show conversations · {count} unread',{count:waiting}):msg('Show conversations'),'title')
    if(to.length){clearMessage(name);name.textContent=to.join(', ')}else localize(name,msg('Phone'))
    localize(sub,to.length>1?msg('Group chat'):msg('Private chat'))
    callBar.hidden=!c;callBar.replaceChildren()
    if(c){
      const others=c.live.filter(n=>n!==host),info=el('div','',incoming?msg('Incoming · {name}',{name:c.from}):connected?msg('On call · {names}',{names:others.join(', ')}):msg('Calling {names}…',{names:c.ringing.join(', ')}))
      if(c.lines.length){const l=c.lines.at(-1);info.append(el('small','',l.from+' · '+l.text))}
      if(incoming){
        info.replaceChildren(el('b','caller',c.from),el('small','',msg('Incoming call')))
        callBar.append(el('span','avatar',c.from[0]))
      }
      callBar.append(info)
      if(incoming)callBar.append(button(msg('Accept'),'',()=>{enable();send({action:'accept'})},null,msg('Accept')))
      const end=incoming?msg('Decline'):msg('End')
      callBar.append(button(end,'end',()=>send({action:incoming?'reject':'hang'}),null,end))
    }
    localize(field,connected?msg('Speak on call'):voice?msg('Voice note'):msg('Message'),'placeholder')
    attach.disabled=!!connected||voice||!to.length;record.disabled=!api||!!attachment||!to.length
    field.disabled=submit.disabled=!to.length
    const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<55
    log.replaceChildren()
    if(recent.length)log.append(...recent.map((m,i)=>{
      const row=bubble(m),next=recent[i+1]
      if(m.from!==host&&next?.from===m.from&&next.clock===m.clock&&!m.picture&&next.picture)row.querySelector('.meta').hidden=true
      return row
    }))
    else{
      const empty=el('div','empty')
      empty.append(icon('chat'),el('strong','',to.length?msg('Start a conversation'):msg('Waiting for the studio')),el('span','',to.length?msg('Send a message, picture or voice note.'):msg('Use the same local window and key.')))
      log.append(empty)
    }
    if(jump||bottom){
      log.scrollTop=log.scrollHeight
      for(const img of log.querySelectorAll('img'))img.onload=()=>{if(log.scrollHeight-log.scrollTop-log.clientHeight<img.height+65)log.scrollTop=log.scrollHeight}
    }
    read()
  }
  const mic=api&&createMic({echoCancellation:true,api,button:record,fail:notice,state:t=>{
    if(t==='opening')recordTo=composeKey()
    if(t==='off')recordTo=null
    if(needsRecipient)return chooseRecipient()
    record.setAttribute('aria-pressed',String(t==='on'))
    notice(t==='on'?msg('Listening · press again to stop'):t==='writing'?msg('Transcribing locally…'):'')
  },done:text=>{
    if(needsRecipient&&!talking){
      field.value=(field.value.trim()?field.value+' ':'')+text
      voice=true
      resize();updatePreview()
      return chooseRecipient()
    }
    if(recordTo!==composeKey())return notice(msg('Chat changed. Voice note discarded.'))
    voice=!talking;field.value=text.slice(0,300);resize();updatePreview()
  }})
  file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true
  file.onchange=async()=>{
    const dest=composeKey()
    try{
      const data=await picture(file.files[0])
      if(talking||dest!==composeKey())return
      attachment=data;updatePreview();notice('')
    }catch(e){notice(e.uiMessage||e.message)}finally{file.value=''}
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(sending)return
    const text=field.value.trim()
    if(needsRecipient)return chooseRecipient()
    if(!to.length||!text&&!attachment)return
    if(!online())return notice(msg('Disconnected. Draft saved here.'))
    if(voice&&text.length>300)return notice(msg('Keep voice notes under 301 characters.'))
    const c=data.call
    if(c?.live.includes(host)&&c.live.length>1){
      if(attachment||voice)return notice(msg('Finish the call to send this attachment.'))
      if(text.length>400)return notice(msg('Use up to 400 characters on the call.'))
    }
    const dest=composeKey(),photo=attachment
    if(!attempt||attempt.dest!==dest||attempt.text!==text||attempt.photo!==photo||attempt.voice!==voice)
      attempt={dest,text,photo,voice,id:crypto.randomUUID()}
    const owners=identities()
    const submitPart=request=>send(request.action==='part'||!data.owners?request:{...request,owners,receipt:attempt.id})
    sending=true
    let ok
    try{
      ok=talking?submitPart({action:'talk',text,live:c.live,at:c.at}):photo?sendPhoto(submitPart,to,text,photo):submitPart({action:'send',to,text,voice})
      if(ok?.then)ok=await ok
    }catch{ok=false}
    finally{sending=false}
    if(ok===false)return notice(msg('Disconnected. Draft saved here.'))
    attempt=null
    if(dest!==composeKey()||field.value.trim()!==text||photo!==attachment)return
    if(!talking)drafts.delete(keyOf(to))
    field.value='';attachment=null;voice=false;resize();updatePreview();notice('');field.focus()
  }
  field.rows=1;field.maxLength=1000;localize(field,msg('Message'),'aria-label')
  field.oninput=resize
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}}
  submit.type='submit';log.setAttribute('role','log');localize(nav,msg('Conversations'),'aria-label')
  status.setAttribute('role','status');title.append(name,sub);top.append(contacts,portrait,title,dial,more)
  form.append(attach,field,smile,record,submit,file);footer.append(status,preview,form)
  main.append(top,nav,...(note?[el('small','viewer-note',note)]:[]),callBar,log,footer,picker,viewer)
  shadow.replaceChildren(el('style','',style+`
    :host(:dir(rtl)) .smile{margin-inline-start:-46px;margin-inline-end:7px}
    :host(:dir(rtl)) form:has(.smile:not([hidden])) textarea{padding-inline:13px 42px}
    :host(:dir(rtl)) nav .all{margin-inline:auto 0}
    .viewer-note{padding:7px 22px;font-size:12px;color:#7a1f3b;background:#fbeef1;border-bottom:1px solid var(--line)}
  `),main)
  const events=new AbortController()
  log.addEventListener('scroll',read,{signal:events.signal,passive:true})
  document.addEventListener('visibilitychange',read,{signal:events.signal})
  // A browser refuses sound before the first gesture. The same clip gets its next try with one.
  const retry=()=>{const id=waitingClip;waitingClip=null;if(id){notice('');playClip(id)}}
  for(const kind of ['click','keydown'])document.addEventListener(kind,retry,{signal:events.signal})
  function playClip(id){
    playOnce(id,()=>(clipAudio=new Audio('/voice/'+encodeURIComponent(id)+'.wav?k='+encodeURIComponent(key))).play()).catch(()=>{
      if(!active||lastClip!==id)return
      waitingClip=id;notice(msg('Enable audio to hear this voice note.'))
    })
  }
  function stop(){active=false;waitingClip=null;events.abort();mic?.stop();clipAudio?.pause?.()}
  render();resize()
  return {notice,read,update(h){
    if(h.phone&&h.phone!==previous){
      const old=data
      previous=data=h.phone
      const gone=n=>!data.names.includes(n)||old.owners?.[n]!==data.owners?.[n]
      for(const key of drafts.keys())if(key.split(',').some(n=>n!==host&&gone(n)))drafts.delete(key)
      if(talking&&(callKey(old.call)!==callKey(data.call)||old.call.live.some(n=>n!==host&&gone(n)))){
        if(field.value.trim())notice(String(msg('Draft changed. Review it before sending.'))+' '+field.value)
        field.value='';recordTo=null;attempt=null
      }
      if(to.some(gone)){
        attempt=null
        if(!talking&&(field.value.trim()||attachment||voice||recordTo===composeKey())){
          needsRecipient=true
          chooseRecipient()
        }
        to=[]
      }
      render()
    }
    if(h.phoneClip&&lastClip!==h.phoneClip){
      lastClip=h.phoneClip;waitingClip=null
      playClip(lastClip)
    }
  },stop,dispose(){stop();shadow.replaceChildren()}}
}

export function studioPhone(room,key,anchor,{note}={}){
  const dialog=el('dialog'),root=el('div'),open=button(msg('Phone'),'bare phone-open',()=>{dialog.showModal();panel.read()},'chat')
  // In a span, so that a crowded top bar can keep the picture and drop the word.
  open.append(localize(el('span'),msg('Phone')))
  dialog.style.cssText='width:min(445px,96vw);height:min(805px,96dvh);border:0;padding:0;border-radius:24px;box-shadow:0 25px 100px #0004'
  root.style.height='100%'
  const close=button(msg('Close phone'),'',()=>dialog.close(),'close')
  close.style.cssText='position:absolute;top:20px;inset-inline-start:10px;width:32px;height:32px;color:#174a42;border:0;background:#fff;display:grid;place-items:center;padding:6px'
  close.firstChild.style.cssText='width:20px;fill:none;stroke:currentColor;stroke-width:2'
  dialog.append(root,close);document.body.append(dialog);anchor.before(open)
  const panel=mountPhone(root,{key,note,api:room.api,online:()=>room.live,send:r=>sendPhone(room,r),visible:()=>dialog.open,
    popout:()=>{
      // An opener would copy the Director's sessionStorage into the phone.
      window.open('/phone.html'+(note?'?viewers=1':'')+'#'+key,'egg-phone','noopener,width=425,height=820')
      dialog.close()
    }})
  root.shadowRoot.append(el('style','','.top{padding-inline-start:48px}'))
  dialog.addEventListener('keydown',e=>e.stopPropagation())
  dialog.addEventListener('close',()=>open.focus())
  const update=panel.update
  panel.update=h=>{
    if(h.phone){
      const unread=h.phone.messages.filter(m=>m.to.includes(host)&&!Object.hasOwn(m.read,host)).length
      localize(open.lastChild,h.phone.call?.ringing.includes(host)?msg('Incoming call'):unread?msg('Phone ({count})',{count:unread}):msg('Phone'))
    }
    update(h)
  }
  return panel
}

export function sendPhone(room,request){
  if(request.receipt&&room.deliverWithId)return room.deliverWithId(request.receipt,'phone',request)
  if(room.deliver&&['send','talk'].includes(request.action))return room.deliver('phone',request)
  return room.send('phone',request)
}
