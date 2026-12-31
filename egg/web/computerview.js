import {localize,msg} from './lang.js'
import {h,text,button,group,row,note,field,cap} from './ui.js'
import {selectedScreen} from './deskstations.js'
import {readFrame} from './linuxmonitor.js'

const pcs=['leo','nia'],buttons=['left','middle','right'],emptyList=[],filesPerPage=100
const powerLabels={on:msg('On'),off:msg('Off'),starting:msg('Starting…'),stopping:msg('Stopping…'),failed:msg('Failed')}
const specialKeys={Enter:'Return',Backspace:'BackSpace',Delete:'Delete',Insert:'Insert',Tab:'Tab',Home:'Home',End:'End',PageUp:'Page_Up',PageDown:'Page_Down',ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',CapsLock:'Caps_Lock',NumLock:'Num_Lock',PrintScreen:'Print',Pause:'Pause'}
const symbols=Object.fromEntries([...` !"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`].map((symbol,i)=>[symbol,'space exclam quotedbl numbersign dollar percent ampersand apostrophe parenleft parenright asterisk plus comma minus period slash colon semicolon less equal greater question at bracketleft backslash bracketright asciicircum underscore grave braceleft bar braceright asciitilde'.split(' ')[i]]))

// The image is letterboxed when the window and the Linux screen have different shapes.
export function computerPoint(rect,w,h,x,y,clamp=false){
  if(!w||!h||!rect.width||!rect.height||!Number.isFinite(x)||!Number.isFinite(y))return null
  const scale=Math.min(rect.width/w,rect.height/h),width=w*scale,height=h*scale
  const rx=(x-rect.left-(rect.width-width)/2)/width,ry=(y-rect.top-(rect.height-height)/2)/height
  if(!clamp&&(rx<0||rx>1||ry<0||ry>1))return null
  const unit=v=>Math.round(Math.max(0,Math.min(1,v))*1000)
  return {x:unit(rx),y:unit(ry)}
}

export function computerKey(e){
  const k=e.key,modified=e.ctrlKey||e.altKey||e.metaKey
  if(!k||k==='Escape'||e.isComposing)return null
  const named=Object.hasOwn(specialKeys,k)?specialKeys[k]:/^F(?:[1-9]|1[0-2])$/.test(k)?k:undefined
  if(!named&&!symbols[k]&&!/^[a-z0-9]$/i.test(k))return !modified&&[...k].length===1?{op:'type',text:k}:null
  const mods=[e.ctrlKey&&'ctrl',e.altKey&&'alt',e.metaKey&&'super',e.shiftKey&&(named||modified||/^[a-z ]$/i.test(k))&&'shift'].filter(Boolean)
  return {op:'key',keys:[...mods,named||symbols[k]||k.toLowerCase()].join('+')}
}

// Games need to know how long a key is down. The place on the keyboard counts here, not the letter.
export function heldKey(e){
  const c=e.code||''
  return /^Key[A-Z]$/.test(c)?c[3].toLowerCase():/^Digit\d$/.test(c)?c[5]:/^F(?:[1-9]|1[0-2])$/.test(c)?c:
    {Space:'space',ShiftLeft:'shift',ShiftRight:'shift',ControlLeft:'ctrl',ControlRight:'ctrl',AltLeft:'alt',Enter:'Return',NumpadEnter:'Return',Tab:'Tab',Backspace:'BackSpace',
      ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',Escape:'Escape'}[c]||null
}

// Each machine gets a bounded queue. Keep press/release ordered and replace stale motion.
export function createComputerInput(send,failed){
  const waiting=[]
  let running=false
  async function drain(){
    running=true
    while(waiting.length){
      try{await send(waiting.shift())}catch(e){failed(e)}
    }
    running=false
  }
  return entry=>{
    if(entry.op==='move'&&waiting.at(-1)?.op==='move')waiting[waiting.length-1]=entry
    else if(waiting.length<(entry.op==='up'?49:entry.op==='keyup'?60:48))waiting.push(entry)
    else return false
    if(!running)drain()
    return true
  }
}

export function computerFilePath(folder,name){
  return typeof name==='string'&&name&&name!=='.'&&name!=='..'&&!/[\/\0]/.test(name)?folder+'/'+name:null
}

export function encodeComputerFile(bytes){
  let binary=''
  for(let at=0;at<bytes.length;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384))
  return btoa(binary)
}

const decodeFile=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0))
const numberFormat=new Intl.NumberFormat(undefined,{maximumFractionDigits:1})
const amount=(n,unit)=>Number.isFinite(n)?`${numberFormat.format(n)} ${unit}`:'—'
const toggle=(label,change)=>{
  const input=h('input',{type:'checkbox',onchange:e=>change(e.target.checked)})
  return {input,node:h('label.switch',{'data-en-label':label?.english},input,h('span',null,label))}
}

export function computerView(app,key,openEgg){
  const state=Object.fromEntries(pcs.map(pc=>[pc,{state:'',path:'/drive',revision:0}]))
  const headers={'X-Room-Key':key}
  const request=(url,options={})=>fetch(url,{cache:'no-store',...options,headers:{...headers,...options.headers}})
  const api=async (data,signal)=>{
    const response=await request('/api/computer',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
    const answer=await response.json()
    if(!response.ok||answer.ok===false)throw Error(answer.why||answer.error||`Computer request failed (${response.status}).`)
    return answer
  }
  const status=h('p.note',{role:'status'},msg('Checking the Linux computers…')),setup=h('pre.out'),screens=h('div.pc-screens')
  const message=h('p.note',{role:'status'}),power=h('p.note'),metrics=h('p.note'),output=h('pre.out',{tabindex:'0','aria-label':msg('Terminal output')})
  const address=h('code'),files=h('ul.rows.pc-files'),fileStatus=h('p.note',{role:'status'})
  const password=h('input',{type:'text',readOnly:true,autoComplete:'off','aria-label':msg('Current password'),hidden:true})
  const newPassword=h('input',{type:'password',autoComplete:'new-password',minLength:8,maxLength:64,required:true})
  const command=h('textarea',{rows:2,autoComplete:'off',spellcheck:false,maxLength:20000,required:true,'aria-label':msg('Terminal command')})
  const upload=h('input',{type:'file','aria-label':msg('Choose a file to upload')})
  const pick=h('select',{'aria-label':msg('Computer controls')},...pcs.map(pc=>h('option',{value:pc},cap(pc))))
  const connections={},downloads=new Map()
  let selected='leo',open=false,session,observer,serviceTimer,installed,startWithEgg,maxFileBytes=12_000_000,refreshFiles,shownPassword=false,passwordVersion=0
  // Keep this choice in this operator window only, outside room state and saved preferences.
  let preview
  const debug=toggle(msg('Show private screens in this window'),enabled=>{
    preview=enabled?(pc,n,signal)=>api({op:'shot',pc,n,operatorPreview:true},signal):undefined
    for(const screen of Object.values(connections))screen.refresh()
    app.scene?.decor?.furniture?.setDeskPreview(preview)
  })
  screens.append(debug.node,note(msg('For debugging. Private input stays hidden on Stage and on the stream.')))

  function setNotice(pc,value){
    state[pc].notice=value
    if(pc===selected)text(message,typeof value==='string'?msg(value):value)
  }

  function clearPassword(){
    passwordVersion++;shownPassword=false;password.value='';password.hidden=true;reveal.disabled=false;reveal.setAttribute('data-en-label','Show password');text(reveal,msg('Show password'))
  }

  function showState(pc,value){
    const data=state[pc]
    if(['hidden','state','epoch','installed'].some(k=>value[k]!==undefined&&value[k]!==data[k]))data.revision++
    if(value.state)data.state=value.state
    if(value.why!==undefined||value.state&&value.state!=='failed')data.why=value.why||''
    for(const name of ['installed','fresh','internet','filter','user','hidden','w','h','epoch'])if(Object.hasOwn(value,name))data[name]=value[name]
    if(data.state!=='on')data.stats=null
    connections[pc]?.state()
    if(pc===selected)sync()
  }

  function monitorState(pc,meta){
    // The bridge can be installed with only one of the two disks present.
    if(meta.installed||installed===undefined)showSetup(meta)
    showState(pc,meta)
    if(meta.installed===true&&!selectedScreen(app.room.s,pc))driveLinux(pc)
  }

  function showSetup(result){
    if(typeof result.installed!=='boolean')return
    installed=result.installed
    text(status,installed?'':msg(result.why||'Linux is not installed. Run the setup command to install both computers.'))
    text(setup,!installed&&typeof result.setup==='string'?result.setup:'')
    status.hidden=installed;setup.hidden=installed||!setup.textContent;screens.hidden=!installed;controls.hidden=!installed
  }

  function driveLinux(pc){
    if(app.room.s.pcs?.[pc]?.input!=='linux')app.room.send('pcInput',pc,'linux')
  }

  function keyboard(e,enqueue,release,held){
    e.stopPropagation()
    if(gameKeys.input.checked&&!(e.key==='Escape'&&!e.shiftKey)){
      e.preventDefault()
      const key=heldKey(e)
      if(!key||e.repeat)return
      if(e.type==='keyup'){if(held.delete(key))enqueue({op:'keyup',key})}
      else if(!held.has(key)&&enqueue({op:'keydown',key}))held.add(key)
      return
    }
    if(e.type==='keyup'){e.preventDefault();return}
    if(e.isComposing||e.key==='Dead'||e.key==='Process')return
    e.preventDefault()
    if(e.key==='Escape'){release();return}
    const input=computerKey(e)
    if(input)enqueue(input)
  }

  function makeScreen(pc){
    const label=h('span',{role:'status'},msg('Checking…'))
    const picture=h('img.pc-picture',{alt:msg("{name}'s Linux desktop",{name:cap(pc)}),draggable:false,hidden:true})
    const empty=h('span.pc-empty',null,msg('Waiting for the screen…'))
    const input=h('textarea.pc-keyboard',{'aria-label':msg("{name}'s keyboard. Escape releases input.",{name:cap(pc)}),tabindex:'-1','data-pc-input':'',spellcheck:false})
    const view=h('div.pc-screen',{tabindex:'0','aria-label':msg("{name}'s screen. Click or press Enter to send input.",{name:cap(pc)})},picture,empty,input)
    const leaveFullscreen=()=>document.exitFullscreen?.().catch(()=>{})
    const exit=button(msg('Exit full screen'),leaveFullscreen,'pc-exit')
    const frame=h('div.pc-frame',null,view,exit)
    const enqueue=createComputerInput(data=>api({pc,...data}),error=>{if(session)setNotice(pc,error.message)})
    const held=new Set()
    let running,visible=false,timer,serial,url,pointer,last,moveAt=0,focused=false

    function point(e,clamp){
      const {w,h}=state[pc]
      return computerPoint(view.getBoundingClientRect(),picture.naturalWidth||w||1280,picture.naturalHeight||h||720,e.clientX,e.clientY,clamp)
    }

    const canInput=()=>state[pc].state==='on'&&(!picture.hidden||state[pc].hidden)

    function endPointer(e){
      if(!pointer)return
      const {id,button}=pointer,at=e&&point(e,true)||last
      pointer=null
      if(at)enqueue({op:'up',...at,button})
      if(view.hasPointerCapture(id))view.releasePointerCapture(id)
    }

    function letGo(){for(const key of held)enqueue({op:'keyup',key});held.clear()}

    function release(){
      endPointer();letGo();focused=false;delete view.dataset.captured;input.blur();input.value=''
    }

    function focus(){
      choose(pc);driveLinux(pc);input.focus({preventScroll:true});focused=true;view.dataset.captured=''
    }

    function clearPicture(){
      picture.hidden=true;empty.hidden=false;serial=undefined
      picture.removeAttribute('src')
      if(url)URL.revokeObjectURL(url)
      url=undefined
      save.disabled=true
    }

    function enable(){
      if(!session||!visible||running)return
      running=new AbortController()
      poll(running)
    }

    function disable(){
      clearTimeout(timer);running?.abort();running=undefined;release();clearPicture()
    }

    async function poll(loop){
      const started=performance.now(),data=state[pc],revision=data.revision
      const signal=AbortSignal.any([loop.signal,AbortSignal.timeout(2500)])
      try{
        const response=await request(`/pc/${pc}.json?fps=8`,{signal})
        if(!response.ok)throw Error(msg('Screen unavailable ({status}).',{status:response.status}))
        const meta=await response.json()
        if(signal.aborted||revision!==data.revision||data.powerBusy)return
        monitorState(pc,meta)
        const generation=data.revision
        const {key:identity,blob}=await readFrame(pc,meta,serial,{request,options:{signal},preview})
        if(signal.aborted||data.revision!==generation)return
        if(!identity){clearPicture();return}
        if(identity===serial)return
        if(!blob.size)throw Error(msg('Screen unavailable.'))
        const next=URL.createObjectURL(blob)
        try{
          // Decode offscreen so a failed or obsolete decode cannot replace a newer frame.
          const probe=document.createElement('img')
          probe.src=next
          await probe.decode?.()
          if(signal.aborted||data.revision!==generation||data.state!=='on')return
          if(url)URL.revokeObjectURL(url)
          url=next;serial=identity;picture.src=url;picture.hidden=false;empty.hidden=true;save.disabled=!!data.hidden
        }finally{if(url!==next)URL.revokeObjectURL(next)}
      }catch(e){
        if(!loop.signal.aborted){clearPicture();text(empty,msg(e.message))}
      }finally{
        if(running===loop){
          if(signal.aborted)clearPicture()
          const interval=data.state!=='on'?800:data.hidden&&preview?350:125
          timer=setTimeout(()=>poll(loop),Math.max(20,interval-(performance.now()-started)))
        }
      }
    }

    input.onkeydown=input.onkeyup=e=>keyboard(e,enqueue,release,held)
    input.oninput=e=>{
      if(!e.isComposing&&input.value){enqueue({op:'type',text:input.value.slice(0,4000)});input.value=''}
    }
    input.onblur=()=>{endPointer();letGo();focused=false;delete view.dataset.captured;input.value=''}
    view.onkeydown=e=>{if(e.target===view&&['Enter',' '].includes(e.key)&&canInput()){e.preventDefault();e.stopPropagation();focus()}}
    view.onpointerdown=e=>{
      if(pointer||!canInput()||!buttons[e.button])return
      const at=point(e,false)
      if(!at||!enqueue({op:'down',...at,button:buttons[e.button]}))return
      e.preventDefault();focus();last=at;pointer={button:buttons[e.button],id:e.pointerId};view.setPointerCapture(e.pointerId)
    }
    view.onpointermove=e=>{
      if(!focused||!canInput()||pointer&&e.pointerId!==pointer.id)return
      const at=point(e,!!pointer),now=performance.now()
      if(at){last=at;if(now>=moveAt){moveAt=now+32;enqueue({op:'move',...at})}}
    }
    view.onpointerup=e=>{if(e.pointerId===pointer?.id)endPointer(e)}
    view.onpointercancel=view.onlostpointercapture=()=>endPointer()
    view.oncontextmenu=e=>e.preventDefault()
    view.addEventListener('wheel',e=>{
      if(!focused||!canInput()||!e.deltaY)return
      const at=point(e,false)
      if(!at)return
      e.preventDefault()
      const lines=Math.min(20,Math.max(1,Math.round(Math.abs(e.deltaY)/(e.deltaMode===0?40:1))))
      enqueue({op:'scroll',...at,amount:Math.sign(e.deltaY)*lines})
    },{passive:false})
    frame.onfullscreenchange=()=>{if(document.fullscreenElement!==frame)release()}
    const save=button(msg('Save Linux picture'),()=>{
      if(url&&!picture.hidden&&visible&&!state[pc].hidden&&state[pc].state==='on')
        h('a',{download:pc+'-linux.jpg',href:url}).click()
    })
    save.disabled=true
    const full=button(msg('Full screen'),async()=>{
      choose(pc)
      try{if(!frame.requestFullscreen)throw Error('Full screen is unavailable in this window.');await frame.requestFullscreen();if(visible&&canInput())focus()}
      catch(e){setNotice(pc,e.message)}
    })
    screens.append(group(null,h('div.pc-screen-title',null,h('h3',null,msg('{name} · live Linux monitor',{name:cap(pc)})),label,save,full),frame))
    return {view,invalidate:clearPicture,refresh(){disable();this.state();enable()},show(on){visible=on;if(on)enable();else disable()},stop(){visible=false;disable();if(document.fullscreenElement===frame)leaveFullscreen()},state(){
      const {state:power,why,hidden}=state[pc]
      text(label,hidden&&power==='on'?msg('Private'):powerLabels[power]||msg('Checking…'))
      if(power&&power!=='on')release()
      if(url&&(serial.includes('/private/')!==!!hidden||power!=='on'||state[pc].installed===false||!serial.startsWith((state[pc].epoch??'legacy')+'/')))clearPicture()
      text(empty,why?msg(why):(hidden&&!preview&&power==='on'?msg('Screen hidden for private input.'):{off:msg('Computer is off.'),starting:msg('Starting…'),stopping:msg('Stopping…'),failed:msg('Computer could not start.')}[power])||msg('Waiting for the screen…'))
      full.disabled=power!=='on'||!!hidden&&!preview
    }}
  }

  const buttonsFor=['start','stop','restart','freeze','restore','original'].map((op,i)=>button([msg('On'),msg('Off'),msg('Restart'),msg('Freeze now'),msg('Restore'),msg('Fresh Arch')][i],()=>powerOp(op),'',{value:op}))
  const preferences=Object.fromEntries([['fresh',msg('Fresh at every start')],['internet',msg('Internet')],['filter',msg('Family filter')]].map(([name,label])=>[name,toggle(label,value=>setSettings({[name]:value}))]))
  const gameKeys=toggle(msg('Game keys'),()=>{})
  localize(gameKeys.node,msg('Keys stay down as long as you hold them, for games. Escape releases your keyboard, Shift+Escape sends Escape.'),'title')
  const autostart=toggle(msg('Start with the Egg'),value=>setSettings({startWithEgg:value},true))
  const linuxButton=button(msg('Arch Linux'),()=>app.room.send('pcInput',selected,'linux'))
  const eggButton=button(msg('Egg workshop screen'),()=>{
    app.room.send('pcInput',selected,'egg')
    app.room.send('program','app','','home',selected)
    openEgg(selected)
  })
  eggButton.title=msg('Virtual Egg screen, separate from the Linux computer.')
  const sit=button(msg('Sit at desk'),()=>app.room.send('pcSit',selected))
  const privacy=button(msg('Hide screen'),async()=>{
    const pc=selected,hidden=!state[pc].hidden
    const answer=await action(pc,'privacy',{hidden})
    if(answer)showState(pc,{hidden:answer.hidden??hidden})
  })
  const reveal=button(msg('Show password'),async()=>{
    const pc=selected,version=passwordVersion
    if(shownPassword){clearPassword();return}
    reveal.disabled=true
    try{
      const answer=await api({op:'context',pc},session?.signal)
      if(!session||pc!==selected||version!==passwordVersion)return
      if(typeof answer.password!=='string'||!answer.password){setNotice(pc,msg('No password is saved for this computer.'));return}
      password.value=answer.password;password.hidden=false;shownPassword=true;reveal.setAttribute('data-en-label','Hide password');text(reveal,msg('Hide password'))
    }catch(e){if(session&&version===passwordVersion)setNotice(pc,e.message)}
    finally{if(version===passwordVersion)reveal.disabled=false}
  })
  const setPassword=h('button',{'data-en-label':'Change password'},msg('Change password'))
  const passwordForm=h('form.row',null,field(msg('New password'),newPassword),setPassword)
  passwordForm.onsubmit=async e=>{
    e.preventDefault()
    const pc=selected,value=newPassword.value
    clearPassword();newPassword.value=''
    await action(pc,'password',{text:value},msg('Password changed.'))
  }
  const runButton=h('button.main',{'data-en-label':'Run'},msg('Run'))
  const terminalForm=h('form.row',null,command,runButton)
  command.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();terminalForm.requestSubmit()}
  }
  function terminalResult(data,answer){
    data.job=answer.done===false?answer.job:null
    const status=typeof answer.code==='number'?msg('Exit code {code}',{code:answer.code}):data.job?msg('Command is still running.'):msg('Completion could not be confirmed.')
    data.output=[answer.text,status].filter(Boolean).join('\n')
  }
  async function checkJob(pc,data,signal){
    const job=data.job
    if(!job)return
    try{
      const answer=await api({op:'job',pc,job},signal)
      if(!signal.aborted&&data.job===job&&answer.done)terminalResult(data,answer)
    }catch(e){
      if(!signal.aborted&&data.job===job){data.job=null;data.output=e.message}
    }
  }
  terminalForm.onsubmit=async e=>{
    e.preventDefault()
    const pc=selected,words=command.value,data=state[pc]
    if(!words.trim()||data.terminalBusy)return
    command.value='';driveLinux(pc);data.terminalBusy=true;data.job=null;data.output='';sync()
    try{
      const answer=await api({op:'run',pc,command:words,wait:10})
      terminalResult(data,answer)
    }catch(e){setNotice(pc,e.message)}
    finally{data.terminalBusy=false;if(session)sync()}
  }

  const up=button(msg('Up'),()=>loadFiles(state[selected].path.slice(0,state[selected].path.lastIndexOf('/'))))
  const reload=button(msg('Refresh'),()=>loadFiles(state[selected].path))
  const previous=button(msg('Previous files'),()=>{state[selected].page--;renderFiles()})
  const next=button(msg('Next files'),()=>{state[selected].page=(state[selected].page||0)+1;renderFiles()})
  const pages=row(previous,next)
  const sendFile=button(msg('Upload'),putFile)
  const controls=h('div.pc-controls',null,
    group(msg('Computer controls'),pick,power,row(...buttonsFor),row(linuxButton,eggButton,sit),row(msg('Stream'),privacy),metrics,message),
    group(msg('Settings'),...Object.values(preferences).map(t=>t.node),autostart.node,gameKeys.node),
    group(msg('Password'),row(reveal),password,passwordForm),
    group('/drive',row(address,up,reload),fileStatus,files,pages,row(upload,sendFile)),
    group(msg('Terminal'),terminalForm,output))
  const root=h('div.pc-panel',null,h('h2',null,msg('Computers')),status,setup,screens,controls)
  setup.hidden=screens.hidden=controls.hidden=output.hidden=true
  pick.onchange=()=>choose(pick.value)
  upload.onchange=()=>sync()
  for(const pc of pcs)connections[pc]=makeScreen(pc)

  function choose(pc){
    if(!pcs.includes(pc)||pc===selected)return
    state[selected].draft=command.value
    clearPassword();newPassword.value='';selected=pc;pick.value=pc;upload.value='';command.value=state[pc].draft||''
    refreshFiles=undefined;sync();if(state[pc].state==='on')loadFiles(state[pc].path)
  }

  function sync(){
    if(!session)return
    const data=state[selected],on=data.state==='on',input=selectedScreen(app.room.s,selected)||(data.installed??installed?'linux':'egg')
    text(power,[cap(selected),input==='linux'?'Arch Linux':'Egg workspace',powerLabels[data.state]||'',data.user,data.installed===false?msg('{name} Arch Linux is not installed.',{name:cap(selected)}):data.why].filter(Boolean).join(' · '))
    text(message,data.notice||'')
    linuxButton.setAttribute('aria-pressed',String(input==='linux'));eggButton.setAttribute('aria-pressed',String(input==='egg'))
    for(const b of buttonsFor)b.disabled=!!data.powerBusy||['starting','stopping',''].includes(data.state)||(b.value==='start'&&on||b.value==='stop'&&data.state==='off'||b.value==='freeze'&&!on)
    privacy.disabled=!on||!!data.powerBusy
    const privacyLabel=data.hidden?'Show screen':'Hide screen'
    privacy.setAttribute('data-en-label',privacyLabel);text(privacy,msg(privacyLabel))
    for(const [name,t] of Object.entries(preferences)){
      t.input.checked=!!data[name];t.input.indeterminate=typeof data[name]!=='boolean';t.input.disabled=!data.state||!!data.settingsBusy
    }
    autostart.input.checked=!!startWithEgg;autostart.input.disabled=typeof startWithEgg!=='boolean'||!!state.eggSettingsBusy
    const q=data.stats
    text(metrics,q?msg('CPU {cpu} · Memory {used} / {limit} · Disk {disk}',{cpu:amount(q.cpu?.percent??q.cpuPercent??q.cpu,'%'),used:amount(q.memory?.used??q.memoryUsed??q.memoryMB??q.memory,'MB'),limit:amount(q.memory?.limit??q.memoryLimit??q.memoryLimitMB??q.limit,'MB'),disk:amount(q.disk?.used??q.diskUsed??q.diskMB??q.disk,'MB')}):'')
    setPassword.disabled=!on||!!data.passwordBusy
    command.disabled=runButton.disabled=!on||!!data.terminalBusy
    text(output,data.output||'');output.hidden=!data.output
    renderFiles()
  }

  async function action(pc,op,fields,done){
    if(!session)return null
    const data=state[pc],busy=op==='password'?'passwordBusy':'powerBusy'
    if(data[busy])return null
    if(busy==='powerBusy'){data.revision++;connections[pc].invalidate()}
    data[busy]=true;setNotice(pc,'');sync()
    try{
      const answer=await api({op,pc,...fields})
      showState(pc,answer);if(done)setNotice(pc,done)
      return answer
    }catch(e){setNotice(pc,e.message);return null}
    finally{data[busy]=false;sync()}
  }

  async function powerOp(op){
    const pc=selected
    if(op==='original'&&!confirm(msg('Reset {name} to the first Arch installation? Files in /drive will stay.',{name:cap(pc)})))return
    const answer=await action(pc,op)
    if(answer&&op==='start')driveLinux(pc)
  }

  async function setSettings(fields,global=false){
    const pc=selected,data=state[pc],busy=global?'eggSettingsBusy':'settingsBusy',target=global?state:data
    target[busy]=true;sync()
    try{
      const answer=await api({op:'settings',...(global?{}:{pc}),...fields})
      if(global)startWithEgg=answer.startWithEgg??fields.startWithEgg
      else showState(pc,{...fields,...answer.settings,...answer})
    }catch(e){setNotice(pc,e.message)}
    finally{target[busy]=false;sync()}
  }

  function renderFiles(){
    const data=state[selected],on=data.state==='on',entries=data.files||emptyList
    const page=data.page||0,skip=page*filesPerPage,more=entries.length>filesPerPage
    text(address,data.path);up.disabled=!on||data.path==='/drive'||!!data.filesBusy;reload.disabled=!on||!!data.filesBusy
    upload.disabled=!on||!!data.uploadBusy;sendFile.disabled=upload.disabled||!upload.files?.length
    pages.hidden=!on||!more;previous.disabled=!page;next.disabled=skip+filesPerPage>=entries.length
    text(fileStatus,data.filesError?msg(data.filesError):(data.filesBusy?msg('Reading files…'):!on?msg('Turn on this computer to browse its drive.'):!entries.length?msg('This folder is empty.'):more?msg('Files {start}–{end} of {count}',{start:skip+1,end:Math.min(skip+filesPerPage,entries.length),count:entries.length}):''))
    if(refreshFiles===entries&&files.dataset.pc===selected&&files.dataset.page===String(page)&&files.hidden===!on)return
    refreshFiles=entries;files.dataset.pc=selected;files.dataset.page=String(page);files.hidden=!on
    files.replaceChildren(...entries.slice(skip,skip+filesPerPage).flatMap(entry=>{
      const path=computerFilePath(data.path,entry?.name)
      return path?[h('li',null,
        h('div',null,entry.name,h('small',null,entry.dir?msg('Folder'):amount(entry.size,'bytes'))),
        button(entry.dir?msg('Open'):msg('Download'),()=>entry.dir?loadFiles(path):getFile(path,entry.name))
      )]:[]
    }))
  }

  async function loadFiles(path){
    const pc=selected,data=state[pc],current=session
    if(!current||data.state!=='on'||data.filesBusy)return
    data.filesBusy=true;data.filesError='';sync()
    try{
      const answer=await api({op:'files',pc,path},current.signal)
      if(!current.signal.aborted){
        const entries=Array.isArray(answer.files)?answer.files:[]
        data.page=data.path===path?Math.max(0,Math.min(data.page||0,Math.ceil(entries.length/filesPerPage)-1)):0
        data.path=path;data.files=entries
      }
    }catch(e){if(!current.signal.aborted)data.filesError=e.message}
    finally{data.filesBusy=false;sync()}
  }

  async function putFile(){
    const pc=selected,data=state[pc],file=upload.files?.[0],current=session
    if(!file||!current||data.uploadBusy)return
    const path=computerFilePath(data.path,file.name)
    if(!path||file.size>maxFileBytes){setNotice(pc,msg('Choose a file up to {size}.',{size:amount(maxFileBytes,'bytes')}));return}
    data.uploadBusy=true;sync()
    try{
      const encoded=encodeComputerFile(new Uint8Array(await file.arrayBuffer()))
      if(current.signal.aborted)return
      await api({op:'put',pc,path,data:encoded})
      setNotice(pc,msg('Uploaded {name}.',{name:file.name}))
      if(pc===selected&&session===current){upload.value='';loadFiles(data.path)}
    }catch(e){setNotice(pc,e.message)}
    finally{data.uploadBusy=false;sync()}
  }

  async function getFile(path,name){
    const pc=selected,data=state[pc],current=session
    if(!current||data.downloadBusy)return
    data.downloadBusy=true
    try{
      const answer=await api({op:'get',pc,path,max:maxFileBytes},current.signal)
      if(current.signal.aborted)return
      const url=URL.createObjectURL(new Blob([decodeFile(answer.data)]))
      downloads.set(url,setTimeout(()=>{URL.revokeObjectURL(url);downloads.delete(url)},1000))
      h('a',{download:name,href:url}).click()
    }catch(e){if(!current.signal.aborted)setNotice(pc,e.message)}
    finally{data.downloadBusy=false}
  }

  async function service(current){
    const pc=selected,data=state[pc],signal=current.signal
    const revision=data.revision
    try{
      const response=await request(`/pc/${pc}.json?fps=0`,{signal})
      if(response.ok){const meta=await response.json();if(!signal.aborted&&revision===data.revision)monitorState(pc,meta)}
    }catch{}
    if(signal.aborted)return
    if(data.state==='on'){
      if(!data.files&&!data.filesBusy&&!data.filesError)loadFiles(data.path)
      await Promise.all([
        api({op:'stats',pc},signal).then(answer=>{if(!signal.aborted)data.stats=answer.stats||answer}).catch(()=>{}),
        checkJob(pc,data,signal)
      ])
    }
    if(session===current){sync();serviceTimer=setTimeout(()=>service(current),2500)}
  }

  async function hello(current){
    try{
      const answer=await api({op:'hello'},current.signal)
      if(current.signal.aborted)return
      showSetup(answer);startWithEgg=answer.startWithEgg
      if(Number.isSafeInteger(answer.maxFileBytes)&&answer.maxFileBytes>0)maxFileBytes=answer.maxFileBytes
      for(const pc of pcs)if(answer.pcs?.[pc])showState(pc,answer.pcs[pc])
      service(current)
    }catch(e){if(!current.signal.aborted){status.hidden=false;text(status,e.message)}}
  }

  function resume(){
    if(document.hidden||session)return
    const current=session=new AbortController()
    observer=new IntersectionObserver(changes=>{
      if(session!==current)return
      for(const entry of changes){
        const pc=pcs.find(pc=>connections[pc].view===entry.target)
        if(pc)connections[pc].show(entry.isIntersecting)
      }
    })
    for(const {view} of Object.values(connections))observer.observe(view)
    hello(current)
  }

  function pause(){
    clearTimeout(serviceTimer);observer?.disconnect();observer=null;session?.abort();session=null
    for(const screen of Object.values(connections))screen.stop()
    for(const [url,timer] of downloads){clearTimeout(timer);URL.revokeObjectURL(url)}
    downloads.clear();clearPassword();newPassword.value=''
  }

  function visibility(){if(document.hidden)pause();else resume()}

  function setOpen(value){
    if(value===open)return
    open=value
    if(open){document.addEventListener('visibilitychange',visibility);addEventListener('pagehide',onPageHide);resume()}
    else{document.removeEventListener('visibilitychange',visibility);removeEventListener('pagehide',onPageHide);pause()}
  }

  const onPageHide=()=>setOpen(false)
  return {root,setOpen,sync}
}
