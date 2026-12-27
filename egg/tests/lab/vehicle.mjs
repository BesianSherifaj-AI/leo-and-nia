import {vehicleTool} from '../../web/vehicle.js'
import {roadTool} from '../../web/roads.js'
export default function(s,{report,query,room,engine}){
  const shot=room.setShot;room.setShot=opts=>shot({...opts,focus:0})
  const kind=query.get('model')||'electric'
  if(query.has('fleet')){
    for(const [i,k] of query.get('fleet').split(',').entries()){
      const r=vehicleTool(s,'You',{kind:k,x:-24+i*3.35,z:2})
      if(!r.ok)throw Error(k+' '+r.text)
    }
  }
  const r=vehicleTool(s,'You',{kind,x:kind==='boat'?17:0,z:kind==='boat'?8:34})
  if(!r.ok)throw Error(r.text)
  const t=s.things.at(-1)
  t.lights=true
  if(query.has('open'))t.doors={'-1':1}
  if(query.has('rider')){
    const p=s.people.Leo
    p.ride=t.id;t.rider='Leo';t.belts={'-1':true}
    engine.tick(s,1/60)
  }
  s.gear={[t.id]:t}
  if(query.has('road'))for(const [kind,x,z] of [['lamp',2,30],['crossing',0,29],['sign',-2,30]])roadTool(s,'You',{kind,points:[[x,z]]})
  Object.defineProperty(report,'vehicleStats',{enumerable:true,get(){
    let tris=0,draws=0
    room.decor?.wild?.models?.get(t.id)?.root.traverseVisible(m=>{if(m.isMesh){tris+=(m.geometry.index?.count||m.geometry.attributes.position.count)/3;draws++}})
    return {tris,draws}
  }})
}
