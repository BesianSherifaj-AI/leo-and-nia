import {settingsEditor} from './profiles.js';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(n=>String(n).padStart(2,'0')).join(':');
const percent=v=>Math.round((v||0)*100);
const mark=(id,v)=>$(id).setAttribute('aria-pressed',String(v));
const text=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
const html=(el,s)=>{if(el._last!==s){el.innerHTML=s;el._last=s;}};
const metric=(x,title)=>'<span class="metric"><b>'+esc(x)+'</b>'+title+'</span>';
const heading=t=>'<h3>'+t+'</h3>';
const card=(title,value,kind='',meta='')=>'<div class="pad '+esc(kind)+'"><small>'+esc(meta)+'</small><b>'+esc(title)+'</b><p>'+esc(value)+'</p></div>';
const pretty=v=>JSON.stringify(v,null,2);
const angles=pose=>Object.entries(pose).map(([k,v])=>k+' '+(typeof v==='number'?v+'°':angles(v))).join(' · ');
const touch=c=>[c.material,c.motion,c.location&&c.location.map(x=>x.toFixed(2)).join(' / ')+' m',
  Number.isFinite(c.speed)?c.speed.toFixed(2)+' m/s':''].filter(Boolean).join(' · ');
const resets={
  room:'Restore positions, postures, objects and clean surfaces. Keep histories, landmarks and skills. Clear remembered object positions.',
  minds:'Clear both histories, maps, goals and the shared chat. Keep room positions, marks and learned skills.',
  skills:'Forget learned motor skills for both residents. Keep both maps, histories and the room.',
  all:'Clear the room, clock, conversations, memories and learned skills for both residents.'
};
function hand(name,h){
  return '<div class="split"><b>'+name+' hand</b><span>'+(h.grip?'Gripping':h.pressure?'Touching':'Free')+'</span></div>'+
    '<div class="hand">'+['Thumb','Index','Middle','Ring','Little'].map((n,i)=>
      '<div class="digit"><div class="gauge '+(h.pads[i]>.01?'touching':'')+'" title="Flexion '+percent(h.fingers[i])+'% · pressure '+percent(h.pads[i])+'%"><span style="height:'+percent(h.fingers[i])+'%"></span></div>'+n+'</div>').join('')+'</div>'+
    '<div class="note">'+esc(h.holding||'Empty')+' · '+Math.round((h.loadKg||0)*1000)+' g · load '+percent(h.strain)+'% · slip '+Math.round((h.slipSpeed||0)*1000)+' mm/s</div>'+
    '<div class="note">Palm '+[h.x,h.y,h.z].map(x=>x.toFixed(2)).join(' / ')+' m · wrist '+[h.pitch,h.yaw,h.roll].map(x=>Math.round(x*57.296)+'°').join(' ')+(h.commandError?' · '+Math.round(h.commandError*100)+' cm short':'')+'</div>';
}
function body(a){
  const s=a.senses;
  return '<div class="summary">'+metric(s.posture,'Posture')+metric(s.pitch+'°','Head tilt')+metric(s.moving+' m/s','Speed')+'</div>'+
    card('Support',s.support+' · '+s.motion+(s.blocked?' · '+s.blocked+' blocked':''),'feedback')+
    hand('Left',s.left)+hand('Right',s.right)+'<p>Fill shows finger curl. Amber outlines show pressure.</p>'+
    (s.pocket?heading('Belt pocket')+card(s.pocket.item||'Empty', ['left','right'].map(side=>{
      const h=s.pocket[side];return side+' · '+(h.ready?'ready':h.reason||'out of reach');
    }).join(' / '),'feedback',Math.round(s.pocket.loadKg*1000)+' g'):'')+
    (s.jointsDeg?card('Joint angles',angles(s.jointsDeg)):'')+
    (s.floorGapMm?card('Floor clearance',Object.entries(s.floorGapMm).map(([k,v])=>k+' '+v+' mm').join(' · ')):'')+
    heading('Touch')+(s.contacts.length?'<p>Location relative to the body · left, up, forward</p>'+s.contacts.map(c=>card(c.part,touch(c),'feedback',percent(c.pressure)+'%')).join(''):'Clear')+
    (s.console?card('Control panel',s.console.display,'intent',s.console.reachable?'Within reach':'In view'):'')+
    heading('In sight')+(Object.entries(s.visible).map(([id,v])=>'<span class="chip">'+esc(id)+' · '+v.range.toFixed(1)+' m · '+v.eyes+'</span>').join('')||'No identified objects')+
    heading('Other senses')+card('Smell',s.smell)+(s.proximity?card('Proximity cues',s.proximity.map(v=>v.rightDegrees+'° at '+v.clearance+' m').join(', ')||'Clear'):'')+
    (a.brain.history.filter(e=>e.kind==='sound').slice(-3).map(e=>card('Heard',e.text,'',time(e.at))).join(''));
}
function roles(b){
  const info=b.parallel;
  if(!info)return '';
  const names={self:'Self & belongings',movement:'Movement',decision:'Proposed intention',thinking:'Visual observation'};
  return heading('Parallel inference')+
    '<p>Turn '+esc(info.turn)+' · '+esc(info.model)+' · '+(b.secret?'Private':'Room')+'</p>'+
    Object.entries(names).map(([key,title])=>{
      const r=info.roles[key];
      return card(title,r.note||'No observation','',r.ms+' ms · '+r.tokens+' tokens');
    }).join('')+
    card('Context reserve',info.reserve+' tokens held back per '+info.budget+' token budget. Four histories compact together.\n'+
      'Largest history · '+Math.round(100*Math.max(...Object.values(info.stored))/info.threshold)+'% to compression'+
      (info.lastSync!=null?'\nLast synchronized at '+time(info.lastSync):''),'feedback',info.cycles+' compressions');
}
function mind(a){
  const b=a.brain,last=b.history.filter(e=>e.kind==='feedback').at(-1);
  const result=b.history.filter(e=>e.kind==='outcome').at(-1);
  return '<div class="summary">'+metric(b.latency?b.latency+' ms':'—','Last reply')+metric(b.age==null?'—':b.age.toFixed(1)+' s','Image age')+metric(b.expired||0,'Expired')+'</div>'+
    card('Last model response',b.context?.models?'Thinking · '+b.context.models.thinking+'\nVision · '+b.context.models.vision:'Awaiting a confirmed response','',b.status)+
    card('Selected action',b.context?.selected?JSON.stringify(b.context.selected):b.receivedAt!=null?'No valid action':'No response yet','intent',b.context?.continued?'Continued in place':'')+
    (JSON.stringify(b.action)!==JSON.stringify(b.context?.selected)&&b.action?card('Ongoing movement',JSON.stringify(b.action)):'')+
    (result?card('Last outcome',result.text,'feedback',time(result.at)):'')+
    roles(b)+
    (last?card('Latest feedback',last.text,'feedback',time(last.at)):'')+
    heading('Personal map')+
    (b.places?.map(p=>card(p.id,p.where+' · '+p.clue,'',p.current?'In view':p.source+' '+p.secondsAgo+'s ago · '+p.confidence+'%')).join('')||'<p>No remembered places yet.</p>')+
    heading('Attention and reflexes')+
    ([...(b.changes||[]),...(b.reflexes||[])].sort((x,y)=>y.at-x.at).slice(0,5).map(e=>card(e.kind,e.detail||e.item,'',time(e.at))).join('')||'<p>No recent changes.</p>')+
    (b.stale?card('Reconsidered',b.stale+' earlier decisions set aside after a change'):'')+
    (b.context?.message?card('Latest request',b.context.message,'',b.context.speaker):'')+
    (!result&&b.context?.recentResult?card('Last result',b.context.recentResult):'')+
    card('Goal',b.goal||'No goal yet','',b.secret?'Private':'')+
    (b.personal?heading('Personal experience')+
      (b.personal.intention?card('Chosen interest',b.personal.intention.goal,'',b.personal.intention.state)+
        card('Last tactic',b.personal.intention.tactic||'Considering a next step','',
          b.personal.intention.progress+' verified changes'):'')+
      card('Remembered outcomes',b.personal.total+' recent attempts · '+b.personal.interests+' interests','',
        b.personal.verified+' verified lessons'):'')+
    (b.objective?card('Request',b.objective.request,'',b.objective.verified?'Verified':b.objective.closed?'Ended':'Open')+
      (b.objective.latest?card('Correction',b.objective.latest):'')+
      (b.objective.reason?card('Result',b.objective.reason):'')+
      b.objective.events.slice(-4).map(e=>card([e.type,e.target].filter(Boolean).join(' '),e.text,'',e.ok?'Confirmed':'Unconfirmed')).join(''):'')+
    (b.context?.decision?card('Decision model',b.context.decision.policy==='learned'?'Trained CPU model':'Vision and language','',b.verifiedRepairs+' verified corrections'):'')+
    heading('What the model saw')+'<p>Left eye above right eye · '+(b.capturedAt==null?'No capture yet':time(b.capturedAt)+' → '+time(b.receivedAt)+' ('+(b.receivedAt-b.capturedAt).toFixed(2)+' s simulated)')+'</p>'+
    (a.image?'<img alt="Last decision, left eye then right eye" src="'+a.image+'">':'')+
    card('Description',b.caption||'No description')+
    (b.context?.lessons?.length?heading('Similar requests')+b.context.lessons.map(x=>card('Prior outcome',x)).join(''):'')+
    (b.visuals?.length?heading('Visual memory')+'<div class="glimpses">'+[...b.visuals].reverse().map(v=>
      v.image?.startsWith('data:image/jpeg;base64,')?'<figure><img loading="lazy" alt="Prior stereo view" src="'+esc(v.image)+'"><figcaption>'+time(v.at)+(v.secret?' · Private':'')+'<br>'+esc(Object.keys(v.seen).join(', ')||'No labels')+'</figcaption></figure>':'').join('')+'</div>':'')+
    heading('Recall at decision time')+(b.context?.memory?.map(x=>card('Recalled',x)).join('')||'No recalled experience')+
    '<details><summary>Full decision context</summary><pre>'+esc(pretty(b.context))+'</pre></details>';
}
function movement(a){
  const s=a.senses?.movementSkill;
  if(!s)return '';
  const names={jump:'Jump',push:'Push',climb:'Climb',grip_bars:'Parallel bars',salute:'Salute',point:'Point',wave:'Wave'};
  const telemetry='<div class="summary">'+metric(Math.round(s.lift*100)+' cm','Elevation')+
    metric(s.supportN+' N','Rail support')+
    metric(Math.round((a.senses.left.pushN||0)+(a.senses.right.pushN||0))+' N','Push force')+'</div>';
  const practice=Object.entries(names).map(([id,name])=>{
    const p=a.practice?.[id];
    if(!p?.attempts)return '';
    const measure=id==='jump'?p.height+' m rise · next take-off '+p.launch.toFixed(2)+' m/s':
      id==='climb'?p.rise+' m rise · '+p.period.toFixed(2)+' s per step':
      id==='grip_bars'?p.support+' s under load':
      id==='push'?p.distance+' m moved':p.tracked+' s in pose';
    return card(name,measure,'',p.passed+' / '+p.attempts+' passed');
  }).join('');
  const verified=a.practice?.imported?.skills;
  const transfer=verified?.length?card('Verified settings',verified.map(k=>names[k]).join(' · '),
    'feedback','5 matched trials each'):'';
  return heading('Movement')+telemetry+transfer+
    '<button id="switchMovement">'+(verified?.length?'Restore pre-training movement':'Apply verified movement settings')+'</button>'+
    card(names[s.active]||'Latest movement',s.active?s.grounded?'Feet supported':'Feet lifted':
      s.last||'No attempts yet. Ask for a wave, a jump or a salute in chat.','feedback')+
    (s.nearby.length?card('In sight and nearby',s.nearby.join(' · ')):'')+practice;
}
function skills(a){
  const m=a.motor,r=m.report,p=r?.evidence?.proposed,l=r?.evidence?.linked;
  const s=a.study;
  const summary=s?card(s.skill==='pickup'?'Floor pickup · '+s.object:s.skill==='draw_circle'?'Circle drawing':'Ink removal',s.status,'feedback')+
    '<div class="summary">'+metric(s.walk.toFixed(1)+' m','Walked')+metric((s.contact/60).toFixed(1)+' s','Tool contact')+
    metric(s.ink,'Peak ink samples')+'</div>':'';
  const pickup=m.pickup&&m.version?heading('Apple recovery')+
    '<div class="summary">'+metric(m.pickup.delivered,'Delivered')+metric(m.pickup.misses,'Misses')+
    metric(m.pickup.speed+'%','Carry speed')+'</div>':'';
  const floor=m.pickup?.lifts||m.pickup?.retries?heading('Floor tools and ball')+'<div class="summary">'+metric(m.pickup.lifts,'Lifts')+metric(m.pickup.retries,'Misses')+'</div>':'';
  const e=a.evolution,models=x=>x.thinking+' / '+x.vision;
  const archive=e?.active?heading('Personal practice')+card(e.status,e.count+' saved events · '+e.rig,'feedback')+
    card('Thinking / vision',models(e.active)+(e.previous?'\nRollback available · '+models(e.previous):''))+
    (e.comparison?card('Latest comparison',e.comparison.wins+' gains · '+e.comparison.losses+' losses · '+e.comparison.total+' trials'):'')+
    (e.latest?card('Latest event',[e.latest.kind,e.latest.side,e.latest.item].filter(Boolean).join(' · '),'',time(e.latest.at)):'')+
    (e.episodes?.length?'<details><summary>Recent practice at last save</summary><pre>'+esc(pretty(e.episodes.slice(-8)))+'</pre></details>':''):'';
  return movement(a)+archive+floor+pickup+summary+'<div class="summary">'+metric('v'+m.version,'Motor skill')+metric(r?r.before+'/'+r.total:'—','Baseline')+metric(r?r.after+'/'+r.total:'—','Candidate')+'</div>'+
    card('Pen grip',m.phase!=='Idle'?m.phase+' · '+percent(m.progress)+'%':m.last||'No trial yet')+
    '<meter min="0" max="1" value="'+m.progress+'"></meter>'+
    '<p>A hold requires a 4 cm lift and three seconds of continuous grip. Two unseen sets compare frozen controllers.</p>'+
    (r?heading('Verification')+r.sets.map((s,i)=>card('Set '+(i+1),s.before+' → '+s.after+' holds out of '+s.total,'feedback')).join('')+
      card(r.discarded?'Update discarded':r.deployed?'Gain applied':r.accepted?'Gain verified':'Previous skill retained','Paired probability '+Number(r.p).toPrecision(3)):'')+
    (p?card('Finger control',p.pickups+' pickups · '+p.slips+' slips · '+p.drops+' drops\n'+p.clearHolds+' holds clear of the band\n'+l.holds+'/'+r.total+' holds with fingers linked')+
    '<details><summary>Trial details</summary><pre>'+esc(pretty(r))+'</pre></details>':'');
}
export function mountLab(world,sims,watch){
  const send=world.send,panel=$('panel'),tabs=[...$('tabs').children];
  const edit=settingsEditor(world,$('residentSettings'));
  let cur=null,subject=null,tab=0,side=1,reset='',last=0,signature='',count=100;
  const train=a=>send({type:'practice',name:a.name});
  function dismiss(){panel.hidden=true;reset='';$('confirmBox').hidden=true;$('labButton').setAttribute('aria-expanded','false');}
  function paint(force=false){
    if(panel.hidden || !world.connected)return;
    if(!force&&performance.now()-last<210)return;
    last=performance.now();
    if(!cur){
      html($('clockFace'),metric(time(world.clock()),'Simulated time')+metric(world.actual.toFixed(2)+'×','Measured speed'));
      mark('one',world.rate===1);mark('two',world.rate===2);mark('assist',world.assist);
      text($('assist'),world.assist?'On':'Off');
      for(const a of sims){
        const m=a.motor;
        text($('score'+a.name),m.running?m.phase+' '+percent(m.progress)+'%':m.report?.deployed?m.report.after+'/'+m.report.total+' holds':'v'+m.version);
        $('practice'+a.name).disabled=m.phase!=='Idle';
      }
      return;
    }
    if(!cur.senses)return;
    const b=cur.brain;
    $('train').hidden=tab!==3;
    $('train').disabled=cur.motor.phase!=='Idle';
    $('eyeSelect').hidden=tab!==0;
    $('facts').hidden=tab===4;$('residentSettings').hidden=tab!==4;
    if(tab===4){edit(cur,force);return;}
    const sig=[cur.name,tab,tab===0?last:tab===1?b.receivedAt+'-'+Math.floor(b.age):tab===2?b.history.at(-1)?.at:JSON.stringify([cur.motor,cur.study]),count].join('-');
    if(!force&&signature===sig&&tab!==3)return;
    signature=sig;
    const details=$('facts').querySelector('details')?.open;
    const content=tab===0?body(cur):tab===1?mind(cur):tab===3?skills(cur):
      '<p>Newest first · '+b.historyCount+' entries · private messages are marked</p>'+
      b.history.slice(-count).reverse().map(e=>card((e.from||e.kind)+(e.secret?' · Private':''),e.text,e.kind,time(e.at))).join('')+
      (b.history.length>count?'<button id="older">Older entries</button>':'');
    html($('facts'),content);
    const change=$('switchMovement');
    if(change)change.onclick=()=>{
      const revert=!!cur.practice?.imported;
      if(revert&&!confirm('Restore '+cur.name+'’s movement settings from before training? This also removes later movement practice.'))return;
      send({type:revert?'rollbackMovement':'applyMovement',name:cur.name});
    };
    if(details&&$('facts').querySelector('details'))$('facts').querySelector('details').open=true;
    if($('older'))$('older').onclick=()=>{count+=150;paint(true);};
  }
  function select(i){
    tab=i;tabs.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    panel.scrollTop=0;paint(true);
  }
  function open(a){
    dismiss();panel.hidden=false;cur=a;count=100;
    $('settings').hidden=!!a;$('inspector').hidden=!a;
    $('panelTitle').textContent=a?a.name:'Room lab';
    if(a){$('panelTitle').dataset.who=a.name;$('panelTitle').prepend(document.createElement('i'));select(0);}
    else {$('labButton').setAttribute('aria-expanded','true');paint(true);}
    panel.scrollTop=0;
  }
  for(const a of sims){
    const row=document.createElement('div');row.className='split';
    row.innerHTML='<b data-who="'+a.name+'"><i></i> '+a.name+'</b><small id="score'+a.name+'"></small><button id="practice'+a.name+'">Practice</button>';
    $('practiceRows').append(row);
    row.lastChild.onclick=()=>train(a);
    document.querySelector('[data-person="'+a.name+'"]').onclick=()=>subject===a?open(a):watch(a);
  }
  $('labButton').onclick=()=>!panel.hidden&&!cur?dismiss():open(null);
  $('hidePanel').onclick=dismiss;
  $('train').onclick=()=>train(cur);
  tabs.forEach((button,i)=>button.onclick=()=>select(i));
  const lens=v=>{side=v;mark('leftEye',v===1);mark('rightEye',v===-1);};
  lens(1);$('leftEye').onclick=()=>lens(1);$('rightEye').onclick=()=>lens(-1);
  $('one').onclick=()=>send({type:'speed',value:1});
  $('two').onclick=()=>send({type:'speed',value:2});
  $('assist').onclick=()=>send({type:'assist',value:!world.assist});
  document.querySelectorAll('[data-scope]').forEach(button=>button.onclick=()=>{
    reset=button.dataset.scope;
    $('effect').textContent=resets[reset];$('confirmBox').hidden=false;panel.scrollTop=panel.scrollHeight;
  });
  $('confirmReset').onclick=()=>{if(reset)send({type:'reset',scope:reset});reset='';$('confirmBox').hidden=true;};
  $('cancelReset').onclick=()=>{reset='';$('confirmBox').hidden=true;};
  return {inspect(a){subject=a;if(a)open(a);else dismiss();},eyeOffset:()=>side*.062,update:()=>paint()};
}
