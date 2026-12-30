// Silent fitting-room fixtures. Only the lab supplies these targets.
import {stations} from '../../web/places.js'
import {pianoReady,playingFingers} from '../../web/fingering.js'

export default function(s,{query,engine,report}){
  const who=query.get('who')||'Leo',pose=query.get('fit')
  if(pose==='pair'){
    for(const name of ['Leo','Nia']){
      Object.assign(s.people[name],{x:name==='Leo'?-.44:.44,z:0,yaw:Math.PI})
      engine.snapPose(s,name)
    }
    for(let i=0;i<63;i++)engine.tick(s,1/60)
    return
  }
  s.people[who==='Leo'?'Nia':'Leo'].away=true
  const p=s.people[who]
  const desk=['desk','typing','mouse','key'].includes(pose),keys=pose==='piano'
  Object.assign(p,keys?pianoReady(s):desk?stations.computer[0]:{x:0,z:0,yaw:Math.PI})
  if(query.has('cut'))s.cast[who].look.outfit=query.get('cut')
  engine.snapPose(s,who)
  function advance(frames,...actions){
    if(actions.length)engine.enqueue(s,who,actions)
    for(let i=0;i<frames;i++)engine.tick(s,1/60)
  }
  if(keys){
    // Two simultaneous contacts exercise both hands without starting audio.
    const notes=[55,69].map(m=>[.30,m,2,.6,'piano'])
    s.tune={by:who,notes,at:s.time,seconds:3}
    advance(47)
    report.keys=playingFingers(s,who).map(q=>[q.hand,q.finger,q.down])
  }
  if(desk&&!query.has('standing'))advance(93,{op:'sit',target:'computer'})
  if(pose==='mouse'||pose==='key'){
    s.desk={by:who,at:s.time,app:'games',doc:{}}
    s.monitor=pose==='mouse'?{mouse:{x:36,y:48,down:true}}:{key:{name:query.get('key')||'j',until:s.time+1}}
    advance(30)
  }
  if(pose==='typing'){
    const standing=query.has('standing'),action={op:'type',seconds:3,text:'a short note',standing}
    if(standing)advance(55,action)
    else{
      advance(1,action)
      const clock=p.action.keyClock
      advance(Math.round((clock.at+.665/clock.rate-s.time)*60))
    }
  }
  if(pose==='stand')advance(63)
  if(pose==='walk')advance(22,{op:'walk',amount:2})
  if(pose==='lie')advance(170,{op:'sitdown'},{op:'lie'})
  if(pose==='up'){
    advance(46,{op:'raise',target:'left',amount:1.95})
    // Mirror the solved target so the two sleeves are visible together.
    p.hand={...p.left,x:-p.left.x}
  }
  if(pose==='bend')advance(45,{op:'pose',joint:'torsoPitch',amount:-39})
  if(pose==='squat')advance(60,{op:'crouch',amount:.62})
  if(pose==='turn')advance(49,{op:'pose',joint:'headYaw',amount:-58})
  report.fit={who,pose,seat:p.seated,stool:p.motor?.stool,recline:p.recline,
    instrument:p.motor?.instrument,left:p.left,right:p.hand}
}
