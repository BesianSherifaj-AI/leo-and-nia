// Optional viewer journal. Only the merged public snapshot goes in. No world
// commands, camera controls, permission requests, network or recording hooks.
import {createMoments} from './moments.js'
import {createDiscovery} from './discovery.js'
import {clearMessage,isMessage,localize,msg} from './lang.js'

const places={garden:'Garden',gallery:'Gallery',world:'Valley',build:'Building rug',score:'Basketball hoop',site:'Outdoor builds'}
// Event text can contain dedications, chat or free-form notes. Use only the
// activity type, except for the engine's fixed, bounded gardening vocabulary.
const actions={
  garden:'tended the garden',gallery:'hung a drawing',world:'moved a build into the valley',
  build:'started a build',score:'scored a basket',site:'updated an outdoor build',
  cook:'cooked a dish',draw:'worked on a drawing',invent:'made an invention',
  music:'played music',game:'finished a round of tic-tac-toe',lights:'changed the lights',
  fun:'shared a high five',weather:'changed the weather'
}
const gardenAction=/^(planted a|watered the|harvested a) (carrot|potato|tomato|onion|corn|basil|pumpkin|strawberry|sunflower|tulip|lavender)$/
const validTime=t=>Number.isFinite(t)&&t>=0
const validName=n=>typeof n==='string'&&/^\p{L}[\p{L}\p{N}' -]{0,15}$/u.test(n)
const clean=v=>typeof v==='string'?v.slice(0,64).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim():''
const tail=(v,n)=>Array.isArray(v)?v.slice(-n):[]
function projects(s){
  const list=[],p=s.plot,total=p?.total??p?.cells?.length
  if(validTime(p?.at)&&p.at<=s.time+.01&&!p.secret&&!p.private&&validName(p.by)&&p.by!=='You'&&Number.isSafeInteger(p.done)&&p.done>=0&&Number.isSafeInteger(total)&&total>=p.done){
    const label=clean(p.name)||'Building rug'
    list.push({key:'rug:'+p.at+':'+p.by+':'+label,label,place:'Building rug',detail:p.done+(p.open?'':' of '+total)+' blocks placed'})
  }
  for(const m of tail(s.makes,16).reverse()){
    if(!Number.isSafeInteger(m?.id)||m.id<=0||m.private||m.secret||!validTime(m.at)||m.at>s.time+.5||!validName(m.by)||m.by==='You')continue
    const label=clean(m.name)||'Outdoor build '+m.id
    list.push({key:'site:'+m.id+':'+m.at+':'+m.by,label,place:'Site '+m.id,detail:m.done?'Marked finished':m.open?'Open for work':'Closed'})
  }
  return list
}

// One explicit selection. Keep only the current public window and twelve
// matched observations. A missing project is not evidence that it finished.
export function createFollowing(){
  let choices=[],window=[],rows=[],selected=null,latest=0,time=-1,unread=0
  function clear(){
    choices=[];window=[];rows=[];selected=null;latest=0;time=-1;unread=0
  }
  function matches(e){
    return selected?.key==='person:'+e.who||selected?.key==='place:'+e.kind
  }
  function select(key){
    selected=choices.find(q=>q.key===key)??null
    unread=0
    rows=selected?.detail?[{at:time,label:selected.label,detail:selected.detail}]:window.filter(matches).reverse().slice(0,12)
    return !!selected
  }
  function update(s){
    if(!validTime(s?.time)||!s.minds||!Array.isArray(s.events))return false
    const head=s.events.at(-1)?.id
    const reset=s.time<time||(Number.isSafeInteger(head)&&head<latest)
    if(reset)clear()
    time=s.time
    const names=Object.keys(s.minds).filter(n=>n!=='You'&&validName(n)&&(!s.people||Object.hasOwn(s.people,n))).slice(0,30)
    const next=[
      ...names.map(label=>({key:'person:'+label,label,group:'Residents'})),
      ...Object.entries(places).map(([kind,label])=>({key:'place:'+kind,label,group:'Places'})),
      ...projects(s).map(p=>({...p,group:'Projects'}))
    ]
    let changed=reset||next.length!==choices.length||next.some((q,i)=>q.key!==choices[i].key||q.label!==choices[i].label)
    choices=next
    window=[]
    let last=0
    for(const e of tail(s.events,24)){
      if(!Number.isSafeInteger(e?.id)||e.id<=last||!validTime(e.at)||e.at>time+.01)continue
      last=e.id
      if(e.private||e.secret||!names.includes(e.who)||typeof e.kind!=='string'||!Object.hasOwn(actions,e.kind))continue
      const detail=e.kind==='garden'&&typeof e.text==='string'&&gardenAction.test(e.text)?e.text:actions[e.kind]
      const item={who:e.who,kind:e.kind,at:e.at,label:e.who,detail}
      window.push(item)
      if(e.id>latest&&matches(item)){rows.unshift(item);unread++;changed=true}
    }
    latest=Math.max(latest,last)
    if(selected){
      const now=choices.find(q=>q.key===selected.key)
      if(!now&&!selected.missing){
        selected={...selected,missing:true};changed=true
      }else if(now){
        if(now.detail&&(now.detail!==selected.detail||now.label!==selected.label)){
          rows.unshift({at:time,label:now.label,detail:now.detail});unread++;changed=true
        }
        selected=now
      }
    }
    rows.length=Math.min(12,rows.length);unread=Math.min(12,unread)
    return changed
  }
  return {update,select,clear,read(){unread=0},
    get choices(){return choices},get selected(){return selected},get rows(){return rows},get unread(){return unread}}
}
// All markup lives in a shadow root so the studio and OBS layout keep their own
// typography, absolute positioning and keyboard controls.
const sections=[
  ['chronicle',msg('Recap'),'M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 14h3m2 0h3m-8 3h3'],
  ['clips',msg('Marks'),'M6 4h12v17l-6-4-6 4z'],
  ['together',msg('Together'),'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M3 20v-2a6 5 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m1 3q4 1 4 6'],
  ['creations',msg('Made'),'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5'],
  ['following',msg('Follow'),'M6 17l-3 2h18l-3-2v-6a6 6 0 1 0-12 0zM10 22h4M12 3V2']
]
const pad=n=>String(Math.floor(n)).padStart(2,'0')
const stamp=at=>validTime(at)?[pad(at/3600),pad(at/60%60),pad(at%60)].join(':'):''
const logo='M2 17l6-9 6 9m-3-4 4-5 7 9M2 20h20M12 3v2m6 0 2-2M4 3l2 2'
const set=(n,value)=>{if(isMessage(value))localize(n,value);else{clearMessage(n);n.textContent=value}}
const node=(tag,cls,text)=>{
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(text!=null)set(n,text)
  return n
}
function icon(d){
  const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true')
  p.setAttribute('d',d);s.append(p);return s
}
function button(label,run,cls=''){
  const b=node('button',cls,isMessage(label)?label:label)
  b.type='button';b.addEventListener('click',run);return b
}
function saveJSON(json){
  const a=node('a'),url=URL.createObjectURL(new Blob([json],{type:'application/json'}))
  a.href=url;a.download='egg-bookmarks.json'
  try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

export function installReturn({features={},mount=globalThis.document?.body}={}){
  const tabs=sections.filter(([key])=>features[key]!==false)
  if(!tabs.length)return {update(){},destroy(){}}
  const host=node('div'),root=host.attachShadow({mode:'open'}),style=node('link')
  host.dataset.eggJournal='';host.hidden=true
  style.rel='stylesheet';style.href=new URL('./return.css',import.meta.url).href
  style.onload=()=>{host.hidden=false}
  style.onerror=()=>{host.remove();console.warn('Could not load the journal stylesheet.')}
  const launcher=button(msg('Journal'),()=>open(true),'launch'),count=node('span','badge')
  launcher.prepend(icon(logo));launcher.append(count);count.hidden=true
  const box=node('aside','panel'),header=node('header'),title=node('h2','',msg('Field journal'))
  box.id='journal';box.hidden=true;localize(box,msg('Field journal'),'aria-label')
  launcher.setAttribute('aria-controls',box.id);launcher.setAttribute('aria-expanded','false')
  const close=button('',()=>open(false),'close')
  localize(close,msg('Close journal'),'aria-label');close.append(icon('M6 6l12 12M6 18 18 6'))
  header.append(icon(logo),title,close)
  const nav=node('nav'),main=node('section'),footer=node('footer'),status=node('span','status')
  const outside=node('span','sr')
  outside.setAttribute('role','status')
  status.setAttribute('role','status');status.setAttribute('aria-atomic','true')
  nav.setAttribute('role','tablist');localize(nav,msg('Journal sections'),'aria-label')
  main.id='entries';main.setAttribute('role','tabpanel');main.tabIndex=0
  const intro=node('div','intro')
  const start=button(msg('Start journal'),()=>{
    active=true;intro.hidden=true;main.hidden=nav.hidden=footer.hidden=false
    show(current)
  },'primary')
  intro.append(node('h3','',msg('Catch up while you watch')),
    node('p','',msg('Keep recent public updates in this tab, even with the panel closed. Stopping, reloading or rewinding the world erases the journal.')),
    node('p','',msg('No account, uploads or recordings. Your choices never direct the residents.')),start)
  const stop=button(msg('Erase & stop'),()=>{
    active=false;moments?.clear();moments?.pictures(false);discovery?.clear();follow?.clear()
    haveSnapshot=false;main.replaceChildren();main.hidden=nav.hidden=footer.hidden=true
    intro.hidden=false;current=tabs[0][0];announce('');set(outside,'');indicators();start.focus()
  },'link')
  footer.append(status,stop)
  nav.hidden=main.hidden=footer.hidden=true
  box.append(header,intro,nav,main,footer)
  root.append(style,launcher,box,outside);mount.append(host)

  const has=key=>tabs.some(([name])=>name===key)
  const moments=has('chronicle')||has('clips')?createMoments({chronicle:has('chronicle'),clips:has('clips')}):null
  const discovery=has('together')||has('creations')?createDiscovery({together:has('together'),creations:has('creations')}):null
  const follow=has('following')?createFollowing():null
  let active=false,current=tabs[0][0],haveSnapshot=false,away=0,lastTime=-1
  function announce(text){set(status,text)}
  function open(value){
    if(!value&&active&&current==='chronicle')moments.seen()
    set(outside,'')
    box.hidden=!value;launcher.hidden=value;launcher.setAttribute('aria-expanded',String(value))
    if(!value){main.replaceChildren();launcher.focus()}
    else if(!active)start.focus()
    else show(current)
    indicators()
  }
  box.addEventListener('keydown',e=>{
    e.stopPropagation()
    if(e.key==='Escape'){e.preventDefault();open(false)}
  })
  const buttons=new Map()
  for(const [key,label,path] of tabs){
    const b=button(label,()=>show(key))
    b.id='tab-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls',main.id)
    b.prepend(icon(path));buttons.set(key,b);nav.append(b)
  }
  nav.addEventListener('keydown',e=>{
    const at=tabs.findIndex(([key])=>key===current)
    const next={ArrowRight:at+1,ArrowLeft:at-1,Home:0,End:tabs.length-1}[e.key]
    if(Number.isInteger(next)){e.preventDefault();show(tabs[(next+tabs.length)%tabs.length][0])}
  })
  function show(key){
    if(current==='chronicle'&&key!==current)moments.seen()
    current=key;announce(msg('On in this tab'))
    if(key==='chronicle')away=moments.read().unseen
    for(const [name,b] of buttons){
      b.setAttribute('aria-selected',String(name===key));b.tabIndex=name===key?0:-1
    }
    main.setAttribute('aria-labelledby',buttons.get(key).id);main.scrollTop=0
    buttons.get(key).focus();render();indicators()
  }
  function indicators(){
    const updates=follow?.unread||0,unseen=moments?.read().unseen||0
    count.hidden=!updates&&!unseen;count.textContent=updates?'+'+updates:String(unseen)
    localize(launcher,updates?msg('Journal · {count} follow updates',{count:updates}):unseen?msg('Journal · {count} new entries',{count:unseen}):msg('Journal'),'aria-label')
    for(const [key,label] of tabs){
      const n=key==='following'?updates:key==='chronicle'?unseen:0,b=buttons.get(key)
      b.toggleAttribute('data-new',n>0&&key!==current);localize(b,n?msg('{label} · {count} new',{label:String(label),count:n}):label,'aria-label')
    }
  }
  const empty=text=>node('p','empty',text)
  const option=(label,value)=>{const item=new Option(String(label),value);if(isMessage(label))localize(item.firstChild,label);return item}
  function heading(target,text,note){
    target.append(node('h3','',text),node('p','sub',note))
  }
  function card(label,detail,at){
    const item=node('article'),copy=node('div','copy')
    copy.append(node('h4','',label))
    if(detail)copy.append(node('p','',detail))
    if(validTime(at))copy.append(node('small','time',stamp(at)))
    item.append(copy);return item
  }
  function drawMoments(view){
    const {entries,marks,pictures,unseen,lost,limit}=moments.read()
    function mark(id){
      const ok=moments.mark(id)
      announce(ok?msg('Bookmark saved'):marks.length>=limit?msg('Remove a mark first'):haveSnapshot?msg('Already marked'):msg('Waiting for the world'))
      if(ok)render()
    }
    const recap=current==='chronicle'
    if(recap){
      heading(view,away&&unseen?msg('While you were away'):msg('Recent changes'),
        (lost?lost+' older updates no longer fit. ':'')+'Observed in this tab · world time')
      const label=node('label','switch'),check=node('input')
      check.type='checkbox';check.checked=pictures;check.dataset.control='pictures'
      check.addEventListener('change',()=>{moments.pictures(check.checked);render()})
      label.append(check,msg('Illustrate new changes'));view.append(label)
      if(!entries.length)view.append(empty(msg('Changes will appear here after the next public update. Illustrations are local diagrams.')))
    }else{
      heading(view,msg('Clip bookmarks'),msg('World timestamps for your own recording. No video is saved.'))
      const row=node('div','tools'),add=button(msg('Mark now'),()=>mark(),'primary')
      add.disabled=!haveSnapshot||marks.length>=limit;add.dataset.control='mark'
      const download=button(msg('Export JSON'),()=>saveJSON(moments.exportJSON()),'secondary')
      download.disabled=!marks.length;download.dataset.control='export'
      row.append(add,download);view.append(row,node('p','sub',msg('{count} of {limit} marks · metadata only',{count:marks.length,limit})))
      if(!marks.length)view.append(empty(has('chronicle')?msg('Mark the current moment or bookmark a change from Recap.'):msg('Mark the current moment to save its timestamp.')))
    }
    const saved=new Set(marks.map(m=>m.id))
    for(const e of recap?entries:marks){
      const item=card(e.title,'',e.time)
      if(e.image?.startsWith('data:image/svg+xml')){
        const picture=node('img');picture.src=e.image;picture.alt='';item.prepend(picture)
      }
      if(recap&&e.fresh)item.dataset.new=''
      if(!recap)item.querySelector('small').textContent=e.stamp
      localize(item.querySelector('small'),msg('World time · observed {time}',{time:e.utc}),'title')
      if(has('clips')){
        const marked=saved.has(e.id)
        const b=button('',()=>{
          if(recap&&!marked)mark(e.id)
          else{moments.remove(e.id);render();announce(msg('Bookmark removed'))}
        },'icon'+(marked&&recap?' saved':''))
        localize(b,msg(recap&&!marked?'Bookmark {title} {time}':'Remove bookmark for {title} {time}',{title:e.title,time:e.stamp}),'aria-label')
        b.append(icon(recap?sections[1][2]:'M6 6l12 12M6 18 18 6'))
        b.dataset.control='mark-'+e.id;item.append(b)
      }
      view.append(item)
    }
  }
  function drawDiscovery(view){
    if(current==='together'){
      heading(view,msg('Shared history'),'Joint credits and activities · world time')
      const pairs=discovery.together()
      if(!pairs.length)view.append(empty(msg('A shared credit or a completed game will appear here.')))
      for(const {pair,entries} of pairs){
        view.append(node('h4','group',pair.join(' & ')))
        for(const row of entries)view.append(card(row.title,row.detail,row.at))
      }
    }else{
      heading(view,msg('The collection'),'Creations with public credits · world time')
      const collection=discovery.creations()
      if(!collection.length)view.append(empty(msg('Finished work will appear here when it has a public credit.')))
      for(const row of collection){
        const item=card(row.title,row.detail,row.at),swatch=node('div','palette')
        const credit=node('p','credit',msg('Credit · {names}',{names:row.by.join(' & ')}))
        item.querySelector('.copy').insertBefore(credit,item.querySelector('small'))
        for(const color of row.colors.slice(0,5))if(/^#[0-9a-f]{6}$/i.test(color)){
          const chip=node('i');chip.style.backgroundColor=color;swatch.append(chip)
        }
        if(swatch.childElementCount)item.prepend(swatch)
        view.append(item)
      }
    }
  }
  function drawFollowing(view){
    heading(view,msg('Following'),msg('Choose one resident, place or project. Updates stay in this tab.'))
    const pick=node('select'),groups=new Map()
    pick.dataset.control='follow';localize(pick,msg('Follow activity'),'aria-label')
    pick.append(option(msg('Choose what to follow'),''))
    for(const q of follow.choices){
      if(!groups.has(q.group)){
        const group=node('optgroup');localize(group,msg(q.group==='Residents'?'Residents':q.group==='Places'?'Places':'Projects'),'label');groups.set(q.group,group);pick.append(group)
      }
      groups.get(q.group).append(option(q.place?msg('{label} · {place}',{label:q.label,place:q.place}):q.label,q.key))
    }
    const chosen=follow.selected
    if(chosen?.missing)pick.append(option(msg('{name} (unavailable)',{name:chosen.label}),chosen.key))
    pick.value=chosen?.key||''
    pick.addEventListener('change',()=>{follow.select(pick.value);render();indicators();announce(follow.selected?msg('Following {name}',{name:follow.selected.label}):msg('Stopped following'))})
    view.append(pick)
    if(!chosen){view.append(empty(msg('Choose a subject for in-page updates. Projects include the current rug build and up to 16 recent outdoor sites.')));return}
    const row=node('div','tools')
    row.append(node('strong','',chosen.label),button(msg('Unfollow'),()=>{
      follow.select('');render();indicators();main.querySelector('select').focus();announce(msg('Stopped following'))
    },'link'))
    view.append(row,node('p','sub',msg('Up to 12 observations · world time')))
    if(chosen.missing)view.append(empty(msg('This subject is no longer in the latest snapshot.')))
    if(!follow.rows.length)view.append(empty(msg('No matching public activity yet.')))
    for(const q of follow.rows){
      const item=card(q.label,q.detail,q.at)
      item.prepend(icon(sections[4][2]));view.append(item)
    }
    follow.read()
  }
  function render(){
    if(!active||box.hidden)return
    const old=root.activeElement?.dataset?.control,top=main.scrollTop
    const view=document.createDocumentFragment()
    if(current==='following')drawFollowing(view)
    else if(current==='together'||current==='creations')drawDiscovery(view)
    else drawMoments(view)
    main.replaceChildren(view)
    if(old)([...main.querySelectorAll('[data-control]')].find(n=>n.dataset.control===old&&!n.disabled)||buttons.get(current)).focus({preventScroll:true})
    main.scrollTop=top
  }
  return {
    update(s){
      if(!active||!validTime(s?.time))return
      const first=!haveSnapshot
      if(!first&&s.time<lastTime){away=0;set(outside,'');announce(msg('World rewound · journal cleared'))}
      lastTime=s.time;haveSnapshot=true
      const m=moments?.update(s),d=discovery?.update(s),f=follow?.update(s)
      if(!first&&!m&&!d&&!f)return
      if(f&&follow.unread){
        const message=msg('New · {name}',{name:follow.selected.label})
        if(box.hidden)set(outside,message)
        else announce(message)
      }
      if(first||(current==='following'?f:current==='together'||current==='creations'?d:m))render()
      indicators()
    },
    destroy(){
      active=false;moments?.clear();discovery?.clear();follow?.clear();host.remove()
    }
  }
}
