// Mail is separate from host orders. Nothing here starts a turn or cancels a task.
import {clockStamp} from './clock.js'
import {recordHearing} from './mind-details.js'
export const host='You'
export const names=s=>[host,...Object.keys(s.minds)]
export const distance=(p,q)=>p&&q?Math.hypot(p.x-q.x,p.z-q.z,(p.y||0)-(q.y||0)):Infinity
export const ok=text=>({ok:true,text}),fail=text=>({ok:false,text})
export const changed=s=>s.phoneRev=(s.phoneRev||0)+1
function mailChanged(s){s.mailRev=(s.mailRev||0)+1;changed(s)}
export const validPicture=x=>typeof x==='string'&&x.length<180000&&/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(x)
// Older saves can contain threads and devices for residents who already left.
// Prune addresses before a new arrival or rename can claim them.
export function retireAddresses(s){
  const current=n=>n===host||Object.hasOwn(s.minds,n)
  s.chat=(s.chat||[]).filter(row=>row.channel==='Room'||Object.hasOwn(s.minds,row.channel))
  for(const name in s.drafts)if(name!=='Room'&&!current(name))delete s.drafts[name]
  for(const name in s.phones)if(!current(name))delete s.phones[name]
  s.messages=(s.messages||[]).filter(m=>{
    // A former sender is still part of the recipient's history. Parentheses
    // cannot occur in a resident name, so nobody can claim that mailbox.
    if(!current(m.from)&&!m.from.startsWith('('))m.from='('+m.from+')'
    m.to=m.to.filter(current)
    for(const n in m.read)if(!current(n))delete m.read[n]
    return m.to.length>0
  })
  s.calls=(s.calls||[]).filter(c=>[c.from,...c.live,...c.ringing].every(current))
  mailChanged(s)
}
export function initPhones(s){
  s.messages??=[]
  s.calls??=[]
  s.phones??={}
  for(const owner in s.minds)if(!Object.hasOwn(s.phones,owner)){
    const id='phone'+(s.phoneSerial=(s.phoneSerial||0)+1)
    s.phones[owner]={id,owner,pocket:owner,battery:100,color:owner==='Nia'?'#824d3d':'#235656',
      background:'lagoon',app:'Home',photos:[],notes:[],calendar:[],share:[]}
    changed(s)
  }
}
export const device=(s,id)=>id&&Object.values(s.phones||{}).find(d=>d.id===id)
export function holder(s,d){
  return d.pocket||Object.keys(s.people).find(n=>['held','heldLeft','belt','pocket'].some(k=>s.people[n][k]===d.id))
}
export const locationOf=(s,d)=>s.people[holder(s,d)]||s.items[d.id]
export function reachable(s,n){
  if(n===host)return true
  const p=s.people[n],d=s.phones?.[n]
  return !!(d?.battery&&p&&!p.asleep&&!p.away&&holder(s,d)===n)
}
export const inHand=(s,n)=>device(s,s.people[n]?.held)||device(s,s.people[n]?.heldLeft)
export function addresses(s,who,to){
  const book=names(s),list=Array.isArray(to)?to:String(to||'').split(',')
  const users=list.map(raw=>book.find(n=>n.toLowerCase()===String(raw).trim().toLowerCase()))
  if(!book.includes(who)||!users.length||users.includes(undefined)||users.includes(who))throw Error('Choose other people from Contacts.')
  return [...new Set(users)].sort()
}
export const thread=m=>[m.from,...m.to].sort().join(',')
export const mailbox=(s,n)=>(s.messages||[]).filter(m=>m.from===n||m.to.includes(n))
export const unread=(s,n)=>mailbox(s,n).filter(m=>m.from!==n&&!Object.hasOwn(m.read,n))
export function mark(s,n,ids){
  let count=0
  for(const m of unread(s,n))if(ids.includes(m.id)){m.read[n]=s.time;count++}
  if(count)mailChanged(s)
  return count
}
export function hear(s,n,what,q){
  const p=s.people[n],m=s.minds[n]
  if(!p||p.asleep||p.away||!m||m.hearing===false)return
  recordHearing(m,{what,at:s.time,from:{x:q.x,y:q.y,z:q.z}},12)
}
export function alertPhone(s,d,reason){
  if(!d?.battery||d.silent)return
  const q=locationOf(s,d)
  if(!q||q.hidden||q.away)return
  d.buzz=s.time
  const g=s.grid
  if(g?.shots){
    g.shots.push({id:g.shotId=(g.shotId||0)+1,kind:'phone',value:reason==='call'?2:1,x:q.x,y:q.y,z:q.z,at:s.time})
    if(g.shots.length>40)g.shots.splice(0,20)
  }
  const carrying=holder(s,d)
  for(const [n,p] of Object.entries(s.people))if(distance(p,q)<3.5)
    hear(s,n,(n===carrying?'A phone you carry vibrates and ':'A phone nearby ')+(reason==='call'?'rings.':'chimes. '+reason+'.'),q)
}
export function send(s,from,to,text,picture,voice=false){
  initPhones(s)
  if(!reachable(s,from))throw Error('You need your powered phone.')
  const recipients=addresses(s,from,to)
  text=String(text??'').trim()
  if((!text&&!picture)||text.length>(voice?300:1000)||picture!=null&&!validPicture(picture))throw Error('Use a short message or a local picture.')
  // Keep the entire mail store bounded even with many group attachments.
  const clock=clockStamp(s)
  const m={clock,id:s.mailSerial=(s.mailSerial||0)+1,from,to:recipients,text,at:s.time,read:{[from]:s.time},
    ...(picture?{picture}:{}),...(voice?{voice:true}:{})}
  s.messages.push(m)
  let bytes=0
  for(let i=s.messages.length-1;i>=0;i--){
    bytes+=(s.messages[i].picture?.length||0)
    if(bytes>2000000||s.messages.length-i>600){s.messages.splice(0,i+1);break}
  }
  for(const n of recipients)alertPhone(s,s.phones[n],'New message')
  mailChanged(s)
  return m
}

export const callOf=(s,n)=>s.calls?.find(c=>c.live.includes(n)||c.ringing.includes(n))
export const connected=(s,a,b)=>!!callOf(s,a)?.live.includes(a)&&callOf(s,a).live.includes(b)
export function call(s,n,action,to){
  initPhones(s)
  if(['call','accept'].includes(action)&&!reachable(s,n))return fail('You need your powered phone.')
  const c=callOf(s,n)
  if(action==='call'){
    if(c){
      const on=c.live.filter(k=>k!==n)
      return fail(!c.live.includes(n)?c.from+' is calling you. Accept or reject first.':on.length?'Already connected with '+on.join(', ')+'. Speak normally, or hang.':
        'Still ringing '+c.ringing.join(', ')+', '+Math.max(0,Math.round(s.time-c.at))+' s, no answer yet. Calling again changes nothing. You can wait, hang or send a message.')
    }
    const ringing=addresses(s,n,to).filter(k=>!callOf(s,k)&&(k===host||s.phones[k]?.battery>0))
    if(!ringing.length)return fail('No line available.')
    s.calls.push({from:n,live:[n],ringing,at:s.time,next:s.time+4,lines:[]})
    for(const k of ringing)alertPhone(s,s.phones[k],'call')
    mailChanged(s)
    return ok('Calling '+ringing.join(', ')+'.')
  }
  if(!c)return fail('There is no call.')
  if(action==='accept'&&c.ringing.includes(n))c.live.push(n)
  else if(action==='reject'&&c.ringing.includes(n)){}
  else if(action==='hang'&&c.live.includes(n))c.live=c.live.filter(k=>k!==n)
  else return fail('No matching call.')
  c.ringing=c.ringing.filter(k=>k!==n)
  if(!c.live.length||c.live.length+c.ringing.length<2)s.calls.splice(s.calls.indexOf(c),1)
  mailChanged(s)
  return ok(action==='accept'?'Connected to '+c.live.filter(k=>k!==n).join(', ')+'.':'Left call.')
}
// This hook runs when the existing voice starts, never while speech is pending.
export function callLine(s,n,text){
  const c=callOf(s,n)
  if(!c?.live.includes(n)||c.live.length<2||!reachable(s,n))return false
  c.lines=[...c.lines,{from:n,text:String(text).slice(0,400),at:s.time,clock:clockStamp(s)}].slice(-16)
  for(const k of c.live)if(k!==n&&reachable(s,k))hear(s,k,n+' on the phone: '+text,s.people[k])
  mailChanged(s)
  return true
}
export function tickPhones(s,dt){
  if(!s.phones||Object.keys(s.minds).some(n=>!Object.hasOwn(s.phones,n)))initPhones(s)
  if((s.phoneTick??-1)<=s.time&&s.time-s.phoneTick<.24)return
  const elapsed=s.time>=(s.phoneTick??Infinity)?s.time-s.phoneTick:dt
  s.phoneTick=s.time
  for(const d of Object.values(s.phones)){
    if(d.tx&&inHand(s,d.owner)!==d)delete d.tx
    const old=d.battery
    if(d.charge){
      const q=locationOf(s,d)
      if(!q||Math.abs(q.x-3.45)>1.62||Math.abs(q.z-1.05)>1.2||Math.abs(q.y)>.9)d.charge=false
    }
    d.battery=Math.min(100,Math.max(0,old+elapsed*(d.charge?1/36:d.torch?-1/90:d.on||callOf(s,d.owner)?-1/240:-1/3600)))
    if(!d.battery){d.on=d.torch=false;delete d.tx;continue}
    if(d.timer!=null&&s.time>=d.timer){delete d.timer;alertPhone(s,d,'Timer');changed(s)}
    if(d.alarm!=null){
      const h=s.sky.hour
      if((h-d.alarm+24)%24<(h-d.lastHour+24)%24){delete d.alarm;delete d.alarmLabel;alertPhone(s,d,'Alarm');changed(s)}
      d.lastHour=h
    }
  }
  for(const c of [...s.calls]){
    for(const k of [...c.live,...c.ringing])if(k!==host&&(!s.minds[k]||!s.phones[k]?.battery))call(s,k,c.ringing.includes(k)?'reject':'hang')
    if(!s.calls.includes(c)||!c.ringing.length||s.time<c.next)continue
    if(s.time-c.at>=36){for(const k of [...c.ringing])call(s,k,'reject');continue}
    for(const k of c.ringing)alertPhone(s,s.phones[k],'call')
    c.next=s.time+4
  }
}
