import {arenaObject} from './places.js'
// The World app has no independent editor. The same checked entry points
// serve a resident and the studio. Missing providers must fail closed.
import {distance,fail,ok} from './messages.js'
const adapters=new WeakMap()
export function connectPhone(s,services){adapters.set(s,{...adapters.get(s),...services})}
export const services=s=>adapters.get(s)||{}
export function nearby(s,n){
  const p=s.people[n],out=[]
  const arena=arenaObject(s)
  for(const t of arena?[arena,...s.things||[]]:s.things||[]){
    const q=s.items[t.id]||t
    if(q.hidden||distance(p,q)>24)continue
    out.push({id:t.id,name:t.name||t.id,x:q.x,y:q.y||0,z:q.z,distance:distance(p,q)})
  }
  return out.sort((a,b)=>a.distance-b.distance).slice(0,24)
}
const number=x=>Math.round(x*100)/100
export function world(s,n,d,action,args){
  const place=services(s).place,items=nearby(s,n)
  d.map=items.map(({x,z,id})=>({x,z,id}))
  if(action==='world')return ok(items.map(t=>t.id+' '+t.name+' · '+[t.x,t.y,t.z].map(number).join(' ')).join('\n')||'No things within 24 m.')
  if(!place)return fail('The World editor is offline.')
  if(action==='undo')return place.undo(s,n)
  if(['block','model','plan'].includes(action)){
    const [id,...xyz]=args,fn=place[{block:'placeBlock',model:'placeModel',plan:'placePlan'}[action]]
    const generic=services(s).plans?.placeCommand
    if(!fn&&!generic)return fail('This editor cannot place a '+action+' yet.')
    if(!id||xyz.length!==3||!xyz.every(x=>Number.isFinite(+x)))return fail('Give a name and x y z.')
    const at={x:+xyz[0],y:+xyz[1],z:+xyz[2]}
    return fn?fn(s,n,id,at):generic(s,n,{op:action,name:id,at})
  }
  const id=action==='select'?args[0]:d.selected
  if(!id||!items.some(t=>t.id===id))return fail('Select a nearby thing first.')
  const allowed=place.canEdit(s,n,id)
  if(allowed!==true&&allowed?.ok!==true)return fail(allowed?.text||'This is locked.')
  if(action==='select'){d.selected=id;return ok('Selected '+id+'.')}
  if(action==='delete')return place.removeThing(s,n,id)
  if(action==='copy'){
    const {x,y,z}=items.find(t=>t.id===id)
    return place.copyThing(s,n,id,{x:x+1,y,z})
  }
  if(args.length!==(action==='move'?3:1)||!args.every(x=>Number.isFinite(+x)))return fail('Give numbers for '+action+'.')
  const [x,y,z]=args.map(Number)
  const patch=action==='move'?{x,y,z}:action==='turn'?{yaw:x*Math.PI/180}:{size:x}
  return place.moveThing(s,n,id,patch)
}
