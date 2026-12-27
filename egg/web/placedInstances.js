// Repeat a completed, rigid primitive design with one draw per material. Held and animated
// things keep their normal model. Keep instance IDs for the host's click ray.
import * as T from './vendor/three.module.min.js'
import {isMachine} from './things.js'
const primitive=new Set(['box','tube','ball','cone','ring','wheel'])
export function placedInstances(parent,make,discard){
  const groups=new Map(),keys=new WeakMap(),matrix=new T.Matrix4(),pose=new T.Object3D()
  function signature(t){
    if(keys.has(t))return keys.get(t)
    const key=!isMachine(t)&&!t.vehicle&&!t.printed&&t.done===t.parts?.length&&t.parts?.length&&
      t.parts.every(q=>q&&primitive.has(q.shape)&&q.moves==='still'&&!q.glow)?
      JSON.stringify([t.name,t.size,t.printSpan,t.parts]):''
    keys.set(t,key);return key
  }
  function create(t){
    const source=make(t),batches=[]
    source.root.removeFromParent();source.root.updateMatrixWorld(true)
    source.root.traverseVisible(o=>{
      if(!o.isMesh)return
      const mesh=new T.InstancedMesh(o.geometry,o.material,400)
      mesh.count=0;mesh.userData.thingIds=[];mesh.frustumCulled=false
      mesh.castShadow=o.castShadow;mesh.receiveShadow=o.receiveShadow
      batches.push({mesh,local:o.matrixWorld.clone()});parent.add(mesh)
    })
    return {source,batches,count:0}
  }
  function release(key,g){
    for(const {mesh} of g.batches){mesh.removeFromParent();mesh.dispose()}
    discard(g.source);groups.delete(key)
  }
  function draw(s,building){
    const held=new Set([building])
    for(const p of Object.values(s.people))for(const k of ['held','heldLeft','belt','pocket'])held.add(p[k])
    const pending=new Map(),ids=new Set()
    if(s.things?.length>=48)for(const t of s.things){
      const gear=s.gear?.[t.id]||t,p=t.big?gear:s.items[t.id]
      if(!p||p.hidden||held.has(t.id)||t.rider||gear.done!=null&&gear.done!==t.parts?.length)continue
      const key=signature(t);if(!key)continue
      if(!pending.has(key))pending.set(key,[])
      pending.get(key).push(t)
    }
    for(const [key,g] of groups)if(!(pending.get(key)?.length>=6))release(key,g)
    let newGroups=0
    for(const [key,list] of pending){
      if(list.length<6)continue
      if(!groups.has(key)){
        if(newGroups++>=2)continue
        groups.set(key,create(list[0]))
      }
      const {batches}=groups.get(key),count=Math.min(400,list.length)
      for(let i=0;i<count;i++){
        const t=list[i],gear=s.gear?.[t.id]||t,p=t.big?gear:s.items[t.id]
        ids.add(t.id)
        pose.position.set(p.x,p.y-(t.big?0:.12),p.z)
        pose.rotation.set(t.tilt||0,-(gear.yaw??t.yaw??0),0,'YXZ')
        pose.scale.setScalar(t.editScale||1);pose.updateMatrix()
        for(const {mesh,local} of batches){
          mesh.setMatrixAt(i,matrix.multiplyMatrices(pose.matrix,local));mesh.userData.thingIds[i]=t.id
        }
      }
      for(const {mesh} of batches){mesh.count=count;mesh.instanceMatrix.needsUpdate=true;mesh.boundingSphere=null}
    }
    return ids
  }
  return {draw,dispose(){for(const [key,g] of groups)release(key,g)}}
}
