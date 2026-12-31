// No game or global patches here. Use a private palette to preserve every live joint.
import * as T from './vendor/three.module.min.js'
import {joints} from './integrated-rig.js'
import {createBridge,correspondence} from './__ln_retarget.mjs'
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
  const source={},palette=[]
  for(const [k,p] of Object.entries(joints)){
    const b=new T.Bone()
    b.name=k;b.position.copy(rest[k].p);b.quaternion.copy(rest[k].q).normalize()
    if(p)source[p].add(b)
    source[k]=b;palette.push(b)
  }
  source.Root.updateMatrixWorld(true)
  const original=new T.Skeleton(palette)
  const bridge=createBridge(original,skin)
  const target=Object.fromEntries(skin.bones.map(b=>[b.userData.profileName,b]))
  check(Object.values(correspondence).every(k=>target[k]),'target labels')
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
    for(const [k,b] of Object.entries(source)){
      const live=bones[k],p=joints[k]
      check(live?.isBone&&live.name===k&&(p?live.parent===bones[p]:!live.parent?.isBone)&&
        finite(live.position)&&finite(live.scale)&&live.scale.x>0&&live.scale.y>0&&live.scale.z>0&&
        validQ(live.quaternion),'invalid game pose')
      b.quaternion.copy(live.quaternion).normalize()
      if(k==='Root'||k==='pelvis')b.position.copy(live.position)
    }
    check(scene.parent===root&&scene.matrixAutoUpdate,'preview parent')
    scene.updateMatrix()
    check(scene.matrix.elements.every((v,i)=>Math.abs(v-(i===13?-floor*scale:
      yaw.elements[i]*(i===15?1:scale)))<.00005),'preview placement')
    bridge.toEdited()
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
  return {sync,target,ratio:bridge.heightRatio,dispose(){original.dispose()}}
}
