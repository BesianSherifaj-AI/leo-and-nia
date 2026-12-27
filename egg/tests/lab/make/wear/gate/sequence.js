// The same uninterrupted one-sixtieth-second inputs drive the live film
// and the measurement rig. Do not recreate a pose for each exposure.
export const durations={walk:145,sit:150,squat:110,raise:165,turn:96,run:130}
export function sequence(engine,n,action){
  const s=engine.createWorld(),p=s.people[n]
  for(const [k,q] of Object.entries(s.people))if(k!==n)Object.assign(q,{away:true,x:4,z:4})
  Object.assign(p,action==='sit'?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  engine.snapPose(s,n)
  const start={
    walk:{op:'walk',amount:2},run:{op:'go',run:true,to:{x:0,z:-2},near:.1},
    sit:{op:'sit',target:'bench'},squat:{op:'crouch',amount:.54},
    turn:{op:'turn',amount:90},raise:{op:'raise',target:'right',amount:1.97}
  }
  const reverse={sit:[78,{op:'stand'}],squat:[53,{op:'crouch',amount:0}],
    raise:[82,{op:'raise',target:'right',amount:.87}]}
  let frame=0
  return {s,p,get frame(){return frame},step(){
    frame++
    if(frame===1)engine.enqueue(s,n,[start[action]])
    if(reverse[action]?.[0]===frame)engine.enqueue(s,n,[reverse[action][1]])
    engine.tick(s,1/60)
  }}
}
