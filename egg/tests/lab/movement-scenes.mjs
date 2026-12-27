import {createWorld,snapPose,enqueue} from '../../web/engine.js'
import {applyImpulse} from '../../web/touch.js'

export const scenes={
  walk:[2,{op:'walk',amount:2}],back:[1.35,{op:'walk',amount:-1}],side:[1.4,{op:'sidestep',amount:1.3}],
  run:[2.13,{op:'go',run:true,to:{x:0,z:-2},near:.1}],turn:[1.6,{op:'turn',amount:180}],
  jump:[1.38,{op:'jump'}],crouch:[1.3,{op:'crouch',amount:.54},{op:'stand'}],
  bench:[2.4,{op:'sit',target:'bench'},{op:'stand'}],floor:[2.25,{op:'sitdown'},{op:'getup'}],
  lie:[3.5,{op:'sitdown'},{op:'lie'},{op:'getup'}],push:[3.25,{op:'push',target:'cube'}],
  carry:[3.1,{op:'take',target:'cube'},{op:'walk',amount:1.5}],drop:[3,{op:'take',target:'cube'},{op:'drop'}],
  overhead:[2,{op:'raise',target:'left',amount:1.96}],wave:[1.9,{op:'wave',target:'right'}],
  salute:[1.9,{op:'salute',target:'left'}],reach:[1.2],across:[1.2],balance:[1],fall:[2],
  knee:[1.6,{op:'pose',joint:'rightHip',amount:71},{op:'pose',joint:'rightKnee',amount:88}],
  bow:[1.3,{op:'pose',joint:'torsoPitch',amount:-38},{op:'rest'}],
  twist:[1.4,{op:'pose',joint:'torsoYaw',amount:42},{op:'pose',joint:'headYaw',amount:-54}],
  elbow:[1.4,{op:'pose',joint:'leftElbow',amount:115},{op:'rest'}],
  idle:[4]
}
export function scenario(key,n){
  const s=createWorld(),p=s.people[n],[seconds,...actions]=structuredClone(scenes[key])
  for(const name in s.people)if(name!==n)Object.assign(s.people[name],{away:true,x:4,z:4})
  Object.assign(p,key==='bench'?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  if(['push','carry','drop'].includes(key))Object.assign(s.items.cube,{x:0,y:.26,z:1.46})
  snapPose(s,n)
  if(key==='reach'||key==='across')p.gesture={right:{at:[key==='reach'?.47:-.17,.05,.38],palm:'down'},ease:.65}
  if(key==='balance'||key==='fall')applyImpulse(s,n,{x:key==='fall'?155:45,z:-6})
  if(actions.length)enqueue(s,n,actions)
  return {s,p,frames:Math.round(seconds*60)}
}
