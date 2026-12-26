// A pose is local to one cell. Both the printable model and the instanced
// viewer use these end stops. Only a changed input starts a short stroke.
import {Matrix4} from './vendor/three.module.min.js'

export const drives=new Map([
  ['lever',.155],['button',.085],['door',.30],['piston',.18],['sticky',.18],['lamp',.105]
])
const offset=new Matrix4()
export function pose(kind,t,m=new Matrix4()){
  if(kind==='door')return m.makeTranslation(-.44,0,0)
    .multiply(offset.makeRotationY(-Math.PI*.5*t)).multiply(offset.makeTranslation(.44,0,0))
  if(kind==='lever')return m.makeTranslation(0,-.36,0)
    .multiply(offset.makeRotationX((1-2*t)*Math.PI/5.625))
  if(kind==='button')return m.makeTranslation(0,-.085*t,0)
  if(kind==='piston'||kind==='sticky')return m.makeTranslation(0,0,-t)
  return m.identity()
}

export function createDrives(buckets){
  const states=new Map(),active=new Set(),local=new Matrix4(),matrix=new Matrix4()
  function draw(r){
    const b=buckets.get(r.id),i=b.at.get(r.key)
    if(i===undefined)return
    const t=r.value*r.value*(3-2*r.value)
    matrix.multiplyMatrices(r.base,pose(r.kind,t,local))
    for(const mesh of b.meshes){
      mesh.setMatrixAt(i,matrix)
      if(r.kind==='lamp'){
        // Scale the diffuser's linear radiance independently of other lamps.
        const a=.095+.905*t
        mesh.instanceColor.setXYZ(i,a,a,a)
      }
    }
    b.fresh=true
  }
  function bind(key,kind,on,id,base){
    let r=states.get(key)
    if(!r||r.kind!==kind){
      r={key,kind,value:on,target:on,base:base.clone(),id}
      states.set(key,r)
    }else{
      r.base.copy(base);r.id=id
      if(on!==r.target){r.target=on;active.add(key)}
    }
    draw(r)
  }
  function step(dt,spinning){
    for(const key of active){
      const r=states.get(key),d=dt/drives.get(r.kind)
      r.value=r.target?Math.min(1,r.value+d):Math.max(0,r.value-d)
      if(!spinning.has(key))draw(r)
      if(r.value===r.target)active.delete(key)
    }
  }
  return {bind,step,forget(key){states.delete(key);active.delete(key)}}
}
