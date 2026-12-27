// The wardrobe uses the indoor chest's standing spot until it has its own station.
import {stations} from './places.js'
import {planHair,hairAtMirror} from './hair-choice.js'

export function hairJob(s,n,{do:verb,...choice},up,job){
  const plan=planHair(s,n,choice)
  if(!plan.pending)return {text:'hair',ops:[],bad:!plan.ok,result:plan.text}
  up()
  return job('hair at the wardrobe mirror',[{op:'hair',choice}])
}

// Enqueue only the requested appearance. The engine owns time, location and actor.
export function mirrorAction({choice}){
  const {style,hair,roots}=choice||{}
  return {op:'hair',target:'',choice:{style,hair,roots}}
}

export function mirrorStep(s,n,p,a,dt,end,k,walk,face){
  const spot=stations.wardrobe?.[0]??stations.chest[0]
  if(!a.hairStep){
    const there=walk(s,n,p,a,spot,.23,dt,k)
    if(there===false)return end(false,'No way to the wardrobe mirror. Hair unchanged.')
    if(!there||!face(p,{x:p.x+Math.sin(spot.yaw),z:p.z-Math.cos(spot.yaw)},dt,k))return
  }
  const here=Math.hypot(p.x-spot.x,p.z-spot.z,p.y)<=.32&&!p.ride&&!p.seated&&!p.ground
  const r=hairAtMirror(s,n,a.choice,a,here,a.hairStep?dt:0)
  if(!r.pending)return end(r.ok,r.text)
}
