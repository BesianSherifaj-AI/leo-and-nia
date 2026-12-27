import {typingKey,keyPosition} from './deskkeys.js'
import {stations} from './places.js'
const station=stations.computer[0]
export function deskSeat(s,n,p,a,dt,end,rest){
  const sit=a.op==='sit'
  if(sit&&p.seated==='computer')return end(true,'Already at the computer.')
  if(sit&&!p.sitProgress){
    if(p.seated||p.air||p.ride||p.ground||Math.hypot(p.x-station.x,p.z-station.z)>.13)return end(false,'Stand at the computer before sitting.')
    if(Object.entries(s.people).some(([who,q])=>n!==who&&!q.away&&Math.hypot(q.x-station.x,q.z-station.z)<.44))return end(false,'Chair occupied.')
    const diff=Math.atan2(Math.sin(station.yaw-p.yaw),Math.cos(station.yaw-p.yaw))
    p.yaw+=Math.min(dt*4,Math.max(-dt*4,diff))
    if(Math.abs(diff)>.01)return
    p.seatAnchor={x:p.x,y:p.y,z:p.z,yaw:station.yaw,desk:true}
  }
  a.fromSeat??=p.sitProgress||0
  const u=Math.min(1,(a.transfer=(a.transfer||0)+dt)/.72)
  const f=p.sitProgress=a.fromSeat+((sit?1:0)-a.fromSeat)*u*u*(3-2*u)
  p.yaw=station.yaw;p.crouch=.345*f
  p.seatAnchor.x=p.x-.417*f
  p.seated=null;p.seatContact=null;rest(p)
  if(u<1)return
  if(sit){
    p.seated='computer'
    p.seatContact={x:p.x,y:.465,z:p.z}
  }else delete p.seatAnchor
  return end(true,sit?'Seated at the computer.':'Standing at the computer.')
}
export function typeHands(s,p,a,k,t,u,dt){
  const key=typingKey(s)
  for(const side of ['left','right']){
    if(side==='left'&&p.heldLeft)continue
    const mouse=side==='right'&&s.desk?.input?.mouse&&s.time<s.desk.input.until
    const down=key?.hand===side,cap=down?key:keyPosition(side==='left'?'d':'k')
    // The forearm aims inward. Place the index pad forward of the palm centre.
    p.joints[side+'Wrist']=90
    p.joints[side+'Hand']=12
    p.joints[side+'Index']=down?18:11
    p.joints[side+'Thumb']=18
    const target=mouse?{x:-5.65,y:.835,z:-1.392}:{x:cap.x+.105,y:cap.y+(down?.052:.062),z:cap.z+(side==='left'?.049:-.049)}
    const hand=side==='left'?'left':'hand'
    p[hand]=k.mix(p[hand],target,Math.min(u,1-Math.exp(-dt*42)))
  }
  const stroke=s.desk?.input||s.desk?.doc?.typing
  const i=stroke&&Math.floor((s.time-(stroke.at??s.desk.at))*stroke.rate)
  const hit=key&&i!==a.stroke
  a.stroke=i
  return hit
}
