import {localize,msg,msg as localeMessage} from './lang.js'
// The studio only operates the controls. The worker owns every pose and the
// server owns the moderation queue, even across studio reconnects.
import {$,h,text,button as uiButton,group,row,note,cap,small,sure,icon} from './ui.js'
import {onReveal} from './subpages.js'
import {stageMoves} from './stage.js'
import {jointLimits} from './engine.js'

const cast=['Leo','Nia'],names=who=>who==='both'?cast:[who]
const words=v=>cap(v.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' '))
const limit=n=>Math.min(1,Math.max(-1,n))
const options=rows=>rows.map(([v,t])=>h('option',{value:v},t))
const caption=(label,title)=>h('span.stage-label',{title},label)
const button=(label,run,cls,props)=>Array.isArray(label)?uiButton(label,run,cls,props):
  uiButton(caption(label,props?.title?label:undefined),run,cls,{title:label,'data-en-label':label.english,...props})
const segments=(c,rows,...args)=>c.segments(rows.map(([v,label])=>[v,caption(label),{title:label,'data-en-label':label.english}]),...args)
const box=(...nodes)=>h('div.stage-strip',null,nodes)
const keyCode={KeyA:'left',KeyD:'right',KeyW:'up',KeyS:'down',KeyQ:'ccw',KeyE:'cw'}
const typing=e=>e?.isContentEditable||/^(INPUT|SELECT|TEXTAREA)$/.test(e?.tagName)
const drafts=new WeakMap()

// Right and down follow the picture, including when the stage camera orbits.
// A small horizontal probe also measures pixels per metre at the grab point.
export function stageBasis(project,p,width){
  const a=project(p.x,p.y,p.z),b=project(p.x+.04,p.y,p.z),c=project(p.x,p.y,p.z+.04)
  if(!a||!b||!c)return null
  const dx=b.x-a.x,dz=c.x-a.x,k=Math.hypot(dx,dz)
  return k>1e-6&&width>0?{x:dx/k,z:dz/k,scale:k*width/.04}:null
}
export function stageDrive(keys,pad,drag,basis){
  const held=k=>Number(keys.has(k)),axis=i=>{
    const v=pad?.axes?.[i]||0
    return Math.sign(v)*Math.max(0,Math.abs(v)-.18)/.82
  }
  const x=limit(held('right')-held('left')+axis(0)+(drag?.x||0))
  const z=limit(held('down')-held('up')+axis(1)+(drag?.z||0))
  const turn=limit(held('cw')-held('ccw')+axis(2)+(drag?.turn||0))
  const k=Math.max(1,Math.hypot(x,z))
  return {x:(basis.x*x-basis.z*z)/k,z:(basis.z*x+basis.x*z)/k,turn}
}
export function stagePull({x,z,scale},dx,dy,depth){
  const right=dx/scale,down=dy/scale
  return {x:limit(x*right-(depth?z*down:0)),y:depth?0:limit(-down),z:limit(z*right+(depth?x*down:0))}
}

// The simple avatar follows the same resolved hand, foot and head positions
// under either skin. Read those after interpolation, not the next server packet.
function directControls(app,root,who,armed,padState){
  const {scene,room}=app,world=$('world'),keys=new Set()
  let drag=null,driving='',last=-Infinity,frame=0,markers=[],before=[],padReady=false,signal
  const layer=h('div.stage-grips',{'aria-hidden':'true'})
  const send=(op,who,data)=>{if(room.live)room.send('stage',op,{who,...data})}
  function stopDrive(){
    if(driving)send('drive',driving,{x:0,z:0,turn:0})
    driving=''
  }
  function end(){
    const old=drag;drag=null
    if(old){
      if(old.part!=='body')send('drop',old.who)
      if(old.el.hasPointerCapture(old.id))old.el.releasePointerCapture(old.id)
      old.el.classList.remove('grabbing')
    }
    stopDrive()
  }
  const stop=()=>{end();keys.clear();before=[];padReady=false}
  function disable(){
    signal?.abort();signal=null
    stop();armed(false);cancelAnimationFrame(frame);layer.remove();text(padState,'')
    markers=[];layer.replaceChildren()
  }
  function freeze(){
    const target=drag?.who||who()
    send('freeze',target);stop()
  }
  const enabled=()=>root.isConnected&&app.prefs.side&&!document.body.classList.contains('clean')&&
    room.live&&!room.s.paused&&room.s.stage?.active&&app.view==='Stage'&&
    !document.hidden&&!document.querySelector('dialog[open]')&&names(who()).every(n=>room.s.stage.people?.[n]?.on)
  const basisAt=point=>stageBasis(scene.project,point,world.clientWidth)
  const buttonDown=(e,m)=>{
    if(drag||!armed()||!enabled()||e.button!==0&&e.button!==2)return
    const p=room.s.people[m.who]
    if(m.part.endsWith('Hand')&&(p.brace||(m.part==='leftHand'?p.heldLeft:p.held)))
      return app.toast(localeMessage('Free the {part} first.',{part:words(m.part).toLowerCase()}))
    const basis=basisAt(m.point);if(!basis)return
    e.preventDefault();stop();world.focus({preventScroll:true})
    const {el,part}=m
    el.setPointerCapture(e.pointerId);el.classList.add('grabbing')
    drag={id:e.pointerId,who:part==='body'?who():m.who,part,el,basis,x:e.clientX,y:e.clientY,
      turn:e.button===2||e.shiftKey,offset:{x:0,y:0,z:0}}
    if(part!=='body')send('pull',m.who,{part,...drag.offset})
    last=-Infinity
  }
  function marker(n,part){
    const el=h('i',{title:localeMessage(part==='body'?'Drag to move, Shift-drag to turn':'Drag {part}',{part:words(part).toLowerCase()}),
      'data-part':part,'data-who':n,style:{'--who':app.tone(n)}})
    const m={el,who:n,part}
    el.onpointerdown=e=>{if(app.observerEvent?.(e))return;buttonDown(e,m)}
    el.onpointermove=e=>{
      if(app.observerEvent?.(e))return
      if(drag?.id!==e.pointerId)return
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y
      drag.offset=part==='body'?(drag.turn?{turn:dx/70}:{x:dx/70,z:dy/70}):stagePull(drag.basis,dx,dy,drag.turn)
    }
    el.onpointercancel=el.onpointerup=el.onlostpointercapture=e=>{if(app.observerEvent?.(e))return;if(e.pointerId===drag?.id)end()}
    el.oncontextmenu=e=>{if(app.observerEvent?.(e))return;e.preventDefault()}
    layer.append(el);markers.push(m)
  }
  function place(m,width,height){
    const a=scene.people[m.who],part=m.part,link=a?.links?.find(l=>l.side===(part.startsWith('left')?-1:1))
    const node=part==='head'?a?.head:part==='body'?a?.torso:part.endsWith('Hand')?link?.palm:link?.shoe
    if(!node||!a.root.visible||!room.s.stage.people?.[m.who]?.on){m.el.hidden=true;return}
    const p=m.point=node.getWorldPosition(m.point||node.position.clone())
    // Keep controls on the forehead and shirt, clear of eyes and the waist.
    if(part==='head')p.y+=.12*a.size
    if(part==='body')node.localToWorld(p.set(0,.35,0))
    if(part.endsWith('Foot'))p.y+=.055
    const q=scene.project(p.x,p.y,p.z)
    m.el.hidden=!q||q.x<0||q.x>1||q.y<0||q.y>1
    if(!m.el.hidden)m.el.style.transform='translate('+Math.round(q.x*width)+'px,'+Math.round(q.y*height)+'px)'
  }
  const basis=()=>basisAt({x:0,y:1,z:9.18})||{x:1,z:0}
  function sample(now){
    if(!enabled())return disable()
    frame=requestAnimationFrame(sample)
    const width=world.clientWidth,height=world.clientHeight
    for(const m of markers)place(m,width,height)
    if(now-last<75)return
    last=now
    if(typing(document.activeElement))return stop()
    if(drag&&drag.part!=='body')return send('pull',drag.who,{part:drag.part,...drag.offset})
    let pad
    try{pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected)}catch{}
    text(padState,pad?localeMessage('Gamepad connected'):'')
    if(!pad){before=[];padReady=false}
    else if(!padReady){
      // A controller already held when arming must first return to neutral.
      padReady=pad.axes.slice(0,3).every(v=>Math.abs(v)<.18)&&!pad.buttons.some(b=>b.pressed)
      pad=null
    }else{
      const next=pad.buttons.map(b=>b.pressed),hit=i=>next[i]&&!before[i]
      if(hit(1))return disable()
      if(hit(3))return freeze()
      if(hit(2))send('thaw',who())
      before=next
    }
    const v=stageDrive(keys,pad,drag?.offset,basis())
    if(v.x||v.z||v.turn){driving=who();send('drive',driving,v)}
    else stopDrive()
  }
  function enable(){
    if(armed())return disable()
    app.look('Stage')
    if(!enabled())return app.toast(localeMessage('Bring your selection on stage and resume time first.'))
    signal=new AbortController()
    const on=(n,k,f)=>n.addEventListener(k,f,{capture:true,signal:signal.signal})
    on(window,'keydown',keydown)
    on(window,'keyup',e=>{if(keys.delete(keyCode[e.code]))last=-Infinity})
    on(window,'blur',e=>{if(e.target===window)disable()})
    on(document,'visibilitychange',()=>{if(document.hidden)disable()})
    armed(true);world.parentElement.append(layer)
    for(const n of names(who()))for(const part of ['head','body','leftHand','rightHand','leftFoot','rightFoot'])marker(n,part)
    world.focus({preventScroll:true});sample(performance.now())
  }
  function keydown(e){
    const safety=e.code==='KeyF'||e.code==='Escape'
    const hud=app.observerEvent?.(e)
    if(!armed()||!enabled()||e.ctrlKey||e.metaKey||e.altKey||(!safety&&hud)||typing(e.target))return
    const act=keyCode[e.code]
    if(!act&&e.code!=='KeyF'&&e.code!=='Escape')return
    e.preventDefault();e.stopImmediatePropagation()
    if(e.repeat)return
    if(act){keys.add(act);last=-Infinity}
      else if(e.code==='KeyF')freeze()
    else disable()
  }
  return {enable,disable,freeze,stop}
}

const raw={
  walk:[-3,3,.1,.5,'m'],sidestep:[-3,3,.1,.5,'m'],turn:[-360,360,5,90,'°'],
  tilt:[-75,75,5,15,'°'],gaze:[-90,90,5,30,'°'],crouch:[0,.8,.05,.3,'m'],
  raise:[.6,1.97,.01,1.5,'m'],hold:[.1,10,.1,1,'s']
}
export function stageStep(kind,amount,target){
  if(kind.startsWith('move:'))return {move:kind.slice(5)}
  if(kind.startsWith('pose:'))return {pose:kind.slice(5),seconds:amount}
  if(kind==='joint')return {op:'pose',joint:target,amount}
  if(Object.hasOwn(raw,kind))return {op:kind,amount,...(kind==='raise'?{target}:{})}
  return {move:kind}
}
const label=q=>q.pose?q.pose+' · '+q.seconds+' s':q.move?words(q.move):
  words(q.joint||q.op)+(q.target?' '+q.target:'')+' · '+q.amount+(raw[q.op]?.[4]||'°')
function composer(c,app,draft,command){
  const library=()=>app.room.h.stage||{},poses=()=>library().poses||[],routines=()=>library().routines||[]
  const kind=h('select',{'aria-label':localeMessage('Choose a move')},h('optgroup',{label:localeMessage('Moves')},options(stageMoves.map(k=>['move:'+k,words(k)]))),
    h('optgroup',{label:localeMessage('Body')},options([...Object.keys(raw),'joint'].map(k=>[k,k==='joint'?localeMessage('Bend a joint'):words(k)]))))
  const saved=h('optgroup',{label:localeMessage('Saved poses')});kind.append(saved);kind.value='move:wave'
  const side=h('select',{'aria-label':localeMessage('Hand')},options([['left',localeMessage('Left hand')],['right',localeMessage('Right hand')]]))
  const joint=h('select',{'aria-label':localeMessage('Joint')},options(Object.keys(jointLimits).map(k=>[k,words(k)])))
  const amount=h('input',{type:'range','aria-label':localeMessage('Amount')}),measure=h('b'),scale=row(amount,measure)
  function update(){
    const v=kind.value,j=v==='joint',spec=j?[...jointLimits[joint.value],1,0,'°']:v.startsWith('pose:')?raw.hold:raw[v]
    joint.hidden=!j;side.hidden=v!=='raise';scale.hidden=!spec
    if(!spec)return
    const [min,max,step,value,unit]=spec
    Object.assign(amount,{min,max,step,value})
    amount.oninput=()=>text(measure,amount.value+unit)
    amount.oninput()
  }
  kind.onchange=joint.onchange=update;update()
  let sign=''
  c.bind(()=>{
    const key=JSON.stringify(poses());if(key===sign)return
    sign=key;const old=kind.value
    saved.replaceChildren(...options(poses().map(name=>['pose:'+name,name])))
    if(old.startsWith('pose:')){kind.value=poses().includes(old.slice(5))?old:'move:wave';update()}
  })
  const step=()=>{
    if((kind.value==='walk'||kind.value==='sidestep')&&!+amount.value){
      app.toast(localeMessage('Choose a distance above or below zero.'));return null
    }
    return stageStep(kind.value,+amount.value,kind.value==='joint'?joint.value:side.value)
  }
  const list=h('ol.rows'),count=h('span'),save=button(localeMessage('Save'),()=>store('Routine',routineName,{steps:draft.steps})),
    tryAll=button(localeMessage('Run all'),()=>command('move',{steps:draft.steps}),'main')
  const redraw=()=>{
    text(count,draft.steps.length+' / 24');save.disabled=tryAll.disabled=!draft.steps.length
    list.replaceChildren(...draft.steps.map((q,i)=>h('li',null,h('div',null,(i+1)+'. '+label(q)),
      i>0?small('up',()=>{draft.steps.splice(i-1,0,...draft.steps.splice(i,1));redraw()},msg('Earlier')):null,
      i+1<draft.steps.length?small('down',()=>{draft.steps.splice(i+1,0,...draft.steps.splice(i,1));redraw()},msg('Later')):null,
      small('close',()=>{draft.steps.splice(i,1);redraw()},msg('Remove')))))
    list.hidden=!draft.steps.length
  }
  const add=()=>{
    if(draft.steps.length>=24)return app.toast(localeMessage('A routine holds up to 24 steps.'))
    const item=step();if(!item)return
    draft.steps.push(item);redraw();list.scrollTop=list.scrollHeight
  }
  const nameField=type=>{
    const label=localeMessage(type==='Pose'?'Pose name':'Routine name')
    const n=h('input',{placeholder:label,maxLength:40,'aria-label':label,value:draft[type]||''})
    n.oninput=()=>{draft[type]=n.value}
    n.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();n.nextElementSibling.click()}}
    return n
  }
  const poseName=nameField('Pose'),routineName=nameField('Routine')
  const store=(type,input,data={})=>{
    const name=input.value.trim()
    if(!name){app.toast(localeMessage(type==='Pose'?'Give the pose a name first.':'Give the routine a name first.'));input.focus();return}
    if((type==='Pose'?poses():routines()).includes(name)&&!confirm(localeMessage('Replace “{name}”?',{name})))return
    command('save'+type,{name,...data})
  }
  const shelf=(type,read)=>c.list(()=>read().map(name=>h('li',null,h('div',null,name),
    small('play',()=>command(type.toLowerCase(),{name}),localeMessage('Play {name}',{name})),
    small('close',()=>{if(confirm(localeMessage('Delete “{name}”?',{name})))command('delete'+type,{name})},localeMessage('Delete {name}',{name})))),()=>JSON.stringify(read()))
  redraw()
  const poseRow=row(poseName,button(localeMessage('Save pose'),()=>store('Pose',poseName)))
  return [
    group(localeMessage('Host override · Start a move'),kind,joint,side,scale,
      box(button(localeMessage('Play now'),()=>{const item=step();if(item)command('move',{steps:[item]})},'main'),button(localeMessage('Add step'),add),button(localeMessage('Stop'),()=>command('thaw')))),
    group(['Routine',count],list,note(localeMessage('Add moves or saved poses in order. Run the sequence on your selection.')),row(routineName,save,tryAll),shelf('Routine',routines)),
    group(localeMessage('Saved poses'),note(localeMessage('Use Freeze while dragging to hold a position, then save it here.')),poseRow,shelf('Pose',poses))
  ]
}

function scenery(c,app,stage,set){
  const link=note(localeMessage('Local stage link'))
  const copy=button(localeMessage('Copy link'),()=>app.copyStream({cam:'stage'}))
  c.bind(()=>{copy.disabled=!app.status()?.liveUrl})
  const backdrops=[['dusk',localeMessage('Sunset')],['tide',localeMessage('Moonlight')],['open',localeMessage('Open air')]]
  const looks=backdrops.map(([id,label])=>button(label,()=>set({backdrop:id}),'',{value:id}))
  c.bind(()=>{for(const b of looks)b.setAttribute('aria-pressed',b.value===stage().backdrop)})
  return [
    group(localeMessage('Stream camera'),segments(c,[['full',localeMessage('Full body')],['close',localeMessage('Close-up')],['orbit',localeMessage('Slow orbit')]],
      ()=>stage().camera,v=>{set({camera:v});app.look('Stage')},'Stage camera'),
      row(link,copy),note(localeMessage('Use this OBS Browser source at 1920 × 1080 or 1080 × 1920. The camera follows your choice.'))),
    group(localeMessage('Backdrop'),h('div.stage-looks',{role:'group','aria-label':localeMessage('Backdrop')},looks),
      c.slider(localeMessage('Spotlight'),{min:0,max:1,step:.05,get:()=>stage().light,set:light=>set({light}),show:v=>Math.round(100*v)+'%'}),
      c.toggle(localeMessage('Show floor marks'),()=>stage().marks,marks=>set({marks}))),
    group(localeMessage('Rhythm'),c.toggle(localeMessage('Music beat'),()=>stage().beat,beat=>set({beat})),
      c.slider(localeMessage('Tempo'),{min:60,max:180,get:()=>stage().bpm,set:bpm=>set({bpm}),show:v=>Math.round(v)+' bpm'}),
      note(localeMessage('The beat follows Music volume. For studio playback, turn sound on and raise Background music in Settings.')))
  ]
}

function audience(c,app){
  // Keep the immediate server reply until the regular studio status poll
  // catches up. Never publish the moderation queue in a world packet.
  let reply=null,last,serial=Promise.resolve()
  const read=()=>{
    const status=app.status()?.stage
    if(status!==last){last=status;reply=null}
    return reply||status||{}
  }
  const command=(op,data={})=>{
    serial=serial.then(async()=>{
      const next=await app.room.api('stage',{op,...data})
      last=app.status()?.stage;reply=next;app.refresh()
    }).catch(e=>app.toast(e.message))
  }
  const enabled=()=>!!read().enabled,current=()=>read().current,poll=()=>read().poll,queue=()=>read().queue||[]
  const notice=note(),headline=h('div.stage-current'),counter=h('span'),stats=note()
  const finish=button(localeMessage('Finish'),()=>command('finish',{id:current()?.id})),clear=sure(localeMessage('Clear queue'),()=>command('clear'),undefined,'stage-label')
  const vote=button(localeMessage('Broadcast vote'),()=>command('poll',{ids:queue().slice(0,3).map(q=>q.id)}),'main'),close=button(localeMessage('Pick winner'),()=>command('close'))
  const cancel=button(localeMessage('Cancel vote'),()=>command('cancel'),'quiet'),remaining=h('span')
  const summary=q=>localeMessage('{who} · {user} · {mode}',{who:cap(q.who),user:q.user,mode:localeMessage(q.mode==='order'?'Order':'Ask')})
  const choices=c.list(()=>poll()?.options.map((q,i)=>h('li',null,
    h('b',null,i+1),h('div',null,q.text,h('small',null,summary(q))),h('b',null,q.votes))),()=>JSON.stringify(poll()?.options))
  const waiting=c.list(()=>{
    const locked=new Set(poll()?.options.map(q=>q.id))
    const rows=queue()
    if(!rows.length)return h('li.empty',null,localeMessage('Waiting for the next wish.'))
    return rows.map((q,i)=>{
      const action=(icon,op,title,off=false)=>{
        const b=small(icon,()=>command(op,op==='play'?{id:q.id,mode:q.mode}:{id:q.id}),title);b.disabled=off;return b
      }
      return h('li.stage-request',null,h('div',null,q.text,h('small',null,summary(q)),q.held&&h('small',{'data-held':''},msg('Held until you allow it.')),q.mode==='order'&&!read().autoOrders&&
        h('small',null,msg('Order wishes wait for Send to Orders.')),!locked.has(q.id)&&
        button(localeMessage('Send to Orders'),()=>command('order',{id:q.id}),'',{disabled:!enabled()||!!current()})),
        locked.has(q.id)?h('small',null,localeMessage('In vote')):row(
          action('play','play',localeMessage('Play this wish'),!enabled()||!!current()),
          action('up','up',localeMessage('Earlier'),!i||locked.has(rows[i-1]?.id)),
          action('down','down',localeMessage('Later'),i===rows.length-1||locked.has(rows[i+1]?.id)),
          action('close','drop',localeMessage('Remove this wish'))))
    })
  },()=>JSON.stringify([enabled(),!!current(),read().autoOrders,queue(),poll()?.options.map(q=>q.id)]))
  c.bind(()=>{
    const s=read(),q=current(),round=poll(),count=queue().length
    text(counter,localeMessage('{count} waiting',{count}))
    const feedback=app.room.h.stage?.failure||(s.waiting&&!q?s.waiting:s.notice)
    notice.hidden=!feedback;text(notice,feedback==='Order wishes wait for Send to Orders.'?msg('Order wishes wait for Send to Orders.'):feedback||'')
    headline.hidden=finish.hidden=!q
    if(q)text(headline,[summary(q),q.text,s.waiting|| (s.pending?localeMessage('Waiting for delivery…'):'')].filter(Boolean).join('\n'))
    vote.hidden=!!round;vote.disabled=!enabled()||count<2
    close.hidden=cancel.hidden=choices.hidden=!round;clear.disabled=!count
    text(remaining,round?localeMessage('{seconds} s left',{seconds:Math.ceil(round.left)}):'')
    const n=s.counts||{}
    text(stats,localeMessage('{blocked} blocked · {early} too soon · {full} over limit',{blocked:n.blocked||0,early:n.cooldown||0,full:n.full||0}))
  })
  const user=h('input',{value:'Test viewer',maxLength:25,'aria-label':localeMessage('Test viewer name')})
  const message=h('input',{placeholder:'!leo wave',maxLength:240,'aria-label':localeMessage('Test chat message'),autocomplete:'off'})
  const buttonTry=h('button',null,localeMessage('Send')),form=h('form.row',null,message,buttonTry),result=h('p.note',{'aria-live':'polite'})
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!message.value.trim()||buttonTry.disabled)return
    const sample=message.value.trim();buttonTry.disabled=true
    try{
      const data=await app.room.api('try',{user:user.value.trim()||'Test viewer',text:sample})
      text(result,data.result||localeMessage('No stage command found.'))
      if(message.value.trim()===sample)message.select()
      await app.poll()
    }catch(e){text(result,e.message)}
    finally{buttonTry.disabled=false}
  }
  const number=(key,title,min,max)=>c.line(title,()=>read()[key],v=>{
    if(v.trim()&&Number.isInteger(+v)&&v>=min&&v<=max)command('set',{[key]:+v})
    else app.toast(localeMessage('Choose a whole number from {min} to {max}.',{min,max}))
  },{type:'number',min,max,step:1})
  const modes=['wave','spin','dance','bow','clap','free'].map(kind=>
    h('div.row.stage-mode-row',null,h('span.grow',null,kind==='free'?localeMessage('Free text'):cap(kind)),c.segments([['ask',localeMessage('Ask')],['order',localeMessage('Order')]],
      ()=>read().modes?.[kind],mode=>command('mode',{kind,mode}),localeMessage('{kind} requests',{kind:cap(kind)}))))
  return [
    group(['Viewer requests',counter],c.toggle(localeMessage('Accept stage commands'),enabled,enabled=>command('set',{enabled}),
      localeMessage('Twitch, YouTube and local tests share this queue. Turning it off pauses the queue and ends the current card.')),
      c.toggle(localeMessage('Viewer orders go to Orders by themselves'),()=>read().autoOrders,autoOrders=>command('set',{autoOrders}),
        localeMessage('Short commands set to Order use the same queue and limits. Review free text before sending it.')),
      notice,headline,box(finish,clear),waiting),
    group(['Audience vote',remaining],choices,box(vote,close,cancel),
      note(localeMessage('Review the first two or three wishes. Opening a vote puts them on stream, including free text. Viewers type 1, 2 or 3. The winner goes first.'))),
    group(localeMessage('Local test chat'),user,form,result,
      note(localeMessage('Try !leo wave, !nia spin, !both dance or !leo act like a robot. A test can appear on stream.'))),
    group(localeMessage('Who decides?'),note(msg('Ask lets them choose. Order requires the act. Viewers have no authority over private matters. They invent their own performance for free text.')),modes,
      c.toggle(localeMessage('Auto-play short commands'),()=>read().auto,auto=>command('set',{auto}),
        localeMessage('For commands set to Ask. One at a time, 30 seconds apart. Free text always waits for review.'))),
    group(localeMessage('Limits'),h('div.two',null,number('cooldown',localeMessage('Cooldown (s)'),0,300),number('limit',localeMessage('Per viewer'),1,5)),number('seconds',localeMessage('Vote duration (s)'),10,120),stats)
  ]
}

export function stagePanel(c,app){
  const {room}=app,stage=()=>room.s.stage||{},person=n=>stage().people?.[n]||{}
  const draft=drafts.get(app)||{who:'both',steps:[],tab:'direct'};drafts.set(app,draft)
  const root=h('div.stage-console'),padState=h('small')
  const set=data=>room.send('stage','set',data)
  const command=(op,data={})=>room.send('stage',op,{who:draft.who,...data})
  let active=false
  const arm=button(localeMessage('Enable controls'),()=>direct.enable(),'main')
  const direct=directControls(app,root,()=>draft.who,v=>{
    if(v!==undefined){
      active=v;arm.setAttribute('aria-pressed',v);const label=v?localeMessage('Stop controls'):localeMessage('Enable controls');text(arm.firstChild,label);localize(arm,label,'title')
    }
    return active
  },padState)
  c.onClose?.(()=>{if(active)direct.disable()})
  const select=n=>{if(draft.who!==n)direct.disable();draft.who=n;app.refresh()}
  const bring=who=>{direct.disable();select(who);command('bring');app.look('Stage')}
  const preview=button([icon('eye'),caption(localeMessage('Preview'),localeMessage('Preview'))],()=>{direct.disable();app.look(app.view==='Stage'?'Orbit':'Stage')},'bare',
    {title:localeMessage('Toggle between the Stage camera and the free studio view')})
  const start=button(localeMessage('Open stage'),()=>{set({active:true});app.look('Stage')},'main')
  const close=sure(localeMessage('Close stage'),()=>{direct.disable();set({active:false});if(app.view==='Stage')app.look('Orbit')},localeMessage('Release both?'),'stage-label')
  const heading=h('h2',null,localeMessage('Stage'),h('span.grow'),preview,start,close)
  const cards=cast.map(n=>{
    const state=h('small.stage-label'),b=button([h('b',null,h('i'),n),state],()=>select(n),'',{value:n,style:{'--who':app.tone(n)}})
    c.bind(()=>{
      const p=person(n)
      b.disabled=!room.s.people?.[n];b.setAttribute('aria-pressed',draft.who==='both'||draft.who===n)
      const what=p.frozen?localeMessage('Frozen'):p.pull?words(p.pull):p.mirror?localeMessage('Mirrors {name}',{name:p.mirror}):p.move||(!p.on?localeMessage('Off stage'):localeMessage('On stage'))
      const status=p.keep?localeMessage('{status} · Kept',{status:what}):what
      text(state,status);localize(state,status,'title')
    })
    return b
  })
  const both=button(localeMessage('Both'),()=>select('both'))
  const keep=button(localeMessage('Keep here'),()=>{command('keep');app.look('Stage')},'',
    {title:localeMessage('Bring the selection if needed and keep them here until Release')})
  const release=button(localeMessage('Release'),()=>{direct.disable();command('release')},'quiet',
    {title:localeMessage('End all stage overrides and let the selection leave')})
  const limits=note(),override=h('span.stage-override',null,localeMessage('Host override'))
  const targets=group(null,
    box(...[['Leo','Bring Leo','Bring Leo on stage'],['Nia','Bring Nia','Bring Nia on stage'],['both','Bring both','Bring both on stage']].map(([n,label,aria])=>button(localeMessage(label),()=>bring(n),'',{'aria-label':localeMessage(aria)}))),
    h('div.stage-cast',{role:'group','aria-label':localeMessage('Who to control')},cards,both),box(keep,release),limits)
  const freeze=button(localeMessage('Freeze'),()=>direct.freeze()),thaw=button(localeMessage('Unfreeze'),()=>{direct.stop();command('thaw')},'',
    {title:localeMessage('End the pose, move or mirror. Keep here stays on.')})
  const mirror=n=>{direct.disable();select(n);command('mirror')}
  const control=group(['Direct control',override],box(arm,freeze,thaw),
    note(localeMessage('Drag the torso to move, Shift-drag to turn. Pull a hand, foot or head. Shift-drag changes depth. F freezes the pose. Esc stops control.')),
    h('div.stage-keys',null,h('kbd',null,'W A S D'),h('span',null,localeMessage('Move')),h('kbd',null,'Q E'),h('span',null,localeMessage('Turn'))),
    note(localeMessage('Gamepad sticks move and turn. Y freezes, X releases the pose and B stops control.')),padState)
  const mirrorGroup=group(localeMessage('Mirror a partner'),
    box(button(localeMessage('Leo follows Nia'),()=>mirror('Leo')),button(localeMessage('Nia follows Leo'),()=>mirror('Nia'))),
    note(localeMessage('Unfreeze stops mirroring. Residents can still think and speak while you control their bodies.')))
  const speed=group(localeMessage('Slow motion'),segments(c,[[1,localeMessage('Normal')],[.5,localeMessage('½ speed')],[.25,localeMessage('¼ speed')]],
    ()=>stage().speed,v=>set({speed:v}),localeMessage('Stage speed')),note(localeMessage('Slows the whole world and the beat while the stage is open. Voices and thoughts keep their own pace.')))
  const panes={
    direct:h('div',null,control,mirrorGroup,speed),
    moves:h('div',null,composer(c,app,draft,command)),
    set:h('div',null,scenery(c,app,stage,set)),
    chat:h('div',null,audience(c,app))
  }
  function show(id){
    if(id!=='direct'&&active)direct.disable()
    draft.tab=id
    for(const [key,node] of Object.entries(panes))node.hidden=id!==key
    targets.hidden=id!=='direct'&&id!=='moves'
  }
  const tabs=segments(c,[['direct',localeMessage('Direct')],['moves',localeMessage('Moves')],['set',localeMessage('Set')],['chat',localeMessage('Viewers')]],()=>draft.tab,show,localeMessage('Stage controls'))
  c.bind(()=>{
    const on=!!stage().active,selected=names(draft.who).map(person)
    start.hidden=on;close.hidden=!on
    preview.setAttribute('aria-pressed',app.view==='Stage')
    keep.setAttribute('aria-pressed',selected.every(p=>p.keep))
    both.setAttribute('aria-pressed',draft.who==='both')
    freeze.setAttribute('aria-pressed',selected.every(p=>p.frozen))
    arm.disabled=!active&&(!on||room.s.paused||!selected.every(p=>p.on))
    padState.hidden=!padState.textContent
    override.classList.toggle('on',active||selected.some(p=>p.override))
    const info=names(draft.who).map(n=>person(n).limit?n+' · '+person(n).limit:'').filter(Boolean).join(' · ')
    limits.hidden=!info;text(limits,info)
  })
  for(const [id,pane] of Object.entries(panes))onReveal(pane,()=>{show(id);app.refresh?.()})
  root.append(heading,tabs,targets,...Object.values(panes));show(draft.tab)
  return [root]
}
