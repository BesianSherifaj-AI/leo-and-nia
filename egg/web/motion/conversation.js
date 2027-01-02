// Eyes and head turn to a voice or to somebody who walks by. That is a reflex:
// it recruits nobody, infers nothing from text and adds no gesture. An authored
// gaze, head pose or action takes precedence. Nothing is deleted from the
// resident or the gait: that would slow down every later step of the engine.
const clamp=(x,b)=>Math.max(-b,Math.min(b,x))
const quiet=.5 // degrees left when a turned head counts as straight again
export function releaseTracking(p){
  const z=p.gait?.tracking
  if(!z)return
  for(const k of ['headYaw','eyeYaw'])if(p.joints?.[k]===z[k])delete p.joints[k]
}
// Somebody who starts to walk nearby draws one short look, then is let be.
function passerby(s,n,p,g,dt){
  const seen=g.seen??={at:{},who:'',left:0,rest:0,wait:0}
  if(seen.left>0&&(seen.left-=dt)<=0)seen.who=''
  // Four looks a second are plenty to notice a walk.
  if((seen.wait+=dt)<.25)return seen.who
  const span=s.time-(seen.time??s.time);seen.wait=0;seen.time=s.time;seen.rest=Math.max(0,seen.rest-span)
  for(const who in s.people){
    if(who===n)continue
    const q=s.people[who],old=seen.at[who],step=old&&span>0?Math.hypot(q.x-old.x,q.z-old.z)/span:0
    if(old){old.x=q.x;old.z=q.z}else seen.at[who]={x:q.x,z:q.z}
    if(q.away||seen.who||seen.rest||step<.35||step>7||Math.hypot(q.x-p.x,q.z-p.z)>4.5||Math.abs((q.y||0)-(p.y||0))>1)continue
    seen.who=who;seen.left=1.7;seen.rest=11
  }
  return seen.who
}
export function stanceInConversation(s,n,p,dt){
  const g=p.gait,mind=s.minds?.[n],a=mind?.doing
  if(!g)return
  const ready=mind&&(!p.action||p.action.op==='idle')&&!p.ground&&!p.posture&&!p.ride
  if(!ready&&!g.tracking)return
  const j=p.joints||{}
  const free=!p.away&&!p.asleep&&!p.fall&&!p.face?.gaze&&!p.face?.head
    &&j.torsoYaw==null&&j.headYaw==null&&j.eyeYaw==null
  if(!free){if(g.tracking)g.tracking=undefined;return}
  const walker=ready?passerby(s,n,p,g,dt):''
  const line=s.caption,voice=line&&s.people[line.who]?.speaking
  let to=''
  if(ready&&a?.kind==='talk'&&a.mine){
    const room=a.guest?s.minds[a.with]?.doing:a
    if(room&&voice&&line.id===room.voiceId){
      to=line.who===n?room.to||room.with:line.who
      if(room.members&&!room.members.includes(to))to=''
    }
  }else if(ready)to=voice&&line.who!==n?line.who:walker
  const q=to&&s.people[to]
  let side=0,near=q&&q!==p&&!q.away
  if(near){
    const x=q.x-p.x,z=q.z-p.z,angle=Math.atan2(x,-z)-p.yaw
    side=Math.atan2(Math.sin(angle),Math.cos(angle))
    near=Math.abs(side)<=1.45&&Math.hypot(x,z)<=4.6
  }
  // Without anybody to look at, the head comes back at its own pace.
  if(!near){side=0;if(!g.tracking)return}
  const track=g.tracking??={headYaw:0,eyeYaw:0,turn:0,shift:0}
  const follow=1-Math.exp(-dt*5)
  // Only a voice also brings the trunk round.
  const lean=voice?1:0
  track.turn+=(clamp(lean*side*.23,.172)-track.turn)*follow
  track.shift+=(lean*(p.speaking?.018:-.011)*Math.sin(side)-(track.shift||0))*(1-Math.exp(-dt*2.6))
  // The eyes arrive first. Relax fixation as the current utterance ends.
  const focus=voice?Math.min(1,Math.max(0,((line.until??Infinity)-s.time)/.36)):1
  const target=clamp(side*180/Math.PI,52)
  track.headYaw+=(target*.66-track.headYaw)*follow
  track.eyeYaw+=(clamp(target*(.72+.28*focus)-track.headYaw,18)-track.eyeYaw)*(1-Math.exp(-dt*19))
  if(!near&&Math.abs(track.headYaw)<quiet&&Math.abs(track.eyeYaw)<quiet&&Math.abs(track.turn)<.003){g.tracking=undefined;return}
  p.joints??={}
  p.joints.headYaw=track.headYaw;p.joints.eyeYaw=track.eyeYaw
}
