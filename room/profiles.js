// Only the renderer applies a profile. Private viewer input is never a motor command.
const defaults={thinking:'egg-awareness',vision:'egg-awareness',guidance:'',variation:.8,
  hearingRange:8,visionRange:18,smellRange:1.8,touchThreshold:0,gripAssist:1,balanceAssist:1,decisionDelay:1.8};
const fields={
  hearingRange:['Hearing range',0,14,.5,'m'],
  visionRange:['Sight range',1,18,.5,'m'],
  smellRange:['Smell range',0,4,.1,'m'],
  touchThreshold:['Minimum felt pressure',0,.6,.01,'%'],
  gripAssist:['Grip correction',0,1,.05,'%'],
  balanceAssist:['Balance correction',0,1,.05,'%'],
  variation:['Choice variation',0,1.2,.05,''],
  decisionDelay:['Time between idle decisions',.7,6,.1,'s']
};
export function profile(input={},catalog){
  const next={...defaults};
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid settings');
  for(const [key,[,lo,hi]] of Object.entries(fields)){
    const value=input[key]??defaults[key];
    if(!Number.isFinite(value)||value<lo||value>hi)throw Error('Invalid '+key);
    next[key]=value;
  }
  if(input.guidance!==undefined){
    if(typeof input.guidance!=='string'||input.guidance.length>420)throw Error('Check guidance length');
    next.guidance=input.guidance.trim();
  }
  for(const role of ['thinking','vision']){
    const name=input[role]??defaults[role];
    if(typeof name!=='string'||!name.trim()||name.length>140||
      (catalog&&(!Object.hasOwn(catalog,name)||(role==='vision'&&!catalog[name]))))
        throw Error('Selected '+role+' model unavailable. Previous settings retained.');
    next[role]=name;
  }
  return next;
}
export const perceived=(a,s)=>a.profile?.touchThreshold?
  {...s,contacts:(s.contacts||[]).filter(c=>c.pressure>=a.profile.touchThreshold)}:s;
export function settingsEditor(world,form){
  let current,sequence=0,dirty=false,revision=0,waiting;
  form.innerHTML=`
    <div class="signal" role="status"></div>
    <label for="guidance">Personal guidance</label>
    <textarea id="guidance" rows="3" name="guidance" maxlength="420" placeholder="What might be interesting to try?"></textarea>
    <p>Advice is optional. Each person can choose a different goal.</p>
    <div class="split"><h3>Local models</h3><button type="button" id="rescan">Refresh list</button></div>
    <label>Thinking<select name="thinking"></select></label>
    <label>Vision<select name="vision"></select></label>
    <p class="catalog"></p>
    <h3>Senses and reflexes</h3>`+
    Object.entries(fields).map(([key,[label,min,max,step]])=>
      '<label class="adjust">'+label+'<output></output><input type="range" name="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+
    '<p>Touch sensitivity filters body signals. Physical contact and gravity still apply.</p>'+
    '<div class="apply"><div class="response"></div><button type="button" id="defaults">Defaults</button><button type="submit">Apply changes</button></div>';
  const node=k=>form.elements.namedItem(k),status=form.querySelector('.signal'),note=form.querySelector('.catalog');
  function report(msg){
    status.textContent=msg;
    form.querySelector('.response').textContent=msg.startsWith('Editing ')?'':msg;
  }
  function outputs(){
    for(const [key,[,,,,unit]] of Object.entries(fields)){
      const el=node(key),value=Number(el.value);
      const format=v=>unit==='%'?Math.round(v*100)+'%':v+' '+unit;
      const before=current?.profile?.[key];
      el.previousElementSibling.value=(Number.isFinite(before)&&before!==value?format(before)+' → ':'')+format(value);
    }
  }
  async function refresh(){
    const id=++sequence;
    try{
      const r=await fetch('/models',{cache:'no-store'});
      const list=await r.json();
      if(!r.ok)throw Error(list.error);
      if(id!==sequence)return;
      for(const key of ['thinking','vision']){
        const select=node(key),chosen=select.value;
        select.replaceChildren();
        for(const [name,vision] of Object.entries(list)){
          if(name.startsWith('evolution-')&&name!=='evolution-'+current.name.toLowerCase())continue;
          if(key==='thinking'||vision)select.add(new Option(name,name));
        }
        if(![...select.options].some(o=>o.value===chosen))select.add(new Option(chosen+' · offline',chosen));
        select.value=chosen;
      }
      const alias='evolution-'+current.name.toLowerCase();
      note.textContent='Use '+alias+' for both fields to run four parallel roles. '+
        (document.body.dataset.desktop?'Qwen3.5 9B handles dialogue and 2B handles vision and movement. ':'')+
        'Other choices use the single decision path. Vision requires an image-capable model.';
    }catch{if(id===sequence)note.textContent='Local model list unavailable. Check LM Studio.';}
  }
  function populate(settings){
    for(const [key,value] of Object.entries(settings)){
      const el=node(key);
      if(!el)continue;
      if(el.tagName==='SELECT')el.replaceChildren(new Option(value,value));
      el.value=value;
    }
    outputs();void refresh();
  }
  form.onfocusin=()=>world.release();
  form.oninput=()=>{dirty=true;outputs();report('Unsaved changes for '+current.name);};
  form.querySelector('#rescan').onclick=refresh;
  form.querySelector('#defaults').onclick=()=>{
    const alias='evolution-'+current.name.toLowerCase();
    populate({...defaults,thinking:alias,vision:alias});form.oninput();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const settings=Object.fromEntries(new FormData(form));
    for(const k in fields)settings[k]=Number(settings[k]);
    const request=crypto.randomUUID();
    if(!world.connected||!world.send({type:'profile',name:current.name,revision,request,settings:profile(settings)})){
      report('Room disconnected. Reconnect before applying.');return;
    }
    waiting=request;report('Checking settings…');
  };
  return (a,force)=>{
    if(!a.profile)return;
    if(current!==a||force){
      current=a;revision=a.revision;waiting=null;dirty=false;
      populate(a.profile);report('Editing '+a.name+' · saved separately');
    }else if(waiting&&a.profileResult?.request===waiting){
      waiting=null;
      if(a.profileResult.ok){dirty=false;revision=a.revision;populate(a.profile);}
      report(a.profileResult.message);
    }else if(!waiting&&a.revision!==revision){
      if(dirty)report('Settings changed elsewhere. Reopen this tab to reload.');
      else {revision=a.revision;populate(a.profile);report('Updated settings for '+a.name);}
    }
  };
}
