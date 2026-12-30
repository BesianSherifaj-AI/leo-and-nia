// Three writes the number of lamps into every shader. A lamp that is switched off, a room that is
// folded away, or a machine with a lamp of its own would build every shader of the world again in the
// middle of a picture. So the scene always holds the same number of lamps, and the lamps of the rooms,
// the machines and the phones only tell those what to do.
import * as T from './vendor/three.module.min.js'

export const POOL=globalThis.__pool||16
export const SPOTS=4
const known=new Set()
const knownSpots=new Set()

export function lamp(...a){
  const l=new T.PointLight(...a)
  l.isLight=false;known.add(l)
  l.dispose=()=>{
    if(known.delete(l))T.PointLight.prototype.dispose.call(l)
  }
  return l
}
export function spotLamp(...a){
  const l=new T.SpotLight(...a)
  l.isLight=false;knownSpots.add(l)
  l.dispose=()=>{if(knownSpots.delete(l))T.SpotLight.prototype.dispose.call(l)}
  return l
}
export function disposeLamps(root){
  root.traverse(o=>{if(known.has(o)||knownSpots.has(o))o.dispose()})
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
  const points=Array.from({length:POOL},()=>{
    const l=new T.PointLight(0,0,1,2);l.matrixAutoUpdate=l.matrixWorldAutoUpdate=false
    l.name='Shared lamp';return l
  })
  const spots=Array.from({length:SPOTS},()=>{
    const l=new T.SpotLight(0,0,1,Math.PI/3,0,2);l.matrixAutoUpdate=l.matrixWorldAutoUpdate=false
    l.name='Shared spot';l.castShadow=false;l.intensity=0;return l
  })
  const pool=[...points,...spots],heldPoints=new Array(POOL).fill(null),heldSpots=new Array(SPOTS).fill(null),rank=[]
  function assign(scene,eye,source,target,held){
    rank.length=0
    for(const l of source){const w=strength(l,scene,eye);if(w>0)rank.push([l,w])}
    if(rank.length>target.length)rank.sort((a,b)=>b[1]-a[1]).length=target.length
    const on=new Set(rank.map(r=>r[0]))
    for(let i=0;i<held.length;i++)if(held[i]&&!on.delete(held[i]))held[i]=null
    // Each lamp keeps its place, so no uniform changes without a reason.
    for(const l of on)held[held.indexOf(null)]=l
    for(let i=0;i<held.length;i++){
      const l=held[i],p=target[i]
      if(!l){p.intensity=0;continue}
      p.color.copy(l.color);p.intensity=l.intensity;p.distance=l.distance;p.decay=l.decay
      p.matrixWorld.copy(l.matrixWorld)
      if(p.isSpotLight){
        p.angle=l.angle;p.penumbra=l.penumbra
        l.target.updateWorldMatrix(true,false);p.target.matrixWorld.copy(l.target.matrixWorld)
      }
    }
  }
  function update(scene,eye){
    assign(scene,eye,known,points,heldPoints)
    assign(scene,eye,knownSpots,spots,heldSpots)
  }
  return {pool,update,info:()=>({known:known.size,lit:heldPoints.filter(Boolean).length,pool:POOL,
      spots:{known:knownSpots.size,lit:heldSpots.filter(Boolean).length,pool:SPOTS}}),
    dispose(){for(const l of pool){l.removeFromParent();l.dispose()}heldPoints.fill(null);heldSpots.fill(null)}}
}
