import {typingKey,keyPosition,typingStroke} from './deskkeys.js'
import {chairUser,deskDistance,deskLabel,deskPC,deskPoint,deskSpot,eggDesk,pcForStation,seatPC} from './deskstations.js'
export function deskSeat(s,n,p,a,dt,end,rest){
  const sit=a.op==='sit',current=seatPC(p),requested=sit&&pcForStation(a.target)
  const pc=requested||current
  const station=deskSpot(pc,s),label=deskLabel(pc)
  if(sit&&!station)return end(false,'No open floor space for '+label+'.')
  if(sit&&(p.sitProgress||p.seated)&&(current!==pc||a.target&&!requested))
    return end(false,'Stand up before changing seats.')
  if(sit&&p.seated==='computer')return end(true,'Already seated at '+label+'.')
  if(sit&&!p.sitProgress){
    if(p.seated||p.air||p.ride||p.ground)return end(false,'Stand on both feet at '+label+' before sitting.')
    const gap=deskDistance(p,pc,s)-.13
    if(gap>0)return end(false,'Move '+Math.ceil(gap*100)+' cm closer to the chair at '+label+'.')
    const who=chairUser(s,pc,n)
    if(who)return end(false,(who==='You'?'The host':who)+' occupies the space at '+label+'.')
    const diff=Math.atan2(Math.sin(station.yaw-p.yaw),Math.cos(station.yaw-p.yaw))
    p.yaw+=Math.min(dt*4,Math.max(-dt*4,diff))
    if(Math.abs(diff)>.01)return
    // The last step of the walk ends under the body first. A foot still far ahead would pull the hips down.
    const far=['left','right'].some(k=>p.feet?.[k]&&Math.hypot(p.feet[k].x-p.x,p.feet[k].z-p.z)>.3)
    if((p.gait?.swing||far)&&(a.settle=(a.settle||0)+dt)<1.2)return
    p.seatAnchor={x:p.x,y:p.y,z:p.z,yaw:station.yaw,desk:true,pc}
  }
  a.fromSeat??=p.sitProgress||0
  const u=Math.min(1,(a.transfer=(a.transfer||0)+dt)/.72)
  const f=p.sitProgress=a.fromSeat+((sit?1:0)-a.fromSeat)*u*u*(3-2*u)
  p.yaw=p.seatAnchor.yaw??p.yaw;p.crouch=.345*f
  p.seatAnchor.x=p.x-.417*f
  p.seated=null;p.seatContact=null;rest(p)
  if(u<1)return
  if(sit){
    p.seated='computer'
    p.seatContact={x:p.x,y:.465,z:p.z}
  }else delete p.seatAnchor
  return end(true,(sit?'Seated at ':'Standing at ')+label+'.')
}
export function typeHands(s,n,p,a,k,t,u,dt){
  const pc=a.pc||deskPC(s,n),desk=eggDesk(s,pc).desk,clock=a.keyClock
  const progress=clock&&(s.time-clock.at)*clock.rate
  const key=clock?typingStroke(s,pc,clock,progress):typingKey(s,pc)
  for(const side of ['left','right']){
    if(side==='left'&&p.heldLeft)continue
    const mouse=side==='right'&&desk?.input?.mouse&&s.time<desk.input.until
    const down=key?.hand===side,cap=down?key:keyPosition(side==='left'?'d':'k',pc,s)
    // The forearm aims inward. Place the index pad forward of the palm centre.
    p.joints[side+'Wrist']=90
    p.joints[side+'Hand']=12
    p.joints[side+'Index']=down?18:11
    p.joints[side+'Thumb']=18
    const target=mouse?deskPoint(pc,-5.65,.835,-1.392,s):{x:cap.x+.105,y:cap.y+(down?.052:.062),z:cap.z+(side==='left'?.049:-.049)}
    const hand=side==='left'?'left':'hand'
    p[hand]=k.mix(p[hand],target,Math.min(u,1-Math.exp(-dt*42)))
  }
  const stroke=desk?.input||desk?.doc?.typing
  const i=clock?Math.floor(progress):stroke&&Math.floor((s.time-(stroke.at??desk.at))*stroke.rate)
  const hit=key&&(!clock||key.depth>.0007)&&i!==a.stroke
  if(!clock||hit)a.stroke=i
  return hit
}
