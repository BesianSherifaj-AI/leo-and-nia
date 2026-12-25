// The host's studio. Everything here is a request to the worker or the local server.
import {connect} from './remote.js'
import {createScene} from './scene.js'
import {createDirector} from './director.js'
import {createSound} from './sound.js'
import {catalog} from './agenda.js'
import {paintPiece} from './decor.js'
import {weathers,moods} from './places.js'
import {Vector3} from './vendor/three.module.min.js'

const $=id=>document.getElementById(id),all=(q,root=document)=>[...root.querySelectorAll(q)]
const store={get(k){try{return sessionStorage.getItem(k)}catch{return null}},set(k,v){try{sessionStorage.setItem(k,v)}catch{}}}
// The key arrives in the address fragment, which browsers never send anywhere.
const key=location.hash.slice(1)||store.get('studio')||''
store.set('studio',key);history.replaceState(null,'','/')
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n}
const button=(label,run,cls)=>{const b=el('button',label,cls);b.type='button';b.onclick=run;return b}
const text=(n,v)=>{if(n.textContent!==String(v))n.textContent=v}
const editing=n=>document.activeElement===n
let toastTimer
function toast(message){text($('toast'),message);$('toast').classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),4200)}

const scene=createScene($('world'),n=>{tab('minds');document.getElementById('person-'+n)?.scrollIntoView({block:'start'})},false,null,{ratio:1.5,pixels:2_600_000})
const director=createDirector(),sound=createSound(key,{music:0})
let room,view='Orbit',channel='Room',current='chat',status=null,wasInside=false

// ---- Camera -----------------------------------------------------------------
const views=[['Orbit','Free camera'],['Live','Director'],['Top','From above'],['Leo','Leo’s eyes'],['Nia','Nia’s eyes']]
for(const [id,label] of views){const b=button(label,()=>look(id));b.dataset.view=id;$('views').append(b)}
const inside=button('Step inside',()=>{const on=!room.h.inside;room.send('inside',on);look(on?'Walk':'Orbit')});$('views').append(inside)
function look(id){view=id;for(const b of all('[data-view]'))b.setAttribute('aria-pressed',b.dataset.view===id)}
look('Orbit')
const held=new Set(),walkKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'])
const typing=e=>/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
addEventListener('keydown',e=>{if(typing(e)||!room?.h.inside||!walkKeys.has(e.code))return;e.preventDefault();held.add(e.code);room.send('keys',[...held])})
addEventListener('keyup',e=>{if(held.delete(e.code))room?.send('keys',[...held])})
addEventListener('blur',()=>{if(held.size){held.clear();room?.send('keys',[])}})
setInterval(()=>{if(held.size)room.send('keys',[...held])},180)
for(const id of ['apple','orange','block','ball','pen','eraser','spray'])$('item').append(new Option(id[0].toUpperCase()+id.slice(1),id))
for(const b of all('[data-body]'))b.onclick=()=>{
  const op=b.dataset.body
  if(op==='jump')return room.send('jump')
  if(op==='accept'){const from=['Leo','Nia'].find(n=>room.s.people[n].offer==='You');return from?room.send('body','accept',from):toast('Nobody is offering you anything.')}
  room.send('body',op,op==='take'?$('item').value:undefined,'right')
}

// ---- Tabs and chat ------------------------------------------------------------
function tab(name){
  current=name
  for(const b of all('[data-tab]'))b.setAttribute('aria-selected',b.dataset.tab===name)
  for(const t of all('.tab'))t.hidden=t.id!=='tab-'+name
  if(room?.live)refresh(true)
}
for(const b of all('[data-tab]'))b.onclick=()=>tab(b.dataset.tab)
const notes={Room:'Everyone hears this, and answers are shown on the stream.',Leo:'Private. Only Leo reads this, and it never reaches the stream.',Nia:'Private. Only Nia reads this, and it never reaches the stream.'}
for(const c of ['Room','Leo','Nia'])$('channels').append(Object.assign(button(c,()=>pickChannel(c)),{value:c}))
function pickChannel(c){channel=c;for(const b of $('channels').children)b.setAttribute('aria-pressed',b.value===c);text($('channelNote'),notes[c]);drawn='';messages()}
let drawn=''
function messages(){
  const rows=(room?.h.chat||[]).filter(m=>m.channel===channel).slice(-120),box=$('messages'),id=channel+rows.at(-1)?.id+rows.length
  if(id===drawn)return
  drawn=id
  const low=box.scrollHeight-box.scrollTop-box.clientHeight<90
  box.replaceChildren(...rows.length?rows.map(m=>{const d=el('div',null,'msg '+m.from),b=el('b',m.from);d.style.setProperty('--who','var(--'+m.from+')');d.append(b,document.createTextNode(m.text));return d})
    :[el('p',channel==='Room'?'Say hello, or try “Nia, draw a fox” or “build a lighthouse”.':'Nothing here yet.','empty')])
  if(low||rows.at(-1)?.from==='You')box.scrollTop=box.scrollHeight
}
$('composer').onsubmit=e=>{e.preventDefault();const v=$('text').value.trim();if(!v)return;room.send('chat',channel,v);$('text').value=''}
$('text').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('composer').requestSubmit()}}
pickChannel('Room')

// ---- Stream settings ------------------------------------------------------------
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('liveUrl').value);toast('Link copied. Paste it into an OBS Browser source.')}catch{$('liveUrl').select();toast('Press Ctrl+C to copy the link.')}}
$('twitch').onsubmit=async e=>{
  e.preventDefault()
  try{await room.api('chat',{channel:status?.audience.state!=='off'?'':$('channel').value});await poll()}catch(x){toast(x.message)}
}
$('try').onsubmit=async e=>{
  e.preventDefault();const v=$('tryText').value.trim();if(!v)return
  const say={cooldown:'Too soon after the last one from the same viewer.',blocked:'The filter stopped that message.',vote:'Vote counted.'}
  try{const {result}=await room.api('try',{user:'Test viewer '+Math.ceil(Math.random()*900),text:v});toast(result?say[result]||'Added to the requests.':'That is not a command, so nothing happens.');$('tryText').value=''}catch(x){toast(x.message)}
}
for(const i of all('[data-set]'))i.onchange=()=>room.send('setting',i.dataset.set,i.checked)
for(const i of all('[data-range],[data-choice]'))i.onchange=()=>room.send('setting',i.dataset.range||i.dataset.choice,Number(i.value))
$('pollNow').onclick=()=>{room.send('poll');toast('Viewers can vote with 1, 2 or 3 for one minute.')}
$('showTitle').onchange=()=>room.send('setting','title',$('showTitle').value)
for(const id of ['goalLabel','goalMode','goalNow','goalTarget'])$(id).onchange=()=>room.send('setting','goal',{label:$('goalLabel').value,mode:$('goalMode').value,now:$('goalNow').value,target:$('goalTarget').value})

// ---- Residents ------------------------------------------------------------------
const people={}
function person(n){
  const root=el('section',null,'person');root.id='person-'+n;root.style.setProperty('--who','var(--'+n+')')
  const head=el('header'),now=el('span');head.append(el('b',n),now,button('Stop',()=>room.send('stop',n)))
  const bars=el('div',null,'moods'),bar={}
  for(const [k,label] of [['energy','Energy'],['fun','Fun'],['social','Company'],['create','Creativity']]){const d=el('div',label),i=el('i'),u=el('u');i.append(u);d.append(i);bars.append(d);bar[k]=u}
  const what=el('select'),idea=el('input');what.setAttribute('aria-label','Activity for '+n);idea.placeholder='Idea (optional)';idea.setAttribute('aria-label','Idea');idea.maxLength=120
  for(const [k,v] of Object.entries(catalog))what.append(new Option(v.label,k))
  const go=el('form',null,'row');go.append(what,idea,el('button','Do it','main'));go.onsubmit=e=>{e.preventDefault();room.send('direct',n,what.value,idea.value);idea.value=''}
  const field=(label,node)=>{const f=el('label',null,'field');f.append(el('span',label),node);return f}
  const persona=el('textarea');persona.rows=3;persona.maxLength=300;persona.onchange=()=>room.send('persona',n,persona.value)
  const guidance=el('textarea');guidance.rows=2;guidance.maxLength=800;guidance.placeholder='Private notes only '+n+' sees';guidance.onchange=()=>room.send('settings',n,'guidance',guidance.value)
  const free=el('label',null,'switch'),check=el('input');check.type='checkbox';check.onchange=()=>room.send('settings',n,'initiative',check.checked);free.append(check,el('span','Free time: chooses what to do'))
  const eye=el('div',null,'eye'),img=el('img'),trace=el('small');img.alt='What '+n+' last looked at';eye.append(img,trace)
  root.append(head,bars,go,free,field('Personality',persona),field('Guidance',guidance),eye);$('tab-minds').append(root)
  return {now,bar,persona,guidance,check,eye,img,trace}
}
function residents(){
  for(const n of Object.keys(room.h.minds||{})){
    const p=people[n]??=person(n),m=room.h.minds[n],pub=room.s.minds[n],d=pub.doing
    text(p.now,(pub.host?'Listening to you: '+room.h.statuses[n].toLowerCase():pub.label)+(d?.title?', '+d.title:'')+(d?.ask?' for '+d.ask:'')+(d?.thought?'. Thinks: '+d.thought:''))
    for(const k in p.bar)p.bar[k].style.width=m.mood[k]+'%'
    if(!editing(p.persona))p.persona.value=m.persona||''
    if(!editing(p.guidance))p.guidance.value=m.guidance||''
    p.check.checked=!!m.initiative
    const f=room.h.frames?.[n];p.eye.hidden=!f
    if(f){if(f.eye&&p.img.src!==f.eye)p.img.src=f.eye;p.img.hidden=!f.eye;const a=f.trace?.output?.actions;text(p.trace,'Last look. '+(f.trace?.error||f.trace?.rejected||(a?.length?'Chose: '+a.map(t=>t.op+(t.target?' '+t.target:'')).join(', '):f.trace?.delivered||'Thinking…')))}
  }
}

// ---- World ------------------------------------------------------------------------
$('hour').oninput=()=>room.send('sky',{hour:Number($('hour').value)})
$('rate').onchange=()=>room.send('sky',{rate:Number($('rate').value)})
const cap=t=>t[0].toUpperCase()+t.slice(1)
for(const w of weathers)$('weather').append(Object.assign(button(cap(w),()=>room.send('sky',{weather:w})),{value:w}))
for(const w of moods)$('lights').append(Object.assign(button(cap(w)+' lights',()=>room.send('sky',{lights:w})),{value:w}))
const resets={Environment:'Room',Creations:'Builds and gallery',Minds:'Chats and minds',Skills:'Skill counts',Everything:'Everything'}
for(const [id,label] of Object.entries(resets)){
  let armed=0
  const b=button(label,()=>{
    if(Date.now()-armed<4000){room.send('reset',id);armed=0;text(b,label);toast(label+' cleared.');return}
    armed=Date.now();text(b,'Clear '+label.toLowerCase()+'?');setTimeout(()=>text(b,label),4000)
  })
  $('resets').append(b)
}
let shownWorld=''
function world(){
  const s=room.s;if(!editing($('hour')))$('hour').value=s.sky.hour
  text($('hourText'),String(Math.floor(s.sky.hour)).padStart(2,'0')+':'+String(Math.floor(s.sky.hour%1*60)).padStart(2,'0'))
  if(!editing($('rate')))$('rate').value=[0,.5,1,3].reduce((a,b)=>Math.abs(b-s.sky.rate)<Math.abs(a-s.sky.rate)?b:a)
  for(const b of $('weather').children)b.setAttribute('aria-pressed',b.value===s.sky.weather)
  for(const b of $('lights').children)b.setAttribute('aria-pressed',b.value===s.sky.lights)
  const id=[s.world.length,s.world.at(-1)?.id,s.gallery.map(g=>g.id),s.notes2.at(-1)?.id].join('/')
  if(id===shownWorld)return
  shownWorld=id
  $('valley').replaceChildren(...s.world.length?[...s.world].reverse().map(w=>{const li=el('li');li.append(el('span',w.name),el('small',(w.ask?'for '+w.ask+', ':'')+'by '+w.by));return li}):[el('small','Finished builds move outside and stay there.')])
  $('gallery').replaceChildren(...s.gallery.length?[...s.gallery].reverse().map(g=>{const d=el('div'),c=el('canvas');c.width=320;c.height=200;paintPiece(c,g.lines);d.append(c,el('small',g.title));return d}):[el('small','Finished drawings hang here.')])
  $('notebook').replaceChildren(...s.notes2.length?[...s.notes2].reverse().slice(0,8).map(t=>{const d=el('div');d.append(el('p',t.text),el('small',t.by));return d}):[el('small','They write here when they feel like it.')])
}

// ---- Status from the server ---------------------------------------------------------
$('pause').onclick=()=>room.send('pause',!room.s.paused)
$('sound').onclick=()=>{const on=$('sound').getAttribute('aria-pressed')!=='true';$('sound').setAttribute('aria-pressed',on);text($('sound'),on?'Sound on':'Sound off');if(on)sound.start();sound.set('master',on?.9:0)}
$('quit').onclick=()=>{room.send('quit');text($('coverText'),'Saving…');$('cover').className=''}
$('model').onchange=async()=>{
  const want=$('model').value;$('model').disabled=true;text($('link'),want==='none'?'Unloading the model…':'Loading the model…')
  try{status=want==='none'?await room.api('unload'):await room.api('model',{model:want})}catch(e){toast(e.message)}finally{$('model').disabled=false;await poll()}
}
function meter(id,used,limit){$(id).style.width=Math.min(100,100*used/limit)+'%';text($(id+'Text'),used.toFixed(1)+' / '+limit+' GB');$(id).closest('.meter').classList.toggle('high',used>limit)}
async function poll(){
  if(!room?.live)return
  try{status=await room.api('status')}catch{return}
  const {memory:m,audience:a,windows:w}=status
  if(m.gpu)meter('vram',m.gpu.used,m.vramLimit);else text($('vramText'),'No NVIDIA card')
  meter('ram',m.ram,m.ramLimit)
  if(!editing($('model'))&&!$('model').disabled){
    const now=status.ready?status.model+':'+status.device:'none'
    $('model').replaceChildren(new Option('Scripted demo (no AI)','none'),new Option('Best that fits','auto'),...status.options.map(o=>Object.assign(new Option(o.label+(o.ok||o.id===now?'':', needs '+o.need+' GB'),o.id),{disabled:!o.ok&&o.id!==now})))
    $('model').value=now
  }
  $('model').title=status.detail
  text($('link'),status.detail+(status.ready&&status.pace?' · last answer took '+status.pace+' s':''))
  $('liveUrl').value=status.liveUrl
  text($('windows'),w.stream?w.stream+(w.stream===1?' stream window is':' stream windows are')+' connected.':'No stream window is connected yet.')
  const live=a.state!=='off';text($('join'),live?'Disconnect':'Connect');if(live&&!editing($('channel')))$('channel').value=a.channel;$('channel').disabled=live
  text($('chatState'),{off:'Read only. No password or login is used.',connecting:'Connecting to '+a.channel+'…',reconnecting:'Lost the connection. Trying again…',live:'Reading '+a.channel+'. '+a.active+' people chatted in the last 10 minutes, '+a.requests+' requests, '+a.blocked+' blocked.'}[a.state])
}
setInterval(poll,3000)
function show(){
  const h=room.h,s=h.settings;if(!s)return
  for(const i of all('[data-set]'))i.checked=s[i.dataset.set]!==false&&!!s[i.dataset.set]
  for(const i of all('[data-range],[data-choice]'))if(!editing(i))i.value=s[i.dataset.range||i.dataset.choice]
  const fill=(id,v)=>{if(!editing($(id)))$(id).value=v}
  fill('showTitle',s.title);fill('goalLabel',s.goal.label);fill('goalMode',s.goal.mode);fill('goalTarget',s.goal.target);fill('goalNow',s.goal.mode==='builds'?room.s.show.goal.now:s.goal.now);$('goalNow').disabled=s.goal.mode==='builds'
  $('pollNow').disabled=!!room.s.poll
  const rows=[...h.requests].sort((a,b)=>(a.status==='held'?0:1)-(b.status==='held'?0:1)||b.weight-a.weight||a.at-b.at),id=rows.map(r=>r.id+r.status).join()
  text($('queueCount'),rows.length||'')
  if($('queue').dataset.id===id)return
  $('queue').dataset.id=id
  $('queue').replaceChildren(...rows.length?rows.map(r=>{const li=el('li'),d=el('div');d.append(el('span',r.idea||catalog[r.kind]?.label||r.kind),el('small',(catalog[r.kind]?.label||'Question')+(r.user?' for '+r.user:'')));li.append(d);if(r.status==='held')li.append(button('Allow',()=>room.send('approve',r.id),'main'));li.append(button('Remove',()=>room.send('drop',r.id)));return li}):[el('small','Requests from chat appear here.')])
}
function refresh(force){
  if(!room.h.minds||!room.s.minds)return
  text($('pause'),room.s.paused?'Resume':'Pause');text(inside,room.h.inside?'Step out':'Step inside');$('body').hidden=!room.h.inside
  if(wasInside&&!room.h.inside&&view==='Walk')look('Orbit')
  wasInside=room.h.inside
  if(current==='chat')messages()
  if(current==='show')show()
  if(current==='minds')residents()
  if(current==='place')world()
}
room=connect(key,{
  ready(){poll()},change(){refresh()},error:toast,
  state(v){
    $('cover').className=v==='live'?'off':''
    text($('coverText'),v==='denied'?'This window belongs to an earlier session. Close it and start the Egg again.':v==='live'?'':'Reconnecting…')
    if(v==='live')poll()
  },
  closed(){$('cover').className='';text($('coverText'),'Everything is saved. You can close this window.');setTimeout(()=>window.close(),1500)}
})
tab('chat')
let last=performance.now()
function frame(now){
  requestAnimationFrame(frame)
  const dt=Math.min(.1,(now-last)/1000);last=now
  const s=room.view()
  if(!s.people||document.hidden)return
  scene.render(s,view==='Live'?director.update(s,dt,scene.setShot,Vector3):view,dt)
  const c=s.caption,on=!!c&&s.time>=c.at-.1&&s.time<c.until+.3;if(on)text($('caption'),c.who+': '+c.text);$('caption').classList.toggle('on',on)
  sound.update(s)
}
requestAnimationFrame(frame)
window.egg={room,scene}
