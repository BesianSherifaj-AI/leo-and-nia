// A turn is ordered. A later edit sees what earlier edits in the same turn asked to place.
// Only the engine changes the world and reports which placements actually succeeded.
import {spread,ground} from './agent.js'

const jobText=r=>(r.part||r.kind)+': '+r.kind+' '+JSON.stringify(r.from)+' to '+JSON.stringify(r.to)+(r.hollow?' hollow':'')
export function planCells(s,q,r,jobs,cut,work){
  const taken=new Set(Object.keys(s.grid.cells)),changed=new Map()
  const current=(x,y,z)=>{
    const k=x+','+y+','+z
    return changed.has(k)?changed.get(k):s.grid.cells[k]?.[0]
  }
  function box(w){
    const list=spread(q,w,701)
    if(list.length<=700)return list
    q.log.push('- Area exceeds 700 cells. Nothing placed or removed for this area. Split the range.')
    if(work)work.incomplete=true
    return []
  }
  for(const w of r.remove){
    const list=box({...w,kind:''}).filter(([x,y,z])=>current(x,y,z))
    for(const [x,y,z] of list){const k=x+','+y+','+z;taken.delete(k);changed.set(k,'')}
    if(list.length)jobs.push({text:'took away '+JSON.stringify(w.from)+' to '+JSON.stringify(w.to),ops:cut(list),keep:true})
  }
  for(const w of r.place){
    let all=box(w)
    if(!all.length)continue
    // A wire must have its own free cell.
    if(w.kind==='wire')all=all.filter(([x,y,z])=>!taken.has(x+','+y+','+z))
    if(!all.length){q.log.push('- '+jobText(w)+': wire needs a free place');continue}
    const g=ground(s,q,all,taken),list=g.list.filter(([x,y,z,k])=>current(x,y,z)!==k)
    for(const [x,y,z,k] of list)changed.set(x+','+y+','+z,k)
    if(list.length)jobs.push({text:jobText(w)+(g.down?' (it sank '+g.down+' down onto what is below)':''),ops:cut(list),keep:true})
    else q.log.push('- '+jobText(w)+': '+(changed.size?'already in this plan or on site':'stands there already'))
  }
  return current
}
