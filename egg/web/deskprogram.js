// The interpreter lives only in the worker. Viewers see completed frames, never continuations.
import {runProgram} from './chips.js'
import {displayAPI} from './pixels.js'
import {modelSprite} from './modellerStamp.js'
import {computerAPI} from './deskdevices.js'
import {refreshInstrument} from './deskfeed.js'
import {deskPower,openDesk,pcStep} from './deskstate.js'
import {activeDesk,deskSession,withDesk} from './deskstations.js'
const sessions=new WeakMap()
function samePicture(a,b){
  if(a.w!==b.w||a.h!==b.h||a.bg!==b.bg||a.ops.length!==b.ops.length)return false
  return a.ops.every((op,i)=>{
    const other=b.ops[i]
    return op===other||op.length===other.length&&op.every((v,j)=>v===other[j]||
      typeof v==='object'&&JSON.stringify(v)===JSON.stringify(other[j]))
  })
}
const keyName=k=>String(k).toLowerCase().replace(/^arrow/,'').replace(/^ $/,'space').slice(0,24)
const checkName=name=>{
  if(typeof name!=='string'||!name.trim()||name.length>40||/[\x00-\x1f]/.test(name)||['__proto__','prototype','constructor'].includes(name))throw Error('Use a file name of 1 to 40 printable characters.')
}
export function checkSource(text){
  if(typeof text!=='string'||text.length>32000||text.split('\n').length>400)throw Error('Limit 400 lines and 32000 characters. Nothing was replaced.')
  return text
}
export function saveFile(s,name,text,by){
  checkName(name);checkSource(text)
  const files=s.files??={},old=Object.hasOwn(files,name)&&files[name]
  if(!old&&Object.keys(files).length>=60)throw Error('The library holds 60 files. Choose an existing name.')
  const version=(old?.version||0)+1
  const history=old&&old.text!==text?[...(old.history||[]),{text:old.text,by:old.by,at:old.at,version:old.version||1}].slice(-4):old?.history||[]
  files[name]={text,by,at:s.time||0,version,history}
  s.fileRev=(s.fileRev||0)+1
  return 'Saved '+name+' · version '+version+'.'
}
const debuggers=new WeakMap()
const diagnostic=e=>'line '+e.line+': '+e.message+(Object.keys(e.values||{}).length?'\nValues: '+JSON.stringify(e.values).slice(0,370):'')+(e.hint?'\nHint: '+e.hint:'')
export function endProgram(s,reason='Stopped.'){
  const key=deskSession(s)
  sessions.delete(key);debuggers.delete(key)
  if(s.monitor){s.monitor.running=false;s.monitor.status=reason;s.monitor.serial++;delete s.monitor.key}
}
export function restoreProgram(s){
  if(!sessions.has(deskSession(s))&&s.monitor?.running)endProgram(s,'World reloaded. Run again to resume from saved files.')
}
export function runComputer(s,by,source,{data={},title='Program',steps,debug=false}={}){
  if(deskPower(s)?.off)return {error:'Computer is off. Use power on.',ok:false,design:{cells:new Map(),forms:[]},out:''}
  try{checkSource(source)}catch(e){return {error:e.message,ok:false,design:{cells:new Map(),forms:[]},out:''}}
  endProgram(s)
  const q={w:320,h:180,bg:'#101821',ops:[],tones:[],serial:(s.monitor?.serial||0)+1,frames:0,reads:[],by,title}
  const r={keys:new Map(),pressed:new Set(),mouse:{x:0,y:0,down:false},q,carry:0,since:0,output:'',lastTone:-1,lastSave:-1,used:false}
  const picture=r.picture={w:q.w,h:q.h,bg:q.bg,ops:[]}
  const screen=displayAPI(picture)
  screen.model=([ref,x,y,scale=1])=>screen.sprite([x,y,modelSprite(s,ref),scale],{})
  const desktop={checkName,print:t=>{r.output=(r.output+String(t)).slice(-3000)},api:{
    screen:Object.fromEntries(Object.entries(screen).map(([key,f])=>[key,(args,kw)=>{r.used=true;return f(args,kw)}])),
    key:([name])=>{
      const k=keyName(name)
      if(!q.reads.includes(k)&&q.reads.length<12)q.reads.push(k)
      return r.keys.has(k)||r.pressed.has(k)
    },
    mouse:()=>({...r.mouse,down:r.mouse.down||!!r.click}),
    sound:{tone:([hz,seconds=.12])=>{
      if(!Number.isFinite(hz)||hz<30||hz>6000||!Number.isFinite(seconds)||seconds<.01||seconds>2)throw Error('tone needs 30 to 6000 Hz and .01 to 2 seconds.')
      if(s.time-r.lastTone<.045)throw Error('Space tones at least .045 seconds apart.')
      r.lastTone=s.time;q.tones=[...q.tones.slice(-5),[s.time,hz,seconds]]
    }},
    save:([name,text])=>{
      if(r.inFrame&&s.time-r.lastSave<.5)throw Error('Save at most twice per second in frame().')
      saveFile(s,name,String(text),by);r.lastSave=s.time
    },
    load:([name])=>{
      checkName(name)
      if(Object.hasOwn(s.files||{},name))return s.files[name].text
      const names=Object.keys(s.files||{})
      const hint=names.length?'Saved files'+(names.length>6?' include':':')+' '+names.slice(0,6).map(v=>JSON.stringify(v)).join(', ')+'.':'There are no saved files.'
      throw Object.assign(Error('No file named '+name+'.'),{hint})
    },
    files:()=>Object.keys(s.files||{})
  }}
  desktop.api.pc=computerAPI(s,by,r,desktop.api)
  desktop.debug=debug
  const res=runProgram(s,by,source,{files:s.files??={},steps:Math.min(steps??400000,400000),data,desktop})
  r.run=desktop.run
  Object.assign(q,picture);q.visual=q.serial
  if(r.run?.error)res.error=diagnostic(r.run.error)
  res.out=r.output.trimEnd()
  q.vars=r.run?.error?.values||r.run?.inspect()||{}
  if(debug&&res.ok)debuggers.set(deskSession(s),{source,by,r,left:400000})
  q.running=!!(!debug&&res.ok&&r.run.callable('frame'))
  q.graphic=r.used||q.running
  q.error=res.error||'';q.status=q.error||(q.running?'Running':'Finished')
  q.out=res.out;s.monitor=q
  if(q.running)sessions.set(deskSession(s),r)
  return res
}
// Resume the actual interpreter, so stepping never replays I/O.
export function debugStep(s,by,source,title){
  const key=deskSession(s)
  let state=debuggers.get(key)
  if(!state||state.source!==source||state.by!==by){
    const res=runComputer(s,by,source,{title,debug:true})
    if(!res.ok)throw Error(res.error)
    state=debuggers.get(key)
  }
  const {r}=state,{run,q}=r
  run.wake()
  const result=run.step(1)
  state.left--
  q.vars=run.error?.values||run.inspect();q.out=r.output.trimEnd();q.serial++
  Object.assign(q,r.picture);q.visual=q.serial
  q.error=run.error?diagnostic(run.error):state.left<=0&&result!=='done'?run.limitMessage(400000):''
  const done=result==='done'||!!q.error
  q.status=q.error||(done?'Finished':'Paused on line '+run.line)
  q.line=run.line
  if(done)debuggers.delete(key)
  return q.status+(q.out?'\n'+q.out:'')
}
export function deskInput(s,e){
  const r=sessions.get(deskSession(s))
  if(!r||!e)return false
  const {q}=r
  if(e.type==='release'){r.keys.clear();r.pressed.clear();r.mouse.down=false;r.click=false;delete q.key}
  else if(e.type==='key'){
    const name=keyName(e.key)
    if(!name||r.keys.size>=20&&!r.keys.has(name))return false
    if(e.down){
      const until=s.time+Math.min(30,Math.max(.04,Number(e.seconds)||30))
      r.keys.set(name,until);r.pressed.add(name);q.key={name,until}
    }else{r.keys.delete(name);if(q.key?.name===name)delete q.key}
  }else if(e.type==='pointer'&&Number.isFinite(e.x)&&Number.isFinite(e.y)){
    r.mouse={x:Math.max(0,Math.min(q.w-1,Math.floor(e.x))),y:Math.max(0,Math.min(q.h-1,Math.floor(e.y))),down:!!e.down}
    if(e.down)r.click=true
    q.mouse={...r.mouse};q.visual++
  }else return false
  q.serial++;return true
}
export function stepProgram(s,dt,budget=1.8){
  const pc=activeDesk(s),key=deskSession(s)
  pcStep(s,dt)
  if(!s.paused&&dt>0&&s.pcs?.[pc]?.input!=='linux')refreshInstrument(s)
  const r=sessions.get(key)
  if(!r||s.paused||!(dt>0)||deskPower(s)?.off)return
  const {run,q}=r
  if(q!==s.monitor){sessions.delete(key);return}
  r.carry+=dt;r.since+=dt
  if(r.carry+1e-9<1/30)return
  r.carry=Math.max(0,r.carry-1/30)% (1/30)
  for(const [key,until] of r.keys)if(s.time>=until)r.keys.delete(key)
  const t=performance.now()
  try{
    if(!r.inFrame){
      r.inFrame=true;r.left=12000
      // Keep a half-painted or failed picture out of snapshots.
      r.picture.ops=q.ops.slice()
      run.call('frame',[Math.min(r.since,.25)]);r.since=0
    }
    let state='running'
    do{
      const count=Math.min(128,r.left)
      state=run.step(count);r.left-=count
    }while(state==='running'&&r.left>0&&performance.now()-t<budget)
    if(state==='running'&&r.left>0)return
    if(state==='error')throw Error(diagnostic(run.error))
    if(state!=='done')throw Error('line '+run.line+': '+(state==='waiting'?'Do not sleep in frame. Use dt.':'Frame budget exceeded. Do less work per call.'))
    r.inFrame=false
    if(!samePicture(q,r.picture)){
      Object.assign(q,r.picture)
      q.visual++
    }
    q.frames++;q.serial++;q.out=r.output.trimEnd()
    if(q.frames%6===1)q.vars=run.inspect()
    r.pressed.clear();r.click=false
    if(r.tap){r.mouse.down=false;r.tap=false;q.mouse={...r.mouse}}
    q.ms=Math.round((performance.now()-t)*100)/100
  }catch(e){
    q.visual++;q.error=e.message;q.vars=run.error?.values||run.inspect()
    if(!run.error&&Object.keys(q.vars).length)q.error+=' Values: '+JSON.stringify(q.vars).slice(0,250)
    endProgram(s,q.error)
    if(s.screen?.by===q.by&&s.screen.title===q.title){s.screen.text=q.error;s.screen.id++;s.screen.at=s.time}
  }
}
export function stepDeskPrograms(s,dt){
  const other=s.pcs?.nia
  if(!other?.desk&&!other?.monitor)return stepProgram(s,dt)
  const budget=s.monitor?.running&&other.monitor?.running ? .9 : 1.8
  stepProgram(s,dt,budget)
  withDesk(s,'nia',()=>stepProgram(s,dt,budget))
}
export function connectDisplay(s,name){
  const found=[]
  for(const t of s.things||[])for(const p of t.parts||[])if(p.kind==='screen'&&t.done===t.parts.length)found.push(t.id+'.'+p.id)
  if(name==='off'){delete s.displayLink;return 'Screen disconnected.'}
  if(!found.includes(name))throw Error('Use a built display: '+(found.join(', ')||'none yet')+'.')
  s.displayLink=name
  const other=activeDesk(s)==='leo'?'nia':'leo'
  if(s.pcs?.nia?.displayLink||other==='leo')withDesk(s,other,()=>{
    if(s.displayLink?.split('.')[0]===name.split('.')[0])delete s.displayLink
  })
  return 'Computer picture linked to '+name+'.'
}
export function programInfo(s){
  const m=s.monitor,d=s.desk
  if(d?.ui?.off)return 'Off. Use home with power on.'
  if(d&&!['code','games'].includes(d.app))return [d.title,d.notice&&s.time-d.noticeAt<5?d.notice:'',d.summary||d.doc?.text||d.doc?.expression||d.doc?.notes?.[0]?.text||'',d.help||''].filter(Boolean).join(' · ').slice(0,850)
  if(d?.app==='code'&&(!m||m.title!==s.screen?.title||d.doc?.edited))return [d.title,d.summary||s.screen?.program||'',d.help||''].join(' · ').slice(0,850)
  return m?(m.title+' · '+m.status+' · '+m.frames+' frames. '+(m.out||'').slice(-280)+' '+JSON.stringify(m.vars||{}).slice(0,350)):''
}
export function tapMouse(s,x,y,down){
  if(!deskInput(s,{type:'pointer',x,y,down}))throw Error('Run a frame program first. Mouse needs x y and optionally click.')
  sessions.get(deskSession(s)).tap=down
}
export function showProgram(s,by,title,source,text){
  s.screen={id:(s.screen?.id||0)+1,by,title,program:source,text:text.slice(0,3000),at:s.time}
  s.heavy=(s.heavy||0)+1
  const app=s.monitor?.graphic&&!s.monitor.error?'games':'code'
  openDesk(s,app,{},by,title,app==='code'?{x:1470,y:51}:null)
}
