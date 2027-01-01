// What a body is doing now, in a few plain words. It is read from the joints and the posture, never from what was asked.
// Pure: no world, no memory, no advice. Who composes a question calls it once. A resting body gives no words at all.
const sides=['right','left'],rad=Math.PI/180
const MOST=160 // Characters that the limbs may add to a question.

// Two equal links from the shoulder give the place of the hand, in arm lengths. up is -1 when the arm hangs.
function reach(j={},side){
  const lift=(j[side+'Shoulder']||0)*rad,out=(j[side+'ShoulderOut']||0)*rad,elbow=j[side+'Elbow']||0
  const a=Math.cos(lift),b=Math.cos(lift+elbow*rad)
  return {bent:elbow>=45,up:-Math.cos(out)*(a+b)/2,ahead:(Math.sin(lift)+Math.sin(lift+elbow*rad))/2,aside:Math.sin(out)*(a+b)/2}
}
// How high the hand is on the own body, for these joints.
export function handHeight(joints,side){
  const {up}=reach(joints,side)
  return {up,text:up>.6?'above the head':up>.2?'at head height':up>-.2?'at shoulder height':up>-.65?'at chest height':'at hip height'}
}
// The shape of one arm.
export function armNow(p,side){
  const {bent,up,ahead,aside}=reach(p.joints,side)
  if(up>.5)return bent?'raised and bent':'raised'
  if(bent)return 'bent'
  if(ahead>.6)return 'stretched forward'
  if(aside>.6)return 'stretched out to the side'
  if(ahead<-.4)return 'stretched back'
  return up>-.9?'lifted a little':''
}

// How the body rests. carrier is the one who carries it, ride the name of what it sits on.
export function restNow(p,{carrier,ride}={}){
  if(p.ride)return {kind:'sitting',text:'sitting on '+(ride||'a vehicle')}
  if(carrier)return {kind:'carried',text:'carried by '+carrier}
  if(p.fall)return p.fall.phase==='falling'?{kind:'falling',text:'falling'}:{kind:'lying',text:'on the ground after a fall'}
  if(p.recline>.5)return {kind:'lying',text:'lying on the ground'}
  if(p.seated)return {kind:'sitting',text:'sitting'}
  if(p.ground)return {kind:'sitting',text:'sitting on the ground'}
  if(p.air)return {kind:'air',text:'in the air'}
  return p.crouch>.25&&!p.sitProgress?{kind:'crouching',text:'crouching'}:{kind:'standing',text:'standing'}
}

const same=(shapes,own)=>{
  const [r,l]=sides.map(side=>shapes[side])
  if(r&&r===l)return [(own?'Both your arms are ':'both arms ')+r]
  return sides.filter(side=>shapes[side]).map(side=>own?'Your '+side+' arm is '+shapes[side]:side+' arm '+shapes[side])
}
// What an eye sees of somebody's arms.
export const armsSeen=p=>same(Object.fromEntries(sides.map(side=>[side,armNow(p,side)])),false).join(', ')

// Trunk, head and a lifted leg, each only when it is clearly out of its rest.
export function limbsNow(p){
  const j=p.joints||{},out=[],way=(v,least,plus,minus)=>v>least?plus:v<-least?minus:''
  if(!p.seated&&!p.ground&&!p.ride&&!p.recline)for(const side of sides){
    const stop=p.motor?.[side]?.legBlock
    if(Math.max(j[side+'Hip']||0,j[side+'Knee']||0)>30)out.push('Your '+side+' leg is '+(stop?'stopped by the '+stop:'lifted'))
  }
  const trunk=[way(j.torsoPitch||0,12,'leaning back','bent forward'),way(j.torsoYaw||0,15,'turned to the right','turned to the left')].filter(Boolean)
  if(trunk.length)out.push('Your upper body is '+trunk.join(' and '))
  const head=[way(j.headPitch||0,15,'up','down'),way(j.headYaw||0,15,'to the right','to the left')].filter(Boolean)
  if(head.length)out.push('Your head is turned '+head.join(' and '))
  return out
}

// The sentences about the limbs. held is the line about poses that stay for the host, use says what an arm is busy with.
export function bodyNow(p,{held='',use=()=>''}={}){
  const shapes={},busy=sides.filter(side=>use(side)==='work')
  for(const side of sides){
    const h=p.armsHeld?.[side]
    // A held arm is told by its own line. Hands at work are told by the work.
    shapes[side]=h&&!h.drop||busy.includes(side)?'':armNow(p,side)
  }
  let text=held
  for(const row of [...same(shapes,true),...busy.length===2?[]:limbsNow(p)]){
    const next=(text?text+' ':'')+row+'.'
    if(next.length<=MOST)text=next
  }
  return text
}
