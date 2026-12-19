import { mountVoice } from './voice.js';
import {hearingRange,distance} from './mind.js';
const $=id=>document.getElementById(id);
const set=(el,s)=>{if(el.textContent!==s) el.textContent=s;};
export function mountChat(player,sims,world) {
  let to=null,expanded=false,latest=0;
  const room=$('chat'), input=$('message'), log=$('log'), channels=[$('room'),$('Leo'),$('Nia')];
  function append(rows){
    const follow=!expanded||log.hidden||log.scrollHeight-log.scrollTop-log.clientHeight<24;
    log.append(rows);
    while(log.children.length>100)log.firstChild.remove();
    log.hidden=false;
    if(follow)log.scrollTop=log.scrollHeight;
  }
  function line(speaker,text,channel=null,meta='') {
    const row=document.createElement('div');
    row.className='message';
    const label=document.createElement('strong');
    label.textContent=speaker;
    label.dataset.who=speaker;
    const kind=document.createElement('small');
    kind.textContent=channel?'Private · '+channel.name:meta;
    row.append(label);
    if (kind.textContent) row.append(kind);
    row.append(document.createTextNode(text));
    return row;
  }
  new ResizeObserver(()=>{
    document.body.style.setProperty('--lines',log.offsetHeight+'px');
  }).observe(log);
  function notice(text) { append(line('SIM',text));latest=world.clock()+13; }
  function choose(a) {
    to=a;
    channels.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===(to?sims.indexOf(to)+1:0))));
    input.placeholder=to?'Message '+to.name+' privately…':'Say something in the room…';
  }
  function inRange(){return sims.filter(a=>distance(a,player)<=(a.profile?.hearingRange??hearingRange));}
  const voice=mountVoice(input,channels,world,notice,()=>{});
  function send(e) {
    e.preventDefault();
    const value=input.value.trim();
    if(!value||voice.busy())return;
    if(world.paused)return notice('Resume the room before speaking.');
    if(!world.connected||!world.send({type:'chat',text:value,to:to?.name||''}))return notice('Waiting for the room to reconnect.');
    input.value='';input.blur();
  }
  let displayed=0,session=-1,paused;
  function receive(f){
    if(session!==f.session||displayed>f.serial){
      session=f.session;log.replaceChildren();displayed=0;
    }
    if(f.log.length&&f.log.at(-1).id>displayed){
      const rows=document.createDocumentFragment();
      for(const m of f.log.slice(-100)){
        if(m.id<=displayed)continue;
        rows.append(line(m.from,m.text,m.to?{name:m.to}:null,m.meta));
        displayed=m.id;latest=m.at+10;
      }
      append(rows);
    }
    if(f.paused!==paused){
      paused=f.paused;world.release();
      $('toggleIcon').setAttribute('d',paused?'M8 5l10 7-10 7Z':'M9 6v12m6-12v12');
      $('live').title=(paused?'Resume':'Pause')+' simulation';
      $('live').setAttribute('aria-label',$('live').title);
    }
  }
  function expand(value) {
    expanded=value;
    room.classList.toggle('expanded',expanded);
    $('history').setAttribute('aria-expanded',String(expanded));
    log.hidden=!log.childElementCount;
    log.scrollTop=log.scrollHeight;
  }
  $('talk').addEventListener('submit',send);
  $('history').onclick=()=>expand(!expanded);
  channels.forEach((btn,i)=>btn.onclick=()=>{choose(sims[i-1]||null);input.focus();});
  input.onkeydown=e=>{if(e.key==='Escape'){input.blur();expand(false);}};
  input.onfocus=world.release;
  document.querySelector('canvas').addEventListener('pointerdown',()=>{if(expanded)expand(false);input.blur();});
  choose(null);
  const draft=sessionStorage.getItem('sim-draft');
  if(draft){
    sessionStorage.removeItem('sim-draft');
    const [msg,recipient]=JSON.parse(draft);
    input.value=msg;choose(sims.find(a=>a.name===recipient)||null);
  }
  let last='';
  function update(eye) {
    const n=inRange(), busy=sims.filter(a=>a.brain.queued>0&&(!to||a===to));
    const state=!world.connected?'Connecting':world.paused?'Paused':sims.every(a=>a.online===false)?'Offline':sims.some(a=>a.online===false)?'Reconnecting':sims.every(a=>a.online)?'Live':'Connecting';
    set($('state'),state);
    if($('live').dataset.state!==state) $('live').dataset.state=state;
    const status=world.paused||!world.connected?state:busy.length?
      busy.map(a=>a.name).join(' & ')+(busy.every(a=>a.brain.busy)?' replying…':' queued'):
      to?'Private':n.length+' in range';
    set($('range'),status);
    if(!expanded && world.clock()>latest) log.hidden=true;
    voice.setPaused(world.paused||!world.connected);
    for (const a of sims) {
      const channel=$(a.name);
      const offline=String(a.online===false), tip='Private message to '+a.name+' · '+a.brain.status;
      if(channel.dataset.offline!==offline) channel.dataset.offline=offline;
      if(channel.title!==tip) channel.title=tip;
    }
    const cap=eye?(eye.online===false?'LM Studio unavailable':eye.caption||'Looking…'):'';
    if(cap!==last){set($('description'),cap);last=cap;}
  }
  return {receive,notice,update};
}
