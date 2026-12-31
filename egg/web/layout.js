import {localize,msg} from './lang.js'
import {button,icon,h} from './ui.js'

const states=new Set(['closed','normal','full'])
const clamp=(n,low,high)=>Math.max(low,Math.min(high,n))
const classState=(node,name,on)=>{if(node.classList.contains(name)!==on)node.classList.toggle(name,on)}

export function initialLayout(prefs={}){
  return {
    crew:states.has(prefs.crewState)?prefs.crewState:prefs.crew===false?'closed':'normal',
    side:states.has(prefs.sideState)?prefs.sideState:prefs.side===false?'closed':'normal',
    crewWidth:Number.isFinite(prefs.crewWidth)?prefs.crewWidth:216,
    sideWidth:Number.isFinite(prefs.sideWidth)?prefs.sideWidth:370
  }
}

export function layoutTracks(width,{crew='normal',side='normal',crewWidth=216,sideWidth=370}={}){
  const left=crew==='normal'?clamp(crewWidth,190,Math.max(190,width-360-(side==='normal'?300:0))):0
  const right=side==='normal'?clamp(sideWidth,300,Math.max(300,width-360-left)):0
  return {left,right,stage:Math.max(0,width-left-right)}
}

export function draggedWidth(which,x,viewport,rtl,otherWidth){
  const minimum=which==='crew'?190:300,width=which==='crew'?(rtl?viewport-x:x):(rtl?x:viewport-x)
  return clamp(width,minimum,Math.max(minimum,viewport-360-otherWidth))
}

export function createRefreshGate(run,{interval=250,now=()=>performance.now(),schedule=(f,ms)=>setTimeout(f,ms),cancel=id=>clearTimeout(id)}={}){
  let last=-Infinity,timer=null,pending=false,closed=false
  const request=()=>{
    if(closed)return
    pending=true
    if(timer!==null)return
    const wait=Math.max(0,interval-(now()-last))
    timer=schedule(()=>{
      timer=null
      if(closed||!pending)return
      pending=false;last=now();run()
    },wait)
  }
  return {request,dispose(){closed=true;pending=false;if(timer!==null)cancel(timer);timer=null}}
}

export function createLayout({prefs,keep=()=>{},scene,observerEvent,getPanel=()=>null,getActivePanel=()=>null,onSide=()=>{}}){
  const root=document.documentElement,body=document.body
  const value=initialLayout(prefs),defaults={crew:216,side:370}
  value.crewWidth=clamp(value.crewWidth,190,Math.max(190,innerWidth-360));value.sideWidth=clamp(value.sideWidth,300,Math.max(300,innerWidth-360))
  const handles=new Map(),grips=new Map(),settings=new WeakMap()
  let hidden=false,sleeping=false,awakeTimer=0,searchTimer=0,drag=null,sideVisible
  const visible=which=>!hidden&&value[which]!=='closed'&&!(value[which]==='normal'&&value[which==='crew'?'side':'crew']==='full')
  const store=()=>{
    prefs.crew=value.crew!=='closed';prefs.side=value.side!=='closed'
    prefs.crewState=value.crew;prefs.sideState=value.side
    prefs.crewWidth=value.crewWidth;prefs.sideWidth=value.sideWidth
    keep()
  }
  const tickSettings=()=>{
    const panel=getPanel(),on=!hidden&&value.side==='full'&&getActivePanel()==='settings'
    if(panel)settingsLayout(panel,on)
    const shouldSleep=on
    if(shouldSleep!==sleeping){sleeping=shouldSleep;scene?.sleep?.(sleeping)}
  }
  const apply=save=>{
    const track=layoutTracks(innerWidth,value)
    if(root.style.getPropertyValue('--layout-crew')!==track.left+'px')root.style.setProperty('--layout-crew',track.left+'px')
    if(root.style.getPropertyValue('--layout-side')!==track.right+'px')root.style.setProperty('--layout-side',track.right+'px')
    for(const key of ['crew','side'])for(const state of states)classState(body,'layout-'+key+'-'+state,value[key]===state)
    classState(body,'layout-empty',value.crew==='closed'&&value.side==='closed'&&!hidden)
    const left=document.getElementById('crew'),right=document.getElementById('side')
    if(left&&left.hidden!==(value.crew==='closed'||value.side==='full'))left.hidden=value.crew==='closed'||value.side==='full'
    if(right&&right.hidden!==(value.side==='closed'||value.crew==='full'))right.hidden=value.side==='closed'||value.crew==='full'
    for(const [key,grip] of grips){
      const now=String(Math.round(key==='crew'?track.left:track.right))
      if(grip.getAttribute('aria-valuenow')!==now)grip.setAttribute('aria-valuenow',now)
      const most=String(Math.max(300,innerWidth-360))
      if(grip.getAttribute('aria-valuemax')!==most)grip.setAttribute('aria-valuemax',most)
    }
    for(const [key,box] of handles){
      const state=value[key],toggle=box.querySelector('[data-layout-toggle]'),full=box.querySelector('[data-layout-full]')
      const toggleTitle=key==='crew'?(state==='closed'?msg('Open residents ['):msg('Close residents [')):
        (state==='closed'?msg('Open settings ]'):msg('Close settings ]')),toggleIcon=state==='closed'?'down':'close'
      if(toggle.dataset.state!==state){
        toggle.dataset.state=state;localize(toggle,toggleTitle,'title');localize(toggle,toggleTitle,'aria-label')
      }
      if(toggle.dataset.icon!==toggleIcon){toggle.dataset.icon=toggleIcon;toggle.replaceChildren(icon(toggleIcon))}
      const fullTitle=state==='full'?msg('Return to normal size'):msg('Use full window'),pressed=String(state==='full'),fullIcon=state==='full'?'down':'up'
      if(full.getAttribute('aria-pressed')!==pressed){
        localize(full,fullTitle,'title');localize(full,fullTitle,'aria-label');full.setAttribute('aria-pressed',pressed)
      }
      if(full.dataset.icon!==fullIcon){full.dataset.icon=fullIcon;full.replaceChildren(icon(fullIcon))}
      const off=hidden||value[key==='crew'?'side':'crew']==='full';if(box.hidden!==off)box.hidden=off
    }
    if(value.crew==='closed'&&value.side==='closed'&&!hidden)wake()
    else body.classList.remove('layout-awake')
    tickSettings()
    const side=visible('side')
    if(side!==sideVisible){sideVisible=side;onSide(side)}
    if(save)store()
  }
  function settingsLayout(panel,on){
    const old=settings.get(panel)
    if(!on){
      if(!old)return
      panel.classList.remove('settings-full')
      panel.replaceChildren(old.title,...old.groups)
      settings.delete(panel);return
    }
    if(old)return
    const title=panel.firstElementChild,groups=[...panel.children].slice(1)
    if(!title)return
    const head=h('div.settings-head',null,h('label',null,h('span',null,msg('Find a setting')),h('input',{type:'search',placeholder:msg('Search settings'),maxLength:100,'aria-label':msg('Search settings')})),h('div.settings-results',{role:'listbox'}))
    const sections=h('nav.settings-sections',{'aria-label':msg('Settings sections')})
    const grid=h('div.settings-grid')
    const jump=group=>{group.scrollIntoView({behavior:'smooth',block:'start'});group.classList.add('search-hit');clearTimeout(searchTimer);searchTimer=setTimeout(()=>group.classList.remove('search-hit'),900);group.querySelector('input,select,button')?.focus({preventScroll:true})}
    for(const group of groups){
      const heading=group.querySelector('h3'),label=heading?.dataset.enLabel?msg(heading.dataset.enLabel):null
      if(label)sections.append(button(label,()=>jump(group),'section-link'))
      grid.append(group)
    }
    const query=head.querySelector('input'),results=head.querySelector('.settings-results')
    query.oninput=()=>{
      const term=query.value.trim().toLocaleLowerCase(),found=term?groups.filter(group=>group.textContent.toLocaleLowerCase().includes(term)).slice(0,8):[]
      results.replaceChildren(...found.map(group=>{
        const heading=group.querySelector('h3'),label=heading?.dataset.enLabel
        return label?button(msg(label),()=>{jump(group);results.replaceChildren();results.hidden=true},'search-result',{role:'option'}):null
      }).filter(Boolean))
      results.hidden=!found.length
    }
    results.hidden=true;panel.replaceChildren(title,head,sections,grid);panel.classList.add('settings-full');settings.set(panel,{title,groups})
  }
  const resize=(which,event)=>{
    if(value[which]==='closed'){value[which]='normal';apply(false)}
    drag={which};event.currentTarget.setPointerCapture?.(event.pointerId);event.preventDefault()
  }
  const widen=(which,x,rtl)=>{
    const other=which==='crew'?'side':'crew',otherWidth=value[other]==='normal'?value[other+'Width']:0
    value[which+'Width']=draggedWidth(which,x,innerWidth,rtl,otherWidth)
  }
  const isRtl=()=>getComputedStyle(root).direction==='rtl'
  const move=event=>{
    if(!drag)return
    widen(drag.which,event.clientX,isRtl())
    apply(false)
  }
  // The same edge with the keyboard: Left and Right move it 24 pixels.
  const nudge=(which,event)=>{
    const step=event.key==='ArrowLeft'?-24:event.key==='ArrowRight'?24:0
    if(!step||event.ctrlKey||event.altKey||event.metaKey||value[which]!=='normal')return
    event.preventDefault()
    const rtl=isRtl(),width=layoutTracks(innerWidth,value)[which==='crew'?'left':'right']
    widen(which,((which==='crew')!==rtl?width:innerWidth-width)+step,rtl)
    apply(true)
  }
  const end=event=>{if(observerEvent?.(event))return;if(!drag)return;drag=null;store()}
  const makeHandle=which=>{
    const box=h('div.layout-edge.'+which,{role:'group','aria-label':which==='crew'?msg('Residents panel'):msg('Settings panel')})
    const toggle=button(icon('down'),()=>set(which,value[which]==='closed'?'normal':'closed'),'edge-action',{ 'data-layout-toggle':'',title:msg('Toggle panel')})
    const full=button(icon('up'),()=>set(which,value[which]==='full'?'normal':'full'),'edge-action',{'data-layout-full':'',title:msg('Use full window')})
    const grip=h('button.resize-grip',{type:'button',title:msg('Drag to resize'), 'aria-label':which==='crew'?msg('Resize residents panel'):msg('Resize settings panel'),role:'separator','aria-orientation':'vertical','aria-valuemin':0})
    grip.onpointerdown=e=>resize(which,e)
    grip.onkeydown=e=>nudge(which,e)
    grip.ondblclick=e=>{e.preventDefault();value[which+'Width']=defaults[which];apply(true)}
    box.append(toggle,full,grip);document.body.append(box);handles.set(which,box);grips.set(which,grip)
  }
  const set=(which,state)=>{
    if(!['crew','side'].includes(which)||!states.has(state))return
    if(value[which]===state)return
    value[which]=state
    if(state==='full'&&value[which==='crew'?'side':'crew']==='full')value[which==='crew'?'side':'crew']='normal'
    apply(true)
  }
  const toggle=(which,full=false)=>set(which,full?(value[which]==='full'?'normal':'full'):(value[which]==='closed'?'normal':'closed'))
  const back=()=>{if(value.side==='full')set('side','normal');else if(value.crew==='full')set('crew','normal');else hidden=false;apply(false)}
  const clean=on=>{hidden=!!on;classState(body,'clean',hidden);apply(false)}
  const wake=()=>{
    body.classList.add('layout-awake');clearTimeout(awakeTimer)
    awakeTimer=setTimeout(()=>body.classList.remove('layout-awake'),3000)
  }
  makeHandle('crew');makeHandle('side')
  const onMove=event=>{if(observerEvent?.(event))return;if(drag)move(event);if(body.classList.contains('layout-empty')&&!hidden)wake()}
  const onResize=()=>apply(false)
  const onKeyDown=event=>{
    if(observerEvent?.(event))return
    const target=event.target
    if(event.defaultPrevented||document.querySelector('dialog[open]')||target?.shadowRoot)return
    if(event.key==='Escape'&&!hidden&&(value.side==='full'||value.crew==='full')){event.preventDefault();back();return}
    if(/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName||'')||target?.matches?.('input,select,textarea,[contenteditable]'))return
    if(event.code==='BracketLeft'||event.code==='BracketRight'){event.preventDefault();toggle(event.code==='BracketLeft'?'crew':'side',event.shiftKey);return}
    if(body.classList.contains('layout-empty')&&!hidden)wake()
  }
  document.addEventListener('pointermove',onMove)
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end)
  window.addEventListener('blur',end);window.addEventListener('resize',onResize)
  document.addEventListener('keydown',onKeyDown)
  apply(false)
  return {set,toggle,back,clean,state:which=>value[which],visible,settings:settingsLayout,apply,
    resetWidth(which){value[which+'Width']=defaults[which];apply(true)},
    dispose(){clearTimeout(awakeTimer);clearTimeout(searchTimer);document.removeEventListener('pointermove',onMove);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);document.removeEventListener('keydown',onKeyDown);window.removeEventListener('blur',end);window.removeEventListener('resize',onResize);for(const box of handles.values())box.remove();if(sleeping)scene?.sleep?.(false)}}
}
