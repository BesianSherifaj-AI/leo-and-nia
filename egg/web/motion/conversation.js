// Follow an existing exchange only. Do not recruit a listener or infer intent
// from text. An authored gaze, head pose, action or rest takes precedence.
const clamp=(x,b)=>Math.max(-b,Math.min(b,x))
export function releaseTracking(p){
  const z=p.gait?.tracking
  if(!z)return
  for(const k of ['headYaw','eyeYaw'])if(p.joints?.[k]===z[k])delete p.joints[k]
}
export function stanceInConversation(s,n,p,dt){
  const g=p.gait,a=s.minds?.[n]?.doing
  if(!g)return
  const j=p.joints||{}
  const ready=a?.kind==='talk'&&a.mine&&!p.away&&!p.asleep&&!p.fall&&!p.ground&&!p.posture
    &&(!p.action||p.action.op==='idle')&&!p.face?.gaze&&!p.face?.head
    &&j.torsoYaw==null&&j.headYaw==null&&j.eyeYaw==null
  const room=ready&&(a.guest?s.minds[a.with]?.doing:a)
  const line=s.caption
  const speaking=room&&line&&line.id===room.voiceId&&s.people[line.who]?.speaking
  const to=speaking&&(line.who===n?room.to||room.with:line.who)
  const q=to&&s.people[to]
  if(!q||q===p||q.away||room.members&&!room.members.includes(to)){
    delete g.tracking
    return
  }
  const x=q.x-p.x,z=q.z-p.z,angle=Math.atan2(x,-z)-p.yaw
  const side=Math.atan2(Math.sin(angle),Math.cos(angle))
  if(Math.abs(side)>1.45||Math.hypot(x,z)>4.6){delete g.tracking;return}
  const track=g.tracking??={headYaw:0,eyeYaw:0,turn:0,shift:0}
  const follow=1-Math.exp(-dt*5)
  track.turn+=(clamp(side*.23,.172)-track.turn)*follow
  track.shift+=((p.speaking?.018:-.011)*Math.sin(side)-(track.shift||0))*(1-Math.exp(-dt*2.6))
  // The eyes arrive first. Relax fixation as the current utterance ends.
  const focus=Math.min(1,Math.max(0,((line.until??Infinity)-s.time)/.36))
  const target=clamp(side*180/Math.PI,52)
  track.headYaw+=(target*.66-track.headYaw)*follow
  track.eyeYaw+=(clamp(target*(.72+.28*focus)-track.headYaw,18)-track.eyeYaw)*(1-Math.exp(-dt*19))
  p.joints??={}
  p.joints.headYaw=track.headYaw;p.joints.eyeYaw=track.eyeYaw
}
