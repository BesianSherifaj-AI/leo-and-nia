// A fixed lab fixture. Resident decisions are only made through the wardrobe step.
import {fitting,wear} from '../../web/garmentState.js'
export default function(s,{engine,query}){
  const who=query.get('who')||'Leo'
  Object.assign(s.people[who],fitting)
  engine.snapPose(s,who)
  const c=s.cast[who]
  wear(c,(query.get('ids')||'tee,jeans,leather-shoes').split(','),{})
  if(query.has('door'))c.look.changingUntil=s.time+3
  s.castRev=(s.castRev||0)+1
}
