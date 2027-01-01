import {host,names,initPhones,inHand,holder,ok,fail,send,mailbox,thread,mark,unread,callOf,call,addresses,changed,validPicture} from './messages.js'
import {transmit} from './phoneradio.js'
import {contactLines,sharesPlace} from './phonebars.js'
import {world,services} from './phoneworld.js'
import {dateText,clockText,airTemperature} from './clock.js'
import {musicCommand,musicIndex} from './band.js'
import {homeTrip,zone} from './nav.js'
import {landmarks} from './places.js'

const title=t=>t.slice(0,1).toUpperCase()+t.slice(1)
const nameList=(s,n)=>names(s).filter(k=>k!==n)
const home='Messages · Contacts · Camera · Album · Clock · Calendar · Notes · Weather · Map · Music · Calculator · Torch · Radio · World · Games · Settings'
const verb=text=>String(text||'').trim().split(/\s+/)[0].toLowerCase()
const handId=p=>[p.held,p.heldLeft].find(id=>/^phone\d+$/.test(id))
const short=(a,k=32)=>a.slice(-k)
export function phoneSteps(s,n,command){
  const cmd=verb(command),p=s.people[n],id=handId(p)
  if(id&&['table','drop','lend'].includes(cmd)){
    const ops=p.held===id?[]:[{op:'swap'}]
    if(cmd==='lend'){
      const to=names(s).find(t=>t.toLowerCase()===command.split(/\s+/)[1]?.toLowerCase())
      if(to&&to!==n&&to!==host)return [...ops,{op:'go',to,near:.95},{op:'give',target:to,phoneId:id},{op:'handover',to}]
    }else return [...ops,cmd==='drop'?{op:'drop',hand:'right',phoneId:id}:{op:'place',target:'table',phoneId:id}]
  }
  return [{op:'phone',script:command}]
}
function take(s,n){
  const p=s.people[n],d=s.phones[n]
  if(inHand(s,n))return ok('Already holding a phone.')
  if(d.pocket!==n)return fail('It is out of your pocket. Look for '+d.id+' and take it, or ask whoever has it.')
  if(p.held&&p.heldLeft||p.brace||p.offer)return fail('You need a free hand.')
  const side=p.held?'heldLeft':'held'
  p[side]=d.id;d.pocket=null
  s.items[d.id]={...(side==='held'?p.hand:p.left),vx:0,vy:0,vz:0}
  delete d.rows;delete d.image
  d.on=!!d.battery;d.app='Home';d.screen=home
  return ok(d.on?'Phone in hand.':'Phone in hand. Empty battery. Charge by the table.')
}
// Reach the pocket before attaching the device, then lift the working hand.
// The simulation's ordinary wrist solver still owns collisions and limits.
export function phoneStep(s,n,p,a,end,k){
  const cmd=verb(a.script),ease=u=>u*u*(3-2*u)
  if(!a.state){
    const d=inHand(s,n),left=cmd==='take'?!!p.held:p.heldLeft===d?.id
    const key=left?'left':'hand'
    a.state={key,left,start:{...p[key]},reach:cmd==='take'&&!d||cmd==='pocket'&&d?.owner===n}
  }
  const f=a.state
  if(f.reach){
    const hip=k.local(p,f.left?-.22:.22,.86,.08)
    if(a.t<.36){p[f.key]=k.mix(f.start,hip,ease(a.t/.36));return}
    if(!f.result)f.result=phoneAction(s,n,a.script)
    if(f.result.ok&&cmd==='take'&&a.t<.88){
      p[f.key]=k.mix(hip,k.local(p,f.left?-.13:.13,1.37,.36),ease((a.t-.36)/.52))
      return
    }
  }
  if(a.t<.32)return
  const r=f.result||phoneAction(s,n,a.script)
  return end(r.ok,r.text)
}
function pocket(s,n,d){
  const p=s.people[n]
  if(holder(s,d)!==n||d.owner!==n)return fail('Return a borrowed phone with lend, or put it down.')
  p[p.held===d.id?'held':'heldLeft']=null
  delete s.items[d.id]
  d.pocket=n;d.torch=d.on=false;d.charge=null
  delete d.tx;delete d.image;delete d.rows
  if(p.pitch===-.52)p.pitch=d.priorPitch??-.045
  delete d.priorPitch
  return ok('Phone in your pocket.')
}
export function calculate(text){
  // Arithmetic only. Never run a resident's input as a program.
  const input=text.replace(/\s+/g,'')
  let i=0
  function atom(){
    if(input[i]==='-'){i++;return -atom()}
    if(input[i]==='('){
      i++;const v=sum()
      if(input[i++]!==')')throw Error('Missing closing bracket.')
      return v
    }
    const v=input.slice(i).match(/^(?:\d+\.?\d*|\.\d+)/)?.[0]
    if(!v)throw Error('Use numbers, + − * / and parentheses.')
    i+=v.length;return +v
  }
  function term(){
    let v=atom()
    while(input[i]==='*'||input[i]==='/')v=input[i++]==='*'?v*atom():v/atom()
    return v
  }
  function sum(){
    let v=term()
    while(input[i]==='+'||input[i]==='-')v=input[i++]==='+'?v+term():v-term()
    return v
  }
  const value=sum()
  if(i!==input.length||!Number.isFinite(value))throw Error('Invalid calculation.')
  return String(+value.toPrecision(12))
}
const messageText=m=>m.from+' · '+(m.voice?'Voice note #'+m.id:m.text)+(m.picture?' [picture #'+m.id+']':'')
function conversation(s,n,d,to,read){
  const users=addresses(s,n,to)
  const key=[n,...users].sort().join(',')
  const history=mailbox(s,n).filter(m=>thread(m)===key&&(read||Object.hasOwn(m.read,n)))
  const first=history.findIndex(m=>m.from!==n&&!Object.hasOwn(m.read,n))
  const rows=read&&first>=0&&first<history.length-5?history.slice(first,first+5):history.slice(-5)
  if(read)mark(s,n,rows.map(m=>m.id))
  d.chat=users.map(k=>k===host?'Host':k).join(', ');d.app='Messages'
  d.rows=rows.map(m=>({id:m.id,clock:m.clock,mine:m.from===n,who:m.from===host?'Host':m.from,text:m.voice?'Voice note  #'+m.id:m.text,picture:!!m.picture}))
  d.image=rows.at(-1)?.picture||null
  return ok(d.chat+'\n'+(rows.map(messageText).join('\n')||'No messages yet.'))
}
function capture(s,n,d,cmd,arg){
  const photo=services(s).camera?.(n,cmd,arg)
  if(!validPicture(photo))return fail('No picture captured. Check the camera or drawing.')
  const id=d.nextPhoto=(d.nextPhoto||0)+1
  d.photos.push({id,photo,at:clockText(s),kind:cmd})
  let size=0
  for(let i=d.photos.length-1;i>=0;i--){
    size+=d.photos[i].photo.length
    if(i<d.photos.length-12||size>420000){d.photos.splice(0,i+1);break}
  }
  d.app='Album';d.image=photo
  return ok('Saved '+cmd+' #'+id+' in Album. Local only. To attach it use photo NAME '+id+'.')
}
// Start from an unlit board with three legal moves so every puzzle has a solution.
function lights(d,arg){
  d.app='Lights'
  const press=i=>{
    for(let j=0;j<9;j++)if(Math.abs(i%3-j%3)+Math.abs(Math.floor(i/3)-Math.floor(j/3))<=1)d.lights[j]^=1
  }
  if(arg==='new'||!d.lights){d.lights=Array(9).fill(0);[0,4,7].forEach(press)}
  if(arg&&arg!=='new'){
    if(!/^[1-9]$/.test(arg))return fail('Choose a cell from 1 to 9.')
    press(+arg-1)
  }
  const rows=[0,3,6].map(i=>d.lights.slice(i,i+3).map((v,j)=>i+j+1+(v?'●':'○')).join('   '))
  return ok((d.lights.some(Boolean)?'Turn off all lights. Tap to flip a cross.':'Solved!')+'\n'+rows.join('\n'))
}
function game(d,arg){
  d.app='Games'
  if(arg==='new'||!d.board)d.board=[1,2,3,5,0,6,4,7,8]
  const b=d.board
  if(arg&&arg!=='new'){
    const i=b.indexOf(+arg),j=b.indexOf(0)
    if(i<0||i===j||Math.abs(i%3-j%3)+Math.abs(Math.floor(i/3)-Math.floor(j/3))!==1)return fail('Slide a tile next to the blank.')
    ;[b[i],b[j]]=[b[j],b[i]]
  }
  return ok((b.join('')==='123456780'?'Solved!':'Slide 1–8 into order')+'\n'+[0,3,6].map(i=>b.slice(i,i+3).map(x=>x||'·').join('  ')).join('\n'))
}
function use(s,n,d,cmd,arg){
  const p=s.people[n],args=arg?arg.split(/\s+/):[],[to,...rest]=args
  const body=rest.join(' ')
  if(cmd==='pocket')return pocket(s,n,d)
  if(cmd==='flip'){
    d.faceDown=!d.faceDown
    return ok('Will rest face '+(d.faceDown?'down.':'up.'))
  }
  if(cmd==='charge'){
    if(Math.abs(p.x-3.45)>1.62||Math.abs(p.z-1.05)>1.2||Math.abs(p.y)>.7)return fail('Stand by the table to charge.')
    d.charge=true;return ok('Charging. Keep the phone here.')
  }
  if(!d.battery)return fail('Empty battery. Charge by the table.')
  d.on=true
  if(d.owner!==n&&['read','messages','send','voice','play','photo','album','show','note','notes','calendar','share','accept','reject','hang','call','view','map','settings','silent','case','background','timer','alarm','clock','radio','snap','selfie','drawing'].includes(cmd))
    return fail('Borrowed phone. Personal apps are locked.')
  d.app=title(cmd);delete d.rows;delete d.image;delete d.map
  if(['home','take','help'].includes(cmd)){d.app='Home';return ok(home)}
  if(cmd==='contacts')return ok(contactLines(s,n,d,nameList(s,n)).join('\n'))
  if(cmd==='messages'){
    const fresh=unread(s,n)
    return ok(fresh.length?fresh.length+' unread\n'+[...new Set(fresh.map(m=>[m.from,...m.to].filter(t=>t!==n).join(',')))].join('\n'):'No unread messages.')
  }
  if(cmd==='read')return conversation(s,n,d,arg,true)
  if(['send','voice','photo'].includes(cmd)){
    const pic=cmd==='photo'&&d.photos.find(q=>q.id===+rest[0])
    if(cmd==='photo'&&!pic)return fail('Choose a photo number from Album.')
    if(cmd==='voice'&&!body)return fail('Give words for the voice note.')
    if(cmd==='send'&&/^photo \S+ #?\d+$/i.test(body))return fail('Nothing sent. That would send only the words “'+body+'”. A picture goes out with photo NAME number.')
    const m=send(s,n,to,pic?rest.slice(1).join(' '):body,pic?.photo,cmd==='voice')
    conversation(s,n,d,to,false)
    return ok('Sent #'+m.id+' to '+m.to.join(', ')+'. '+(m.picture?'Picture attached.':m.voice?'Voice note.':'Text only. No attachment.'))
  }
  if(cmd==='view'||cmd==='play'){
    const m=mailbox(s,n).find(q=>q.id===+arg)
    if(cmd==='play'&&m?.voice){
      if(!services(s).speak)return fail('Voice playback unavailable.')
      services(s).speak(m,n);mark(s,n,[m.id]);return ok('Voice note · '+m.from+'\n'+m.text)
    }
    if(!m?.picture||cmd!=='view')return fail('Choose a matching message number.')
    d.image=m.picture;mark(s,n,[m.id]);return ok(messageText(m))
  }
  if(['accept','reject','call','hang'].includes(cmd))return call(s,n,cmd,arg)
  if(['snap','selfie','drawing'].includes(cmd))return capture(s,n,d,cmd,arg)
  if(cmd==='camera')return ok('Snap · Selfie · Drawing')
  if(cmd==='album')return ok(d.photos.map(t=>'#'+t.id+' '+t.kind+' · '+t.at).join('\n')||'No photos yet.')
  if(cmd==='show'){
    d.image=d.photos.find(t=>t.id===+arg)?.photo
    return d.image?ok('Photo #'+arg):fail('No such photo.')
  }
  if(cmd==='calc'){d.app='Calculator';return ok(arg+'\n= '+calculate(arg))}
  if(cmd==='clock')return ok(clockText(s)+'\n'+dateText(s)+(d.timer?'\nTimer · '+Math.ceil(d.timer-s.time)+'s':'')+(d.alarmLabel?'\nAlarm · '+d.alarmLabel:''))
  if(cmd==='timer'){
    if(arg==='off'){delete d.timer;return ok('Timer off.')}
    if(!(+arg>=1&&+arg<=86400))return fail('Choose 1–86400 seconds.')
    d.timer=s.time+Number(arg);return ok('Timer set for '+arg+' seconds.')
  }
  if(cmd==='alarm'){
    if(arg==='off'){delete d.alarm;delete d.alarmLabel;return ok('Alarm off.')}
    if(!/^([01]?\d|2[0-3]):[0-5]\d$/.test(arg))return fail('Use a 24-hour time like 18:30.')
    const [h,m]=arg.split(':').map(Number)
    d.alarm=h+m/60;d.lastHour=s.sky.hour;d.alarmLabel=arg
    return ok('Alarm set for '+arg+'.')
  }
  if(cmd==='calendar'){
    if(arg)d.calendar=short([...d.calendar,arg])
    return ok(dateText(s)+'\n'+d.calendar.join('\n'))
  }
  if(cmd==='note'||cmd==='notes'){
    if(arg)d.notes=short([...d.notes,arg])
    d.app='Notes';return ok(d.notes.join('\n')||'No notes yet.')
  }
  if(cmd==='weather')return ok(airTemperature(s)+' °C\n'+(s.sky.weather||'Clear')+' · '+clockText(s))
  if(cmd==='share'){
    d.share=arg==='off'?[]:addresses(s,n,arg)
    return ok(d.share.length?'Sharing with '+d.share.join(', '):'Sharing off.')
  }
  if(cmd==='map'){
    d.map=[n,...Object.keys(s.minds).filter(k=>sharesPlace(s,k,n))].map(id=>({id,x:s.people[id].x,z:s.people[id].z}))
    const lines=d.map.map(t=>t.id+' · '+t.x.toFixed(1)+', '+t.z.toFixed(1))
    if(zone(p)!=='in'){
      const {metres,seconds}=homeTrip(p)
      d.map.push({id:'Door',x:landmarks.door.x,z:landmarks.door.z})
      lines.splice(1,0,s.locked?'Home · door locked':'Home via door · about '+metres+' m, '+seconds+' s on foot')
    }
    return ok(lines.join('\n'))
  }
  if(cmd==='music')return arg?ok(musicCommand(s,n,arg==='stop'?{action:'stop'}:{action:'play',title:arg,private:true})):ok(musicIndex(s).songs.map(t=>t.title).join('\n')||'No saved songs.')
  if(cmd==='radio')return services(s).radio?.(s,n,to,body)??transmit(d,arg)
  if(['world','select','turn','size','move','copy','delete','undo','block','model','plan'].includes(cmd)){
    d.app='World';return world(s,n,d,cmd,args)
  }
  if(cmd==='lights')return lights(d,arg)
  if(cmd==='games')return ok('Slide tiles · game\nTurn off lights · lights')
  if(cmd==='game')return game(d,arg)
  if(cmd==='torch'||cmd==='silent'){
    if(!['on','off'].includes(arg))return fail('Choose on or off.')
    d[cmd]=arg==='on';return ok(title(cmd)+' '+arg+'.')
  }
  if(cmd==='case'&&/^#[0-9a-f]{6}$/i.test(arg)){d.color=arg;return ok('Case · '+arg)}
  if(cmd==='background'&&['lagoon','dusk','sand'].includes(arg)){d.background=arg;return ok('Background · '+arg)}
  if(cmd==='settings')return ok('Case '+d.color+'\nBackground '+d.background+'\nSilent '+(d.silent?'on':'off')+'\nTorch '+(d.torch?'on':'off'))
  return fail('Unknown command. Check phone help.')
}
export function phoneAction(s,n,command){
  initPhones(s)
  const line=String(command||'').trim().slice(0,560),cmd=verb(line),arg=line.slice(cmd.length).trim()
  const d=inHand(s,n)
  changed(s)
  if(s.people[n].asleep||s.people[n].away)return fail('Not available.')
  if(['messages','read','view','show','album','notes','map','world'].includes(cmd)&&(s.minds[n]?.vision===false||s.people[n].face?.lids>=.98))return fail('The screen is not visible.')
  if(d&&cmd!=='pocket'&&d.battery&&s.minds[n]?.vision!==false){
    const p=s.people[n]
    d.priorPitch??=p.pitch
    p.pitch=-.52
  }
  if(!d)return cmd==='take'?take(s,n):fail('Take your phone first.')
  let r
  try{r=use(s,n,d,cmd,arg)}catch(e){r=fail(e.message)}
  if(cmd!=='pocket')d.screen=r.text.slice(0,2000)
  return r
}
export function phoneContext(s,n){
  const d=inHand(s,n),p=s.people[n]
  if(!d||p.asleep||p.away||s.minds[n]?.vision===false||p.face?.lids>=.98)return
  if(d.owner!==n)return 'Borrowed phone · personal apps locked.'
  const c=callOf(s,n)
  return (d.owner===n?'':'Borrowed · ')+Math.ceil(d.battery)+'% · '+(d.charge?'Charging · ':'')+
    (c?.ringing.includes(n)?'Incoming call from '+c.from:c?'Call · '+c.live.join(', '):'')+
    (d.battery&&d.on?'\n'+d.app+'\n'+(d.screen||''):'\nScreen off')
}
