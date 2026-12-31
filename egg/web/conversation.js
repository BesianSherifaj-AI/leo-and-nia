// A conversation has one floor. A turn is an opportunity to listen or leave
// as well as to speak. Only people within earshot receive the actual words.
export function roomFor(s,n){
  const a=s.minds[n]?.doing
  if(a?.kind!=='talk'||!a.mine)return
  const host=a.guest?a.with:n,room=s.minds[host]?.doing
  if(room?.kind!=='talk'||room.guest||!room.mine)return
  room.members??=[host,room.with]
  room.id??=++s.serial
  if(room.members.includes(n))return room
}
export function floor(room,now=0,available=()=>true){
  const list=room.members
  const start=list.indexOf(room.last)+1
  const order=list.slice(start).concat(list.slice(0,start))
  const ready=order.filter(k=>{
    const l=room.listeners?.[k]
    return available(k)&&(!l||l.until!=null&&now>=l.until)
  })
  if(ready.includes(room.jumpIn))return room.jumpIn
  return ready.find(k=>room.listeners?.[k]?.cutIn)||(ready.includes(room.to)?room.to:ready[0])
}
// Hearing a name offers a turn. Only the listener can decide to speak.
export function heardName(room,n,text){
  const l=room.listeners?.[n]
  const name=n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  if(l&&new RegExp('(?<![\\p{L}\\p{N}_])'+name+'(?![\\p{L}\\p{N}_])','iu').test(text))l.until=0
}
export function depart(s,n,room){
  const at=room.members.indexOf(n),host=room.members[0],members=room.members.filter(k=>{
    const a=s.minds[k]?.doing
    return k!==n&&(a===room||a?.kind==='talk'&&a.mine&&a.guest&&a.with===host)
  }),next=s.minds[members[0]]?.doing
  if(!next)return
  // Transfer only the shared floor. Orders, pending questions and work
  // underneath the conversation belong to the individual.
  if(next!==room){
    for(const key of ['id','idea','lines','last','to','jumpIn','spoke','pause','quiet','turn','voiceId','listeners','leaving'])
      if(key in room)next[key]=room[key]
    delete next.guest
    next.met=true
  }
  next.members=members
  next.with=members[1]
  for(const k of members.slice(1))s.minds[k].doing.with=members[0]
  if(next.last===n)next.last=members[(at+members.length-1)%members.length]
  for(const key of ['jumpIn','to','leaving'])if(next[key]===n)delete next[key]
  if(next.listeners)delete next.listeners[n]
}
export function present(s,n,room){
  const p=s.people[n],q=s.people[room.members[0]]
  return p&&q&&!p.away&&!p.asleep&&Math.hypot(q.x-p.x,q.z-p.z)<=7
}
export function joinTalk(s,n,room,first){
  if(!room||room.then||room.leaving||room.members.length>=6||room.members.includes(n)||!present(s,n,room))return false
  const m=s.minds[n]
  if(m.doing)return false
  room.members.push(n)
  if(first)room.jumpIn=n
  m.doing={kind:'talk',mine:true,guest:true,with:room.members[0],at:s.time,turn:0,looks:0,fails:0,step:0,idea:room.idea}
  return true
}
export function passFloor(room,n,r,now){
  room.turn=(room.turn||0)+1
  room.last=n
  if(room.jumpIn===n)delete room.jumpIn
  room.to=r.to!==n&&room.members.includes(r.to)?r.to:null
  room.spoke=now
  const group=room.members.length>2
  room.quiet=group||r.say?0:Math.min(30,room.quiet?room.quiet*2:3)
  room.pause=group||r.say?0:Math.min(30,Math.max(0,r.pause??room.quiet))
  if(room.listeners){
    delete room.listeners[n]
    if(room.listeners[room.to])room.listeners[room.to].until=0
  }
  if(r.then==='finished'){
    if(group)room.leaving=n
    else room.then='finished'
  }else if(group&&Number.isFinite(r.listen)){
    room.listeners??={}
    room.listeners[n]={until:r.listen>0?now+r.listen:null,cutIn:!!r.cutIn}
  }
}
export function receive(m,who,text,meta){
  const line={who,text,to:meta.to||'',id:meta.id,part:meta.part}
  if(meta.clock)line.clock=meta.clock
  m.dialogue=[...(m.dialogue||[]),line].slice(-20)
  if(meta.keep)m.talkNotes=[...(m.talkNotes||[]),{...line,keep:meta.keep}].slice(-6)
}
// A streamed opening can be audible before the addressee is known. Amend
// only copies already heard. A queued clip still has the original metadata.
export function address(s,meta,to,keep){
  Object.assign(meta,{to,keep})
  for(const m of Object.values(s.minds)){
    const line=m.dialogue?.find(l=>l.part===meta.part)
    if(!line)continue
    line.to=to||''
    if(keep)m.talkNotes=[...(m.talkNotes||[]),{...line,keep}].slice(-6)
  }
}
const quote=l=>l.who+(l.to?' → '+l.to:'')+': '+l.text
export function talkContext(s,n,room){
  const m=s.minds[n],members=room.members
  const dialogue=(m.dialogue||[]).filter(l=>l.id===room.id),conversation=dialogue.map(quote)
  const invitees=members.length<6?Object.keys(s.minds).filter(k=>!members.includes(k)&&present(s,k,room)&&!s.minds[k].pair):[]
  const listening=members.filter(k=>room.listeners?.[k]&&(room.listeners[k].until??Infinity)>s.time)
  return {members:members.slice(),invitees,listening,peer:members.filter(k=>k!==n).join(', '),
    topic:room.idea||'',conversation,conversationClock:dialogue.map(l=>l.clock||''),turn:room.turn||0}
}
export function reminders(m){
  return (m.talkNotes||[]).map(l=>l.keep+' · '+quote(l))
}
