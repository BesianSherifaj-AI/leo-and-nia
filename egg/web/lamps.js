// Three writes the number of lamps into every shader. A lamp that is switched off, or a room that is
// folded away, would build every shader of the world again in the middle of a picture. So the scene
// always holds the same number of lamps, and the lamps of the rooms only tell those what to do.
import * as T from './vendor/three.module.min.js'

export const POOL=globalThis.__pool||16
const known=new Set()

export function lamp(...a){
  const l=new T.PointLight(...a)
  l.isLight=false;known.add(l)
  l.dispose=()=>{
    if(known.delete(l))T.PointLight.prototype.dispose.call(l)
  }
  return l
}
export function disposeLamps(root){
  root.traverse(o=>{if(known.has(o))o.dispose()})
}
function strength(l,scene,eye){
  if(!(l.intensity>0))return 0
  let top=l
  for(let o=l;o;o=o.parent){if(!o.visible)return 0;top=o}
  if(top!==scene)return 0
  l.updateWorldMatrix(true,false)
  const e=l.matrixWorld.elements,d=Math.hypot(e[12]-eye.x,e[13]-eye.y,e[14]-eye.z)
  // A lamp close to the eye counts more, a wide one reaches further.
  return l.intensity*Math.max(l.color.r,l.color.g,l.color.b)*(l.distance||20)/(2+d*d)
}
export function createLamps(){
  const pool=Array.from({length:POOL},()=>{
    const l=new T.PointLight(0,0,1,2);l.matrixAutoUpdate=l.matrixWorldAutoUpdate=false
    l.name='Shared lamp';return l
  })
  const held=new Array(POOL).fill(null),rank=[]
  function update(scene,eye){
    rank.length=0
    for(const l of known){const w=strength(l,scene,eye);if(w>0)rank.push([l,w])}
    if(rank.length>POOL)rank.sort((a,b)=>b[1]-a[1]).length=POOL
    const on=new Set(rank.map(r=>r[0]))
    for(let i=0;i<POOL;i++)if(held[i]&&!on.delete(held[i]))held[i]=null
    // Each lamp keeps its place, so no uniform changes without a reason.
    for(const l of on)held[held.indexOf(null)]=l
    for(let i=0;i<POOL;i++){
      const l=held[i],p=pool[i]
      if(!l){p.intensity=0;continue}
      p.color.copy(l.color);p.intensity=l.intensity;p.distance=l.distance;p.decay=l.decay
      p.matrixWorld.copy(l.matrixWorld)
    }
  }
  return {pool,update,info:()=>({known:known.size,lit:held.filter(Boolean).length,pool:POOL}),
    dispose(){for(const l of pool){l.removeFromParent();l.dispose()}held.fill(null)}}
}
