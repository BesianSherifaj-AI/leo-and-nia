// Aim around the actual posed thighs, rib cage and skull. Rotate at the
// shoulder so the entire elbow/wrist chain keeps its lengths and bend.
export function createClearance(body,shoulderExtension){
  const {bones,root,marks}=body
  const vec=()=>root.position.clone(),q=()=>root.quaternion.clone()
  const start=vec(),palm=vec(),along=vec(),normal=vec(),from=vec(),into=vec()
  const local=q(),turn=q(),parentPosition=vec(),parentScale=vec()
  const upper=vec(),candidate=q(),identity=q().identity(),rootBind=root.getWorldQuaternion(q())
  const rad=Math.PI/180
  const points={},volumes=[]
  for(const [a,b,r] of [['pelvis','spine_03',.153],['head','head',.125],
    ['thigh_l','calf_l',.093],['thigh_r','calf_r',.093],['calf_l','foot_l',.079],['calf_r','foot_r',.079]]){
    if(!bones[a]||!bones[b])continue
    volumes.push({a:points[a]??=vec(),b:points[b]??=vec(),r})
  }
  const probes=Object.entries(points).map(([name,point])=>({bone:bones[name],point}))
  const palms={},palmProbes=[],ancestors=new Set()
  function addChain(bone){
    if(!bone||bone===root||ancestors.has(bone))return
    addChain(bone.parent)
    ancestors.add(bone)
  }
  for(const {bone} of probes)addChain(bone)
  for(const k of ['_l','_r'])if(marks?.['palm'+k]){
    const shoulder=bones['upperarm'+k],chain=[]
    if(!shoulder)continue
    for(let node=bones['hand'+k];node&&node!==shoulder;node=node.parent)chain.push(node)
    addChain(shoulder.parent)
    shoulder.parent.parent.getWorldQuaternion(local).invert()
    const sign=k==='_r'?1:-1
    const probe={mark:vec().fromArray(marks['palm'+k]),point:vec(),chain,sign,
      upper:bones['lowerarm'+k].position.clone().normalize(),
      rear:vec().set(0,0,1).applyQuaternion(rootBind).applyQuaternion(local),out:vec().set(sign,0,0).applyQuaternion(rootBind).applyQuaternion(local)}
    palms[shoulder.name]=probe
    palmProbes.push(probe)
  }
  const order=[...ancestors]
  for(const volume of volumes)volume.axis=vec()
  let fresh=false
  function prepare(){
    // Several endpoints share the same parents. Update each matrix once.
    root.updateWorldMatrix(true,false)
    for(const bone of order)bone.updateWorldMatrix(false,false)
    for(const {bone,point} of probes)point.setFromMatrixPosition(bone.matrixWorld)
    for(const volume of volumes){
      volume.axis.subVectors(volume.b,volume.a)
      volume.inverseLength=1/(volume.axis.lengthSq()||1)
      volume.radius=(volume.r-.006)*root.scale.x
    }
    // All wrist and elbow rotations have settled before shoulder projection.
    for(const {mark,point,chain} of palmProbes){
      point.copy(mark)
      for(const bone of chain){
        if(bone.matrixAutoUpdate)bone.updateMatrix()
        point.applyMatrix4(bone.matrix)
      }
    }
    fresh=true
  }
  function avoid(bone){
    const probe=palms[bone.name]
    if(!probe)return
    if(!fresh)prepare()
    const parent=bone.parent.matrixWorld
    if(bone.matrixAutoUpdate)bone.updateMatrix()
    start.setFromMatrixPosition(bone.matrix).applyMatrix4(parent)
    palm.copy(probe.point).applyMatrix4(bone.matrix).applyMatrix4(parent)
    from.subVectors(palm,start)
    const reach=from.length()
    if(reach<.01)return
    let moved=false
    for(let i=0;i<4;i++){
      let hit=false
      for(const {a,axis,radius,inverseLength} of volumes){
        normal.subVectors(palm,a)
        const t=Math.max(0,Math.min(1,normal.dot(axis)*inverseLength))
        normal.addScaledVector(axis,-t)
        if(normal.lengthSq()>=radius*radius)continue
        along.subVectors(palm,start).normalize()
        const distance=normal.length()
        normal.addScaledVector(along,-along.dot(normal))
        if(normal.lengthSq()<1e-7)normal.set(probe.sign,0,0).applyQuaternion(root.quaternion)
        // Keep the correction tangent to the arm's reach sphere.
        palm.add(normal.setLength((radius-distance+.001)*1.15))
        palm.sub(start).setLength(reach).add(start)
        hit=moved=true
      }
      if(!hit)break
    }
    if(moved){
      parent.decompose(parentPosition,local,parentScale)
      local.invert()
      into.subVectors(palm,start).normalize().applyQuaternion(local)
      from.normalize().applyQuaternion(local)
      bone.quaternion.premultiply(turn.setFromUnitVectors(from,into))
    }
  }
  function align(bone,target){
    const probe=palms[bone.name]
    if(!probe||!target)return
    if(!fresh)prepare()
    const parent=bone.parent.matrixWorld
    if(bone.matrixAutoUpdate)bone.updateMatrix()
    start.setFromMatrixPosition(bone.matrix).applyMatrix4(parent)
    palm.copy(probe.point).applyMatrix4(bone.matrix).applyMatrix4(parent)
    if(palm.distanceToSquared(target)<.001**2)return
    from.subVectors(palm,start);into.subVectors(target,start)
    if(from.lengthSq()<.01||into.lengthSq()<.01)return
    parent.decompose(parentPosition,local,parentScale)
    local.invert()
    from.normalize().applyQuaternion(local);into.normalize().applyQuaternion(local)
    const angle=from.angleTo(into)
    if(angle<.001)return
    // Keep the already limited forearm and wrist intact. The shoulder
    // spends only its ordinary frame budget on the residual palm direction.
    turn.setFromUnitVectors(from,into)
    if(angle>.18)turn.slerp(identity,1-.18/angle)
    candidate.copy(bone.quaternion).premultiply(turn)
    upper.copy(probe.upper).applyQuaternion(candidate).applyQuaternion(bone.parent.quaternion)
    const spread=Math.asin(Math.max(0,Math.min(1,upper.dot(probe.out))))/rad
    if(upper.dot(probe.rear)>Math.sin(shoulderExtension(spread)*rad))return
    bone.quaternion.copy(candidate)
  }
  return {reset(){fresh=false},avoid,align}
}
