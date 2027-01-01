// No game or global patches here. Use a private palette to preserve every live joint.
import * as T from './vendor/three.module.min.js'
import {joints} from './integrated-rig.js'
import profiles from './studio-controls.mjs'
import {bind,correspondence} from './__ln_retarget.mjs'
export const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const finite=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)
// Runs for every bone matrix in every matrix pass, so no callback per number.
const allFinite=list=>{for(let i=0;i<list.length;i++)if(!Number.isFinite(list[i]))return false;return true}
const tips=['hand_l','hand_r','foot_l','foot_r']
const v1=new T.Vector3(),v2=new T.Vector3()
const validQ=q=>Math.abs(q.lengthSq()-1)<.00005
export function poseDriver(body,scene,skin,{floor=0,scale=1}={}){
  const {bones,rest,root,model,who}=body
  check(body.rig?.who===who&&model.parent===root&&Object.keys(bones).length===55,'source rig')
  check(Number.isFinite(floor)&&scale>.8&&scale<1.15&&!scene.parent,'preview fit')
  // The GLB supplies immutable bind data. Discard its bone tree and write
  // directly to flat skin slots. Only game joints have a mutable local pose.
  const {basis,ratio}=profiles[who],edited=bind(skin,true)
  const target={},rows=[],slots=[],local=new T.Matrix4(),delta=new T.Quaternion()
  const translation=new T.Vector3(),position=new T.Vector3(),rotation=new T.Quaternion()
  const rootFrame=rest.Root.q.clone().normalize(),inverse=edited.rest.Root.frame.clone().invert()
  for(const [key,parent] of Object.entries(joints)){
    const label=correspondence[key]
    if(!label)continue // eyes stay on the game rig
    const {i,p,q,scale,b}=edited.rest[key]
    check(b.userData.profileName===label,'target labels')
    const slot=slots[i]=target[label]={userData:{profileName:label},position:p,matrixWorld:b.matrixWorld.clone()}
    // Only the four cloth bends need a local rotation after the matrix pass.
    if(/^(Forearm|Shin)\./.test(label))slot.quaternion=q.clone()
    const c=new T.Quaternion().fromArray(basis[key])
    // Preserve both normalizations (source import and bind capture) for exact Float32 parity.
    const neutral=rest[key].q.clone().normalize().normalize().invert()
    const from=parent?target[correspondence[parent]].matrixWorld:scene.matrixWorld
    rows.push({key,slot,from,p,q,scale,c,back:c.clone().invert(),neutral})
  }
  edited.root.removeFromParent()
  skin.bones=slots
  // Strand hair attaches at the head and queries the chest and hands for contact.
  const anchors=[target.Head,target.Chest,target['Hand.L'],target['Hand.R']]
  for(const slot of anchors){
    const anchor=slot.anchor=new T.Group()
    anchor.matrixAutoUpdate=false
    anchor.matrix.copy(slot.matrixWorld)
    scene.add(anchor)
  }
  scene.rotation.y=Math.PI
  scene.scale.setScalar(scale)
  scene.position.y=-floor*scale
  const inv=new T.Matrix4(),relative=new T.Matrix4()
  const yaw=new T.Matrix4().makeRotationY(Math.PI)
  function sync(){
    // Caller has propagated the original model. Keep the world transform on the shared root.
    const w=root.matrixWorld
    check(w.determinant()>0&&allFinite(w.elements),'source world')
    relative.multiplyMatrices(inv.copy(w).invert(),bones.Root.parent.matrixWorld)
    check(relative.elements.every((v,i)=>Math.abs(v-yaw.elements[i])<.00005),'model placement')
    for(const k in joints){
      const live=bones[k],p=joints[k]
      check(live?.isBone&&live.name===k&&(p?live.parent===bones[p]:!live.parent?.isBone)&&
        finite(live.position)&&finite(live.scale)&&live.scale.x>0&&live.scale.y>0&&live.scale.z>0&&
        validQ(live.quaternion),'invalid game pose')
    }
    check(scene.parent===root&&scene.matrixAutoUpdate,'preview parent')
    scene.updateMatrix()
    check(scene.matrix.elements.every((v,i)=>Math.abs(v-(i===13?-floor*scale:
      yaw.elements[i]*(i===15?1:scale)))<.00005),'preview placement')
    scene.matrixWorld.multiplyMatrices(w,scene.matrix)
    for(const {key,slot,from,p,q,scale,c,back,neutral} of rows){
      const live=bones[key]
      delta.copy(live.quaternion).normalize().premultiply(neutral).normalize()
      rotation.copy(q).multiply(c).multiply(delta).multiply(back).normalize()
      position.copy(p)
      if(key==='Root'||key==='pelvis'){
        translation.subVectors(live.position,rest[key].p)
        if(key==='pelvis')translation.applyQuaternion(rootFrame).applyQuaternion(inverse)
        position.addScaledVector(translation,ratio)
      }
      slot.quaternion?.copy(rotation)
      local.compose(position,rotation,scale)
      slot.matrixWorld.multiplyMatrices(from,local)
    }
    inv.copy(scene.matrixWorld).invert()
    for(const slot of anchors)slot.anchor.matrix.multiplyMatrices(inv,slot.matrixWorld)
    scene.updateMatrixWorld(true)
    skin.update()
    check(allFinite(skin.boneMatrices),'pose palette')
    const offsets={}
    for(const k of tips){
      v1.setFromMatrixPosition(bones[k].matrixWorld)
      v2.setFromMatrixPosition(target[correspondence[k]].matrixWorld)
      const offset=v1.distanceTo(v2)
      check(offset<.65,'limb offset')
      offsets[k]=Math.round(offset*1000)
    }
    return offsets
  }
  return {sync,target,ratio,dispose(){for(const slot of anchors)slot.anchor.removeFromParent()}}
}
