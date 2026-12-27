// Aim around the actual posed thighs, rib cage and skull. Rotate at the
// shoulder so the entire elbow/wrist chain keeps its lengths and bend.
export function createClearance(body){
  const {bones,root,marks}=body
  const vec=()=>root.position.clone(),q=()=>root.quaternion.clone()
  const start=vec(),palm=vec(),along=vec(),normal=vec(),link=vec(),from=vec(),into=vec()
  const local=q(),turn=q()
  const points={},volumes=[]
  for(const [a,b,r] of [['pelvis','spine_03',.153],['head','head',.125],
    ['thigh_l','calf_l',.093],['thigh_r','calf_r',.093],['calf_l','foot_l',.079],['calf_r','foot_r',.079]]){
    if(!bones[a]||!bones[b])continue
    volumes.push({a:points[a]??=vec(),b:points[b]??=vec(),r})
  }
  const probes=Object.entries(points).map(([name,point])=>({bone:bones[name],point}))
  const palms={}
  for(const k of ['_l','_r'])if(marks?.['palm'+k]){
    palms['upperarm'+k]={mark:vec().fromArray(marks['palm'+k]),hand:bones['hand'+k],sign:k==='_r'?1:-1}
  }
  let fresh=false
  function prepare(){
    // Endpoints share their ancestor matrices with the preceding IK pass.
    for(const {bone,point} of probes){
      bone.updateWorldMatrix(true,false)
      point.setFromMatrixPosition(bone.matrixWorld)
    }
    fresh=true
  }
  function avoid(bone){
    const probe=palms[bone.name]
    if(!probe)return
    if(!fresh)prepare()
    probe.hand.updateWorldMatrix(true,false)
    start.setFromMatrixPosition(bone.matrixWorld)
    palm.copy(probe.mark).applyMatrix4(probe.hand.matrixWorld)
    from.subVectors(palm,start)
    const reach=from.length()
    if(reach<.01)return
    let moved=false
    for(let i=0;i<4;i++){
      let hit=false
      for(const {a,b,r} of volumes){
        const radius=(r-.006)*root.scale.x
        link.subVectors(b,a)
        normal.subVectors(palm,a)
        const t=Math.max(0,Math.min(1,normal.dot(link)/(link.lengthSq()||1)))
        normal.addScaledVector(link,-t)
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
      bone.parent.getWorldQuaternion(local).invert()
      into.subVectors(palm,start).normalize().applyQuaternion(local)
      from.normalize().applyQuaternion(local)
      bone.quaternion.premultiply(turn.setFromUnitVectors(from,into))
    }
  }
  return {reset(){fresh=false},avoid}
}
