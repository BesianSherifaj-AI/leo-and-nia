import {arenaCommand} from '../../web/arena.js'
import {courtPoint} from '../../web/places.js'
export function fixture(s,engine,game='boxing',move='jab',range=.79,guard='open'){
  const names=['Leo','Nia']
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],courtPoint(s.arenaSite,(i?1:-1)*range/2,0),{yaw:(i?-1:1)*Math.PI/2-s.arenaSite.yaw})
    engine.snapPose(s,n)
  }
  const act=(i,input)=>{const r=arenaCommand(s,names[i],input);if(!r.ok)throw Error(input+' '+r.text)}
  act(0,'invite Nia '+game+' 1 60');act(1,'accept')
  if(game==='obstacles'||game==='robots'||game==='cars')return act
  act(0,'ready');act(1,'ready')
  for(let i=0;i<181;i++)engine.tick(s,1/60)
  if(move&&s.arena.match.fighters){
    act(0,'plan orthodox '+range+' high 70 hold,'+move+',hold')
    act(1,'plan orthodox '+range+' '+guard+' 70 hold,hold,hold')
    engine.tick(s,1/60)
  }
  return act
}
export default function(s,{engine,query}){
  const act=fixture(s,engine,query.get('game')||'boxing',query.get('move')||'jab',+(query.get('gap')||.79),query.get('guard')||'open')
  if(query.has('shot'))act(0,'shoot '+query.get('shot').split(',').join(' '))
}
